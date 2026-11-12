// Supabase client with the SERVICE key: it bypasses the privacy rules (RLS).
// Use it ONLY in the daily reminder job, which has no signed-in user.
// Never import this from a page or client component, and never expose the key.
import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
