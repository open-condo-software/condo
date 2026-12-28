const { TokenAccessCheck } = require('./accessCheck')

const { GQL_CUSTOM_SCHEMA_TYPE, GQL_LIST_SCHEMA_TYPE } = require('../../schema')


async function canReadTickets () {}
async function canManageTickets () {}
async function canShareTicket () {}

function createTicketList () {
    return {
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
    }
}

function registerTicketSchema (tokenAccessCheck) {
    tokenAccessCheck.preprocessor(GQL_LIST_SCHEMA_TYPE, 'Ticket', {
        access: {
            read: canReadTickets,
            create: canManageTickets,
            update: canManageTickets,
            delete: false,
        },
    })
}

function buildTokenAccessCheck (config) {
    const tokenAccessCheck = new TokenAccessCheck(config)
    registerTicketSchema(tokenAccessCheck)
    tokenAccessCheck.build({ lists: { Ticket: createTicketList() } })
    return tokenAccessCheck
}

describe('TokenAccessCheck', () => {
    test('generates list permissions from schema access function names', () => {
        const tokenAccessCheck = buildTokenAccessCheck()

        expect(tokenAccessCheck.permissions.get('canReadTickets').operations).toEqual(new Set([
            'query:allTickets',
            'query:Ticket',
            'query:_allTicketsMeta',
            'query:_TicketsMeta',
        ]))
        expect(tokenAccessCheck.permissions.get('canManageTickets').operations).toEqual(new Set([
            'mutation:createTicket',
            'mutation:createTickets',
            'mutation:updateTicket',
            'mutation:updateTickets',
        ]))
    })


    test('unwraps original access hidden by schema plugin wrappers', () => {
        async function wrappedAccess () {}
        wrappedAccess.originalAccess = {
            read: canReadTickets,
            create: canManageTickets,
            update: false,
            delete: false,
        }

        const tokenAccessCheck = new TokenAccessCheck()
        tokenAccessCheck.preprocessor(GQL_LIST_SCHEMA_TYPE, 'Ticket', { access: wrappedAccess })
        tokenAccessCheck.build({ lists: { Ticket: createTicketList() } })

        expect(tokenAccessCheck.permissions.get('canReadTickets').operations).toContain('query:allTickets')
        expect(tokenAccessCheck.permissions.get('canManageTickets').operations).toContain('mutation:createTicket')
    })

    test('generates custom service permissions from schema access function names', () => {
        const tokenAccessCheck = new TokenAccessCheck()
        tokenAccessCheck.preprocessor(GQL_CUSTOM_SCHEMA_TYPE, 'ShareTicketService', {
            mutations: [{
                access: canShareTicket,
                schema: 'shareTicket(data: ShareTicketInput!): ShareTicketOutput',
            }],
        })
        tokenAccessCheck.build({ lists: {} })

        expect(tokenAccessCheck.permissions.get('canShareTicket').operations).toEqual(new Set([
            'mutation:shareTicket',
        ]))
    })

    test('infers explicitly declared operation types from registered schema operations', async () => {
        const tokenAccessCheck = buildTokenAccessCheck({
            permissions: {
                canCreateTicket: {
                    operations: ['createTicket'],
                },
            },
        })

        expect(tokenAccessCheck.permissions.get('canCreateTicket').operations).toEqual(new Set([
            'mutation:createTicket',
        ]))
        await expect(tokenAccessCheck.checkOperation(
            ['canCreateTicket'],
            { type: 'mutation', name: 'createTicket' },
            {}
        )).resolves.toBe(true)
        await expect(tokenAccessCheck.checkOperation(
            ['canCreateTicket'],
            { type: 'mutation', name: 'updateTicket' },
            {}
        )).resolves.toBe(false)
    })

    test('uses application hook to evaluate operation arguments', async () => {
        const check = jest.fn(({ operation }) => Boolean(operation.args?.data?.deletedAt))
        const tokenAccessCheck = buildTokenAccessCheck({
            permissions: {
                canManageTickets: { check },
            },
        })

        await expect(tokenAccessCheck.checkOperation(
            ['canManageTickets'],
            { type: 'mutation', name: 'updateTicket', args: { data: { deletedAt: '2026-01-01' } } },
            {}
        )).resolves.toBe(true)
        await expect(tokenAccessCheck.checkOperation(
            ['canManageTickets'],
            { type: 'mutation', name: 'updateTicket', args: { data: { name: 'x' } } },
            {}
        )).resolves.toBe(false)
        expect(check).toHaveBeenCalledTimes(2)
    })

    test('fails fast for unknown operations in custom permission declarations', () => {
        expect(() => buildTokenAccessCheck({
            permissions: {
                canCreateTicket: {
                    operations: ['createUnknownTicket'],
                },
            },
        })).toThrow('unknown operation')
    })

    test('creates scope payload and intersects it with parent scoped token', () => {
        const tokenAccessCheck = buildTokenAccessCheck({
            permissions: {
                canCreateTicket: { operations: ['createTicket'] },
            },
        })

        expect(tokenAccessCheck.createScopePayload(
            { session: { keystoneSessionMeta: {} } },
            ['canReadTickets', 'canCreateTicket']
        )).toEqual({
            v: 2,
            permissions: ['canReadTickets', 'canCreateTicket'],
        })

        expect(tokenAccessCheck.createScopePayload(
            { session: { keystoneSessionMeta: { _scopes: { v: 2, permissions: ['canCreateTicket'] } } } },
            ['canReadTickets', 'canCreateTicket']
        )).toEqual({
            v: 2,
            permissions: ['canCreateTicket'],
        })

        expect(tokenAccessCheck.createScopePayload(
            { session: { keystoneSessionMeta: { _scopes: { v: 2, permissions: ['canReadTickets'] } } } },
            ['canCreateTicket']
        )).toBeNull()
    })
})
