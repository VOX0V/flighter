# flighter 0.3

World clock and flight schedule for two pilots.

| Port | Service |
|------|---------|
| 8070 | Admin (basic auth) |
| 8071 | Clock |
| 8072 | API: `GET /status` (no authentication, home network only) |

## Install

```sh
sudo mkdir -p /home/srv/tools/flighter
sudo chown 1000:1000 /home/srv/tools/flighter
cp .env.example .env   # set FLIGHTER_ADMIN_PASSWORD
docker compose pull && docker compose up -d
```

The password is hashed into `auth.yml` on the first admin visit. You can then empty `.env`.

## Settings added in 0.1

- Clock tab: weather city, units and OpenWeatherMap API key (stored in clear text in `weather.yml`).
- Pilot tabs: pilot name. Optional `profiles:` list in display settings.
- Pilot tabs: one `parser.yml` per pilot.
- Databases tab: duty codes and airports, Excel import and export (import replaces the table).
- Account tab: password change.

## Added in 0.3

- Airport board theme (`board.css`; the old `style.css` is no longer used).
- `clock.yml`: `screen` (width, height) and `layout` (line templates).
- `parser.yml`: `end_after_minutes`, optional `timezones: {IATA: Area/City}`.
- Flight and block times need airport coordinates (Databases tab).

## Data

Everything persistent lives in `/home/srv/tools/flighter`:

- `appdata/interface/`: app, clock, auth settings and theme
- `appdata/databases/`: temporary event cache
- `users/pilot1/`, `users/pilot2/`: display settings and calendar credentials

Updates add missing default files and never overwrite yours.
Calendar credentials are stored in clear text: restrict access to this folder and its backups.

## Calendars

- iCloud: use an app-specific password, not your Apple password.
- Google: use the "secret address in iCal format" of the calendar.

Exported raw data contains personal information. Anonymize it before sharing.
