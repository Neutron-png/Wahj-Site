// typed client lel Worker API. kol response ya { success, data } ya
// { success: false, error: { code, message, details? } }.
// el import static hena 3amad — supabase.ts byt-import static men AuthContext
// w AppLayout w gher homa, fa el dynamic import hena kan byganer mafeesh
// chunk splitting w kan by-3mel warning fel build.
import { supabase } from './supabase';

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

export async function api<T = unknown>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json: { success: boolean; data?: T; error?: { code: string; message: string; details?: { path: string; message: string }[] } };
  try {
    json = await res.json();
  } catch {
    throw new ApiClientError(res.status, 'BAD_RESPONSE', 'The server returned an invalid response.');
  }
  if (!res.ok || !json.success) {
    throw new ApiClientError(res.status, json.error?.code ?? 'UNKNOWN', json.error?.message ?? 'Request failed.', json.error?.details);
  }
  return json.data as T;
}

async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export const get = <T = unknown>(path: string) => api<T>('GET', path);
export const post = <T = unknown>(path: string, body?: unknown) => api<T>('POST', path, body);
export const patch = <T = unknown>(path: string, body?: unknown) => api<T>('PATCH', path, body);
export const put = <T = unknown>(path: string, body?: unknown) => api<T>('PUT', path, body);
export const del = <T = unknown>(path: string) => api<T>('DELETE', path);
