const { get } = require('lodash')

const { getLogger } = require('@open-condo/keystone/logging')
const { getSchemaCtx } = require('@open-condo/keystone/schema')

const { createAdapterClass } = require('./adapter')
const { extractGrantedPermissionScopes, isPermissionsRequiredOidcClient } = require('./permissionScopes')

const logger = getLogger()

function getOidcToken (req) {
    try {
        let authHeader = req.headers.authorization || req.headers.Authorization
        if (!authHeader) {
            return
        }

        if (Array.isArray(authHeader)) {
            authHeader = authHeader[0]
        }

        const [type, token] = authHeader.split(' ')

        if (!type || !token) return
        if (type !== 'Bearer' || token.length !== 43 || token.includes('.')) return

        return token
    } catch (err) {
        logger.error({ msg: 'getOidcToken error', err })
    }
}

/**
 * We need to patch the Keystone request because there is no extensibility for non Keystone Bearer tokens.
 *
 * We just detect the OIDC Bearer token and patch the request.session and request.user before the keystone core logic.
 * Thus, the Keystone logic perceives the request as a normal user request.
 *
 * @param app Express
 * @void
 */
function OIDCBearerTokenKeystonePatch (app, context) {
    const AdapterClass = createAdapterClass(context)
    const tokens = new AdapterClass('AccessToken')
    const grants = new AdapterClass('Grant')

    app.use(async function oidcBearerTokenPatchMiddleware (req, res, next) {
        // We want to detect request with OIDC AccessToken and without req.user!
        // In such case we need to update req.session and req.user to user from AccessToken!
        const oidcToken = getOidcToken(req)
        const isRootDiscovery = req.path === '/.well-known/openid-configuration' || req.path === '/.well-known/oauth-authorization-server'
        if (oidcToken && !req.path.startsWith('/oidc') && !isRootDiscovery) {
            const token = await tokens.find(oidcToken)

            if (!token) {
                // the token is expired
                res.sendStatus(401)
                return res.end()
            }

            const account = get(token, 'accountId')
            const clientID = get(token, 'clientId')

            if (token && account) {
                // NOTE: we found OIDC Token but this req.user and req.session is not for that user! We need to fix it

                try {
                    // NOTE: We want to save current session! We need to rollback it at the end!
                    const reqSession = req.session
                    const reqSessionID = req.sessionID

                    // NOTE: create new req.session with authenticated token!
                    // NOTE: probably, we also destroy the current req.session... but it's ok
                    const { keystone } = await getSchemaCtx('User')
                    const meta = {
                        source: 'oidc',
                        provider: 'condo',
                        clientID,
                    }
                    const grant = token.grantId ? await grants.find(token.grantId) : null
                    const permissions = extractGrantedPermissionScopes(grant, token.aud)
                    // NOTE: only clients explicitly requiring scoped access are rejected when no permissions
                    // were granted. Legacy clients keep working unrestricted, even if their tokens carry
                    // an audience from a resource indicator.
                    if (!permissions.length && await isPermissionsRequiredOidcClient(clientID)) {
                        res.sendStatus(403)
                        return res.end()
                    }
                    if (permissions.length) {
                        meta._scopes = { v: 2, permissions }
                    }
                    await keystone._sessionManager.startAuthedSession(req, {
                        item: { id: account },
                        list: keystone.lists['User'],
                        meta,
                    })

                    // It's a copy/past from `@open-keystone/session/src/session.ts:getSessionMiddleware`
                    // Wee need to update req.user and req.authedListKey because the keystone need to use it for authentication.
                    const item = await keystone._sessionManager._getAuthedItem(req, keystone)
                    if (item) {
                        req.user = item
                        req.authedListKey = req.session.keystoneListKey
                    }

                    // NOTE: So we need to rollback this req.session changes at the end!
                    // Because we really don't want to change this session!
                    // WARNING: this code is for prevent the security risk! Because, the updated req.session is authenticated by user from access_token
                    const _end = res.end
                    let ended = false
                    res.end = function end (chunk, encoding) {
                        if (ended) return false
                        ended = true
                        req.session = reqSession
                        req.sessionID = reqSessionID
                        return _end.call(res, chunk, encoding)
                    }
                } catch (err) {
                    logger.error({ msg: 'oidcBearerTokenPatchMiddleware error', err })
                    throw err
                }
            }
        }

        next()
    })
}

module.exports = {
    OIDCBearerTokenKeystonePatch,
}
