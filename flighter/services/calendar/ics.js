'use strict';

const ical = require('node-ical');
const { fromIcsEntry } = require('./normalize');

/** Returns a problem description, or null if the source can be synced. */
function check(source) {
    return process.env[source.url_env] ? null : `Environment variable ${source.url_env} is not set`;
}

async function fetchEvents(source) {
    // node-ical (and the underlying HTTP libraries) only understand http/https,
    // not the webcal: scheme. Normalize it so the iCloud link can be used as is.
    const url = process.env[source.url_env].replace(/^webcal:\/\//i, 'https://');
    const calendar = await ical.fromURL(url);

    return Object.values(calendar)
        .filter((entry) => entry && entry.type === 'VEVENT' && entry.start)
        .map((entry) => fromIcsEntry(entry, source.name));
}

module.exports = { check, fetchEvents };
