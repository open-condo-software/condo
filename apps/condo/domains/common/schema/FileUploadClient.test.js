const fs = require('fs')
const path = require('path')

const { faker } = require('@faker-js/faker')
const FormData = require('form-data')
const jwt = require('jsonwebtoken')

const conf = require('@open-condo/config')
const {
    clearAppClientsCache,
    getAppClients,
} = require('@open-condo/files/appClients')
const {
    FileUploadClient,
    createTestFileUploadClient,
    updateTestFileUploadClient,
} = require('@open-condo/files/schema/utils/testSchema')
const { fetch } = require('@open-condo/keystone/fetch')
const { getSchemaCtx } = require('@open-condo/keystone/schema')
const {
    makeClient,
    makeLoggedInAdminClient,
    expectToThrowAuthenticationErrorToObj,
    expectToThrowAuthenticationErrorToObjects,
    expectToThrowAccessDeniedErrorToObj,
    expectToThrowAccessDeniedErrorToObjects,
    expectToThrowUniqueConstraintViolationError,
    expectToThrowGQLError,
    expectToThrowGraphQLRequestError,
} = require('@open-condo/keystone/test.utils')

const {
    makeClientWithNewRegisteredAndLoggedInUser,
    makeClientWithSupportUser,
} = require('@condo/domains/user/utils/testSchema')

const TEST_FILE = path.resolve(conf['PROJECT_ROOT'], 'apps/condo/domains/common/test-assets/dino.png')
const PREV_SOURCE = process.env.FILE_UPLOAD_CLIENTS_SOURCE
const DV_AND_SENDER = { dv: 1, sender: { dv: 1, fingerprint: 'test-runner' } }

