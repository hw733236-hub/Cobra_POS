# Cobra POS

[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0-informational.svg)](CHANGELOG.md)

A self-hosted, offline-first point-of-sale system for a single store — mobile-first PWA with a matching desktop counter layout. Built for small retail and F&B shops that need to keep selling when the internet drops.

Interface language is English. All money is stored and transported as integers in the minor currency unit (fen), never floating point.

## Screenshots

The counter view on a desktop: search by name, barcode or product number, filter by category, and a single Cart button that goes straight to checkout.

![POS screen with product grid and cart](docs/screenshots/pos.png)

Checkout: cash or a wallet QR (Kpay / Wave / Trusty), with an optional proof photo for non-cash channels.

![Checkout screen](docs/screenshots/checkout.png)

Orders: today / this week / all, channel and refund state in the list, CSV export for the visible range.

![Orders list](docs/screenshots/orders.png)

Inventory: stock value, low-stock filter, and per-product sheets for stock in / out / count.

![Inventory](docs/screenshots/inventory.png)

Finance: simplified income statement, balance sheet and cash flow, plus expense entry and CSV export.

![Finance](docs/screenshots/finance.png)

Dark theme follows the system setting or a switch in Settings.

![POS in dark theme](docs/screenshots/pos-dark.png)

The same build installs as a PWA on a phone, with the cart and navigation kept within thumb reach.

![POS on a phone](docs/screenshots/pos-mobile.png)

## Features

**Selling**

- Catalog browsing with categories, keyword / barcode / product-number search, and a barcode scanner (camera).
- Cart with quantity edit, hold sale / resume, and a single Cart entry that leads straight to checkout on desktop.
- Checkout with cash, Kpay, Wave and Trusty payment channels, including a QR screen and optional payment-proof photo upload.
- Receipts via Web Bluetooth thermal printers (ESC/POS, 58 mm and 80 mm), with browser print / PDF as a fallback.
- Offline mode: catalog and payment-channel snapshots are cached, orders are queued locally and pushed when the network returns.

**Back office**

- Orders list and detail, CSV export, refunds (full, partial, multiple per order) with a configurable refund window and channel selection.
- Products and categories with image upload and square cropping.
- Inventory: stock in / out / count sheets, stock movement history, low-stock overview.
- Purchasing: purchase orders, receiving, suppliers.
- Finance: simplified income statement, balance sheet and cash-flow statement, plus expense entry and CSV export.
- Shift open / close with cash reconciliation and a "missing payment proof" warning.
- Staff management: roles (Super Admin / Manager / Staff), module permissions, forced sign-out, password reset.
- Settings: store profile, payment accounts, refund policy, printer, backups, light / dark theme.
- Database backup: scheduled `mysqldump` with retention, download and delete.

**Behind the scenes**

- Server-side authorization, single active session per account with a Super Admin takeover path.
- Order numbers are unique and stock movements run inside a transaction with row locks; offline orders are de-duplicated by `client_order_no`.
- Installable PWA with app icons, offline shell and service worker.

## Tech stack

| Layer    | Choice                                                      |
| -------- | ----------------------------------------------------------- |
| Backend  | NestJS 10, Prisma 5, MySQL 8                                |
| Frontend | Vue 3, Vite, TypeScript, Vant 4, Pinia, Vue Router          |
| Styling  | Hand-written Material 3 Expressive token system (no UI kit) |
| Tests    | Jest + Supertest (e2e), Vitest (unit)                       |

## Requirements

- Node.js 20 or newer, npm 10 or newer
- MySQL 8
- A modern browser. Camera scanning, Web Bluetooth printing and PWA install require a secure context (HTTPS or `localhost`).

## Quick start (local)

```bash
git clone https://github.com/hw733236-hub/Cobra_POS.git cobra-pos
cd cobra-pos
```

**1. Backend**

```bash
cd server
npm ci
cp .env.example .env
# edit .env: set DATABASE_URL and both JWT secrets
npx prisma migrate deploy
npm run prisma:seed
npm run start:dev            # http://localhost:3000/api
```

