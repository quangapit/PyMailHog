# PyMailHog — PROJECT_STATE

## Goal
Python re-implementation of MailHog: SMTP test server + REST API + realtime Inbox UI + SMTP relay.
Priority features (per user): SMTP receive, Inbox realtime, MIME parser, Email Detail, SMTP Relay.

## Status: COMPLETE (Docker stack written but NOT RUN — no docker in this env)
Database: single local SQLite file `db.db` (`DB_PATH`); `DATABASE_URL` is ignored and no
Postgres/Redis services are in the default stack.

## Completed — backend (verified)
- FastAPI app, REST API (incl. `POST /relay/send` compose), OpenAPI docs at /docs.
- RBAC auth (PyJWT HS256 access + rotating refresh, bcrypt, audit log), bootstrap superadmin + default viewer (user@pymailhog.dev / user).
- Runtime SMTP config storable in DB and updatable by admin via PATCH /settings (not env-only).
- SMTP receive via aiosmtpd on the app's asyncio loop (port 1025 default).
- StorageProvider: sql (SQLAlchemy async), memory, file; factory by STORAGE_BACKEND.
- MIME parser (stdlib email): text/html/headers/attachments/raw.
- Relay configs (Fernet-encrypted passwords), test, send-test, release, delivery history (relay_logs).
- Relay supports two providers: `smtp` (default, existing aiosmtplib) and `http` (Resend HTTP API) —
  added `provider` column to `relay_configs` + migration `b2c3d4e5f6a7`. HTTP provider avoids Render's
  outbound SMTP port block (port 587 timed out on `smtp.gmail.com`).
- SSE /api/v1/events + WebSocket /api/v2/websocket; MailHog v2 compat router.
- Alembic migrations (initial schema + relay_logs); `alembic upgrade head` applies clean.
- 34/34 pytest pass: MIME, all 3 storage backends, API, compose/send + relay, auth/RBAC, refresh rotation,
  realtime, live SMTP receive + relay via smtplib.
- E2E: real uvicorn process + real SMTP send -> message in inbox via HTTP (E2E OK).

## Completed — frontend (verified)
- React 18 + TS + Vite 8 + Tailwind v3 + TanStack Query v5 + Recharts + lucide + react-router 7.
- 12 pages incl. login, dashboard, inbox, email detail (sandboxed iframe), send composer, SMTP,
  relay, storage, API mgmt, activity logs, users, settings. Settings page now edits SMTP relay config. Reply pre-fills Send. Viewer role hides admin UI.
- `npm install` OK, `npm run build` (tsc + vite) exit 0, `npm audit` 0 vulnerabilities.
- Browser E2E by subagent: login, SSE realtime inbox update, sandbox blocks <script>, token refresh,
  theme persistence, inbox search/pagination, users/relay CRUD, settings save, role hiding.

## Infra (written, NOT RUN)
- backend Dockerfile + entrypoint (alembic upgrade head then uvicorn), docker-compose
  (backend/frontend/nginx + one `maildata` volume holding db.db), docker/nginx.conf +
  frontend-static.conf, .env.example.
- `frontend/dist` build artifacts are tracked in git (force-added despite
  `frontend/.gitignore` excluding `dist/`) so the built frontend is always available
  without a build step at deploy time.

## Next step (needs Docker)
`cp .env.example .env`, set SECRET_KEY/ENCRYPTION_KEY/ADMIN_PASSWORD,
`docker compose up --build`, then open :3000 / smtp :1025.

## Blockers
- docker not available here -> `docker compose up` NOT RUN.
- Runtime is local SQLite `db.db` only; no PostgreSQL/Redis needed.