describe('FileUploadClient', () => {
    let admin
    let support
    let user
    let anonymous

    beforeAll(async () => {
        admin = await makeLoggedInAdminClient()
        support = await makeClientWithSupportUser()
        user = await makeClientWithNewRegisteredAndLoggedInUser()
        anonymous = await makeClient()
    })

    afterEach(async () => {
        if (PREV_SOURCE === undefined) {
            delete process.env.FILE_UPLOAD_CLIENTS_SOURCE
        } else {
            process.env.FILE_UPLOAD_CLIENTS_SOURCE = PREV_SOURCE
        }
        await clearAppClientsCache()
    })

    describe('CRUD', () => {
        describe('Create', () => {
            test('admin can', async () => {
                const [obj, attrs] = await createTestFileUploadClient(admin)
                expect(obj.id).toBeDefined()
                expect(obj.clientId).toEqual(attrs.clientId)
                expect(obj.secret).toEqual(attrs.secret)
                expect(obj.isEnabled).toBeTruthy()
            })

            test('support can', async () => {
                const [obj] = await createTestFileUploadClient(support)
                expect(obj.id).toBeDefined()
            })

            test('user cannot', async () => {
                await expectToThrowAccessDeniedErrorToObj(async () => {
                    await createTestFileUploadClient(user)
                })
            })

            test('anonymous cannot', async () => {
                await expectToThrowAuthenticationErrorToObj(async () => {
                    await createTestFileUploadClient(anonymous)
                })
            })
        })

        describe('Read', () => {
            test('admin can', async () => {
                const [created] = await createTestFileUploadClient(admin)
                const objs = await FileUploadClient.getAll(admin, { id: created.id })
                expect(objs).toHaveLength(1)
                expect(objs[0].id).toEqual(created.id)
            })

            test('support can', async () => {
                const [created] = await createTestFileUploadClient(admin)
                const objs = await FileUploadClient.getAll(support, { id: created.id })
                expect(objs).toHaveLength(1)
            })

            test('user cannot', async () => {
                await createTestFileUploadClient(admin)
                await expectToThrowAccessDeniedErrorToObjects(async () => {
                    await FileUploadClient.getAll(user, {})
                })
            })

            test('anonymous cannot', async () => {
                await expectToThrowAuthenticationErrorToObjects(async () => {
                    await FileUploadClient.getAll(anonymous, {})
                })
            })
        })

        describe('Update', () => {
            test('admin can', async () => {
                const [created] = await createTestFileUploadClient(admin)
                const [updated] = await updateTestFileUploadClient(admin, created.id, {
                    isEnabled: false,
                })
                expect(updated.isEnabled).toBeFalsy()
            })

            test('user cannot', async () => {
                const [created] = await createTestFileUploadClient(admin)
                await expectToThrowAccessDeniedErrorToObj(async () => {
                    await updateTestFileUploadClient(user, created.id, { isEnabled: false })
                })
            })

            test('clientId and secret cannot be changed', async () => {
                const [created] = await createTestFileUploadClient(admin)
                await expectToThrowGraphQLRequestError(async () => {
                    await updateTestFileUploadClient(admin, created.id, {
                        clientId: faker.random.alphaNumeric(12),
                    })
                }, 'Field "clientId" is not defined by type "FileUploadClientUpdateInput"')
                await expectToThrowGraphQLRequestError(async () => {
                    await updateTestFileUploadClient(admin, created.id, {
                        secret: faker.random.alphaNumeric(16),
                    })
                }, 'Field "secret" is not defined by type "FileUploadClientUpdateInput"')
            })
        })
    })

    describe('Validation', () => {
        test('rejects invalid clientId', async () => {
            await expectToThrowGQLError(async () => {
                await createTestFileUploadClient(admin, { clientId: 'bad client id' })
            }, {
                code: 'BAD_USER_INPUT',
                type: 'INVALID_FILE_CLIENT_FIELD',
                message: '"clientId" field validation error',
                variable: ['data', 'clientId'],
            })
        })

        test('rejects too long secret', async () => {
            await expectToThrowGQLError(async () => {
                await createTestFileUploadClient(admin, { secret: 'x'.repeat(513) })
            }, {
                code: 'BAD_USER_INPUT',
                type: 'INVALID_FILE_CLIENT_FIELD',
                message: '"secret" field validation error',
                variable: ['data', 'secret'],
            })
        })

        test('rejects short secret', async () => {
            await expectToThrowGQLError(async () => {
                await createTestFileUploadClient(admin, { secret: 'short' })
            }, {
                code: 'BAD_USER_INPUT',
                type: 'INVALID_FILE_CLIENT_FIELD',
                message: '"secret" field validation error',
                variable: ['data', 'secret'],
            })
        })

        test('rejects short name', async () => {
            await expectToThrowGQLError(async () => {
                await createTestFileUploadClient(admin, { name: 'ab' })
            }, {
                code: 'BAD_USER_INPUT',
                type: 'INVALID_FILE_CLIENT_FIELD',
                message: '"name" field validation error',
                variable: ['data', 'name'],
            })
        })

        test('unique clientId among non-deleted', async () => {
            const clientId = faker.random.alphaNumeric(12)
            await createTestFileUploadClient(admin, { clientId })
            await expectToThrowUniqueConstraintViolationError(async () => {
                await createTestFileUploadClient(admin, { clientId })
            }, 'file_upload_client_unique_clientId')
        })
    })

    describe('FILE_UPLOAD_CLIENTS_SOURCE=database', () => {
        let filestream
        let serverUrl
        let envClientId
        let envSecret

        beforeAll(async () => {
            filestream = fs.readFileSync(TEST_FILE)
            const client = await makeClient()
            serverUrl = `${client.serverUrl}/api/files/upload`
            const envClients = JSON.parse(conf['FILE_UPLOAD_CONFIG']).clients
            envClientId = Object.keys(envClients)[0]
            envSecret = envClients[envClientId].secret
        })

        async function uploadWithClientId (fileClientId) {
            const form = new FormData()
            form.append('file', filestream, 'dino.png')
            form.append('meta', JSON.stringify({
                user: { id: admin.user.id },
                fileClientId,
                modelNames: ['Ticket'],
                ...DV_AND_SENDER,
            }))
            return fetch(serverUrl, {
                method: 'POST',
                body: form,
                headers: { Cookie: admin.getCookie() },
            })
        }

        test('db secret overrides env for same clientId', async () => {
            process.env.FILE_UPLOAD_CLIENTS_SOURCE = 'database'
            await clearAppClientsCache()

            const existing = await FileUploadClient.getAll(admin, {
                clientId: envClientId,
                deletedAt: null,
            })
            for (const row of existing) {
                await updateTestFileUploadClient(admin, row.id, {
                    deletedAt: new Date().toISOString(),
                })
            }

            const { keystone } = await getSchemaCtx('FileUploadClient')
            await getAppClients({ keystone })

            const dbSecret = faker.random.alphaNumeric(24)
            await createTestFileUploadClient(admin, {
                clientId: envClientId,
                secret: dbSecret,
                isEnabled: true,
            })

            const clients = await getAppClients({ keystone })
            expect(clients[envClientId].secret).toEqual(dbSecret)

            const uploadResponse = await uploadWithClientId(envClientId)
            expect(uploadResponse.status).toEqual(200)
            const body = await uploadResponse.json()
            const signature = body.data.files[0].signature

            expect(() => jwt.verify(signature, dbSecret, { algorithms: ['HS256'] })).not.toThrow()
            expect(() => jwt.verify(signature, envSecret, { algorithms: ['HS256'] })).toThrow()
        })

        test('db-only clientId is accepted', async () => {
            process.env.FILE_UPLOAD_CLIENTS_SOURCE = 'database'
            await clearAppClientsCache()

            const { keystone } = await getSchemaCtx('FileUploadClient')
            await getAppClients({ keystone })

            const dbOnlyId = `dbonly${faker.random.alphaNumeric(8)}`
            const dbSecret = faker.random.alphaNumeric(24)
            await createTestFileUploadClient(admin, {
                clientId: dbOnlyId,
                secret: dbSecret,
                isEnabled: true,
            })

            const uploadResponse = await uploadWithClientId(dbOnlyId)
            expect(uploadResponse.status).toEqual(200)
            const body = await uploadResponse.json()
            const signature = body.data.files[0].signature
            expect(() => jwt.verify(signature, dbSecret, { algorithms: ['HS256'] })).not.toThrow()
        })

        test('disabled db row keeps env secret', async () => {
            process.env.FILE_UPLOAD_CLIENTS_SOURCE = 'database'
            await clearAppClientsCache()

            const dbSecret = faker.random.alphaNumeric(24)
            const existing = await FileUploadClient.getAll(admin, {
                clientId: envClientId,
                deletedAt: null,
            })
            let rowId
            if (existing.length) {
                rowId = existing[0].id
                await updateTestFileUploadClient(admin, rowId, { isEnabled: true })
            } else {
                const [row] = await createTestFileUploadClient(admin, {
                    clientId: envClientId,
                    secret: dbSecret,
                    isEnabled: true,
                })
                rowId = row.id
            }

            const { keystone } = await getSchemaCtx('FileUploadClient')
            await getAppClients({ keystone })
            await updateTestFileUploadClient(admin, rowId, { isEnabled: false })

            const clients = await getAppClients({ keystone })
            expect(clients[envClientId].secret).toEqual(envSecret)
        })
    })
})
