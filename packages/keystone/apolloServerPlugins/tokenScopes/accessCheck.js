const { parse } = require('graphql')

const { GQL_CUSTOM_SCHEMA_TYPE, GQL_LIST_SCHEMA_TYPE } = require('../../schema')

const CRUD_OPERATION_GQL_NAMES = {
    read: [
        ['query', 'listQueryName'],
        ['query', 'itemQueryName'],
        ['query', 'listQueryMetaName'],
        ['query', 'listMetaName'],
    ],
    create: [
        ['mutation', 'createMutationName'],
        ['mutation', 'createManyMutationName'],
    ],
    update: [
        ['mutation', 'updateMutationName'],
        ['mutation', 'updateManyMutationName'],
    ],
    delete: [
        ['mutation', 'deleteMutationName'],
        ['mutation', 'deleteManyMutationName'],
    ],
}

function operationKey (type, name) {
    return `${type}:${name}`
}

function isPermissionName (name) {
    return typeof name === 'string' && /^can[A-Z]/.test(name)
}


function unwrapPluginAccess (access) {
    while (typeof access === 'function' && access.originalAccess) {
        access = access.originalAccess
    }
    return access
}

function getAccessPermissionName (access) {
    if (typeof access !== 'function') return null
    return isPermissionName(access.name) ? access.name : null
}

