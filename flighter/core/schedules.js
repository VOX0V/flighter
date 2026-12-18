'use strict';

const configModule = require('./config');
const { createParser } = require('./parser');
const calendar = require('./calendar');

// Each schedule reads the events of its own sources and parses them with its own parser.
// The registry is rebuilt whenever the configuration is reloaded.
let registry = [];

function build() {
    registry = configModule.schedules.map((schedule) => ({
        name: schedule.name,
        label: schedule.label,
        sources: schedule.sources,
        display: schedule.display,
        parser: createParser(schedule.parserConfig),
    }));
}

build();
configModule.onReload(build);

function list() {
    return registry;
}

function get(name) {
    return registry.find((schedule) => schedule.name === name) || null;
}

/** Cached calendar snapshot restricted to the sources of a schedule. */
function snapshotFor(schedule) {
    return calendar.getSnapshot(schedule.sources);
}

module.exports = { list, get, snapshotFor };
