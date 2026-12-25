import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type EbookCategory = 'Stories' | 'Guides';

export interface EbookChapter {
  title: string;
  content: string;
}

export interface EbookItem {
  id: string;
  title: string;
  author: string;
  category: EbookCategory;
  summary: string;
  coverTone: 'maroon' | 'emerald' | 'midnight' | 'amber';
  coverUrl?: string;
  gutenbergId?: number;
  isPublicDomain?: boolean;
  chapters: EbookChapter[];
  /** Optional PDF data/public URL for uploaded PDF books */
  pdfUrl?: string;
  pdfName?: string;
  /** True for built-in starter books */
  isStarter?: boolean;
  /** True when created by the user */
  ownerId?: string;
  createdAt: string;
}

export interface PublicEbookSummary {
  id: number;
  title: string;
  author: string;
  summary: string;
  coverUrl: string;
  downloadCount: number;
  subjects: string[];
}

export const PUBLIC_EBOOK_TOPICS: Array<{ id: string; label: string }> = [
  { id: 'Popular', label: 'Popular' },
  { id: 'Fiction', label: 'Fiction' },
  { id: 'Adventure', label: 'Adventure' },
  { id: 'Mystery', label: 'Mystery' },
  { id: 'Science Fiction', label: 'Sci-Fi' },
  { id: 'Philosophy', label: 'Philosophy' },
  { id: 'History', label: 'History' },
  { id: 'Poetry', label: 'Poetry' },
];

export interface EbookProgress {
  chapterIndex: number;
  updatedAt: number;
}

const USER_BOOKS_STORAGE_KEY = 'momicore_user_ebooks_v1';
const PROGRESS_STORAGE_KEY = 'momicore_ebook_progress_v1';

