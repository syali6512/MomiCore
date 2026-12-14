import { supabase, isSupabaseConfigured } from './supabase';

export async function getOwnerAuthHeaders(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured) {
    return { 'X-Requested-With': 'MomiCoreOwner' };
  }
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      return {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'MomiCoreOwner',
      };
    }
  } catch {
    // Fall through without token; server will enforce 401
  }
  return { 'X-Requested-With': 'MomiCoreOwner' };
}

export async function ownerFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const authHeaders = await getOwnerAuthHeaders();
  const mergedHeaders = new Headers(init.headers);
  for (const [k, v] of Object.entries(authHeaders)) {
    mergedHeaders.set(k, v);
  }
  return fetch(input, {
    ...init,
    headers: mergedHeaders,
  });
}
