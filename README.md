# PyMailHog

A MailHog-compatible email testing platform: SMTP sink, REST API, realtime inbox UI, and SMTP relay — written in Python (FastAPI) with a React/TypeScript frontend.

Point your app's SMTP at port **1025**, open the UI at **http://localhost:3000**, and every message your app sends appears in the inbox in real time. Nothing is delivered to real recipients unless you explicitly release it through a configured relay.

## Features

- **SMTP receive** on port 1025 (configurable). Optional AUTH, STARTTLS, message size limits, connection caps.
- **Realtime inbox** — new mail pushes to the UI over SSE (`/api/v1/events`) as it arrives.
- **MIME parsing** with the Python standard library: HTML + plain text, headers, attachments (downloadable), raw source, `.eml` download.
- **Search & filter** by sender, recipient, subject, body, date range, read state, attachments.
- **Email detail** with sandboxed HTML iframe, plain text, raw, headers, attachments, release dialog.
- **SMTP relay** — store relays (encrypted passwords), test connections, send test mail, release inbox messages to a relay, delivery history.
- **Send & Reply** — compose a plain-text email and deliver it through a relay; Reply pre-fills recipient and subject from a captured message.
- **Runtime SMTP config** — admin can update SMTP host/port/auth/username/password/STARTTLS via Settings (stored in DB, not env only). SMTP password is never echoed back by the API.
- **Storage** — everything persists in one local SQLite file, `db.db` (`memory`/`file` remain optional dev backends).
- **Auth & RBAC** — superadmin / admin / viewer, JWT access + rotating refresh tokens, hashed passwords, audit log.
- **Dashboard** — counters, service health, message timeseries chart, live activity feed.
- **Settings & retention** — retention days, message size, rate limits.
- **MailHog-compatible API v2** (`/api/v2/messages`, `/api/v2/search`, `/api/v2/outgoing-smtp`, `/api/v2/websocket`) plus the richer v1 API.

## Quick start (Docker Compose)

```bash
cp .env.example .env
# Edit .env and set SECRET_KEY, ENCRYPTION_KEY, ADMIN_PASSWORD
docker compose up --build
```

| URL | What |
|-----|------|
| http://localhost:3000 | Web UI |
| http://localhost:8000/docs | Swagger API docs |
| http://localhost:8000/api/v1/health | Health check |
| localhost:1025 | SMTP receive |

Generate the required secrets:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"                 # SECRET_KEY
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"  # ENCRYPTION_KEY
```

The backend runs `alembic upgrade head` on start, so the schema is created automatically.

## Local development

### Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows; use source .venv/bin/activate on Unix
pip install -r requirements.txt
# backend/db.db is created automatically; DATABASE_URL is not used
uvicorn app.main:app --reload --port 8000
```

On first start a superadmin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (defaults `admin@pymailhog.dev` / `admin`), plus a default viewer `user@pymailhog.dev` / `user`. Change both passwords.

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000, proxies /api to :8000
```

## Configuration

All configuration is via environment variables (see `.env.example` for the full list).

| Variable | Default | Notes |
|----------|---------|-------|
| `ENVIRONMENT` | `development` | `production` enforces secret validation |
| `SECRET_KEY` | dev value | JWT signing key — **required** in production |
| `ENCRYPTION_KEY` | — | Fernet key for relay passwords — **required** in production |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@pymailhog.dev` / `admin` | Bootstrap superadmin |
| Default viewer | `user@pymailhog.dev` / `user` | Created on first start alongside superadmin |
| `DB_PATH` | `backend/db.db` | Local SQLite file. `DATABASE_URL` is ignored — no external database |
| `STORAGE_BACKEND` | `sql` | Keep `sql` to store messages in `db.db` |
| `STORAGE_PATH` | `./data/mail` | Used by the `file` backend |
| `RETENTION_DAYS` | `0` | `0` keeps messages forever |
| `SMTP_HOST` / `SMTP_PORT` | `0.0.0.0` / `1025` | Receive server |
| `SMTP_AUTH_REQUIRED` | `false` | Require AUTH on the SMTP server |
| `SMTP_MAX_MESSAGE_SIZE` | `26214400` | 25 MiB |
| `SMTP_STARTTLS` | `false` | Needs `SMTP_TLS_CERT` / `SMTP_TLS_KEY` |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowlist |
| `RATE_LIMIT_ENABLED` | `true` | Per-IP request limit |
| `RATE_LIMIT_REQUESTS` / `RATE_LIMIT_WINDOW_SECONDS` | `300` / `60` | |
| `LOG_LEVEL` / `LOG_JSON` | `INFO` / `false` | |

## Gửi mail thật (Relay)

PyMailHog chỉ **lưu** mail đến port 1025. Để forward mail ra người nhận thực sự, admin cấu hình một relay tại `PATCH /settings` hoặc trang Settings trong UI.

Hai provider được hỗ trợ:

| Provider | Dùng cho | Lưu ý |
|----------|----------|-------|
| `smtp` | VPS / máy chủ riêng | Kết nối SMTP tiêu chỉ. **Không hoạt động trên Render** vì Render chặn cổng outbound 587. |
| `http` | Render (khuyên dùng) | Gửi qua HTTP API (Resend). Không cần mở cổng SMTP, hoạt động ổn định trên Render. |

