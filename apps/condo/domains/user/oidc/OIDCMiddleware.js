const express = require('express')

const conf = require('@open-condo/config')
const { getLogger } = require('@open-condo/keystone/logging')


const { RESIDENT } = require('@condo/domains/user/constants/common')

const createConfiguration = require('./configuration')
const { OIDCBearerTokenKeystonePatch } = require('./OIDCBearerTokenKeystonePatch')
const { getOIDCSharedRedirectURIHandler } = require('./OIDCSharedRedirectURIHandler')
const { extractPermissionScopes, getEnabledOidcClient, isDynamicallyRegisteredOidcClient, PERMISSIONS_REQUIRED_TOKEN_ACCESS_MODE, renderConsentPage } = require('./permissionScopes')


const logger = getLogger()

const CONDO_DOMAIN = conf['CONDO_DOMAIN']
const RESIDENT_APP_DOMAIN = conf['RESIDENT_APP_DOMAIN']
const RESIDENT_APP_PROXY_IPS = JSON.parse(conf['RESIDENT_APP_PROXY_IPS'] || '[]')
const RESIDENT_APP_PROXY_HEADERS = JSON.parse(conf['RESIDENT_APP_PROXY_HEADERS'] || '{"via": "Next"}')

function _isResidentAppProxy (req) {
    for (const [headerName, headerValue] of Object.entries(RESIDENT_APP_PROXY_HEADERS)) {
        if (req.headers[headerName] !== headerValue) {
            return false
        }
    }

    return RESIDENT_APP_PROXY_IPS.includes(req?.originalIp)
}

function _corsMiddleware (req, res, next) {
    // When request goes "miniapp" -> "condo/oidc/auth" (from "resident-app" or "condo"), cross-site redirect occurs
    // In such cases user-agents must set origin to "null" to hide redirecting endpoint, but expose referer
    // as initial page (in our case its "resident-app" or "condo")
    const refererHeader = req.headers['referer']
    const originHeader = req.headers['origin']

    const allowedOrigins = [RESIDENT_APP_DOMAIN, CONDO_DOMAIN].filter(Boolean)

    if (!refererHeader || originHeader !== 'null') {
        return next()
    }

    let refererOrigin = ''
    try {
        refererOrigin = new URL(refererHeader).origin
    } catch {
        // eslint hack for no empty block :)
    }

    if (!allowedOrigins.includes(refererOrigin)) {
        return next()
    }

    // Since this is part of cross-origin redirect,
    // it's not handled by CORS env so we should set ACAO-header explicitly to "null"
    // NOTE: originHeader value is checked to null above
    // nosemgrep: javascript.express.security.cors-misconfiguration.cors-misconfiguration
    res.set('Access-Control-Allow-Origin', originHeader)


    return next()
}

function _residentAppProxyMiddleware (req, res, next) {
    // NOTE: we need to redirect OIDC request from resident app to itself. Whole pipeline looks like this:
    // 1. Web-miniapp inside resident app calls postMessage to start auth process by URL
    // 2. Parent app (resident-app) stores auth cookie and does fetch request to miniapp.example.com/api/oidc/auth
    // 3. Miniapp knows only about condo, so it redirects to condo.example.com/oidc/auth where auth cookie is not stored
    // So our goal is to catch this situation, performing redirect to resident-app, so auth cookie is handled correctly

    const url = req.url
    // First of all, we need to catch only auth route (initial request)
    if (!url || !url.startsWith('/auth')) return next()

    const refererHeader = req.headers['referer']
    const originHeader = req.headers['origin']

    if (!refererHeader || originHeader !== 'null') {
        return next()
    }

    let refererOrigin = ''
    try {
        refererOrigin = new URL(refererHeader).origin
    } catch {
        // eslint hack for no empty block :)
    }

    // If request is already redirected to resident-app and now proxied, we should not redirect again (infinity redirect loop prevention)
    // When resident-app proxying the request, it sets "via" header
    // We can detect it by IP and "via" header.
    // (ip only is not enough for local development, where everything is localhost (::1))
    if (_isResidentAppProxy(req)) {
        return next()
    }

    // NOTE: if request coming from resident-app and condo API current user is not resident we should trigger re-authorization
    const userType = req?.user?.type
    if (userType !== RESIDENT && RESIDENT_APP_DOMAIN && refererOrigin === RESIDENT_APP_DOMAIN) {
        // /api/auth/oidc/auth?client_id=...
        return res.redirect(`${RESIDENT_APP_DOMAIN}/api/auth${req.originalUrl}`)
    }

    return next()
}

