const conf = require('@open-condo/config')
const { getLogger } = require('@open-condo/keystone/logging')
const { find } = require('@open-condo/keystone/schema')

const logger = getLogger('file-clients')

/**
 * File clients map.
 *
 * env mode: FILE_UPLOAD_CONFIG only.
 * database mode: env clients, then enabled non-deleted FileUploadClient rows.
 * The merged map is kept in memory until MEMORY_TTL_MS. The next read loads it again.
 */

const MEMORY_TTL_MS = 60 * 1000
const SOURCE_ENV = 'env'
const SOURCE_DATABASE = 'database'

let memoryClients = null
let memoryExpiresAt = 0
let loadPromise = null

// Returns "env" or "database". Throws on an unknown FILE_UPLOAD_CLIENTS_SOURCE value.
function getClientsSource () {
    const value = conf['FILE_UPLOAD_CLIENTS_SOURCE']
    if (!value || value === SOURCE_ENV) {
        return SOURCE_ENV
    }
    if (value === SOURCE_DATABASE) {
        return SOURCE_DATABASE
    }
    throw new Error(
        `FILE_UPLOAD_CLIENTS_SOURCE must be "${SOURCE_ENV}" or "${SOURCE_DATABASE}", got "${value}"`
    )
}

// Clients from FILE_UPLOAD_CONFIG. Always the merge base.
function parseEnvFileClients () {
    const raw = conf['FILE_UPLOAD_CONFIG']
    if (!raw) {
        return {}
    }

    let parsed
    try {
        parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    } catch {
        throw new Error('Unable to parse required FILE_UPLOAD_CONFIG json from environment')
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {}
    }

    const clients = parsed.clients
    if (!clients || typeof clients !== 'object' || Array.isArray(clients)) {
        return {}
    }

    return { ...clients }
}

/**
 * Merge env clients with enabled DB rows. Same clientId from DB replaces secret/name.
 * Disabled / soft-deleted rows are not passed in.
 *
 * @param {Record<string, { secret: string, name?: string }>} envClients
 * @param {Array<{ clientId: string, secret: string, name?: string }>} dbRows
 * @returns {Record<string, { secret: string, name?: string }>}
 */
function mergeFileClients (envClients, dbRows) {
    const result = { ...(envClients || {}) }

    for (const row of dbRows || []) {
        if (!row || !row.clientId || !row.secret) continue
        const entry = { secret: row.secret }
        if (row.name) {
            entry.name = row.name
        }
        result[row.clientId] = entry
    }

    return result
}

// Env clients, then enabled non-deleted FileUploadClient rows on top.
async function loadClientsFromDatabase () {
    const envClients = parseEnvFileClients()
    const rows = await find('FileUploadClient', {
        isEnabled: true,
        deletedAt: null,
    })
    return mergeFileClients(envClients, rows)
}

// Forget the in-memory map. The next getFileClients loads it again.
function dropMemoryClients () {
    memoryClients = null
    memoryExpiresAt = 0
    loadPromise = null
}

/**
 * Resolve the effective file clients map.
 * In database mode the memory copy is reused until MEMORY_TTL_MS, then the next call loads the database.
 *
 * @returns {Promise<Record<string, { secret: string, name?: string }>>}
 */
async function getFileClients () {
    if (getClientsSource() === SOURCE_ENV) {
        return parseEnvFileClients()
    }
    if (memoryClients && Date.now() < memoryExpiresAt) {
        return memoryClients
    }
    if (loadPromise) return loadPromise

    loadPromise = loadClientsFromDatabase()
        .then((clients) => {
            memoryClients = clients
            memoryExpiresAt = Date.now() + MEMORY_TTL_MS
            return clients
        })
        .catch((err) => {
            logger.error({ msg: 'Failed to load FileUploadClient rows', err })
            throw err
        })
        .finally(() => {
            loadPromise = null
        })

    return loadPromise
}

// Tests reset the memory copy between cases.
async function clearFileClientsCache () {
    dropMemoryClients()
}

// FileUploadClient afterChange. This process drops its copy; other processes refill after the TTL.
async function rewriteFileClientsCache () {
    dropMemoryClients()
}

module.exports = {
    MEMORY_TTL_MS,
    SOURCE_ENV,
    SOURCE_DATABASE,
    getClientsSource,
    parseEnvFileClients,
    mergeFileClients,
    clearFileClientsCache,
    rewriteFileClientsCache,
    getFileClients,
}
