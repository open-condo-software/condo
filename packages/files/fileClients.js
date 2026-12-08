const conf = require('@open-condo/config')
const { getKVClient } = require('@open-condo/keystone/kv')
const { getLogger } = require('@open-condo/keystone/logging')
const { find } = require('@open-condo/keystone/schema')

const logger = getLogger('file-clients')

const CACHE_TTL_SEC = 60 * 60
const SOURCE_ENV = 'env'
const SOURCE_DATABASE = 'database'

// One key for the whole merged map. Used only when FILE_UPLOAD_CLIENTS_SOURCE=database.
const CACHE_KEY = 'file_upload_clients'

let refreshPromise = null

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

// Key-value storage is used only when clients are loaded from the database. getKVClient keeps the connection.
function getCacheClient () {
    if (getClientsSource() !== SOURCE_DATABASE) return null
    return getKVClient('file-upload-clients', 'regular') || null
}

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

function parseCachedClients (raw) {
    if (!raw) return null
    try {
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
        return parsed
    } catch (err) {
        logger.warn({ msg: 'File upload clients cache entry is not valid JSON', err })
        return null
    }
}

async function readCachedClients () {
    const client = getCacheClient()
    if (!client) return null
    return parseCachedClients(await client.get(CACHE_KEY))
}

async function writeCachedClients (clients) {
    const client = getCacheClient()
    if (!client) return
    await client.set(CACHE_KEY, JSON.stringify(clients), 'EX', CACHE_TTL_SEC)
}

async function clearFileClientsCache () {
    refreshPromise = null
    const client = getCacheClient()
    if (!client) return
    try {
        await client.del(CACHE_KEY)
    } catch (err) {
        logger.error({ msg: 'Failed to drop file upload clients cache', err })
    }
}

// Env clients, then enabled non-deleted FileUploadClient rows on top.
async function rewriteFileClientsCache () {
    refreshPromise = null
    if (getClientsSource() !== SOURCE_DATABASE) return null

    try {
        const clients = await loadClientsFromDatabase()
        await writeCachedClients(clients)
        return clients
    } catch (err) {
        logger.error({ msg: 'Failed to rewrite file upload clients cache', err })
        const client = getCacheClient()
        if (client) {
            try {
                await client.del(CACHE_KEY)
            } catch (invalidateErr) {
                logger.error({ msg: 'Failed to invalidate file upload clients cache', err: invalidateErr })
            }
        }
        return null
    }
}

async function loadClientsFromDatabase () {
    const envClients = parseEnvFileClients()
    const rows = await find('FileUploadClient', {
        isEnabled: true,
        deletedAt: null,
    })
    return mergeFileClients(envClients, rows)
}

async function refreshFileClientsCache () {
    let clients
    try {
        clients = await loadClientsFromDatabase()
    } catch (err) {
        logger.error({ msg: 'Failed to load FileUploadClient rows', err })
        throw err
    }

    try {
        await writeCachedClients(clients)
    } catch (err) {
        logger.error({ msg: 'Failed to store file upload clients cache', err })
    }
    return clients
}

/**
 * Resolve the effective file clients map.
 * Environment clients are always the base.
 * In database mode every read comes from the cached map. The database is queried only
 * when that key is missing (process start or after the TTL). A FileUploadClient write
 * rewrites the key immediately.
 *
 * @param {{ keystone?: object }} [_options]
 * @returns {Promise<Record<string, { secret: string, name?: string }>>}
 */
async function getFileClients (_options = {}) {
    if (getClientsSource() === SOURCE_ENV) {
        return parseEnvFileClients()
    }

    try {
        const cached = await readCachedClients()
        if (cached) return cached
    } catch (err) {
        logger.error({ msg: 'Failed to read file upload clients cache', err })
    }

    if (refreshPromise) return refreshPromise

    refreshPromise = refreshFileClientsCache().finally(() => {
        refreshPromise = null
    })

    return refreshPromise
}

module.exports = {
    CACHE_KEY,
    CACHE_TTL_SEC,
    SOURCE_ENV,
    SOURCE_DATABASE,
    getClientsSource,
    parseEnvFileClients,
    mergeFileClients,
    clearFileClientsCache,
    rewriteFileClientsCache,
    getFileClients,
}
