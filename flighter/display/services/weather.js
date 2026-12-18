'use strict';

const { config } = require('../../core/config');

const WEATHER_API_KEY = process.env.WEATHER_API_KEY;
const WEATHER_CITY = process.env.WEATHER_CITY || 'Montreal';

/**
 * Fetches the current weather for WEATHER_CITY.
 * Returns { configured: false } if no API key is provided.
 */
async function getWeather() {
    if (!WEATHER_API_KEY) {
        return { configured: false, text: 'Weather API key not configured (WEATHER_API_KEY environment variable).' };
    }

    const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(WEATHER_CITY)}&appid=${WEATHER_API_KEY}&units=metric&lang=${encodeURIComponent(config.weather.language)}`;
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`OpenWeather responded with status ${response.status}`);
    }

    const data = await response.json();
    const temp = Math.round(data.main.temp);
    const desc = data.weather && data.weather[0] ? data.weather[0].description : '';

    return { configured: true, temp, desc };
}

module.exports = { getWeather };
