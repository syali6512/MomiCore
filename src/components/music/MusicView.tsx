import React, { useCallback, useEffect, useState } from 'react';
import {
  AudiusTrack,
  fetchTrendingAudiusTracks,
  formatTrackDuration,
  searchAudiusTracks,
} from '../../services/audiusApi';
import { MomiThemeMode } from '../../lib/theme';
import { ThemeMenuButton } from '../ThemeMenuButton';
import { MomiLogo } from '../MomiLogo';
import {
  AlertCircle,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

interface MusicViewProps {
  currentTrack: AudiusTrack | null;
  isPlaying: boolean;
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onPlayTrack: (track: AudiusTrack, playlist: AudiusTrack[]) => void;
  onBackHome: () => void;
}

export const MusicView: React.FC<MusicViewProps> = ({
  currentTrack,
  isPlaying,
  themeMode,
  onSelectTheme,
  onCycleTheme,
  onPlayTrack,
  onBackHome,
}) => {
  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});

  const loadTrending = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    setActiveQuery('');
    try {
      const list = await fetchTrendingAudiusTracks(20);
      setTracks(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load trending music from Audius.');
      setTracks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTrending();
  }, [loadTrending]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      void loadTrending();
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setActiveQuery(q);
    try {
      const results = await searchAudiusTracks(q);
      setTracks(results);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not search songs on Audius.');
      setTracks([]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearSearch = () => {
    setSearchInput('');
    void loadTrending();
  };

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-44">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 momi-header backdrop-blur-xl border-b px-3 sm:px-6 py-2.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <MomiLogo size={32} />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <Music className="w-4 h-4 momi-gold shrink-0" />
                <span className="font-display text-base sm:text-lg font-bold momi-gold truncate">
                  Music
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
              onClick={onBackHome}
              className="mc-btn-copper min-h-[38px] px-3 rounded-full text-xs font-bold whitespace-nowrap"
            >
              Home
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 space-y-5">
        {/* Top Search Bar (Audius Search API) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold momi-gold">
                {activeQuery ? `Results for "${activeQuery}"` : 'Trending Music'}
              </h1>
              <p className="text-xs momi-muted mt-0.5">
                Streamed live from Audius
              </p>
            </div>

            <button
              type="button"
              onClick={() => (activeQuery ? void handleSearch() : void loadTrending())}
              disabled={loading}
              aria-label="Refresh music"
              className="mc-btn-raised min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center momi-gold shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <form onSubmit={e => void handleSearch(e)} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 momi-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Search songs, artists on Audius..."
                aria-label="Search songs"
                className="w-full min-h-[44px] rounded-full momi-input pl-10 pr-10 text-xs sm:text-sm"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center momi-muted"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="mc-btn-copper min-h-[44px] px-4 rounded-full text-xs font-bold whitespace-nowrap"
            >
              Search
            </button>
          </form>
        </section>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-950/85 border border-rose-400/50 text-rose-100 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => (activeQuery ? void handleSearch() : void loadTrending())}
              className="mc-btn-copper px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs momi-muted">
            <Loader2 className="w-7 h-7 animate-spin momi-gold" />
            <span>{activeQuery ? 'Searching Audius...' : 'Loading trending songs...'}</span>
          </div>
        ) : tracks.length === 0 ? (
          <div className="momi-card rounded-2xl p-10 text-center space-y-2">
            <Music className="w-8 h-8 momi-gold mx-auto opacity-80" />
            <p className="text-sm font-semibold momi-text">No songs found</p>
            <p className="text-xs momi-muted">
              {activeQuery
                ? 'Try another title or artist name.'
                : 'Tap refresh to retry loading trending songs.'}
            </p>
            {activeQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-2 mc-btn-raised min-h-[38px] px-4 rounded-full text-xs font-bold momi-gold"
              >
                Back to Trending
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {tracks.map(track => {
              const isCurrent = currentTrack?.id === track.id;
              const isTrackPlaying = isCurrent && isPlaying;
              const imgBroken = !track.coverUrl || Boolean(failedCovers[track.id]);

              return (
                <article
                  key={track.id}
                  className={`momi-card rounded-2xl overflow-hidden flex flex-col transition ${
                    isCurrent
                      ? 'border-[#eab97c] ring-1 ring-[#eab97c]/70'
                      : 'hover:border-[#d89756]/70'
                  }`}
                >
                  {/* Cover Image */}
                  <div className="relative aspect-square w-full bg-[#1a080e] overflow-hidden">
                    {imgBroken ? (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#4b091a] via-[#1f0911] to-[#062e22]">
                        <Music className="w-10 h-10 momi-gold opacity-85" />
                      </div>
                    ) : (
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        onError={() =>
                          setFailedCovers(prev => ({ ...prev, [track.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

                    {track.durationSeconds > 0 && (
                      <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-mono-tabular font-semibold text-white">
                        {formatTrackDuration(track.durationSeconds)}
                      </span>
                    )}
                  </div>

                  {/* Title, Artist, Play Button */}
                  <div className="p-3 flex flex-col gap-2.5 flex-1">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-xs sm:text-sm font-bold momi-text line-clamp-1">
                        {track.title}
                      </h2>
                      <p className="text-[11px] momi-muted truncate mt-0.5">
                        {track.artistName}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, tracks)}
                      aria-label={isTrackPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                      className={`w-full min-h-[36px] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                        isCurrent ? 'mc-btn-copper' : 'mc-btn-raised momi-gold hover:brightness-110'
                      }`}
                    >
                      {isTrackPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
