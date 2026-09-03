import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../env';

/** Service-role client - server side ONLY. Bypasses RLS; every use must be
 *  preceded by explicit permission checks in this Worker. */
export function serviceClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'X-Client-Info': 'wahj-worker' } },
  });
}

/** Auth-scoped client used to verify a user's JWT via Supabase Auth. */
export function userClient(env: Env, jwt: string): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}