### Ví dụ 1 — Trên Render (khuyên dùng)

1. Tạo tài khoản [Resend](https://resend.com), lấy `RESEND_API_KEY`.
2. Thiết lập env var trên Render: `RESEND_API_KEY=re_xxxxxxxxxxxx`.
3. Trong UI PyMailHog → Settings → Relay, thêm relay mới:
   - Tên: `resend`
   - Provider: `http`
   - Host/Port/Encryption: để trống (bỏ qua với provider `http`)
   - Username/Password: để trống (bỏ qua với provider `http`)
   - Sender: `onboarding@resend.dev` (hoặc domain đã xác thực trên Resend)
4. Ấn **Test connection**, sau đó **Send test mail**.

Nếu chọn provider `smtp` trên Render, bạn sẽ gặp lỗi:
```
Timed out connecting to smtp.gmail.com on port 587
```
đó là do Render chặn cổng outbound SMTP — hãy chuyển sang provider `http`.

### Ví dụ 2 — Trên VPS (SMTP Gmail)

1. Bật 2-Step Verification trên Google Account, tạo **App Password** (không dùng mật khẩu thường).
2. Thiết lập env var trên VPS:
   ```bash
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USERNAME=you@gmail.com
   SMTP_PASSWORD=<app-password>
   SMTP_STARTTLS=true
   ```
3. Trong UI → Settings → Relay, thêm relay:
   - Tên: `gmail`
   - Provider: `smtp`
   - Host: `smtp.gmail.com`, Port: `587`, Encryption: `starttls`
   - Username/Password: `you@gmail.com` / `<app-password>`
   - Sender: `you@gmail.com`

### Lưu ý bảo mật
- Mật khẩu relay được mã hóa Fernet trong CSDL (`ENCRYPTION_KEY`), không bao giờ được API trả về (chỉ trả `has_password`).
- Trong production hãy đặt `ENVIRONMENT=production`, `SECRET_KEY` ≥ 32 ký tự, `ENCRYPTION_KEY`, và đổi `ADMIN_PASSWORD` khác `admin`, nếu không ứng dụng sẽ từ chối khởi động.

## API overview

Base path `/api/v1`. Interactive docs at `/docs`.

- `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, `POST /auth/change-password`
- `GET /messages` (search/filter/sort/paginate), `GET /messages/{id}`, `PATCH /messages/{id}`, `DELETE /messages/{id}`, `DELETE /messages`, `POST /messages/bulk-delete`
- `GET /messages/{id}/source`, `/download`, `/attachments/{index}`, `/mime/part/{index}/download`, `POST /messages/{id}/release`
- `GET /stats`, `GET /stats/timeseries`
- `GET /smtp/status`, `/smtp/config`, `POST /smtp/start|stop|restart|test`
- `GET|POST /relay`, `PATCH|DELETE /relay/{id}`, `POST /relay/test|send`, `POST /relay/{id}/test|send-test`, `GET /relay/logs`
- `GET|POST /users`, `PATCH|DELETE /users/{id}` (superadmin)
- `GET /audit` (admin)
- `GET|PATCH /settings` (admin)
- `GET /events` (SSE), `GET /health`

Realtime SSE events: `email.received`, `email.deleted`, `email.updated`, `smtp.connected`, `smtp.disconnected`, `smtp.error`, `relay.success`, `relay.failed`. Each `data:` line is `{type, data, timestamp}`.

## Roles

| Role | Can |
|------|-----|
| `superadmin` | Everything, including user management |
| `admin` | Read mail, delete, relay, settings, audit logs |
| `viewer` | Read mail only |

## Storage backends

- **sql** (default) — all data (users, settings, messages, relay logs) lives in the single local `db.db` SQLite file, created on first start. Migrations via Alembic. No `DATABASE_URL` or external database server is used.
- **memory** — in-process, lost on restart. For tests and throwaway sessions.
- **file** — one JSON file per message under `STORAGE_PATH`. Survives restarts without a database.

A MongoDB backend is **not** implemented; the `StorageProvider` interface in `backend/app/storage/base.py` is the extension point.

## Tests

```bash
cd backend
.venv\Scripts\python.exe -m pytest
```

The suite covers MIME parsing, all three storage backends, the REST API, auth and RBAC, refresh-token rotation, realtime events, and SMTP receive + relay through a live `aiosmtpd` server using `smtplib`.

## Known limitations

- **Raw message fidelity:** the raw MIME body is stored as UTF-8 text with `errors="replace"`. Base64/quoted-printable parts (attachments, most HTML) round-trip exactly, but exotic 8-bit content may be lossy.
- **Rate limiting is per-process:** counters live in memory, so multiple API workers each enforce their own budget. Put it behind Redis if you scale out workers.
- **Redis** is optional and currently only reports status; event fan-out is in-process (single backend instance).
- **No open relay:** the relay only sends messages you explicitly release, and only to configured relays.

## Layout

```
pymailhog/
├── backend/            FastAPI app, SMTP server, storage, migrations, tests
│   ├── app/            application package
│   ├── migrations/     Alembic
│   └── tests/          pytest suite
├── frontend/           React + TypeScript + Tailwind UI
├── docker/             nginx configs, frontend Dockerfile
├── docker-compose.yml  backend + frontend + nginx (SQLite db.db volume)
└── .env.example        configuration template
```
