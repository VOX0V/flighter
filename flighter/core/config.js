'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const YAML = require('yaml');
const { DateTime } = require('luxon');
const { placeholders } = require('./template');

const ROOT = path.join(__dirname, '..');
const DEFAULT_FILE = path.join(ROOT, 'config.default.yml');
const USER_FILE = process.env.CONFIG_FILE || path.join(ROOT, 'data', 'config.yml');

const SCHEMA = {
    server: ['port', 'timezone'],
    admin: ['enabled', 'port', 'auth'],
    parser: ['regex_flags', 'time_format', 'constants', 'strip_patterns', 'report_pattern', 'segment_pattern'],
    display: ['locale', 'next_date_format', 'table_date_format', 'block_separator', 'titles', 'templates'],
    calendar: ['refresh_minutes', 'days_back', 'days_ahead', 'sources'],
    schedules: null,
    clocks: null,
    refresh: ['weather_seconds', 'flights_seconds', 'config_check_seconds'],
    weather: ['language'],
    debug: ['raw_endpoint'],
};
const SCHEDULE_KEYS = ['name', 'label', 'sources', 'parser', 'display'];
const SCHEDULE_DISPLAY_KEYS = ['titles', 'templates'];
const TITLE_KEYS = ['today', 'next', 'none'];
const TEMPLATE_KEYS = ['segment', 'wait', 'layover', 'report_upcoming', 'report_past'];

const SOURCE_KEYS = {
    ics: ['name', 'type', 'url_env'],
    caldav: ['name', 'type', 'url', 'username_env', 'password_env', 'calendar_names'],
    google: ['name', 'type', 'client_id_env', 'client_secret_env', 'calendar_ids'],
};
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const SEGMENT_REQUIRED_GROUPS = ['origin', 'destination', 'dep', 'arr'];
const REPORT_REQUIRED_GROUPS = ['time'];
const SEGMENT_COMPUTED_FIELDS = ['origin_city', 'origin_icao', 'destination_city', 'destination_icao', 'duration'];

