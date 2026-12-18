'use strict';

const express = require('express');
const schedules = require('../../core/schedules');
const { version } = require('../../package.json');

const router = express.Router();

router.get('/info', (req, res) => {
    res.json({ version });
});

router.get('/schedules', (req, res) => {
    res.json(schedules.list().map(({ name, label, sources }) => ({ name, label, sources })));
});

module.exports = router;
