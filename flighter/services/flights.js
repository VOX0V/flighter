'use strict';

const { DateTime } = require('luxon');
const { config } = require('./config');
const calendar = require('./calendar');
const { parseDescription, enrichSegment, toMinutes, durationBetween } = require('./parser');
const { render } = require('./template');

const { titles, templates } = config.display;

/**
 * Builds the display block of one pairing: report token first, then one line
 * per flight segment with its duration and the wait until the next departure,
 * then the layover (hotel).
 */
function buildFlightBlock(description, flightDate) {
    const { report, segments, layover } = parseDescription(description);
    const lines = [];

    // Report token (the countdown is computed client-side)
    if (report) {
        const reportTime = flightDate.set({ hour: report.hour, minute: report.minute, second: 0, millisecond: 0 });
        lines.push(`{{REPORT|${reportTime.toISO()}|${report.time}}}`);
    }

    const rows = segments.map(enrichSegment);
    rows.forEach((segment, i) => {
        const depMin = toMinutes(segment.dep);
        const arrMin = toMinutes(segment.arr);
        lines.push(render(templates.segment, { ...segment, duration: durationBetween(depMin, arrMin) }));

        if (i < rows.length - 1) {
            lines.push(render(templates.wait, { wait: durationBetween(arrMin, toMinutes(rows[i + 1].dep)) }));
        }
    });

    if (layover) {
        lines.push('');
        lines.push(render(templates.layover, { layover }));
    }

    return lines.join('\n');
}

/**
 * Reads the synced calendar and returns the relevant flight schedule:
 * today's flights if any, otherwise those of the next flight day found.
 */
async function getFlightSchedule() {
    const snapshot = calendar.getSnapshot();

    if (snapshot.configured === 0) {
        return { title: titles.none, flights: 'No calendar source configured. Set ICAL_URL or configure calendar.sources (see /sources.html).' };
    }
    if (!snapshot.synced) {
        return {
            title: titles.none,
            flights: snapshot.syncing ? 'Calendar sync in progress...' : 'Calendar not available. Check /sources.html for details.',
        };
    }

    const events = snapshot.events;
    const startOfToday = DateTime.now().setZone(config.server.timezone).startOf('day');

    const todayEvents = [];
    const futureEvents = [];

    for (const event of events) {
        const start = DateTime.fromJSDate(new Date(event.start)).setZone(config.server.timezone);
        const entry = { date: start, description: event.description || '' };

        if (start.hasSame(startOfToday, 'day')) {
            todayEvents.push(entry);
        } else if (start > startOfToday) {
            futureEvents.push(entry);
        }
    }

    const toText = (list) => list
        .map((e) => buildFlightBlock(e.description, e.date))
        .join(config.display.block_separator);

    if (todayEvents.length > 0) {
        todayEvents.sort((a, b) => a.date - b.date);
        return { title: titles.today, flights: toText(todayEvents) };
    }

    if (futureEvents.length > 0) {
        futureEvents.sort((a, b) => a.date - b.date);

        const nextDate = futureEvents[0].date;
        const nextDayEvents = futureEvents.filter((e) => e.date.hasSame(nextDate, 'day'));
        const dateText = nextDate
            .setLocale(config.display.locale)
            .toFormat(config.display.next_date_format)
            .toUpperCase();

        return { title: render(titles.next, { date: dateText }), flights: toText(nextDayEvents) };
    }

    return { title: titles.none, flights: 'No scheduled flight found in your calendar.' };
}

module.exports = { getFlightSchedule };
