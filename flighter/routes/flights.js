'use strict';

const express = require('express');
const { config } = require('../services/config');
const { getFlightSchedule } = require('../services/flights');
const { getFlightTable } = require('../services/flights-data');
const { getRawCalendar } = require('../services/raw');

const router = express.Router();

router.get('/flights', async (req, res) => {
    try {
        res.json(await getFlightSchedule());
    } catch (error) {
        console.error(error);
        res.status(500).json({ title: '✈️ ERROR', flights: 'Error while reading your calendar.' });
    }
});

router.get('/flights-data', async (req, res) => {
    try {
        res.json(await getFlightTable());
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Unable to build the flight table.' });
    }
});

// Raw calendar data and parser output. Disabled unless debug.raw_endpoint is true.
router.get('/raw', async (req, res) => {
    if (!config.debug.raw_endpoint) {
        return res.status(404).json({ error: 'Raw endpoint disabled. Set debug.raw_endpoint to true in the configuration.' });
    }
    try {
        res.json(await getRawCalendar());
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Unable to read the calendar.' });
    }
});

module.exports = router;
