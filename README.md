# FarmServe Hub

A small **ServiceHub** web app for a smart-farm service domain: farmers request field services (irrigation, sensors, soil tests, pest scouting, equipment) and technicians work the requests through a fixed workflow.
CSE362c / CSE5531 · Web Design Concepts · Fall 2026. Zero npm dependencies.

## Prerequisites
- Node.js **22.13 or newer** (uses the built-in `node:sqlite` and `node:test`). Check with `node -v`.

## Run
```bash
npm start            # http://127.0.0.1:3000  (PORT=3100 npm start to change the port)
npm test             # 27 automated tests (API, validation, business rules, security, client state, accessibility)
```
The SQLite database is created and seeded automatically at `data/servicehub.db` on first start and **survives restarts**. Delete the file to reset.

## Demo accounts (demo data only – change before any real deployment)
| Username | Password | Role |
|---|---|---|
| farmer1 | farmer123 | farmer (sees/creates own requests) |
| farmer2 | farmer456 | farmer |
| tech1 | tech123 | technician (sees all, progresses requests) |

## The three user journeys
- **J1 Browse/discover** – sign in, use *Find requests* (text search, status, category). Click a request for details.
- **J2 Create/submit** – *New service request* form → `POST /api/requests` → server validates → row saved in SQLite → list updates. Try a short description to see server-side errors.
- **J3 Review/update** – sign in as `tech1`, open a request, press *Mark as …* (open → assigned → in progress → resolved; resolving needs a note).

## API summary
`POST /api/login` · `POST /api/logout` · `GET /api/me` · `GET /api/requests?status=&category=&q=` · `POST /api/requests` (201/422/409) · `GET|PATCH|DELETE /api/requests/:id`
Business rules: **BR-1** workflow steps cannot be skipped (409) · **BR-2** resolving needs a 10–500 char note (422) · **BR-3** max 3 active requests per field (409).

## Layout
```
server.js          HTTP routing, validation, business rules, SQLite
public/            index.html, styles.css, state.js (pure state), app.js (events + rendering)
test/              node:test suites
evidence/          ui/ http/ validation/ quality/ security/  (reproducible logs + screenshots)
docs/              defect log, accessibility & security checklists, demo script
```
## Reproducing the evidence
`npm test -- --test-reporter=spec` · `bash evidence/http/contract.sh` (server on :3100) · `python3 evidence/ui/e2e_journey.py` (needs `pip install playwright && playwright install`).
Final version tag/hash: `[TEAM: git tag v1.0.0 → paste hash here]`
