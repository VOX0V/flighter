// Clock display page: fetches the data and feeds the shared dashboard.
settingsReady
    .then((settings) => {
        const dashboard = FlighterDashboard.createDashboard(document.getElementById('app'), settings);

        function updateWeather() {
            fetch('/api/weather')
                .then((response) => response.json())
                .then((data) => {
                    if (!data.configured) {
                        dashboard.setWeather('Set the OpenWeather API key');
                    } else if (data.temp === undefined) {
                        dashboard.setWeather(data.text || 'Weather unavailable');
                    } else {
                        dashboard.setWeather(`${data.temp}°C • ${data.desc}`);
                    }
                })
                .catch(() => dashboard.setWeather('Weather unavailable'));
        }

        function updateSchedules() {
            fetch('/api/schedules')
                .then((response) => response.json())
                .then((views) => {
                    if (!Array.isArray(views)) throw new Error('Unexpected response');
                    dashboard.setSchedules(views);
                })
                .catch(() => dashboard.setMessage('Unable to fetch the schedules.'));
        }

        updateWeather();
        updateSchedules();
        setInterval(updateWeather, settings.refresh.weather_seconds * 1000);
        setInterval(updateSchedules, settings.refresh.flights_seconds * 1000); // the countdown ticks on its own
    })
    .catch(() => {
        document.getElementById('app').textContent = 'Unable to load settings.';
    });