**2. Frontend**

```bash
cd web
npm ci
npm run dev                  # http://localhost:5173
```

**3. Sign in**

The seed creates one store, a Super Admin and a small demo catalog.

- Staff ID `10000001`
- Password `12345678` (override with `SEED_ADMIN_PASSWORD` before seeding)

The first sign-in forces a password change. Change the JWT secrets and the seeded password before exposing the app to a real network.

## Running with the database

```bash
cd server
npx prisma migrate dev       # create a new migration while developing
npx prisma migrate deploy    # apply committed migrations (production)
npm run prisma:seed          # idempotent demo data
```

If a migration ever needs to be rolled back, restore from a backup — migrations are forward-only by convention.

## HTTPS on a phone (camera, Bluetooth, PWA)

`navigator.mediaDevices`, Web Bluetooth and service workers are only exposed in a secure context. On Windows, the bundled script issues a local CA for your LAN IP:

```bash
powershell -ExecutionPolicy Bypass -File scripts/generate-local-cert.ps1
cd web
npm run dev:https            # https://<lan-ip>:5174
```

Install the generated CA on the phone (the script also writes `web/public/cobra-local-ca.mobileconfig` for iOS), trust it, then open the HTTPS URL. On macOS or Linux use [mkcert](https://github.com/FiloSottile/mkcert) instead and point Vite at the generated certificate.

## Production build

```bash
cd server && npm ci && npx prisma migrate deploy && npm run build && npm run start:prod
cd web    && npm ci && npm run build        # static output in web/dist
```

Serve `web/dist` from any static host or reverse proxy and forward `/api` and `/uploads` to the backend. Terminate TLS at the proxy so the browser keeps a secure context. Keep the backend on the private network.

## API conventions

- All routes are prefixed with `/api`.
- Every response is `{ code, message, data }`; `code: 0` means success.
- Money fields are integers in the minor unit (`...Fen`), with MMK as the seeded currency.
- Auth is a short-lived access token plus a refresh token; only one device may hold an active session per account.
- Authorization is enforced on the server. The web client only hides what the current role cannot use.

## Project layout

```text
server/            NestJS API, Prisma schema, migrations, seed, e2e tests
  prisma/          schema.prisma, migrations/, seed.ts
  src/             auth, users, products, orders, inventory, purchases,
                   finance, shifts, store, backup, uploads …
  test/            e2e specs (jest-e2e.json)
web/               Vue 3 PWA
  src/views/       one file per screen
  src/stores/      Pinia stores (auth, cart, offline, theme)
  src/offline/     IndexedDB queue and sync
  src/printer/     ESC/POS encoder and Web Bluetooth transport
  src/styles/      Material 3 tokens and global components
scripts/           local HTTPS certificate helper
```

## Testing

```bash
cd server && npm run test:e2e        # e2e suite (needs a database)
cd web    && npm test                # unit tests
cd web    && npm run type-check      # vue-tsc
```

## Roadmap

This repository is the **free core** and is feature-complete for single-store use. Commercial add-ons are developed separately and are **not** part of this codebase:

- Coupons and discounts
- Membership, points and loyalty
- Multi-store and central reporting
- Real payment-gateway integration (Kpay / Wave / Trusty SDKs)
- Cloud sync and cloud printing

The core stays useful without them: nothing here is crippled or time-limited.

## License

Copyright (C) 2026 Cobra POS contributors.

Licensed under the **GNU Affero General Public License v3.0 or later** — see [LICENSE](LICENSE). In short: you may run, modify and self-host this software for free, including in a shop you own; if you modify it and let other people use it over a network, you must offer them the modified source.

If you want to embed Cobra POS in a closed-source product, ship it as part of a commercial offering, or use it without the AGPL network-source obligation, a **commercial license** is available — open an issue titled "Commercial license" to start the conversation.

The name "Cobra", the Cobra wordmark and the Cobra logo are not covered by the code license. See [TRADEMARK.md](TRADEMARK.md).

## Contributing

Bug reports and pull requests are welcome — please read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) first.