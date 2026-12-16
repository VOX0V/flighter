function startClocks(settings) {
    const grid = document.getElementById('clocks-grid');
    grid.style.gridTemplateColumns = `repeat(${settings.clocks.length}, 1fr)`;

    const timeElements = settings.clocks.map((clock) => {
        const card = document.createElement('div');
        card.className = clock.highlight ? 'clock-card local' : 'clock-card';

        const title = document.createElement('h2');
        title.textContent = clock.label;

        const time = document.createElement('div');
        time.className = 'time';
        time.textContent = '00:00:00';

        card.append(title, time);
        grid.appendChild(card);
        return time;
    });

    const dateOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

    function updateClocks() {
        const now = new Date();
        document.getElementById('current-date').textContent = now.toLocaleDateString(settings.locale, dateOptions);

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

    updateClocks();
    setInterval(updateClocks, 1000);
}

function startWeather(settings) {
    const box = document.getElementById('weather');

    function updateWeather() {
        fetch('/api/weather')
            .then((response) => response.json())
            .then((data) => {
                if (!data.configured) {
                    box.textContent = 'Set the OpenWeather API key';
                    return;
                }
                if (data.temp === undefined) {
                    box.textContent = data.text || 'Weather unavailable';
                    return;
                }
                box.textContent = `${data.temp}°C • ${data.desc}`;
            })
            .catch(() => {
                box.textContent = 'Weather unavailable';
            });
    }

    updateWeather();
    setInterval(updateWeather, settings.refresh.weather_seconds * 1000);
}

settingsReady
    .then((settings) => {
        startClocks(settings);
        startWeather(settings);
    })
    .catch(() => {
        document.getElementById('current-date').textContent = 'Unable to load settings';
    });