/** Thrown when the configuration is invalid. `problems` is a list of { key, message, line?, column? }. */
class ConfigError extends Error {
    constructor(problems) {
        super(`Invalid configuration (user file: ${USER_FILE}):\n${problems.map((p) => `  - ${p.key ? `${p.key}: ` : ''}${p.message}`).join('\n')}`);
        this.name = 'ConfigError';
        this.problems = problems;
    }
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Recursively merges mappings; scalars and lists from `override` replace `base`. */
function deepMerge(base, override) {
    if (!isPlainObject(base) || !isPlainObject(override)) return override;
    const merged = { ...base };
    for (const [key, value] of Object.entries(override)) {
        merged[key] = key in base ? deepMerge(base[key], value) : value;
    }
    return merged;
}

function validZone(zone) {
    return typeof zone === 'string' && DateTime.now().setZone(zone).isValid;
}

function validLocale(locale) {
    try {
        Intl.getCanonicalLocales(locale);
        return typeof locale === 'string' && locale !== '';
    } catch (error) {
        return false;
    }
}

/** Compiles a pattern and checks its named groups. Returns { re, groups } or null. */
function compilePattern(key, source, flags, requiredGroups, fail) {
    if (typeof source !== 'string' || source === '') {
        fail(key, 'must be a non-empty string');
        return null;
    }
    let re;
    try {
        re = new RegExp(source, flags);
    } catch (error) {
        fail(key, `invalid regular expression (${error.message})`);
        return null;
    }
    const groups = [...source.matchAll(/\(\?<([A-Za-z_]\w*)>/g)].map((m) => m[1]);
    const missing = requiredGroups.filter((name) => !groups.includes(name));
    if (missing.length > 0) {
        fail(key, `missing required named group(s): ${missing.join(', ')}`);
    }
    return { re, groups };
}

function validate(cfg) {
    const errors = [];
    const fail = (key, message) => errors.push({ key, message });

    for (const key of Object.keys(cfg)) {
        if (!(key in SCHEMA)) fail(key, `unknown option (allowed: ${Object.keys(SCHEMA).join(', ')})`);
    }

    const mapping = (key, value, allowed) => {
        if (!isPlainObject(value)) {
            fail(key, 'must be a mapping');
            return false;
        }
        for (const k of Object.keys(value)) {
            if (!allowed.includes(k)) fail(`${key}.${k}`, `unknown option (allowed: ${allowed.join(', ')})`);
        }
        return true;
    };
    const text = (key, value) => {
        if (typeof value !== 'string' || value === '') {
            fail(key, 'must be a non-empty string');
            return false;
        }
        return true;
    };
    const positiveNumber = (key, value) => {
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) fail(key, 'must be a number greater than 0');
    };
    const wholeNumber = (key, value, minimum) => {
        if (!Number.isInteger(value) || value < minimum) fail(key, `must be an integer greater than or equal to ${minimum}`);
    };
    const stringList = (key, value) => {
        if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item === '')) {
            fail(key, 'must be a list of non-empty strings');
            return [];
        }
        return value;
    };
    // Checks that a mapping of text options has the expected keys, all non-empty strings
    // (with "partial", missing keys are allowed: used for per-schedule overrides).
    const textOptions = (key, section, keys, partial) => {
        if (!mapping(key, section, keys)) return false;
        let valid = true;
        for (const name of keys) {
            if (partial && section[name] === undefined) continue;
            if (!text(`${key}.${name}`, section[name])) valid = false;
        }
        return valid;
    };

    // Compiles a parser definition (global or per schedule). Returns null if it has errors.
    const compileParser = (key, parser) => {
        const startCount = errors.length;

        let flags = null;
        if (typeof parser.regex_flags !== 'string' || !/^[imsu]*$/.test(parser.regex_flags)) {
            fail(`${key}.regex_flags`, 'must be a string made of the characters i, m, s, u');
        } else {
            flags = [...new Set(('g' + parser.regex_flags).split(''))].join('');
        }
        text(`${key}.time_format`, parser.time_format);

        const constants = {};
        if (!isPlainObject(parser.constants)) {
            fail(`${key}.constants`, 'must be a mapping of string to string');
        } else {
            for (const [name, value] of Object.entries(parser.constants)) {
                if (!/^\w+$/.test(name)) fail(`${key}.constants.${name}`, 'name may only contain letters, digits and underscores');
                if (typeof value !== 'string') fail(`${key}.constants.${name}`, 'must be a string');
                constants[name] = value;
            }
        }

        const regex = { strip: [], report: null, segment: null };
        let groups = [];
        if (!Array.isArray(parser.strip_patterns)) {
            fail(`${key}.strip_patterns`, 'must be a list of regular expressions');
        } else if (flags) {
            parser.strip_patterns.forEach((source, i) => {
                const result = compilePattern(`${key}.strip_patterns[${i}]`, source, flags, [], fail);
                if (result) regex.strip.push(result.re);
            });
        }
        if (flags) {
            const report = compilePattern(`${key}.report_pattern`, parser.report_pattern, flags, REPORT_REQUIRED_GROUPS, fail);
            if (report) regex.report = report.re;
            const segment = compilePattern(`${key}.segment_pattern`, parser.segment_pattern, flags, SEGMENT_REQUIRED_GROUPS, fail);
            if (segment) {
                regex.segment = segment.re;
                groups = segment.groups;
            }
        }

        if (errors.length > startCount) return null;
        return {
            time_format: parser.time_format,
            constants,
            regex,
            fields: [...new Set([...groups, ...Object.keys(constants), ...SEGMENT_COMPUTED_FIELDS])],
        };
    };

    // server
    if (mapping('server', cfg.server, SCHEMA.server)) {
        if (!Number.isInteger(cfg.server.port) || cfg.server.port < 1 || cfg.server.port > 65535) {
            fail('server.port', 'must be an integer between 1 and 65535');
        }
        if (!validZone(cfg.server.timezone)) fail('server.timezone', 'must be a valid IANA time zone, e.g. America/Montreal');
    }

    // admin
    if (mapping('admin', cfg.admin, SCHEMA.admin)) {
        if (typeof cfg.admin.enabled !== 'boolean') fail('admin.enabled', 'must be true or false');
        if (typeof cfg.admin.auth !== 'boolean') fail('admin.auth', 'must be true or false');
        if (!Number.isInteger(cfg.admin.port) || cfg.admin.port < 1 || cfg.admin.port > 65535) {
            fail('admin.port', 'must be an integer between 1 and 65535');
        } else if (cfg.admin.enabled === true && isPlainObject(cfg.server) && cfg.admin.port === cfg.server.port) {
            fail('admin.port', 'must differ from server.port');
        }
    }

    // global parser (the default for every schedule)
    let globalParser = null;
    if (mapping('parser', cfg.parser, SCHEMA.parser)) {
        globalParser = compileParser('parser', cfg.parser);
    }

    // global display (the default for every schedule)
    if (mapping('display', cfg.display, SCHEMA.display)) {
        const d = cfg.display;
        if (!validLocale(d.locale)) fail('display.locale', 'must be a valid BCP 47 language tag, e.g. en-CA');
        text('display.next_date_format', d.next_date_format);
        text('display.table_date_format', d.table_date_format);
        text('display.block_separator', d.block_separator);
        textOptions('display.titles', d.titles, TITLE_KEYS, false);
        textOptions('display.templates', d.templates, TEMPLATE_KEYS, false);
    }

    // calendar
    let sources = [];
    if (mapping('calendar', cfg.calendar, SCHEMA.calendar)) {
        const c = cfg.calendar;
        positiveNumber('calendar.refresh_minutes', c.refresh_minutes);
        wholeNumber('calendar.days_back', c.days_back, 0);
        wholeNumber('calendar.days_ahead', c.days_ahead, 1);

        if (!Array.isArray(c.sources) || c.sources.length === 0) {
            fail('calendar.sources', 'must be a non-empty list');
        } else {
            const names = new Set();
            c.sources.forEach((source, i) => {
                const key = `calendar.sources[${i}]`;
                if (!isPlainObject(source)) {
                    fail(key, 'must be a mapping');
                    return;
                }
                const allowed = Object.hasOwn(SOURCE_KEYS, source.type) ? SOURCE_KEYS[source.type] : undefined;
                if (!allowed) {
                    fail(`${key}.type`, `must be one of: ${Object.keys(SOURCE_KEYS).join(', ')}`);
                    return;
                }
                mapping(key, source, allowed);

                if (typeof source.name !== 'string' || !/^[\w-]+$/.test(source.name)) {
                    fail(`${key}.name`, 'must be a string of letters, digits, "_" or "-"');
                } else if (names.has(source.name)) {
                    fail(`${key}.name`, `duplicate source name "${source.name}"`);
                } else {
                    names.add(source.name);
                }

                const envName = (field, fallback) => {
                    const value = source[field] === undefined ? fallback : source[field];
                    if (typeof value !== 'string' || !ENV_NAME.test(value)) {
                        fail(`${key}.${field}`, 'must be an environment variable name');
                    }
                    return value;
                };

                const normalized = { name: source.name, type: source.type };
                if (source.type === 'ics') {
                    normalized.url_env = envName('url_env');
                } else if (source.type === 'caldav') {
                    if (typeof source.url !== 'string' || !/^https:\/\/\S+$/.test(source.url)) {
                        fail(`${key}.url`, 'must be an https:// URL');
                    }
                    normalized.url = source.url;
                    normalized.username_env = envName('username_env');
                    normalized.password_env = envName('password_env');
                    normalized.calendar_names = source.calendar_names === undefined ? [] : stringList(`${key}.calendar_names`, source.calendar_names);
                } else {
                    normalized.client_id_env = envName('client_id_env', 'GOOGLE_CLIENT_ID');
                    normalized.client_secret_env = envName('client_secret_env', 'GOOGLE_CLIENT_SECRET');
                    normalized.calendar_ids = source.calendar_ids === undefined ? ['primary'] : stringList(`${key}.calendar_ids`, source.calendar_ids);
                }
                sources.push(normalized);
            });
        }
    }

    // schedules: each one reads some sources and has its own parser and display texts
    const schedules = [];
    const sourceNames = sources.map((source) => source.name);
    if (!Array.isArray(cfg.schedules) || cfg.schedules.length === 0) {
        fail('schedules', 'must be a non-empty list');
    } else {
        const names = new Set();
        cfg.schedules.forEach((schedule, i) => {
            const key = `schedules[${i}]`;
            if (!mapping(key, schedule, SCHEDULE_KEYS)) return;

            if (typeof schedule.name !== 'string' || !/^[\w-]+$/.test(schedule.name)) {
                fail(`${key}.name`, 'must be a string of letters, digits, "_" or "-"');
            } else if (names.has(schedule.name)) {
                fail(`${key}.name`, `duplicate schedule name "${schedule.name}"`);
            } else {
                names.add(schedule.name);
            }

            if (schedule.label !== undefined && typeof schedule.label !== 'string') {
                fail(`${key}.label`, 'must be a string');
            }

            let scheduleSources = sourceNames;
            if (schedule.sources !== undefined) {
                scheduleSources = stringList(`${key}.sources`, schedule.sources);
                if (Array.isArray(schedule.sources) && schedule.sources.length === 0) {
                    fail(`${key}.sources`, 'must not be empty (omit it to use all sources)');
                }
                for (const name of scheduleSources) {
                    if (!sourceNames.includes(name)) {
                        fail(`${key}.sources`, `unknown source "${name}" (defined: ${sourceNames.join(', ') || 'none'})`);
                    }
                }
            }

            // Parser: inherited from the global "parser", with optional overrides.
            let parser = globalParser;
            if (schedule.parser !== undefined) {
                parser = null;
                if (mapping(`${key}.parser`, schedule.parser, SCHEMA.parser) && isPlainObject(cfg.parser)) {
                    parser = compileParser(`${key}.parser`, deepMerge(cfg.parser, schedule.parser));
                }
            }

            // Display texts: inherited from the global "display", with optional overrides.
            let titles = isPlainObject(cfg.display) ? cfg.display.titles : undefined;
            let templates = isPlainObject(cfg.display) ? cfg.display.templates : undefined;
            if (schedule.display !== undefined && mapping(`${key}.display`, schedule.display, SCHEDULE_DISPLAY_KEYS)) {
                const override = schedule.display;
                if (override.titles !== undefined && textOptions(`${key}.display.titles`, override.titles, TITLE_KEYS, true)) {
                    titles = { ...titles, ...override.titles };
                }
                if (override.templates !== undefined && textOptions(`${key}.display.templates`, override.templates, TEMPLATE_KEYS, true)) {
                    templates = { ...templates, ...override.templates };
                }
            }

            // Placeholders are checked against this schedule's own parser fields.
            if (parser && isPlainObject(titles) && isPlainObject(templates)) {
                const checkPlaceholders = (prefix, section, keys, allowedFor) => {
                    for (const name of keys) {
                        if (typeof section[name] !== 'string') continue;
                        const allowed = allowedFor(name);
                        for (const used of placeholders(section[name])) {
                            if (!allowed.includes(used)) {
                                fail(`${prefix}.${name}`, `unknown placeholder {${used}} (available: ${allowed.map((a) => `{${a}}`).join(', ') || 'none'})`);
                            }
                        }
                    }
                };
                checkPlaceholders(`${key}.display.titles`, titles, TITLE_KEYS, (name) => (name === 'next' ? ['date'] : []));
                checkPlaceholders(`${key}.display.templates`, templates, TEMPLATE_KEYS, (name) => ({
                    segment: parser.fields,
                    wait: ['wait'],
                    layover: ['layover'],
                    report_upcoming: ['h', 'm', 's', 'time'],
                    report_past: ['time'],
                }[name]));

                schedules.push({
                    name: schedule.name,
                    label: schedule.label || '',
                    sources: scheduleSources,
                    parserConfig: parser,
                    display: { titles, templates },
                });
            }
        });
    }

    // clocks
    if (!Array.isArray(cfg.clocks) || cfg.clocks.length === 0) {
        fail('clocks', 'must be a non-empty list');
    } else {
        cfg.clocks.forEach((clock, i) => {
            const key = `clocks[${i}]`;
            if (!mapping(key, clock, ['label', 'timezone', 'highlight'])) return;
            text(`${key}.label`, clock.label);
            if (!validZone(clock.timezone)) fail(`${key}.timezone`, 'must be a valid IANA time zone');
            if (clock.highlight !== undefined && typeof clock.highlight !== 'boolean') fail(`${key}.highlight`, 'must be true or false');
        });
    }

    // refresh
    if (mapping('refresh', cfg.refresh, SCHEMA.refresh)) {
        positiveNumber('refresh.weather_seconds', cfg.refresh.weather_seconds);
        positiveNumber('refresh.flights_seconds', cfg.refresh.flights_seconds);
        positiveNumber('refresh.config_check_seconds', cfg.refresh.config_check_seconds);
    }

    // weather
    if (mapping('weather', cfg.weather, SCHEMA.weather)) {
        text('weather.language', cfg.weather.language);
    }

    // debug
    if (mapping('debug', cfg.debug, SCHEMA.debug)) {
        if (typeof cfg.debug.raw_endpoint !== 'boolean') fail('debug.raw_endpoint', 'must be true or false');
    }

    if (errors.length > 0) {
        throw new ConfigError(errors);
    }

    return { sources, schedules };
}

