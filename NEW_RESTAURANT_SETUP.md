# New Restaurant Setup Checklist (Separate Deployment)

Use this for each new restaurant/client. Do **not** reuse another client’s DB, secrets, Blob, VAPID, or Redis.

## 1) Create separate resources
- [ ] Create new managed Postgres DB (production). Save `DATABASE_URL`.
- [ ] Create new Vercel project (connect repo/fork).
- [ ] Create new Vercel Blob store/token (`BLOB_READ_WRITE_TOKEN`).
- [ ] Generate new VAPID keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
- [ ] Create new Upstash Redis DB (recommended) for rate limiting.
- [ ] Store all credentials in a password manager (owner recorded).

## 2) Configure Vercel (Production env vars)
Set in Vercel Project Settings → Environment Variables:
- [ ] `DATABASE_URL`
- [ ] `SESSION_SECRET` (unique, 32+ chars)
- [ ] `BLOB_READ_WRITE_TOKEN`
- [ ] `VAPID_PUBLIC_KEY`
- [ ] `VAPID_PRIVATE_KEY`
- [ ] `VAPID_SUBJECT` (e.g. `mailto:support@yourdomain.com`)
- [ ] `UPSTASH_REDIS_REST_URL` (recommended)
- [ ] `UPSTASH_REDIS_REST_TOKEN` (recommended)

Redeploy after saving env vars.

## 3) Deploy and initialize
- [ ] Deploy succeeds on Vercel.
- [ ] Run migrations against the client DB: `npx prisma migrate deploy`
- [ ] Create restaurant + owner account (seed/admin setup).
- [ ] Owner logs in and changes password.
- [ ] Set restaurant profile, categories, menu items, tables/QR codes.

## 4) Backups (mandatory)
- [ ] Enable DB automated backups/PITR (or minimum scheduled off-site `pg_dump`).
- [ ] Set backup schedule, retention, and responsible owner.
- [ ] Run a fresh backup: `npm run db:backup`
- [ ] Run restore drill on **staging** DB (never production):
  ```powershell
  $env:DATABASE_URL="postgresql://...STAGING_DB..."
  $env:CONFIRM_RESTORE="YES_RESTORE"
  npm run db:restore -- ".\backups\<backup-file>.dump"
  ```
- [ ] Verify restored staging: login, orders, expenses, reports.
- [ ] Confirm Vercel Blob/media backup plan.

## 5) Smoke + real-device UAT
- [ ] Health check: `GET /api/health` returns `ok:true, db:up`.
- [ ] Smoke test: `BASE_URL=https://<client-app> npm run test:smoke`
- [ ] Owner/manager/waiter/kitchen/cashier login tested.
- [ ] QR scan → order → kitchen/waiter/cashier flow tested.
- [ ] Live tracking, bell, push notifications tested on real device.
- [ ] Payment/receipt/refund/void tested.
- [ ] Expense add/delete, net profit, report export (all/classified), order history details tested.
- [ ] Image upload tested.

## 6) Handover
- [ ] Custom domain + HTTPS configured.
- [ ] Admin/owner credentials handed over securely.
- [ ] Share support contact, backup owner, and restore procedure.
- [ ] Record: Vercel project, DB, Blob, Redis, VAPID, domain, backup location.
