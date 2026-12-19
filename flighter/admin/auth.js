'use strict';

// Basic HTTP authentication of the admin interface. The login and password come
// from the ADMIN_USER and ADMIN_PASSWORD environment variables (never from the
// YAML file). Disable it with admin.auth: false only if another layer protects the admin.

const crypto = require('crypto');
const { config } = require('../core/config');

const USER = process.env.ADMIN_USER || '';
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const FAILURE_DELAY_MS = 1000; // slows down password guessing

function digest(value) {
    return crypto.createHash('sha256').update(value).digest();
}

/** Constant-time comparison (both values are hashed first so their lengths do not leak). */
function safeEqual(a, b) {
    return crypto.timingSafeEqual(digest(a), digest(b));
}

function challenge(res) {
    res.set('WWW-Authenticate', 'Basic realm="Flighter admin", charset="UTF-8"');
    return res.status(401).type('text').send('Authentication required.');
}

function basicAuth(req, res, next) {
    if (!config.admin.auth) return next();

    if (USER === '' || PASSWORD === '') {
        return res.status(503).type('text').send('Admin locked: set the ADMIN_USER and ADMIN_PASSWORD environment variables.');
    }

    const header = req.get('Authorization');
    if (!header) return challenge(res);

    const match = /^Basic\s+(.+)$/i.exec(header);
    if (match) {
        const decoded = Buffer.from(match[1], 'base64').toString('utf8');
        const separator = decoded.indexOf(':');
        if (separator > -1) {
            const userMatches = safeEqual(decoded.slice(0, separator), USER);
            const passwordMatches = safeEqual(decoded.slice(separator + 1), PASSWORD);
            if (userMatches && passwordMatches) return next();
        }
    }

    console.warn('Admin authentication failed.');
    setTimeout(() => challenge(res), FAILURE_DELAY_MS);
}

/** Logs the authentication status once at startup. */
function logStatus() {
    if (!config.admin.auth) {
        console.warn('Admin authentication is disabled (admin.auth: false).');
    } else if (USER === '' || PASSWORD === '') {
        console.error('Admin authentication is enabled but ADMIN_USER or ADMIN_PASSWORD is not set: the admin refuses every request.');
    }
}

module.exports = { basicAuth, logStatus };