// ---------------------------------------------------------------------------
// Loading and hot reload
// ---------------------------------------------------------------------------

const DEFAULT_TEXT = fs.readFileSync(DEFAULT_FILE, 'utf8');
const DEFAULTS = YAML.parse(DEFAULT_TEXT);

/** Options that need a process restart because they define the listening ports. */
const RESTART_KEYS = [['server', 'port'], ['admin', 'port'], ['admin', 'enabled']];

/** Turns a problem key such as "schedules[1].parser.segment_pattern" into a YAML path. */
function pathFromKey(key) {
    const keyPath = [];
    for (const match of key.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
        keyPath.push(match[2] !== undefined ? Number(match[2]) : match[1]);
    }
    return keyPath;
}

/** Adds line and column to each problem: the nearest node of the user's YAML that exists. */
function locateProblems(problems, doc, lineCounter) {
    for (const problem of problems) {
        const keyPath = pathFromKey(problem.key);
        let node;
        while (keyPath.length > 0) {
            try {
                node = doc.getIn(keyPath, true);
            } catch (error) {
                node = undefined;
            }
            if (node) break;
            keyPath.pop();
        }
        const position = node && node.range ? lineCounter.linePos(node.range[0]) : { line: 1, col: 1 };
        problem.line = position.line;
        problem.column = position.col;
    }
}

