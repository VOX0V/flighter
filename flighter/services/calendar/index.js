'use strict';

const { config } = require('../config');
const { redact } = require('./redact');

const providers = {
    ics: require('./ics'),
    caldav: require('./caldav'),
    google: require('./google'),
};

const entries = new Map(); // source name -> state of the source
let syncInFlight = null;
let timer = null;

function syncRange() {
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    return {
        from: new Date(now - config.calendar.days_back * day),
        to: new Date(now + config.calendar.days_ahead * day),
    };
}

/** Syncs one source. Never throws: failures are recorded and the last good events are kept. */
async function syncEntry(entry, range) {
    const provider = providers[entry.source.type];
    entry.lastAttempt = new Date();

    try {
        const problem = provider.check(entry.source);
        if (problem) {
            entry.status = 'not_configured';
            entry.error = problem;
            return;
        }

        const events = await provider.fetchEvents(entry.source, range);
        entry.events = events.filter((event) => !Number.isNaN(event.start.getTime()));
        entry.status = 'ok';
        entry.error = null;
        entry.lastSuccess = new Date();
    } catch (error) {
        entry.status = error.code === 'NEEDS_AUTH' ? 'needs_auth' : 'error';
        entry.error = redact(error.message);
        console.error(`Calendar source "${entry.source.name}" sync failed: ${entry.error}`);
    }
}

/** Syncs every source. Concurrent calls share the sync already running. */
function refreshAll() {
    if (!syncInFlight) {
        const range = syncRange();
        syncInFlight = Promise.all([...entries.values()].map((entry) => syncEntry(entry, range)))
            .finally(() => {
                syncInFlight = null;
            });
    }
    return syncInFlight;
}

/** Creates the source states, runs a first sync and schedules the periodic sync. */
function start() {
    for (const source of config.calendar.sources) {
        entries.set(source.name, {
            source,
            status: 'pending',
            error: null,
            lastAttempt: null,
            lastSuccess: null,
            events: [],
        });

        const problem = providers[source.type].check(source);
        if (problem) {
            console.warn(`Calendar source "${source.name}": ${problem}`);
        }
    }

    refreshAll();
    timer = setInterval(refreshAll, config.calendar.refresh_minutes * 60 * 1000);
    timer.unref();
}

/** Cached view used by the schedule, table and raw data services. */
function getSnapshot() {
    const list = [...entries.values()];
    return {
        configured: list.filter((entry) => entry.status !== 'not_configured').length,
        synced: list.some((entry) => entry.lastSuccess !== null),
        syncing: syncInFlight !== null,
        events: list.flatMap((entry) => entry.events),
    };
}

/** Status of every source, safe to expose (no secrets). */
function getStatus() {
    return [...entries.values()].map((entry) => ({
        name: entry.source.name,
        type: entry.source.type,
        status: entry.status,
        error: entry.error,
        last_sync: entry.lastSuccess ? entry.lastSuccess.toISOString() : null,
        last_attempt: entry.lastAttempt ? entry.lastAttempt.toISOString() : null,
        events: entry.events.length,
        connect_path: entry.source.type === 'google' ? `/auth/google/start?source=${encodeURIComponent(entry.source.name)}` : null,
    }));
}

function getEntry(name) {
    return entries.get(name) || null;
}

module.exports = { start, refreshAll, getSnapshot, getStatus, getEntry };
