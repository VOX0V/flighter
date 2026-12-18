// One section per schedule. The server sends each schedule's text with tokens
// {{REPORT|isoDatetime|time}} that we turn into a live countdown here.
const sections = new Map(); // schedule name -> { heading, output, text, countdown }

function render(template, values) {
    return template.replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? '' : values[name]));
}

function renderCountdowns() {
    const now = new Date();

    sections.forEach((section) => {
        if (section.text === null) return;

        section.output.textContent = section.text.replace(/\{\{REPORT\|([^|]+)\|([^}]*)\}\}/g, (match, iso, time) => {
            const diffMs = new Date(iso) - now;

            if (diffMs <= 0) {
                return render(section.countdown.report_past, { time });
            }

            const totalSeconds = Math.floor(diffMs / 1000);
            const pad = (n) => String(n).padStart(2, '0');

            return render(section.countdown.report_upcoming, {
                h: pad(Math.floor(totalSeconds / 3600)),
                m: pad(Math.floor((totalSeconds % 3600) / 60)),
                s: pad(totalSeconds % 60),
                time,
            });
        });
    });
}

function ensureSection(container, view) {
    if (sections.has(view.name)) return sections.get(view.name);

    const box = document.createElement('div');
    box.className = 'flight-section';
    const heading = document.createElement('h3');
    const output = document.createElement('pre');
    output.className = 'flight-data';
    box.append(heading, output);
    container.appendChild(box);

    const section = { heading, output, text: null, countdown: view.countdown };
    sections.set(view.name, section);
    return section;
}

function showError(message) {
    const container = document.getElementById('schedules');
    container.replaceChildren();
    sections.clear();

    const box = document.createElement('div');
    box.className = 'flight-section';
    const output = document.createElement('pre');
    output.className = 'flight-data';
    output.textContent = message;
    box.appendChild(output);
    container.appendChild(box);
}

function updateSchedules() {
    fetch('/api/schedules')
        .then((response) => response.json())
        .then((views) => {
            if (!Array.isArray(views)) throw new Error('Unexpected response');

            const container = document.getElementById('schedules');
            if (sections.size === 0) {
                container.replaceChildren(); // removes the loading placeholder
                container.style.gridTemplateColumns = `repeat(${views.length}, 1fr)`;
            }

            views.forEach((view) => {
                const section = ensureSection(container, view);
                section.heading.textContent = view.label ? `${view.label} — ${view.title}` : view.title;
                section.text = view.flights;
                section.countdown = view.countdown;
            });
            renderCountdowns();
        })
        .catch(() => showError('Unable to fetch the schedules.'));
}

settingsReady
    .then((settings) => {
        updateSchedules();
        setInterval(updateSchedules, settings.refresh.flights_seconds * 1000); // fetch the up-to-date schedules
        setInterval(renderCountdowns, 1000); // only refreshes the displayed countdowns
    })
    .catch(() => showError('Unable to load settings.'));