/** Builds and validates a full configuration from the text of the user's file. Throws ConfigError. */
function buildState(userText) {
    const lineCounter = new YAML.LineCounter();
    const doc = YAML.parseDocument(userText, { lineCounter });

    if (doc.errors.length > 0) {
        throw new ConfigError(doc.errors.map((error) => {
            const position = error.linePos && error.linePos[0];
            return {
                key: '',
                message: `YAML syntax error: ${error.message.split('\n')[0]}`,
                line: position ? position.line : 1,
                column: position ? position.col : 1,
            };
        }));
    }

    const user = doc.toJS();
    if (user !== null && !isPlainObject(user)) {
        throw new ConfigError([{ key: '', message: 'the top level must be a mapping', line: 1, column: 1 }]);
    }

    const merged = deepMerge(structuredClone(DEFAULTS), user || {});
    let validated;
    try {
        validated = validate(merged);
    } catch (error) {
        if (error instanceof ConfigError) locateProblems(error.problems, doc, lineCounter);
        throw error;
    }
    merged.calendar.sources = validated.sources; // normalized, with defaults applied

    return { config: merged, schedules: validated.schedules };
}

/** Line (1-based) of a configuration key in the given user text; the nearest existing ancestor if the key is absent. */
function lineOfKey(userText, key) {
    const lineCounter = new YAML.LineCounter();
    const doc = YAML.parseDocument(userText, { lineCounter });
    const problem = { key };
    locateProblems([problem], doc, lineCounter);
    return problem.line;
}

