import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from '../types';
import {
  AUDIOBOOK_TOPICS,
  AudiobookProgress,
  EbookCategory,
  EbookItem,
  EbookProgress,
  PUBLIC_EBOOK_TOPICS,
  PublicAudiobookFull,
  PublicAudiobookSummary,
  PublicEbookSummary,
  computeReadingPercent,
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
import { AudiobookPlayerView } from './AudiobookPlayerModal';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Headphones,
  List,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';

type ReaderTheme = 'dark' | 'sepia' | 'light';
type MainTab = 'free' | 'audio' | 'shelf';
const READ_ALOUD_SPEEDS = [0.75, 1, 1.25, 1.5, 2];

const COVER_STYLES: Record<EbookItem['coverTone'], string> = {
  maroon: 'bg-[linear-gradient(155deg,#5b0c22_0%,#2b0711_62%,#14040a_100%)]',
  emerald: 'bg-[linear-gradient(155deg,#07513b_0%,#052e22_62%,#031610_100%)]',
  midnight: 'bg-[linear-gradient(155deg,#1e2a5a_0%,#111834_62%,#080c1a_100%)]',
  amber: 'bg-[linear-gradient(155deg,#7c3a10_0%,#3f1d09_62%,#1b0c05_100%)]',
};

const COVER_SWATCHES: Array<{ tone: EbookItem['coverTone']; label: string }> = [
  { tone: 'maroon', label: 'Maroon' },
  { tone: 'emerald', label: 'Emerald' },
  { tone: 'midnight', label: 'Midnight' },
  { tone: 'amber', label: 'Amber' },
];

const READER_THEME_STYLES: Record<
  ReaderTheme,
  { page: string; bar: string; text: string; muted: string; border: string }
> = {
  dark: {
    page: 'bg-[#120b0e] text-[#f4eadc]',
    bar: 'bg-[#1a0d12]/95 text-[#f4eadc]',
    text: 'text-[#f4eadc]',
    muted: 'text-[#bcae9b]',
    border: 'border-[#d89756]/30',
  },
  sepia: {
    page: 'bg-[#f4ead5] text-[#2c1f14]',
    bar: 'bg-[#ece0c6]/95 text-[#2c1f14]',
    text: 'text-[#2c1f14]',
    muted: 'text-[#6c5742]',
    border: 'border-[#b99f7c]/50',
  },
  light: {
    page: 'bg-[#faf9f6] text-[#1c1917]',
    bar: 'bg-white/95 text-[#1c1917]',
    text: 'text-[#1c1917]',
    muted: 'text-[#57534e]',
    border: 'border-stone-200',
  },
};

function formatReads(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}K reads`;
  if (count > 0) return `${count} reads`;
  return 'Free classic';
}

interface EbooksViewProps {
  currentUser: User | null;
  onBackHome: () => void;
}

export const EbooksView: React.FC<EbooksViewProps> = ({ currentUser, onBackHome }) => {
  // Primary tabs: Free Library (real public-domain classics) vs My Shelf (guides + saved/added books)
  const [mainTab, setMainTab] = useState<MainTab>('free');

  // My Shelf state
  const [shelfBooks, setShelfBooks] = useState<EbookItem[]>([]);
  const [loadingShelf, setLoadingShelf] = useState(true);
  const [shelfSearch, setShelfSearch] = useState('');
  const [progressMap, setProgressMap] = useState<Record<string, EbookProgress>>(() =>
    readEbookProgressMap()
  );

  // Free Public-Domain Library state (Project Gutenberg via /api/ebooks/public)
  const [publicBooks, setPublicBooks] = useState<PublicEbookSummary[]>([]);
  const [publicCount, setPublicCount] = useState(0);
  const [publicPage, setPublicPage] = useState(1);
  const [publicHasNext, setPublicHasNext] = useState(false);
  const [publicTopic, setPublicTopic] = useState('Popular');
  const [publicQueryInput, setPublicQueryInput] = useState('');
  const [publicSearchActive, setPublicSearchActive] = useState('');
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [loadingMorePublic, setLoadingMorePublic] = useState(false);
  const [publicError, setPublicError] = useState('');
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});
  const [openingBookId, setOpeningBookId] = useState<number | null>(null);
  const [openError, setOpenError] = useState('');

  // Reader state
  const [activeBook, setActiveBook] = useState<EbookItem | null>(null);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [fontSize, setFontSize] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('momicore_reader_font_size'));
      return saved >= 14 && saved <= 24 ? saved : 17;
    } catch {
      return 17;
    }
  });
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_reader_theme');
      return saved === 'sepia' || saved === 'light' || saved === 'dark' ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [showChapterMenu, setShowChapterMenu] = useState(false);
  const [shelfNotice, setShelfNotice] = useState('');

  // Audiobooks tab state (LibriVox human-narrated free audiobooks)
  const [audiobooks, setAudiobooks] = useState<PublicAudiobookSummary[]>([]);
  const [audioCount, setAudioCount] = useState(0);
  const [audioPage, setAudioPage] = useState(1);
  const [audioHasNext, setAudioHasNext] = useState(false);
  const [audioTopic, setAudioTopic] = useState('Popular');
  const [audioQueryInput, setAudioQueryInput] = useState('');
  const [audioSearchActive, setAudioSearchActive] = useState('');
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [loadingMoreAudio, setLoadingMoreAudio] = useState(false);
  const [audioLoadedOnce, setAudioLoadedOnce] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [failedAudioCovers, setFailedAudioCovers] = useState<Record<string, boolean>>({});
  const [openingAudioId, setOpeningAudioId] = useState<string | null>(null);
  const [activeAudiobook, setActiveAudiobook] = useState<PublicAudiobookFull | null>(null);
  const [audioProgressMap, setAudioProgressMap] = useState<Record<string, AudiobookProgress>>(() =>
    readAudioProgressMap()
  );

  // Read-Aloud (Web Speech API) state inside the Ebook Reader
  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const [ttsActive, setTtsActive] = useState(false);
  const [ttsPaused, setTtsPaused] = useState(false);
  const [ttsParaIndex, setTtsParaIndex] = useState(0);
  const [ttsSpeed, setTtsSpeed] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('momicore_tts_speed'));
      return READ_ALOUD_SPEEDS.includes(saved) ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsVoiceName, setTtsVoiceName] = useState<string>('');
  const ttsRunIdRef = React.useRef(0);
  const ttsAutoStartNextRef = React.useRef(false);

  // Add Book modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [inputMode, setInputMode] = useState<'write' | 'file'>('write');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState(currentUser?.name || '');
  const [category, setCategory] = useState<EbookCategory>('Stories');
  const [coverTone, setCoverTone] = useState<EbookItem['coverTone']>('maroon');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Load My Shelf (starter guides + user saved/created books)
  useEffect(() => {
    let cancelled = false;
    setLoadingShelf(true);
    loadAllEbooks()
      .then(list => {
        if (!cancelled) setShelfBooks(list);
      })
      .finally(() => {
        if (!cancelled) setLoadingShelf(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load Public-Domain Library catalog
  const loadPublicCatalog = useCallback(
    async (opts: { search: string; topic: string; page: number; append: boolean }) => {
      if (opts.append) setLoadingMorePublic(true);
      else setLoadingPublic(true);
      setPublicError('');
      try {
        const res = await fetchPublicEbooks({
          search: opts.search,
          topic: opts.topic,
          page: opts.page,
        });
        setPublicCount(res.count);
        setPublicPage(res.page);
        setPublicHasNext(res.hasNext);
        setPublicBooks(prev => {
          if (!opts.append) return res.books;
          const seen = new Set(prev.map(b => b.id));
          return [...prev, ...res.books.filter(b => !seen.has(b.id))];
        });
      } catch (err: any) {
        setPublicError(err?.message || 'Could not load free books right now.');
      } finally {
        setLoadingPublic(false);
        setLoadingMorePublic(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadPublicCatalog({
      search: publicSearchActive,
      topic: publicTopic,
      page: 1,
      append: false,
    });
  }, [publicSearchActive, publicTopic, loadPublicCatalog]);

  useEffect(() => {
    try {
      window.localStorage.setItem('momicore_reader_font_size', String(fontSize));
    } catch {
      // Ignore
    }
  }, [fontSize]);

  useEffect(() => {
    try {
      window.localStorage.setItem('momicore_reader_theme', readerTheme);
    } catch {
      // Ignore
    }
  }, [readerTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('momicore_tts_speed', String(ttsSpeed));
    } catch {
      // Ignore
    }
  }, [ttsSpeed]);

  // Populate device voices for Read-Aloud
  useEffect(() => {
    if (!speechSupported) return;
    const synth = window.speechSynthesis;
    const updateVoices = () => {
      const all = synth.getVoices();
      if (all.length === 0) return;
      const englishFirst = [...all].sort((a, b) => {
        const aEn = /^en\b/i.test(a.lang) ? 0 : 1;
        const bEn = /^en\b/i.test(b.lang) ? 0 : 1;
        if (aEn !== bEn) return aEn - bEn;
        return a.name.localeCompare(b.name);
      });
      setTtsVoices(englishFirst.slice(0, 20));
    };
    updateVoices();
    synth.addEventListener?.('voiceschanged', updateVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', updateVoices);
      ttsRunIdRef.current += 1;
      synth.cancel();
    };
  }, [speechSupported]);

  // Load Audiobooks catalog when tab is opened or filters change
  const loadAudioCatalog = useCallback(
    async (opts: { search: string; topic: string; page: number; append: boolean }) => {
      if (opts.append) setLoadingMoreAudio(true);
      else setLoadingAudio(true);
      setAudioError('');
      try {
        const res = await fetchPublicAudiobooks({
          search: opts.search,
          topic: opts.topic,
          page: opts.page,
        });
        setAudioCount(res.count);
        setAudioPage(res.page);
        setAudioHasNext(res.hasNext);
        setAudioLoadedOnce(true);
        setAudiobooks(prev => {
          if (!opts.append) return res.audiobooks;
          const seen = new Set(prev.map(b => b.id));
          return [...prev, ...res.audiobooks.filter(b => !seen.has(b.id))];
        });
      } catch (err: any) {
        setAudioError(err?.message || 'Could not load audiobooks right now.');
      } finally {
        setLoadingAudio(false);
        setLoadingMoreAudio(false);
      }
    },
    []
  );

  useEffect(() => {
    if (mainTab !== 'audio') return;
    void loadAudioCatalog({
      search: audioSearchActive,
      topic: audioTopic,
      page: 1,
      append: false,
    });
  }, [mainTab, audioSearchActive, audioTopic, loadAudioCatalog]);

  const stopReadAloud = useCallback(() => {
    ttsRunIdRef.current += 1;
    ttsAutoStartNextRef.current = false;
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
    setTtsActive(false);
    setTtsPaused(false);
    setTtsParaIndex(0);
  }, [speechSupported]);

  const speakParagraphsFrom = useCallback(
    (paras: string[], startIdx: number, speed: number, voiceName: string) => {
      if (!speechSupported || paras.length === 0) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const runId = ++ttsRunIdRef.current;
      const safeStart = Math.max(0, Math.min(paras.length - 1, startIdx));
      setTtsActive(true);
      setTtsPaused(false);
      setTtsParaIndex(safeStart);

      const speakOne = (idx: number) => {
        if (ttsRunIdRef.current !== runId) return;
        if (idx >= paras.length) {
          // Chapter finished: advance automatically if there is a next chapter
          if (activeBook && chapterIndex < activeBook.chapters.length - 1) {
            ttsAutoStartNextRef.current = true;
            const nextIdx = chapterIndex + 1;
            setChapterIndex(nextIdx);
            setProgressMap(saveEbookProgress(activeBook.id, nextIdx));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            setTtsActive(false);
            setTtsPaused(false);
            setTtsParaIndex(0);
          }
          return;
        }
        setTtsParaIndex(idx);
        const utter = new SpeechSynthesisUtterance(paras[idx]);
        utter.rate = speed;
        if (voiceName) {
          const match = synth.getVoices().find(v => v.name === voiceName);
          if (match) utter.voice = match;
        } else {
          const enVoice = synth.getVoices().find(v => /^en\b/i.test(v.lang));
          if (enVoice) utter.voice = enVoice;
        }
        utter.onend = () => {
          if (ttsRunIdRef.current !== runId) return;
          speakOne(idx + 1);
        };
        utter.onerror = () => {
          if (ttsRunIdRef.current !== runId) return;
          setTtsActive(false);
          setTtsPaused(false);
        };
        synth.speak(utter);
      };

      speakOne(safeStart);
    },
    [speechSupported, activeBook, chapterIndex]
  );

  // Auto-continue reading aloud after chapter auto-advance
  useEffect(() => {
    if (!ttsAutoStartNextRef.current || !activeBook) return;
    ttsAutoStartNextRef.current = false;
    const ch = activeBook.chapters[chapterIndex];
    const paras = (ch?.content || '').split(/\n{2,}/).filter(Boolean);
    if (paras.length > 0) {
      speakParagraphsFrom(paras, 0, ttsSpeed, ttsVoiceName);
    } else {
      stopReadAloud();
    }
  }, [chapterIndex, activeBook, ttsSpeed, ttsVoiceName, speakParagraphsFrom, stopReadAloud]);

  const handleOpenAudiobook = async (id: string) => {
    stopReadAloud();
    setOpenError('');
    setOpeningAudioId(id);
    try {
      const full = await fetchPublicAudiobookFull(id);
      setActiveAudiobook(full);
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err: any) {
      setOpenError(err?.message || 'Could not open that audiobook right now.');
    } finally {
      setOpeningAudioId(null);
    }
  };

  const handleAudioSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAudioSearchActive(audioQueryInput.trim());
  };

  const openBook = async (book: EbookItem) => {
    // If a saved public-domain book didn't cache full chapters locally due to size, re-fetch cleanly
    if (book.isPublicDomain && book.gutenbergId && book.chapters.length === 0) {
      await handleOpenPublicBook(book.gutenbergId);
      return;
    }
    const saved = progressMap[book.id]?.chapterIndex ?? 0;
    const maxIdx = Math.max(0, book.chapters.length - 1);
    const startIdx = Math.max(0, Math.min(maxIdx, saved));
    setActiveBook(book);
    setChapterIndex(startIdx);
    setShowChapterMenu(false);
    setProgressMap(saveEbookProgress(book.id, startIdx));
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenPublicBook = async (id: number) => {
    setOpenError('');
    setOpeningBookId(id);
    try {
      const fullBook = await fetchPublicEbookFull(id);
      const saved = progressMap[fullBook.id]?.chapterIndex ?? 0;
      const maxIdx = Math.max(0, fullBook.chapters.length - 1);
      const startIdx = Math.max(0, Math.min(maxIdx, saved));
      setActiveBook(fullBook);
      setChapterIndex(startIdx);
      setShowChapterMenu(false);
      setProgressMap(saveEbookProgress(fullBook.id, startIdx));
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err: any) {
      setOpenError(err?.message || 'Could not open that book right now. Please try again.');
    } finally {
      setOpeningBookId(null);
    }
  };

  const isSavedOnShelf = (bookId: string) => shelfBooks.some(b => b.id === bookId);

  const handleSaveActiveToShelf = () => {
    if (!activeBook) return;
    if (isSavedOnShelf(activeBook.id)) {
      setShelfNotice('Already saved in My Shelf');
      window.setTimeout(() => setShelfNotice(''), 2200);
      return;
    }
    savePublicBookToShelf(activeBook);
    setShelfBooks(prev => [activeBook, ...prev]);
    setShelfNotice('Saved to My Shelf');
    window.setTimeout(() => setShelfNotice(''), 2400);
  };

  const goToChapter = (idx: number) => {
    if (!activeBook) return;
    stopReadAloud();
    const maxIdx = Math.max(0, activeBook.chapters.length - 1);
    const clamped = Math.max(0, Math.min(maxIdx, idx));
    setChapterIndex(clamped);
    setShowChapterMenu(false);
    setProgressMap(saveEbookProgress(activeBook.id, clamped));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const lastReadBook = useMemo(() => {
    let bestBook: EbookItem | null = null;
    let bestTs = 0;
    for (const b of shelfBooks) {
      const p = progressMap[b.id];
      if (p && p.updatedAt > bestTs) {
        bestTs = p.updatedAt;
        bestBook = b;
      }
    }
    return bestBook;
  }, [shelfBooks, progressMap]);

  const filteredShelf = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    if (!q) return shelfBooks;
    return shelfBooks.filter(
      book =>
        book.title.toLowerCase().includes(q) ||
        book.author.toLowerCase().includes(q) ||
        book.summary.toLowerCase().includes(q)
    );
  }, [shelfBooks, shelfSearch]);

  const handlePublicSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPublicSearchActive(publicQueryInput.trim());
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.(txt|md|pdf)$/i, '').replace(/[_-]+/g, ' '));
    }
  };

  const resetAddForm = () => {
    setTitle('');
    setAuthor(currentUser?.name || '');
    setCategory('Stories');
    setCoverTone('maroon');
    setRawText('');
    setSelectedFile(null);
    setFormError('');
    setInputMode('write');
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!title.trim()) {
      setFormError('Please enter a book title.');
      return;
    }

    setSaving(true);
    try {
      let textToSave = '';
      let pdfFile: File | null = null;

      if (inputMode === 'file') {
        if (!selectedFile) {
          throw new Error('Please choose a .txt, .md, or .pdf file.');
        }
        const isPdf =
          selectedFile.type === 'application/pdf' || /\.pdf$/i.test(selectedFile.name);
        if (isPdf) {
          pdfFile = selectedFile;
        } else {
          textToSave = await selectedFile.text();
          if (!textToSave.trim()) {
            throw new Error('That file appears to be empty.');
          }
        }
      } else {
        if (!rawText.trim()) {
          throw new Error('Please write or paste your book text.');
        }
        textToSave = rawText;
      }

      const created = await createUserEbook({
        title,
        author,
        category,
        summary: '',
        coverTone,
        rawText: textToSave,
        pdfFile,
        ownerId: currentUser?.id,
      });

      setShelfBooks(prev => [created, ...prev]);
      setIsAddOpen(false);
      resetAddForm();
      void openBook(created);
    } catch (err: any) {
      setFormError(err?.message || 'Could not save book.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBook = async (book: EbookItem, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteUserEbook(book.id);
    setShelfBooks(prev => prev.filter(b => b.id !== book.id));
    if (activeBook?.id === book.id) {
      setActiveBook(null);
    }
  };

  // ---------------- AUDIOBOOK PLAYER VIEW ----------------
  if (activeAudiobook) {
    return (
      <AudiobookPlayerView
        book={activeAudiobook}
        initialProgress={audioProgressMap[activeAudiobook.id]}
        onProgressChange={setAudioProgressMap}
        onClose={() => setActiveAudiobook(null)}
      />
    );
  }

  // ---------------- READER VIEW ----------------
  if (activeBook) {
    const t = READER_THEME_STYLES[readerTheme];
    const totalChapters = activeBook.chapters.length;
    const chapter = activeBook.chapters[chapterIndex] || activeBook.chapters[0];
    const hasPrev = chapterIndex > 0;
    const hasNext = chapterIndex < totalChapters - 1;
    const paragraphs = (chapter?.content || '').split(/\n{2,}/).filter(Boolean);
    const alreadySaved = isSavedOnShelf(activeBook.id);

    const handleToggleListen = () => {
      if (!speechSupported || paragraphs.length === 0) return;
      if (!ttsActive) {
        speakParagraphsFrom(paragraphs, ttsParaIndex, ttsSpeed, ttsVoiceName);
      } else if (ttsPaused) {
        window.speechSynthesis.resume();
        setTtsPaused(false);
      } else {
        window.speechSynthesis.pause();
        setTtsPaused(true);
      }
    };

    const handleCycleTtsSpeed = () => {
      const idx = READ_ALOUD_SPEEDS.indexOf(ttsSpeed);
      const next = READ_ALOUD_SPEEDS[(idx + 1) % READ_ALOUD_SPEEDS.length];
      setTtsSpeed(next);
      if (ttsActive) {
        speakParagraphsFrom(paragraphs, ttsParaIndex, next, ttsVoiceName);
      }
    };

    return (
      <div className={`min-h-[100dvh] flex flex-col ${t.page}`}>
        <header
          className={`sticky top-0 z-30 border-b ${t.border} ${t.bar} backdrop-blur-md px-3 py-2.5`}
        >
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                stopReadAloud();
                setActiveBook(null);
              }}
              aria-label="Back to Ebooks"
              className={`min-h-[38px] px-2.5 rounded-xl border ${t.border} flex items-center gap-1 text-xs font-bold shrink-0`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Library</span>
            </button>

            <div className="min-w-0 text-center flex-1">
              <h1 className="font-display text-sm font-bold truncate">{activeBook.title}</h1>
              <p className={`text-[11px] truncate ${t.muted}`}>{activeBook.author}</p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {!activeBook.pdfUrl && speechSupported && paragraphs.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleListen}
                  aria-label={ttsActive && !ttsPaused ? 'Pause audio' : 'Listen to book'}
                  title={ttsActive && !ttsPaused ? 'Pause audio' : 'Listen to book'}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition ${
                    ttsActive
                      ? 'mc-btn-copper border-[#f0c082]/70'
                      : `${t.border} hover:bg-white/10`
                  }`}
                >
                  {ttsActive && !ttsPaused ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {ttsActive ? (ttsPaused ? 'Resume' : 'Pause') : 'Listen'}
                  </span>
                </button>
              )}
              {activeBook.isPublicDomain && (
                <button
                  type="button"
                  onClick={handleSaveActiveToShelf}
                  aria-label={alreadySaved ? 'Saved to My Shelf' : 'Save to My Shelf'}
                  title={alreadySaved ? 'Saved to My Shelf' : 'Save to My Shelf'}
                  className={`h-8 px-2 rounded-lg border ${t.border} text-[10px] font-bold flex items-center gap-1`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${alreadySaved ? 'fill-current text-[#eeb97a]' : ''}`} />
                  <span className="hidden sm:inline">{alreadySaved ? 'Saved' : 'Save'}</span>
                </button>
              )}
              {!activeBook.pdfUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setFontSize(s => Math.max(14, s - 1))}
                    aria-label="Smaller text"
                    className={`w-8 h-8 rounded-lg border ${t.border} flex items-center justify-center`}
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontSize(s => Math.min(24, s + 1))}
                    aria-label="Larger text"
                    className={`w-8 h-8 rounded-lg border ${t.border} flex items-center justify-center`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReaderTheme(prev =>
                        prev === 'dark' ? 'sepia' : prev === 'sepia' ? 'light' : 'dark'
                      )
                    }
                    aria-label="Switch reading paper color"
                    className={`h-8 px-2 rounded-lg border ${t.border} text-[10px] font-bold capitalize`}
                  >
                    {readerTheme}
                  </button>
                </>
              )}
              {totalChapters > 1 && (
                <button
                  type="button"
                  onClick={() => setShowChapterMenu(v => !v)}
                  aria-label="Chapters"
                  className={`w-8 h-8 rounded-lg border ${t.border} flex items-center justify-center`}
                >
                  <List className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
          {shelfNotice && (
            <div className="max-w-3xl mx-auto pt-1.5 text-center text-[11px] font-semibold text-[#eeb97a]">
              {shelfNotice}
            </div>
          )}
        </header>

        {showChapterMenu && totalChapters > 1 && (
          <div
            onClick={() => setShowChapterMenu(false)}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-16 px-4"
          >
            <div
              onClick={e => e.stopPropagation()}
              className={`w-full max-w-sm rounded-2xl border ${t.border} ${t.bar} p-3 shadow-2xl space-y-1 max-h-[65vh] overflow-y-auto`}
            >
              <div className="flex items-center justify-between px-2 pb-1.5">
                <span className="text-xs font-bold">Chapters ({totalChapters})</span>
                <button
                  type="button"
                  onClick={() => setShowChapterMenu(false)}
                  aria-label="Close chapters"
                  className="p-1 opacity-75 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {activeBook.chapters.map((ch, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => goToChapter(idx)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition ${
                    idx === chapterIndex
                      ? 'bg-[#d89756]/25 border border-[#d89756]/60'
                      : 'hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">
                    {idx + 1}. {ch.title}
                  </span>
                  {idx === chapterIndex && (
                    <span className="text-[10px] font-bold opacity-80">Now</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeBook.pdfUrl ? (
          <main className="flex-1 flex flex-col max-w-4xl w-full mx-auto p-3 gap-3 pb-24">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className={`text-xs font-semibold ${t.muted}`}>
                {activeBook.pdfName || 'PDF Document'}
              </span>
              <a
                href={activeBook.pdfUrl}
                download={activeBook.pdfName || `${activeBook.title}.pdf`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full mc-btn-copper text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </a>
            </div>
            <iframe
              src={activeBook.pdfUrl}
              title={activeBook.title}
              className={`w-full flex-1 min-h-[72dvh] rounded-2xl border ${t.border} bg-white`}
            />
          </main>
        ) : (
          <main className={`flex-1 w-full max-w-2xl mx-auto px-5 sm:px-8 pt-8 ${ttsActive ? 'pb-56' : 'pb-36'}`}>
            <p className={`text-xs font-bold uppercase tracking-wider mb-1 ${t.muted}`}>
              {activeBook.isPublicDomain ? 'Free Public-Domain Classic · ' : ''}
              Chapter {chapterIndex + 1} of {totalChapters}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight mb-6">
              {chapter?.title}
            </h2>
            <article
              className="space-y-5 font-serif"
              style={{ fontSize: `${fontSize}px`, lineHeight: 1.85 }}
            >
              {paragraphs.map((para, i) => {
                const isReadingThis = ttsActive && i === ttsParaIndex;
                return (
                  <p
                    key={i}
                    onClick={() => {
                      if (ttsActive && speechSupported) {
                        speakParagraphsFrom(paragraphs, i, ttsSpeed, ttsVoiceName);
                      }
                    }}
                    className={`rounded-lg transition-colors ${
                      ttsActive ? 'cursor-pointer' : ''
                    } ${
                      isReadingThis
                        ? 'bg-[#d89756]/20 ring-1 ring-[#d89756]/50 px-2.5 py-1.5 -mx-2.5'
                        : ''
                    }`}
                  >
                    {para}
                  </p>
                );
              })}
            </article>
          </main>
        )}

        {/* Docked Listen / Read-Aloud control bar when active */}
        {!activeBook.pdfUrl && ttsActive && speechSupported && (
          <div
            className={`fixed left-0 right-0 z-[25] border-t ${t.border} ${t.bar} backdrop-blur-md px-3 py-2.5 ${
              totalChapters > 1 ? 'bottom-[118px]' : 'bottom-16'
            }`}
          >
            <div className="max-w-2xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleListen}
                  aria-label={ttsPaused ? 'Resume reading aloud' : 'Pause reading aloud'}
                  className="mc-btn-copper w-9 h-9 rounded-full flex items-center justify-center"
                >
                  {ttsPaused ? (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  ) : (
                    <Pause className="w-4 h-4 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={ttsParaIndex <= 0}
                  onClick={() => speakParagraphsFrom(paragraphs, ttsParaIndex - 1, ttsSpeed, ttsVoiceName)}
                  aria-label="Previous paragraph"
                  className={`w-8 h-8 rounded-full border ${t.border} flex items-center justify-center disabled:opacity-35`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={ttsParaIndex >= paragraphs.length - 1}
                  onClick={() => speakParagraphsFrom(paragraphs, ttsParaIndex + 1, ttsSpeed, ttsVoiceName)}
                  aria-label="Next paragraph"
                  className={`w-8 h-8 rounded-full border ${t.border} flex items-center justify-center disabled:opacity-35`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className={`text-[11px] font-mono-tabular pl-1 ${t.muted}`}>
                  {ttsParaIndex + 1}/{paragraphs.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCycleTtsSpeed}
                  className={`h-8 px-2.5 rounded-full border ${t.border} text-[11px] font-bold`}
                >
                  {ttsSpeed}x
                </button>
                {ttsVoices.length > 0 && (
                  <select
                    value={ttsVoiceName}
                    onChange={e => {
                      const nextVoice = e.target.value;
                      setTtsVoiceName(nextVoice);
                      if (ttsActive) {
                        speakParagraphsFrom(paragraphs, ttsParaIndex, ttsSpeed, nextVoice);
                      }
                    }}
                    aria-label="Narrator voice"
                    className={`h-8 max-w-[130px] rounded-full border ${t.border} bg-transparent px-2 text-[11px] font-semibold`}
                  >
                    <option value="" className="bg-[#1a0d12] text-white">Default Voice</option>
                    {ttsVoices.map(v => (
                      <option key={v.name} value={v.name} className="bg-[#1a0d12] text-white">
                        {v.name.slice(0, 22)}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={stopReadAloud}
                  aria-label="Stop listening"
                  className={`w-8 h-8 rounded-full border ${t.border} flex items-center justify-center`}
                >
                  <Square className="w-3 h-3 fill-current" />
                </button>
              </div>
            </div>
          </div>
        )}

        {!activeBook.pdfUrl && totalChapters > 1 && (
          <footer
            className={`fixed bottom-16 left-0 right-0 z-20 border-t ${t.border} ${t.bar} backdrop-blur-md px-3 py-2.5`}
          >
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => goToChapter(chapterIndex - 1)}
                className={`min-h-[40px] px-4 rounded-xl border ${t.border} text-xs font-bold flex items-center gap-1 disabled:opacity-35`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev</span>
              </button>

              <span className={`text-xs font-mono-tabular font-semibold ${t.muted}`}>
                {chapterIndex + 1} / {totalChapters} ·{' '}
                {computeReadingPercent(chapterIndex, totalChapters)}%
              </span>

              <button
                type="button"
                disabled={!hasNext}
                onClick={() => goToChapter(chapterIndex + 1)}
                className="min-h-[40px] px-4 rounded-xl mc-btn-copper text-xs font-bold flex items-center gap-1 disabled:opacity-35"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </footer>
        )}
      </div>
    );
  }

  // ---------------- LIBRARY VIEW ----------------
  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      <header className="sticky top-0 z-20 momi-nav backdrop-blur-xl border-b border-[#d89756]/30 px-3 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back Home"
              className="mc-btn-raised w-9 h-9 rounded-full flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4 momi-gold" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold momi-text flex items-center gap-1.5 leading-tight">
                <BookOpen className="w-4 h-4 momi-gold shrink-0" />
                <span>Ebooks</span>
              </h1>
              <p className="text-[11px] momi-muted leading-none">
                {publicCount > 0
                  ? `${publicCount.toLocaleString()} free public-domain books`
                  : 'Simple royalty-free reading library'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetAddForm();
              setIsAddOpen(true);
            }}
            className="mc-btn-copper min-h-[38px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Book</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
        {/* Clean 3-tab switch */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setMainTab('free')}
            className={`min-h-[42px] rounded-2xl text-xs font-bold transition ${
              mainTab === 'free' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            Read Free
          </button>
          <button
            type="button"
            onClick={() => setMainTab('audio')}
            className={`min-h-[42px] rounded-2xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              mainTab === 'audio' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>Audiobooks</span>
          </button>
          <button
            type="button"
            onClick={() => setMainTab('shelf')}
            className={`min-h-[42px] rounded-2xl text-xs font-bold transition ${
              mainTab === 'shelf' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
            }`}
          >
            My Shelf ({shelfBooks.length})
          </button>
        </div>

        {/* Continue Reading Strip */}
        {lastReadBook && (
          <button
            type="button"
            onClick={() => void openBook(lastReadBook)}
            className="w-full momi-card rounded-2xl border border-[#d89756]/45 p-3 flex items-center gap-3 text-left hover:border-[#eeb97a] transition"
          >
            {lastReadBook.coverUrl ? (
              <img
                src={lastReadBook.coverUrl}
                alt={lastReadBook.title}
                className="w-11 h-16 rounded-lg object-cover border border-[#d89756]/55 shrink-0"
              />
            ) : (
              <div
                className={`w-11 h-16 rounded-lg border border-[#d89756]/55 shrink-0 flex items-center justify-center ${
                  COVER_STYLES[lastReadBook.coverTone]
                }`}
              >
                <BookOpen className="w-5 h-5 text-[#eeb97a]" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider momi-gold">
                Continue Reading
              </p>
              <h2 className="font-display text-sm font-bold momi-text truncate">
                {lastReadBook.title}
              </h2>
              <p className="text-[11px] momi-muted truncate">
                {lastReadBook.pdfUrl
                  ? 'Open PDF document'
                  : lastReadBook.chapters.length > 0
                  ? `Chapter ${(progressMap[lastReadBook.id]?.chapterIndex ?? 0) + 1} of ${
                      lastReadBook.chapters.length
                    }`
                  : lastReadBook.author}
              </p>
            </div>
            <span className="mc-btn-raised px-3 py-1.5 rounded-full text-xs font-bold momi-gold shrink-0">
              Read
            </span>
          </button>
        )}

        {openError && (
          <div className="p-3 rounded-xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
            <span>{openError}</span>
          </div>
        )}

        {/* ── FREE PUBLIC-DOMAIN LIBRARY TAB ── */}
        {mainTab === 'free' ? (
          <div className="space-y-4">
            <form onSubmit={handlePublicSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 momi-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={publicQueryInput}
                  onChange={e => setPublicQueryInput(e.target.value)}
                  placeholder="Search free classics (e.g. Sherlock, Jane Austen, Dracula)..."
                  className="w-full min-h-[44px] rounded-2xl momi-input pl-10 pr-9 text-sm"
                />
                {publicQueryInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setPublicQueryInput('');
                      setPublicSearchActive('');
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 momi-muted hover:momi-text"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="mc-btn-copper min-h-[44px] px-4 rounded-2xl text-xs font-bold shrink-0"
              >
                Search
              </button>
            </form>

            {/* Simple topic tabs */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {PUBLIC_EBOOK_TOPICS.map(t => {
                const active = publicTopic === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPublicTopic(t.id)}
                    className={`shrink-0 min-h-[34px] px-3.5 rounded-full text-xs font-bold transition ${
                      active ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {publicError && (
              <div className="momi-card rounded-2xl p-6 text-center space-y-2 border border-rose-400/40">
                <p className="text-sm font-bold text-rose-200">{publicError}</p>
                <button
                  type="button"
                  onClick={() =>
                    void loadPublicCatalog({
                      search: publicSearchActive,
                      topic: publicTopic,
                      page: 1,
                      append: false,
                    })
                  }
                  className="mc-btn-raised px-4 py-2 rounded-full text-xs font-bold momi-gold"
                >
                  Try Again
                </button>
              </div>
            )}

            {loadingPublic ? (
              <div className="py-16 flex items-center justify-center gap-2 text-xs momi-muted">
                <Loader2 className="w-5 h-5 animate-spin momi-gold" />
                <span>Loading free royalty-free books...</span>
              </div>
            ) : publicBooks.length === 0 ? (
              <div className="momi-card rounded-2xl p-8 text-center space-y-2">
                <BookOpen className="w-8 h-8 momi-gold mx-auto opacity-80" />
                <p className="text-sm font-bold momi-text">No books matched that search</p>
                <p className="text-xs momi-muted">Try another title, author, or category.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {publicBooks.map(book => {
                    const isOpening = openingBookId === book.id;
                    const showImg = Boolean(book.coverUrl) && !failedCovers[book.id];
                    const toneKeys: EbookItem['coverTone'][] = ['maroon', 'emerald', 'midnight', 'amber'];
                    const fallbackTone = toneKeys[book.id % toneKeys.length];
                    const saved = isSavedOnShelf(`gutenberg-${book.id}`);

                    return (
                      <button
                        key={book.id}
                        type="button"
                        disabled={openingBookId !== null}
                        onClick={() => void handleOpenPublicBook(book.id)}
                        className="group momi-card rounded-2xl overflow-hidden border border-[#d89756]/35 hover:border-[#eeb97a] transition text-left flex flex-col disabled:opacity-75"
                      >
                        <div className={`relative aspect-[2/3] w-full overflow-hidden ${COVER_STYLES[fallbackTone]}`}>
                          {showImg ? (
                            <img
                              src={book.coverUrl}
                              alt={book.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedCovers(prev => ({ ...prev, [book.id]: true }))
                              }
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full p-3 flex flex-col justify-end border-l-2 border-[#eeb97a]/50">
                              <h3 className="font-display text-sm font-bold text-[#fff4df] leading-snug line-clamp-3">
                                {book.title}
                              </h3>
                              <p className="text-[11px] text-[#f0ddc1]/80 truncate mt-1">
                                {book.author}
                              </p>
                            </div>
                          )}

                          {saved && (
                            <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/70 border border-[#eeb97a]/70 text-[#eeb97a] flex items-center justify-center">
                              <Bookmark className="w-3 h-3 fill-current" />
                            </span>
                          )}

                          {isOpening && (
                            <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-1.5 text-[#fff4df]">
                              <Loader2 className="w-6 h-6 animate-spin text-[#eeb97a]" />
                              <span className="text-[11px] font-bold">Opening...</span>
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                          <div>
                            <h3 className="font-display text-xs font-bold momi-text line-clamp-2 leading-snug">
                              {book.title}
                            </h3>
                            <p className="text-[11px] momi-muted truncate mt-0.5">
                              {book.author}
                            </p>
                          </div>
                          <div className="flex items-center justify-between text-[10px] momi-gold font-semibold">
                            <span>{formatReads(book.downloadCount)}</span>
                            <span>Read</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {publicHasNext && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      disabled={loadingMorePublic}
                      onClick={() =>
                        void loadPublicCatalog({
                          search: publicSearchActive,
                          topic: publicTopic,
                          page: publicPage + 1,
                          append: true,
                        })
                      }
                      className="mc-btn-raised min-h-[44px] px-6 rounded-full text-xs font-bold momi-gold flex items-center gap-2 disabled:opacity-60"
                    >
                      {loadingMorePublic ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading more books...</span>
                        </>
                      ) : (
                        <span>Load More Free Books</span>
                      )}
                    </button>
                  </div>
                )}

                <p className="text-center text-[11px] momi-muted pt-1">
                  Public-domain royalty-free books provided via Project Gutenberg &amp; Gutendex.
                </p>
              </>
            )}
          </div>
        ) : mainTab === 'audio' ? (
          /* ── FREE HUMAN-NARRATED AUDIOBOOKS TAB (LibriVox / Internet Archive) ── */
          <div className="space-y-4">
            <form onSubmit={handleAudioSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 momi-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={audioQueryInput}
                  onChange={e => setAudioQueryInput(e.target.value)}
                  placeholder="Search free audiobooks (e.g. Sherlock, Jane Austen, Sun Tzu)..."
                  className="w-full min-h-[44px] rounded-2xl momi-input pl-10 pr-9 text-sm"
                />
                {audioQueryInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioQueryInput('');
                      setAudioSearchActive('');
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 momi-muted hover:momi-text"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="mc-btn-copper min-h-[44px] px-4 rounded-2xl text-xs font-bold shrink-0"
              >
                Search
              </button>
            </form>

            {/* Topic filter pills */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {AUDIOBOOK_TOPICS.map(t => {
                const active = audioTopic === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAudioTopic(t.id)}
                    className={`shrink-0 min-h-[34px] px-3.5 rounded-full text-xs font-bold transition ${
                      active ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {audioCount > 0 && !loadingAudio && (
              <p className="text-[11px] momi-muted">
                {audioCount.toLocaleString()} free human-narrated audiobooks ready to stream
              </p>
            )}

            {audioError && (
              <div className="momi-card rounded-2xl p-6 text-center space-y-2 border border-rose-400/40">
                <p className="text-sm font-bold text-rose-200">{audioError}</p>
                <button
                  type="button"
                  onClick={() =>
                    void loadAudioCatalog({
                      search: audioSearchActive,
                      topic: audioTopic,
                      page: 1,
                      append: false,
                    })
                  }
                  className="mc-btn-raised px-4 py-2 rounded-full text-xs font-bold momi-gold"
                >
                  Try Again
                </button>
              </div>
            )}

            {loadingAudio || !audioLoadedOnce ? (
              <div className="py-16 flex items-center justify-center gap-2 text-xs momi-muted">
                <Loader2 className="w-5 h-5 animate-spin momi-gold" />
                <span>Loading free audiobooks...</span>
              </div>
            ) : audiobooks.length === 0 ? (
              <div className="momi-card rounded-2xl p-8 text-center space-y-2">
                <Headphones className="w-8 h-8 momi-gold mx-auto opacity-80" />
                <p className="text-sm font-bold momi-text">No audiobooks matched that search</p>
                <p className="text-xs momi-muted">Try another title, author, or category.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {audiobooks.map(item => {
                    const isOpening = openingAudioId === item.id;
                    const showImg = Boolean(item.coverUrl) && !failedAudioCovers[item.id];
                    const savedProg = audioProgressMap[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={openingAudioId !== null}
                        onClick={() => void handleOpenAudiobook(item.id)}
                        className="group momi-card rounded-2xl overflow-hidden border border-[#d89756]/35 hover:border-[#eeb97a] transition text-left flex flex-col disabled:opacity-75"
                      >
                        <div className="relative aspect-square w-full overflow-hidden bg-[linear-gradient(155deg,#5b0c22_0%,#2b0711_62%,#14040a_100%)]">
                          {showImg ? (
                            <img
                              src={item.coverUrl}
                              alt={item.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedAudioCovers(prev => ({ ...prev, [item.id]: true }))
                              }
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Headphones className="w-10 h-10 text-[#eeb97a]/80" />
                            </div>
                          )}

                          {item.runtime && (
                            <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/75 border border-[#eeb97a]/45 text-[10px] font-mono-tabular font-bold text-[#fff4df]">
                              {item.runtime}
                            </span>
                          )}

                          <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full mc-btn-copper flex items-center justify-center shadow-lg">
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          </span>

                          {isOpening && (
                            <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-1.5 text-[#fff4df]">
                              <Loader2 className="w-6 h-6 animate-spin text-[#eeb97a]" />
                              <span className="text-[11px] font-bold">Opening...</span>
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                          <div>
                            <h3 className="font-display text-xs font-bold momi-text line-clamp-2 leading-snug">
                              {item.title}
                            </h3>
                            <p className="text-[11px] momi-muted truncate mt-0.5">
                              {item.author}
                            </p>
                          </div>
                          <div className="flex items-center justify-between text-[10px] momi-gold font-semibold">
                            <span>{savedProg ? `Track ${savedProg.trackIndex + 1}` : formatReads(item.downloads)}</span>
                            <span>Listen</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {audioHasNext && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      disabled={loadingMoreAudio}
                      onClick={() =>
                        void loadAudioCatalog({
                          search: audioSearchActive,
                          topic: audioTopic,
                          page: audioPage + 1,
                          append: true,
                        })
                      }
                      className="mc-btn-raised min-h-[44px] px-6 rounded-full text-xs font-bold momi-gold flex items-center gap-2 disabled:opacity-60"
                    >
                      {loadingMoreAudio ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading more audiobooks...</span>
                        </>
                      ) : (
                        <span>Load More Audiobooks</span>
                      )}
                    </button>
                  </div>
                )}

                <p className="text-center text-[11px] momi-muted pt-1">
                  Free human-narrated public-domain audiobooks via LibriVox &amp; Internet Archive.
                </p>
              </>
            )}
          </div>
        ) : (
          /* ── MY SHELF TAB (Saved Classics + Starter Guides + Added Books) ── */
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 momi-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={shelfSearch}
                onChange={e => setShelfSearch(e.target.value)}
                placeholder="Search My Shelf..."
                className="w-full min-h-[44px] rounded-2xl momi-input pl-10 pr-4 text-sm"
              />
            </div>

            {loadingShelf ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs momi-muted">
                <Loader2 className="w-4 h-4 animate-spin momi-gold" />
                <span>Loading your shelf...</span>
              </div>
            ) : filteredShelf.length === 0 ? (
              <div className="momi-card rounded-2xl p-8 text-center space-y-2">
                <BookOpen className="w-8 h-8 momi-gold mx-auto opacity-80" />
                <p className="text-sm font-bold momi-text">No books on your shelf yet</p>
                <p className="text-xs momi-muted">
                  Save any classic from Free Library or tap Add Book to add your own.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredShelf.map(book => {
                  const p = progressMap[book.id];
                  const pct =
                    p && !book.pdfUrl && book.chapters.length > 0
                      ? computeReadingPercent(p.chapterIndex, book.chapters.length)
                      : 0;
                  return (
                    <div
                      key={book.id}
                      onClick={() => void openBook(book)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') void openBook(book);
                      }}
                      className="group momi-card rounded-2xl overflow-hidden border border-[#d89756]/35 hover:border-[#eeb97a] transition cursor-pointer flex flex-col"
                    >
                      <div
                        className={`relative aspect-[2/3] overflow-hidden flex flex-col justify-between ${
                          COVER_STYLES[book.coverTone]
                        }`}
                      >
                        {book.coverUrl ? (
                          <img
                            src={book.coverUrl}
                            alt={book.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full p-3.5 flex flex-col justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#eeb97a]/90">
                              {book.pdfUrl ? 'PDF' : book.category}
                            </span>
                            <div className="space-y-1.5 border-l-2 border-[#eeb97a]/60 pl-2.5">
                              <h3 className="font-display text-sm font-bold text-[#fff4df] leading-snug line-clamp-3">
                                {book.title}
                              </h3>
                              <p className="text-[11px] text-[#f0ddc1]/80 truncate">
                                {book.author}
                              </p>
                            </div>
                            <div className="text-[10px] text-[#e5d2b3]/80">
                              {book.pdfUrl
                                ? 'PDF Book'
                                : `${book.chapters.length} ${
                                    book.chapters.length === 1 ? 'chapter' : 'chapters'
                                  }`}
                            </div>
                          </div>
                        )}
                        {!book.isStarter && (
                          <button
                            type="button"
                            onClick={e => void handleDeleteBook(book, e)}
                            aria-label={`Remove ${book.title}`}
                            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-rose-200 hover:bg-rose-900/90 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                        <div>
                          <h3 className="font-display text-xs font-bold momi-text line-clamp-2 leading-snug">
                            {book.title}
                          </h3>
                          <p className="text-[11px] momi-muted truncate mt-0.5">{book.author}</p>
                        </div>
                        {pct > 0 && (
                          <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#eeb97a] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Simple Add Book Modal */}
      {isAddOpen && (
        <div
          onClick={() => !saving && setIsAddOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md momi-modal rounded-t-3xl sm:rounded-3xl border border-[#d89756]/55 p-5 max-h-[90dvh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold momi-gold">Add a Book</h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setIsAddOpen(false)}
                aria-label="Close"
                className="mc-btn-raised w-8 h-8 rounded-full flex items-center justify-center"
              >
                <X className="w-4 h-4 momi-gold" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-400/50 text-rose-100 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={e => void handleSaveBook(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold momi-muted mb-1">Book Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g. Morning Notes"
                  className="w-full min-h-[42px] rounded-xl momi-input px-3.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold momi-muted mb-1">Author</label>
                  <input
                    type="text"
                    value={author}
                    onChange={e => setAuthor(e.target.value)}
                    placeholder="Your name"
                    className="w-full min-h-[42px] rounded-xl momi-input px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold momi-muted mb-1">Category</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value as EbookCategory)}
                    className="w-full min-h-[42px] rounded-xl momi-input px-3 text-sm"
                  >
                    <option value="Stories">Stories</option>
                    <option value="Guides">Guides</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold momi-muted mb-1.5">Cover Color</label>
                <div className="grid grid-cols-4 gap-2">
                  {COVER_SWATCHES.map(sw => (
                    <button
                      key={sw.tone}
                      type="button"
                      onClick={() => setCoverTone(sw.tone)}
                      className={`h-9 rounded-xl border text-[11px] font-bold text-white transition ${
                        COVER_STYLES[sw.tone]
                      } ${
                        coverTone === sw.tone
                          ? 'border-[#f6d4a0] ring-2 ring-[#eeb97a]/70'
                          : 'border-white/20 opacity-80'
                      }`}
                    >
                      {sw.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setInputMode('write')}
                  className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    inputMode === 'write' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Write / Paste</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('file')}
                  className={`min-h-[38px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    inputMode === 'file' ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload File</span>
                </button>
              </div>

              {inputMode === 'write' ? (
                <div>
                  <label className="block text-[11px] momi-muted mb-1">
                    Book Text (start a line with <code className="text-[#eeb97a]">## Title</code> for a new chapter)
                  </label>
                  <textarea
                    rows={6}
                    value={rawText}
                    onChange={e => setRawText(e.target.value)}
                    placeholder={`## Chapter 1\nStart writing your story or guide here...`}
                    className="w-full rounded-xl momi-input p-3 text-sm leading-relaxed"
                  />
                </div>
              ) : (
                <label className="block cursor-pointer rounded-2xl border border-dashed border-[#d89756]/55 bg-black/35 p-5 text-center space-y-1.5 hover:bg-white/[0.03] transition">
                  <input
                    type="file"
                    accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
                    onChange={handlePickFile}
                    className="hidden"
                  />
                  <Upload className="w-6 h-6 momi-gold mx-auto" />
                  <p className="text-xs font-bold momi-text truncate">
                    {selectedFile ? selectedFile.name : 'Choose a .txt, .md, or .pdf file'}
                  </p>
                  <p className="text-[10px] momi-muted">
                    Text files split into readable chapters automatically.
                  </p>
                </label>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-full mc-btn-copper text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-55"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Book</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
