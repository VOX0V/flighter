'use strict';

const oauth = require('./google-oauth');

const API_BASE = 'https://www.googleapis.com/calendar/v3/calendars';
const REQUEST_TIMEOUT_MS = 20 * 1000;

const check = oauth.check;

/** Google event descriptions can contain basic HTML; the parser expects plain text lines. */
function htmlToText(value) {
    return value
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li)>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

function normalize(item, sourceName, calendarId) {
    const startValue = item.start && (item.start.dateTime || item.start.date);
    if (!startValue) return null;
    const endValue = item.end && (item.end.dateTime || item.end.date);

    return {
        source: sourceName,
        uid: item.id || '',
        summary: item.summary || '',
        description: htmlToText(item.description || ''),
        start: new Date(startValue),
        end: endValue ? new Date(endValue) : null,
        raw: { calendar_id: calendarId, ...item },
    };
}

async function fetchEvents(source, range) {
    const accessToken = await oauth.getAccessToken(source);
    const events = [];

    for (const calendarId of source.calendar_ids) {
        let pageToken;
        do {
            const params = new URLSearchParams({
                timeMin: range.from.toISOString(),
                timeMax: range.to.toISOString(),
                singleEvents: 'true', // expands recurring events
                orderBy: 'startTime',
                maxResults: '250',
            });
            if (pageToken) params.set('pageToken', pageToken);

            const response = await fetch(`${API_BASE}/${encodeURIComponent(calendarId)}/events?${params}`, {
                headers: { Authorization: `Bearer ${accessToken}` },
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });

            if (response.status === 401) {
                oauth.invalidateAccessToken(source.name); // refreshed on the next sync
                throw new Error('Google rejected the access token (401)');
            }
            if (!response.ok) {
                throw new Error(`Google Calendar API responded with status ${response.status}`);
            }

            const data = await response.json();
            for (const item of data.items || []) {
                if (item.status === 'cancelled') continue;
                const event = normalize(item, source.name, calendarId);
                if (event) events.push(event);
            }
            pageToken = data.nextPageToken;
        } while (pageToken);
    }

    return events;
}

module.exports = { check, fetchEvents };
