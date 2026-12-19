# Security Policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting
(repository **Security** tab, **Report a vulnerability**). Include the version
(shown on the dashboard), what you observed and how to reproduce it.

## Security model

- The admin interface has a basic login (HTTP basic authentication, `ADMIN_USER` and `ADMIN_PASSWORD`, compared in constant time, failures delayed by one second). It is a minimal protection, not a replacement for an authenticating reverse proxy (for example Authelia) and HTTPS: use all of them, and do not expose Flighter directly to the Internet. The clock display has no login and is meant for the local network only.
- The clock display and the admin interface listen on different ports and share no route or page. The clock port serves read-only dashboard data and should be exposed on the local network only. Only the admin port is meant to be published, behind the authenticating proxy.
- Secrets (calendar links, CalDAV passwords, OAuth client secret, API keys) are read from environment variables only. They are never written to the YAML configuration, the logs or the API responses. Error messages are stripped of URLs.
- Google access is read-only (`calendar.readonly`). Refresh tokens are stored in `tokens.json` inside the data folder, written with owner-only permissions (`0600`). Treat the data folder as sensitive and exclude it from public backups.
- The Google OAuth callback validates a random, single-use `state` value that expires after 10 minutes.
- The configuration editor can change the application settings. It is part of the admin interface, so it must stay behind the authenticating proxy (a stricter rule on `/config.html` and `/api/config` is recommended). It only writes `config.yml`, never secrets (those are environment variables), rejects invalid or oversized content, requires a custom request header, keeps one backup and refuses to overwrite a file that changed meanwhile.
- `/raw.html` and `/api/raw` expose your full schedule. They are disabled by default (`debug.raw_endpoint`). Enable them only while tuning the parser.
- Calendar content is untrusted: pages insert it as text only, never as HTML.
- The container runs as a non-root user.