function readUserText() {
    try {
        return fs.readFileSync(USER_FILE, 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return '';
        throw error;
    }
}

function hashText(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

// Stable objects: modules keep their reference, the content is replaced on reload.
const config = {};
const schedules = []; // compiled: { name, label, sources, parserConfig, display }
const listeners = [];
let version = '';
let bootValues = null;

function swap(state, userText) {
    for (const key of Object.keys(config)) delete config[key];
    Object.assign(config, state.config);
    schedules.splice(0, schedules.length, ...state.schedules);
    version = hashText(userText).slice(0, 12);
}

/** Checks the text of a user file without applying it. Returns { ok, errors }. */
function check(userText) {
    try {
        buildState(userText);
        return { ok: true, errors: [] };
    } catch (error) {
        if (error instanceof ConfigError) return { ok: false, errors: error.problems };
        throw error;
    }
}

/** Options changed since startup that only take effect after a restart. */
function restartRequired() {
    return RESTART_KEYS
        .filter(([section, option]) => config[section][option] !== bootValues[`${section}.${option}`])
        .map(([section, option]) => `${section}.${option}`);
}

/**
 * Validates the text, then replaces the running configuration and notifies the
 * subscribers. Nothing changes if the text is invalid (ConfigError is thrown).
 */
function apply(userText) {
    swap(buildState(userText), userText);

    for (const listener of listeners) {
        try {
            listener();
        } catch (error) {
            console.error(`Configuration reload listener failed: ${error.message}`);
        }
    }
    return { version, restartRequired: restartRequired() };
}

function onReload(listener) {
    listeners.push(listener);
}

// Initial load (throws ConfigError when the configuration is invalid).
const initialText = readUserText();
swap(buildState(initialText), initialText);
bootValues = {};
for (const [section, option] of RESTART_KEYS) {
    bootValues[`${section}.${option}`] = config[section][option];
}

module.exports = {
    config,
    schedules,
    userConfigLoaded: fs.existsSync(USER_FILE),
    userConfigFile: USER_FILE,
    getVersion: () => version,
    getDefaultText: () => DEFAULT_TEXT,
    readUserText,
    hashText,
    check,
    apply,
    build: buildState, // validates and compiles a draft without applying it (throws ConfigError)
    lineOfKey,
    onReload,
    restartRequired,
    ConfigError,
};
