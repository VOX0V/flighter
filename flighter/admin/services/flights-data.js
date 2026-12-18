'use strict';

const { DateTime } = require('luxon');
const { config } = require('../../core/config');
const schedules = require('../../core/schedules');
const { enrichSegment } = require('../../core/parser');

/** Rows of one schedule: one per flight segment, parsed with the schedule's own parser. */
function rowsFor(schedule) {
    const rows = [];

    for (const event of schedules.snapshotFor(schedule).events) {
        const date = DateTime.fromJSDate(new Date(event.start)).setZone(config.server.timezone);
        const { segments } = schedule.parser.parseDescription(event.description);

        for (const segment of segments) {
            rows.push({
                schedule: schedule.name,
                date: date.toISODate(),
                day: date.setLocale(config.display.locale).toFormat(config.display.table_date_format),
                source: event.source,
                pairing: event.summary || '',
                ...enrichSegment(segment),
            });
        }
    }

    return rows;
}

/**
 * Flat table, one row per flight segment, sorted by date and departure.
 * Without a schedule, the rows of every schedule are returned.
 */
function getFlightTable(schedule) {
    const selected = schedule ? [schedule] : schedules.list();
    return selected
        .flatMap(rowsFor)
        .sort((a, b) => `${a.date}${a.dep}`.localeCompare(`${b.date}${b.dep}`));
}

module.exports = { getFlightTable };
