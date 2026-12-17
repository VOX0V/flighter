'use strict';

const crypto = require('crypto');
const { config } = require('../config');
const tokenStore = require('./token-store');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const STATE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20 * 1000;

const pendingStates = new Map(); // state -> { source, expires }
const accessTokens = new Map(); // source name -> { token, expiresAt }

function credentials(source) {
    return {
        clientId: process.env[source.client_id_env],
        clientSecret: process.env[source.client_secret_env],
    };
}

function redirectUri() {
    return `${(process.env.PUBLIC_URL || '').replace(/\/+$/, '')}/auth/google/callback`;
}

function needsAuth(message) {
    const error = new Error(message);
    error.code = 'NEEDS_AUTH';
    return error;
}

/** Returns a problem description, or null if the OAuth settings are present. */
function check(source) {
    const missing = [source.client_id_env, source.client_secret_env, 'PUBLIC_URL'].filter((name) => !process.env[name]);
    return missing.length > 0 ? `Environment variable(s) not set: ${missing.join(', ')}` : null;
}

function purgeExpiredStates() {
    const now = Date.now();
    for (const [state, pending] of pendingStates) {
        if (pending.expires < now) pendingStates.delete(state);
    }
}

/** Builds the Google consent URL. The random state is single-use and expires after 10 minutes. */
function buildAuthUrl(source) {
    purgeExpiredStates();
    const state = crypto.randomBytes(32).toString('hex');
    pendingStates.set(state, { source: source.name, expires: Date.now() + STATE_TTL_MS });

    const params = new URLSearchParams({
        client_id: credentials(source).clientId,
        redirect_uri: redirectUri(),
        response_type: 'code',
        scope: SCOPE,
        access_type: 'offline', // returns a refresh token
        prompt: 'consent', // makes Google return a refresh token even on re-authorization
        state,
    });
    return `${AUTH_URL}?${params}`;
}

async function tokenRequest(source, fields) {
    const { clientId, clientSecret } = credentials(source);
    const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...fields }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    let body = {};
    try {
        body = await response.json();
    } catch (error) {
        // Non-JSON body: handled below through the status code.
    }

    if (!response.ok) {
        const failure = new Error(`Google token endpoint error: ${body.error || response.status}`);
        failure.googleError = body.error;
        throw failure;
    }
    return body;
}

/** Handles Google's redirect: validates the state, exchanges the code, stores the refresh token. */
async function handleCallback(query) {
    const state = typeof query.state === 'string' ? query.state : '';
    const pending = pendingStates.get(state);
    pendingStates.delete(state); // single use

    if (!pending || pending.expires < Date.now()) {
        throw new Error('Invalid or expired OAuth state');
    }
    if (typeof query.error === 'string') {
        throw new Error(`Google returned an authorization error: ${query.error.slice(0, 50)}`);
    }
    if (typeof query.code !== 'string' || query.code === '') {
        throw new Error('Missing authorization code');
    }

    const source = config.calendar.sources.find((s) => s.name === pending.source);
    if (!source) {
        throw new Error('Unknown calendar source');
    }

    const body = await tokenRequest(source, {
        grant_type: 'authorization_code',
        code: query.code,
        redirect_uri: redirectUri(),
    });
    if (!body.refresh_token) {
        throw new Error('Google did not return a refresh token');
    }

    tokenStore.set(source.name, { refresh_token: body.refresh_token });
    accessTokens.set(source.name, { token: body.access_token, expiresAt: Date.now() + (body.expires_in || 0) * 1000 });
    return source.name;
}

/** Returns a valid access token, refreshing it when needed. */
async function getAccessToken(source) {
    const cached = accessTokens.get(source.name);
    if (cached && cached.expiresAt - 60 * 1000 > Date.now()) {
        return cached.token;
    }

    const stored = tokenStore.get(source.name);
    if (!stored || !stored.refresh_token) {
        throw needsAuth('Not connected. Open /sources.html and connect this Google account.');
    }

    try {
        const body = await tokenRequest(source, { grant_type: 'refresh_token', refresh_token: stored.refresh_token });
        accessTokens.set(source.name, { token: body.access_token, expiresAt: Date.now() + (body.expires_in || 0) * 1000 });
        return body.access_token;
    } catch (error) {
        if (error.googleError === 'invalid_grant') {
            tokenStore.remove(source.name);
            accessTokens.delete(source.name);
            throw needsAuth('Google authorization expired or was revoked. Reconnect on /sources.html.');
        }
        throw error;
    }
}

function invalidateAccessToken(name) {
    accessTokens.delete(name);
}

module.exports = { check, buildAuthUrl, handleCallback, getAccessToken, invalidateAccessToken };
