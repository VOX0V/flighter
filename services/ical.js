'use strict';

const ical = require('node-ical');

const ICAL_URL_RAW = process.env.ICAL_URL;
// node-ical (and the underlying HTTP libraries) only understand http/https,
// not the webcal: scheme. Normalize it here rather than forcing the user to
// change their calendar link.
const ICAL_URL = ICAL_URL_RAW ? ICAL_URL_RAW.replace(/^webcal:\/\//i, 'https://') : ICAL_URL_RAW;

function isCalendarConfigured() {
    return Boolean(ICAL_URL);
}

/** Fetches the whole calendar as returned by node-ical (all entry types). */
async function fetchCalendar() {
    return await ical.fromURL(ICAL_URL);
}

/** Fetches the calendar and returns only the VEVENT entries that have a start date. */
async function getEvents() {
    const calendar = await fetchCalendar();
    return Object.values(calendar).filter((entry) => entry && entry.type === 'VEVENT' && entry.start);
}

module.exports = { isCalendarConfigured, fetchCalendar, getEvents };
