const { faker } = require('@faker-js/faker')

const {
    FileUploadClient,
    createTestFileUploadClient,
    updateTestFileUploadClient,
} = require('@open-condo/files/schema/utils/testSchema')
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
})
