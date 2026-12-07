const { rewriteFileClientsCache } = require('@open-condo/files/fileClients')
const { AppClientSchema, FileClientIdSchema } = require('@open-condo/files/utils')
const { userIsAdminOrIsSupport } = require('@open-condo/keystone/access')
const { GQLError, GQLErrorCode: { BAD_USER_INPUT } } = require('@open-condo/keystone/errors')
const { historical, versioned, uuided, tracked, softDeleted, dvAndSender } = require('@open-condo/keystone/plugins')
const { GQLListSchema } = require('@open-condo/keystone/schema')

const INVALID_FILE_CLIENT_FIELD = 'INVALID_FILE_CLIENT_FIELD'


function validateFileClientField (schema) {
    return function validateInput ({ resolvedData, fieldPath, context }) {
        const value = resolvedData[fieldPath]
        if (value == null) return

        const result = schema.safeParse(value)
        if (result.success) return

        throw new GQLError({
            code: BAD_USER_INPUT,
            type: INVALID_FILE_CLIENT_FIELD,
            message: `"${fieldPath}" field validation error`,
            variable: ['data', fieldPath],
            errors: result.error.issues.map((issue) => ({
                message: issue.message,
                path: issue.path.join('.'),
            })),
        }, context)
    }
}

const FileUploadClient = new GQLListSchema('FileUploadClient', {
    schemaDoc:
        'File upload clients used by the v2 /api/files protocol. ' +
        'When FILE_UPLOAD_CLIENTS_SOURCE=database, enabled rows override FILE_UPLOAD_CONFIG.clients by clientId.',
    fields: {
        clientId: {
            schemaDoc: 'Public file client id used as meta.fileClientId and as the storage folder name',
            type: 'Text',
            isRequired: true,
            access: { create: true, read: true, update: false },
            hooks: {
                validateInput: validateFileClientField(FileClientIdSchema),
            },
        },
        name: {
            schemaDoc: 'Optional human-readable name for the file client',
            type: 'Text',
            hooks: {
                validateInput: validateFileClientField(AppClientSchema.shape.name),
            },
        },
        secret: {
            schemaDoc: 'HS256 signing secret used to sign and verify upload, attach, and download JWTs. Stored as text so it can be read back for signing.',
            type: 'Text',
            sensitive: true,
            isRequired: true,
            access: { create: true, read: true, update: false },
            hooks: {
                validateInput: validateFileClientField(AppClientSchema.shape.secret),
            },
        },
        isEnabled: {
            schemaDoc:
                'When false, this row is ignored and the env FILE_UPLOAD_CONFIG client for the same id stays in effect',
            type: 'Checkbox',
            isRequired: true,
            defaultValue: true,
        },
    },
    kmigratorOptions: {
        constraints: [
            {
                type: 'models.UniqueConstraint',
                fields: ['clientId'],
                condition: 'Q(deletedAt__isnull=True)',
                name: 'file_upload_client_unique_clientId',
            },
        ],
    },
    hooks: {
        afterChange: async () => {
            await rewriteFileClientsCache()
        },
    },
    plugins: [uuided(), versioned(), tracked(), softDeleted(), dvAndSender(), historical()],
    access: {
        read: userIsAdminOrIsSupport,
        create: userIsAdminOrIsSupport,
        update: userIsAdminOrIsSupport,
        delete: false,
        auth: true,
    },
    escapeSearch: true,
})

module.exports = {
    FileUploadClient,
}
