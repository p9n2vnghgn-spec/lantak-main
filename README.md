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

## Deploy on Vercel

Import the GitHub repository, then set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the project's Environment Variables. Do not add the service-role key to Vercel.
