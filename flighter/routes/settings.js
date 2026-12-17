'use strict';

const express = require('express');
const { config } = require('../services/config');
const { version } = require('../package.json');

const router = express.Router();

// Browser-side subset of the configuration (nothing secret).
router.get('/settings', (req, res) => {
    res.json({
        version,
        locale: config.display.locale,
        clocks: config.clocks.map(({ label, timezone, highlight }) => ({ label, timezone, highlight: Boolean(highlight) })),
        refresh: config.refresh,
        templates: {
            report_upcoming: config.display.templates.report_upcoming,
            report_past: config.display.templates.report_past,
        },
    });
});

module.exports = router;
