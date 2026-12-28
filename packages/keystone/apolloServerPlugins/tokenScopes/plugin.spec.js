const { parse } = require('graphql')

const loader = require('@open-condo/locales/loader')


const { TokenAccessCheck } = require('./accessCheck')
const { ApolloTokenScopesPlugin } = require('./plugin')

const { GQL_LIST_SCHEMA_TYPE } = require('../../schema')

jest.mock('@open-condo/locales/loader')
loader.getTranslations.mockReturnValue({
    'api.global.tokenScopes.FORBIDDEN': 'Forbidden by token scopes',
    'api.global.tokenScopes.INTERNAL_ERROR': 'Invalid token scopes',
})

function createRequestContext (document, scopes, variables = {}) {
    return {
        document: parse(document),
        request: { variables },
        context: {
            req: {
                session: {
                    keystoneSessionMeta: scopes === undefined ? {} : { _scopes: scopes },
                },
            },
        },
    }
}

function createTokenAccessCheck ({ check } = {}) {
    const tokenAccessCheck = new TokenAccessCheck({
        permissions: check ? { canManageTickets: { check } } : {},
    })
    tokenAccessCheck.preprocessor(GQL_LIST_SCHEMA_TYPE, 'Ticket', {})
    tokenAccessCheck.build({
        lists: {
            Ticket: {
                gqlNames: {
                    listQueryName: 'allTickets',
                    itemQueryName: 'Ticket',
                    listQueryMetaName: '_allTicketsMeta',
                    listMetaName: '_TicketsMeta',
                    createMutationName: 'createTicket',
                    createManyMutationName: 'createTickets',
                    updateMutationName: 'updateTicket',
                    updateManyMutationName: 'updateTickets',
                    deleteMutationName: 'deleteTicket',
                    deleteManyMutationName: 'deleteTickets',
                },
            },
        },
    })
    return tokenAccessCheck
}

async function resolveOperation (plugin, requestContext) {
    return await plugin.requestDidStart().didResolveOperation(requestContext)
}

describe('ApolloTokenScopesPlugin', () => {
    test('passes unscoped sessions', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())

        await expect(resolveOperation(plugin, createRequestContext(
            'query { allTickets { id } }',
            undefined
        ))).resolves.toBeUndefined()
    })

    test('rejects legacy operation scopes as misconfigured', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())
        const scopes = [{ gqlOperationType: 'query' }]

        await expect(resolveOperation(plugin, createRequestContext(
            'query { allTickets { id } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'INTERNAL_ERROR' } })
    })

    test('allows operations covered by permissions', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())
        const scopes = { permissions: ['canReadTickets'] }

        await expect(resolveOperation(plugin, createRequestContext(
            'query { allTickets { id } }',
            scopes
        ))).resolves.toBeUndefined()
        await expect(resolveOperation(plugin, createRequestContext(
            'mutation { updateTicket(id: "1", data: {}) { id } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    })

    test('passes operation arguments to application hooks', async () => {
        const check = jest.fn(({ operation }) => Boolean(operation.args?.data?.deletedAt))
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck({ check }))
        const scopes = { permissions: ['canManageTickets'] }

        await expect(resolveOperation(plugin, createRequestContext(
            'mutation SoftDelete($data: TicketUpdateInput!) { updateTicket(id: "1", data: $data) { id } }',
            scopes,
            { data: { deletedAt: '2026-01-01' } }
        ))).resolves.toBeUndefined()
        expect(check).toHaveBeenCalledWith(expect.objectContaining({
            permission: 'canManageTickets',
            operation: expect.objectContaining({
                type: 'mutation',
                name: 'updateTicket',
                args: expect.objectContaining({
                    data: { deletedAt: '2026-01-01' },
                }),
            }),
        }))
    })

    test('rejects subscriptions and introspection in scoped sessions', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())
        const scopes = { permissions: ['canReadTickets'] }

        await expect(resolveOperation(plugin, createRequestContext(
            'subscription { ticketChanged { id } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
        await expect(resolveOperation(plugin, createRequestContext(
            'query { __schema { types { name } } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    })

    test('checks operations hidden inside fragments', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())
        const scopes = { permissions: ['canReadTickets'] }

        await expect(resolveOperation(plugin, createRequestContext(
            'query { ...Frag } fragment Frag on Query { allTickets { id } }',
            scopes
        ))).resolves.toBeUndefined()

        await expect(resolveOperation(plugin, createRequestContext(
            'mutation { ...Frag } fragment Frag on Mutation { updateTicket(id: "1", data: {}) { id } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })

        await expect(resolveOperation(plugin, createRequestContext(
            'mutation { ... on Mutation { updateTicket(id: "1", data: {}) { id } } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })

        await expect(resolveOperation(plugin, createRequestContext(
            'query { ...IntroFrag } fragment IntroFrag on Query { __schema { types { name } } }',
            scopes
        ))).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    })

    test('allows __typename in scoped sessions', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())
        const scopes = { permissions: ['canReadTickets'] }

        await expect(resolveOperation(plugin, createRequestContext(
            'query { allTickets { id __typename } __typename }',
            scopes
        ))).resolves.toBeUndefined()
    })

    test('rejects malformed scopes as internal errors', async () => {
        const plugin = new ApolloTokenScopesPlugin(null, createTokenAccessCheck())

        await expect(resolveOperation(plugin, createRequestContext(
            'query { allTickets { id } }',
            { permissions: [] }
        ))).rejects.toMatchObject({ extensions: { code: 'INTERNAL_ERROR' } })
    })
})
