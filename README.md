# Lantak — dashboard admin

Next.js 16 (App Router) + Supabase, deployed on Vercel. Admin-only: every order is entered by an admin.
The original HTML prototype lives in `prototype/` as the visual reference.

## Run locally

```bash
npm install
npm run dev
```

Without Supabase keys the app runs in **demo mode** with invented sample data; nothing is saved.

## Connect Supabase

1. Create a Supabase project. In the SQL Editor, run `supabase/migrations/0001_init.sql`.
2. Copy `.env.example` to `.env.local` and fill in the project URL and anon key (Project Settings → API).
3. Create the first user under Authentication → Users, then give them the admin role in the SQL Editor:
   `update public.profiles set role = 'admin' where email = 'you@example.com';`
4. Optional sample data: add `SUPABASE_SERVICE_ROLE_KEY` to `.env.local` and run `npm run seed` (refuses to run when orders already exist).

## Deploy on Vercel (development test)

1. Vercel → Add New → Project → import `lantak-main` from GitHub (grant the Vercel GitHub app access to this private repo).
2. Before the first deploy, open Settings → Environment Variables and add, for **Preview** and **Production**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key)

   Never add `SUPABASE_SERVICE_ROLE_KEY` to Vercel. The build fails on purpose when the two keys are missing, so the app can never go live in demo mode.
3. Test builds: every push to `nextjs-supabase` gets its own Preview URL (Deployments tab). Production follows `main`; merge only after testing.
4. Sign in with an admin account (`profiles.role = 'admin'`). Other accounts see "Akses ditolak".
5. Optional hardening in Supabase: Authentication → Sign In / Providers → Password → turn on leaked password protection.

## Checks

```bash
npm run lint
npm run typecheck
npm test
```

`npm test` runs the unit tests (WhatsApp and recap parsers, screenshot reading, split payments, balances, tariffs, tax)
and the database tests in `supabase/tests/`: every migration is applied to an in-memory Postgres (PGlite) and the
cash triggers, split payments, shipping paid by the customer and admin-only access are checked. No Supabase account needed.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, tests and a build on every push and pull request.

## Errors in production

Server render errors, failed saves and browser errors are written to the `app_errors` table (migration 0008),
in this project's own database, as the signed-in admin. Admins see the newest under Pengaturan → Catatan error.
Rows older than 90 days are removed automatically.

## Backup database

`.github/workflows/backup.yml` dumps schema `public` every night at 01:00 WIB, encrypts it with GPG and keeps it
30 days as an artifact of the workflow run (Actions → Backup database → a run → Artifacts).

Setup (once), under GitHub → Settings → Secrets and variables → Actions → New repository secret:
- `SUPABASE_DB_URL`: Supabase → Connect → **Session pooler** connection string, with the database password filled in
  (reset it under Database → Settings if unknown; the app itself does not use it).
- `BACKUP_PASSPHRASE`: a long passphrase. Keep a copy outside GitHub: a backup cannot be opened without it.

Then run it once by hand: Actions → Backup database → Run workflow.

Restore (needs `gpg` and PostgreSQL 17 client tools):

```bash
gpg --decrypt lantak-YYYY-MM-DD.dump.gpg > lantak.dump
pg_restore --list lantak.dump | head                                  # look inside first
pg_restore --data-only --table=orders lantak.dump > orders.sql        # or take out one table as SQL
pg_restore --clean --if-exists --no-owner --dbname "$SUPABASE_DB_URL" lantak.dump   # replaces everything in public
```

The last command overwrites the live data with the backup: use it only to recover from data loss, after making a fresh backup.
Not included: login accounts (Supabase Auth) and the proof photos in Storage.
