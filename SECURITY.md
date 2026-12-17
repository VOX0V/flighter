# Security Policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting
(repository **Security** tab, **Report a vulnerability**). Include the version
(shown on the dashboard), what you observed and how to reproduce it.

## Security model

- Flighter has no login of its own. It is designed to run behind an authenticating reverse proxy (for example Authelia) and should not be exposed directly to the Internet.
- Secrets (calendar links, CalDAV passwords, OAuth client secret, API keys) are read from environment variables only. They are never written to the YAML configuration, the logs or the API responses. Error messages are stripped of URLs.
- Google access is read-only (`calendar.readonly`). Refresh tokens are stored in `tokens.json` inside the data folder, written with owner-only permissions (`0600`). Treat the data folder as sensitive and exclude it from public backups.
- The Google OAuth callback validates a random, single-use `state` value that expires after 10 minutes.
- `/raw.html` and `/api/raw` expose your full schedule. They are disabled by default (`debug.raw_endpoint`). Enable them only while tuning the parser.
- Calendar content is untrusted: pages insert it as text only, never as HTML.
- The container runs as a non-root user.
