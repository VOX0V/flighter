'use strict';

const express = require('express');
const { config, getVersion } = require('../../core/config');
const { version } = require('../../package.json');

const router = express.Router();

// Browser-side subset of the configuration (nothing secret).
router.get('/settings', (req, res) => {
    res.json({
        version,
        config_version: getVersion(),
        locale: config.display.locale,
        clocks: config.clocks.map(({ label, timezone, highlight }) => ({ label, timezone, highlight: Boolean(highlight) })),
        refresh: config.refresh,
    });
});

// Lightweight check polled by the dashboard: it reloads itself when this value changes.
router.get('/config-version', (req, res) => {
    res.json({ config_version: getVersion() });
});

module.exports = router;
