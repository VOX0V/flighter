'use strict';

const express = require('express');
const { config } = require('../../core/config');
const schedules = require('../../core/schedules');
const { getScheduleViews } = require('../../core/schedule-view');

const router = express.Router();

router.get('/schedules', (req, res) => {
    try {
        res.json(getScheduleViews(schedules.list(), config, schedules.snapshotFor));
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error while building the schedules.' });
    }
});

module.exports = router;
