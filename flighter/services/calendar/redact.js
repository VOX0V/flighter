'use strict';

/** Removes URLs (which may embed secrets) from a message and limits its length. */
function redact(message) {
    return String(message)
        .replace(/\b(?:https?|webcal):\/\/\S+/gi, '[url]')
        .slice(0, 300);
}

module.exports = { redact };
