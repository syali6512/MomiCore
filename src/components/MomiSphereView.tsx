import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '../types';
import { MomiThemeMode } from '../lib/theme';
import { ThemeMenuButton } from './ThemeMenuButton';
import { MomiLogo } from './MomiLogo';
import { AudiobookPlayerView } from './AudiobookPlayerModal';
import {
  AUDIOBOOK_TOPICS,
  EbookCategory,
  EbookItem,
  PUBLIC_EBOOK_TOPICS,
  PublicAudiobookFull,
  PublicAudiobookSummary,
  PublicEbookSummary,
  createUserEbook,
  deleteUserEbook,
  fetchPublicAudiobookFull,
  fetchPublicAudiobooks,
  fetchPublicEbookFull,
  fetchPublicEbooks,
  loadAllEbooks,
  readAudioProgressMap,
  readEbookProgressMap,
  saveEbookProgress,
  savePublicBookToShelf,
} from '../services/ebooksService';
import {
  AudiusTrack,
  fetchTrendingAudiusTracks,
  formatTrackDuration,
  searchAudiusTracks,
} from '../services/audiusApi';
import {
  CreatorSphereItem,
  SphereMediaKind,
  creatorItemToTrack,
  deleteCreatorSphereItem,
  loadCreatorSphereItems,
  uploadCreatorSphereMedia,
} from '../services/momiSphereService';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Headphones,
  Loader2,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  UploadCloud,
  Volume2,
  X,
} from 'lucide-react';

export type MomiSphereTab = 'ebooks' | 'audiobooks' | 'music';

interface MomiSphereViewProps {
  currentUser: User | null;
  initialTab?: MomiSphereTab;
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  currentTrack: AudiusTrack | null;
  isPlaying: boolean;
  onPlayTrack: (track: AudiusTrack, playlist: AudiusTrack[]) => void;
  onBackHome: () => void;
}

const COVER_TONE_CLASSES: Record<EbookItem['coverTone'], string> = {
  maroon: 'bg-[linear-gradient(155deg,#BA1D2F_0%,#7B0D1B_100%)]',
  emerald: 'bg-[linear-gradient(155deg,#0B6E4F_0%,#05402E_100%)]',
  midnight: 'bg-[linear-gradient(155deg,#2A3D66_0%,#141F36_100%)]',
  amber: 'bg-[linear-gradient(155deg,#D68907_0%,#8F5600_100%)]',
};

type ReaderTheme = 'light' | 'sepia' | 'dark';
const READER_STYLES: Record<ReaderTheme, { page: string; text: string; muted: string; border: string }> = {
  light: {
    page: 'bg-[#FFFDFB]',
    text: 'text-[#1E1B18]',
    muted: 'text-[#6A5E54]',
    border: 'border-[#E9DDD2]',
  },
  sepia: {
    page: 'bg-[#F4EAD5]',
    text: 'text-[#2C1F14]',
    muted: 'text-[#6C5742]',
    border: 'border-[#CBB492]',
  },
  dark: {
    page: 'bg-[#181214]',
    text: 'text-[#F6F1EC]',
    muted: 'text-[#C2B3A6]',
    border: 'border-[#3A2B2E]',
  },
};

const TAB_ITEMS: Array<{ id: MomiSphereTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'ebooks', label: 'Ebooks', icon: BookOpen },
  { id: 'audiobooks', label: 'Audiobooks', icon: Headphones },
  { id: 'music', label: 'Music', icon: Music },
];

