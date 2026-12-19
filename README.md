# Flighter

A wall-clock dashboard (Node.js / Express) showing clocks, weather and flight schedules read from calendars. It runs in Docker and is meant to sit behind an authenticating reverse proxy.

## Features

- Configurable clocks, current date and weather.
- Several schedules on the same screen (for example two people working for different companies). Each schedule has its own calendar sources, its own parser and its own display texts, with a live countdown to each report time.
- Calendar sources: `ics` link, `caldav` (iCloud, Nextcloud, Radicale...) and `google` (OAuth), synced automatically in the background.
- Parser and display fully configurable in YAML (add fields by adding named groups to a regular expression).
- A YAML configuration editor in the admin interface (syntax highlighting, search, error markers on the exact line). Changes are applied live, without restarting the container.
- In the same page: a **Parser** tab (see how a pasted or cached event is parsed, line by line, with the unsaved parser) and a **Clock** tab (preview of the dashboard with the unsaved configuration).
- Basic login on the admin interface (`ADMIN_USER` / `ADMIN_PASSWORD`).
- Two separate interfaces on two ports: the clock display (local network only) and an admin interface (behind your authentication proxy).

## Two ports, two modules

| | Clock display | Admin interface |
| --- | --- | --- |
| Config | `server.port` (container port 80) | `admin.port` (container port 8081), `admin.enabled` |
| Code | `flighter/display/` | `flighter/admin/` |
| Exposure | local network only | behind Authelia / your proxy |
| Pages | `/` | `/`, `/config.html`, `/sources.html`, `/table.html`, `/raw.html` |

Both run in one process and share only `flighter/core/` (configuration, calendar sync, parser, schedules, schedule view, and the dashboard look in `core/public`). `display/` and `admin/` never import each other, so each can be changed on its own. The clock port serves no admin page or API.

## Install and deploy

The image is built by GitHub Actions and published to `ghcr.io/vox0v/flighter` (tags: `latest`, the version, `sha-<commit>`). If the package is private, run `docker login ghcr.io` with a token that has `read:packages`.

```bash
cp .env.example .env        # fill in the calendar variables you need, and the bind addresses
mkdir -p data               # must be writable by uid 1000
docker compose up -d
```

By default `docker-compose.yml` publishes both ports on `127.0.0.1` only. Set `CLOCK_BIND` to a local network address to reach the clock from another machine, and publish the admin port to your reverse proxy with `ADMIN_BIND`. Never put the clock port on a public tunnel.

## Configuration

Edit it from the admin interface (`/config.html`) or by hand. Two layers, validated at startup (the app exits with a list of errors if something is wrong):

1. `flighter/config.default.yml`: baked into the image. It documents every option with its type, default and description.
2. `data/config.yml` (`/data/config.yml` in the container, or the path in `CONFIG_FILE`): your overrides, deep-merged over the defaults. Lists (`clocks`, `parser.strip_patterns`, `calendar.sources`, `schedules`) are replaced as a whole. See `data/config.yml.example`.

### Configuration editor

`/config.html` on the admin port edits `data/config.yml` (never the defaults, never secrets). It highlights YAML, supports search and shows errors on the exact line while you type. A read-only *Defaults* tab shows every option with its default.

- **Save and apply** (also Ctrl+S) validates with the same rules as the startup, writes the file atomically, keeps the previous one as `config.yml.bak`, and applies the change **without restarting**. If the text is invalid nothing is saved and the running configuration is untouched. If the file changed on disk since you opened the page, the save is refused.
- Applied live: clocks, labels, locale, titles and templates, parsers, schedules, calendar sources (unchanged sources keep their cached events), refresh intervals, weather language, the raw-data switch. Dashboards reload themselves within `refresh.config_check_seconds`.
- **Needs a restart**: `server.port`, `admin.port` and `admin.enabled` (the page tells you when you changed one).
- The editor is compiled into the image during the Docker build: nothing else to pull or run. The data folder must be writable by uid 1000.
- Edits made by hand on the file are picked up at the next start or the next save from the editor, not live.

### Parser and Clock tabs

Both tabs work on the text currently in the editor, **before saving**, and never change anything on the server.

- **Parser**: choose a schedule, then a cached event or paste a sample. Each line is tagged `report`, `segment` or `unmatched` (unmatched lines become the layover), and you see the removed fragments, every extracted field, and the exact text the clock will show. *Go to this parser* jumps to the schedule's `parser:` block in the YAML. Cached events are listed only when `debug.raw_endpoint` is `true` (they contain your schedule); pasting always works.
- **Clock**: the dashboard drawn by the same code and styles as the real clock, using the draft configuration and the calendar data already synced. Weather is not shown. A source added in the draft appears empty until you save and it syncs.

### Admin login

