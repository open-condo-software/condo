const express = require('express')
const get = require('lodash/get')

const conf = require('@open-condo/config')
const { getComplexityRateLimits } = require('@open-condo/keystone/apolloServerPlugins/rateLimiting/quota.utils')

const SECRET_HEADERS = new Set([
    'cookie',
    'authorization',
    'proxy-authenticate',
    'proxy-authorization',
    'x-proxy-signature',
    'set-cookie',
])

class WhoAmIMiddleware {
    endpoint = '/api/whoami'

    constructor ({ endpoint } = {}) {
        if (endpoint) {
            this.endpoint = endpoint
        }
    }

    async prepareMiddleware () {
        // NOTE: Publicly available middleware
        // nosemgrep: javascript.express.security.audit.express-check-csurf-middleware-usage.express-check-csurf-middleware-usage
        const app = express()

        app.get(this.endpoint, async function (req, res) {
            const userId = get(req, 'user.id', null)
            const headers = {}
            for (const [name, value] of Object.entries(req.headers || {})) {
                if (!SECRET_HEADERS.has(name.toLowerCase())) {
                    headers[name] = value
                }
            }

            const allowedTargets = (conf.X_TARGET_OPTIONS || '').split(',').filter(Boolean)
            const xTarget = req.headers['x-target']
            const complexity = await getComplexityRateLimits({ userId, ip: req.ip })

            res.json({
                ip: req.ip,
                userId,
                headers,
                rateLimits: {
                    complexity,
                },
                requestId: req.id || null,
                startRequestId: req.startId || null,
                target: typeof xTarget === 'string' && allowedTargets.includes(xTarget) ? xTarget : null,
                time: new Date().toISOString(),
                build: conf.WERF_COMMIT_HASH || 'local',
                host: req.hostname || null,
                protocol: req.protocol || null,
                originalIp: req.originalIp || null,
            })
        })

        return app
    }
}

module.exports = {
    WhoAmIMiddleware,
}
