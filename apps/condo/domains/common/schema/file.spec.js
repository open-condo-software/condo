const fs = require('fs')
const path = require('path')

const index = require('@app/condo/index')
const { faker } = require('@faker-js/faker')
const FormData = require('form-data')
const jwt = require('jsonwebtoken')

const conf = require('@open-condo/config')
const { clearFileClientsCache } = require('@open-condo/files/fileClients')
const { FileClientsTests } = require('@open-condo/files/fileClients.test')
const { FileMiddlewareTests } = require('@open-condo/files/fileMiddleware.test')
const {
    FileUploadClient,
    createTestFileUploadClient,
    updateTestFileUploadClient,
} = require('@open-condo/files/schema/utils/testSchema')
const { FileMiddlewareUtilsTests } = require('@open-condo/files/utils.test')
const { fetch } = require('@open-condo/keystone/fetch')
const { makeClient, makeLoggedInAdminClient, setFakeClientMode } = require('@open-condo/keystone/test.utils')

const { createTestOrganization } = require('@condo/domains/organization/utils/testSchema')
const { makeClientWithNewRegisteredAndLoggedInUser, User } = require('@condo/domains/user/utils/testSchema')

const TEST_FILE = path.resolve(conf['PROJECT_ROOT'], 'apps/condo/domains/common/test-assets/dino.png')

setFakeClientMode(index, { excludeApps: ['NextApp', 'AdminUIApp'] })

describe('external file middleware tests', () => {
    FileMiddlewareTests(TEST_FILE, User, makeClientWithNewRegisteredAndLoggedInUser, createTestOrganization)
})

describe('external file middleware utils', () => {
    FileMiddlewareUtilsTests()
})

describe('app clients resolver', () => {
    FileClientsTests()
})

describe('FILE_UPLOAD_CLIENTS_SOURCE=database', () => {
    const PREV_SOURCE = process.env.FILE_UPLOAD_CLIENTS_SOURCE
    let admin
    let filestream
    let serverUrl
    let envClientId
    let envSecret

    function restoreSource () {
        if (PREV_SOURCE === undefined) {
            delete process.env.FILE_UPLOAD_CLIENTS_SOURCE
        } else {
            process.env.FILE_UPLOAD_CLIENTS_SOURCE = PREV_SOURCE
        }
    }

    beforeAll(async () => {
        process.env.FILE_UPLOAD_CLIENTS_SOURCE = 'database'
        admin = await makeLoggedInAdminClient()
        filestream = fs.readFileSync(TEST_FILE)
        const client = await makeClient()
        serverUrl = `${client.serverUrl}/api/files/upload`
        const envClients = JSON.parse(conf['FILE_UPLOAD_CONFIG']).clients
        envClientId = Object.keys(envClients)[0]
        envSecret = envClients[envClientId].secret
    })

    afterEach(async () => {
        try {
            await clearFileClientsCache()
        } finally {
            restoreSource()
        }
    })

    async function uploadWithClientId (fileClientId) {
        process.env.FILE_UPLOAD_CLIENTS_SOURCE = 'database'
        const form = new FormData()
        form.append('file', filestream, 'dino.png')
        form.append('meta', JSON.stringify({
            user: { id: admin.user.id },
            fileClientId,
            modelNames: ['Ticket'],
            dv: 1,
            sender: { dv: 1, fingerprint: 'test-runner' },
        }))
        return fetch(serverUrl, {
            method: 'POST',
            body: form,
            headers: { Cookie: admin.getCookie() },
        })
    }

    async function signatureFor (fileClientId) {
        const uploadResponse = await uploadWithClientId(fileClientId)
        expect(uploadResponse.status).toEqual(200)
        const body = await uploadResponse.json()
        return body.data.files[0].signature
    }

    test('db secret overrides env for same clientId', async () => {
        const existing = await FileUploadClient.getAll(admin, {
            clientId: envClientId,
            deletedAt: null,
        })
        for (const row of existing) {
            await updateTestFileUploadClient(admin, row.id, {
                deletedAt: new Date().toISOString(),
            })
        }

        const before = await signatureFor(envClientId)
        expect(() => jwt.verify(before, envSecret, { algorithms: ['HS256'] })).not.toThrow()

        const dbSecret = faker.random.alphaNumeric(24)
        const [created] = await createTestFileUploadClient(admin, {
            clientId: envClientId,
            secret: dbSecret,
            isEnabled: true,
        })

        const after = await signatureFor(envClientId)
        expect(() => jwt.verify(after, dbSecret, { algorithms: ['HS256'] })).not.toThrow()
        expect(() => jwt.verify(after, envSecret, { algorithms: ['HS256'] })).toThrow()

        await updateTestFileUploadClient(admin, created.id, {
            deletedAt: new Date().toISOString(),
        })
    })

    test('db-only clientId is accepted', async () => {
        const dbOnlyId = `dbonly${faker.random.alphaNumeric(8)}`
        const dbSecret = faker.random.alphaNumeric(24)
        const primed = await uploadWithClientId(dbOnlyId)
        expect(primed.status).not.toEqual(200)

        const [created] = await createTestFileUploadClient(admin, {
            clientId: dbOnlyId,
            secret: dbSecret,
            isEnabled: true,
        })

        const signature = await signatureFor(dbOnlyId)
        expect(() => jwt.verify(signature, dbSecret, { algorithms: ['HS256'] })).not.toThrow()

        await updateTestFileUploadClient(admin, created.id, {
            deletedAt: new Date().toISOString(),
        })
    })

    test('disabled db row keeps env secret', async () => {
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

        const enabledSignature = await signatureFor(envClientId)
        expect(() => jwt.verify(enabledSignature, envSecret, { algorithms: ['HS256'] })).toThrow()

        await updateTestFileUploadClient(admin, rowId, { isEnabled: false })

        const disabledSignature = await signatureFor(envClientId)
        expect(() => jwt.verify(disabledSignature, envSecret, { algorithms: ['HS256'] })).not.toThrow()
    })
})
