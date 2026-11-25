'use client';
import { createBrowserClient } from '@supabase/ssr';

/** Browser client for uploads to the private `proofs` bucket. Uses the anon key + the admin's session. */
export const supabaseBrowser = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
