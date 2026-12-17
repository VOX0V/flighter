'use strict';

const express = require('express');
const calendar = require('../services/calendar');

const router = express.Router();

// Status of every calendar source (no secrets).
router.get('/sources', (req, res) => {
    res.json(calendar.getStatus());
});

// Triggers an immediate sync. The custom header blocks cross-site form posts.
router.post('/sources/refresh', (req, res) => {
    if (req.get('X-Requested-With') !== 'flighter') {
        return res.status(400).json({ error: 'Missing X-Requested-With header.' });
    }
    calendar.refreshAll();
    res.status(202).json({ ok: true });
});

module.exports = router;
