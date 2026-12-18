// Loads the browser-side settings once; other scripts wait on this promise.
const settingsReady = fetch('/api/settings').then((response) => {
    if (!response.ok) throw new Error(`Settings request failed (${response.status})`);
    return response.json();
});

settingsReady
    .then((settings) => {
        document.getElementById('app-version').textContent = `Flighter v${settings.version}`;
    })
    .catch(() => {});

// Reloads the page when the configuration changed (applied from the admin editor).
settingsReady
    .then((settings) => {
        setInterval(() => {
            fetch('/api/config-version')
                .then((response) => response.json())
                .then((data) => {
                    if (data.config_version !== settings.config_version) location.reload();
                })
                .catch(() => {});
        }, settings.refresh.config_check_seconds * 1000);
    })
    .catch(() => {});
