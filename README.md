# Flighter

A wall-clock dashboard (Node.js / Express) showing clocks, weather and your flight schedule read from your calendar. It runs in Docker and is meant to sit behind an authenticating reverse proxy.

## Features

- Configurable clocks, current date and weather.
- Flight schedule parsed from calendar events, with a live countdown to the report time.
- Calendar sources: `ics` link, `caldav` (iCloud, Nextcloud, Radicale...) and `google` (OAuth), merged together and synced automatically in the background.
- Parser and display fully configurable in YAML (add fields by adding named groups to a regular expression).
- Pages to inspect what the app receives: `/sources.html`, `/table.html`, `/raw.html`.

## Install and deploy

The image is built by GitHub Actions and published to `ghcr.io/vox0v/flighter` (tags: `latest`, the version, `sha-<commit>`). If the package is private, run `docker login ghcr.io` with a token that has `read:packages`.

```bash
cp .env.example .env        # fill in the calendar variables you need
mkdir -p data               # must be writable by uid 1000
docker compose up -d
```

The app listens on port 80 in the container (`HOST_PORT` on the host, default 8080). Behind a reverse proxy, forward to that port and keep your authentication layer in front.

## Configuration

Two layers, validated at startup (the app exits with a list of errors if something is wrong):

1. `flighter/config.default.yml`: baked into the image. It documents every option with its type, default and description.
2. `data/config.yml` (`/data/config.yml` in the container, or the path in `CONFIG_FILE`): your overrides, deep-merged over the defaults. Lists (`clocks`, `parser.strip_patterns`, `calendar.sources`) are replaced as a whole. See `data/config.yml.example`.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `ICAL_URL` | for the default `ics` source | Calendar link (`webcal://` or `https://`). Secret. |
| `CALDAV_USERNAME`, `CALDAV_PASSWORD` | for a `caldav` source | Names are configurable per source (`username_env`, `password_env`). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for a `google` source | OAuth client credentials. Names configurable per source. |
| `PUBLIC_URL` | for a `google` source | Public https address of the app, no trailing slash. |
| `WEATHER_API_KEY`, `WEATHER_CITY` | optional | OpenWeatherMap key and city (default city `Montreal`). |
| `CONFIG_FILE` | optional | Path of the override file. Default `/data/config.yml` in the image. |
| `TOKEN_FILE` | optional | Path of the OAuth token file. Default `tokens.json` next to the config file. |
| `HOST_PORT`, `FLIGHTER_VERSION` | optional | Used by `docker-compose.yml` only. |

### Calendar sources

Set `calendar.sources` in `data/config.yml`. Without it, one `ics` source reads `ICAL_URL`.

```yaml
calendar:
  refresh_minutes: 15
  sources:
    - name: icloud
      type: caldav
      url: https://caldav.icloud.com
      username_env: CALDAV_USERNAME
      password_env: CALDAV_PASSWORD
    - name: google
      type: google
      calendar_ids: [primary]
```

**iCloud (CalDAV).** Create an app-specific password in your Apple ID account settings and put it in `CALDAV_PASSWORD`. `CALDAV_USERNAME` is your Apple ID.

**Google Calendar (OAuth).**
1. In Google Cloud Console, enable the Google Calendar API.
2. Create an OAuth client of type *Web application*.
3. Add the authorized redirect URI `<PUBLIC_URL>/auth/google/callback`. Google requires https (localhost excepted) and a domain name.
4. Publish the OAuth app (not "Testing"), otherwise the authorization may expire after 7 days.
5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_URL`, restart, then open `/sources.html` and click **Connect**.

If your reverse proxy requires authentication, the callback is made by your own browser, which already has a session. If it is blocked anyway, allow `/auth/google/callback` in the proxy rules.

### Parser

`parser.segment_pattern` is a regular expression with named groups. `origin`, `destination`, `dep` and `arr` are required. Every other named group becomes a field in `/table.html` and `/api/flights-data`, and can be used as `{name}` in `display.templates.segment`. To add a field, add a named group. `parser.constants` adds fixed fields (default: `airline`).

To tune the parser, set `debug.raw_endpoint: true`, restart, and open `/raw.html`: it shows each event as received and what the parser extracted. Set it back to `false` afterwards, since it exposes your full schedule.

## Pages and API

| Path | Description |
| --- | --- |
| `/` | Dashboard (version shown at the bottom right). |
| `/sources.html`, `/api/sources` | Status of every calendar source, manual sync, Google connection. |
| `/table.html`, `/api/flights-data` | Flight segments extracted from the calendar. |
| `/raw.html`, `/api/raw` | Raw events and parser output (disabled by default). |
| `/api/flights`, `/api/weather`, `/api/settings` | Data used by the dashboard. |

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
- If `config.yml` is invalid, the container exits and prints the errors in `docker logs`. Fix the file and start it again.

## Development

```bash
cd flighter
npm ci
ICAL_URL='https://...' node server.js
```

The app reads `./data/config.yml` by default outside Docker.

## Security

See `SECURITY.md`.
