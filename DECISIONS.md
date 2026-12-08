# PyMailHog — DECISIONS

## 2026-12-07 Default viewer account
Choice: bootstrap creates a default viewer `user@pymailhog.dev` / `user` alongside the
super-admin when the user table is empty. Reason: give non-admin users a working account out
of the box. Rejected: only creating super-admin (viewers would have no login).

## 2026-12-07 Runtime SMTP config in DB
Choice: SMTP host/port/auth/username/password/starttls are persisted in the `settings` table
and updatable by admin via `PATCH /settings`, not only via environment variables. Password is
never returned by the API (`has_smtp_password` boolean instead). Reason: let admins change
relay settings without editing `.env` and restarting. Rejected: storing SMTP password in plain
text without warning — mitigated by never echoing it back and advising rotation.

## 2026-12-07 Compose send
Choice: `POST /relay/send` builds a plain-text `EmailMessage` and sends it through the chosen
(default) relay with `max_attempts=1`; the UI adds a Send page and a Reply button that pre-fills
recipient/subject. Reason: minimal compose/reply without new storage. Rejected: retrying a
composed send (could duplicate mail), HTML editor/attachments (not requested).

## 2026-12-07 Single local SQLite file
Choice: the only database is the local file `db.db` (default `backend/db.db`; Docker
`/app/data/db.db`). `DB_PATH` may move the file. `DATABASE_URL` is not read, so no external
database URL can override it. All data (users, settings, messages, relay logs) stays in that
one file. Postgres and Redis services were removed from docker-compose. Reason: requirement to
use db.db and no external database/server. Rejected: PostgreSQL/Redis in the default stack.

## 2026-12-07 MIME parsing
Choice: Python stdlib `email` (`email.message_from_bytes`, `policy.default`) instead of a hand-written parser.
Reason: MailHog hand-rolled MIME because Go's stdlib was limited at the time; Python's is robust
(RFC2047 headers, nested multipart, attachments, transfter encodings). Rejected: manual boundary split.

## 2026-12-07 SMTP server
Choice: `aiosmtpd` in the same asyncio loop as FastAPI.
Reason: mature, async, supports AUTH + STARTTLS, integrates with one event loop.
Rejected: `aiosmtpd` separate process (extra IPC), raw asyncio SMTP (too much code).

## 2026-12-07 Storage abstraction
Choice: `StorageProvider` interface with `sql`, `memory`, `file` backends; default `sql`.
Reason: satisfies "swappable storage via config", no hard DB coupling.
MongoDB backend: NOT implemented (optional in spec). Documented in README.

## 2026-12-07 App database
Choice: SQLAlchemy 2.0 async; `sqlite+aiosqlite` dev default, `postgresql+asyncpg` prod.
Reason: requirement (SQLite dev / Postgres prod). Alembic for migrations.

## 2026-12-07 Realtime
Choice: SSE (`/api/v1/events`, MailHog-compatible) + WebSocket (`/api/v2/websocket`).
In-process broadcaster only. `REDIS_URL` is reported in service status but is NOT yet a
pub/sub bridge (would be the next step to fan out across multiple backend replicas).
Reason: runs with zero infra for the single-instance default.

## 2026-12-07 Attachments
Choice: derive attachments from the stored raw MIME on read (no separate table).
Reason: raw message is the source of truth; avoids duplicated/desynced state.

## 2026-12-07 SMTP passwords at rest
Choice: Fernet (symmetric) with `ENCRYPTION_KEY` env var. Never plaintext, never logged.

## 2026-12-07 Auth
Choice: PyJWT (HS256) access + refresh tokens; `bcrypt` password hashing; RBAC superadmin/admin/viewer.
Reason: no passlib (unmaintained / bcrypt incompat). Refresh tokens persisted for revocation.

## 2026-12-07 Relay retry
Choice: bounded retries with backoff, max attempts configurable, release idempotency key per message.
Reason: requirement — no infinite resend, no duplicates.

## 2026-12-07 Relay delivery history
Choice: persist every relay attempt (test and release) in a `relay_logs` table, exposed at
`GET /api/v1/relay/logs`. Reason: explicit requirement for send history/observability;
cheap append-only row per send.

## 2026-12-07 Frontend stack
Choice: React 18 + TS + Vite 8 + Tailwind v3 + TanStack Query v5 + Recharts + lucide +
react-router-dom 7.18.7. Shadcn-style components hand-written with Tailwind (no CLI).
Reason: matches the required stack; react-router 7.18.7 chosen because 6.x carries a high
ReDoS / open-redirect advisory (npm audit clean at 7.18.7). Declarative API is unchanged.
HTML mail renders in `<iframe sandbox="">` (scripts disabled) — never dangerouslySetInnerHTML.

## 2026-12-08 HTTP email provider for relay (Resend)
Choice: add a second relay provider `http` (Resend HTTP API) alongside the existing `smtp`
provider, with a new `provider` column on `relay_configs` (default `smtp`). Reason: Render
web services block outbound SMTP port 587 (`Timed out connecting to smtp.gmail.com:587`),
so SMTP relay cannot work on Render; HTTP API email works fine. Rejected: keeping SMTP-only
(relay would fail on Render); opening a second public port on Render (not supported by a
single `web` service).

## 2026-12-08 Track frontend/dist in git
Choice: force-add and commit the `frontend/dist` build artifacts to git despite
`frontend/.gitignore` excluding `dist/`. Reason: the built frontend is always
available in the repo for deployment without running `npm run build` in every
environment. Rejected: leaving dist untracked (requires a build step at deploy
time and a working Node/npm toolchain).
