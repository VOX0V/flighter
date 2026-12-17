'use strict';

/** Converts node-ical values (string, or { val, params } object) to a plain string. */
function text(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'object' && 'val' in value) return String(value.val === undefined || value.val === null ? '' : value.val);
    return String(value);
}

/**
 * Normalized event shape shared by all calendar sources:
 * { source, uid, summary, description, start: Date, end: Date|null, raw }
 * "raw" keeps the event exactly as received, for the raw data view.
 */
function fromIcsEntry(entry, sourceName) {
    return {
        source: sourceName,
        uid: text(entry.uid),
        summary: text(entry.summary),
        description: text(entry.description),
        start: new Date(entry.start),
        end: entry.end ? new Date(entry.end) : null,
        raw: entry,
    };
}

module.exports = { fromIcsEntry };
