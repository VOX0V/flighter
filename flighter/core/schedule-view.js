'use strict';

const { DateTime } = require('luxon');
const { enrichSegment, durationBetween } = require('./parser');
const { render } = require('./template');

/**
 * Builds the display block of one pairing: report token first, then one line
 * per flight segment with its duration and the wait until the next departure,
 * then the layover (hotel).
 */
function buildFlightBlock(schedule, description, flightDate) {
    const { parser, display } = schedule;
    const { templates } = display;
    const { report, segments, layover } = parser.parseDescription(description);
    const lines = [];

    // Report token (the countdown is computed client-side)
    if (report) {
        const reportTime = flightDate.set({ hour: report.hour, minute: report.minute, second: 0, millisecond: 0 });
        lines.push(`{{REPORT|${reportTime.toISO()}|${report.time}}}`);
    }

    const rows = segments.map(enrichSegment);
    rows.forEach((segment, i) => {
        const depMin = parser.toMinutes(segment.dep);
        const arrMin = parser.toMinutes(segment.arr);
        lines.push(render(templates.segment, { ...segment, duration: durationBetween(depMin, arrMin) }));

        if (i < rows.length - 1) {
            lines.push(render(templates.wait, { wait: durationBetween(arrMin, parser.toMinutes(rows[i + 1].dep)) }));
        }
    });

    if (layover) {
        lines.push('');
        lines.push(render(templates.layover, { layover }));
    }

    return lines.join('\n');
}

/**
 * Display data of one schedule: today's flights if any, otherwise those of the
 * next flight day found. `cfg` provides server.timezone and the display
 * options; `snapshotFor(schedule)` returns the cached calendar snapshot.
 */
function getScheduleView(schedule, cfg, snapshotFor) {
    const { titles } = schedule.display;
    const countdown = {
        report_upcoming: schedule.display.templates.report_upcoming,
        report_past: schedule.display.templates.report_past,
    };
    const view = (title, flights) => ({ name: schedule.name, label: schedule.label, title, flights, countdown });

    const snapshot = snapshotFor(schedule);

    if (snapshot.configured === 0) {
        return view(titles.none, 'No calendar source configured for this schedule.');
    }
    if (!snapshot.synced) {
        return view(titles.none, snapshot.syncing ? 'Calendar sync in progress...' : 'Calendar not available. Check the admin interface.');
    }

    const zone = cfg.server.timezone;
    const startOfToday = DateTime.now().setZone(zone).startOf('day');
    const todayEvents = [];
    const futureEvents = [];

    for (const event of snapshot.events) {
        const start = DateTime.fromJSDate(new Date(event.start)).setZone(zone);
        const entry = { date: start, description: event.description || '' };

        if (start.hasSame(startOfToday, 'day')) {
            todayEvents.push(entry);
        } else if (start > startOfToday) {
            futureEvents.push(entry);
        }
    }

    const toText = (list) => list
        .map((e) => buildFlightBlock(schedule, e.description, e.date))
        .join(cfg.display.block_separator);

    if (todayEvents.length > 0) {
        todayEvents.sort((a, b) => a.date - b.date);
        return view(titles.today, toText(todayEvents));
    }

    if (futureEvents.length > 0) {
        futureEvents.sort((a, b) => a.date - b.date);

        const nextDate = futureEvents[0].date;
        const nextDayEvents = futureEvents.filter((e) => e.date.hasSame(nextDate, 'day'));
        const dateText = nextDate
            .setLocale(cfg.display.locale)
            .toFormat(cfg.display.next_date_format)
            .toUpperCase();

        return view(render(titles.next, { date: dateText }), toText(nextDayEvents));
    }

    return view(titles.none, 'No scheduled flight found in your calendar.');
}

/** Display data of every schedule of a registry, in configuration order. */
function getScheduleViews(registry, cfg, snapshotFor) {
    return registry.map((schedule) => getScheduleView(schedule, cfg, snapshotFor));
}

module.exports = { buildFlightBlock, getScheduleViews };
