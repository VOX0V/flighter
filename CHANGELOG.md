# Changelog

All notable changes to this project are documented here. The version is
defined once, in `flighter/package.json`.

## [1.4.0]

### Added
- **Parser** tab in the configuration page: parses a pasted sample or a cached event with the unsaved parser of a schedule and shows each line (report, segment, unmatched), the removed fragments, all fields, the layover and the text the clock will show. Jump to the schedule's `parser:` block.
- **Clock** tab: live preview of the dashboard with the unsaved configuration, drawn by the same code as the clock display.
- Basic HTTP authentication on the admin interface (`ADMIN_USER`, `ADMIN_PASSWORD`, option `admin.auth`, default `true`).
- Admin endpoints `POST /api/preview`, `POST /api/parser-events`, `POST /api/parser-test` (draft only, no side effect).

### Changed
- The schedule view logic moved to `core/schedule-view.js` and the dashboard page code and styles to `core/public/` (`/shared/dashboard.css` and `dashboard.js`), shared by the clock display and the admin preview. The display pages were simplified accordingly.
- **The admin refuses every request until `ADMIN_USER` and `ADMIN_PASSWORD` are set** (or `admin.auth: false`).

## [1.3.0]

### Added
- YAML configuration editor in the admin interface (`/config.html`, `/api/config`): CodeMirror 6 with highlighting, search, error markers by line, a read-only Defaults tab, validation while typing, save with Ctrl+S.
- Live configuration reload: no container restart. Clocks, texts, parsers, schedules, calendar sources and refresh settings apply immediately. Only `server.port`, `admin.port` and `admin.enabled` need a restart, and the page says so.
- Safe saving: validation with the startup rules, atomic write, previous file kept as `config.yml.bak`, refusal when the file changed on disk, request size limit and CSRF header.
- Configuration errors now carry the key and the line number of the offending YAML.
- The dashboards reload themselves when the configuration changes (`refresh.config_check_seconds`, default 15).

### Changed
- The editor is built from `flighter/editor/` during the Docker build (new multi-stage `editor` stage with pinned dev dependencies) and shipped in the same image. The final image no longer contains build tools.
- The Dockerfile copies the application folders explicitly.
- The configuration object and the schedule list are updated in place on reload instead of being frozen at startup.

## [1.2.0]

### Added
- Schedules: a `schedules` list in YAML, each with its own calendar sources, parser and display texts. The dashboard shows one section per schedule, each with its own report countdown.
- Admin interface on its own port (`admin.port`, default 8081, `admin.enabled`), separate from the clock display (`server.port`).
- Admin home page, schedule selector on `/table.html` and `/raw.html`, `schedule` field in the flight table.
- Compose variables `CLOCK_BIND`, `CLOCK_PORT`, `ADMIN_BIND`, `ADMIN_PORT`.

### Changed
- Code split into `flighter/core/` (configuration, calendar sync, parser, schedules), `flighter/display/` and `flighter/admin/`. The display and the admin never import each other.
- The top-level `parser` and `display` options are now the defaults inherited by every schedule. Existing configurations keep working: without `schedules`, one schedule named `main` reads all sources.
- `/sources.html`, `/table.html`, `/raw.html`, `/auth/*` and the sources, raw and table APIs moved from the clock port to the admin port.
- `/api/flights` is replaced by `/api/schedules`. `/api/flights-data` and `/api/raw` accept `?schedule=`.
- Google OAuth redirect URI (`PUBLIC_URL`) must point to the admin interface.
- `HOST_PORT` in `docker-compose.yml` is replaced by the four variables above. The clock port is bound to `127.0.0.1` by default.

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
