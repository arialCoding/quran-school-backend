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
