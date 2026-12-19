'use strict';

const { DateTime } = require('luxon');
const { getAirport } = require('./airports');

/**
 * Formats a number of minutes as "XhYY", handling midnight rollover
 * (e.g. arrival the next day). Returns "?" when the value is unknown.
 */
function formatDuration(minutes) {
    if (minutes === null) return '?';
    const m = ((minutes % 1440) + 1440) % 1440;
    return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

/** Formatted duration between two minute values; "?" if either is unknown. */
function durationBetween(fromMinutes, toMinutesValue) {
    if (fromMinutes === null || toMinutesValue === null) return formatDuration(null);
    return formatDuration(toMinutesValue - fromMinutes);
}

/** Adds airport information (city, ICAO) to a parsed segment. */
function enrichSegment(fields) {
    const origin = getAirport(fields.origin);
    const destination = getAirport(fields.destination);
    return {
        ...fields,
        origin_city: origin ? origin.city : fields.origin,
        origin_icao: origin ? origin.icao : null,
        destination_city: destination ? destination.city : fields.destination,
        destination_icao: destination ? destination.icao : null,
    };
}

/**
 * Creates the parser of one schedule from its compiled parser configuration
 * ({ time_format, constants, regex: { strip, report, segment } }).
 */
function createParser(parserConfig) {
    const { time_format: timeFormat, constants, regex } = parserConfig;

    /** Converts a time string (time_format) to minutes since midnight, or null if invalid. */
    function toMinutes(value) {
        const time = DateTime.fromFormat(String(value), timeFormat, { zone: 'utc' });
        return time.isValid ? time.hour * 60 + time.minute : null;
    }

    /** Removes everything the strip patterns match. */
    function stripText(description) {
        let text = description || '';
        for (const re of regex.strip) {
            text = text.replace(re, '');
        }
        return text.trimEnd();
    }

    /**
     * Explains how a description is parsed, for the parser workbench:
     *  - removed: the fragments matched by each strip pattern
     *  - lines:   the remaining lines, each tagged report, segment, unmatched or empty
     *  - parsed:  the result of parseDescription
     */
    function analyze(description) {
        const original = description || '';

        const removed = [];
        regex.strip.forEach((re, pattern) => {
            for (const match of original.matchAll(re)) {
                if (match[0].trim() !== '') removed.push({ pattern, text: match[0].trim() });
            }
        });

        const text = stripText(original);
        const covered = [];
        for (const [re, status] of [[regex.report, 'report'], [regex.segment, 'segment']]) {
            for (const match of text.matchAll(re)) {
                covered.push({ start: match.index, end: match.index + match[0].length, status });
            }
        }

        const lines = [];
        let offset = 0;
        for (const line of text.split('\n')) {
            const start = offset;
            const end = offset + line.length;
            offset = end + 1;
            const hit = covered.find((range) => range.start < end && range.end > start);
            lines.push({ text: line, status: line.trim() === '' ? 'empty' : hit ? hit.status : 'unmatched' });
        }

        return { removed, lines, parsed: parseDescription(original) };
    }

    /**
     * Parses an event description. Returns { report, segments, layover }:
     *  - report:   { time, hour, minute } or null
     *  - segments: one object per matching line (constants + every named group)
     *  - layover:  the remaining text (hotel etc.) joined with ", "
     */
    function parseDescription(description) {
        const text = stripText(description);

        let report = null;
        const reportMatch = text.matchAll(regex.report).next().value;
        if (reportMatch) {
            const time = reportMatch.groups.time;
            const parsed = DateTime.fromFormat(time, timeFormat, { zone: 'utc' });
            if (parsed.isValid) {
                report = { time, hour: parsed.hour, minute: parsed.minute };
            }
        }

        const segments = [];
        for (const match of text.matchAll(regex.segment)) {
            const fields = { ...constants };
            for (const [name, value] of Object.entries(match.groups || {})) {
                fields[name] = value === undefined ? '' : value;
            }
            segments.push(fields);
        }

        const layover = text
            .replace(regex.report, '')
            .replace(regex.segment, '')
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length > 0)
            .join(', ');

        return { report, segments, layover };
    }

    return { parseDescription, analyze, toMinutes };
}

module.exports = { createParser, enrichSegment, durationBetween, formatDuration };
