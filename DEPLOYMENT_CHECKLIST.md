# Production Deployment Checklist (RMS)

## Must-do before go-live (Vercel)

### Secrets & config
- [ ] Copy `.env.example` values into Vercel Project Settings (Production/Preview/Development as appropriate). Never commit `.env`.
- [ ] Set a strong `SESSION_SECRET` (>= 32 chars). Production startup/auth will fail if missing/weak.
- [ ] Set `DATABASE_URL` to a managed PostgreSQL instance with TLS (Vercel Postgres/Neon/Supabase).
- [ ] Set VAPID keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) for push notifications.
- [ ] Set `BLOB_READ_WRITE_TOKEN` for durable uploads (required on Vercel; local disk is ephemeral/disabled in production).
- [ ] Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for shared rate limiting (recommended on Vercel).

### Database & backup (mandatory)
- [ ] Run migrations with `prisma migrate deploy` as a controlled release step (not on every preview build).
- [ ] Take a fresh DB backup before every production migration/deploy.
- [ ] Configure automated daily (or more frequent) PostgreSQL backups with off-site encrypted storage (provider PITR/backups).
- [ ] Define retention policy (e.g. 30 daily + 12 monthly) and responsible owner.
- [ ] Perform and document a restore test on staging (not production) before go-live.
- [ ] Schedule off-site `pg_dump` backups (GitHub Actions/cron worker) in addition to provider backups.
- [ ] Back up uploaded media (Vercel Blob retention/policy).
- [ ] Store env/config secrets securely in a vault/password manager.
- [ ] Verify DB user permissions are least-privilege.

### Vercel deployment
- [ ] Confirm production env vars are set in Vercel (not only local `.env`).
- [ ] Confirm Vercel Blob is configured (`BLOB_READ_WRITE_TOKEN`) and image upload works.
- [ ] Confirm Upstash Redis is configured for rate limiting (or accept in-memory limitation).
- [ ] Validate SSE/realtime on Vercel plan limits; fallback polling works.
- [ ] Run `prisma migrate deploy` before promoting production traffic.

### Security
- [ ] Confirm HTTPS and secure cookies in production.
- [ ] Verify role + restaurant/tenant authorization on every API route and page.
- [ ] Verify protected routes (`/app`, `/account`, `/manager`, `/kitchen`, `/waiter`, `/cashier`) redirect unauthenticated users.
- [ ] Rate limit auth and public/mutating endpoints (shared store in production).
- [ ] Review upload limits/types and storage access.
- [ ] Run dependency audit (`npm audit`) and patch critical issues.
- [ ] Review CSP/CSRF needs for your deployment domain.

### Quality gates
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] `npm run test:smoke` against a running staging app (`BASE_URL=...`)

### Functional UAT (real devices)
- [ ] Owner/Manager/Kitchen/Waiter/Cashier login and role boundaries.
- [ ] QR menu -> customer order -> cashier/kitchen flow.
- [ ] Order status transitions, cancel/void/refund flows.
- [ ] Receipt totals/discount/tax/payment method.
- [ ] Table assignment, bell/call waiter, notifications/push.
- [ ] Multi-restaurant/branch isolation (no cross-tenant data access).

### Operations
- [ ] Health check monitored: `GET /api/health`.
- [ ] Error tracking/alerts configured (e.g. Sentry) and tested.
- [ ] Log access and incident/rollback runbook available.
- [ ] Staging and production environments separated (DB, secrets, blob, VAPID).
- [ ] Post-deploy smoke test completed.