The admin interface asks for a login and password (HTTP basic authentication). Set `ADMIN_USER` and `ADMIN_PASSWORD` in `.env`. While `admin.auth` is `true` (the default), the admin refuses every request if they are missing. This is a basic protection for now: keep the admin behind your authenticating proxy and use HTTPS. Failed attempts are logged and delayed by one second.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `ADMIN_USER`, `ADMIN_PASSWORD` | admin login | Required while `admin.auth` is true. Secret. |
| `ICAL_URL` | for the default `ics` source | Calendar link (`webcal://` or `https://`). Secret. |
| `CALDAV_USERNAME`, `CALDAV_PASSWORD` | for a `caldav` source | Names are configurable per source (`username_env`, `password_env`). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for a `google` source | OAuth client credentials. Names configurable per source. |
| `PUBLIC_URL` | for a `google` source | Public https address of the **admin** interface, no trailing slash. |
| `WEATHER_API_KEY`, `WEATHER_CITY` | optional | OpenWeatherMap key and city (default city `Montreal`). |
| `CONFIG_FILE` | optional | Path of the override file. Default `/data/config.yml` in the image. |
| `TOKEN_FILE` | optional | Path of the OAuth token file. Default `tokens.json` next to the config file. |
| `CLOCK_BIND`, `CLOCK_PORT`, `ADMIN_BIND`, `ADMIN_PORT`, `FLIGHTER_VERSION` | optional | Used by `docker-compose.yml` only. |

### Calendar sources

Set `calendar.sources` in `data/config.yml`. Without it, one `ics` source named `default` reads `ICAL_URL`.

```yaml
calendar:
  refresh_minutes: 15
  sources:
    - name: icloud
      type: caldav
      url: https://caldav.icloud.com
      username_env: CALDAV_USERNAME
      password_env: CALDAV_PASSWORD
    - name: partner_link
      type: ics
      url_env: PARTNER_ICAL_URL
```

**iCloud (CalDAV).** Create an app-specific password in your Apple ID account settings and put it in `CALDAV_PASSWORD`. `CALDAV_USERNAME` is your Apple ID.

**Google Calendar (OAuth).**
1. In Google Cloud Console, enable the Google Calendar API.
2. Create an OAuth client of type *Web application*.
3. Add the authorized redirect URI `<PUBLIC_URL>/auth/google/callback`, where `PUBLIC_URL` is the address of the admin interface. Google requires https (localhost excepted) and a domain name.
4. Publish the OAuth app (not "Testing"), otherwise the authorization may expire after 7 days.
5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_URL`, restart, then open `/sources.html` on the admin port and click **Connect**.

If your reverse proxy requires authentication, the callback is made by your own browser, which already has a session. If it is blocked anyway, allow `/auth/google/callback` in the proxy rules.

### Schedules

Each schedule reads some sources and has its own parser. The top-level `parser` and `display` sections are the defaults that every schedule inherits.

```yaml
schedules:
  - name: me
    label: "ME"
    sources: [icloud]
  - name: partner
    label: "PARTNER"
    sources: [partner_link]
    parser:
      constants:
        airline: "XX"
      segment_pattern: '^...$'
```

Without `schedules`, a single schedule named `main` reads every source (the behavior of earlier versions).

### Parser

`parser.segment_pattern` is a regular expression with named groups. `origin`, `destination`, `dep` and `arr` are required. Every other named group becomes a field in `/table.html` and `/api/flights-data`, and can be used as `{name}` in `display.templates.segment`. To add a field, add a named group. `parser.constants` adds fixed fields (default: `airline`).

To tune a parser, set `debug.raw_endpoint: true`, restart, and open `/raw.html` on the admin port: it shows each event as received and what the selected schedule's parser extracted. Set it back to `false` afterwards, since it exposes your full schedule.

## Pages and API

Clock display (`server.port`):

| Path | Description |
| --- | --- |
| `/` | Dashboard (version shown at the bottom right). |
| `/api/schedules`, `/api/settings`, `/api/weather` | Data used by the dashboard. |

Admin interface (`admin.port`):

| Path | Description |
| --- | --- |
| `/` | Admin home. |
| `/config.html`, `/api/config` | YAML configuration editor, with the Parser and Clock tabs. |
| `/api/preview`, `/api/parser-events`, `/api/parser-test` | Draft preview and parser test (POST, no side effect). |
| `/sources.html`, `/api/sources` | Status of every calendar source, manual sync, Google connection. |
| `/table.html`, `/api/flights-data[?schedule=name]` | Flight segments extracted from the calendar. |
| `/raw.html`, `/api/raw[?schedule=name]` | Raw events and parser output (disabled by default). |
| `/api/schedules`, `/api/info` | Schedule list and version. |
| `/auth/google/start`, `/auth/google/callback` | Google OAuth flow. |

## Updates

```bash
docker compose pull flighter
docker compose up -d --force-recreate flighter
```

Your `data/` folder is never modified by an update. Versions follow `flighter/package.json`; see `CHANGELOG.md`.

## Backups and recovery

- Back up `data/config.yml`, and `data/tokens.json` if you use a `google` source. `tokens.json` is sensitive.
- Secrets live in `.env`, which is not part of the repository. Store it in your password manager.
- If Google access is lost or revoked, the source shows *needs auth* on `/sources.html`: click **Connect** again.
- If `config.yml` is invalid at startup (for example after a manual edit), the container exits and prints the errors in `docker logs`. Fix the file, or restore `config.yml.bak`, and start it again. Changes saved from the editor are validated first, so they cannot break the startup.

## Development

```bash
cd flighter
npm ci
npm run build:editor        # builds admin/public/vendor/editor.js (the page falls back to a plain textarea without it)
ICAL_URL='https://...' node server.js
```

The app reads `./data/config.yml` by default outside Docker. Work on the clock display in `flighter/display/`, on the admin in `flighter/admin/`, and on shared logic in `flighter/core/`.

## Security

See `SECURITY.md`.
