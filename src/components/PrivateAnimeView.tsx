import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { isOwnerEmail } from '../services/supabaseService';
import { MomiThemeMode } from '../lib/theme';
import { ThemeMenuButton } from './ThemeMenuButton';
import { MomiLogo } from './MomiLogo';
import {
  AlertCircle,
  ArrowLeft,
  Film,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';

interface KitsuAnimeItem {
  id: string;
  title: string;
  subtitle: string;
  synopsis: string;
  shortDescription: string;
  rating: string;
  ratingRank: number | null;
  popularityRank: number | null;
  episodeCount: number | null;
  subtype: string;
  status: string;
  ageRating: string;
  startDate: string;
  posterUrl: string;
  coverUrl: string;
  youtubeVideoId: string;
}

interface PrivateAnimeViewProps {
  currentUser: User | null;
  isAdminVerified: boolean;
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onBackHome: () => void;
  onBackAdmin: () => void;
}

const KITSU_TRENDING_URL = 'https://kitsu.io/api/edge/trending/anime';

function sanitizeYouTubeId(raw: unknown): string {
  const val = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{6,20}$/.test(val) ? val : '';
}

function sanitizeImageUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function mapKitsuRecord(row: any): KitsuAnimeItem {
  const attrs = row?.attributes || {};
  const titles = attrs.titles || {};
  const title =
    String(attrs.canonicalTitle || titles.en || titles.en_jp || titles.ja_jp || 'Untitled Anime').trim();
  const subtitle =
    String(titles.ja_jp || titles.en_jp || '').trim() !== title
      ? String(titles.ja_jp || titles.en_jp || '').trim()
      : '';
  const fullSynopsis = String(attrs.synopsis || attrs.description || '').trim();
  const cleanSynopsis = fullSynopsis || 'No synopsis available from Kitsu yet.';
  const shortDescription =
    cleanSynopsis.length > 150 ? `${cleanSynopsis.slice(0, 147).trimEnd()}...` : cleanSynopsis;

  const avgNum = attrs.averageRating ? Number(attrs.averageRating) : NaN;
  const rating = Number.isFinite(avgNum) && avgNum > 0 ? `${avgNum.toFixed(1)}%` : 'Unrated';

  const posterObj = attrs.posterImage || {};
  const coverObj = attrs.coverImage || {};

  return {
    id: String(row?.id || Math.random().toString(36).slice(2)),
    title,
    subtitle,
    synopsis: cleanSynopsis,
    shortDescription,
    rating,
    ratingRank: typeof attrs.ratingRank === 'number' ? attrs.ratingRank : null,
    popularityRank: typeof attrs.popularityRank === 'number' ? attrs.popularityRank : null,
    episodeCount: typeof attrs.episodeCount === 'number' ? attrs.episodeCount : null,
    subtype: String(attrs.subtype || 'Anime').toUpperCase(),
    status: String(attrs.status || '').trim(),
    ageRating: String(attrs.ageRating || '').trim(),
    startDate: String(attrs.startDate || '').trim(),
    posterUrl: sanitizeImageUrl(
      posterObj.large || posterObj.medium || posterObj.original || posterObj.small
    ),
    coverUrl: sanitizeImageUrl(coverObj.large || coverObj.original || coverObj.small),
    youtubeVideoId: sanitizeYouTubeId(attrs.youtubeVideoId),
  };
}

export const PrivateAnimeView: React.FC<PrivateAnimeViewProps> = ({
  currentUser,
  isAdminVerified,
  themeMode,
  onSelectTheme,
  onCycleTheme,
  onBackHome,
  onBackAdmin,
}) => {
  const [authChecking, setAuthChecking] = useState(true);
  const [sessionConfirmedAdmin, setSessionConfirmedAdmin] = useState(false);

  const [animeList, setAnimeList] = useState<KitsuAnimeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAnime, setSelectedAnime] = useState<KitsuAnimeItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Live Supabase Auth gate: verify active authenticated session AND admin/owner role
  useEffect(() => {
    let cancelled = false;

    const verifySupabaseAdmin = async () => {
      if (!isSupabaseConfigured || !isAdminVerified || !currentUser || currentUser.isBanned) {
        if (!cancelled) {
          setSessionConfirmedAdmin(false);
          setAuthChecking(false);
        }
        return;
      }

      try {
        const { data } = await supabase.auth.getSession();
        const authUser = data?.session?.user;
        if (!authUser) {
          if (!cancelled) {
            setSessionConfirmedAdmin(false);
            setAuthChecking(false);
          }
          return;
        }

        const isAuthEmailOwner = isOwnerEmail(authUser.email);
        const matchesCurrentUser = authUser.id === currentUser.id;
        let dbIsAdmin = false;

        if (!isAuthEmailOwner) {
          const { data: prof } = await supabase
            .from('profiles')
            .select('is_admin, is_banned, email')
            .eq('id', authUser.id)
            .maybeSingle();
          dbIsAdmin = Boolean(
            prof &&
              !prof.is_banned &&
              (prof.is_admin || isOwnerEmail(typeof prof.email === 'string' ? prof.email : ''))
          );
        }

        if (!cancelled) {
          setSessionConfirmedAdmin(
            Boolean(matchesCurrentUser && (isAuthEmailOwner || dbIsAdmin))
          );
          setAuthChecking(false);
        }
      } catch {
        if (!cancelled) {
          setSessionConfirmedAdmin(false);
          setAuthChecking(false);
        }
      }
    };

    void verifySupabaseAdmin();
    return () => {
      cancelled = true;
    };
  }, [currentUser, isAdminVerified]);

  const fetchTrendingAnime = useCallback(async () => {
    if (!sessionConfirmedAdmin) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const response = await fetch(KITSU_TRENDING_URL);
      if (!response.ok) {
        throw new Error(`Kitsu API returned status ${response.status}.`);
      }
      const payload = await response.json();
      const rows = Array.isArray(payload?.data) ? payload.data : [];
      setAnimeList(rows.map(mapKitsuRecord));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load trending anime from Kitsu.');
    } finally {
      setLoading(false);
    }
  }, [sessionConfirmedAdmin]);

  useEffect(() => {
    if (sessionConfirmedAdmin) {
      void fetchTrendingAnime();
    }
  }, [sessionConfirmedAdmin, fetchTrendingAnime]);

  const filteredAnime = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return animeList;
    return animeList.filter(
      item =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.synopsis.toLowerCase().includes(q)
    );
  }, [animeList, searchQuery]);

  if (authChecking) {
    return (
      <div className="min-h-[100dvh] w-full momi-shell flex items-center justify-center p-4">
        <div className="flex items-center gap-2.5 text-xs momi-gold font-semibold">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  // Non-admin / unauthenticated users: hide Anime page completely
  if (!sessionConfirmedAdmin) {
    return (
      <div className="min-h-[100dvh] w-full momi-shell flex items-center justify-center p-4">
        <div className="max-w-sm w-full momi-card rounded-3xl p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#4b091a] border border-[#d89756]/60 flex items-center justify-center text-[#eeb97a] shadow-lg">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold momi-gold">Page Unavailable</h1>
            <p className="text-xs momi-muted leading-relaxed">
              This section is currently unavailable. Return to MomiCore Home to continue exploring Studios and Shorts.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[44px] rounded-full mc-btn-copper text-xs font-bold"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  // Selected Anime Detail View (Full Synopsis + YouTube Trailer)
  if (selectedAnime) {
    const posterBroken = !selectedAnime.posterUrl || Boolean(failedImages[`poster-${selectedAnime.id}`]);
    const coverBroken = !selectedAnime.coverUrl || Boolean(failedImages[`cover-${selectedAnime.id}`]);

    return (
      <div className="min-h-[100dvh] w-full momi-shell pb-16">
        <header className="sticky top-0 z-30 momi-header backdrop-blur-xl border-b px-3 sm:px-6 py-2.5">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedAnime(null)}
              className="mc-btn-raised min-h-[40px] px-3.5 rounded-full text-xs font-bold momi-gold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Anime</span>
            </button>

            <span className="font-display text-sm sm:text-base font-bold momi-gold truncate">
              {selectedAnime.title}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <ThemeMenuButton
                themeMode={themeMode}
                onSelectTheme={onSelectTheme}
                onCycleTheme={onCycleTheme}
                compactOnXs
              />
              <button
                type="button"
                onClick={onBackAdmin}
                className="mc-btn-copper min-h-[40px] px-3 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin Control</span>
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
          {/* Optional Wide Cover Banner */}
          {!coverBroken && (
            <div className="relative h-40 sm:h-56 w-full rounded-3xl overflow-hidden border border-[#d89756]/35 bg-black">
              <img
                src={selectedAnime.coverUrl}
                alt={selectedAnime.title}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedImages(prev => ({ ...prev, [`cover-${selectedAnime.id}`]: true }))
                }
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#16060c] via-black/35 to-transparent" />
            </div>
          )}

          {/* Poster + Title + Metadata */}
          <section className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-start">
            <div className="w-44 sm:w-52 md:w-full mx-auto md:mx-0 aspect-[2/3] rounded-2xl overflow-hidden border border-[#d89756]/45 bg-[#1b080e] shadow-xl">
              {posterBroken ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-gradient-to-br from-[#4b091a] via-[#1d0810] to-[#04231a]">
                  <Film className="w-8 h-8 momi-gold" />
                  <span className="text-xs font-bold momi-text line-clamp-3">
                    {selectedAnime.title}
                  </span>
                </div>
              ) : (
                <img
                  src={selectedAnime.posterUrl}
                  alt={selectedAnime.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages(prev => ({ ...prev, [`poster-${selectedAnime.id}`]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs momi-gold font-semibold">
                  <span>Private Admin Preview</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedAnime.subtype}</span>
                  {selectedAnime.status && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{selectedAnime.status}</span>
                    </>
                  )}
                </div>

                <h1 className="font-display text-2xl sm:text-3xl font-bold momi-text leading-tight">
                  {selectedAnime.title}
                </h1>

                {selectedAnime.subtitle && (
                  <p className="text-xs sm:text-sm momi-muted">{selectedAnime.subtitle}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm font-mono-tabular momi-text border-y momi-border py-3">
                <span className="inline-flex items-center gap-1 font-bold momi-gold">
                  <Star className="w-4 h-4 fill-[#eab97c] text-[#eab97c]" />
                  <span>{selectedAnime.rating}</span>
                </span>
                {selectedAnime.episodeCount !== null && (
                  <>
                    <span className="momi-muted" aria-hidden="true">·</span>
                    <span>{selectedAnime.episodeCount} Episodes</span>
                  </>
                )}
                {selectedAnime.ratingRank !== null && (
                  <>
                    <span className="momi-muted" aria-hidden="true">·</span>
                    <span>Rank #{selectedAnime.ratingRank}</span>
                  </>
                )}
                {selectedAnime.ageRating && (
                  <>
                    <span className="momi-muted" aria-hidden="true">·</span>
                    <span>Rated {selectedAnime.ageRating}</span>
                  </>
                )}
                {selectedAnime.startDate && (
                  <>
                    <span className="momi-muted" aria-hidden="true">·</span>
                    <span>{selectedAnime.startDate}</span>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-base font-bold momi-gold">Full Synopsis</h2>
                <p className="text-sm leading-relaxed momi-text whitespace-pre-line">
                  {selectedAnime.synopsis}
                </p>
              </div>
            </div>
          </section>

          {/* YouTube Trailer */}
          <section className="momi-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold momi-gold flex items-center gap-2">
                <Play className="w-4 h-4 fill-current" />
                <span>YouTube Trailer</span>
              </h2>
              {selectedAnime.youtubeVideoId && (
                <span className="text-[11px] font-mono-tabular momi-muted">
                  ID: {selectedAnime.youtubeVideoId}
                </span>
              )}
            </div>

            {selectedAnime.youtubeVideoId ? (
              <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#d89756]/35">
                <iframe
                  title={`${selectedAnime.title} YouTube trailer`}
                  src={`https://www.youtube-nocookie.com/embed/${selectedAnime.youtubeVideoId}?rel=0`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="rounded-2xl border momi-border bg-black/25 p-8 text-center space-y-1.5">
                <Film className="w-8 h-8 momi-gold mx-auto opacity-80" />
                <p className="text-sm font-semibold momi-text">No YouTube trailer available</p>
                <p className="text-xs momi-muted">
                  Kitsu did not provide a YouTube trailer ID for this title.
                </p>
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }

  // Main Private Anime Grid View
  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-16">
      <header className="sticky top-0 z-30 momi-header backdrop-blur-xl border-b px-3 sm:px-6 py-2.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <MomiLogo size={32} />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-base sm:text-lg font-bold momi-gold truncate">
                  Anime
                </span>
                <span className="text-[11px] font-semibold momi-muted whitespace-nowrap">
                  · Admin Private
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
              compactOnXs
            />
            <button
              type="button"
              onClick={onBackAdmin}
              className="mc-btn-raised min-h-[38px] px-3 rounded-full text-xs font-semibold momi-gold flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin Control</span>
              <span className="sm:hidden">Admin</span>
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="mc-btn-copper min-h-[38px] px-3 rounded-full text-xs font-bold whitespace-nowrap"
            >
              Home
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Search & Refresh Controls */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold momi-gold">
              Trending Anime
            </h1>
            <p className="text-xs momi-muted mt-0.5">
              Private admin preview powered by Kitsu · Tap any card for full synopsis & trailer
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 momi-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Filter anime titles..."
                className="w-full min-h-[42px] rounded-xl momi-input pl-9 pr-3 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchTrendingAnime()}
              disabled={loading}
              aria-label="Refresh trending anime"
              className="mc-btn-raised min-h-[42px] min-w-[42px] px-3 rounded-xl flex items-center justify-center text-xs font-bold momi-gold shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </section>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchTrendingAnime()}
              className="mc-btn-copper px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {loading && animeList.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs momi-muted">
            <Loader2 className="w-7 h-7 animate-spin momi-gold" />
            <span>Loading trending anime from Kitsu...</span>
          </div>
        ) : filteredAnime.length === 0 ? (
          <div className="momi-card rounded-2xl p-10 text-center space-y-2">
            <Film className="w-8 h-8 momi-gold mx-auto opacity-80" />
            <p className="text-sm font-semibold momi-text">No anime matched your filter</p>
            <p className="text-xs momi-muted">Try clearing your filter or refreshing Kitsu trending titles.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAnime.map(item => {
              const imgFailed = !item.posterUrl || Boolean(failedImages[`card-${item.id}`]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedAnime(item);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="momi-card rounded-2xl overflow-hidden text-left flex flex-col group hover:border-[#eab97c]/75 transition"
                >
                  <div className="relative h-64 w-full bg-[#19070d] overflow-hidden">
                    {imgFailed ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-gradient-to-br from-[#4b091a] via-[#1d0810] to-[#04231a]">
                        <Film className="w-8 h-8 momi-gold" />
                        <span className="text-xs font-bold momi-text line-clamp-2">{item.title}</span>
                      </div>
                    ) : (
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        onError={() =>
                          setFailedImages(prev => ({ ...prev, [`card-${item.id}`]: true }))
                        }
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-xs text-white font-mono-tabular">
                      <span className="inline-flex items-center gap-1 font-bold text-[#f4cf8e]">
                        <Star className="w-3.5 h-3.5 fill-[#f4cf8e] text-[#f4cf8e]" />
                        <span>{item.rating}</span>
                      </span>
                      {item.episodeCount !== null && (
                        <span className="text-[11px] text-white/85">
                          {item.episodeCount} eps
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 space-y-1.5 flex-1 flex flex-col">
                    <h2 className="font-display text-base font-bold momi-text line-clamp-1 group-hover:momi-gold transition-colors">
                      {item.title}
                    </h2>
                    <p className="text-xs momi-muted leading-relaxed line-clamp-3 flex-1">
                      {item.shortDescription}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
