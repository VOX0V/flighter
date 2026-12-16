// Raw template received from the server. It may contain tokens
// {{REPORT|isoDatetime|time}} that we turn into a live countdown here.
let flightsTemplate = null;
let settings = null;

function render(template, values) {
    return template.replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? '' : values[name]));
}

function renderCountdown() {
    if (flightsTemplate === null || settings === null) return;

    const now = new Date();

    const text = flightsTemplate.replace(/\{\{REPORT\|([^|]+)\|([^}]*)\}\}/g, (match, iso, time) => {
        const diffMs = new Date(iso) - now;

        if (diffMs <= 0) {
            return render(settings.templates.report_past, { time });
        }

        const totalSeconds = Math.floor(diffMs / 1000);
        const pad = (n) => String(n).padStart(2, '0');

        return render(settings.templates.report_upcoming, {
            h: pad(Math.floor(totalSeconds / 3600)),
            m: pad(Math.floor((totalSeconds % 3600) / 60)),
            s: pad(totalSeconds % 60),
            time,
        });
    });

    document.getElementById('flight-data').textContent = text;
}

function updateFlights() {
    fetch('/api/flights')
        .then((response) => response.json())
        .then((data) => {
            document.querySelector('.flight-section h3').textContent = data.title;
            flightsTemplate = data.flights;
            renderCountdown();
        })
        .catch(() => {
            document.getElementById('flight-data').textContent = 'Unable to fetch flights.';
        });
}

settingsReady
    .then((loaded) => {
        settings = loaded;
        updateFlights();
        setInterval(updateFlights, settings.refresh.flights_seconds * 1000); // fetch the up-to-date schedule
        setInterval(renderCountdown, 1000); // only refreshes the displayed countdown
    })
    .catch(() => {
        document.getElementById('flight-data').textContent = 'Unable to load settings.';
    });
