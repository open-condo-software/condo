jest.mock('@open-condo/config', () => ({}))
jest.mock('@open-condo/keystone/kv', () => ({ getKVClient: jest.fn() }))
jest.mock('@open-condo/keystone/logging', () => ({ getLogger: () => ({ warn: jest.fn() }) }))
jest.mock('@condo/domains/user/constants/identityProviders', () => ({ TELEGRAM_IDP_TYPE: 'telegram', XMA_IDP_TYPE: 'xma' }))
jest.mock('@condo/domains/user/utils/serverSchema', () => ({
    User: { getOne: jest.fn() }, UserExternalIdentity: { getOne: jest.fn(), create: jest.fn() },
}))

const { createHmac, randomBytes } = require('node:crypto')

const express = require('express')
const request = require('supertest')

const conf = require('@open-condo/config')
const { Keystone } = require('@open-condo/keystone/KSv5v6/v5/keystone')
const { getKVClient } = require('@open-condo/keystone/kv')

const { UserExternalIdentity, User } = require('@condo/domains/user/utils/serverSchema')

const { messengerAuth } = require('./index')

describe('messenger sessions', () => {
    const phone = { token: 'cp:verified', captcha: 'captcha', dv: 1, sender: { dv: 1, fingerprint: 'test' } }
    let app, botToken, resident, keystone, phoneSession
    beforeEach(() => {
        jest.clearAllMocks()
        const kv = new Map()
        getKVClient.mockReturnValue({
            set: (key, value, unit, ttl, nx) => {
                if (nx && kv.has(key)) return null
                kv.set(key, value)
                return 'OK'
            },
            getdel: key => {
                const result = kv.get(key) || null
                kv.delete(key)
                return result
            },
        })
        botToken = '42:' + randomBytes(32).toString('hex')
        conf.TELEGRAM_OAUTH_CONFIG = conf.XMA_CONFIG = JSON.stringify([{ botId: '42', botToken, allowedUserType: 'resident' }])
        resident = { id: 'alice', type: 'resident' }
        User.getOne.mockResolvedValue(resident)
        UserExternalIdentity.getOne.mockResolvedValue(null)
        keystone = new Keystone({ adapter: {}, cookieSecret: randomBytes(32).toString('hex'), cookie: { sameSite: 'lax' } })
        const manager = keystone._sessionManager
        const list = { key: 'User', adapter: { itemsQuery: async () => [resident] } }
        keystone.lists.User = list
        keystone.executeGraphQL = jest.fn(async ({ context }) => {
            phoneSession = await context.startAuthedSession({ list, item: resident })
            return { data: { authenticateOrRegisterUserWithToken: { item: resident } } }
        })
        app = express()
        app.use(express.json(), ...manager.getSessionMiddleware({ keystone }))
        app.post('/session', messengerAuth(keystone))
        app.get('/me', (req, res) => res.json({ id: req.user?.id, ttl: req.session.cookie.originalMaxAge }))
    })

    function launch (provider, age = 0) {
        const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000) - age), user: JSON.stringify({ id: 123 }) })
        const key = createHmac('sha256', 'WebAppData').update(botToken).digest()
        params.set('hash', createHmac('sha256', key).update(`auth_date=${params.get('auth_date')}\nuser=${params.get('user')}`).digest('hex'))
        return { botId: '42', provider, initData: params.toString(), attempt: randomBytes(32).toString('hex') }
    }

    function exchange (body, authorization = '') {
        return request(app).post('/session').set('authorization', authorization).send(body)
    }

    test.each(['telegram', 'xma'])('links %s and rotates the phone session into a cookie-free bearer', async provider => {
        const start = launch(provider)
        const { body: pending } = await exchange(start).expect(200)
        const body = { ...start, transaction: pending.transaction }
        await exchange(start).expect(409)
        await exchange({ ...start, attempt: 'a'.repeat(64) }).expect(409)
        await exchange(body).expect(403)
        await exchange({ ...body, phone }, 'Bearer unrelated').expect(403)
        await exchange({ ...body, phone: { token: 'ce:email' } }).expect(403)
        await exchange({ ...body, transaction: 'f'.repeat(64), phone }).expect(401)
        await exchange({ ...pending, phone }).expect(400)
        await exchange({ ...body, attempt: 'b'.repeat(64), phone }).expect(401)
        await exchange({ ...body, provider: provider === 'telegram' ? 'xma' : 'telegram', phone }).expect(401)
        await exchange({ ...body, initData: launch(provider, 10).initData, phone }).expect(401)
        await exchange({ ...body, botId: '99', phone }).expect(401)
        expect(keystone.executeGraphQL).not.toHaveBeenCalled()
        const startedAt = Date.now()
        const session = await exchange({ ...body, phone: { ...phone, userType: 'staff' } }).expect(200)
        expect(keystone.executeGraphQL.mock.calls[0][0].variables.data).toEqual({ ...phone, userType: 'resident' })
        expect(UserExternalIdentity.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ identityId: '123', identityType: provider, user: { connect: { id: 'alice' } } }))
        expect(session.body.token).not.toEqual(phoneSession)
        expect(session.headers['set-cookie']).toBeUndefined()
        const me = await request(app).get('/me').set('authorization', `Bearer ${session.body.token}`).expect(200)
        expect(me.body.id).toBe('alice')
        expect(me.body.ttl).toBeLessThanOrEqual(3600000)
        expect(me.body.ttl).toBeGreaterThanOrEqual(3600000 - (Date.now() - startedAt))
        await exchange({ ...body, phone }).expect(401)
        expect(keystone.executeGraphQL).toHaveBeenCalledTimes(1)
    })

    test('a rejected resident cannot receive the intermediate phone cookie', async () => {
        const start = launch('telegram')
        const { body } = await exchange(start).expect(200)
        User.getOne.mockResolvedValue({ ...resident, isAdmin: true })
        const denied = await exchange({ ...start, ...body, phone }).expect(403)
        expect(denied.headers['set-cookie']).toBeUndefined()
        expect(UserExternalIdentity.create).not.toHaveBeenCalled()
    })

    test('a rejected phone mutation cannot link an identity', async () => {
        const start = launch('xma')
        const { body } = await exchange(start).expect(200)
        keystone.executeGraphQL.mockResolvedValueOnce({ errors: [new Error('Invalid confirmation')] })
        await exchange({ ...start, ...body, phone }).expect(403)
        await exchange({ ...start, ...body, phone }).expect(401)
        expect(UserExternalIdentity.create).not.toHaveBeenCalled()
    })

    test('a pending transaction cannot outlive the signed launch', async () => {
        const start = launch('telegram')
        const { body } = await exchange(start).expect(200)
        const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 300000)
        try {
            await exchange({ ...start, ...body, phone }).expect(401)
            expect(keystone.executeGraphQL).not.toHaveBeenCalled()
        } finally {
            clock.mockRestore()
        }
    })

    test('returning user needs no phone, duplicate fields and invalid launches fail closed', async () => {
        UserExternalIdentity.getOne.mockResolvedValue({ user: resident, userType: 'resident' })
        const data = launch('xma')
        await request(app).post('/session').set('Cookie', 'existing=1').send(data).expect(403)
        await exchange({ ...data, attempt: undefined }).expect(400)
        await exchange({ ...data, attempt: [data.attempt] }).expect(400)
        await exchange({ ...data, initData: data.initData + '&user=x' }).expect(401)
        await exchange({ ...data, initData: data.initData.replace('123', '456') }).expect(401)
        await exchange(launch('xma', 360)).expect(401)
        await exchange(launch('xma', -60)).expect(401)
        const result = await exchange(data).expect(200)
        expect(result.body.subject).toBe('alice')
        expect(result.headers['set-cookie']).toBeUndefined()
        expect(UserExternalIdentity.create).not.toHaveBeenCalled()
    })

    test('rejects a privileged account', async () => {
        UserExternalIdentity.getOne.mockResolvedValue({ user: resident, userType: 'resident' })
        User.getOne.mockResolvedValue({ ...resident, isAdmin: true })
        await exchange(launch('telegram')).expect(403)
    })
})
