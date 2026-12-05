# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Commercial add-ons (coupons, membership, multi-store, payment gateways, cloud
sync) are versioned separately and do not appear here.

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