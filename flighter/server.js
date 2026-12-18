'use strict';

const { version } = require('./package.json');

let config;
let userConfigLoaded;
try {
    ({ config, userConfigLoaded } = require('./core/config'));
} catch (error) {
    console.error(`Flighter configuration error:\n${error.message}`);
    process.exit(1);
}

const calendar = require('./core/calendar');
const displayApp = require('./display/app');
const adminApp = require('./admin/app');

function listen(app, name, port) {
    const server = app.listen(port, () => {
        console.log(`Flighter v${version} ${name} listening on port ${port}`);
    });
    server.on('error', (error) => {
        console.error(`Flighter ${name} could not listen on port ${port}: ${error.message}`);
        process.exit(1);
    });
}

console.log(`Flighter v${version} starting (user configuration ${userConfigLoaded ? 'loaded' : 'not found, using defaults'})`);

listen(displayApp, 'display', config.server.port);
if (config.admin.enabled) {
    listen(adminApp, 'admin', config.admin.port);
}

calendar.start();
