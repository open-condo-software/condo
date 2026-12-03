const express = require('express')
const get = require('lodash/get')

const conf = require('@open-condo/config')
const { getKVClient } = require('@open-condo/keystone/kv')
const { getLogger } = require('@open-condo/keystone/logging')
const { getAuthCookieOptions } = require('@open-condo/keystone/setup.utils')

const logger = getLogger()


class SessionTrackMiddleware {
    static TARGET_COOKIE_OPTIONS = ['sameSite', 'httpOnly', 'secure']
    static ACTIVITY_TRACK_WINDOW_MS = 60 * 1_000 // 1 minute
    static #KV_CLIENT = getKVClient()
    static MODIFIED_SESSION_MARK = Symbol('modifiedSessionMark')

    /**
     * Checks if session was acquired via auth token, you cannot check cookies,
     * because keystone under the hood replaces cookie value with header
     * (https://github.com/open-condo-software/open-keystone/blob/main/packages/session/src/session.ts#L88)
     * @param req {import('express').Request}
     */
    static isTokenBasedAuth (req) {
        const authToken = req.headers.authorization
        if (typeof authToken !== 'string') return false
        const [tokenType] = authToken.split(' ')

        return tokenType === 'Bearer'
    }

    static isKSAuthedSession (session) {
        return session && session.keystoneListKey && session.keystoneItemId
    }


    static adjustCookieOptionsMiddleware (req, res, next) {
        if (SessionTrackMiddleware.isTokenBasedAuth(req)) {
            return next()
        }

        const existingCookieOptions = get(req, ['session', 'cookie'])
        if (!existingCookieOptions || typeof existingCookieOptions !== 'object') return next()
        // NOTE: Does not include maxAge here, since calling touch changes it, so isEqualOptions will always be false
        const targetCookieOptions = getAuthCookieOptions(conf)

        const targetCookieOptionKeys = SessionTrackMiddleware.TARGET_COOKIE_OPTIONS
            .filter(option => targetCookieOptions.hasOwnProperty(option))

        const isEqualOptions = targetCookieOptionKeys
            .every(option => targetCookieOptions[option] === existingCookieOptions[option])

        if (isEqualOptions) return next()

        // NOTE: We cannot regenerate session, because there's mobile clients, which pass authToken as cookie in temporary requests,
        // so regenerating session kills apps auth completely, so only thing to do is modify existing session
        for (const optionKey of targetCookieOptionKeys) {
            req.session.cookie[optionKey] = targetCookieOptions[optionKey]
        }

        // NOTE 1: set-cookie is only triggered, if hash(req.session) changes during request,
        // however, hash of express-session explicitly ignores "cookies" property, so we use this hack to trigger the set-cookie
        // NOTE 2: we can potentially do set-cookie manually, but this is complex
        // (since it should be on res headersSent event with manual save), so this one is simple hack to trigger this logic
        // For details, explore "express-session" src
        req.session.cookieOptionsRewriteTimestamp = Date.now()
        req[SessionTrackMiddleware.MODIFIED_SESSION_MARK] = true

        return next()
    }

    static trackLastActivityMiddleware (req, res, next) {
        const session = get(req, 'session')

        // NOTE: We don't want to track unauthed (or OIDC) requests, at least for now.
        // It also includes auth mutations (since, request counts as unauthed)
        // Because if we modify req.session.anything then express-session will store it session-store (KV),
        // That means new session (KV entrance) for each anonymous request
        // So, for now we'll only track KS-authed requests.
        // TODO(SavelevMatthew): think about tracking oidc requests as well from non-emptiness,
        //  but its catchy (session might be modified after middleware).
        //  Maybe intercept sessionStore.set method, or regenerate / save session methods
        if (!SessionTrackMiddleware.isKSAuthedSession(session)) return next()

        const lastActivityMs = session.lastActivityTimestamp ?? 0
        const now = Date.now()

        // NOTE: we don't want to spam KV-store on each request, so we have small rate-limit to update here
        if (typeof req.sessionID !== 'string' || lastActivityMs + SessionTrackMiddleware.ACTIVITY_TRACK_WINDOW_MS >= now) {
            return next()
        }

        // NOTE 1: This will change hash(session) -> trigger session.save -> prolongate session with set-cookie.
        // Same sessionId, new TTL. We don't want this
        // req.session.lastActivityTimestamp = now

        // NOTE 2: This will work, but if user send 2 requests concurrently, one call session.destroy, other call set...
        // Then we can restore destroyed session. We don't want that
        // req.sessionStore.set(req.sessionID, {}, cb)

        // NOTE 3: This one can is relatively safe,
        // multiple instances might write different time, but it's ok for us
        // next handlers might also read outdated value, but it's ok for now

        // NOTE: if session is modified already by cookie adjustment, then it's safe to assign, since cookie will be set anyway
        if (req[SessionTrackMiddleware.MODIFIED_SESSION_MARK]) {
            req.session.lastActivityTimestamp = now

            return next()
        }

        // Otherwise (for existing KV-session), try update KV-value directly without making new cookie
        const sessionToStore = {  ...req.session, lastActivityTimestamp: now  }
        const sessionKey = `sess:${req.sessionID}`

        let sessionValue
        try {
            sessionValue = JSON.stringify(sessionToStore)
        } catch (err) {
            logger.error({ msg: 'session stringify error', err })
            return next()
        }

        // NOTE: XX for "set if exist" to prevent race conditions with destroy, keepttl to ignore ttl change
        SessionTrackMiddleware.#KV_CLIENT.set(sessionKey, sessionValue, 'XX', 'KEEPTTL', (err) => {
            // Ignore error, since activity update not that important
            if (err) {
                logger.error({ msg: 'session update error', err })
            }

            return next()
        })
    }

    async prepareMiddleware () {
        // this route can not be used for csrf attack (because no cookies and tokens are used in a public route)
        // nosemgrep: javascript.express.security.audit.express-check-csurf-middleware-usage.express-check-csurf-middleware-usage
        const app = express()

        app.use(
            SessionTrackMiddleware.adjustCookieOptionsMiddleware,
            SessionTrackMiddleware.trackLastActivityMiddleware,
        )

        return app
    }
}

module.exports = {
    SessionTrackMiddleware,
}