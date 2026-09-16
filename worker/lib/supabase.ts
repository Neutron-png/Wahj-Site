import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../env';

/** Service-role client - server side BAS. By-override el RLS; kol use lazem
 *  yekoon 2ablo explicit permission checks fel Worker da. */
export function serviceClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'X-Client-Info': 'wahj-worker' } },
  });
}

/** Auth-scoped client by-esto3mlo lel verify el JWT beta3et el user 3an tareek Supabase Auth. */
export function userClient(env: Env, jwt: string): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}
