'use strict';

const schedules = require('../../core/schedules');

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
 * Returns the events held in the synced cache for the given schedule (or all
 * schedules): the normalized fields, the event exactly as received from its
 * source ("raw") and what the schedule's parser extracts from it ("parsed").
 * Meant for tuning the parser configuration.
 */
function getRawCalendar(schedule) {
    const selected = schedule ? [schedule] : schedules.list();

    const entries = selected
        .flatMap((item) => schedules.snapshotFor(item).events.map((event) => ({
            schedule: item.name,
            source: event.source,
            summary: event.summary,
            start: event.start.toISOString(),
            end: event.end && !Number.isNaN(event.end.getTime()) ? event.end.toISOString() : null,
            description: event.description,
            raw: toPlain(event.raw),
            parsed: item.parser.parseDescription(event.description),
        })))
        .sort((a, b) => a.start.localeCompare(b.start));

    return { count: entries.length, entries };
}

module.exports = { getRawCalendar };
