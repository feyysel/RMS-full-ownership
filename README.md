# RMS (Restaurant Management System)

Multi-tenant restaurant management system built with Next.js (App Router), Prisma, and PostgreSQL.

## Features

- Role-based access: `OWNER`, `MANAGER`, `KITCHEN`, `WAITER`, `CASHIER`
- Customer QR table flow: browse menu, place order, call waiter, view order status
- Kitchen queue and order status updates
- Cashier/waiter order handling and receipts
- Menu/category/table/user management
- Notifications (in-app + web push) and realtime event stream (SSE)
- Image uploads (Vercel Blob in production, local `public/uploads` fallback in development)

## Tech stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Prisma 7 + PostgreSQL (`@prisma/adapter-pg`)
- Auth: signed JWT session cookie (`rms_session`, jose) + bcrypt password hashes
- Storage: Vercel Blob (optional locally)
- Push: Web Push (VAPID)

## Prerequisites

- Node.js 20+
- npm
- PostgreSQL database

## Environment setup

1. Copy `.env.example` to `.env`.
2. Set required values:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DB_NAME?sslmode=require
SESSION_SECRET=<long-random-secret-min-32-chars>
```

3. Optional but recommended (push notifications):

```env
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:admin@example.com
```

4. Optional for durable uploads in production/serverless:

```env
BLOB_READ_WRITE_TOKEN=...
```

5. Recommended for production rate limiting (shared across instances):

```env
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

Generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Generate VAPID keys:

```bash
npx web-push generate-vapid-keys
```

## Local development

```bash
npm install
npm run db:generate
npm run db:migrate
npm run db:seed   # optional: local/demo data
npm run dev
```

App runs at `http://localhost:3000`.

## Scripts

- `npm run dev` - start dev server
- `npm run build` - Prisma generate + Next.js build
- `npm run start` - start production server
- `npm run lint` - ESLint
- `npm run typecheck` - TypeScript type check
- `npm run check` - lint + typecheck
- `npm run test:smoke` - smoke test against a running app (`BASE_URL=...`)
- `npm run db:generate` - generate Prisma client
- `npm run db:migrate` - run Prisma migrations in development
- `npm run db:seed` - seed database
- `npm run db:setup` - migrate + seed
- `npm run db:backup` - create PostgreSQL backup (`pg_dump`)
- `npm run db:restore -- <file>` - restore PostgreSQL backup (requires `CONFIRM_RESTORE=YES_RESTORE`)

## Production deployment (Vercel)

### Vercel setup
- Deploy as a Next.js app (Node.js runtime). Set env vars in Vercel Project Settings for **Production** (and Preview/Development as needed).
- Required env vars: `DATABASE_URL`, `SESSION_SECRET`.
- Required for uploads on Vercel: `BLOB_READ_WRITE_TOKEN` (Vercel Blob). Local disk uploads are disabled in production.
- Recommended: `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` for shared rate limiting across serverless instances.
- Optional (push): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

### Database / migrations
- Use managed PostgreSQL (e.g. Vercel Postgres/Neon/Supabase) with TLS and automated backups/PITR.
- Run migrations with `prisma migrate deploy` as a controlled release step (not on every preview build).
- Recommended release flow: run `npm run db:generate && npx prisma migrate deploy && npm run build` in a controlled CI/release pipeline, or run migrations manually before promoting a deployment.
- Do not use `db push` in production.

### Vercel-specific notes
- **Uploads:** Vercel filesystem is ephemeral. Configure Vercel Blob (`BLOB_READ_WRITE_TOKEN`) or uploads will fail in production.
- **Rate limiting:** In-memory limits reset per instance/cold start. Use Upstash Redis for production enforcement.
- **Realtime/SSE:** `/api/events` uses streaming SSE; serverless duration limits may disconnect long-lived streams. The client includes fallback polling, but validate behavior under Vercel plan limits.
- **Backups:** Use DB provider automated backups/PITR as primary. Also schedule off-site `pg_dump` backups (GitHub Actions/cron worker) using secure `DATABASE_URL`. Test restores on staging.

## Data backup & restore (mandatory)

Backups are mandatory before go-live and must remain active after launch.

### What to back up
- **PostgreSQL database** (primary business data: users, restaurants, orders, receipts, menu, tables, notifications, audit/event logs).
- **Uploaded images**:
  - If using Vercel Blob: enable provider retention/backup policy.
  - If using local `public/uploads`: include uploads in server/file backups.
- **Environment/config secrets** (securely in a password manager/secret vault, not in git).

### Automated DB backups (script)
Requires PostgreSQL client tools (`pg_dump`, `psql`/`pg_restore`) installed and `DATABASE_URL` set.

```bash
# Custom-format backup (recommended)
npm run db:backup

# Plain SQL backup
# PowerShell: $env:BACKUP_FORMAT="plain"; npm run db:backup
# Bash: BACKUP_FORMAT=plain npm run db:backup
```

Backups are written to `./backups/` by default (git-ignored). Set `BACKUP_DIR` to a secure off-server path.

### Restore (tested procedure)
Restore to a staging/test database first. The restore script requires explicit confirmation.

```bash
# Custom dump restore
CONFIRM_RESTORE=YES_RESTORE npm run db:restore -- ./backups/rms-backup-<timestamp>.dump

# Plain SQL restore
CONFIRM_RESTORE=YES_RESTORE npm run db:restore -- ./backups/rms-backup-<timestamp>.sql
```

On PowerShell:
```powershell
$env:CONFIRM_RESTORE="YES_RESTORE"; npm run db:restore -- .\backups\rms-backup-<timestamp>.dump
```

### Production backup policy (required)
- Schedule automatic DB backups at least daily (or more frequently for active restaurants).
- Keep off-site/encrypted copies and define retention (e.g. 30 daily + 12 monthly).
- Run a restore test on staging before go-live and periodically after.
- Take a fresh backup before every production migration/deploy.
- Assign an owner for backup monitoring and restore responsibility.

## Operations runbook (baseline)

- **Health check:** `GET /api/health` returns `{ ok: true, db: "up" }` when the app and DB are reachable.
- **Login issues:** confirm user is active, phone/password are correct, and `SESSION_SECRET` is configured consistently across instances.
- **Realtime issues:** check `/api/events` auth/scope params, SSE connectivity, and fallback polling; inspect server logs.
- **Push issues:** confirm VAPID env vars, browser permission, subscription records, and HTTPS origin.
- **Upload issues:** confirm `BLOB_READ_WRITE_TOKEN` in production; local fallback writes to `public/uploads`.
- **DB issues:** check `DATABASE_URL`, connection limits/pooling, migration status, and restore from verified backups if needed.

## Security notes

- Session cookie is HTTP-only (`rms_session`) and signed with `SESSION_SECRET`.
- `src/proxy.ts` protects app routes (`/app`, `/account`, `/manager`, `/kitchen`, `/waiter`, `/cashier`) and validates session tokens.
- API routes must still enforce role + restaurant/tenant authorization server-side.
- Public customer endpoints are table-code based (QR flow); keep rate limiting and input validation enabled.
- In production, uploads require Vercel Blob configuration (no ephemeral local-disk fallback).

## CI

GitHub Actions workflow (`.github/workflows/ci.yml`) runs install, Prisma generate, lint, typecheck, and build on pushes/PRs.
