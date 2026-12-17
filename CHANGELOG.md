# Changelog

All notable changes to this project are documented here. The version is
defined once, in `flighter/package.json`.

## [1.1.0]

### Added
- Calendar sources configured in YAML (`calendar.sources`): `ics` (calendar link), `caldav` (iCloud and any CalDAV server) and `google` (Google Calendar through OAuth).
- Automatic background sync (`calendar.refresh_minutes`, default 15). Events are cached in memory; a failing source keeps its last good data.
- `/sources.html` and `/api/sources`: status of every source, manual sync, Google connection.
- Google OAuth web flow (`/auth/google/start`, `/auth/google/callback`), read-only scope, refresh tokens stored in `tokens.json` next to `config.yml`.
- Multiple calendars merged together; the `source` field is added to the flight table and the raw view.
- New environment variables: `CALDAV_USERNAME`, `CALDAV_PASSWORD`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_URL`.
- Repository layout with the app in `flighter/`, plus `README.md` and `SECURITY.md`.

### Changed
- `ICAL_URL` is now read by the default `ics` source. Existing setups keep working.
- The `/data` volume must be writable (it holds `tokens.json`).
- The dashboard reads the cached events instead of fetching the calendar on every request.
- `/raw.html` shows the events held in the cache, with the source of each event. Only events are listed (no more calendar metadata entries).

### Removed
- `services/ical.js` (replaced by `services/calendar/`).

## [1.0.0]

### Added
- Dashboard with configurable clocks, weather and flight schedule read from an iCal link.
- YAML configuration (`config.default.yml` + user `config.yml`) validated at startup, with configurable parser patterns (named groups) and display templates.
- Raw calendar view (`/raw.html`, disabled by default) and flight table (`/table.html`).
- Version shown on the dashboard.
- Docker image built by GitHub Actions and published to GHCR.

### Changed
- Project renamed from Flightboard to Flighter and fully translated to English.
