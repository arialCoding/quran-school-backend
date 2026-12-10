# Quran School Management System: Backend

Node.js + Express + TypeScript backend (host–client, LAN, offline-first).
See the technical design document for the full specification.

## Status

- [x] Phase 1: Project initialization
- [x] Phase 2: Database configuration
- [x] Phase 3: Authentication & initial administrator
- [x] Phase 4: Teacher management
- [x] Phase 5: Group management
- [x] Phase 6: Student management
- [x] Phase 7: Memorization tracking
- [x] Phase 8: Attendance management
- [x] Phase 9: Payment management
- [x] Phase 10: Reports & statistics
- [ ] Phase 11: Backup & restoration

## Getting started

```bash
cp .env.example .env
npm install
npm run dev
```

Check it works:

```bash
curl http://localhost:3000/api/v1/health
# {"success":true,"data":{"status":"ok"}}
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start with auto-reload (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Type-check without emitting |
| `npm test` | Run tests once |
| `npm run seed:test` | Seed a fresh local database with demo data |
| `npm run seed:docker` | Seed the fresh database inside the running `backend-api` container |
| `npm run build:desktop` | Compile backend + stage the frontend build |
| `npm run desktop:dev` | Run the Electron host locally |
| `npm run dist:win` | Build the Windows installer (on Windows) |
| `npm run dist:linux` | Build the Linux AppImage/deb (on Linux) |

## Desktop deployment

The packaged app is a browser-based LAN host: the host machine runs the server
and serves the React frontend; phones and other computers simply open the shown
URL. See **[docs/PACKAGING.md](./docs/PACKAGING.md)** for build outputs, data
locations, firewall notes and the Electron architecture.

## Seeding test data

For a fresh database, the seed script creates a school profile, an administrator,
two teachers, three groups, 15 students, enrollments, sessions, attendance,
memorization records and payments for the current and previous months.

```bash
# Local database (runs migrations first)
npm run seed:test

# Fresh Docker container started with ./start-server.sh
npm run seed:docker
```

The script refuses to touch a database that already contains data. For a
throwaway test database, rebuild it from scratch with:

```bash
npm run seed:test -- --reset
npm run seed:docker -- --reset
```

To recreate the Docker database volume entirely (this deletes the current
container database):

```bash
docker rm -f backend-api
docker volume rm quran-school-data
./start-server.sh
npm run seed:docker
```

Seeded accounts:

| Role | Username | Password |
|---|---|---|
| Administrator | `admin` | `Admin1234` |
| Teacher | `teacher1` | `Teacher123` |
| Teacher | `teacher2` | `Teacher123` |

After changing the seed script, rebuild the Docker image with `./start-server.sh`
before running `npm run seed:docker` so the container includes the new build.