export const STARTER_EBOOKS: EbookItem[] = [
  {
    id: 'starter-creator-handbook',
    title: 'Simple Creator Guide',
    author: 'MomiCore Team',
    category: 'Guides',
    summary: 'Short, clear steps to plan, shoot, and publish videos people finish watching.',
    coverTone: 'maroon',
    isStarter: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    chapters: [
      {
        title: 'Start With One Idea',
        content: `Every great short or story begins with one simple idea. Do not try to say five things in one clip. Pick one clear point that a friend could repeat in a single sentence.

Before you hit record, write down three short lines:
1. Hook: What makes someone pause in the first two seconds?
2. Middle: Show the moment, step, or twist without rushing.
3. End: Finish cleanly with a clear takeaway or question.

Simple beats complicated every single time.`,
      },
      {
        title: 'Light and Clear Sound',
        content: `Viewers will forgive a phone camera, but they quickly scroll past dim faces and muffled audio.

Face a window whenever you can. Natural daylight gives your skin warmth and keeps your background clean. If you use a green screen with Chroma Key, make sure the cloth behind you is evenly lit and step a little forward so green light does not bounce onto your shoulders.

Keep your phone steady, wipe the lens before recording, and stand close enough that your voice sounds warm and clear.`,
      },
      {
        title: 'Keep Posting Consistently',
        content: `Growth rarely comes from one lucky upload. It comes from showing up with honest work week after week.

Choose a schedule you can actually keep — even two good uploads a week is better than burning out after five days. Watch which clips hold attention, keep what works, and let go of what feels forced.

Your style becomes clear by making things, not by waiting for perfection.`,
      },
    ],
  },
  {
    id: 'starter-the-quiet-lantern',
    title: 'The Quiet Lantern',
    author: 'A. Kareem',
    category: 'Stories',
    summary: 'A short evening fable about a watchmaker, a lost key, and the kindness of small habits.',
    coverTone: 'emerald',
    isStarter: true,
    createdAt: '2026-01-02T00:00:00.000Z',
    chapters: [
      {
        title: 'The Corner Shop',
        content: `At the bend of Old Cedar Street stood a narrow shop with a single brass lantern hanging over the door. Inside, Yusuf repaired watches that other shops called hopeless.

He kept his desk neat: a soft cloth, three small drivers, and a tin box of springs collected over thirty years. Every evening at dusk he lit the lantern, even on nights when rain kept the street empty.

"Who are you lighting it for?" the baker once asked.

"For whoever walks past needing to see the step," Yusuf smiled.`,
      },
      {
        title: 'The Blue Envelope',
        content: `One Tuesday a young courier rushed in out of the wind. His bicycle chain had snapped, and tucked in his coat pocket was a damp blue envelope with no street number — only the name of a watchmaker.

He set the envelope on the cloth. Inside was a pocket watch wrapped in faded linen and a brief note: "My father said if this ever stopped, bring it back to the lantern."

Yusuf held the watch to the flame, smiled quietly, and began to work.`,
      },
      {
        title: 'Two Minutes Past Seven',
        content: `It took forty minutes and one tiny spring from the tin box. When the second hand jumped forward and gave a steady tick, the courier exhaled like he had been holding his breath the whole ride.

"How much do I owe you?" he asked.

Yusuf wiped the glass clean and closed the lid. "Just ride safe. And tell them the light is still on."

When the courier stepped outside, the rain had stopped, and the street glowed softly under the lantern.`,
      },
    ],
  },
  {
    id: 'starter-clean-editing-notes',
    title: 'Slow-Mo & Green Screen Basics',
    author: 'Studio Lab',
    category: 'Guides',
    summary: 'Practical tips for smooth slow-motion clips and crisp background removal on your phone.',
    coverTone: 'midnight',
    isStarter: true,
    createdAt: '2026-01-03T00:00:00.000Z',
    chapters: [
      {
        title: 'When to Use Slow-Mo',
        content: `Slow-motion works best when something actually moves — water splashing, a jacket turn, a jump, or a quiet reaction shot.

Use 0.75x for a gentle cinematic feel during talking or walking shots.
Use 0.5x for smooth motion that stays crisp and readable.
Save 0.25x for big impact moments lasting just a second or two.

Short slow-mo moments feel dramatic. Long slow-mo videos feel sleepy.`,
      },
      {
        title: 'Clean Chroma Key Edges',
        content: `To get sharp edges when replacing a background:
• Choose a solid green, blue, or clean black backdrop with few wrinkles.
• Use the Pick eyedropper tool right on the real backdrop color instead of guessing.
• Raise Tolerance slowly until the background disappears cleanly.
• Keep Edge Soft gentle so hair and hands look natural.
• Turn up Despill just enough to remove any colored glow around your outline.

Always test your clip for three seconds before hitting upload.`,
      },
    ],
  },
  {
    id: 'starter-focus-minutes',
    title: 'Ten Quiet Minutes',
    author: 'N. Farooq',
    category: 'Stories',
    summary: 'A calm reflection on slowing down, reading daily, and clearing mental clutter.',
    coverTone: 'amber',
    isStarter: true,
    createdAt: '2026-01-04T00:00:00.000Z',
    chapters: [
      {
        title: 'Before the Noise Begins',
        content: `Most days start in a hurry — alerts, messages, feeds, and lists competing before our feet even touch the floor.

Reading even two quiet pages before opening anything else changes the pace of the entire morning. Words on a calm page do not blink, shout, or rush you to the next tab. They simply wait.`,
      },
      {
        title: 'Small Pages Add Up',
        content: `You do not need two spare hours to finish a book. Ten minutes a day turns into a chapter every couple of evenings, and a dozen finished books by the end of the year.

Keep your library simple. Finish what helps you think clearly, bookmark what matters, and come back tomorrow.`,
      },
    ],
  },
];

/**
 * Splits plain text or Markdown into clean readable chapters.
 * Lines starting with "## " or "# " begin a new chapter automatically.
 */
