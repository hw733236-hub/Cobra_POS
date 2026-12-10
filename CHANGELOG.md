# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Commercial add-ons (coupons, membership, multi-store, payment gateways, cloud
sync) are versioned separately and do not appear here.

## [Unreleased]

### Installer

- One-shot installers for Windows (`scripts\install\windows\1-setup.cmd`) and
  macOS (`install.command`): no `npm` typing, the folder can live anywhere,
  `.env` generated with random JWT secrets and an admin password.
- The installer now creates the database itself (`CREATE DATABASE IF NOT
  EXISTS ... utf8mb4`) before `prisma migrate deploy`, which only creates tables.
- `cobra_pos.test` is wired end to end on Windows: hosts entry, `mod_proxy`
  enabled in the real versioned `httpd.conf` (`bin\apache\httpd-<version>\conf`,
  not the old unversioned path), config validated with `httpd -t` and rolled back
  on failure, Apache restarted as a plain process, then the domain is fetched
  once to prove it answers.
- New optional step 4, `4-mobile-https.cmd` / `4-mobile-https.ps1`: mkcert root
  CA, one certificate covering the domain, `localhost`, `127.0.0.1` and the Wi-Fi
  address, 80 + 443 vhosts (Apache terminates TLS, Node keeps running HTTP on
  3000), the root CA published on a spare port for the phone, and firewall rules
  for 80/443 limited to the local subnet. Re-runnable; re-issues the certificate
  when the LAN address changes.
- Fixed two installer bugs: Apache's stderr warnings aborted the script under
  `ErrorActionPreference=Stop`, and the `httpd.conf` search could pick
  `conf\original\httpd.conf` (Apache's own backup) instead of the live file.

## [1.0.0] — 2026-12-06

First public release. Single-store, offline-first POS with the full back office.

### Selling

- Catalog browsing by category with keyword, product-number and barcode search.
- Cart with quantity editing, held sales (persisted locally, survive reload and
  sign-out), and a one-tap Cart entry to checkout on desktop.
- Checkout with cash, Kpay, Wave and Trusty channels, QR display and optional
  proof-of-payment photo upload.
- Thermal receipts over Web Bluetooth (ESC/POS, 58 mm and 80 mm, auto-print after
  checkout, reprint from order detail) with browser print / PDF fallback.
- Offline mode: cached catalog and payment accounts, queued orders in IndexedDB,
  automatic sync on reconnect, idempotent by `client_order_no`, proof images
  staged on device until upload succeeds.

### Orders and money

- Orders list with period filters, amount range, CSV export named after the store.
- Order detail with refunds: full, partial and repeated, channel-aware, bounded by
  a configurable refund window, stock restored only when the order is fully
  refunded.
- Shift open / close with cash reconciliation, gross vs. net totals and a warning
  for orders still missing payment proof.
- Simplified income statement, balance sheet and cash-flow statement, expense
  entry, CSV export. Management view, not statutory accounting.
- Database backup: on-demand and nightly `mysqldump`, retention, download and
  delete, manager only.

### Inventory and purchasing

- Stock in / out / count, count difference sheets with per-item variance, stock
  movement history, low-stock overview and suggested purchasing.
- Purchase orders with supplier and product pickers, receiving under a row lock,
  supplier management with enable / disable.

### Platform

- Roles: Super Admin / Manager / Staff, module permissions enforced server-side,
  one active session per account with Super Admin takeover, forced sign-out,
  password reset and an offline session-reset script.
- Single-file migrations plus seed data (store, catalog, one Super Admin).
- Installable PWA with generated icon set, app-title metadata and offline shell.
- Material 3 Expressive design system implemented in-house: light and dark
  themes, manual dark-mode override per device, responsive desktop shell and
  mobile navigation.
- Optional local HTTPS helper for camera, Bluetooth and PWA testing on a phone.

### Known limitations

- No real payment-gateway calls; non-cash channels are recorded and reconciled by
  hand.
- No opening balances, tax, depreciation or historical cost snapshots in finance.
- Refunds after a shift is closed do not rewrite stored shift totals.
- Bluetooth printing verified against emulated and browser-print paths; the
  RPB 300 hardware check was still pending at release.

[1.0.0]: https://github.com/hw733236-hub/Cobra_POS/releases/tag/v1.0.0