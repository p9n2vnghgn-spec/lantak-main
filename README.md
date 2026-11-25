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
