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

Cobra POS runs on one machine — a counter PC, a Mac mini, or a small box in the back room — plus phones on the same network. Both platforms below are supported; pick yours and get the four checks to pass before starting.

| Component | Windows 10 / 11 | macOS 13+ |
| --- | --- | --- |
| Runtime | [Node.js 20 or newer](https://nodejs.org/en/download) | [Node.js 20 or newer](https://nodejs.org/en/download) |
| Package manager | npm 10+ (bundled with Node) | npm 10+ (bundled with Node) |
| Database | MySQL 8.0 / 8.4 **with client tools** | MySQL 8.4 with client tools |
| Shell | PowerShell 7 | zsh |
| Git | Git for Windows | Xcode Command Line Tools |
| HTTPS for phones | built in: `4-mobile-https.cmd` (installs `mkcert`) | `mkcert` |
| Browser | Chrome or Edge | Chrome |

### Both platforms

- **Node.js 20.0 or newer, npm 10 or newer.** Tested on 20 and 22 LTS; newer releases are accepted as long as the major version is 20 or above. Download: [nodejs.org/en/download](https://nodejs.org/en/download).
- **MySQL 8.0 or 8.4 including the command-line client.** The backup screen shells out to `mysqldump`; without it the scheduled backup stays disabled and Settings shows a warning.
- **Ports `3000` (API), `5173` (dev over HTTP) and `5174` (dev over HTTPS) must be free.** A shop install behind Apache also uses `80` and `443`, plus one spare port (from `8099`) that serves the root CA to phones.
- **A Chromium browser.** Receipt printing uses Web Bluetooth, which Safari and Firefox do not implement — the rest of the app still works in them, only the printer is missing.
- Camera scanning, Web Bluetooth and PWA install only work in a secure context: `localhost`, or HTTPS on a LAN IP.

### Windows 10 / 11

Install the runtime and Git from an elevated PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install --id Microsoft.PowerShell   # PowerShell 7, used by the HTTPS helper
```

For MySQL, run the **MySQL Installer** and select *Server* together with *Client Programs* — a server-only install leaves you without `mysqldump`. A bundle such as Laragon or XAMPP is fine too; the backup service already probes `C:\laragon\...\mysqldump.exe` and `D:\wamp64\...`.

Then confirm the toolchain:

```powershell
node -v; npm -v; mysql --version; mysqldump --version
```

When the dev server binds for the first time, allow Node.js through Windows Defender Firewall on private networks, otherwise phones on the LAN cannot reach it. If a second MySQL already owns port `3306` (WAMP and Laragon do this to each other), stop one of them or change the port in `DATABASE_URL`. For the shop install, `4-mobile-https.cmd` adds the matching inbound rules for `80`/`443` itself and limits them to the local subnet.

### macOS (Intel and Apple Silicon)

```bash
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install node@20 mysql@8.4 mkcert nss
brew services start mysql@8.4
brew link --force node@20
```

Two macOS details that will otherwise cost an afternoon:

1. **Install `mysql@8.4`, not plain `mysql`.** The unversioned formula now ships MySQL 9, which is ahead of what Prisma 5 is tested against.
2. **`mysql@8.4` is keg-only**, so it is not on your `PATH` and `mysqldump` is not auto-detected (auto-detection only knows the Linux paths `/usr/bin` and `/usr/local/bin`). Add it once and point the backup service at it:

```bash
echo 'export PATH="$(brew --prefix mysql@8.4)/bin:$PATH"' >> ~/.zshrc
```

```dotenv
# server/.env
MYSQLDUMP_PATH="/opt/homebrew/opt/mysql@8.4/bin/mysqldump"   # Intel Macs: /usr/local/opt/...
```

Laragon ships Windows only. On macOS you do not need a Laragon equivalent: `scripts/install/macos/install.command` runs the whole stack on a single Node port (`http://localhost:3000`). If XAMPP or the Homebrew Apache is already installed, the installer can additionally proxy `http://cobra_pos.test` to that port — XAMPP's MySQL is then all you use from it, its Apache is optional.

Then confirm the toolchain:

```bash
node -v; npm -v; mysql --version; mysqldump --version
```

### Verify before the quick start

All four commands must print a version on either platform:

```bash
node -v        # v20.x or v22.x
npm -v         # 10.x or newer
mysql --version
mysqldump --version
```

Once they do, the quick start below works unchanged — `npx prisma migrate deploy` is the only step that talks to MySQL before the app starts.

## Quick start (local)

Two ways in: a shop install with no terminal at all — unzip, run one installer, open the browser, see [DEPLOY.md](DEPLOY.md) — or the development setup below. For a till that also runs on a phone (scanning, Bluetooth printing, offline mode), add `scripts\install\windows\4-mobile-https.cmd` after the installer; it is the HTTPS step described further down.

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

The seed creates one store, a Super Admin and cash as the only payment channel — the catalog starts **empty**. Add `SEED_DEMO=1` before seeding if you want the five demo products and the demo payment accounts instead.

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

`navigator.mediaDevices`, Web Bluetooth and service workers are only exposed in a secure context. Over plain `http://<lan-ip>:3000` a phone gets a till that cannot scan, cannot print and cannot work offline — so there is a scripted way to fix exactly that.

**Shop install (Windows, no terminal):** run `scripts\install\windows\4-mobile-https.cmd` after the normal setup. It installs [mkcert](https://github.com/FiloSottile/mkcert) if needed, creates a local root CA, issues one certificate for `cobra_pos.test`, `localhost`, `127.0.0.1` and the machine's Wi-Fi address, writes the 80 **and** 443 vhosts so Apache terminates TLS in front of the Node process on 3000, publishes the root CA at `http://<lan-ip>:8099/rootCA.crt`, and opens the firewall for 80/443 on the local subnet only. It asks for administrator rights once and is safe to re-run — it rewrites the same files and re-issues the certificate when the Wi-Fi address changes.

Then, on the phone (same Wi-Fi):

1. open `http://<lan-ip>:8099/rootCA.crt` and install it;
2. iOS needs a second switch — Settings → General → About → **Certificate Trust Settings**; Android only accepts it through Settings → Security → **Install a certificate** → CA certificate;
3. open `https://<lan-ip>/` and add it to the home screen.

Phones use the number address, not `cobra_pos.test`: that name only resolves on the shop computer. Full walkthrough and troubleshooting rows are in [DEPLOY.md](DEPLOY.md#step-4-optional--phones-and-tablets-over-https).

**Development (Vite dev server on 5174):** `npm run dev:https` reads `web/certs/cobra-dev.crt` / `cobra-dev.key`, and `scripts/generate-local-cert.ps1` creates both plus a `.mobileconfig` for iOS:

```bash
powershell -ExecutionPolicy Bypass -File scripts/generate-local-cert.ps1
cd web
npm run dev:https            # https://<lan-ip>:5174
```

On macOS, produce the same two file names with mkcert:

```bash
cd web && mkdir -p certs
mkcert -install
mkcert -cert-file certs/cobra-dev.crt -key-file certs/cobra-dev.key localhost 127.0.0.1 <your-lan-ip>
npm run dev:https
```

Then install the mkcert root CA on the phone (`mkcert -CAROOT` shows where it is) and trust it the same way.

**iPhone caveat:** Safari has no Web Bluetooth, so the Android + Chrome combination is what does Bluetooth receipt printing; scanning and offline mode work on both.

## Production build

```bash
cd server && npm ci && npx prisma migrate deploy && npm run build && npm run start:prod
cd web    && npm ci && npm run build        # static output in web/dist
```

The backend serves `web/dist` itself, so one process on one port is enough: `/api` and `/uploads` stay where they are, everything else falls back to `index.html`. Point the browser at `http://localhost:3000`, or put a reverse proxy in front when you want a real domain and TLS (see [DEPLOY.md](DEPLOY.md) for the shop install that does this for you).

If you prefer a separate static host, `WEB_DIST` overrides where the backend looks for the built client; without it the backend stays API-only when the folder is missing.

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
scripts/install/   one-shot installers (Windows .cmd / macOS .command),
                   including 4-mobile-https for phone access over HTTPS
DEPLOY.md          shop install: unzip, run, open the browser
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