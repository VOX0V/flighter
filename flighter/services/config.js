'use strict';

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const { DateTime } = require('luxon');
const { placeholders } = require('./template');

const ROOT = path.join(__dirname, '..');
const DEFAULT_FILE = path.join(ROOT, 'config.default.yml');
const USER_FILE = process.env.CONFIG_FILE || path.join(ROOT, 'data', 'config.yml');

const SCHEMA = {
    server: ['port', 'timezone'],
    parser: ['regex_flags', 'time_format', 'constants', 'strip_patterns', 'report_pattern', 'segment_pattern'],
    display: ['locale', 'next_date_format', 'table_date_format', 'block_separator', 'titles', 'templates'],
    calendar: ['refresh_minutes', 'days_back', 'days_ahead', 'sources'],
    clocks: null,
    refresh: ['weather_seconds', 'flights_seconds'],
    weather: ['language'],
    debug: ['raw_endpoint'],
};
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

function readYaml(file, required) {
    if (!fs.existsSync(file)) {
        if (required) throw new Error(`Configuration file not found: ${file}`);
        return {};
    }
    let parsed;
    try {
        parsed = YAML.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        throw new Error(`Invalid YAML in ${file}: ${error.message}`);
    }
    if (parsed === null || parsed === undefined) return {};
    if (!isPlainObject(parsed)) throw new Error(`${file}: the top level must be a mapping`);
    return parsed;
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
function compilePattern(key, source, flags, requiredGroups, errors) {
    if (typeof source !== 'string' || source === '') {
        errors.push(`${key}: must be a non-empty string`);
        return null;
    }
    let re;
    try {
        re = new RegExp(source, flags);
    } catch (error) {
        errors.push(`${key}: invalid regular expression (${error.message})`);
        return null;
    }
    const groups = [...source.matchAll(/\(\?<([A-Za-z_]\w*)>/g)].map((m) => m[1]);
    const missing = requiredGroups.filter((name) => !groups.includes(name));
    if (missing.length > 0) {
        errors.push(`${key}: missing required named group(s): ${missing.join(', ')}`);
    }
    return { re, groups };
}

function validate(cfg) {
    const errors = [];
    const fail = (key, message) => errors.push(`${key}: ${message}`);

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

    const compiled = { strip: [], report: null, segment: null };
    let sources = [];
    let segmentFields = new Set(SEGMENT_COMPUTED_FIELDS);

    // server
    if (mapping('server', cfg.server, SCHEMA.server)) {
        if (!Number.isInteger(cfg.server.port) || cfg.server.port < 1 || cfg.server.port > 65535) {
            fail('server.port', 'must be an integer between 1 and 65535');
        }
        if (!validZone(cfg.server.timezone)) fail('server.timezone', 'must be a valid IANA time zone, e.g. America/Montreal');
    }

    // parser
    if (mapping('parser', cfg.parser, SCHEMA.parser)) {
        const p = cfg.parser;
        let flags = null;
        if (typeof p.regex_flags !== 'string' || !/^[imsu]*$/.test(p.regex_flags)) {
            fail('parser.regex_flags', 'must be a string made of the characters i, m, s, u');
        } else {
            flags = [...new Set(('g' + p.regex_flags).split(''))].join('');
        }
        text('parser.time_format', p.time_format);

        const constants = {};
        if (!isPlainObject(p.constants)) {
            fail('parser.constants', 'must be a mapping of string to string');
        } else {
            for (const [name, value] of Object.entries(p.constants)) {
                if (!/^\w+$/.test(name)) fail(`parser.constants.${name}`, 'name may only contain letters, digits and underscores');
                if (typeof value !== 'string') fail(`parser.constants.${name}`, 'must be a string');
                constants[name] = value;
            }
        }

        if (!Array.isArray(p.strip_patterns)) {
            fail('parser.strip_patterns', 'must be a list of regular expressions');
        } else if (flags) {
            p.strip_patterns.forEach((source, i) => {
                const result = compilePattern(`parser.strip_patterns[${i}]`, source, flags, [], errors);
                if (result) compiled.strip.push(result.re);
            });
        }

        if (flags) {
            const report = compilePattern('parser.report_pattern', p.report_pattern, flags, REPORT_REQUIRED_GROUPS, errors);
            if (report) compiled.report = report.re;
            const segment = compilePattern('parser.segment_pattern', p.segment_pattern, flags, SEGMENT_REQUIRED_GROUPS, errors);
            if (segment) {
                compiled.segment = segment.re;
                segmentFields = new Set([...segment.groups, ...Object.keys(constants), ...SEGMENT_COMPUTED_FIELDS]);
            }
        }
    }

    // display
    if (mapping('display', cfg.display, SCHEMA.display)) {
        const d = cfg.display;
        if (!validLocale(d.locale)) fail('display.locale', 'must be a valid BCP 47 language tag, e.g. en-CA');
        text('display.next_date_format', d.next_date_format);
        text('display.table_date_format', d.table_date_format);
        text('display.block_separator', d.block_separator);

        const checkTemplates = (key, section, keys, allowedFor) => {
            if (!mapping(key, section, keys)) return;
            for (const name of keys) {
                const fullKey = `${key}.${name}`;
                if (!text(fullKey, section[name])) continue;
                const allowed = allowedFor(name);
                for (const used of placeholders(section[name])) {
                    if (!allowed.includes(used)) {
                        fail(fullKey, `unknown placeholder {${used}} (available: ${allowed.map((a) => `{${a}}`).join(', ') || 'none'})`);
                    }
                }
            }
        };
        checkTemplates('display.titles', d.titles, TITLE_KEYS, (name) => (name === 'next' ? ['date'] : []));
        checkTemplates('display.templates', d.templates, TEMPLATE_KEYS, (name) => ({
            segment: [...segmentFields],
            wait: ['wait'],
            layover: ['layover'],
            report_upcoming: ['h', 'm', 's', 'time'],
            report_past: ['time'],
        }[name]));
    }

    // calendar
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
        throw new Error(`Invalid configuration (user file: ${USER_FILE}):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    }

    return { compiled, sources };
}

const merged = deepMerge(readYaml(DEFAULT_FILE, true), readYaml(USER_FILE, false));
const { compiled: regex, sources } = validate(merged);
merged.calendar.sources = sources; // normalized, with defaults applied

module.exports = {
    config: Object.freeze(merged),
    regex,
    userConfigLoaded: fs.existsSync(USER_FILE),
    userConfigFile: USER_FILE,
};
