import * as tus from 'tus-js-client';
import {
  supabase,
  supabaseClientKey,
  getSupabaseResumableEndpoint,
} from '../lib/supabase';
import { MAX_VIDEO_SIZE_BYTES, MAX_VIDEO_SIZE_LABEL } from '../utils/mediaInspect';

export interface ResumableUploadProgress {
  percent: number;
  bytesUploaded: number;
  bytesTotal: number;
  resumed: boolean;
  offlinePaused?: boolean;
  retrying?: boolean;
}

export interface ResumableUploadParams {
  bucketName: string;
  userId: string;
  file: File;
  contentType: string;
  accessToken: string;
  objectPathPrefix?: string;
  onProgress?: (info: ResumableUploadProgress) => void;
}

export interface ResumableUploadResult {
  objectPath: string;
  publicUrl: string;
  resumed: boolean;
}

const RESUMABLE_CHUNK_SIZE = 6 * 1024 * 1024; // Required 6MB chunk size for Supabase Storage TUS
const OBJECT_PATH_STORAGE_PREFIX = 'momicore_tus_path_';

function buildFileFingerprintKey(bucketName: string, userId: string, file: File): string {
  const safeName = (file.name || 'video').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${OBJECT_PATH_STORAGE_PREFIX}${bucketName}_${userId}_${safeName}_${file.size}_${file.lastModified}`;
}

function getStoredObjectPath(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setStoredObjectPath(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / iframe restrictions
  }
}

function clearStoredObjectPath(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

/**
 * Uploads a video file to Supabase Storage using the TUS resumable protocol
 * in 6MB chunks. Automatically resumes from the previous byte offset if
 * interrupted or retried (max 2GB). Returns ONLY the public URL for DB storage.
 */
export async function uploadVideoResumable(
  params: ResumableUploadParams
): Promise<ResumableUploadResult> {
  const {
    bucketName,
    userId,
    file,
    contentType,
    accessToken,
    objectPathPrefix = 'uploads/video',
    onProgress,
  } = params;

  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error(`Video exceeds the ${MAX_VIDEO_SIZE_LABEL} maximum size limit.`);
  }

  const fingerprintKey = buildFileFingerprintKey(bucketName, userId, file);
  const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';

  // Reuse the exact same objectPath when resuming the same file so chunks continue from the same offset
  let objectPath = getStoredObjectPath(fingerprintKey);
  if (!objectPath) {
    objectPath = `${objectPathPrefix}_${userId}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}.${ext}`;
    setStoredObjectPath(fingerprintKey, objectPath);
  }

  const endpoint = getSupabaseResumableEndpoint();

  return await new Promise<ResumableUploadResult>((resolve, reject) => {
    let didResume = false;
    let settled = false;
    let onlineHandler: (() => void) | null = null;
    let offlineHandler: (() => void) | null = null;

    const cleanupListeners = () => {
      if (onlineHandler) {
        window.removeEventListener('online', onlineHandler);
        onlineHandler = null;
      }
      if (offlineHandler) {
        window.removeEventListener('offline', offlineHandler);
        offlineHandler = null;
      }
    };

    const upload = new tus.Upload(file, {
      endpoint,
      // Keep retrying transient mobile-network failures for longer before exposing a manual Retry.
      // TUS resumes from the server-confirmed offset, so successful chunks are not resent.
      retryDelays: [0, 2000, 5000, 10000, 20000, 30000, 45000, 60000, 90000, 120000],
      headers: {
        authorization: `Bearer ${accessToken}`,
        apikey: supabaseClientKey,
        'x-upsert': 'true',
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: RESUMABLE_CHUNK_SIZE,
      metadata: {
        bucketName,
        objectName: objectPath!,
        contentType,
        cacheControl: '3600',
      },
      fingerprint: async (f: File) =>
        `momicore-${bucketName}-${userId}-${f.name}-${f.size}-${f.lastModified}-${objectPath}`,
      onProgress: (bytesUploaded, bytesTotal) => {
        const safeTotal = Math.max(1, bytesTotal || file.size);
        const percent = Math.min(99, Math.max(1, Math.round((bytesUploaded / safeTotal) * 100)));
        onProgress?.({
          percent,
          bytesUploaded,
          bytesTotal: safeTotal,
          resumed: didResume,
          offlinePaused: !navigator.onLine,
        });
      },
      onShouldRetry: (_err, _retryAttempt, _options) => {
        // Wait cleanly if internet disconnected instead of failing or restarting from 0
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          onProgress?.({
            percent: -1,
            bytesUploaded: -1,
            bytesTotal: file.size,
            resumed: didResume,
            offlinePaused: true,
          });
          return false;
        }
        onProgress?.({
          percent: -1,
          bytesUploaded: -1,
          bytesTotal: file.size,
          resumed: true,
          retrying: true,
        });
        return true;
      },
      onError: error => {
        if (settled) return;
        // If browser went offline, pause and wait for 'online' event to resume from exact same chunk
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          onProgress?.({
            percent: -1,
            bytesUploaded: -1,
            bytesTotal: file.size,
            resumed: true,
            offlinePaused: true,
          });
          if (!onlineHandler) {
            onlineHandler = () => {
              if (settled) return;
              didResume = true;
              onProgress?.({
                percent: -1,
                bytesUploaded: -1,
                bytesTotal: file.size,
                resumed: true,
                retrying: true,
              });
              upload.start();
            };
            window.addEventListener('online', onlineHandler, { once: true });
          }
          return;
        }

        settled = true;
        cleanupListeners();
        // Keep stored objectPath & TUS fingerprint intact so manual Retry resumes from the exact byte offset!
        const rawMsg = error?.message || 'Chunked video upload failed.';
        const status = (error as any)?.originalResponse?.getStatus?.();
        if (status === 413) {
          reject(
            new Error(
              `Server rejected video size (413). Check that your Supabase Storage bucket "shorts" allows up to ${MAX_VIDEO_SIZE_LABEL}.`
            )
          );
          return;
        }
        if (status === 415 && contentType !== 'application/octet-stream') {
          uploadVideoResumable({
            ...params,
            contentType: 'application/octet-stream',
          })
            .then(resolve)
            .catch(reject);
          return;
        }
        reject(new Error(`Resumable upload interrupted (${rawMsg}). Tap Retry to resume.`));
      },
      onSuccess: () => {
        if (settled) return;
        settled = true;
        cleanupListeners();
        clearStoredObjectPath(fingerprintKey);
        const { data: pubData } = supabase.storage.from(bucketName).getPublicUrl(objectPath!);
        const publicUrl = pubData?.publicUrl || '';
        if (!publicUrl) {
          reject(new Error('Upload finished but could not retrieve public video URL.'));
          return;
        }
        onProgress?.({
          percent: 100,
          bytesUploaded: file.size,
          bytesTotal: file.size,
          resumed: didResume,
        });
        resolve({
          objectPath: objectPath!,
          publicUrl,
          resumed: didResume,
        });
      },
    });

    offlineHandler = () => {
      if (settled) return;
      onProgress?.({
        percent: -1,
        bytesUploaded: -1,
        bytesTotal: file.size,
        resumed: true,
        offlinePaused: true,
      });
    };
    window.addEventListener('offline', offlineHandler);

    // Check for an existing partial upload and resume from the exact saved byte offset
    upload
      .findPreviousUploads()
      .then(previousUploads => {
        if (previousUploads.length > 0) {
          didResume = true;
          upload.resumeFromPreviousUpload(previousUploads[0]);
        }
        upload.start();
      })
      .catch(() => {
        upload.start();
      });
  });
}
