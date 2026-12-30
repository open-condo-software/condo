jest.mock('@condo/domains/common/utils/tokenAccess', () => {
    const { TokenAccessCheck } = require('@open-condo/keystone/apolloServerPlugins')
    const tokenAccessCheck = new TokenAccessCheck()
    tokenAccessCheck.permissions.set('canReadTickets', {})
    tokenAccessCheck.permissions.set('canCreateIncident', {})
    return { tokenAccessCheck }
})

const { extractGrantedPermissionScopes, extractPermissionScopes, renderConsentPage } = require('./permissionScopes')

describe('OIDC permission scopes', () => {
    test('extracts only known permission scopes', () => {
        expect(extractPermissionScopes('openid canReadTickets canUnknown canCreateIncident')).toEqual([
            'canReadTickets',
            'canCreateIncident',
        ])
    })

    test('extracts permissions granted to OAuth resources', () => {
        expect(extractGrantedPermissionScopes({
            resources: {
                'https://condo.example.com/api': 'openid canReadTickets canUnknown',
                'https://mcp.example.com': 'canCreateIncident',
            },
        }, 'https://condo.example.com/api')).toEqual(['canReadTickets'])
        expect(extractGrantedPermissionScopes({
            resources: {
                'https://condo.example.com/api': 'openid canReadTickets canUnknown',
                'https://mcp.example.com': 'canCreateIncident',
            },
        }, 'https://mcp.example.com')).toEqual(['canCreateIncident'])
        expect(extractGrantedPermissionScopes({
            resources: {
                'https://condo.example.com/api': 'canReadTickets',
            },
        })).toEqual([])
    })

    test('extracts permissions for array audiences', () => {
        expect(extractGrantedPermissionScopes({
            resources: {
                'https://condo.example.com/api': 'canReadTickets',
                'https://mcp.example.com': 'canCreateIncident',
            },
        }, ['https://condo.example.com/api', 'https://mcp.example.com'])).toEqual([
            'canReadTickets',
            'canCreateIncident',
        ])
    })

    test('escapes client input in consent page', () => {
        const html = renderConsentPage({
            uid: 'uid',
            clientId: '<script>alert(1)</script>',
            permissions: ['canReadTickets'],
        })

        expect(html).not.toContain('<script>alert(1)</script>')
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    })
})
