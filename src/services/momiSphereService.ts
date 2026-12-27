import { AudiusTrack } from './audiusApi';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type SphereMediaKind = 'audiobook' | 'music';

export interface CreatorSphereItem {
  id: string;
  kind: SphereMediaKind;
  title: string;
  creatorName: string;
  description: string;
  genre: string;
  durationSeconds: number;
  coverUrl: string;
  mediaUrl: string;
  /** True if stored locally via IndexedDB blob */
  isLocalBlob?: boolean;
  ownerId?: string;
  ownerName?: string;
  createdAt: string;
}

const META_STORAGE_KEY = 'momicore_sphere_uploads_v1';
const IDB_NAME = 'momicore_sphere_media';
const IDB_STORE = 'blobs';

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putBlob(key: string, blob: Blob): Promise<boolean> {
  const db = await openBlobDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function getBlob(key: string): Promise<Blob | null> {
  const db = await openBlobDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function deleteBlob(key: string): Promise<void> {
  const db = await openBlobDb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readRawList(): CreatorSphereItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CreatorSphereItem[]) : [];
  } catch {
    return [];
  }
}

function writeRawList(items: CreatorSphereItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota warnings
  }
}

const activeObjectUrls = new Map<string, string>();

export async function loadCreatorSphereItems(kind?: SphereMediaKind): Promise<CreatorSphereItem[]> {
  const list = readRawList().filter(item => (!kind ? true : item.kind === kind));
  const resolved = await Promise.all(
    list.map(async item => {
      if (item.isLocalBlob && item.mediaUrl.startsWith('idb:')) {
        const cached = activeObjectUrls.get(item.id);
        if (cached) return { ...item, mediaUrl: cached };
        const blob = await getBlob(item.mediaUrl.slice(4));
        if (blob) {
          const objUrl = URL.createObjectURL(blob);
          activeObjectUrls.set(item.id, objUrl);
          return { ...item, mediaUrl: objUrl };
        }
      }
      return item;
    })
  );
  return resolved.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

function readAudioDuration(file: File): Promise<number> {
  return new Promise(resolve => {
    try {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(0);
      };
      audio.src = url;
    } catch {
      resolve(0);
    }
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read cover image.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadCreatorSphereMedia(params: {
  kind: SphereMediaKind;
  title: string;
  creatorName: string;
  description: string;
  genre: string;
  audioFile: File;
  coverFile?: File | null;
  ownerId?: string;
  ownerName?: string;
  onProgress?: (pct: number) => void;
}): Promise<CreatorSphereItem> {
  const { kind, title, creatorName, description, genre, audioFile, coverFile, ownerId, ownerName, onProgress } =
    params;

  if (!audioFile.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(audioFile.name)) {
    throw new Error('Please choose an audio file (MP3, M4A, WAV, or OGG).');
  }
  if (audioFile.size > 40 * 1024 * 1024) {
    throw new Error('Audio file must be under 40 MB.');
  }

  onProgress?.(15);
  const durationSeconds = await readAudioDuration(audioFile);
  const id = `sphere_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let coverUrl = '';
  if (coverFile && coverFile.type.startsWith('image/')) {
    if (coverFile.size <= 2.5 * 1024 * 1024) {
      coverUrl = await fileToDataUrl(coverFile);
    } else if (isSupabaseConfigured && ownerId) {
      const ext = (coverFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const coverPath = `sphere/covers/${ownerId}_${id}.${ext}`;
      const { error } = await supabase.storage.from('shorts').upload(coverPath, coverFile, {
        cacheControl: '3600',
        upsert: true,
        contentType: coverFile.type || 'image/jpeg',
      });
      if (!error) {
        const { data } = supabase.storage.from('shorts').getPublicUrl(coverPath);
        if (data?.publicUrl) coverUrl = data.publicUrl;
      }
    }
  }

  onProgress?.(45);

  let mediaUrl = '';
  let isLocalBlob = false;

  // Attempt cloud upload when signed into Supabase; fall back seamlessly to local IndexedDB
  if (isSupabaseConfigured && ownerId) {
    const ext = (audioFile.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
    const path = `sphere/${kind}/${ownerId}_${id}.${ext}`;
    const { error } = await supabase.storage.from('shorts').upload(path, audioFile, {
      cacheControl: '3600',
      upsert: true,
      contentType: audioFile.type || 'audio/mpeg',
    });
    if (!error) {
      const { data } = supabase.storage.from('shorts').getPublicUrl(path);
      if (data?.publicUrl) {
        mediaUrl = data.publicUrl;
      }
    }
  }

  if (!mediaUrl) {
    const ok = await putBlob(id, audioFile);
    if (!ok) {
      throw new Error('Could not save this audio file locally. Please try a smaller file.');
    }
    mediaUrl = `idb:${id}`;
    isLocalBlob = true;
  }

  onProgress?.(85);

  const storedItem: CreatorSphereItem = {
    id,
    kind,
    title: title.trim(),
    creatorName: creatorName.trim() || ownerName || 'Creator',
    description: description.trim(),
    genre: genre.trim() || (kind === 'audiobook' ? 'Story' : 'Original'),
    durationSeconds,
    coverUrl,
    mediaUrl,
    isLocalBlob,
    ownerId,
    ownerName,
    createdAt: new Date().toISOString(),
  };

  const existing = readRawList();
  writeRawList([storedItem, ...existing]);
  onProgress?.(100);

  if (isLocalBlob) {
    const objUrl = URL.createObjectURL(audioFile);
    activeObjectUrls.set(id, objUrl);
    return { ...storedItem, mediaUrl: objUrl };
  }
  return storedItem;
}

export async function deleteCreatorSphereItem(id: string): Promise<void> {
  const existing = readRawList();
  const target = existing.find(item => item.id === id);
  writeRawList(existing.filter(item => item.id !== id));
  if (target?.isLocalBlob) {
    const objUrl = activeObjectUrls.get(id);
    if (objUrl) {
      URL.revokeObjectURL(objUrl);
      activeObjectUrls.delete(id);
    }
    await deleteBlob(id);
  }
}

export function creatorItemToTrack(item: CreatorSphereItem): AudiusTrack {
  return {
    id: item.id,
    title: item.title,
    artistName: item.creatorName,
    artistHandle: item.kind === 'audiobook' ? 'audiobook' : 'creator',
    genre: item.genre,
    durationSeconds: item.durationSeconds,
    playCount: 0,
    coverUrl: item.coverUrl,
    streamUrl: item.mediaUrl,
  };
}
