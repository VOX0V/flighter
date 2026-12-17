'use strict';

const express = require('express');
const { getWeather } = require('../services/weather');

const router = express.Router();

router.get('/weather', async (req, res) => {
    try {
        res.json(await getWeather());
    } catch (error) {
        console.error(error);
        res.status(500).json({ configured: true, text: 'Weather unavailable.' });
    }
});

module.exports = router;
