const { faker } = require('@faker-js/faker')

const { generateGqlQueries } = require('@open-condo/codegen/generate.gql')
const { generateGQLTestUtils } = require('@open-condo/codegen/generate.test.utils')

const { FILE_RECORD_ATTACHMENTS, FILE_RECORD_META_FIELDS } = require('../models/FileRecord')

const COMMON_FIELDS = 'id dv sender { dv fingerprint } v deletedAt newId createdBy { id name } updatedBy { id name } createdAt updatedAt'
const FILE_RECORD_FIELDS = `{ attachments ${FILE_RECORD_ATTACHMENTS} fileMeta ${FILE_RECORD_META_FIELDS} fileAdapter sourceApp fileSize fileMimeType user { id } organization { id } sourceFileRecord { id } ${COMMON_FIELDS} }`
const FILE_UPLOAD_CLIENT_FIELDS = `{ clientId name secret isEnabled ${COMMON_FIELDS} }`

const FileRecordGql = generateGqlQueries('FileRecord', FILE_RECORD_FIELDS)
const FileUploadClientGql = generateGqlQueries('FileUploadClient', FILE_UPLOAD_CLIENT_FIELDS)

const FileRecord = generateGQLTestUtils(FileRecordGql)
const FileUploadClient = generateGQLTestUtils(FileUploadClientGql)

async function createTestFileUploadClient (client, extraAttrs = {}) {
    if (!client) throw new Error('no client')
    const sender = { dv: 1, fingerprint: faker.random.alphaNumeric(8) }
    const attrs = {
        dv: 1,
        sender,
        clientId: faker.random.alphaNumeric(12),
        secret: faker.random.alphaNumeric(16),
        isEnabled: true,
        ...extraAttrs,
    }
    const obj = await FileUploadClient.create(client, attrs)
    return [obj, attrs]
}

async function updateTestFileUploadClient (client, id, extraAttrs = {}) {
    if (!client) throw new Error('no client')
    if (!id) throw new Error('no id')
    const sender = { dv: 1, fingerprint: faker.random.alphaNumeric(8) }
    const attrs = {
        dv: 1,
        sender,
        ...extraAttrs,
    }
    const obj = await FileUploadClient.update(client, id, attrs)
    return [obj, attrs]
}

module.exports = {
    FileRecord,
    FileUploadClient,
    createTestFileUploadClient,
    updateTestFileUploadClient,
}
