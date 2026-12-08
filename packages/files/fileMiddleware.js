const fs = require('fs')

const express = require('express')

const conf = require('@open-condo/config')
const { expressErrorHandler } = require('@open-condo/keystone/utils/errors/expressErrorHandler')

const {
    getFileClients,
    getClientsSource,
    SOURCE_DATABASE,
} = require('./fileClients')
const {
    RedisGuard,
    authHandler,
    rateLimitHandler,
    parserHandler,
    fileStorageHandler,
    validateAndParseFileConfig,
    fileShareHandler,
    fileAttachHandler,
} = require('./utils')


class FileMiddleware {
    constructor ({
        apiPrefix = '/api/files',
        maxFieldSize = 1024 * 1024, // 1Mb
        maxFileSize = 100 * 1024 * 1024, // 100Mb
        maxFiles = 2,
    } = {}) {
        this.apiPrefix = apiPrefix
        this.processRequestOptions = { maxFieldSize, maxFileSize, maxFiles }
        const { quota } = this.loadConfig()
        this.quota = quota
    }

    // Public for other apps that read the env quota and client map at startup.
    loadConfig () {
        const config = conf['FILE_UPLOAD_CONFIG']
        if (!config) {
            // Database mode can run without FILE_UPLOAD_CONFIG; quota uses schema defaults.
            if (getClientsSource() === SOURCE_DATABASE) {
                return validateAndParseFileConfig({ clients: {} })
            }
            return {}
        }
        let parsedConfig
        if (typeof config === 'string') {
            try {
                parsedConfig = JSON.parse(config)
            } catch {
                throw new Error('Unable to parse required FILE_UPLOAD_CONFIG json from environment')
            }
        } else if (config && typeof config === 'object') {
            parsedConfig = config
        } else {
            throw new Error('Unable to parse required FILE_UPLOAD_CONFIG json from environment')
        }

        return validateAndParseFileConfig(parsedConfig)
    }

    shouldEnableMiddleware () {
        if (getClientsSource() === SOURCE_DATABASE) {
            return true
        }
        // Env mode: same gate as before — need a parseable FILE_UPLOAD_CONFIG with clients.
        const { clients } = this.loadConfig()
        return Boolean(clients)
    }

    prepareMiddleware ({ keystone }) {
        if (!this.shouldEnableMiddleware()) {
            console.warn('File upload config not set, disabling v2 upload')
            return null
        }

        // nosemgrep: javascript.express.security.audit.express-check-csurf-middleware-usage.express-check-csurf-middleware-usage
        const app = express()
        app.use(express.json())

        const guard = new RedisGuard()
        const quota = this.quota
        const processRequestOptions = this.processRequestOptions

        // Clients come from getFileClients: FILE_UPLOAD_CONFIG in env mode.
        // In database mode the value is the Redis map, filled on a miss from the env clients overlaid with enabled FileUploadClient rows.
        const withResolvedFileClients = (expressHandler) => {
            return async (req, res, next) => {
                let fileClients
                try {
                    fileClients = await getFileClients({ keystone })
                } catch (err) {
                    const files = Array.isArray(req.files) ? req.files : []
                    await Promise.all(files.map((file) => {
                        if (!file?.filepath) return null
                        return fs.promises.unlink(file.filepath).catch(() => {})
                    }))
                    return next(err)
                }
                return expressHandler({ keystone, fileClients })(req, res, next)
            }
        }

        // upload route
        app.post(
            this.apiPrefix + '/upload',
            authHandler(),
            rateLimitHandler({ keystone, quota, guard }),
            parserHandler({ processRequestOptions }),
            withResolvedFileClients(fileStorageHandler),
        )

        // share route
        app.post(
            this.apiPrefix + '/share',
            authHandler(),
            rateLimitHandler({ keystone, quota, guard }),
            withResolvedFileClients(fileShareHandler),
        )

        // attach route — dual-mode auth:
        // session/Bearer optional; without it ownership comes from a valid upload JWT
        app.post(
            this.apiPrefix + '/attach',
            withResolvedFileClients(fileAttachHandler),
        )

        // catch gql errors, that thrown from main handler
        app.use(expressErrorHandler)

        return app
    }
}

module.exports = { FileMiddleware }
