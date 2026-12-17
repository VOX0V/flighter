'use strict';

const calendar = require('./calendar');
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
 * Returns every event held in the synced cache: the normalized fields, the
 * event exactly as received from its source ("raw") and what the parser
 * extracts from it ("parsed"). Meant for tuning the parser configuration.
 */
async function getRawCalendar() {
    const snapshot = calendar.getSnapshot();

    const entries = snapshot.events
        .map((event) => ({
            source: event.source,
            summary: event.summary,
            start: event.start.toISOString(),
            end: event.end && !Number.isNaN(event.end.getTime()) ? event.end.toISOString() : null,
            description: event.description,
            raw: toPlain(event.raw),
            parsed: parseDescription(event.description),
        }))
        .sort((a, b) => a.start.localeCompare(b.start));

    return { configured: snapshot.configured > 0, count: entries.length, entries };
}

module.exports = { getRawCalendar };
