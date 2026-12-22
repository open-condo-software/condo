const { createHash, createHmac, randomBytes, timingSafeEqual } = require('node:crypto')

const conf = require('@open-condo/config')
const { getKVClient } = require('@open-condo/keystone/kv')
const { getLogger } = require('@open-condo/keystone/logging')

const { TELEGRAM_IDP_TYPE, XMA_IDP_TYPE } = require('@condo/domains/user/constants/identityProviders')
const { User, UserExternalIdentity } = require('@condo/domains/user/utils/serverSchema')
const { detectTokenTypeSafely, TOKEN_TYPES } = require('@condo/domains/user/utils/tokens')

const logger = getLogger()
const LAUNCH_MS = 5 * 60 * 1000
const SESSION_MS = 60 * 60 * 1000

function validSignature (expected, actual) {
    return typeof actual === 'string' && /^[a-f0-9]{64}$/i.test(actual) && timingSafeEqual(expected, Buffer.from(actual, 'hex'))
}

// Both mini-app bridges sign the decoded, sorted fields with the WebAppData scheme.
function verifyLaunch ({ provider, botId, initData }) {
    if (![TELEGRAM_IDP_TYPE, XMA_IDP_TYPE].includes(provider) || typeof initData !== 'string' || !botId) return null
    const telegram = provider === TELEGRAM_IDP_TYPE
    const configs = JSON.parse((telegram ? conf.TELEGRAM_OAUTH_CONFIG : conf.XMA_CONFIG) || '[]')
    const config = configs.find(item => item.allowedUserType === 'resident' &&
        (telegram ? item.botToken?.split(':')[0] : item.botId?.toString()) === botId)
    if (!config?.botToken?.trim()) return null
    const params = new URLSearchParams(initData)
    const keys = Array.from(params.keys())
    if (new Set(keys).size !== keys.length || keys.some(key => !/^\w+$/.test(key) || /[\r\n]/.test(params.get(key)))) return null
    const age = Date.now() - Number(params.get('auth_date')) * 1000
    if (!Number.isSafeInteger(age) || age < 0 || age >= LAUNCH_MS) return null
    const check = keys.filter(key => key !== 'hash').sort().map(key => `${key}=${params.get(key)}`).join('\n')
    // Public protocol label, not a credential.
    // nosemgrep: javascript.lang.security.audit.hardcoded-hmac-key.hardcoded-hmac-key
    const key = createHmac('sha256', 'WebAppData').update(config.botToken.trim()).digest()
    const signature = createHmac('sha256', key).update(check).digest()
    if (!validSignature(signature, params.get('hash'))) return null
    const { id } = JSON.parse(params.get('user') || '{}')
    if (!Number.isSafeInteger(id) || id <= 0) return null
    return { provider, botId, id: String(id), fingerprint: signature.toString('hex') }
}

// Match the exact launch before GETDEL so an unrelated attempt cannot consume it.
function pendingKey ({ provider, botId, initData, attempt }, transaction) {
    const binding = JSON.stringify([provider, botId, initData, attempt, transaction])
    return 'pending:' + createHash('sha256').update(binding).digest('hex')
}

function findIdentity (context, { provider, id }) {
    return UserExternalIdentity.getOne(context, {
        identityType: provider, identityId: id, userType: 'resident', deletedAt: null,
    }, 'id user { id }')
}

// Invoke the public mutation in this request, never accept a pre-existing user session for linking.
async function authenticatePhone (keystone, req, { token, captcha, sender, dv }) {
    const context = { ...keystone.createContext(), ...keystone._sessionManager.getContext(req), req }
    const { data, errors } = await keystone.executeGraphQL({
        context,
        query: `mutation authenticateOrRegisterUserWithToken($data: AuthenticateOrRegisterUserWithTokenInput!) {
            authenticateOrRegisterUserWithToken(data: $data) { item { id } }
        }`,
        variables: { data: { token, captcha, sender, dv, userType: 'resident' } },
    })
    if (errors?.length) return null
    return data?.authenticateOrRegisterUserWithToken?.item?.id
}

function messengerAuth (keystone) {
    return async (req, res) => {
        res.set('Cache-Control', 'no-store')
        try {
            if (req.headers.authorization || req.headers.cookie || req.user) return res.sendStatus(403)
            if (!req.is('application/json')) return res.sendStatus(415)
            const { attempt, transaction, phone } = req.body
            if (typeof attempt !== 'string' || !/^[a-f0-9]{64}$/.test(attempt)) return res.sendStatus(400)
            const launch = verifyLaunch(req.body)
            if (!launch) return res.sendStatus(401)
            const kv = getKVClient('messenger')
            let userId
            if (transaction !== undefined) {
                if (typeof transaction !== 'string' || !/^[a-f0-9]{64}$/.test(transaction) ||
                    detectTokenTypeSafely(phone?.token).tokenType !== TOKEN_TYPES.CONFIRM_PHONE) return res.sendStatus(403)
                if (!await kv.getdel(pendingKey(req.body, transaction))) return res.sendStatus(401)
                if (await findIdentity(keystone, launch)) return res.sendStatus(409)
                userId = await authenticatePhone(keystone, req, phone)
            } else {
                if (phone !== undefined) return res.sendStatus(400)
                const claimed = await kv.set(`used:${launch.fingerprint}`, '1', 'PX', LAUNCH_MS, 'NX')
                if (!claimed) return res.sendStatus(409)
                const identity = await findIdentity(keystone, launch)
                if (!identity) {
                    const pending = randomBytes(32).toString('hex')
                    await kv.set(pendingKey(req.body, pending), '1', 'PX', LAUNCH_MS)
                    return res.json({ transaction: pending })
                }
                userId = identity.user?.id
            }
            if (!userId) throw new Error('Missing resident identity')
            const { provider, botId, id } = launch
            const user = await User.getOne(keystone, { id: userId, deletedAt: null, type: 'resident' }, 'id name isSupport isAdmin rightsSet')
            if (!user || user.isAdmin || user.isSupport || user.rightsSet) throw new Error('Ineligible resident')
            if (transaction) {
                await UserExternalIdentity.create(keystone, {
                    dv: 1, sender: { dv: 1, fingerprint: 'user-external-identity-router' },
                    user: { connect: { id: user.id } }, userType: 'resident',
                    identityType: provider, identityId: id, meta: { id },
                })
            }
            const token = await keystone._sessionManager.startAuthedSession(req, {
                item: user, list: keystone.lists.User, ttl: SESSION_MS,
                meta: { source: 'auth-integration', provider, clientID: botId },
            })
            await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()))
            // The bearer is saved. Do not also issue a browser cookie on this route.
            req.session = null
            return res.json({ provider, botId, externalId: id, subject: user.id, name: user.name, token })
        } catch (err) {
            // Do not persist the intermediate phone session if linking failed.
            req.session = null
            logger.warn({ msg: 'Messenger authentication unsuccessful', status: err.name })
            return res.sendStatus(403)
        }
    }
}

module.exports = { messengerAuth }
