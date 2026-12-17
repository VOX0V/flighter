'use strict';

const express = require('express');
const calendar = require('../services/calendar');
const oauth = require('../services/calendar/google-oauth');
const { redact } = require('../services/calendar/redact');

const router = express.Router();

// Starts the Google consent flow for one configured "google" source.
router.get('/google/start', (req, res) => {
    const entry = calendar.getEntry(String(req.query.source || ''));
    if (!entry || entry.source.type !== 'google') {
        return res.status(404).type('text').send('Unknown Google calendar source.');
    }

    const problem = oauth.check(entry.source);
    if (problem) {
        return res.status(400).type('text').send(problem);
    }

    res.redirect(oauth.buildAuthUrl(entry.source));
});

// Google redirects here with ?code=...&state=... (or ?error=...). The response
// is always a redirect to a fixed page, so the code never stays in the URL.
router.get('/google/callback', async (req, res) => {
    try {
        const name = await oauth.handleCallback(req.query);
        calendar.refreshAll();
        res.redirect(`/sources.html?connected=${encodeURIComponent(name)}`);
    } catch (error) {
        console.error(`Google authorization failed: ${redact(error.message)}`);
        res.redirect('/sources.html?error=oauth');
    }
});

module.exports = router;
