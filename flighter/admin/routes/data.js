'use strict';

const express = require('express');
const { config } = require('../../core/config');
const schedules = require('../../core/schedules');
const { getFlightTable } = require('../services/flights-data');
const { getRawCalendar } = require('../services/raw');

const router = express.Router();

/** Resolves the optional ?schedule= parameter. Returns { schedule } or { error }. */
function selectedSchedule(req) {
    const name = typeof req.query.schedule === 'string' ? req.query.schedule : '';
    if (name === '') return { schedule: null };

    const schedule = schedules.get(name);
    return schedule ? { schedule } : { error: 'Unknown schedule.' };
}

router.get('/flights-data', (req, res) => {
    const { schedule, error } = selectedSchedule(req);
    if (error) return res.status(404).json({ error });

    try {
        res.json(getFlightTable(schedule));
    } catch (failure) {
        console.error(failure);
        res.status(500).json({ error: 'Unable to build the flight table.' });
    }
});

// Raw calendar data and parser output. Disabled unless debug.raw_endpoint is true.
router.get('/raw', (req, res) => {
    if (!config.debug.raw_endpoint) {
        return res.status(404).json({ error: 'Raw endpoint disabled. Set debug.raw_endpoint to true in the configuration.' });
    }

    const { schedule, error } = selectedSchedule(req);
    if (error) return res.status(404).json({ error });

    try {
        res.json(getRawCalendar(schedule));
    } catch (failure) {
        console.error(failure);
        res.status(500).json({ error: 'Unable to read the calendar.' });
    }
});

module.exports = router;