export function parseTextIntoChapters(rawText: string, fallbackTitle = 'Chapter 1'): EbookChapter[] {
  const cleaned = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return [{ title: fallbackTitle, content: '' }];
  }

  const lines = cleaned.split('\n');
  const chapters: EbookChapter[] = [];
  let currentTitle = fallbackTitle;
  let buffer: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,2}\s+(.+)$/);
    if (headingMatch) {
      const text = buffer.join('\n').trim();
      if (text) {
        chapters.push({ title: currentTitle, content: text });
      }
      currentTitle = headingMatch[1].trim() || `Chapter ${chapters.length + 1}`;
      buffer = [];
    } else {
      buffer.push(line);
    }
  }

  const tail = buffer.join('\n').trim();
  if (tail) {
    chapters.push({ title: currentTitle, content: tail });
  }

  return chapters.length > 0 ? chapters : [{ title: fallbackTitle, content: cleaned }];
}

export function computeReadingPercent(chapterIndex: number, totalChapters: number): number {
  if (totalChapters <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalChapters - 1, chapterIndex));
  return Math.round(((clamped + 1) / totalChapters) * 100);
}

export function readUserEbooks(): EbookItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(USER_BOOKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUserEbooks(books: EbookItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(USER_BOOKS_STORAGE_KEY, JSON.stringify(books));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function readEbookProgressMap(): Record<string, EbookProgress> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveEbookProgress(bookId: string, chapterIndex: number): Record<string, EbookProgress> {
  const map = readEbookProgressMap();
  map[bookId] = { chapterIndex, updatedAt: Date.now() };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
  }
  return map;
}

export async function loadAllEbooks(): Promise<EbookItem[]> {
  const localUserBooks = readUserEbooks();
  let remoteBooks: EbookItem[] = [];

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('ebooks')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && Array.isArray(data)) {
        remoteBooks = data.map((row: any) => ({
          id: String(row.id),
          title: String(row.title || 'Untitled Book'),
          author: String(row.author || 'Unknown Author'),
          category: row.category === 'Stories' ? 'Stories' : 'Guides',
          summary: String(row.summary || ''),
          coverTone:
            row.cover_tone === 'emerald' ||
            row.cover_tone === 'midnight' ||
            row.cover_tone === 'amber'
              ? row.cover_tone
              : 'maroon',
          chapters: Array.isArray(row.chapters)
            ? row.chapters
            : parseTextIntoChapters(String(row.content || ''), 'Chapter 1'),
          pdfUrl: row.pdf_url ? String(row.pdf_url) : undefined,
          pdfName: row.pdf_name ? String(row.pdf_name) : undefined,
          ownerId: row.user_id ? String(row.user_id) : undefined,
          createdAt: String(row.created_at || new Date().toISOString()),
        }));
      }
    } catch {
      // Gracefully fall back to localStorage + starter books if table doesn't exist yet
    }
  }

  const seen = new Set<string>();
  const merged: EbookItem[] = [];
  for (const b of [...localUserBooks, ...remoteBooks, ...STARTER_EBOOKS]) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    merged.push(b);
  }
  return merged;
}

