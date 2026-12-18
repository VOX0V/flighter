'use strict';

const { config, onReload } = require('../config');
const { redact } = require('./redact');

const providers = {
    ics: require('./ics'),
    caldav: require('./caldav'),
    google: require('./google'),
};

const entries = new Map(); // source name -> state of the source
let fullSync = null; // promise of the sync of all sources currently running
let activeSyncs = 0;
let timer = null;
let rangeKey = '';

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

/** Syncs the given sources in parallel. */
async function runSync(list) {
    activeSyncs++;
    try {
        const range = syncRange();
        await Promise.all(list.map((entry) => syncEntry(entry, range)));
    } finally {
        activeSyncs--;
    }
}

/** Syncs every source. Concurrent calls share the sync already running. */
function refreshAll() {
    if (!fullSync) {
        fullSync = runSync([...entries.values()]).finally(() => {
            fullSync = null;
        });
    }
    return fullSync;
}

function createEntry(source) {
    const problem = providers[source.type].check(source);
    if (problem) {
        console.warn(`Calendar source "${source.name}": ${problem}`);
    }
    return {
        source,
        status: 'pending',
        error: null,
        lastAttempt: null,
        lastSuccess: null,
        events: [],
    };
}

/**
 * Applies the current configuration to the source states. Unchanged sources
 * keep their state and cached events. Returns the new or changed entries.
 */
function applyConfig() {
    const previous = new Map(entries);
    entries.clear();

    const created = [];
    for (const source of config.calendar.sources) {
        const existing = previous.get(source.name);
        if (existing && JSON.stringify(existing.source) === JSON.stringify(source)) {
            entries.set(source.name, existing);
        } else {
            const entry = createEntry(source);
            entries.set(source.name, entry);
            created.push(entry);
        }
    }

    rangeKey = `${config.calendar.days_back}/${config.calendar.days_ahead}`;
    return created;
}

function schedulePeriodicSync() {
    if (timer) clearInterval(timer);
    timer = setInterval(refreshAll, config.calendar.refresh_minutes * 60 * 1000);
    timer.unref();
}

/** Creates the source states, runs a first sync and schedules the periodic sync. */
function start() {
    applyConfig();
    refreshAll();
    schedulePeriodicSync();

    // Hot reload: new or changed sources sync immediately; everything is
    // refreshed when the loaded time range changed.
    onReload(() => {
        const previousRangeKey = rangeKey;
        const created = applyConfig();
        schedulePeriodicSync();

        if (rangeKey !== previousRangeKey) {
            refreshAll();
        } else if (created.length > 0) {
            runSync(created);
        }
    });
}

/** Cached view used by the schedule, table and raw data services. Optional: restrict to the given source names. */
function getSnapshot(names) {
    const list = [...entries.values()].filter((entry) => !names || names.includes(entry.source.name));
    return {
        configured: list.filter((entry) => entry.status !== 'not_configured').length,
        synced: list.some((entry) => entry.lastSuccess !== null),
        syncing: activeSyncs > 0,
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
