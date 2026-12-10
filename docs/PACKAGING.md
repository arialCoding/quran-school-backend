# Desktop packaging (Windows & Linux)

The shipped application is a **local host**: it runs the Express API and serves
the built React frontend on port 3000. The host machine and every phone/computer
on the same network use it through a normal browser — no client installation.

Electron is used only as the runtime wrapper (Node + Chromium + native modules)
and for the tray / control panel / PDF rendering. It is **not** part of the
development workflow.

## Development is unchanged

```bash
# Backend (or Docker, see ./start-server.sh)
npm install
cp .env.example .env
npm run dev

# Frontend (separate repo)
npm install
npm run dev        # http://localhost:1420, proxies /api to :3000
```

The Vite dev server proxies `/api` to `VITE_DEV_API_TARGET` (default
`http://localhost:3000`), so the frontend always uses the same relative
`/api/v1` URL as production. CORS is not needed in development.

## Build an installer

Prerequisites for building: Node 22 and the platform toolchain.

```bash
# Windows (run on Windows)
npm run dist:win

# Linux (run on Linux, preferably Ubuntu 22.04)
npm run dist:linux

# Unpacked Linux app for a quick smoke test
npm run dist:linux:dir

# Run the Electron host without packaging
npm run rebuild:electron   # once: rebuild native modules for Electron's ABI
npm run desktop:dev
npm run rebuild:node       # restore the Node ABI for normal backend/Docker dev
```

Set `FRONTEND_DIR` if the frontend is not at `../quran-school` or
`../../Desktop/dev/quran-school`:

```bash
FRONTEND_DIR=/path/to/quran-school npm run dist:linux
```

Outputs go to `release/`:

| OS | File | Notes |
|---|---|---|
| Windows | `QuranSchool-Setup-<version>.exe` | Per-machine installer, shortcuts, firewall rule. |
| Windows | `QuranSchool-<version>-portable.exe` | No install; first run asks for firewall access. |
| Linux | `QuranSchool-<version>-x64.AppImage` | Single file; may need "allow executing". |
| Linux | `QuranSchool-<version>-x64.deb` | Opens the LAN port via `ufw`/`firewalld` if present. |

## What the host does

- Runs migrations automatically on launch.
- Stores data in the OS app-data folder:
  - Windows: `%APPDATA%\Quran School\data`
  - Linux: `~/.config/Quran School/data` (Electron `userData`)
- Database: `data/quran-school.db`; backups: `data/backups`; logs:
  `data/logs/app.log`.
- Opens the default browser at `http://localhost:<port>`.
- Shows the LAN URL, QR code, backup button, startup toggle and quit button in
  the tray / control panel.
- Falls back to the next port (3001–3010) when 3000 is busy and remembers it in
  `config.json`.

## Sharing on the LAN

1. Connect the host and clients to the same Wi-Fi / Ethernet network.
2. Open the URL shown in the control panel (or scan the QR code).
3. Windows: the installer adds an inbound firewall rule. The portable build
   shows the standard firewall prompt on first run.
4. Linux: AppImage cannot change firewall rules without root. If a firewall is
   active:
   ```bash
   sudo ufw allow 3000/tcp
   # or
   sudo firewall-cmd --permanent --add-port=3000/tcp && sudo firewall-cmd --reload
   ```

## Important build notes

- **Native modules**: `better-sqlite3` is rebuilt for Electron's ABI during
  packaging. After producing an installer, run `npm run rebuild:node` before
  starting the backend with plain Node/Docker again. Docker builds are unaffected
  (they install fresh inside the image). `argon2` is N-API and needs no rebuild.
- **Windows code signing**: unsigned installers trigger SmartScreen. A code
  signing certificate removes the warning and reduces antivirus false positives.
- **Always build on the target OS**; do not cross-compile native dependencies.
  The GitHub Actions workflow (`.github/workflows/release.yml`) does this on a
  Windows + Ubuntu 22.04 matrix.
- **Linux baseline**: build on the oldest supported distro (glibc) to keep the
  AppImage compatible.
- The frontend build is staged into `desktop/web` and shipped as an extra
  resource; it is not committed.

## Runtime layout (packaged)

```
resources/
  app.asar          # Electron main + compiled backend + production deps
  app.asar.unpacked # native .node binaries
  web/              # React build (index.html, assets)
  migrations/       # Drizzle SQL migrations
  fonts/            # Amiri fonts for PDF reports
```
