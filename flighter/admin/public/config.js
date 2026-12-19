// Configuration page: YAML editor (CodeMirror when the bundle is present,
// a plain textarea otherwise), live validation, save and apply without restart.
(function () {
    const STARTER = [
        '# Flighter configuration overrides.',
        '# Add only the options you want to change; everything else uses the defaults',
        '# (see the Defaults tab for every option, its type and its default).',
        '',
    ].join('\n');

    const els = {
        save: document.getElementById('save'),
        revert: document.getElementById('revert'),
        status: document.getElementById('status'),
        message: document.getElementById('message'),
        banner: document.getElementById('banner'),
        problems: document.getElementById('problems'),
        editorBox: document.getElementById('editor-box'),
        defaultsBox: document.getElementById('defaults-box'),
        parserBox: document.getElementById('parser-box'),
        clockBox: document.getElementById('clock-box'),
    };
    const tabs = {
        config: { button: document.getElementById('tab-config'), panel: els.editorBox },
        parser: { button: document.getElementById('tab-parser'), panel: els.parserBox },
        clock: { button: document.getElementById('tab-clock'), panel: els.clockBox },
        defaults: { button: document.getElementById('tab-defaults'), panel: els.defaultsBox },
    };
    const changeListeners = [];

    let editor = null;
    let defaultsEditor = null;
    let defaultsText = '';
    let baseHash = null;
    let savedText = '';
    let validateTimer = null;
    let validateSequence = 0;
    let dirty = false;

    // Same interface as the CodeMirror editor, for development without the bundle.
    function textareaEditor(parent, options) {
        const area = document.createElement('textarea');
        area.className = 'fallback';
        area.spellcheck = false;
        area.value = options.doc || '';
        area.readOnly = Boolean(options.readOnly);
        area.addEventListener('input', () => options.onChange && options.onChange(area.value));
        area.addEventListener('keydown', (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 's') {
                event.preventDefault();
                if (options.onSave) options.onSave();
            }
        });
        parent.appendChild(area);
        return {
            getText: () => area.value,
            setText: (text) => { area.value = text; },
            setErrors: () => {},
            goToLine(number) {
                const lines = area.value.split('\n');
                const offset = lines.slice(0, Math.max(number - 1, 0)).join('\n').length + (number > 1 ? 1 : 0);
                area.focus();
                area.setSelectionRange(offset, offset);
            },
            focus: () => area.focus(),
        };
    }

    function createEditor(parent, options) {
        return window.FlighterEditor
            ? window.FlighterEditor.createEditor(parent, options)
            : textareaEditor(parent, options);
    }

    function request(method, path, body) {
        return fetch(path, {
            method,
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'flighter' },
            body: body ? JSON.stringify(body) : undefined,
        }).then((response) => response.json().then((data) => ({ status: response.status, data })));
    }

    function setMessage(text, kind) {
        els.message.textContent = text;
        els.message.className = kind || '';
    }

    function showRestartBanner(keys) {
        if (keys && keys.length > 0) {
            els.banner.textContent = `These options only take effect after the app is restarted: ${keys.join(', ')}.`;
            els.banner.style.display = 'block';
        } else {
            els.banner.style.display = 'none';
        }
    }

    function renderProblems(errors) {
        editor.setErrors(errors);
        els.problems.replaceChildren();

        if (errors.length === 0) {
            els.status.textContent = '✓ Valid';
            els.status.className = 'ok';
            return;
        }

        els.status.textContent = `${errors.length} error(s)`;
        els.status.className = 'error';

        errors.forEach((error) => {
            const item = document.createElement('li');
            const link = document.createElement('a');
            link.href = '#';
            link.textContent = `Line ${error.line || 1}`;
            link.addEventListener('click', (event) => {
                event.preventDefault();
                editor.goToLine(error.line || 1);
            });
            item.append(link, document.createTextNode(`: ${error.key ? `${error.key}: ` : ''}${error.message}`));
            els.problems.appendChild(item);
        });
    }

    function validateNow() {
        const sequence = ++validateSequence;
        request('POST', '/api/config/validate', { yaml: editor.getText() })
            .then(({ data }) => {
                if (sequence !== validateSequence || !Array.isArray(data.errors)) return;
                renderProblems(data.errors);
            })
            .catch(() => {
                els.status.textContent = 'Validation unavailable';
                els.status.className = 'error';
            });
    }

    function onChange(text) {
        changeListeners.forEach((listener) => listener(text));
        dirty = text !== savedText;
        els.save.disabled = !dirty;
        els.revert.disabled = !dirty;
        clearTimeout(validateTimer);
        validateTimer = setTimeout(validateNow, 500);
    }

    function save() {
        if (!dirty) return;
        const text = editor.getText();
        els.save.disabled = true;
        setMessage('Saving...');

        request('PUT', '/api/config', { yaml: text, base_hash: baseHash })
            .then(({ status, data }) => {
                if (data.ok) {
                    baseHash = data.hash;
                    savedText = text;
                    dirty = false;
                    els.revert.disabled = true;
                    setMessage('Saved and applied. The dashboards reload themselves.', 'ok');
                    showRestartBanner(data.restart_required);
                    renderProblems([]);
                    return;
                }
                els.save.disabled = false;
                if (status === 422) {
                    setMessage('Not saved: fix the errors first.', 'error');
                    renderProblems(data.errors || []);
                } else {
                    setMessage(data.error || 'Save failed.', 'error');
                }
            })
            .catch(() => {
                els.save.disabled = false;
                setMessage('Unable to reach the server.', 'error');
            });
    }

    function showTab(name) {
        Object.keys(tabs).forEach((key) => {
            tabs[key].panel.style.display = key === name ? 'block' : 'none';
            tabs[key].button.className = key === name ? 'active' : '';
        });

        if (name === 'defaults' && !defaultsEditor) {
            defaultsEditor = createEditor(els.defaultsBox, { doc: defaultsText, readOnly: true });
        }
        document.dispatchEvent(new CustomEvent('flighter-tab', { detail: name }));
    }

    function load() {
        request('GET', '/api/config')
            .then(({ data }) => {
                if (data.error) {
                    setMessage(data.error, 'error');
                    return;
                }
                defaultsText = data.defaults;
                baseHash = data.hash;
                savedText = data.exists ? data.yaml : STARTER;

                editor = createEditor(els.editorBox, { doc: savedText, onChange, onSave: save });
                dirty = false;
                els.save.disabled = true;
                els.revert.disabled = true;

                setMessage(data.exists ? '' : 'No config.yml yet: the defaults are in use.');
                showRestartBanner(data.restart_required);
                validateNow();
            })
            .catch(() => setMessage('Unable to reach the server.', 'error'));
    }

    els.save.addEventListener('click', save);
    els.revert.addEventListener('click', () => {
        editor.setText(savedText);
        setMessage('');
    });
    Object.keys(tabs).forEach((key) => tabs[key].button.addEventListener('click', () => showTab(key)));

    // Small API used by workbench.js (Parser and Clock tabs).
    window.configPage = {
        request,
        getText: () => (editor ? editor.getText() : ''),
        onChange: (listener) => changeListeners.push(listener),
        showTab,
        goToLine(number) {
            showTab('config');
            editor.goToLine(number);
        },
    };
    window.addEventListener('beforeunload', (event) => {
        if (dirty) event.preventDefault();
    });

    load();
})();
