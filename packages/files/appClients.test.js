const {
    mergeAppClients,
    SOURCE_ENV,
    SOURCE_DATABASE,
} = require('./appClients')

const AppClientsTests = () => {
    describe('appClients merge', () => {
        test('db secret wins for the same clientId', () => {
            const envClients = {
                condo: { secret: 'env-secret-value', name: 'env-name' },
            }
            const dbRows = [
                { clientId: 'condo', secret: 'db-secret-value', name: 'db-name' },
            ]
            expect(mergeAppClients(envClients, dbRows)).toEqual({
                condo: { secret: 'db-secret-value', name: 'db-name' },
            })
        })

        test('unknown db clientId is added', () => {
            const envClients = {
                condo: { secret: 'env-secret-value' },
            }
            const dbRows = [
                { clientId: 'miniapp', secret: 'miniapp-secret' },
            ]
            expect(mergeAppClients(envClients, dbRows)).toEqual({
                condo: { secret: 'env-secret-value' },
                miniapp: { secret: 'miniapp-secret' },
            })
        })

        test('disabled rows are not passed in so env secret remains', () => {
            const envClients = {
                condo: { secret: 'env-secret-value' },
            }
            expect(mergeAppClients(envClients, [])).toEqual({
                condo: { secret: 'env-secret-value' },
            })
        })

        test('env mode ignores db conceptually (merge not called with db rows)', () => {
            expect(SOURCE_ENV).toEqual('env')
            expect(SOURCE_DATABASE).toEqual('database')
            const envClients = {
                condo: { secret: 'env-only-secret' },
            }
            expect(mergeAppClients(envClients, null)).toEqual({
                condo: { secret: 'env-only-secret' },
            })
        })

        test('db row without name does not keep env name', () => {
            const envClients = {
                condo: { secret: 'env-secret-value', name: 'env-name' },
            }
            const dbRows = [
                { clientId: 'condo', secret: 'db-secret-value' },
            ]
            expect(mergeAppClients(envClients, dbRows)).toEqual({
                condo: { secret: 'db-secret-value' },
            })
        })

        test('skips invalid db rows', () => {
            const envClients = { condo: { secret: 'env-secret-value' } }
            const dbRows = [
                null,
                { clientId: 'broken' },
                { secret: 'no-id-secret' },
                { clientId: 'ok', secret: 'ok-secret-value' },
            ]
            expect(mergeAppClients(envClients, dbRows)).toEqual({
                condo: { secret: 'env-secret-value' },
                ok: { secret: 'ok-secret-value' },
            })
        })
    })
}

module.exports = { AppClientsTests }