function getCustomOperationName (schema) {
    const match = schema.match(/^\s*([A-Za-z_]\w*)\s*\(/)
    if (match) return match[1]
    return parse(`type t { ${schema} }`).definitions[0].fields[0].name.value
}

class TokenAccessCheck {
    constructor ({ permissions = {} } = {}) {
        this.customPermissions = permissions
        this.listSchemas = new Map()
        this.customOperations = new Map()
        this.permissions = new Map()
        this.operationTypes = new Map()
        this.compiled = false

        this.preprocessor = (schemaType, name, schema) => {
            this.registerSchema(schemaType, name, schema)
            return schema
        }
    }

    registerSchema (schemaType, name, schema) {
        if (schemaType === GQL_LIST_SCHEMA_TYPE) {
            this.listSchemas.set(name, { access: unwrapPluginAccess(schema.access) })
            return
        }

        if (schemaType !== GQL_CUSTOM_SCHEMA_TYPE) return

        for (const [operationsKey, type] of [['queries', 'query'], ['mutations', 'mutation']]) {
            for (const operation of schema[operationsKey] || []) {
                if (!operation.access) continue
                const operationName = getCustomOperationName(operation.schema)
                this.customOperations.set(`${type}:${operationName}`, {
                    type,
                    name: operationName,
                    permission: getAccessPermissionName(operation.access),
                })
            }
        }
    }

    _addOperationType (type, name) {
        if (!this.operationTypes.has(name)) this.operationTypes.set(name, new Set())
        this.operationTypes.get(name).add(type)
    }

    _getPermissionEntry (permission) {
        if (!this.permissions.has(permission)) {
            this.permissions.set(permission, {
                name: permission,
                operations: new Set(),
                check: null,
                meta: {},
            })
        }
        return this.permissions.get(permission)
    }

    _addPermissionOperation (permission, type, name) {
        this._getPermissionEntry(permission).operations.add(operationKey(type, name))
    }

    _inferOperationType (permission, name) {
        const types = this.operationTypes.get(name)
        if (!types) {
            throw new Error(`TokenAccessCheck: permission "${permission}" references unknown operation "${name}"`)
        }
        if (types.size !== 1) {
            throw new Error(`TokenAccessCheck: permission "${permission}" references ambiguous operation "${name}"`)
        }
        return [...types][0]
    }

    _normalizeOperations (permission, operations) {
        if (!operations) return []

        if (Array.isArray(operations)) {
            return operations.map(name => {
                if (typeof name !== 'string') throw new Error(`TokenAccessCheck: permission "${permission}" has a non-string operation`)
                return { type: this._inferOperationType(permission, name), name }
            })
        }

        const result = []
        for (const type of ['query', 'mutation']) {
            for (const name of operations[type] || []) {
                if (typeof name !== 'string') throw new Error(`TokenAccessCheck: permission "${permission}" has a non-string operation`)
                const types = this.operationTypes.get(name)
                if (!types || !types.has(type)) {
                    throw new Error(`TokenAccessCheck: permission "${permission}" references unknown ${type} "${name}"`)
                }
                result.push({ type, name })
            }
        }
        return result
    }

    build (keystone) {
        this.permissions = new Map()
        this.operationTypes = new Map()

        for (const [listKey, listSchema] of this.listSchemas.entries()) {
            const list = keystone.lists[listKey]
            if (!list) throw new Error(`TokenAccessCheck: list "${listKey}" is not registered in Keystone`)

            for (const [crudOperation, gqlNames] of Object.entries(CRUD_OPERATION_GQL_NAMES)) {
                const access = listSchema.access[crudOperation]
                if (!access) continue

                for (const [type, gqlNameKey] of gqlNames) {
                    const operationName = list.gqlNames[gqlNameKey]
                    if (!operationName) {
                        throw new Error(`TokenAccessCheck: list "${listKey}" has no gqlName "${gqlNameKey}"`)
                    }
                    this._addOperationType(type, operationName)

                    const permission = getAccessPermissionName(access)
                    if (permission) this._addPermissionOperation(permission, type, operationName)
                }
            }
        }

        for (const operation of this.customOperations.values()) {
            this._addOperationType(operation.type, operation.name)
            if (operation.permission) this._addPermissionOperation(operation.permission, operation.type, operation.name)
        }

        for (const [permission, config] of Object.entries(this.customPermissions)) {
            if (!isPermissionName(permission)) {
                throw new Error(`TokenAccessCheck: permission "${permission}" must start with "can" followed by an uppercase letter`)
            }

            const entry = this._getPermissionEntry(permission)
            for (const operation of this._normalizeOperations(permission, config.operations)) {
                entry.operations.add(operationKey(operation.type, operation.name))
            }
            if (config.check) entry.check = config.check
            if (config.meta) entry.meta = config.meta
        }

        for (const permission of this.permissions.keys()) {
            if (this.permissions.get(permission).operations.size === 0) {
                throw new Error(`TokenAccessCheck: permission "${permission}" has no operations`)
            }
        }

        this.compiled = true
    }

    _assertCompiled () {
        if (!this.compiled) throw new Error('TokenAccessCheck: build(keystone) must be called before use')
    }

    assertPermissions (permissions) {
        this._assertCompiled()
        const unknownPermissions = permissions.filter(permission => !this.permissions.has(permission))
        if (unknownPermissions.length) {
            throw new Error(`TokenAccessCheck: unknown permission(s): ${unknownPermissions.join(', ')}`)
        }
    }

    createScopePayload (req, requestedPermissions) {
        if (!Array.isArray(requestedPermissions)) throw new Error('TokenAccessCheck: requestedPermissions must be an array')
        const permissions = [...new Set(requestedPermissions)]
        this.assertPermissions(permissions)

        const parentScopes = req?.session?.keystoneSessionMeta?._scopes
        let effectivePermissions = permissions

        if (parentScopes) {
            if (parentScopes.v !== 2 || !Array.isArray(parentScopes.permissions)) return null
            const parentPermissions = new Set(parentScopes.permissions)
            effectivePermissions = permissions.filter(permission => parentPermissions.has(permission))
        }

        if (!effectivePermissions.length) return null

        return {
            v: 2,
            permissions: effectivePermissions,
        }
    }

    async checkOperation (permissions, operation, context) {
        this._assertCompiled()

        for (const permission of [...new Set(permissions)]) {
            const entry = this.permissions.get(permission)
            if (!entry) throw new Error(`TokenAccessCheck: unknown permission "${permission}"`)
            if (!entry.operations.has(operationKey(operation.type, operation.name))) continue
            if (!entry.check) return true

            const checkResult = await entry.check({
                permission,
                permissions,
                operation,
                context,
                tokenAccessCheck: this,
            })
            if (checkResult === true) return true
        }

        return false
    }
}

module.exports = {
    TokenAccessCheck,
}
