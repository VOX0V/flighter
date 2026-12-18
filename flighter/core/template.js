'use strict';

const PLACEHOLDER = /\{(\w+)\}/g;

/** Replaces every {name} in the template with values[name] (empty if missing). */
function render(template, values) {
    return template.replace(PLACEHOLDER, (match, name) => {
        const value = values[name];
        return value === undefined || value === null ? '' : String(value);
    });
}

/** Returns the list of placeholder names used in the template. */
function placeholders(template) {
    return [...template.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

module.exports = { render, placeholders };
