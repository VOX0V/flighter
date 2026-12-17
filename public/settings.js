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
