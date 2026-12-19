'use strict';

// Parser workbench and clock preview. Everything here works on a DRAFT of the
// configuration (the text of the editor, not yet saved) and has no side effect.

const crypto = require('crypto');
const express = require('express');
const { DateTime } = require('luxon');
const configModule = require('../../core/config');
const schedulesModule = require('../../core/schedules');
const { getScheduleViews, buildFlightBlock } = require('../../core/schedule-view');
const { enrichSegment, durationBetween } = require('../../core/parser');

const router = express.Router();
router.use(express.json({ limit: '100kb' }));

// Custom header: a cross-site form post cannot set it.
function requireHeader(req, res, next) {
    if (req.get('X-Requested-With') !== 'flighter') {
        return res.status(400).json({ ok: false, error: 'Missing X-Requested-With header.' });
    }
    next();
}

/**
 * Compiles the draft from req.body.yaml and calls handler({ config, registry, text }).
 * An invalid draft answers { ok: false, errors } (200), like the validate endpoint.
 */
function withDraft(req, res, handler) {
    const text = req.body && typeof req.body.yaml === 'string' ? req.body.yaml : null;
    if (text === null) {
        return res.status(400).json({ ok: false, error: 'Expected a JSON body with a "yaml" string.' });
    }

    let draft;
    try {
        const state = configModule.build(text);
        draft = { config: state.config, registry: schedulesModule.createRegistry(state.schedules), text };
    } catch (error) {
        if (error instanceof configModule.ConfigError) {
            return res.json({ ok: false, errors: error.problems });
        }
        console.error(`Unable to build the draft: ${error.message}`);
        return res.status(500).json({ ok: false, error: 'Unable to build the draft.' });
    }

    try {
        handler(draft);
    } catch (error) {
        console.error(`Workbench error: ${error.message}`);
        res.status(500).json({ ok: false, error: 'The request failed.' });
    }
}

function eventId(event) {
    return crypto.createHash('sha1').update(`${event.source}|${event.uid}|${event.start.toISOString()}`).digest('hex').slice(0, 10);
}

function pickSchedule(draft, name) {
    return draft.registry.find((schedule) => schedule.name === name) || draft.registry[0] || null;
}

// Clock preview: what the dashboard would show with the draft, on the real cached events.
router.post('/preview', requireHeader, (req, res) => {
    withDraft(req, res, ({ config, registry }) => {
        res.json({
            ok: true,
            settings: {
                locale: config.display.locale,
                clocks: config.clocks.map(({ label, timezone, highlight }) => ({ label, timezone, highlight: Boolean(highlight) })),
            },
            schedules: getScheduleViews(registry, config, schedulesModule.snapshotFor),
            weather: 'Weather (not shown in the preview)',
        });
    });
});

// Schedules of the draft and, when event data is enabled, the cached events of one schedule.
router.post('/parser-events', requireHeader, (req, res) => {
    withDraft(req, res, (draft) => {
        const schedule = pickSchedule(draft, req.body.schedule);
        const eventsEnabled = configModule.config.debug.raw_endpoint;

        let events = [];
        if (schedule && eventsEnabled) {
            events = schedulesModule.snapshotFor(schedule).events
                .map((event) => ({ id: eventId(event), start: event.start.toISOString(), source: event.source, summary: event.summary }))
                .sort((a, b) => b.start.localeCompare(a.start));
        }

        res.json({
            ok: true,
            schedules: draft.registry.map(({ name, label }) => ({ name, label })),
            selected: schedule ? schedule.name : null,
            events_enabled: eventsEnabled,
            events,
        });
    });
});

// Parses one description (pasted, or a cached event) with a schedule's draft parser.
router.post('/parser-test', requireHeader, (req, res) => {
    withDraft(req, res, (draft) => {
        const index = draft.registry.findIndex((schedule) => schedule.name === req.body.schedule);
        if (index === -1) {
            return res.json({ ok: false, error: 'Unknown schedule in the draft.' });
        }
        const schedule = draft.registry[index];
        const zone = draft.config.server.timezone;

        let description;
        let start;
        if (typeof req.body.text === 'string') {
            description = req.body.text;
            start = DateTime.now().setZone(zone);
        } else if (typeof req.body.event_id === 'string') {
            if (!configModule.config.debug.raw_endpoint) {
                return res.json({ ok: false, error: 'Event data is disabled. Set debug.raw_endpoint to true, or paste a sample.' });
            }
            const event = schedulesModule.snapshotFor(schedule).events.find((item) => eventId(item) === req.body.event_id);
            if (!event) {
                return res.json({ ok: false, error: 'Event not found (the calendar may have been synced since).' });
            }
            description = event.description;
            start = DateTime.fromJSDate(event.start).setZone(zone);
        } else {
            return res.status(400).json({ ok: false, error: 'Expected "text" or "event_id".' });
        }

        const analysis = schedule.parser.analyze(description);
        const segments = analysis.parsed.segments.map(enrichSegment).map((segment) => ({
            ...segment,
            duration: durationBetween(schedule.parser.toMinutes(segment.dep), schedule.parser.toMinutes(segment.arr)),
        }));

        res.json({
            ok: true,
            removed: analysis.removed,
            lines: analysis.lines,
            report: analysis.parsed.report,
            segments,
            layover: analysis.parsed.layover,
            block: buildFlightBlock(schedule, description, start),
            parser_line: configModule.lineOfKey(draft.text, `schedules[${index}].parser`),
        });
    });
});

module.exports = router;
