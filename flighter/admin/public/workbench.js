// Parser and Clock tabs of the configuration page. Both work on the text in the
// editor (the draft, not yet saved) and never change anything on the server.
(function () {
    const page = window.configPage;
    const els = {
        frame: document.getElementById('preview-frame'),
        schedule: document.getElementById('pt-schedule'),
        mode: document.getElementById('pt-mode'),
        event: document.getElementById('pt-event'),
        text: document.getElementById('pt-text'),
        go: document.getElementById('pt-go'),
        status: document.getElementById('pt-status'),
        result: document.getElementById('pt-result'),
    };

    let activeTab = 'config';
    let refreshTimer = null;
    let frameReady = false;
    let lastPreview = null;
    let parserLine = 1;
    let sequence = 0;

    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }

    // ---------------- Clock tab

    function sendPreview() {
        if (frameReady && lastPreview) {
            els.frame.contentWindow.postMessage(lastPreview, location.origin);
        }
    }

    function loadPreview() {
        page.request('POST', '/api/preview', { yaml: page.getText() })
            .then(({ data }) => {
                if (!data.ok) return; // invalid draft: keep the last preview, the editor shows the errors
                lastPreview = { type: 'flighter-preview', settings: data.settings, schedules: data.schedules, weather: data.weather };
                sendPreview();
            })
            .catch(() => {});
    }

    window.addEventListener('message', (event) => {
        if (event.origin !== location.origin || !event.data || event.data.type !== 'flighter-preview-ready') return;
        frameReady = true;
        sendPreview();
    });

    // ---------------- Parser tab

    function updateMode() {
        const pasted = els.mode.value === 'text';
        els.text.style.display = pasted ? 'block' : 'none';
        els.event.style.display = pasted ? 'none' : '';
    }

    function fillSelect(select, items, selected) {
        select.replaceChildren();
        items.forEach((item) => {
            const option = document.createElement('option');
            option.value = item.value;
            option.textContent = item.label;
            select.appendChild(option);
        });
        if (selected && items.some((item) => item.value === selected)) select.value = selected;
    }

    function renderResult(data) {
        els.result.replaceChildren();
        parserLine = data.parser_line || 1;

        const lines = node('div', 'pt-section');
        lines.appendChild(node('h3', null, 'Lines'));
        data.lines.forEach((line) => {
            const row = node('div', 'pt-line');
            row.append(node('span', `pt-tag ${line.status}`, line.status), node('code', null, line.text));
            lines.appendChild(row);
        });
        els.result.appendChild(lines);

        if (data.removed.length > 0) {
            const removed = node('div', 'pt-section');
            removed.appendChild(node('h3', null, 'Removed by strip_patterns'));
            data.removed.forEach((item) => removed.appendChild(node('div', 'pt-removed', `#${item.pattern}: ${item.text}`)));
            els.result.appendChild(removed);
        }

        const fields = node('div', 'pt-section');
        fields.appendChild(node('h3', null, `Segments (${data.segments.length})`));
        if (data.segments.length === 0) {
            fields.appendChild(node('div', 'pt-removed', 'No line matches segment_pattern.'));
        } else {
            const columns = [];
            data.segments.forEach((segment) => Object.keys(segment).forEach((key) => {
                if (!columns.includes(key)) columns.push(key);
            }));
            const table = node('table', 'pt-table');
            const head = node('tr');
            columns.forEach((key) => head.appendChild(node('th', null, key.replace(/_/g, ' '))));
            table.appendChild(head);
            data.segments.forEach((segment) => {
                const row = node('tr');
                columns.forEach((key) => row.appendChild(node('td', null, segment[key] === null || segment[key] === undefined ? '?' : String(segment[key]))));
                table.appendChild(row);
            });
            fields.appendChild(table);
        }
        els.result.appendChild(fields);

        const extra = node('div', 'pt-section');
        extra.appendChild(node('h3', null, 'Report and layover'));
        extra.appendChild(node('div', 'pt-removed', `Report: ${data.report ? `${data.report.time} (${data.report.hour}:${String(data.report.minute).padStart(2, '0')})` : 'none'}`));
        extra.appendChild(node('div', 'pt-removed', `Layover: ${data.layover || 'none'}`));
        els.result.appendChild(extra);

        const block = node('div', 'pt-section');
        block.appendChild(node('h3', null, 'Text shown on the clock'));
        block.appendChild(node('pre', 'pt-block', data.block.replace(/\{\{REPORT\|[^|]+\|([^}]*)\}\}/g, '[live countdown to report $1]')));
        els.result.appendChild(block);
    }

    function showErrors(errors) {
        els.status.textContent = 'The configuration has errors: fix them in the config.yml tab.';
        els.status.className = 'error';
        els.result.replaceChildren();
        errors.forEach((error) => els.result.appendChild(node('div', 'pt-removed', `Line ${error.line || 1}: ${error.key ? `${error.key}: ` : ''}${error.message}`)));
    }

    function runParser() {
        const current = ++sequence;
        const yaml = page.getText();

        page.request('POST', '/api/parser-events', { yaml, schedule: els.schedule.value })
            .then(({ data }) => {
                if (current !== sequence) return null;
                if (!data.ok) {
                    if (data.errors) showErrors(data.errors);
                    else { els.status.textContent = data.error || 'Request failed.'; els.status.className = 'error'; }
                    return null;
                }

                fillSelect(els.schedule, data.schedules.map((item) => ({ value: item.name, label: item.label ? `${item.label} (${item.name})` : item.name })), data.selected);

                const previousEvent = els.event.value;
                fillSelect(els.event, data.events.map((item) => ({ value: item.id, label: `${item.start.slice(0, 16).replace('T', ' ')} — ${item.summary || item.source}` })), previousEvent);
                els.mode.querySelector('option[value="event"]').disabled = !data.events_enabled;
                if (!data.events_enabled && els.mode.value === 'event') {
                    els.mode.value = 'text';
                    updateMode();
                }
                els.status.textContent = data.events_enabled ? '' : 'Cached events are hidden (debug.raw_endpoint is false): paste a sample instead.';
                els.status.className = '';

                const body = { yaml, schedule: els.schedule.value };
                if (els.mode.value === 'text') {
                    if (els.text.value.trim() === '') { els.result.replaceChildren(); return null; }
                    body.text = els.text.value;
                } else if (els.event.value) {
                    body.event_id = els.event.value;
                } else {
                    els.result.replaceChildren();
                    if (data.events_enabled) els.status.textContent = 'No cached event for this schedule.';
                    return null;
                }
                return page.request('POST', '/api/parser-test', body);
            })
            .then((response) => {
                if (!response || current !== sequence) return;
                const { data } = response;
                if (!data.ok) {
                    if (data.errors) showErrors(data.errors);
                    else { els.status.textContent = data.error || 'Request failed.'; els.status.className = 'error'; els.result.replaceChildren(); }
                    return;
                }
                renderResult(data);
            })
            .catch(() => {
                els.status.textContent = 'Unable to reach the server.';
                els.status.className = 'error';
            });
    }

    // ---------------- Wiring

    function refresh() {
        if (activeTab === 'clock') loadPreview();
        if (activeTab === 'parser') runParser();
    }

    document.addEventListener('flighter-tab', (event) => {
        activeTab = event.detail;
        refresh();
    });

    page.onChange(() => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 700);
    });

    els.schedule.addEventListener('change', runParser);
    els.event.addEventListener('change', runParser);
    els.mode.addEventListener('change', () => { updateMode(); runParser(); });
    els.text.addEventListener('input', () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(runParser, 700);
    });
    els.go.addEventListener('click', () => page.goToLine(parserLine));

    updateMode();
})();