class OIDCMiddleware {
    prepareMiddleware ({ keystone }) {
        // NOTE(pahaz): #MEMORYLEAK it's memory leak at:
        //       at new CacheableLookup (../../node_modules/oidc-provider/node_modules/cacheable-lookup/source/index.js:91:14)
        //       at Object.<anonymous> (../../node_modules/oidc-provider/lib/helpers/request.js:11:19)
        //       at Object.<anonymous> (../../node_modules/oidc-provider/lib/helpers/request_uri_cache.js:7:17)
        //
        // There is no way to fix it at the moment ...
        //
        const Provider = require('oidc-provider')
        const provider = new Provider(conf.SERVER_URL, createConfiguration(keystone, conf))

        // all bellow routes are handling csrf properly using oidc-client
        // also, all operations in those routes just adding grands for end users - not a csrf attack source
        // nosemgrep: javascript.express.security.audit.express-check-csurf-middleware-usage.express-check-csurf-middleware-usage
        const app = express()

        OIDCBearerTokenKeystonePatch(app, keystone)

        // We have a proxy in front that terminates ssl, you should trust the proxy.
        app.enable('trust proxy')
        provider.proxy = true

        function setNoCache (req, res, next) {
            res.set('Pragma', 'no-cache')
            res.set('Cache-Control', 'no-cache, no-store')
            next()
        }

        // NOTE(SavelevMatthew): small middleware to adjust redirect uri
        app.post('/oidc/token', getOIDCSharedRedirectURIHandler(provider))

        async function finishInteraction (req, res, interactionDetails, { grantedPermissions, includeConsent = true } = {}) {
            const accountId = req.user.id
            const clientId = interactionDetails.params.client_id
            const requestedScopes = interactionDetails.params.scope || 'openid'
            const permissionScopes = new Set(extractPermissionScopes(requestedScopes))
            const consentMode = Array.isArray(grantedPermissions)
            const result = {
                login: {
                    accountId,
                },
            }

            if (includeConsent) {
                let grant
                if (interactionDetails.grantId) {
                    // Reuse the existing grant on re-authorization, so previously
                    // consented scopes are incrementally extended instead of replaced
                    grant = await provider.Grant.find(interactionDetails.grantId)
                }
                if (!grant) {
                    grant = new provider.Grant({
                        accountId,
                        clientId,
                    })
                }

                const oidcScopes = requestedScopes.split(/\s+/).filter(scope => scope && !permissionScopes.has(scope))
                grant.addOIDCScope(oidcScopes.join(' ') || 'openid')

                const { prompt: { details } } = interactionDetails

                if (details.missingOIDCScope) {
                    const missingOIDCScope = details.missingOIDCScope.filter(scope => !permissionScopes.has(scope))
                    if (missingOIDCScope.length) {
                        logger.warn({
                            msg: 'add OIDC scope',
                            data: { missingOIDCScope },
                        })
                        grant.addOIDCScope(missingOIDCScope.join(' '))
                    }
                }
                if (details.missingOIDCClaims) {
                    logger.warn({
                        msg: 'add OIDC claims',
                        data: {
                            missingOIDCClaims: details.missingOIDCClaims,
                        },
                    })
                    grant.addOIDCClaims(details.missingOIDCClaims)
                }

                const resourceScopes = new Map()
                if (details.missingResourceScopes) {
                    // eslint-disable-next-line no-restricted-syntax
                    for (const [indicator, scopes] of Object.entries(details.missingResourceScopes)) {
                        const scopesToGrant = consentMode
                            ? scopes.filter(scope => !permissionScopes.has(scope))
                            : scopes
                        if (scopesToGrant.length) resourceScopes.set(indicator, new Set(scopesToGrant))
                    }
                }

                if (consentMode && grantedPermissions.length) {
                    const resourceParam = interactionDetails.params.resource
                    const missingResourceIndicators = Object.keys(details.missingResourceScopes || {})
                    if (Array.isArray(resourceParam) && resourceParam.length !== 1) {
                        throw new Error('Permission scopes require exactly one OAuth resource indicator')
                    }
                    const indicator = Array.isArray(resourceParam)
                        ? resourceParam[0]
                        : resourceParam || missingResourceIndicators[0]
                    if (!indicator) {
                        throw new Error('Permission scopes require an OAuth resource indicator')
                    }
                    if (!resourceScopes.has(indicator)) resourceScopes.set(indicator, new Set())
                    for (const permission of grantedPermissions) {
                        resourceScopes.get(indicator).add(permission)
                    }
                }

                // eslint-disable-next-line no-restricted-syntax
                for (const [indicator, scopes] of resourceScopes.entries()) {
                    logger.warn({
                        msg: 'add resource scope ',
                        data: { indicator, scopes: [...scopes] },
                    })

                    grant.addResourceScope(indicator, [...scopes].join(' '))
                }

                const grantId = await grant.save()
                result.consent = { grantId }
            }

            logger.info({ msg: 'interaction finished', data: { data: interactionDetails, result } })
            await provider.interactionFinished(req, res, result, {
                mergeWithLastSubmission: interactionDetails.prompt.name === 'consent',
            })
        }

        async function denyInteraction (req, res, description) {
            await provider.interactionFinished(req, res, {
                error: 'access_denied',
                error_description: description,
            }, { mergeWithLastSubmission: false })
        }

        /*
            This code is based on: https://github.com/panva/node-oidc-provider/blob/main/example/routes/express.js
            TODO(pahaz): we need to think about claims
        */
        app.get('/oidc/interaction/:uid', setNoCache, _corsMiddleware, async (req, res) => {
            try {
                const interactionDetails = await provider.interactionDetails(req, res)
                const methods = interactionDetails?.params?.methods || null

                if (!req.user) {
                    res.redirect(`/auth/signin?next=${req.url}&flow=oidc${methods ? '&methods=' + methods : ''}`)
                    return
                }

                const clientId = interactionDetails.params.client_id
                const oidcClient = await getEnabledOidcClient(clientId)
                if (!oidcClient) throw new Error('OIDC client not found or disabled')
                const isDynamicallyRegistered = isDynamicallyRegisteredOidcClient(oidcClient)
                const isPermissionsRequired = oidcClient?.meta?.tokenAccessMode === PERMISSIONS_REQUIRED_TOKEN_ACCESS_MODE
                const permissionScopes = extractPermissionScopes(interactionDetails.params.scope)
                const requiresExplicitConsent = isDynamicallyRegistered || isPermissionsRequired || permissionScopes.length

                if (requiresExplicitConsent && interactionDetails.prompt.name === 'consent') {
                    const requestedOidcScopes = (interactionDetails.params.scope || 'openid')
                        .split(/\s+/)
                        .filter(scope => scope && !permissionScopes.includes(scope))
                    res.type('html').send(renderConsentPage({
                        uid: req.params.uid,
                        clientId,
                        clientName: oidcClient?.name || oidcClient?.payload?.client_name,
                        permissions: permissionScopes,
                        scopes: requestedOidcScopes.length ? requestedOidcScopes : ['openid'],
                        resource: Array.isArray(interactionDetails.params.resource)
                            ? interactionDetails.params.resource[0]
                            : interactionDetails.params.resource,
                    }))
                    return
                }

                // When explicit consent is required, resolving the login prompt must not
                // silently create a grant. The consent part is submitted only after the
                // user approves the permission subset on the consent page.
                await finishInteraction(req, res, interactionDetails, {
                    includeConsent: !requiresExplicitConsent,
                })
            } catch (err) {
                logger.error({ msg: 'error', err })
                return res.status(400).json({
                    error: 'invalid_request',
                    error_description: err.toString(),
                })
            }
        })

        app.post('/oidc/interaction/:uid', setNoCache, _corsMiddleware, async (req, res) => {
            try {
                const interactionDetails = await provider.interactionDetails(req, res)
                if (!req.user) {
                    return res.status(401).json({
                        error: 'login_required',
                        error_description: 'User is not authenticated',
                    })
                }

                if (req.body.action !== 'allow') {
                    await denyInteraction(req, res, 'The user denied access')
                    return
                }

                const requestedPermissions = extractPermissionScopes(interactionDetails.params.scope)
                const submittedPermissions = Array.isArray(req.body.permissions)
                    ? req.body.permissions
                    : req.body.permissions ? [req.body.permissions] : []
                const grantedPermissions = requestedPermissions.filter(permission => submittedPermissions.includes(permission))

                if (requestedPermissions.length && !grantedPermissions.length) {
                    await denyInteraction(req, res, 'No permissions were granted')
                    return
                }

                await finishInteraction(req, res, interactionDetails, requestedPermissions.length
                    ? { grantedPermissions }
                    : {})
            } catch (err) {
                logger.error({ msg: 'error', err })
                return res.status(400).json({
                    error: 'invalid_request',
                    error_description: err.toString(),
                })
            }
        })

        // NOTE: OAuth/OIDC clients (e.g. MCP clients) discover the authorization server
        // by the issuer root URL, but the provider is mounted at /oidc.
        // Expose the discovery document at the root-level well-known paths as well.
        // The originalUrl rewrite makes the provider generate endpoint URLs with the /oidc prefix
        const oidcProviderCallback = provider.callback()
        const serveRootDiscoveryDocument = (req, res, next) => {
            req.originalUrl = '/oidc/.well-known/openid-configuration'
            req.url = '/.well-known/openid-configuration'
            oidcProviderCallback(req, res, next)
        }
        app.get('/.well-known/openid-configuration', serveRootDiscoveryDocument)
        app.get('/.well-known/oauth-authorization-server', serveRootDiscoveryDocument)

        app.use('/oidc', _corsMiddleware, _residentAppProxyMiddleware, oidcProviderCallback)
        
        return app
    }
}

module.exports = {
    OIDCMiddleware,
}
