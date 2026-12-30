/**
 * Apollo Server Plugin for Token Scopes Validation
 *
 * This plugin validates incoming requests against token scopes
 * to ensure proper authorization based on declarative scope rules.
 */

const { z } = require('zod')

const { GQLError, GQLErrorCode: { FORBIDDEN, INTERNAL_ERROR  } } = require('@open-condo/keystone/errors')
const { getLogger } = require('@open-condo/keystone/logging')
const { getReqLoggerContext } = require('@open-condo/keystone/logging/getReqLoggerContext')

const { extractQueriesAndMutationsFromRequest } = require('../utils/requests')

const logger = getLogger('token-scopes')

const tokenScopesSchema = z.union([
    z.undefined(),
    z.object({
        permissions: z.array(z.string()).min(1),
    }),
])

class ApolloTokenScopesPlugin {
    /** @type {import('@open-keystone/keystone').Keystone} */
    #keystone = null
    #tokenAccessCheck = null

    /**
     * @param keystone {import('@open-keystone/keystone').Keystone} keystone instance
     * @param tokenAccessCheck {import('./accessCheck').TokenAccessCheck | undefined} application permission registry
     */
    constructor (keystone, tokenAccessCheck) {
        this.#keystone = keystone
        this.#tokenAccessCheck = tokenAccessCheck
    }

    #throwMisconfiguredScopes (requestContext) {
        throw new GQLError({
            code: INTERNAL_ERROR,
            type: INTERNAL_ERROR,
            message: 'Request is rejected because current session scopes are misconfigured',
            messageForUser: 'api.global.tokenScopes.INTERNAL_ERROR',
        }, requestContext.context)
    }

    #throwForbiddenOperation (requestContext, operation) {
        const req = requestContext?.context?.req
        const tokenMeta = req?.session?.keystoneSessionMeta
        logger.warn({
            msg: 'request rejected by token scopes',
            operation: operation ? { type: operation.type, name: operation.name } : undefined,
            token: tokenMeta ? {
                source: tokenMeta.source,
                provider: tokenMeta.provider,
                clientID: tokenMeta.clientID,
                permissions: tokenMeta._scopes?.permissions,
            } : undefined,
            userId: req?.session?.keystoneItemId,
            sessionId: req?.sessionID,
            ...(req ? getReqLoggerContext(req) : {}),
        })

        throw new GQLError({
            code: FORBIDDEN,
            type: FORBIDDEN,
            message: 'Request is rejected because it contains queries or mutations, not allowed for current session scopes',
            messageForUser: 'api.global.tokenScopes.FORBIDDEN',
        }, requestContext.context)
    }

    async #checkPermissionScopes (tokenScopes, operations, requestContext) {
        if (!this.#tokenAccessCheck) {
            this.#throwMisconfiguredScopes(requestContext)
        }

        for (const op of operations) {
            let allowed
            try {
                allowed = await this.#tokenAccessCheck.checkOperation(
                    tokenScopes.permissions,
                    op,
                    requestContext.context
                )
            } catch (error) {
                if (error instanceof Error && error.message.startsWith('TokenAccessCheck: unknown permission')) {
                    this.#throwMisconfiguredScopes(requestContext)
                }
                throw error
            }

            if (!allowed) {
                this.#throwForbiddenOperation(requestContext, op)
            }
        }
    }

    async #processIncomingRequest (requestContext) {
        const { mutations, queries, subscriptions } = extractQueriesAndMutationsFromRequest(requestContext)

        // Token meta is stored in session, accessible via authedItem
        const tokenMeta = requestContext?.context?.req?.session?.keystoneSessionMeta
        const tokenScopes = tokenMeta?._scopes

        try {
            tokenScopesSchema.parse(tokenScopes)
        } catch (error) {
            if (error instanceof z.ZodError) {
                this.#throwMisconfiguredScopes(requestContext)
            }
            throw error
        }

        // If no token scopes are provided - request will continue as is
        if (!tokenScopes) {
            return
        }

        if (subscriptions.length) {
            this.#throwForbiddenOperation(requestContext, { type: 'subscription', name: subscriptions[0].name })
        }

        const operations = [
            ...mutations.map(m => ({ type: 'mutation', name: m.name, args: m.args, selectionSet: m.selectionSet })),
            ...queries.map(q => ({ type: 'query', name: q.name, args: q.args, selectionSet: q.selectionSet })),
        ].filter(operation => operation.name !== '__typename')

        // NOTE: __typename is a harmless meta-field and is filtered out above,
        // since GraphQL clients (e.g. Apollo Client) may add it automatically
        const introspectionOperation = operations.find(operation => operation.name === '__schema' || operation.name === '__type')
        if (introspectionOperation) {
            this.#throwForbiddenOperation(requestContext, introspectionOperation)
        }

        await this.#checkPermissionScopes(tokenScopes, operations, requestContext)
    }

    requestDidStart () {
        return {
            didResolveOperation: async (requestContext) => {
                await this.#processIncomingRequest(requestContext)
            },
        }
    }
}

module.exports = {
    ApolloTokenScopesPlugin,
}