export const MomiSphereView: React.FC<MomiSphereViewProps> = ({
  currentUser,
  initialTab = 'ebooks',
  themeMode,
  onSelectTheme,
  onCycleTheme,
  currentTrack,
  isPlaying,
  onPlayTrack,
  onBackHome,
}) => {
  const [activeTab, setActiveTab] = useState<MomiSphereTab>(initialTab);
  const [toast, setToast] = useState('');

  // Ebooks state (Gutenberg royalty-free + Creator/My Shelf)
  const [ebookScope, setEbookScope] = useState<'all' | 'uploads'>('all');
  const [ebookTopic, setEbookTopic] = useState('Popular');
  const [ebookQuery, setEbookQuery] = useState('');
  const [publicBooks, setPublicBooks] = useState<PublicEbookSummary[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [booksError, setBooksError] = useState('');
  const [shelfBooks, setShelfBooks] = useState<EbookItem[]>([]);
  const [ebookProgressMap, setEbookProgressMap] = useState(() => readEbookProgressMap());

  // Built-in Ebook Reader state
  const [activeBook, setActiveBook] = useState<EbookItem | null>(null);
  const [openingBookId, setOpeningBookId] = useState<string | number | null>(null);
  const [chapterIdx, setChapterIdx] = useState(0);
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>('sepia');
  const [fontSize, setFontSize] = useState(17);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Audiobooks state (LibriVox royalty-free + Creator Audiobook Uploads)
  const [audioTopic, setAudioTopic] = useState('Popular');
  const [audioQuery, setAudioQuery] = useState('');
  const [publicAudiobooks, setPublicAudiobooks] = useState<PublicAudiobookSummary[]>([]);
  const [loadingAudiobooks, setLoadingAudiobooks] = useState(false);
  const [audiobooksError, setAudiobooksError] = useState('');
  const [activeAudiobook, setActiveAudiobook] = useState<PublicAudiobookFull | null>(null);
  const [openingAudiobookId, setOpeningAudiobookId] = useState<string | null>(null);
  const [audioProgressMap, setAudioProgressMap] = useState(() => readAudioProgressMap());
  const [creatorAudiobooks, setCreatorAudiobooks] = useState<CreatorSphereItem[]>([]);

  // Music state (Audius royalty-free + Creator Music Uploads)
  const [musicQuery, setMusicQuery] = useState('');
  const [musicTracks, setMusicTracks] = useState<AudiusTrack[]>([]);
  const [loadingMusic, setLoadingMusic] = useState(false);
  const [musicError, setMusicError] = useState('');
  const [creatorMusic, setCreatorMusic] = useState<CreatorSphereItem[]>([]);
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});

  // Unified Upload Modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadKind, setUploadKind] = useState<'ebook' | SphereMediaKind>('ebook');
  const [upTitle, setUpTitle] = useState('');
  const [upCreator, setUpCreator] = useState('');
  const [upGenre, setUpGenre] = useState('');
  const [upSummary, setUpSummary] = useState('');
  const [upBodyText, setUpBodyText] = useState('');
  const [upCategory, setUpCategory] = useState<EbookCategory>('Stories');
  const [upTone, setUpTone] = useState<EbookItem['coverTone']>('maroon');
  const [upPdfFile, setUpPdfFile] = useState<File | null>(null);
  const [upAudioFile, setUpAudioFile] = useState<File | null>(null);
  const [upCoverFile, setUpCoverFile] = useState<File | null>(null);
  const [upProgress, setUpProgress] = useState(0);
  const [upBusy, setUpBusy] = useState(false);
  const [upError, setUpError] = useState('');

  const loadedAudioRef = useRef(false);
  const loadedMusicRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2800);
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Escape closes modals / reader cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (uploadOpen && !upBusy) setUploadOpen(false);
      else if (activeBook) {
        stopSpeech();
        setActiveBook(null);
      } else if (activeAudiobook) {
        setActiveAudiobook(null);
        setAudioProgressMap(readAudioProgressMap());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [uploadOpen, upBusy, activeBook, activeAudiobook]);

  // Load creator shelf & uploaded audio/music on mount
  const refreshCreatorLibrary = useCallback(async () => {
    const [books, abooks, tracks] = await Promise.all([
      loadAllEbooks().catch(() => []),
      loadCreatorSphereItems('audiobook').catch(() => []),
      loadCreatorSphereItems('music').catch(() => []),
    ]);
    setShelfBooks(books);
    setCreatorAudiobooks(abooks);
    setCreatorMusic(tracks);
  }, []);

  useEffect(() => {
    void refreshCreatorLibrary();
  }, [refreshCreatorLibrary]);

  // Load public ebooks
  const loadPublicBooks = useCallback(async (topic: string, q: string) => {
    setLoadingBooks(true);
    setBooksError('');
    try {
      const res = await fetchPublicEbooks({
        topic: topic === 'Popular' ? '' : topic,
        search: q.trim(),
        page: 1,
      });
      setPublicBooks(res.books || []);
    } catch (err: any) {
      setBooksError(err?.message || 'Could not load royalty-free ebooks right now.');
      setPublicBooks([]);
    } finally {
      setLoadingBooks(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicBooks(ebookTopic, '');
  }, [loadPublicBooks, ebookTopic]);

  // Load public audiobooks lazily when tab opens or topic changes
  const loadPublicAudiobooksList = useCallback(async (topic: string, q: string) => {
    setLoadingAudiobooks(true);
    setAudiobooksError('');
    try {
      const res = await fetchPublicAudiobooks({
        topic: topic === 'Popular' ? '' : topic,
        search: q.trim(),
        page: 1,
      });
      setPublicAudiobooks(res.audiobooks || []);
    } catch (err: any) {
      setAudiobooksError(err?.message || 'Could not reach the audiobook catalog right now.');
      setPublicAudiobooks([]);
    } finally {
      setLoadingAudiobooks(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'audiobooks' && !loadedAudioRef.current) {
      loadedAudioRef.current = true;
      void loadPublicAudiobooksList(audioTopic, '');
    }
  }, [activeTab, audioTopic, loadPublicAudiobooksList]);

  // Load trending Audius music lazily when tab opens
  const loadTrendingMusic = useCallback(async (q = '') => {
    setLoadingMusic(true);
    setMusicError('');
    try {
      const list = q.trim()
        ? await searchAudiusTracks(q.trim())
        : await fetchTrendingAudiusTracks(24);
      setMusicTracks(list);
    } catch (err: any) {
      setMusicError(err?.message || 'Could not load music right now.');
      setMusicTracks([]);
    } finally {
      setLoadingMusic(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'music' && !loadedMusicRef.current) {
      loadedMusicRef.current = true;
      void loadTrendingMusic('');
    }
  }, [activeTab, loadTrendingMusic]);

  // Text-to-Speech read aloud helper for ebooks
  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  useEffect(() => () => stopSpeech(), []);

  const toggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Read aloud is not supported on this browser.');
      return;
    }
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    const text = activeBook?.chapters[chapterIdx]?.content || '';
    if (!text) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text.slice(0, 4500));
    utt.onend = () => setIsSpeaking(false);
    utt.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utt);
  };

  const openShelfBook = (book: EbookItem) => {
    stopSpeech();
    const saved = ebookProgressMap[book.id];
    const startIdx = saved ? Math.max(0, Math.min(saved.chapterIndex, Math.max(0, book.chapters.length - 1))) : 0;
    setActiveBook(book);
    setChapterIdx(startIdx);
  };

  const openPublicBook = async (summary: PublicEbookSummary) => {
    setOpeningBookId(summary.id);
    try {
      const full = await fetchPublicEbookFull(summary.id);
      savePublicBookToShelf(full);
      setShelfBooks(prev => [full, ...prev.filter(b => b.id !== full.id)]);
      openShelfBook(full);
    } catch (err: any) {
      showToast(err?.message || 'Could not open this book right now.');
    } finally {
      setOpeningBookId(null);
    }
  };

  const openPublicAudiobook = async (summary: PublicAudiobookSummary) => {
    setOpeningAudiobookId(summary.id);
    try {
      const full = await fetchPublicAudiobookFull(summary.id);
      setActiveAudiobook(full);
    } catch (err: any) {
      showToast(err?.message || 'Could not load audiobook chapters.');
    } finally {
      setOpeningAudiobookId(null);
    }
  };

  const openUploadModal = (kind?: 'ebook' | SphereMediaKind) => {
    const defaultKind: 'ebook' | SphereMediaKind =
      kind || (activeTab === 'ebooks' ? 'ebook' : activeTab === 'audiobooks' ? 'audiobook' : 'music');
    setUploadKind(defaultKind);
    setUpTitle('');
    setUpCreator(currentUser?.name || '');
    setUpGenre('');
    setUpSummary('');
    setUpBodyText('');
    setUpPdfFile(null);
    setUpAudioFile(null);
    setUpCoverFile(null);
    setUpProgress(0);
    setUpError('');
    setUploadOpen(true);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpError('');
    if (!upTitle.trim()) {
      setUpError('Please enter a title.');
      return;
    }

    setUpBusy(true);
    try {
      if (uploadKind === 'ebook') {
        if (!upPdfFile && !upBodyText.trim()) {
          setUpError('Attach a PDF file or write at least one chapter.');
          setUpBusy(false);
          return;
        }
        const created = await createUserEbook({
          title: upTitle,
          author: upCreator || currentUser?.name || 'Creator',
          category: upCategory,
          summary: upSummary,
          coverTone: upTone,
          rawText: upBodyText,
          pdfFile: upPdfFile,
          ownerId: currentUser?.id,
        });
        setShelfBooks(prev => [created, ...prev.filter(b => b.id !== created.id)]);
        setActiveTab('ebooks');
        setEbookScope('uploads');
        setUploadOpen(false);
        showToast('Ebook published to MomiSphere');
      } else {
        if (!upAudioFile) {
          setUpError('Please choose an audio file (MP3, M4A, WAV, or OGG).');
          setUpBusy(false);
          return;
        }
        const item = await uploadCreatorSphereMedia({
          kind: uploadKind,
          title: upTitle,
          creatorName: upCreator || currentUser?.name || 'Creator',
          description: upSummary,
          genre: upGenre || (uploadKind === 'audiobook' ? 'Audiobook' : 'Original'),
          audioFile: upAudioFile,
          coverFile: upCoverFile,
          ownerId: currentUser?.id,
          ownerName: currentUser?.name,
          onProgress: pct => setUpProgress(pct),
        });
        if (uploadKind === 'audiobook') {
          setCreatorAudiobooks(prev => [item, ...prev]);
          setActiveTab('audiobooks');
          showToast('Audiobook published to MomiSphere');
        } else {
          setCreatorMusic(prev => [item, ...prev]);
          setActiveTab('music');
          showToast('Track published to MomiSphere');
        }
        setUploadOpen(false);
      }
    } catch (err: any) {
      setUpError(err?.message || 'Upload failed. Please try again.');
    } finally {
      setUpBusy(false);
    }
  };

  const creatorMusicTracks = useMemo(() => creatorMusic.map(creatorItemToTrack), [creatorMusic]);
  const creatorAudioTracks = useMemo(() => creatorAudiobooks.map(creatorItemToTrack), [creatorAudiobooks]);

  // If reading a full ebook, render the focused reader view
  if (activeBook) {
    const rStyle = READER_STYLES[readerTheme];
    const chapters = activeBook.chapters || [];
    const currentChapter = chapters[chapterIdx];
    return (
      <div className={`min-h-[100dvh] w-full ${rStyle.page} ${rStyle.text} flex flex-col`}>
        <header className={`sticky top-0 z-20 px-4 h-16 flex items-center justify-between gap-2 border-b ${rStyle.border} ${rStyle.page}/95 backdrop-blur-md`}>
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              setActiveBook(null);
            }}
            className="min-h-[40px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <p className="font-display text-sm sm:text-base font-bold truncate max-w-[45%]">
            {activeBook.title}
          </p>

          <div className="flex items-center gap-1.5 shrink-0">
            {!activeBook.pdfUrl && (
              <button
                type="button"
                onClick={toggleReadAloud}
                aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                  isSpeaking
                    ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                    : 'bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200]'
                }`}
              >
                {isSpeaking ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-4 h-4" />}
                <span className="hidden sm:inline">{isSpeaking ? 'Stop' : 'Listen'}</span>
              </button>
            )}
          </div>
        </header>

        {activeBook.pdfUrl ? (
          <div className="flex-1 p-3 sm:p-6 max-w-4xl mx-auto w-full">
            <iframe
              src={activeBook.pdfUrl}
              title={activeBook.title}
              className="w-full h-[78dvh] rounded-2xl border border-[#E9DDD2] bg-white"
            />
          </div>
        ) : (
          <main className="flex-1 max-w-2xl mx-auto w-full px-5 py-6 space-y-6 pb-28">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-current/10">
              <div className="flex items-center gap-1.5">
                {(['light', 'sepia', 'dark'] as ReaderTheme[]).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setReaderTheme(t)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold capitalize border transition ${
                      readerTheme === t
                        ? 'bg-[#BA1D2F] text-white border-[#7B0D1B]'
                        : 'border-current/20 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFontSize(s => Math.max(13, s - 2))}
                  aria-label="Decrease text size"
                  className="w-8 h-8 rounded-lg border border-current/20 flex items-center justify-center"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tabular text-xs w-8 text-center">{fontSize}</span>
                <button
                  type="button"
                  onClick={() => setFontSize(s => Math.min(26, s + 2))}
                  aria-label="Increase text size"
                  className="w-8 h-8 rounded-lg border border-current/20 flex items-center justify-center"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {currentChapter ? (
              <article className="space-y-4">
                <p className={`font-label text-[11px] font-semibold uppercase tracking-[0.14em] ${rStyle.muted}`}>
                  Chapter {chapterIdx + 1} of {chapters.length}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-balance">
                  {currentChapter.title}
                </h1>
                <div
                  style={{ fontSize: `${fontSize}px` }}
                  className="leading-[1.78] whitespace-pre-line font-normal"
                >
                  {currentChapter.content}
                </div>
              </article>
            ) : (
              <p className={`text-sm ${rStyle.muted}`}>No readable chapters found for this book.</p>
            )}

            {chapters.length > 1 && (
              <div className="flex items-center justify-between gap-3 pt-6 border-t border-current/10">
                <button
                  type="button"
                  disabled={chapterIdx <= 0}
                  onClick={() => {
                    stopSpeech();
                    const next = Math.max(0, chapterIdx - 1);
                    setChapterIdx(next);
                    setEbookProgressMap(saveEbookProgress(activeBook.id, next));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={chapterIdx >= chapters.length - 1}
                  onClick={() => {
                    stopSpeech();
                    const next = Math.min(chapters.length - 1, chapterIdx + 1);
                    setChapterIdx(next);
                    setEbookProgressMap(saveEbookProgress(activeBook.id, next));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </main>
        )}
      </div>
    );
  }

  // If listening to a LibriVox multi-chapter audiobook
  if (activeAudiobook) {
    const saved = audioProgressMap[activeAudiobook.id];
    return (
      <AudiobookPlayerView
        book={activeAudiobook}
        initialProgress={saved}
        onProgressChange={nextMap => setAudioProgressMap(nextMap)}
        onClose={() => {
          setActiveAudiobook(null);
          setAudioProgressMap(readAudioProgressMap());
        }}
      />
    );
  }

  return (
    <div className={`min-h-[100dvh] w-full momi-shell ${currentTrack ? 'pb-44' : 'pb-28'}`}>
      {/* Top Bar */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b momi-border px-4 sm:px-6 h-16 flex items-center">
        <div className="max-w-5xl mx-auto w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back home"
              className="mc-btn-raised w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-[#1E1B18]" />
            </button>
            <MomiLogo size={28} />
            <span className="font-display text-xl font-bold tracking-tight momi-text truncate">
              MomiSphere<span className="text-[#BA1D2F]">.</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
              compactOnXs
            />
            <button
              type="button"
              onClick={() => openUploadModal()}
              className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] active:shadow-[0_1px_0_#53060F] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Upload</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-6">
        {/* Hero Intro + 3-Way MomiSphere Segmented Switcher */}
        <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="font-label text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BA1D2F]">
                Read · Listen · Discover
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold momi-text leading-tight text-balance">
                Ebooks, audiobooks, and music in one place.
              </h1>
              <p className="text-xs sm:text-sm momi-muted max-w-xl">
                Explore royalty-free classics and trending audio, or share your own books, narrations, and tracks.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="MomiSphere sections"
            className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[#F6F1EC] border border-[#E9DDD2]"
          >
            {TAB_ITEMS.map(tab => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] px-2 sm:px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:translate-y-[2px] ${
                    active
                      ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                      : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* TAB 1: EBOOKS */}
        {activeTab === 'ebooks' && (
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEbookScope('all')}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                    ebookScope === 'all'
                      ? 'bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200]'
                      : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                  }`}
                >
                  Free Classics
                </button>
                <button
                  type="button"
                  onClick={() => setEbookScope('uploads')}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                    ebookScope === 'uploads'
                      ? 'bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200]'
                      : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                  }`}
                >
                  My Shelf &amp; Uploads ({shelfBooks.length})
                </button>
              </div>

              {ebookScope === 'all' && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    void loadPublicBooks(ebookTopic, ebookQuery);
                  }}
                  className="flex items-center gap-2 w-full sm:w-auto"
                >
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 momi-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={ebookQuery}
                      onChange={e => setEbookQuery(e.target.value)}
                      placeholder="Search classics or authors"
                      className="w-full h-10 pl-9 pr-3 rounded-xl momi-input text-xs border"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] text-xs font-bold"
                  >
                    Find
                  </button>
                </form>
              )}
            </div>

            {ebookScope === 'all' ? (
              <>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {PUBLIC_EBOOK_TOPICS.map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setEbookTopic(t.id);
                        setEbookQuery('');
                      }}
                      className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition border ${
                        ebookTopic === t.id
                          ? 'bg-[#BA1D2F] text-white border-[#7B0D1B]'
                          : 'bg-[#FFFDFB] text-[#1E1B18] border-[#E9DDD2] hover:bg-[#F1E5D8]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {loadingBooks ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-xs momi-muted">
                    <Loader2 className="w-5 h-5 animate-spin text-[#BA1D2F]" />
                    <span>Loading royalty-free library…</span>
                  </div>
                ) : booksError ? (
                  <div className="p-5 rounded-2xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 text-[#7B0D1B] text-xs flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{booksError}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadPublicBooks(ebookTopic, ebookQuery)}
                      className="font-bold underline shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                ) : publicBooks.length === 0 ? (
                  <div className="momi-card rounded-3xl border border-[#E9DDD2] p-10 text-center space-y-2">
                    <BookOpen className="w-8 h-8 momi-muted mx-auto opacity-60" />
                    <p className="text-sm font-semibold momi-text">No books matched that search</p>
                    <p className="text-xs momi-muted">Try another topic or upload your own ebook.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {publicBooks.map(book => (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => void openPublicBook(book)}
                        disabled={openingBookId === book.id}
                        className="momi-card rounded-3xl border border-[#E9DDD2] overflow-hidden text-left flex flex-col hover:border-[#D68907] transition group"
                      >
                        <div className="relative aspect-[3/4] w-full bg-[#F1E5D8] overflow-hidden">
                          {book.coverUrl && !brokenCovers[`eb-${book.id}`] ? (
                            <img
                              src={book.coverUrl}
                              alt={book.title}
                              referrerPolicy="no-referrer"
                              onError={() => setBrokenCovers(prev => ({ ...prev, [`eb-${book.id}`]: true }))}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-[#7B0D1B] to-[#3A050C] p-4 flex flex-col justify-end text-white">
                              <BookOpen className="w-6 h-6 text-[#F8B42E] mb-2" />
                              <span className="font-display text-sm font-bold line-clamp-3">{book.title}</span>
                            </div>
                          )}
                          {openingBookId === book.id && (
                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                              <Loader2 className="w-6 h-6 text-white animate-spin" />
                            </div>
                          )}
                        </div>
                        <div className="p-3.5 space-y-1 flex-1 flex flex-col">
                          <h3 className="font-display text-sm font-bold momi-text line-clamp-2 leading-snug">
                            {book.title}
                          </h3>
                          <p className="text-[11px] momi-muted truncate">{book.author}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {shelfBooks.map(book => (
                  <div
                    key={book.id}
                    className="momi-card rounded-3xl border border-[#E9DDD2] p-4 flex gap-3.5 items-start"
                  >
                    <div className={`w-16 h-24 rounded-2xl shrink-0 flex items-center justify-center text-white shadow-sm ${COVER_TONE_CLASSES[book.coverTone]}`}>
                      {book.pdfUrl ? <FileText className="w-6 h-6" /> : <BookOpen className="w-6 h-6" />}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h3 className="font-display text-base font-bold momi-text line-clamp-1">{book.title}</h3>
                      <p className="text-[11px] momi-muted truncate">
                        {book.author} · {book.category}
                      </p>
                      <p className="text-xs momi-muted line-clamp-2">{book.summary}</p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openShelfBook(book)}
                          className="min-h-[34px] px-3 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] text-xs font-bold"
                        >
                          Read
                        </button>
                        {!book.isStarter && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteUserEbook(book.id);
                              setShelfBooks(prev => prev.filter(b => b.id !== book.id));
                              showToast('Removed from shelf');
                            }}
                            aria-label={`Remove ${book.title}`}
                            className="w-8 h-8 rounded-xl bg-[#F6F1EC] border border-[#E9DDD2] flex items-center justify-center text-[#7B0D1B] hover:bg-[#BA1D2F]/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: AUDIOBOOKS */}
        {activeTab === 'audiobooks' && (
          <section className="space-y-6">
            {/* Creator Uploaded Audiobooks */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold momi-text">Creator Audiobooks</h2>
                <button
                  type="button"
                  onClick={() => openUploadModal('audiobook')}
                  className="min-h-[36px] px-3 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Audiobook</span>
                </button>
              </div>

              {creatorAudiobooks.length === 0 ? (
                <div className="momi-card rounded-3xl border border-[#E9DDD2] p-6 text-center space-y-1.5">
                  <Headphones className="w-6 h-6 text-[#BA1D2F] mx-auto opacity-80" />
                  <p className="text-xs font-semibold momi-text">No creator audiobooks uploaded yet</p>
                  <p className="text-[11px] momi-muted">Upload an MP3, M4A, or WAV narration to listen here anytime.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {creatorAudiobooks.map(item => {
                    const active = currentTrack?.id === item.id && isPlaying;
                    return (
                      <div key={item.id} className="momi-card rounded-3xl border border-[#E9DDD2] p-4 flex items-center gap-3.5">
                        <button
                          type="button"
                          onClick={() => onPlayTrack(creatorItemToTrack(item), creatorAudioTracks)}
                          aria-label={active ? `Pause ${item.title}` : `Play ${item.title}`}
                          className="w-14 h-14 rounded-2xl overflow-hidden bg-gradient-to-br from-[#BA1D2F] to-[#7B0D1B] text-white shrink-0 flex items-center justify-center relative shadow-[0_3px_0_#53060F]"
                        >
                          {item.coverUrl && (
                            <img src={item.coverUrl} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover opacity-80" />
                          )}
                          <span className="relative z-10 w-8 h-8 rounded-full bg-black/45 flex items-center justify-center">
                            {active ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
                          </span>
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-bold momi-text truncate">{item.title}</p>
                          <p className="text-[11px] momi-muted truncate">
                            {item.creatorName} · {item.genre}
                            {item.durationSeconds > 0 ? ` · ${formatTrackDuration(item.durationSeconds)}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCreatorSphereItem(item.id);
                            setCreatorAudiobooks(prev => prev.filter(x => x.id !== item.id));
                            showToast('Audiobook removed');
                          }}
                          aria-label={`Delete ${item.title}`}
                          className="w-8 h-8 rounded-xl bg-[#F6F1EC] border border-[#E9DDD2] flex items-center justify-center text-[#7B0D1B] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Royalty-Free LibriVox Catalog */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold momi-text">Royalty-Free Audiobooks</h2>
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    void loadPublicAudiobooksList(audioTopic, audioQuery);
                  }}
                  className="flex items-center gap-2 w-full sm:w-auto"
                >
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 momi-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={audioQuery}
                      onChange={e => setAudioQuery(e.target.value)}
                      placeholder="Search audiobooks"
                      className="w-full h-10 pl-9 pr-3 rounded-xl momi-input text-xs border"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] text-xs font-bold"
                  >
                    Find
                  </button>
                </form>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {AUDIOBOOK_TOPICS.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setAudioTopic(t.id);
                      setAudioQuery('');
                      void loadPublicAudiobooksList(t.id, '');
                    }}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition ${
                      audioTopic === t.id
                        ? 'bg-[#BA1D2F] text-white border-[#7B0D1B]'
                        : 'bg-[#FFFDFB] text-[#1E1B18] border-[#E9DDD2] hover:bg-[#F1E5D8]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {loadingAudiobooks ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs momi-muted">
                  <Loader2 className="w-5 h-5 animate-spin text-[#BA1D2F]" />
                  <span>Loading classic audiobooks…</span>
                </div>
              ) : audiobooksError ? (
                <div className="p-4 rounded-2xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 text-[#7B0D1B] text-xs flex items-center justify-between gap-3">
                  <span>{audiobooksError}</span>
                  <button
                    type="button"
                    onClick={() => void loadPublicAudiobooksList(audioTopic, audioQuery)}
                    className="font-bold underline"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {publicAudiobooks.map(ab => (
                    <button
                      key={ab.id}
                      type="button"
                      onClick={() => void openPublicAudiobook(ab)}
                      disabled={openingAudiobookId === ab.id}
                      className="momi-card rounded-3xl border border-[#E9DDD2] p-4 flex items-center gap-3.5 text-left hover:border-[#D68907] transition"
                    >
                      <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#F1E5D8] shrink-0 relative">
                        {ab.coverUrl && !brokenCovers[`ab-${ab.id}`] ? (
                          <img
                            src={ab.coverUrl}
                            alt={ab.title}
                            referrerPolicy="no-referrer"
                            onError={() => setBrokenCovers(prev => ({ ...prev, [`ab-${ab.id}`]: true }))}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#7B0D1B] text-[#F8B42E]">
                            <Headphones className="w-6 h-6" />
                          </div>
                        )}
                        {openingAudiobookId === ab.id && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                            <Loader2 className="w-4 h-4 text-white animate-spin" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h3 className="font-display text-sm font-bold momi-text line-clamp-2 leading-snug">
                          {ab.title}
                        </h3>
                        <p className="text-[11px] momi-muted truncate">{ab.author}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 3: MUSIC */}
        {activeTab === 'music' && (
          <section className="space-y-6">
            {/* Creator Uploaded Music */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold momi-text">Creator Tracks</h2>
                <button
                  type="button"
                  onClick={() => openUploadModal('music')}
                  className="min-h-[36px] px-3 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200] active:translate-y-[2px] text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Track</span>
                </button>
              </div>

              {creatorMusic.length === 0 ? (
                <div className="momi-card rounded-3xl border border-[#E9DDD2] p-6 text-center space-y-1.5">
                  <Music className="w-6 h-6 text-[#BA1D2F] mx-auto opacity-80" />
                  <p className="text-xs font-semibold momi-text">No creator tracks uploaded yet</p>
                  <p className="text-[11px] momi-muted">Upload an original MP3, WAV, or OGG track to play across MomiCore.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {creatorMusic.map(item => {
                    const active = currentTrack?.id === item.id && isPlaying;
                    return (
                      <div key={item.id} className="momi-card rounded-3xl border border-[#E9DDD2] p-4 flex items-center gap-3.5">
                        <button
                          type="button"
                          onClick={() => onPlayTrack(creatorItemToTrack(item), creatorMusicTracks)}
                          aria-label={active ? `Pause ${item.title}` : `Play ${item.title}`}
                          className="w-14 h-14 rounded-2xl overflow-hidden bg-gradient-to-br from-[#F8B42E] to-[#D68907] text-[#3A2200] shrink-0 flex items-center justify-center relative shadow-[0_3px_0_#9E6200]"
                        >
                          {item.coverUrl && (
                            <img src={item.coverUrl} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover opacity-85" />
                          )}
                          <span className="relative z-10 w-8 h-8 rounded-full bg-black/45 text-white flex items-center justify-center">
                            {active ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
                          </span>
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-bold momi-text truncate">{item.title}</p>
                          <p className="text-[11px] momi-muted truncate">
                            {item.creatorName} · {item.genre}
                            {item.durationSeconds > 0 ? ` · ${formatTrackDuration(item.durationSeconds)}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCreatorSphereItem(item.id);
                            setCreatorMusic(prev => prev.filter(x => x.id !== item.id));
                            showToast('Track removed');
                          }}
                          aria-label={`Delete ${item.title}`}
                          className="w-8 h-8 rounded-xl bg-[#F6F1EC] border border-[#E9DDD2] flex items-center justify-center text-[#7B0D1B] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Trending Royalty-Free Music (Audius) */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold momi-text">Streaming Music</h2>
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    void loadTrendingMusic(musicQuery);
                  }}
                  className="flex items-center gap-2 w-full sm:w-auto"
                >
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 momi-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={musicQuery}
                      onChange={e => setMusicQuery(e.target.value)}
                      placeholder="Search songs or artists"
                      className="w-full h-10 pl-9 pr-3 rounded-xl momi-input text-xs border"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] text-xs font-bold"
                  >
                    Find
                  </button>
                </form>
              </div>

              {loadingMusic ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs momi-muted">
                  <Loader2 className="w-5 h-5 animate-spin text-[#BA1D2F]" />
                  <span>Loading trending tracks…</span>
                </div>
              ) : musicError ? (
                <div className="p-4 rounded-2xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 text-[#7B0D1B] text-xs flex items-center justify-between gap-3">
                  <span>{musicError}</span>
                  <button
                    type="button"
                    onClick={() => void loadTrendingMusic(musicQuery)}
                    className="font-bold underline"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {musicTracks.map(track => {
                    const active = currentTrack?.id === track.id && isPlaying;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => onPlayTrack(track, [...creatorMusicTracks, ...musicTracks])}
                        className={`momi-card rounded-3xl border p-3.5 flex items-center gap-3 text-left transition ${
                          active ? 'border-[#BA1D2F] ring-1 ring-[#BA1D2F]/30' : 'border-[#E9DDD2] hover:border-[#D68907]'
                        }`}
                      >
                        <div className="relative w-14 h-14 rounded-2xl overflow-hidden bg-[#F1E5D8] shrink-0">
                          {track.coverUrl && !brokenCovers[`mu-${track.id}`] ? (
                            <img
                              src={track.coverUrl}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              onError={() => setBrokenCovers(prev => ({ ...prev, [`mu-${track.id}`]: true }))}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-[#7B0D1B] text-[#F8B42E]">
                              <Music className="w-5 h-5" />
                            </div>
                          )}
                          <span className="absolute inset-0 bg-black/30 flex items-center justify-center text-white">
                            {active ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="font-semibold text-sm momi-text truncate">{track.title}</p>
                          <p className="text-[11px] momi-muted truncate">
                            {track.artistName}
                            {track.durationSeconds > 0 ? (
                              <span className="font-mono-tabular"> · {formatTrackDuration(track.durationSeconds)}</span>
                            ) : null}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Unified Upload Modal */}
      {uploadOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Upload to MomiSphere"
          className="fixed inset-0 z-50 bg-[#1E1B18]/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !upBusy && setUploadOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-3xl border border-[#E9DDD2] p-5 sm:p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold momi-text">Publish to MomiSphere</h2>
              <button
                type="button"
                disabled={upBusy}
                onClick={() => setUploadOpen(false)}
                aria-label="Close upload modal"
                className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#F6F1EC] border border-[#E9DDD2]">
              {(['ebook', 'audiobook', 'music'] as const).map(kind => (
                <button
                  key={kind}
                  type="button"
                  disabled={upBusy}
                  onClick={() => {
                    setUploadKind(kind);
                    setUpError('');
                  }}
                  className={`min-h-[38px] rounded-xl text-xs font-bold capitalize transition ${
                    uploadKind === kind
                      ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_2px_0_#53060F]'
                      : 'text-[#1E1B18]'
                  }`}
                >
                  {kind}
                </button>
              ))}
            </div>

            {upError && (
              <div className="p-3 rounded-xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 text-[#7B0D1B] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{upError}</span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-3.5">
              <div>
                <label className="block font-label text-[11px] font-semibold momi-muted mb-1">Title</label>
                <input
                  type="text"
                  value={upTitle}
                  onChange={e => setUpTitle(e.target.value)}
                  placeholder={
                    uploadKind === 'ebook' ? 'e.g. Evening Notes' : uploadKind === 'audiobook' ? 'e.g. Chapter One Audio' : 'e.g. Desert Echo'
                  }
                  className="w-full h-10 px-3 rounded-xl momi-input text-sm border"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                    {uploadKind === 'music' ? 'Artist' : uploadKind === 'audiobook' ? 'Author / Narrator' : 'Author'}
                  </label>
                  <input
                    type="text"
                    value={upCreator}
                    onChange={e => setUpCreator(e.target.value)}
                    placeholder="Your name or studio"
                    className="w-full h-10 px-3 rounded-xl momi-input text-sm border"
                  />
                </div>
                {uploadKind === 'ebook' ? (
                  <div>
                    <label className="block font-label text-[11px] font-semibold momi-muted mb-1">Category</label>
                    <select
                      value={upCategory}
                      onChange={e => setUpCategory(e.target.value as EbookCategory)}
                      className="w-full h-10 px-3 rounded-xl momi-input text-sm border"
                    >
                      <option value="Stories">Stories</option>
                      <option value="Guides">Guides</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-label text-[11px] font-semibold momi-muted mb-1">Genre</label>
                    <input
                      type="text"
                      value={upGenre}
                      onChange={e => setUpGenre(e.target.value)}
                      placeholder={uploadKind === 'audiobook' ? 'Fiction, History…' : 'Lo-fi, Acoustic…'}
                      className="w-full h-10 px-3 rounded-xl momi-input text-sm border"
                    />
                  </div>
                )}
              </div>

              {uploadKind === 'ebook' ? (
                <>
                  <div>
                    <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                      PDF Upload (optional)
                    </label>
                    <input
                      type="file"
                      accept="application/pdf"
                      onChange={e => setUpPdfFile(e.target.files?.[0] || null)}
                      className="w-full text-xs momi-muted file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border file:border-[#E9DDD2] file:bg-[#F6F1EC] file:text-[#1E1B18] file:font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                      Or write text / chapters
                    </label>
                    <textarea
                      rows={4}
                      value={upBodyText}
                      onChange={e => setUpBodyText(e.target.value)}
                      placeholder="Paste your story or guide here…"
                      className="w-full p-3 rounded-xl momi-input text-sm border"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-label text-[11px] font-semibold momi-muted">Cover tone:</span>
                    {(['maroon', 'emerald', 'midnight', 'amber'] as const).map(tone => (
                      <button
                        key={tone}
                        type="button"
                        onClick={() => setUpTone(tone)}
                        aria-label={`Select ${tone} cover`}
                        className={`w-7 h-7 rounded-lg ${COVER_TONE_CLASSES[tone]} ${
                          upTone === tone ? 'ring-2 ring-offset-2 ring-[#BA1D2F]' : 'opacity-70'
                        }`}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                      Audio File (MP3, M4A, WAV, OGG — max 40 MB)
                    </label>
                    <input
                      type="file"
                      accept="audio/*,.mp3,.m4a,.wav,.ogg"
                      onChange={e => setUpAudioFile(e.target.files?.[0] || null)}
                      className="w-full text-xs momi-muted file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border file:border-[#E9DDD2] file:bg-[#F6F1EC] file:text-[#1E1B18] file:font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                      Cover Image (optional)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => setUpCoverFile(e.target.files?.[0] || null)}
                      className="w-full text-xs momi-muted file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border file:border-[#E9DDD2] file:bg-[#F6F1EC] file:text-[#1E1B18] file:font-semibold"
                    />
                  </div>
                </>
              )}

              {upBusy && upProgress > 0 && (
                <div className="h-2 w-full rounded-full bg-[#F1E5D8] overflow-hidden border border-[#E9DDD2]">
                  <div
                    className="h-full bg-gradient-to-r from-[#F8B42E] to-[#BA1D2F] transition-[width] duration-200"
                    style={{ width: `${upProgress}%` }}
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={upBusy}
                  onClick={() => setUploadOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={upBusy}
                  className="min-h-[42px] px-5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[2px] text-xs font-bold flex items-center gap-2 disabled:opacity-60"
                >
                  {upBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{upBusy ? 'Publishing…' : 'Publish'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#1E1B18] text-[#F6F1EC] text-xs font-semibold shadow-xl border border-[#F8B42E]/40"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
