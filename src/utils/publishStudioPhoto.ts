import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { User } from '../types';
import { detectUploadDestination } from './mediaInspect';

export interface PublishedStudioPhotoResult {
  id: string;
  publicUrl: string;
}

/**
 * Uploads a single photo to the Supabase "shorts" bucket and inserts a
 * Community · Studio post row matching the existing ShortsView schema fallbacks.
 */
export async function publishStudioPhoto(
  file: File,
  currentUser: User,
  caption = ''
): Promise<PublishedStudioPhotoResult> {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }

  const { data: sessionRes, error: sessionErr } = await supabase.auth.getSession();
  const sessionUser = sessionRes?.session?.user;
  if (sessionErr || !sessionUser) {
    throw new Error('Your login session expired. Please sign in again.');
  }

  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeExt = /^[a-z0-9]+$/.test(fileExt) ? fileExt : 'jpg';
  const fileName = `creator_${sessionUser.id}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}.${safeExt}`;
  const filePath = `${sessionUser.id}/uploads/${fileName}`;

  const { error: storageErr } = await supabase.storage
    .from('shorts')
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type || 'image/jpeg',
    });

  if (storageErr) {
    throw new Error(`Storage upload error: ${storageErr.message}`);
  }

  const { data: pubData } = supabase.storage.from('shorts').getPublicUrl(filePath);
  const publicUrl = pubData?.publicUrl || '';
  if (!publicUrl) {
    throw new Error('Could not retrieve public URL from Supabase Storage bucket "shorts".');
  }

  const nowIso = new Date().toISOString();
  const autoDest = detectUploadDestination('image', null, 0);
  const cleanCaption = caption.trim();

  let { data: insertedPost, error: insertError } = await supabase
    .from('posts')
    .insert({
      user_id: sessionUser.id,
      profile_id: sessionUser.id,
      author_name: currentUser.name,
      author_username: currentUser.username,
      author_cover: currentUser.bannerUrl || '',
      author_bio: currentUser.bio || 'MomiCore Studio Creator',
      author_is_verified: Boolean(currentUser.isVerified),
      media_type: 'image',
      media_url: publicUrl,
      thumbnail_url: publicUrl,
      caption: cleanCaption,
      category: autoDest.category,
      duration_seconds: 0,
      likes_count: 0,
      created_at: nowIso,
    })
    .select('id')
    .single();

  if (insertError && /column|schema cache/i.test(insertError.message || '')) {
    const retryRes = await supabase
      .from('posts')
      .insert({
        user_id: sessionUser.id,
        media_type: 'image',
        media_url: publicUrl,
        thumbnail_url: publicUrl,
        caption: cleanCaption,
        category: autoDest.category,
        duration_seconds: 0,
        likes_count: 0,
        created_at: nowIso,
      })
      .select('id')
      .single();
    insertedPost = retryRes.data;
    insertError = retryRes.error;
  }

  if (insertError && /thumbnail_url/i.test(insertError.message || '')) {
    const retryNoThumb = await supabase
      .from('posts')
      .insert({
        user_id: sessionUser.id,
        media_type: 'image',
        media_url: publicUrl,
        caption: cleanCaption,
        category: autoDest.category,
        duration_seconds: 0,
        likes_count: 0,
        created_at: nowIso,
      })
      .select('id')
      .single();
    insertedPost = retryNoThumb.data;
    insertError = retryNoThumb.error;
  }

  if (insertError) {
    throw new Error(`Supabase insert failed: ${insertError.message}`);
  }
  if (!insertedPost?.id) {
    throw new Error('Supabase did not confirm the published photo.');
  }

  return {
    id: String(insertedPost.id),
    publicUrl,
  };
}
