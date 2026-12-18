'use strict';

const fs = require('fs');
const express = require('express');
const configModule = require('../../core/config');

const router = express.Router();
router.use(express.json({ limit: '100kb' }));

// Custom header: a cross-site form post cannot set it.
function requireHeader(req, res, next) {
    if (req.get('X-Requested-With') !== 'flighter') {
        return res.status(400).json({ ok: false, error: 'Missing X-Requested-With header.' });
    }
    next();
}

function yamlFrom(req) {
    return req.body && typeof req.body.yaml === 'string' ? req.body.yaml : null;
}

// Current user file (empty when it does not exist), the defaults, and the hash used to detect concurrent edits.
router.get('/config', (req, res) => {
    try {
        const text = configModule.readUserText();
        res.json({
            yaml: text,
            exists: fs.existsSync(configModule.userConfigFile),
            hash: configModule.hashText(text),
            version: configModule.getVersion(),
            defaults: configModule.getDefaultText(),
            restart_required: configModule.restartRequired(),
        });
    } catch (error) {
        console.error(`Unable to read the configuration file: ${error.code || error.message}`);
        res.status(500).json({ error: 'Unable to read the configuration file.' });
    }
});

// Validates without saving. Always 200 for a well-formed request: { ok, errors: [{ key, message, line, column }] }.
router.post('/config/validate', requireHeader, (req, res) => {
    const text = yamlFrom(req);
    if (text === null) {
        return res.status(400).json({ ok: false, error: 'Expected a JSON body with a "yaml" string.' });
    }
    res.json(configModule.check(text));
});

// Validates, saves (atomic write, previous file kept as .bak) and applies without restart.
router.put('/config', requireHeader, (req, res) => {
    const text = yamlFrom(req);
    const baseHash = req.body && typeof req.body.base_hash === 'string' ? req.body.base_hash : null;
    if (text === null || baseHash === null) {
        return res.status(400).json({ ok: false, error: 'Expected a JSON body with "yaml" and "base_hash" strings.' });
    }

    const result = configModule.check(text);
    if (!result.ok) {
        return res.status(422).json(result);
    }

    const file = configModule.userConfigFile;
    const backup = `${file}.bak`;
    const temporary = `${file}.tmp`;

    let current;
    try {
        current = configModule.readUserText();
    } catch (error) {
        console.error(`Unable to read the configuration file: ${error.code || error.message}`);
        return res.status(500).json({ ok: false, error: 'Unable to read the configuration file.' });
    }
    if (configModule.hashText(current) !== baseHash) {
        return res.status(409).json({ ok: false, error: 'The configuration changed on disk since you opened it. Reload the page to see the current version.' });
    }

    const existed = fs.existsSync(file);
    try {
        if (existed) fs.copyFileSync(file, backup);
        fs.writeFileSync(temporary, text, { mode: existed ? fs.statSync(file).mode & 0o777 : 0o644 });
        fs.renameSync(temporary, file);
    } catch (error) {
        console.error(`Unable to write the configuration file: ${error.code || error.message}`);
        fs.rmSync(temporary, { force: true });
        return res.status(500).json({ ok: false, error: 'Unable to write the configuration file. Check that the data folder is writable.' });
    }

    let applied;
    try {
        applied = configModule.apply(text);
    } catch (error) {
        // The text was validated just before, so this should not happen: restore the previous file.
        console.error(`Unable to apply the configuration: ${error.message}`);
        if (existed) fs.copyFileSync(backup, file);
        else fs.rmSync(file, { force: true });
        return res.status(500).json({ ok: false, error: 'The configuration could not be applied; the previous file was restored.' });
    }

    res.json({
        ok: true,
        hash: configModule.hashText(text),
        version: applied.version,
        restart_required: applied.restartRequired,
    });
});

router.use((error, req, res, next) => {
    if (error.type === 'entity.too.large') {
        return res.status(413).json({ ok: false, error: 'The configuration is too large (100 KB maximum).' });
    }
    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({ ok: false, error: 'Invalid JSON body.' });
    }
    next(error);
});

module.exports = router;
