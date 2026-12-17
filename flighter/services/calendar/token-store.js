'use strict';

const fs = require('fs');
const path = require('path');
const { userConfigFile } = require('../config');

// OAuth refresh tokens live next to the user configuration (the /data volume in Docker).
const TOKEN_FILE = process.env.TOKEN_FILE || path.join(path.dirname(userConfigFile), 'tokens.json');

let cache = null;

function load() {
    if (cache) return cache;
    cache = {};
    try {
        const parsed = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            cache = parsed;
        }
    } catch (error) {
        if (error.code !== 'ENOENT') {
            console.warn('Token file could not be read; it will be recreated when a source is connected.');
        }
    }
    return cache;
}

/** Writes the file atomically with owner-only permissions. */
function save() {
    const temporary = `${TOKEN_FILE}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(cache), { mode: 0o600 });
    fs.renameSync(temporary, TOKEN_FILE);
}

function get(name) {
    return load()[name] || null;
}

function set(name, value) {
    load()[name] = value;
    save();
}

function remove(name) {
    const tokens = load();
    if (name in tokens) {
        delete tokens[name];
        save();
    }
}

module.exports = { get, set, remove };
