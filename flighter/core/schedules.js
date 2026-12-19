'use strict';

const configModule = require('./config');
const { createParser } = require('./parser');
const calendar = require('./calendar');

// Each schedule reads the events of its own sources and parses them with its own parser.
// The registry is rebuilt whenever the configuration is reloaded.
/** Builds the runtime schedules (with their parser) from compiled configuration schedules. */
function createRegistry(compiled) {
    return compiled.map((schedule) => ({
        name: schedule.name,
        label: schedule.label,
        sources: schedule.sources,
        display: schedule.display,
        parser: createParser(schedule.parserConfig),
    }));
}

let registry = createRegistry(configModule.schedules);
configModule.onReload(() => {
    registry = createRegistry(configModule.schedules);
});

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

module.exports = { createRegistry, list, get, snapshotFor };
