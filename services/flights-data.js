'use strict';

const { DateTime } = require('luxon');
const { config } = require('./config');
const { isCalendarConfigured, getEvents } = require('./ical');
const { parseDescription, enrichSegment } = require('./parser');

/**
 * Fetches the whole calendar and returns a flat array, one row per flight
 * segment, sorted by date and departure. Each row holds the event data
 * (date, day, pairing) plus every field extracted by the parser.
 */
async function getFlightTable() {
    if (!isCalendarConfigured()) {
        return [];
    }

    const events = await getEvents();
    const rows = [];

    for (const event of events) {
        const date = DateTime.fromJSDate(new Date(event.start)).setZone(config.server.timezone);
        const { segments } = parseDescription(event.description);

        for (const segment of segments) {
            rows.push({
                date: date.toISODate(),
                day: date.setLocale(config.display.locale).toFormat(config.display.table_date_format),
                pairing: event.summary || '',
                ...enrichSegment(segment),
            });
        }
    }

    rows.sort((a, b) => `${a.date}${a.dep}`.localeCompare(`${b.date}${b.dep}`));

    return rows;
}

module.exports = { getFlightTable };
