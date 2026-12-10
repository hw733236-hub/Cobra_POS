# Installing Cobra POS on a shop computer

This is the three-step route for a real shop: no `git`, no typing `npm`, no separate frontend and backend to start. You need Windows 10/11 or macOS 13+, and MySQL 8 running somewhere on the machine or the LAN.

If you want to develop the code instead, read the [README](README.md) — this page is only about installing and running it.

## Before you start

| | Windows | macOS |
| --- | --- | --- |
| Node.js | [nodejs.org/en/download](https://nodejs.org/en/download) — LTS installer, tick **Add to PATH** | same page, take the `.pkg` |
| MySQL | MySQL Installer 8.0 / 8.4 (**Server** + **Client Programs**), or Laragon / XAMPP | `brew install mysql@8.4` |

Node 20 or newer. Anything newer than the LTS is accepted too — the installer only refuses versions below 20.

## Step 1 — unzip it where you want it

Download the repository as a ZIP (`Code → Download ZIP`) and unzip it. Two common places:

- Windows with Laragon: `C:\laragon\www\cobra_pos`
- macOS: `~/Sites/cobra_pos` (or anywhere in your home folder)

Keep the folder — `1-setup.cmd` / `install.command` writes your database password and signing keys into `server/.env` inside it.

## Step 2 — run the installer once

**Windows:** double-click `scripts\install\windows\1-setup.cmd`. Accept the administrator prompt (it needs it for the firewall, the local domain and the startup task).

**macOS:** double-click `scripts/install/macos/install.command`. If Finder refuses ("cannot be opened"), right-click → Open, or run `chmod +x scripts/install/macos/*.command` once.

The installer:

1. checks Node.js and tells you where to get it if it is missing;
2. asks for the MySQL host, user and password, then writes `server/.env` with fresh JWT secrets and a random Super Admin password;
3. runs `npm ci` for both halves, applies the migrations and seeds an **empty** database — one store, one Super Admin, cash as the only payment channel, no demo products;
4. builds the server and the web client;
5. opens a firewall port and, on Windows, offers to publish the app under `cobra_pos.test`.

It prints the address and the Super Admin password at the end. The password is also saved in `server/.env` as `SEED_ADMIN_PASSWORD`, and the first sign-in forces a change.

## Step 3 — start it

**Windows:** `scripts\install\windows\2-start.cmd` opens the browser and keeps the server in that window. For a shop, run `3-autostart.cmd` once instead: it registers a startup task so the till is ready after a reboot and nobody has to start anything.

**macOS:** `start.command`. It asks during install whether to add a launch agent, which does the same job.

The counter runs at `http://localhost:3000` out of the box, and frontend and API share that single port — there is no second process to start.

## The `cobra_pos.test` address

Cobra POS does not need Apache at all — Node serves the app and the API on port 3000. The pretty local domain is a convenience the installer can add when an Apache is already on the machine.

**Windows with Laragon:**

1. Put the folder in `C:\laragon\www\cobra_pos`.
2. Run `1-setup.cmd` and answer yes to the domain question.
3. It writes `C:\laragon\etc\apache2\sites-enabled\000-cobra_pos.test.conf` (a reverse proxy to port 3000), enables `mod_proxy` if needed, and reloads nothing — pick **Apache → Reload** in the Laragon menu.

**macOS:** Laragon has no macOS build. `install.command` looks for **XAMPP** (`/Applications/XAMPP/xamppfiles`) or the **Homebrew Apache** (`/opt/homebrew/etc/httpd`), and if either exists offers to serve the till at `http://cobra_pos.test`: it appends a reverse-proxy vhost to `httpd-vhosts.conf` (backup: `.cobra-backup`), uncomments `mod_proxy` / `mod_proxy_http` and the vhost include in `httpd.conf`, adds `127.0.0.1 cobra_pos.test` to `/etc/hosts`, and restarts Apache. It needs your password once (sudo) and is safe to run twice — the vhost block is replaced, not duplicated. Say no and you simply keep `http://localhost:3000`; with XAMPP you only ever use its **MySQL**, not its web server.

Without any Apache the same domain needs a proxy of your own (IIS, Caddy, nginx) or a hosts entry plus a certificate. `http://localhost:3000` always works and is a secure context, so the camera, the Bluetooth printer and the PWA install all work there.

**HTTPS is what makes phones usable.** On a LAN address the browser only exposes the camera, Web Bluetooth and the service worker over `https://`, so `http://192.168.x.x:3000` gives you a till without scanning, without printing and without offline. That is what step 4 below fixes.

### Step 4 (optional) — phones and tablets over HTTPS

Run `scripts\install\windows\4-mobile-https.cmd` on the shop computer, with the computer already running. It does five things, and it is safe to run again:

1. installs `mkcert` (via `winget`) if it is not there;
2. creates a local root CA and issues one certificate covering `cobra_pos.test`, `localhost`, `127.0.0.1` and the machine's current Wi-Fi address;
3. writes the 80 **and** 443 vhosts, so Apache terminates TLS and Node keeps running plain HTTP on 3000 — nothing changes inside the app;
4. publishes the root CA at `http://<lan-ip>:8099/rootCA.crt`;
5. opens the firewall for 80 and 443 to the local subnet only.

It asks for administrator rights once (certificates and firewall). Afterwards it prints your two addresses, for example `https://cobra_pos.test/` for the shop computer and `https://192.168.90.68/` for the phone.

### Getting a phone onto it

The phone and the shop computer must be on the same Wi-Fi, not on a separate "guest" network.

1. On the phone, open `http://<lan-ip>:8099/rootCA.crt` — plain HTTP on purpose, because this is the step *before* the certificate is trusted.
2. **iPhone/iPad:** Settings → **Profile Downloaded** → Install (the file is a profile, not a plain certificate), then Settings → General → About → **Certificate Trust Settings** → switch on full trust for the `mkcert` entry. iOS only trusts it after this second switch.
3. **Android:** Settings → Security (or *Security & privacy* → *More security settings*) → **Encryption & credentials** → **Install a certificate** → **CA certificate** → *Install anyway* → pick the downloaded file. Android 11+ ignores a tapped file, so go through Settings.
4. Open `https://<lan-ip>/` — no warning, log in, and "Add to Home Screen" to get the app icon; scanning, printing and offline mode all work from there.

If the Wi-Fi address changes (new router, new network), run `4-mobile-https.cmd` again: it re-issues the certificate for the new address and rewrites the same files.

Phones must use the number address, not `cobra_pos.test` — that name only resolves on the shop computer, through its hosts file.

**macOS:** `install.command` writes the same reverse proxy, and `mkcert` is the documented path for a trusted certificate: `brew install mkcert nss && mkcert -install`, then issue a certificate for the LAN IP and point Apache at it. On a Mac the simplest alternative is `npm run dev:https` during setup, or simply keeping the till on `https://localhost:3000` and using a phone as a second screen over a LAN certificate you install the same way.

## Upgrading

1. Stop the server.
2. Replace `server/src`, `server/prisma`, `server/package.json`, `server/package-lock.json` and the whole `web` folder with the new version — keep `server/.env`, `server/uploads` and `server/backups`.
3. Run `1-setup.cmd` / `install.command` again: it reuses your `.env`, applies the new migrations and rebuilds.

Never delete `server/.env` or `server/uploads`: they hold the database password, the signing keys and every receipt photo.

## Removing it

- Windows: `schtasks /delete /tn "Cobra POS" /f`, delete the folder.
- macOS: `launchctl unload ~/Library/LaunchAgents/local.cobra.pos.plist`, delete the plist and the folder.
- Drop the database: `DROP DATABASE cobra_pos;`

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `Node.js is not installed` | Install it from [nodejs.org/en/download](https://nodejs.org/en/download), tick *Add to PATH*, then reopen the window. |
| `prisma migrate deploy failed` | MySQL is not running, or the user/password in `server/.env` is wrong. Check with `mysql -u root -p`. |
| `EADDRINUSE` on 3000 | Another app owns the port. Change `PORT=` in `server/.env` and run step 2 again. |
| Browser shows a Laragon page instead of the app | Laragon's own vhost answered first, because Apache was still running the old config. The installer now enables `mod_proxy` and restarts Apache itself; if you upgraded from an older copy, do it by hand: Laragon → Menu → Apache → `httpd.conf`, uncomment `proxy_module` and `proxy_http_module`, then Apache → Reload. |
| `cobra_pos.test` does not resolve (`ERR_NAME_NOT_RESOLVED`) | The hosts entry is missing. The installer writes `127.0.0.1 cobra_pos.test`; if it was blocked, add that line to `C:\Windows\System32\drivers\etc\hosts` as administrator and run `ipconfig /flushdns`. |
| Camera or printer missing on a phone | You opened `http://`. Use `https://<lan-ip>` and trust the CA on the phone (step 4). |
| Phone says `Not secure` on `https://<lan-ip>` | The root CA is installed but not trusted: iOS needs the extra switch under Certificate Trust Settings; Android only accepts it when installed through Settings → Security → Install a certificate. |
| Phone cannot reach the address at all, computer is fine | Phones on a "guest" SSID cannot reach the LAN. Also check Windows is on a *Private/Public* network that allows 80/443 — `4-mobile-https.cmd` adds that rule. |
| Phone opens a different site on the LAN address | Another local project answers to that IP on port 80 (that is why the CA download lives on 8099). The till itself is on 443, so always type `https://`. |
| Blank page after an upgrade | The browser cached the old bundle: hard reload (Ctrl/Cmd + Shift + R), or clear the service worker in DevTools → Application. |
| Backup screen says `mysqldump not found` | Install the MySQL **client** tools, or set `MYSQLDUMP_PATH` in `server/.env`. |

## What the installer touched on your machine

- `server/.env` — database URL, JWT secrets, seed password
- Windows firewall inbound rule `Cobra POS (3000)` on private networks
- `C:\Windows\System32\drivers\etc\hosts` — one line, `127.0.0.1 cobra_pos.test` (macOS: `/etc/hosts`)
- Optional: `C:\laragon\etc\apache2\sites-enabled\000-cobra_pos.test.conf`, and `mod_proxy` lines uncommented in the versioned `bin\apache\httpd-2.4.x\conf\httpd.conf` (backup: `httpd.conf.cobra-backup`)
- Optional: scheduled task `Cobra POS` (Windows) or `~/Library/LaunchAgents/local.cobra.pos.plist` (macOS)
- Optional, step 4 (`4-mobile-https.cmd`): `mkcert` via winget, root CA in `C:\laragon\etc\ssl\mkcert`, certificate in `C:\laragon\etc\ssl\cobra_pos.test`, `sites-enabled\002-cobra-ca.conf`, the root CA copy in `C:\laragon\www\cobra-ca`, and firewall rule `Cobra POS (LAN 80/443)` limited to the local subnet

## Keeping the domain alive after a reboot

The installer can start the app with Windows (step 3), but it cannot start Laragon's Apache. If you want the till to come back as `http://cobra_pos.test` after a reboot, turn on Laragon's own autostart (Laragon → Settings → *Start Laragon with Windows* + *Auto start all services*). If you would rather not depend on Apache at all, bookmark `http://localhost:3000` instead — same app, one process, nothing else to start.