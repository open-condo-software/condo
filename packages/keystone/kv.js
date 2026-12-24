const fs = require('fs')
const path = require('path')
const { fileURLToPath } = require('url')

const IORedis = require('ioredis')

const conf = require('@open-condo/config')

const { getLogger } = require('./logging')

const KV_CLIENTS = {}
const logger = getLogger('kv')

const getKVPrefix = () => {
    const toPath = urlOrPath => urlOrPath instanceof URL ? fileURLToPath(urlOrPath) : urlOrPath

    const cwd = process.cwd()
    let stopAt = 'apps'
    let directory = path.resolve(toPath(cwd) ?? '')
    const { root } = path.parse(directory)
    stopAt = path.resolve(directory, toPath(stopAt) ?? root)
    let packageJsonPath

    while (directory && directory !== stopAt && directory !== root) {
        packageJsonPath = path.isAbsolute('package.json') ? 'package.json' : path.join(directory, 'package.json')

        try {
            const stats = fs.statSync(packageJsonPath, { throwIfNoEntry: false })
            if (stats?.isFile()) {
                break
            }
        } catch (e) { console.error(e) }

        directory = path.dirname(directory)
    }

    return require(packageJsonPath).name.split('/')
        .pop()
        .replace(/:/g, '')
        .replace(/-/g, '_').toLowerCase() + ':'
}

const PREFIX = getKVPrefix()

/**
 * Read numbered database from cluster node JSON before ioredis Cluster init.
 * ioredis strips `db` from startup node entries, so the value is passed later via redisOptions.db.
 * Standalone URLs keep the DB index from the URL path.
 *
 * @param {Array} nodes
 * @return {number}
 */
function resolveClusterDb (nodes) {
    if (!Array.isArray(nodes)) {
        throw new Error('Cluster KV URL must be a JSON array of nodes')
    }

    let resolvedDb

    for (const node of nodes) {
        if (!node || typeof node !== 'object' || node.db === undefined || node.db === null || node.db === '') {
            continue
        }

        if (typeof node.db !== 'number' && !(typeof node.db === 'string' && /^\d+$/.test(node.db))) {
            throw new Error(`Invalid cluster db value "${node.db}". Expected a non-negative integer`)
        }

        const db = Number(node.db)
        if (!Number.isInteger(db) || db < 0) {
            throw new Error(`Invalid cluster db value "${node.db}". Expected a non-negative integer`)
        }

        if (resolvedDb === undefined) {
            resolvedDb = db
        } else if (resolvedDb !== db) {
            throw new Error(`Cluster nodes must use the same db, got ${resolvedDb} and ${db}`)
        }
    }

    return resolvedDb === undefined ? 0 : resolvedDb
}

/**
 * If you really need to use key-value storage client then you should use this function!
 *
 * @param {string} name -- name of key-value storage client or the task purpose (we can use a different KV_URL for each name)
 * @param {string} purpose -- regular / subscriber key-value storage client mode (read details: https://github.com/luin/ioredis#pubsub); you can also use it if you need a two kv client with different settings; For example, the Bull is required three different kv clients
 * @param {Object} opts -- client config such as internal API for storages and custom @open-condo specific ones
 * @param {Object} opts.kvOptions -- key-value storage config to customize some client options; But please don't use it!
 * @param {boolean} opts.ignorePrefix -- special option for disable prepending app specific prefix to all key operations. Using this flag in the enabled state should only be done if you understand how the cluster works, as well as eliminating incompatibility with third-party libraries by setting your own prefix
 * @return {import('ioredis').Cluster}
 */
function getKVClient (name = 'default', purpose = 'regular', opts = { kvOptions: {}, ignorePrefix: false }) {
    const clientKey = name + ':' + purpose

    logger.info({ msg: 'getKVClient', entity: 'IORedis', entityId: clientKey, data: { opts } })

    if (!name) throw new Error('getKVClient() without client name')
    if (typeof name !== 'string') throw new Error('getKVClient() name is not a string')
    if (typeof purpose !== 'string') throw new Error('getKVClient() purpose is not a string')
    if (!KV_CLIENTS[clientKey]) {
        const kvEnvName = `${name.toLowerCase()}_KV_URL`
        const redisEnvName = `${name.toUpperCase()}_REDIS_URL`
        let kvUrl = conf[kvEnvName] || conf[redisEnvName] || conf.KV_URL || conf.REDIS_URL
        try {
            kvUrl = JSON.parse(kvUrl)
        } catch (err) {
            /* NOTE: skip that error is legit because your KV_URL might be single instance format, for example redis://127.0.0.1:6379.
             That will be handled below */
        }

        if (!kvUrl) throw new Error(`No KV_URL or REDIS_URL env! You need to set ${kvEnvName} / KV_URL / ${redisEnvName} / REDIS_URL env`)

        // BUILD STEP! OR SOME CASE WITH REDIS_URL=undefined
        if (kvUrl === 'undefined') return undefined

        let client
        if (typeof kvUrl === 'string') {
            const clientOptions = { connectionName: clientKey, ...opts.kvOptions }
            if (!opts.ignorePrefix) clientOptions['keyPrefix'] = PREFIX
            client = new IORedis(kvUrl, clientOptions)
        } else {
            // NOTE: ioredis Cluster strips db from startup node entries and stays on db 0.
            // Read db from JSON first, then pass it through redisOptions so node sockets SELECT it.
            const clusterOptions = {
                redisOptions: {
                    connectionName: clientKey,
                    ...opts.kvOptions,
                    db: resolveClusterDb(kvUrl),
                },
            }
            if (!opts.ignorePrefix) clusterOptions['keyPrefix'] = PREFIX
            client = new IORedis.Cluster(kvUrl, clusterOptions)
        }

        client.on('connect', () => logger.info({ msg: 'connect', entity: 'IORedis', entityId: clientKey }))
        client.on('close', () => logger.info({ msg: 'close', entity: 'IORedis', entityId: clientKey }))
        client.on('reconnecting', (waitTime) => logger.info({ msg: 'reconnecting', entity: 'IORedis', entityId: clientKey, data: { waitTime } }))
        client.on('error', (err) => logger.error({ msg: 'error', entity: 'IORedis', entityId: clientKey, err }))
        client.on('end', () => logger.error({ msg: 'end', entity: 'IORedis', entityId: clientKey }))

        KV_CLIENTS[clientKey] = client
    }

    return KV_CLIENTS[clientKey]
}

async function checkMinimalKVDataVersion (version) {
    const kv = getKVClient()
    const dbSize = await kv.dbsize()

    if (dbSize === 0) {
        await kv.set('data_version', version)
        return
    }

    const versionString = await kv.get('data_version')
    if (!versionString || Number.isNaN(parseInt(versionString)) || parseInt(versionString) < version) {
        throw new Error(
            'Your KV storage is not empty and contains an older version of the data. \n' +
            'You need to manually migrate the KV storage before proceeding. \n' +
            'For further instructions, see /docs/migration.md \n'
        )
    }
}

module.exports = {
    getKVClient,
    getKVPrefix,
    checkMinimalKVDataVersion,
}