export async function createUserEbook(input: {
  title: string;
  author: string;
  category: EbookCategory;
  summary: string;
  coverTone: EbookItem['coverTone'];
  rawText?: string;
  pdfFile?: File | null;
  ownerId?: string;
}): Promise<EbookItem> {
  const id = `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const chapters = input.rawText
    ? parseTextIntoChapters(input.rawText, 'Chapter 1')
    : [];

  let pdfUrl: string | undefined;
  let pdfName: string | undefined;

  if (input.pdfFile) {
    pdfName = input.pdfFile.name;
    // Try uploading PDF to Supabase storage if signed in; otherwise store as local data URL for small PDFs
    if (isSupabaseConfigured && input.ownerId) {
      try {
        const ext = 'pdf';
        const path = `ebooks/${input.ownerId}_${Date.now()}.${ext}`;
        const { error } = await supabase.storage
          .from('shorts')
          .upload(path, input.pdfFile, {
            contentType: 'application/pdf',
            upsert: true,
          });
        if (!error) {
          const { data } = supabase.storage.from('shorts').getPublicUrl(path);
          if (data?.publicUrl) pdfUrl = data.publicUrl;
        }
      } catch {
        // Fallback below
      }
    }
    if (!pdfUrl) {
      if (input.pdfFile.size > 3.5 * 1024 * 1024) {
        throw new Error('Please choose a PDF smaller than 3.5 MB for local offline reading.');
      }
      pdfUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected PDF file.'));
        reader.readAsDataURL(input.pdfFile!);
      });
    }
  }

  const newBook: EbookItem = {
    id,
    title: input.title.trim(),
    author: input.author.trim() || 'MomiCore Reader',
    category: input.category,
    summary:
      input.summary.trim() ||
      (pdfName
        ? `PDF book (${pdfName})`
        : (chapters[0]?.content || '').slice(0, 110).replace(/\s+/g, ' ').trim()),
    coverTone: input.coverTone,
    chapters,
    pdfUrl,
    pdfName,
    ownerId: input.ownerId,
    createdAt: new Date().toISOString(),
  };

  // Persist locally immediately so the book always works right away
  const existing = readUserEbooks();
  writeUserEbooks([newBook, ...existing]);

  // Best-effort sync to Supabase `ebooks` table if present
  if (isSupabaseConfigured && input.ownerId) {
    try {
      await supabase.from('ebooks').insert({
        id: newBook.id,
        user_id: input.ownerId,
        title: newBook.title,
        author: newBook.author,
        category: newBook.category,
        summary: newBook.summary,
        cover_tone: newBook.coverTone,
        chapters: newBook.chapters,
        pdf_url: newBook.pdfUrl || null,
        pdf_name: newBook.pdfName || null,
        created_at: newBook.createdAt,
      });
    } catch {
      // Table optional; local copy is already saved
    }
  }

  return newBook;
}

export async function deleteUserEbook(bookId: string): Promise<void> {
  const next = readUserEbooks().filter(b => b.id !== bookId);
  writeUserEbooks(next);
  if (isSupabaseConfigured) {
    try {
      await supabase.from('ebooks').delete().eq('id', bookId);
    } catch {
      // Ignore if table doesn't exist
    }
  }
}

export function savePublicBookToShelf(book: EbookItem): void {
  const existing = readUserEbooks();
  if (existing.some(b => b.id === book.id)) return;
  // Save metadata + chapters if reasonably sized for localStorage (~1.2MB limit safety)
  const serializedLen = JSON.stringify(book.chapters).length;
  const record: EbookItem =
    serializedLen <= 1_000_000
      ? book
      : {
          ...book,
          chapters: [],
        };
  writeUserEbooks([record, ...existing]);
}

function pickToneForId(id: number): EbookItem['coverTone'] {
  const tones: EbookItem['coverTone'][] = ['maroon', 'emerald', 'midnight', 'amber'];
  return tones[Math.abs(id) % tones.length];
}

export async function fetchPublicEbooks(opts?: {
  search?: string;
  topic?: string;
  page?: number;
}): Promise<{ count: number; page: number; hasNext: boolean; books: PublicEbookSummary[] }> {
  const params = new URLSearchParams();
  if (opts?.search?.trim()) params.set('search', opts.search.trim());
  if (opts?.topic?.trim()) params.set('topic', opts.topic.trim());
  params.set('page', String(opts?.page || 1));

  const res = await fetch(`/api/ebooks/public?${params.toString()}`);
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not load free books right now.');
  }
  return {
    count: Number(payload.count || 0),
    page: Number(payload.page || 1),
    hasNext: Boolean(payload.hasNext),
    books: Array.isArray(payload.books) ? payload.books : [],
  };
}

export async function fetchPublicEbookFull(id: number): Promise<EbookItem> {
  const res = await fetch(`/api/ebooks/public/${encodeURIComponent(String(id))}`);
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not open this book right now.');
  }
  return {
    id: `gutenberg-${payload.id}`,
    gutenbergId: Number(payload.id),
    title: String(payload.title || 'Untitled Book'),
    author: String(payload.author || 'Unknown Author'),
    category: 'Stories',
    summary: String(payload.summary || ''),
    coverTone: pickToneForId(Number(payload.id)),
    coverUrl: payload.coverUrl ? String(payload.coverUrl) : undefined,
    isPublicDomain: true,
    chapters: Array.isArray(payload.chapters) ? payload.chapters : [],
    createdAt: new Date().toISOString(),
  };
}

// ── Public-Domain Free Audiobooks (LibriVox / Internet Archive) ──

export interface PublicAudiobookSummary {
  id: string;
  title: string;
  author: string;
  description: string;
  runtime: string;
  downloads: number;
  coverUrl: string;
}

export interface AudiobookTrack {
  number: number;
  title: string;
  duration: string;
  durationSec: number;
  url: string;
}

export interface PublicAudiobookFull {
  id: string;
  title: string;
  author: string;
  runtime: string;
  description: string;
  coverUrl: string;
  totalTracks: number;
  tracks: AudiobookTrack[];
}

export interface AudiobookProgress {
  trackIndex: number;
  positionSec: number;
  updatedAt: number;
}

export const AUDIOBOOK_TOPICS: Array<{ id: string; label: string }> = [
  { id: 'Popular', label: 'Popular' },
  { id: 'Fiction', label: 'Fiction' },
  { id: 'Mystery', label: 'Mystery' },
  { id: 'Adventure', label: 'Adventure' },
  { id: 'Science Fiction', label: 'Sci-Fi' },
  { id: 'Philosophy', label: 'Philosophy' },
  { id: 'History', label: 'History' },
  { id: 'Poetry', label: 'Poetry' },
];

const AUDIO_PROGRESS_KEY = 'momicore_audiobook_progress_v1';

export function readAudioProgressMap(): Record<string, AudiobookProgress> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(AUDIO_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAudioProgress(
  audiobookId: string,
  trackIndex: number,
  positionSec: number
): Record<string, AudiobookProgress> {
  const map = readAudioProgressMap();
  map[audiobookId] = {
    trackIndex: Math.max(0, trackIndex),
    positionSec: Math.max(0, Math.floor(positionSec)),
    updatedAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUDIO_PROGRESS_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
  }
  return map;
}

export async function fetchPublicAudiobooks(opts?: {
  search?: string;
  topic?: string;
  page?: number;
}): Promise<{
  count: number;
  page: number;
  hasNext: boolean;
  audiobooks: PublicAudiobookSummary[];
}> {
  const params = new URLSearchParams();
  if (opts?.search?.trim()) params.set('search', opts.search.trim());
  if (opts?.topic?.trim()) params.set('topic', opts.topic.trim());
  params.set('page', String(opts?.page || 1));

  const res = await fetch(`/api/audiobooks?${params.toString()}`);
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not load audiobooks right now.');
  }
  return {
    count: Number(payload.count || 0),
    page: Number(payload.page || 1),
    hasNext: Boolean(payload.hasNext),
    audiobooks: Array.isArray(payload.audiobooks) ? payload.audiobooks : [],
  };
}

export async function fetchPublicAudiobookFull(id: string): Promise<PublicAudiobookFull> {
  const res = await fetch(`/api/audiobooks/${encodeURIComponent(id)}`);
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    throw new Error(payload?.error || 'Could not open this audiobook right now.');
  }
  return {
    id: String(payload.id),
    title: String(payload.title || 'Untitled Audiobook'),
    author: String(payload.author || 'LibriVox Author'),
    runtime: String(payload.runtime || ''),
    description: String(payload.description || ''),
    coverUrl: String(payload.coverUrl || ''),
    totalTracks: Number(payload.totalTracks || 0),
    tracks: Array.isArray(payload.tracks) ? payload.tracks : [],
  };
}
