const { faker } = require('@faker-js/faker')

const { getKVPrefix } = require('./kv')

describe('Key value adapter', () => {
    const OLD_ENV = JSON.parse(JSON.stringify(process.env))
    let client
    let nonPrefixedClient
    let moduleName

    beforeAll(() => {
        if (!process.env.KV_URL || !process.env.REDIS_URL) {
            process.env.REDIS_URL = JSON.stringify([{ 'port':7001, 'host':'127.0.0.1' }, { 'port':7002, 'host':'127.0.0.1' }, { 'port':7003, 'host':'127.0.0.1' }])
        }
        jest.resetModules()
        moduleName = require(process.cwd() + '/package.json').name.split('/').pop() + ':'

        const { getKVClient } = require('./kv')
        nonPrefixedClient = getKVClient('nonPrefixed', 'test', { kvOptions: {}, ignorePrefix: true })
        client = getKVClient('test')
    })

    afterAll(async () => {
        client.on('error', () => undefined)
        nonPrefixedClient.on('error', () => undefined)
        await client.disconnect()
        await nonPrefixedClient.disconnect()
    })

    afterAll(async () => {
        process.env = { ...OLD_ENV }
    })

    test('kv client should resolve cluster specific url', () => {
        const kvUrl = process.env.KV_URL || process.env.REDIS_URL

        const isStandalone = typeof kvUrl === 'string' && (kvUrl.startsWith('redis') || kvUrl.startsWith('valkey'))
        expect(Boolean(client.isCluster)).toBe(!isStandalone)
    })

    test('prefix should be the name of root package json', () => {
        expect(getKVPrefix()).toEqual(moduleName)
    })

    test('key-value keyPrefix should be module specific', () => {
        expect(client.options.keyPrefix).toMatch(moduleName)
    })

    test('default key-value client set all keys with prefix', async () => {
        await client.set('test1', 'result1')
        const result = await client.get('test1')
        expect(result).toMatch('result1')

        const result1 = await nonPrefixedClient.get('test1')
        expect(result1).toBeNull()

        const result2 = await nonPrefixedClient.get(`${moduleName}test1`)
        expect(result2).toMatch(result)
    })

    test('pipeline/multi operations should work as expected', async () => {
        const key = `incrTest:${faker.datatype.string(16)}`
        const incrStep = faker.datatype.number({ min: 1, max: 100 })

        const [[incrError, incrValue], [ttlError, ttlValue]] = await client
            .multi()
            .incrby(key, incrStep)
            .ttl(key)
            .exec()

        expect(incrError).toBeNull()
        expect(ttlError).toBeNull()
        expect(incrValue).toEqual(incrStep)
        expect(ttlValue).toEqual(-1)
    })

    test('should work with oidc adapter', async () => {
        await client.rpush('testList', 1)
        const range = await client.lrange('testList', 0, -1)
        expect(range).toEqual(expect.arrayContaining(['1']))
        const multi = client.multi()
        await multi.rpush('testList', 2).expire('testList', 0).exec()

        const expiredKey = await client.keys('testList')
        expect(expiredKey).toHaveLength(0)
    })
})

describe('Key value adapter database selection', () => {
    const OLD_ENV = JSON.parse(JSON.stringify(process.env))
    const CLUSTER_URL = JSON.stringify([{ 'port': 7001, 'host': '127.0.0.1' }, { 'port': 7002, 'host': '127.0.0.1' }, { 'port': 7003, 'host': '127.0.0.1' }])
    const clients = []

    const trackClient = (kvClient) => {
        kvClient.on('error', () => undefined)
        clients.push(kvClient)
        return kvClient
    }

    const resolveStandaloneTestUrl = (db) => {
        const configuredUrl = OLD_ENV.KV_URL || OLD_ENV.REDIS_URL
        if (typeof configuredUrl !== 'string') return null
        if (!configuredUrl.startsWith('redis') && !configuredUrl.startsWith('valkey')) return null

        const parsedUrl = new URL(configuredUrl)
        parsedUrl.pathname = `/${db}`
        return parsedUrl.toString()
    }

    afterEach(() => {
        while (clients.length) {
            const kvClient = clients.pop()
            kvClient.disconnect()
        }
        process.env = { ...OLD_ENV }
        jest.resetModules()
    })

    test('cluster client uses redisOptions.db from node JSON', () => {
        delete process.env.KV_URL
        process.env.REDIS_URL = JSON.stringify([
            { 'port': 7001, 'host': '127.0.0.1', 'db': 5 },
            { 'port': 7002, 'host': '127.0.0.1', 'db': 5 },
            { 'port': 7003, 'host': '127.0.0.1', 'db': 5 },
        ])
        jest.resetModules()

        const { getKVClient } = require('./kv')
        const clusterClient = trackClient(getKVClient('clusterDbSelect'))

        expect(clusterClient.isCluster).toBe(true)
        expect(clusterClient.options.redisOptions.db).toEqual(5)
    })

    test('cluster client defaults redisOptions.db to 0 when node JSON has no db', () => {
        delete process.env.KV_URL
        process.env.REDIS_URL = CLUSTER_URL
        jest.resetModules()

        const { getKVClient } = require('./kv')
        const clusterClient = trackClient(getKVClient('clusterDbDefault'))

        expect(clusterClient.options.redisOptions.db).toEqual(0)
    })

    test('standalone client keeps database number from URL path', async () => {
        const configuredStandaloneUrl = resolveStandaloneTestUrl(3)
        const standaloneUrl = configuredStandaloneUrl || 'redis://standalone.invalid:6379/3'

        if (OLD_ENV.KV_URL && configuredStandaloneUrl) {
            process.env.KV_URL = standaloneUrl
        } else {
            process.env.REDIS_URL = standaloneUrl
            delete process.env.KV_URL
        }
        jest.resetModules()

        const { getKVClient } = require('./kv')
        const standaloneClient = trackClient(getKVClient('standaloneDbSelect', 'regular', {
            kvOptions: { lazyConnect: true },
        }))
        const key = `standalone-db:${faker.datatype.string(12)}`

        expect(standaloneClient.options.db).toEqual(3)

        if (!configuredStandaloneUrl) return

        try {
            await standaloneClient.set(key, 'db3')
            expect(await standaloneClient.get(key)).toEqual('db3')
        } finally {
            try {
                await standaloneClient.del(key)
            } finally {
                standaloneClient.disconnect()
            }
        }
    })

    test('cluster client rejects non numeric db values from node JSON', () => {
        delete process.env.KV_URL
        process.env.REDIS_URL = JSON.stringify([
            { 'port': 7001, 'host': '127.0.0.1', 'db': true },
        ])
        jest.resetModules()

        const { getKVClient } = require('./kv')
        expect(() => getKVClient('clusterDbInvalid')).toThrow(/Invalid cluster db value/)
    })

    test('cluster client rejects mixed db values from node JSON', () => {
        delete process.env.KV_URL
        process.env.REDIS_URL = JSON.stringify([
            { 'port': 7001, 'host': '127.0.0.1', 'db': 1 },
            { 'port': 7002, 'host': '127.0.0.1', 'db': 2 },
        ])
        jest.resetModules()

        const { getKVClient } = require('./kv')
        expect(() => getKVClient('clusterDbMismatch')).toThrow(/Cluster nodes must use the same db/)
    })
})
