'use strict';

const path = require('path');
const express = require('express');
const { version } = require('./package.json');

let config;
let userConfigLoaded;
try {
    ({ config, userConfigLoaded } = require('./services/config'));
} catch (error) {
    console.error(`Flighter configuration error:\n${error.message}`);
    process.exit(1);
}

const weatherRoutes = require('./routes/weather');
const flightsRoutes = require('./routes/flights');
const settingsRoutes = require('./routes/settings');
const sourcesRoutes = require('./routes/sources');
const authRoutes = require('./routes/auth');
const calendar = require('./services/calendar');

const app = express();
app.disable('x-powered-by');

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', weatherRoutes);
app.use('/api', flightsRoutes);
app.use('/api', settingsRoutes);
app.use('/api', sourcesRoutes);
app.use('/auth', authRoutes);

app.listen(config.server.port, () => {
    console.log(`Flighter v${version} listening on port ${config.server.port} (user configuration ${userConfigLoaded ? 'loaded' : 'not found, using defaults'})`);
    calendar.start();
});
