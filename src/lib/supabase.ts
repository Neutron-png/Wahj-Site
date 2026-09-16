import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

/** true lama el Supabase credentials el 7a2e2iya mawgooda (el placeholder values
 *  by-est5demo-ha fel checkouts el gedida 3ashan el app ye-boot lel preview). */
export const isSupabaseConfigured =
  !!url &&
  !!publishableKey &&
  !url.includes('placeholder') &&
  !publishableKey.includes('placeholder');

if (!isSupabaseConfigured) {
  console.warn(
    '[WAHJ] Supabase is not configured. Auth and data features are disabled in this preview.\n' +
      'Fill VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY in .env.local (see .env.example).',
  );
}

export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  publishableKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: isSupabaseConfigured,
      detectSessionInUrl: isSupabaseConfigured,
    },
  },
);
