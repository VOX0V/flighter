'use strict';

const { createDAVClient } = require('tsdav');
const ical = require('node-ical');
const { fromIcsEntry } = require('./normalize');

const SYNC_TIMEOUT_MS = 90 * 1000;

function check(source) {
    const missing = [source.username_env, source.password_env].filter((name) => !process.env[name]);
    return missing.length > 0 ? `Environment variable(s) not set: ${missing.join(', ')}` : null;
}

function calendarName(calendar) {
    return typeof calendar.displayName === 'string' ? calendar.displayName : '';
}

async function fetchEvents(source, range) {
    const client = await createDAVClient({
        serverUrl: source.url,
        credentials: {
            username: process.env[source.username_env],
            password: process.env[source.password_env],
        },
        authMethod: 'Basic',
        defaultAccountType: 'caldav',
        fetchOptions: { signal: AbortSignal.timeout(SYNC_TIMEOUT_MS) },
    });

    // Keep event calendars only (skip reminder lists etc.), then apply the optional name filter.
    let calendars = (await client.fetchCalendars()).filter((c) => !c.components || c.components.includes('VEVENT'));
    if (source.calendar_names.length > 0) {
        calendars = calendars.filter((c) => source.calendar_names.includes(calendarName(c)));
        if (calendars.length === 0) {
            throw new Error('No calendar matches calendar_names');
        }
    }

    const events = [];
    for (const calendar of calendars) {
        const objects = await client.fetchCalendarObjects({
            calendar,
            timeRange: { start: range.from.toISOString(), end: range.to.toISOString() },
        });

        for (const object of objects) {
            if (typeof object.data !== 'string') continue;
            const parsed = ical.sync.parseICS(object.data);
            for (const entry of Object.values(parsed)) {
                if (entry && entry.type === 'VEVENT' && entry.start) {
                    events.push(fromIcsEntry(entry, source.name));
                }
            }
        }
    }

    return events;
}

module.exports = { check, fetchEvents };
