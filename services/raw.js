'use strict';

const { isCalendarConfigured, fetchCalendar } = require('./ical');
const { parseDescription } = require('./parser');

/** Converts any value to plain JSON data, replacing repeated/circular references. */
function toPlain(value) {
    const seen = new WeakSet();
    return JSON.parse(JSON.stringify(value, (key, val) => {
        if (typeof val === 'object' && val !== null) {
            if (seen.has(val)) return '[repeated reference]';
            seen.add(val);
        }
        return val;
    }));
}

/**
 * Returns every entry received from the calendar, exactly as node-ical
 * delivers it ("raw"), plus what the parser extracts from each event
 * ("parsed"). Meant for tuning the parser configuration.
 */
async function getRawCalendar() {
    if (!isCalendarConfigured()) {
        return { configured: false, count: 0, entries: [] };
    }

    const calendar = await fetchCalendar();
    const entries = Object.values(calendar).map((entry) => {
        const isEvent = Boolean(entry) && entry.type === 'VEVENT';
        return {
            type: entry && entry.type ? entry.type : 'unknown',
            raw: toPlain(entry),
            parsed: isEvent ? parseDescription(entry.description) : null,
        };
    });

    entries.sort((a, b) => String(a.raw && a.raw.start).localeCompare(String(b.raw && b.raw.start)));

    return { configured: true, count: entries.length, entries };
}

module.exports = { getRawCalendar };
