'use strict';

const path = require('path');
const express = require('express');

let config;
let userConfigLoaded;
try {
    ({ config, userConfigLoaded } = require('./services/config'));
} catch (error) {
    console.error(`Flightboard configuration error:\n${error.message}`);
    process.exit(1);
}

const weatherRoutes = require('./routes/weather');
const flightsRoutes = require('./routes/flights');
const settingsRoutes = require('./routes/settings');

const app = express();
app.disable('x-powered-by');

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', weatherRoutes);
app.use('/api', flightsRoutes);
app.use('/api', settingsRoutes);

app.listen(config.server.port, () => {
    console.log(`Flightboard server listening on port ${config.server.port} (user configuration ${userConfigLoaded ? 'loaded' : 'not found, using defaults'})`);
});
