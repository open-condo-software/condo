const {
    DEFAULT_AUTHED_QUOTA,
    DEFAULT_NON_AUTHED_QUOTA,
    PLUGIN_KEY_PREFIX,
} = require('./constants')

function buildQuotaKey (identityPrefix, identity) {
    return [PLUGIN_KEY_PREFIX, identityPrefix, identity].join(':')
}

function getQuotaKey ({ isAuthed, userId, ip }) {
    const identity = isAuthed ? 'user' : 'ip'
    const identifier = isAuthed ? userId : ip

    return {
        isAuthed,
        identity,
        identifier,
        key: buildQuotaKey(identity, identifier),
    }
}

function getQuotaLimit ({ isAuthed, identifier, authedQuota, nonAuthedQuota, customQuotas = {} }) {
    if (customQuotas.hasOwnProperty(identifier)) {
        return customQuotas[identifier]
    }

    return isAuthed
        ? (authedQuota || DEFAULT_AUTHED_QUOTA)
        : (nonAuthedQuota || DEFAULT_NON_AUTHED_QUOTA)
}

function extractQuotaKeyFromRequest (requestContext) {
    const isAuthed = Boolean(requestContext.context.authedItem)

    return getQuotaKey({
        isAuthed,
        userId: isAuthed ? requestContext.context.authedItem.id : null,
        ip: requestContext.context.req.ip,
    })
}

function addComplexity (existingComplexity, newComplexity) {
    if (!existingComplexity) {
        return newComplexity
    }

    return {
        ...existingComplexity,
        details: {
            queries: [...existingComplexity.details.queries, ...newComplexity.details.queries],
            mutations: [...existingComplexity.details.mutations, ...newComplexity.details.mutations],
        },
        queries: existingComplexity.queries + newComplexity.queries,
        mutations: existingComplexity.mutations + newComplexity.mutations,
        total: existingComplexity.total + newComplexity.total,
    }
}

module.exports = {
    extractQuotaKeyFromRequest,
    getQuotaKey,
    getQuotaLimit,
    addComplexity,
    buildQuotaKey,
}
