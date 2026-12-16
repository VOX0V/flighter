'use strict';

const airports = require('airport-data');

// Index by IATA code for O(1) lookups instead of rescanning the ~7000
// airports on every call.
const byIata = new Map();
for (const airport of airports) {
    if (airport.iata) {
        byIata.set(airport.iata.toUpperCase(), airport);
    }
}

/**
 * Returns { iata, icao, city, name, country } for an IATA code
 * (e.g. "CVG" -> { iata: "CVG", icao: "KCVG", city: "Cincinnati", ... }).
 * Returns null if the code is unknown.
 */
function getAirport(iataCode) {
    if (!iataCode) return null;

    const airport = byIata.get(iataCode.toUpperCase());
    if (!airport) return null;

    return {
        iata: airport.iata,
        icao: airport.icao,
        city: airport.city,
        name: airport.name,
        country: airport.country,
    };
}

module.exports = { getAirport };
