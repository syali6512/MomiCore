import { PioneerRecord, PioneerVisibility, PioneersState } from '../types/pioneers';
import { ownerFetch } from '../lib/ownerAuth';

export const PIONEERS_SYNC_EVENT = 'momicore-pioneers-updated';
const PIONEERS_SYNC_KEY = 'momicore_pioneers_sync';

export function broadcastPioneersSync(): void {
  try {
    window.dispatchEvent(new CustomEvent(PIONEERS_SYNC_EVENT));
    localStorage.setItem(PIONEERS_SYNC_KEY, String(Date.now()));
  } catch {
    // Ignore storage/event issues
  }
}

export async function fetchPublicPioneers(): Promise<PioneersState> {
  const res = await fetch('/api/pioneers', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Could not load Pioneers right now.');
  }
  const data = await res.json();
  return {
    visibility: data?.visibility === 'public' ? 'public' : 'private',
    pioneers: Array.isArray(data?.pioneers) ? data.pioneers : [],
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
  };
}

export async function fetchAdminPioneers(): Promise<PioneersState> {
  const res = await ownerFetch('/api/admin/pioneers', { cache: 'no-store' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Owner authentication required.');
  }
  const data = await res.json();
  return {
    visibility: data?.visibility === 'public' ? 'public' : 'private',
    pioneers: Array.isArray(data?.pioneers) ? data.pioneers : [],
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
  };
}

export async function updatePioneersVisibility(
  visibility: PioneerVisibility
): Promise<PioneersState> {
  const res = await ownerFetch('/api/admin/pioneers/visibility', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visibility }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Could not update visibility.');
  }
  const data = await res.json();
  broadcastPioneersSync();
  return {
    visibility: data?.visibility === 'public' ? 'public' : 'private',
    pioneers: Array.isArray(data?.pioneers) ? data.pioneers : [],
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
  };
}

/**
 * Uploads the EXACT untouched original portrait file bytes to the server
 * with zero resizing, cropping, recompression, or filtering.
 */
export async function uploadPioneerPortraitRaw(file: File): Promise<string> {
  const rawType = (file.type || 'image/png').toLowerCase();
  const normalizedType = rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  const res = await ownerFetch('/api/admin/pioneers/upload', {
    method: 'POST',
    headers: { 'Content-Type': normalizedType },
    body: file,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Could not upload portrait image.');
  }
  const data = await res.json();
  if (typeof data?.imageUrl !== 'string' || !data.imageUrl) {
    throw new Error('Server did not return a valid portrait URL.');
  }
  return data.imageUrl;
}

export interface PioneerPayload {
  name: string;
  imageUrl: string;
  joinedAt: string;
  role?: string;
  handle?: string;
  note?: string;
}

export async function createPioneer(
  payload: PioneerPayload
): Promise<{ pioneer: PioneerRecord; state: PioneersState }> {
  const res = await ownerFetch('/api/admin/pioneers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Could not add pioneer.');
  }
  const data = await res.json();
  broadcastPioneersSync();
  return {
    pioneer: data.pioneer,
    state: {
      visibility: data?.visibility === 'public' ? 'public' : 'private',
      pioneers: Array.isArray(data?.pioneers) ? data.pioneers : [],
      updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    },
  };
}

export async function updatePioneer(
  id: string,
  payload: Partial<PioneerPayload>
): Promise<{ pioneer: PioneerRecord; state: PioneersState }> {
  const res = await ownerFetch(`/api/admin/pioneers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Could not update pioneer.');
  }
  const data = await res.json();
  broadcastPioneersSync();
  return {
    pioneer: data.pioneer,
    state: {
      visibility: data?.visibility === 'public' ? 'public' : 'private',
      pioneers: Array.isArray(data?.pioneers) ? data.pioneers : [],
      updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    },
  };
}

export async function deletePioneer(id: string): Promise<PioneersState> {
  const res = await ownerFetch(`/api/admin/pioneers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Could not remove pioneer.');
  }
  const data = await res.json();
  broadcastPioneersSync();
  return {
    visibility: data?.visibility === 'public' ? 'public' : 'private',
    pioneers: Array.isArray(data?.pioneers) ? data.pioneers : [],
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
  };
}
