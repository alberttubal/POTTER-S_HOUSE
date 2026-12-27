# Potter's House Catering Services

Full-stack catering storefront, conflict-safe event booking engine, and admin management portal built with **Django REST Framework**, **PostgreSQL 17**, **Celery + Redis**, **S3/MinIO**, and **React + TypeScript**.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Key Engineering Decisions](#key-engineering-decisions)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [API Overview](#api-overview)
- [Quickstart](#quickstart)
  - [Option A: Docker Compose (Full Stack)](#option-a-docker-compose-full-stack)
  - [Option B: Manual Local Development](#option-b-manual-local-development)
- [Environment Variables](#environment-variables)
- [Background Jobs & Operations](#background-jobs--operations)
- [Testing & Quality Checks](#testing--quality-checks)

---

## Overview

Potter's House provides two integrated experiences under one platform:

1. **Public Storefront (`/`, `/packages`, `/packages/:id`, `/gallery`, `/faqs`, `/contact`)**
   - Browse active buffet packages, à la carte menus, packed meals, and whole lechon options.
   - View published event gallery photos, FAQs, testimonials, and business contact details configured by admins.
   - Submit event booking requests in `Asia/Manila` (`+08:00`) time with spam protection (honeypot + IP rate limiting), automatic schedule conflict detection, and alternative slot suggestions.

2. **Admin Portal (`/admin/*`)**
   - JWT-authenticated dashboard with HttpOnly refresh cookies and password-reset flow.
   - Manage bookings (search, status/workflow filtering, booking review, CSV export), packages, gallery uploads (S3/MinIO), testimonials, FAQs, and public site settings.

---

## Architecture

```text
+-----------------------+        /api/v1/*         +---------------------------+
|   React + TypeScript  | -----------------------> |   Django 5.2 + DRF API    |
|  Vite / Nginx (:3000) |                          |   Gunicorn (:8000)        |
+-----------------------+                          +-------------+-------------+
                                                                 |
                 +-----------------------+-----------------------+-----------------------+
                 |                       |                       |                       |
                 v                       v                       v                       v
      +---------------------+  +-------------------+  +--------------------+  +-------------------+
      |   PostgreSQL 17     |  |     Redis 7       |  |    Celery Worker   |  |    MinIO / S3     |
      | - GiST exclusion    |  | - Cache / Rate    |  | - EmailOutbox      |  | - Gallery images  |
      | - Advisory locks    |  |   limiting        |  | - Idempotency TTL  |  | - Presigned URLs  |
      | - EmailOutbox table |  | - Celery broker   |  | - Replication lag  |  |                   |
      +---------------------+  +-------------------+  +--------------------+  +-------------------+
```

---

## Key Engineering Decisions

### 1. Database-Enforced Double-Booking Prevention
- **PostgreSQL `btree_gist` + Exclusion Constraint**: Confirmed bookings write their UTC time span to `bookings_confirmed_ranges` using a `tstzrange` column protected by `EXCLUDE USING gist (event_range WITH &&)` (`bookings/migrations/0001_confirmed_ranges.py`).
- **Concurrency Safety**: Even under simultaneous `POST /api/v1/bookings/` requests for overlapping times, PostgreSQL rejects the second insert with SQLSTATE `23P01` (`ExclusionViolation`).
- **Conflict Resolution UX**: The API catches `23P01` inside a nested `transaction.atomic()` savepoint and returns `409 Conflict` containing:
  - `conflictingBookings`: overlapping booking windows
  - `suggested_alternatives`: up to 3 next available non-overlapping slots (scanning up to 30 days ahead)

### 2. Idempotent Booking Requests
- `POST /api/v1/bookings/` requires an `Idempotency-Key` header (`bookings/views.py`, `idempotency_keys/models.py`).
- Concurrent retries with the same key are serialized at the database level via `pg_advisory_xact_lock(hashtext(key))` + `select_for_update()`.
- Requests store a SHA-256 hash of the canonical JSON payload (`core/utils.py`):
  - **Same key + same payload** (before TTL expiry): replays the exact stored HTTP status, JSON body, and headers (`Location`, `Retry-After`).
  - **Same key + different payload**: returns `400` (`idempotency_key_payload_mismatch`).
- Expired keys are pruned daily by Celery Beat (`idempotency_keys.tasks.cleanup_idempotency_keys`).

### 3. Transactional Email Outbox with Retries & Escalation
- Booking confirmations and admin password-reset emails are written atomically to `email_outbox` inside the request transaction instead of sending SMTP inline (`email_outbox/models.py`, `email_outbox/tasks.py`).
- A Celery worker claims batches using `SELECT ... FOR UPDATE SKIP LOCKED` (`skip_locked=True`), dispatches emails, and retries failures with exponential backoff (`30s * 2^(attempts - 1)`, up to `MAX_RETRY_ATTEMPTS = 5`).
- After `ALERT_AFTER_ATTEMPTS = 3` failures, the record is flagged `manual_review = True` and alerts are emitted to **Sentry** and **PagerDuty** (`core/alerts.py`).

### 4. Security, Auth, Contract & Observability
- **Authentication & Passwords**: `djangorestframework-simplejwt` bearer tokens paired with HttpOnly refresh cookies (`AdminRefreshView`), Argon2 primary password hashing (`Argon2PasswordHasher`), and model-level RBAC (`IsAdminUser` + `RBACPermission`).
- **Canonical Error Wrapper**: Every DRF error, middleware error, 404, and 500 returns a uniform JSON envelope:
  ```json
  {
    "error": {
      "code": "validation_error",
      "message": "Validation failed",
      "details": [{ "field": "event_date_start", "message": "..." }]
    }
  }
  ```
- **Abuse Controls**: Public booking submissions enforce a hidden `honeypot` field and per-IP sliding-window rate limiting (`core/ratelimit.py`) with `Retry-After` headers.
- **Media Storage**: Admin uploads validate file size (`<= 5 MB`) and image types (`image/jpeg`, `image/png`, `image/webp`) and support both direct multipart upload and presigned S3/MinIO PUT URLs (`uploads/services.py`).
- **Observability & Ops**: `X-Request-ID` tracing middleware, `/metrics/` Prometheus endpoint (`django-prometheus` + custom booking/outbox/replication-lag metrics), optional DogStatsD/Datadog client, Prometheus alert rules (`ops/monitoring/prometheus-alerts.yml`), AWS Secrets Manager bootstrap (`core/secrets.py`), and `pg_dump` backup/restore scripts (`ops/backup.sh`, `ops/restore.md`).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript 5.6, Vite 6, Tailwind CSS v4, shadcn/ui (Radix UI), React Router 7, React Hook Form, Sonner |
| **Backend** | Python 3.12+, Django 5.2, Django REST Framework 3.16, SimpleJWT, Argon2, Gunicorn |
| **Database & Cache** | PostgreSQL 17 (`btree_gist`, `pgcrypto`, `tstzrange`), Redis 7 (`django-redis`) |
| **Async & Storage** | Celery 5.6 + Celery Beat, MinIO / AWS S3 (`boto3`, `django-storages`) |
| **Monitoring** | Sentry SDK, `django-prometheus`, Prometheus alert rules, Datadog DogStatsD, PagerDuty Events v2 |
| **Testing & QA** | Django TestCase / `TransactionTestCase`, `pytest`, Jest + React Testing Library, Playwright, Lighthouse CI |
| **API Docs** | OpenAPI 3.0.3 (`openapi.yaml`), Postman Collection & Environment |

---

## Project Structure

```text
POTTER-S_HOUSE/
├── .github/workflows/                 # CI, staging, and production Docker workflows
├── docker-compose.yml                 # Full-stack local orchestration (after Phase 1)
├── README.md
└── pottershouse/
    ├── frontend/                      # React + Vite + TypeScript client
    │   ├── src/app/
    │   │   ├── components/            # Layout & shadcn/ui components
    │   │   ├── lib/                   # API client (api.ts) & JWT storage (auth.ts)
    │   │   └── pages/                 # Public pages & /admin/* portal
    │   ├── src/test/                  # Jest + React Testing Library unit specs
    │   ├── tests/e2e/                 # Playwright end-to-end specs
    │   ├── Dockerfile                 # Multi-stage Node -> Nginx build
    │   └── nginx.conf                 # SPA routing & /api/ reverse proxy
    └── pottershouse-backend/          # Django REST API
        ├── admin_users/               # Custom email-based AdminUser, JWT login/refresh, password reset
        ├── backend/                   # Settings (base, dev, prod, test), root URLs, Celery app
        ├── bookings/                  # Booking model, GiST range table, conflict detection, CSV export
        ├── core/                      # Middleware, permissions, rate limiter, metrics, Sentry/PagerDuty/secrets
        ├── email_outbox/              # Transactional outbox model & Celery retry dispatcher
        ├── faqs/                      # Public & admin FAQ endpoints
        ├── idempotency_keys/          # Idempotency storage & daily cleanup task
        ├── ops/                       # Backup/restore guides & Prometheus alert rules
        ├── packages/                  # Catering packages (cached public list + admin CRUD)
        ├── postman/                   # Postman collections, examples, and OpenAPI spec
        ├── scripts/                   # DB/Redis/MinIO connectivity & end-to-end API smoke tests
        ├── settings_app/              # Key-value settings (whitelisted public keys + admin CRUD)
        ├── templates/emails/          # Plain-text email templates
        ├── testimonials/              # Public & admin testimonial endpoints
        ├── uploads/                   # S3/MinIO uploads, presigned URLs, gallery publishing
        └── openapi.yaml               # Full OpenAPI 3.0.3 API specification
```

---

## API Overview

All API endpoints are served under `/api/v1` (documented in `pottershouse/pottershouse-backend/openapi.yaml`):

### Public Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/health/` | Health check (`status`, UTC `timestamp`) |
| `POST` | `/api/v1/bookings/` | Create booking (requires `Idempotency-Key` header; returns `201` or `409` with alternatives) |
| `GET` | `/api/v1/packages/` | Paginated package list (`?active=true&page=1&pageSize=12`, Redis-cached 60s) |
| `GET` | `/api/v1/packages/<uuid:pk>/` | Single package detail |
| `GET` | `/api/v1/gallery/` | Published gallery images |
| `GET` | `/api/v1/testimonials/` | Published customer testimonials |
| `GET` | `/api/v1/faqs/` | Published FAQs |
| `GET` | `/api/v1/settings/` | Whitelisted public contact/business settings |

### Admin Endpoints (`Authorization: Bearer <token>` + RBAC)
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/v1/admin/login/` | Authenticate admin & set HttpOnly refresh cookie |
| `POST` | `/api/v1/admin/refresh/` | Refresh JWT access token |
| `POST` | `/api/v1/admin/password/forgot/` | Queue password-reset email to `EmailOutbox` |
| `POST` | `/api/v1/admin/password/reset/` | Complete password reset with `uid` + `token` |
| `GET` | `/api/v1/admin/bookings/` | Filterable/paginated bookings (`q`, `status`, `from`, `to`) |
| `GET/PATCH` | `/api/v1/admin/bookings/<uuid:pk>/` | Retrieve or update booking (`status`, `workflow_status`, `deposit_paid`, dates) |
| `GET` | `/api/v1/admin/bookings.csv` | Export filtered bookings as CSV |
| `CRUD` | `/api/v1/admin/packages/` | Manage catering packages |
| `POST/GET/PATCH` | `/api/v1/admin/uploads/` (`presign/`, `list/`, `<id>/`) | Upload images to S3/MinIO, generate presigned URLs, set `alt_text`, and publish |
| `CRUD` | `/api/v1/admin/testimonials/` | Manage testimonials |
| `CRUD` | `/api/v1/admin/faqs/` | Manage FAQs |
| `CRUD` | `/api/v1/admin/settings/` | Manage site settings |

---

## Quickstart

### Option A: Docker Compose (Full Stack)

> Assumes you have completed the Phase 1 setup (`.env.docker.example` and root `docker-compose.yml`).

1. **Create the Docker environment file:**
   ```powershell
   Copy-Item pottershouse/pottershouse-backend/.env.docker.example pottershouse/pottershouse-backend/.env.docker
   ```
2. **Start all services** (PostgreSQL, Redis, MinIO, Django API, Celery worker, and Nginx frontend):
   ```powershell
   docker compose up --build
   ```
3. **Create an admin superuser** (in a new terminal):
   ```powershell
   docker compose exec web python manage.py createsuperuser
   ```
4. **Access the app:**
   - **Frontend**: `http://localhost:3000`
   - **Admin Portal**: `http://localhost:3000/admin/login`
   - **Backend Health**: `http://localhost:8000/api/v1/health/`
   - **MinIO Console**: `http://localhost:9001` (`minioadmin` / `minioadmin`)

---

### Option B: Manual Local Development

#### Prerequisites
- Python 3.12+ (3.13 supported)
- Node.js 20+ & npm
- PostgreSQL 13+ (with `pgcrypto` and `btree_gist` extensions)
- Redis 7+ (optional in dev when `USE_REDIS_CACHE=False`)
- MinIO or AWS S3 (for image uploads)

#### 1. Backend Setup
```powershell
cd pottershouse\pottershouse-backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r dev-requirements.txt

Copy-Item .env.example .env
# Edit .env: set DJANGO_SECRET_KEY, DATABASE_URL, and S3/MinIO settings

python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

*(Optional — run Celery worker & beat in separate terminals when testing async email outbox and cleanup tasks:)*
```powershell
celery -A backend worker -l info
celery -A backend beat -l info
```

#### 2. Frontend Setup
```powershell
cd pottershouse\frontend
npm ci
npm run dev
```
The Vite dev server runs at `http://127.0.0.1:5173` and proxies `/api/*` requests to `http://127.0.0.1:8000` (`vite.config.ts`).

---

## Environment Variables

See `pottershouse/pottershouse-backend/.env.example` for all supported variables. Key settings include:

| Variable | Purpose | Default / Example |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | Django cryptographic key (**required**) | `your-secret-here` |
| `DJANGO_SETTINGS_MODULE` | Settings module (`dev`, `prod`, `test`) | `backend.settings.dev` |
| `DATABASE_URL` | PostgreSQL DSN | `postgres://potter:potterpass@localhost:5433/potter_dev` |
| `USE_REDIS_CACHE` | Enable Redis for cache, rate limits & Celery | `False` (uses in-memory locally) |
| `REDIS_HOST`, `REDIS_PORT` | Redis connection | `localhost`, `6379` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_ENDPOINT_URL` | S3 / MinIO upload storage | MinIO `http://localhost:9000` |
| `IDEMPOTENCY_TTL` | Booking idempotency key TTL (seconds) | `86400` |
| `BOOKINGS_RATE_LIMIT`, `BOOKINGS_RATE_WINDOW` | Public booking IP rate limit | `60` req / `3600` sec |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:3000,http://localhost:5173` |
| `SENTRY_DSN`, `PAGERDUTY_ROUTING_KEY`, `ENABLE_METRICS` | Error tracking, alerting & `/metrics/` | Disabled by default |
| `AWS_SECRETS_MANAGER_SECRET_ID` | Optional AWS Secrets Manager JSON secret | Empty |

---

## Background Jobs & Operations

- **Celery Beat Schedule** (`backend/settings/base.py`):
  - `dispatch-email-outbox` (every 60s): triggers `email_outbox.tasks.process_email_outbox`
  - `cleanup-idempotency-keys-daily` (00:00 UTC): deletes expired `IdempotencyKey` rows
  - `update-db-replication-lag` (every 60s): exports `pottershouse_db_replication_lag_seconds`
- **Database Backup / Restore**:
  - Backup script: `pottershouse/pottershouse-backend/ops/backup.sh` (`pg_dump` custom format with 14-day retention)
  - Restore guide: `pottershouse/pottershouse-backend/ops/restore.md`
- **End-to-End API Smoke Script**:
  ```powershell
  python pottershouse\pottershouse-backend\scripts\panel_backend_smoke.py `
    --base-url http://127.0.0.1:8000 `
    --admin-email admin@example.com `
    --admin-password YourPassword123!
  ```

---

## Testing & Quality Checks

### Backend (`pottershouse/pottershouse-backend`)
Requires PostgreSQL running (used by `btree_gist`, `tstzrange`, and `pg_advisory_xact_lock`).

```powershell
# Django test runner (all apps, including multi-threaded booking concurrency tests)
python manage.py test --settings=backend.settings.test

# Bookings app only
python manage.py test bookings --settings=backend.settings.test

# Pytest with coverage
pytest --cov=. --cov-report=term-missing
```

### Frontend (`pottershouse/frontend`)
```powershell
# TypeScript typecheck
npx tsc --noEmit

# Jest + React Testing Library unit tests
npm test

# Production build
npm run build

# Playwright end-to-end tests (installs Chromium on first run)
npm run test:e2e

# Lighthouse CI performance check
npm run test:lighthouse
```