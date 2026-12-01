const conf = require('@open-condo/config')
const { getKVClient } = require('@open-condo/keystone/kv')
const { getLogger } = require('@open-condo/keystone/logging')

const { DEFAULT_QUOTA_WINDOW } = require('./constants')
const { getQuotaKey, getQuotaLimit } = require('./request.utils')

const logger = getLogger()

const WHOAMI_KV_CLIENT_NAME = 'whoami'
const WHOAMI_REDIS_READ_TIMEOUT_MS = 500

async function getComplexityRateLimits ({ userId, ip }) {
    if (conf['DISABLE_RATE_LIMIT'] === 'true') {
        return { enabled: false }
    }

    let rateLimitConfig = {}
    try {
        rateLimitConfig = JSON.parse(conf['RATE_LIMIT_CONFIG'] || '{}')
    } catch (err) {
        logger.error({ msg: 'failed to parse RATE_LIMIT_CONFIG', err })
    }

    const isAuthed = Boolean(userId)
    const { identity, identifier, key } = getQuotaKey({ isAuthed, userId, ip })
    const limit = getQuotaLimit({
        isAuthed,
        identifier,
        authedQuota: rateLimitConfig.authedQuota,
        nonAuthedQuota: rateLimitConfig.nonAuthedQuota,
        customQuotas: rateLimitConfig.customQuotas,
    })
    const window = rateLimitConfig.window || DEFAULT_QUOTA_WINDOW

    try {
        const redisClient = getKVClient(WHOAMI_KV_CLIENT_NAME)
        let timeoutId
        const [usedRaw, ttlValueInSec] = await Promise.race([
            Promise.all([
                redisClient.get(key),
                redisClient.ttl(key),
            ]),
            new Promise((_, reject) => {
                timeoutId = setTimeout(() => {
                    reject(new Error(`whoami redis read timed out after ${WHOAMI_REDIS_READ_TIMEOUT_MS}ms`))
                }, WHOAMI_REDIS_READ_TIMEOUT_MS)
            }),
        ]).finally(() => {
            clearTimeout(timeoutId)
        })

        const used = Math.max(0, Number.parseInt(usedRaw, 10) || 0)
        const remaining = Math.max(limit - used, 0)
        let reset = null
        if (typeof ttlValueInSec === 'number' && ttlValueInSec > 0) {
            reset = Math.ceil((Date.now() + ttlValueInSec * 1000) / 1000)
        }

        return {
            enabled: true,
            identity,
            limit,
            used,
            remaining,
            reset,
            window,
        }
    } catch (err) {
        logger.error({
            msg: 'failed to read complexity rate limit',
            err,
            data: { key, identity },
        })
        return {
            enabled: true,
            identity,
            limit,
            used: 0,
            remaining: limit,
            reset: null,
            window,
            error: 'unavailable',
        }
    }
}

module.exports = {
    getComplexityRateLimits,
}
