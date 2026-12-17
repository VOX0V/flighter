'use strict';

const { DateTime } = require('luxon');
const { config } = require('./config');
const calendar = require('./calendar');
const { parseDescription, enrichSegment } = require('./parser');

/**
 * Reads the synced calendar events and returns a flat array, one row per flight
 * segment, sorted by date and departure. Each row holds the event data
 * (date, day, pairing) plus every field extracted by the parser.
 */
async function getFlightTable() {
    const events = calendar.getSnapshot().events;
    const rows = [];

    for (const event of events) {
        const date = DateTime.fromJSDate(new Date(event.start)).setZone(config.server.timezone);
        const { segments } = parseDescription(event.description);

        for (const segment of segments) {
            rows.push({
                date: date.toISODate(),
                day: date.setLocale(config.display.locale).toFormat(config.display.table_date_format),
                source: event.source,
                pairing: event.summary || '',
                ...enrichSegment(segment),
            });
        }
    }

    rows.sort((a, b) => `${a.date}${a.dep}`.localeCompare(`${b.date}${b.dep}`));

    return rows;
}

module.exports = { getFlightTable };
