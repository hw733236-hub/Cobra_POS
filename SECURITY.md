# Security policy

## Reporting a vulnerability

Please **do not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting on this repository (Security tab →
"Report a vulnerability"). If that is unavailable, contact the maintainer
directly and say so in a public issue without details.

Include what you can: the affected version or commit, affected endpoint or
screen, steps to reproduce, and the impact you believe it has. A rough
reproduction is far more useful than a complete report — send it early rather
than after a week of polishing.

You can expect an acknowledgement within a few days. Please give a reasonable
window to ship a fix before any public write-up.

## Supported versions

Only the latest tagged release receives fixes. This project is a self-hosted
single-store system; there is no hosted service run by the maintainers.

## Deploying safely — your responsibilities

Cobra POS is meant to run on a shop's own machine or LAN. The defaults are
development defaults. Before real use:

1. **Replace both JWT secrets.** `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`
   from `.env.example` are placeholders. Use long random values and keep them
   out of version control.
2. **Change the seeded Super Admin password.** The seed account `10000001` is
   created with `12345678` unless `SEED_ADMIN_PASSWORD` is set, and is marked
   for a forced password change on first sign-in. Do not skip that step.
3. **Keep the database private.** MySQL should listen on localhost or a trusted
   LAN only, never on a public address. Use a dedicated database user instead of
   `root`.
4. **Serve over HTTPS.** A secure context is required for camera scanning, Web
   Bluetooth printing and PWA install. The local CA helper in `scripts/` is for a
   trusted LAN; for internet-facing deployments use a real certificate and a
   reverse proxy that terminates TLS.
5. **Restrict the API surface.** Put the app behind a reverse proxy, forward only
   `/api` and `/uploads`, and do not expose the Node process port directly.
6. **Protect backups.** `mysqldump` output contains the whole database, including
   password hashes. Keep the backup directory off the web root and copy backups
   to storage outside the server.
7. **Review staff permissions.** Authorization is enforced server-side, but grant
   the smallest set of modules each person needs, and use "force sign out" when a
   device is lost.

## Known limitations that are not vulnerabilities

- Kpay / Wave / Trusty are recorded as payment channels; **no real gateway API is
  called**. Refunds on those channels are performed offline by a manager and
  marked in the system. Treat payment proofs as evidence, not as verification.
- The financial statements are a simplified management view, not statutory
  accounting: no opening balances, no tax, no depreciation, no historical cost
  snapshots.
- A refund issued after its shift is closed does not rewrite the stored shift
  totals; reconcile those orders by hand.
- Offline queue entries live in the browser's IndexedDB. Clearing site data
  discards anything not yet synced.

## Scope

In scope: authentication and session handling, authorization bypass, injection,
unsafe file upload, exposure of secrets or personal data, privilege escalation
between roles, offline sync integrity, and anything that lets one staff account
act as another.

Out of scope: missing security headers on a dev server, self-signed certificate
warnings, brute-force without rate-limit evidence on a LAN-only deployment,
issues that require an already-compromised database or host.