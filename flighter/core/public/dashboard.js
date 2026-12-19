// Dashboard rendering shared by the clock display and the admin preview.
// createDashboard(root, settings) builds the whole page inside `root` and
// returns { setWeather, setSchedules, setMessage, destroy }.
// settings: { locale, clocks: [{ label, timezone, highlight }] }.
(function (global) {
    const DATE_OPTIONS = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function render(template, values) {
        return template.replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? '' : values[name]));
    }

    function createDashboard(root, settings) {
        root.replaceChildren();

        const container = element('div', 'container');

        const header = element('div', 'header-row');
        const dateBox = element('div', 'date-box', 'Loading date...');
        const weatherBox = element('div', 'weather-box', 'Weather...');
        header.append(dateBox, weatherBox);

        const clocksGrid = element('div', 'clocks-grid');
        clocksGrid.style.gridTemplateColumns = `repeat(${settings.clocks.length}, 1fr)`;
        const timeElements = settings.clocks.map((clock) => {
            const card = element('div', clock.highlight ? 'clock-card local' : 'clock-card');
            const time = element('div', 'time', '00:00:00');
            card.append(element('h2', null, clock.label), time);
            clocksGrid.appendChild(card);
            return time;
        });

        const schedulesGrid = element('div', 'schedules-grid');
        container.append(header, clocksGrid, schedulesGrid);
        root.appendChild(container);

        const sections = new Map(); // schedule name -> { heading, output, text, countdown }

        function showPlaceholder(text) {
            schedulesGrid.replaceChildren();
            sections.clear();
            schedulesGrid.style.gridTemplateColumns = '1fr';
            const box = element('div', 'flight-section');
            box.appendChild(element('pre', 'flight-data', text));
            schedulesGrid.appendChild(box);
        }
        showPlaceholder('Loading your calendar...');

        function updateClocks() {
            const now = new Date();
            dateBox.textContent = now.toLocaleDateString(settings.locale, DATE_OPTIONS);

            settings.clocks.forEach((clock, i) => {
                timeElements[i].textContent = now.toLocaleTimeString(settings.locale, {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hourCycle: 'h23',
                    timeZone: clock.timezone,
                });
            });
        }

        // Replaces the tokens {{REPORT|isoDatetime|time}} by a live countdown.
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

        function setSchedules(views) {
            const names = views.map((view) => view.name).join('|');
            if ([...sections.keys()].join('|') !== names) {
                schedulesGrid.replaceChildren();
                sections.clear();
                schedulesGrid.style.gridTemplateColumns = `repeat(${views.length}, 1fr)`;

                views.forEach((view) => {
                    const box = element('div', 'flight-section');
                    const heading = element('h3');
                    const output = element('pre', 'flight-data');
                    box.append(heading, output);
                    schedulesGrid.appendChild(box);
                    sections.set(view.name, { heading, output, text: null, countdown: view.countdown });
                });
            }

            views.forEach((view) => {
                const section = sections.get(view.name);
                section.heading.textContent = view.label ? `${view.label} — ${view.title}` : view.title;
                section.text = view.flights;
                section.countdown = view.countdown;
            });
            renderCountdowns();
        }

        updateClocks();
        const timers = [setInterval(updateClocks, 1000), setInterval(renderCountdowns, 1000)];

        return {
            setWeather(text) {
                weatherBox.textContent = text;
            },
            setSchedules,
            setMessage: showPlaceholder,
            destroy() {
                timers.forEach(clearInterval);
                root.replaceChildren();
            },
        };
    }

    global.FlighterDashboard = { createDashboard };
})(window);
