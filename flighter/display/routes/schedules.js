'use strict';

const express = require('express');
const { getScheduleViews } = require('../services/schedule-view');

const router = express.Router();

router.get('/schedules', (req, res) => {
    try {
        res.json(getScheduleViews());
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error while building the schedules.' });
    }
});

module.exports = router;
