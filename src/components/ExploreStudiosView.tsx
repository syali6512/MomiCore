import React, { useEffect, useState } from 'react';
import { User } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { MomiThemeMode, formatThemeModeLabel } from '../lib/theme';
import { MomiLogo } from './MomiLogo';
import { VerifiedBadge } from './VerifiedBadge';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import {
  Calendar,
  Compass,
  Film,
  Play,
  Search,
  SunMoon,
  Users,
} from 'lucide-react';

interface ExploreStudioItem {
  id: string;
  name: string;
  username: string;
  avatar: string;
  coverUrl: string;
  category: string;
  followersLabel: string;
  bio: string;
  isVerified: boolean;
}

interface ExploreStudiosViewProps {
  currentUser: User | null;
  initialQuery?: string;
  themeMode: MomiThemeMode;
  onCycleTheme: () => void;
  onOpenShorts: () => void;
  onOpenJanuary13: () => void;
  onOpenAuth: () => void;
}

const STUDIO_CATEGORIES = ['All', 'Cinema', 'Travel', 'Fashion', 'Culinary', 'Music', 'Learning'];

const FEATURED_STUDIOS: ExploreStudioItem[] = [
  {
    id: 'dir-aria',
    name: 'Aria Lens',
    username: 'aria.lens',
    avatar: '/media/posters/poster_travel_expedition.jpg',
    coverUrl: '/media/posters/poster_travel_expedition.jpg',
    category: 'Travel',
    followersLabel: '142K followers',
    bio: 'Mediterranean coastal cinematography & landscape stories.',
    isVerified: true,
  },
  {
    id: 'dir-kai',
    name: 'Kai Creates',
    username: 'kai.creates',
    avatar: '/media/posters/poster_cinema_horizon.jpg',
    coverUrl: '/media/posters/poster_cinema_horizon.jpg',
    category: 'Cinema',
    followersLabel: '185K followers',
    bio: 'Anamorphic short films and behind-the-lens craft from Kyoto.',
    isVerified: true,
  },
  {
    id: 'dir-mia',
    name: 'Mia Films',
    username: 'mia.films',
    avatar: '/media/posters/poster_fashion_atelier.jpg',
    coverUrl: '/media/posters/poster_fashion_atelier.jpg',
    category: 'Fashion',
    followersLabel: '128K followers',
    bio: 'Atelier lookbooks, editorial reels, and studio design.',
    isVerified: true,
  },
  {
    id: 'dir-leo',
    name: 'Leo Travels',
    username: 'leo.travels',
    avatar: '/media/posters/poster_drama_courtyard.jpg',
    coverUrl: '/media/posters/poster_drama_courtyard.jpg',
    category: 'Travel',
    followersLabel: '96K followers',
    bio: 'Slow-travel expeditions across alpine passes & historic towns.',
    isVerified: true,
  },
  {
    id: 'dir-nova',
    name: 'Nova Studio',
    username: 'nova.studio',
    avatar: '/media/posters/poster_music_nocturne.jpg',
    coverUrl: '/media/posters/poster_music_nocturne.jpg',
    category: 'Music',
    followersLabel: '210K followers',
    bio: 'Nocturnal studio sessions, acoustic scores, and sound design.',
    isVerified: true,
  },
  {
    id: 'dir-academy',
    name: 'Amina Academy',
    username: 'amina.studio',
    avatar: '/media/posters/poster_academy_studio.jpg',
    coverUrl: '/media/posters/poster_academy_studio.jpg',
    category: 'Learning',
    followersLabel: '64K followers',
    bio: 'Creator workshops on color grading, editing & storytelling.',
    isVerified: true,
  },
];

export const ExploreStudiosView: React.FC<ExploreStudiosViewProps> = ({
  currentUser,
  initialQuery = '',
  themeMode,
  onCycleTheme,
  onOpenShorts,
  onOpenJanuary13,
  onOpenAuth,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState('All');
  const [studios, setStudios] = useState<ExploreStudioItem[]>(FEATURED_STUDIOS);
  const [followed, setFollowed] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('momicore_followed_studios');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    (async () => {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('id, username, name, avatar, banner_url, bio, is_verified')
          .order('created_at', { ascending: false })
          .limit(18);
        if (!active || !Array.isArray(data) || data.length === 0) return;
        const dbItems: ExploreStudioItem[] = data
          .filter((p: any) => p?.id && p?.username)
          .map((p: any) => ({
            id: String(p.id),
            name: String(p.name || p.username),
            username: String(p.username),
            avatar: sanitizeMediaSrc(p.avatar, '/media/posters/poster_cinema_horizon.jpg'),
            coverUrl: sanitizeMediaSrc(p.banner_url, '/media/posters/poster_cinema_horizon.jpg'),
            category: 'Cinema',
            followersLabel: p.is_verified ? 'Verified Studio' : 'Creator Studio',
            bio: String(p.bio || 'MomiCore Pioneer Studio'),
            isVerified: Boolean(p.is_verified),
          }));

        setStudios([
          ...dbItems,
          ...FEATURED_STUDIOS.filter(f => !dbItems.some(d => d.username === f.username)),
        ]);
      } catch {
        // Ignore silent fetch errors
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const toggleFollow = (id: string) => {
    setFollowed(prev => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem('momicore_followed_studios', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const filteredStudios = studios.filter(s => {
    const matchesCat =
      activeCategory === 'All' || s.category.toLowerCase() === activeCategory.toLowerCase();
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.bio.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      {/* Header */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MomiLogo size={32} />
            <div className="leading-none">
              <h1 className="font-display text-base font-bold momi-gold flex items-center gap-1.5">
                <Compass className="w-4 h-4" />
                <span>Explore Studios</span>
              </h1>
              <span className="text-[10px] momi-muted block mt-0.5">
                Discover verified creators &amp; reels
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenJanuary13}
              className="mc-btn-copper h-9 px-2.5 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Jan 13</span>
            </button>

            <button
              type="button"
              onClick={onCycleTheme}
              className="mc-btn-raised h-9 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <SunMoon className="w-3.5 h-3.5 momi-gold" />
              <span>{formatThemeModeLabel(themeMode)}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-3 sm:px-4 pt-3.5 space-y-4">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-3 w-4 h-4 momi-gold pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search Studios, creators, categories..."
            className="w-full min-h-[42px] rounded-full momi-input pl-10 pr-4 text-xs"
          />
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {STUDIO_CATEGORIES.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[34px] px-3.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 ${
                activeCategory === cat ? 'mc-btn-copper' : 'mc-btn-raised momi-muted'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Compact Jan 13 First 100 Pioneers Highlight Card */}
        <section className="momi-hero rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] momi-gold">
              First 100 Pioneers · Jan 13, 2027
            </p>
            <h2 className="font-display text-sm sm:text-base font-bold momi-text">
              Upload 5 videos to earn Verified + <span className="mc-copper-glow">EXTRA 25%</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenJanuary13}
            className="mc-btn-copper px-3.5 py-2 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0"
          >
            Read More
          </button>
        </section>

        {/* Studios Directory */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold momi-text flex items-center gap-1.5">
              <Users className="w-4 h-4 momi-gold" />
              <span>Studios ({filteredStudios.length})</span>
            </h2>
            <button
              type="button"
              onClick={onOpenShorts}
              className="text-xs font-semibold momi-gold flex items-center gap-1 hover:underline"
            >
              <Film className="w-3.5 h-3.5" />
              <span>Watch Shorts</span>
            </button>
          </div>

          {filteredStudios.length === 0 ? (
            <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted">
              No Studios matched &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredStudios.map(studio => {
                const isFollowing = Boolean(followed[studio.id]);
                return (
                  <article key={studio.id} className="momi-card rounded-2xl overflow-hidden flex flex-col">
                    <div className="relative h-20 bg-black overflow-hidden">
                      <img
                        src={studio.coverUrl}
                        alt={studio.name}
                        className="w-full h-full object-cover opacity-85"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/65 border border-[#d89756]/45 text-[10px] font-semibold text-[#eeb97a]">
                        {studio.category}
                      </span>
                    </div>

                    <div className="px-3.5 pb-3.5 -mt-6 relative z-10 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="flex items-end justify-between gap-2">
                        <img
                          src={studio.avatar}
                          alt={studio.name}
                          className="w-12 h-12 rounded-full object-cover border-2 border-[#d89756] bg-black"
                        />
                        <button
                          type="button"
                          onClick={() => toggleFollow(studio.id)}
                          className={`min-h-[32px] px-3.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                            isFollowing ? 'mc-btn-raised momi-gold' : 'mc-btn-copper'
                          }`}
                        >
                          {isFollowing ? 'Following' : 'Follow'}
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-1">
                          <h3 className="text-sm font-bold momi-text truncate">{studio.name}</h3>
                          <VerifiedBadge isVerified={studio.isVerified} mode="icon" />
                        </div>
                        <p className="text-[11px] momi-gold font-mono-tabular">
                          @{studio.username} · {studio.followersLabel}
                        </p>
                        <p className="text-xs momi-muted line-clamp-2 leading-relaxed">
                          {studio.bio}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Shorts CTA */}
        {!currentUser && (
          <div className="momi-surface rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-bold momi-text">Start your MomiCore Studio</p>
              <p className="momi-muted">Join the First 100 Pioneers today.</p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mc-btn-copper px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Join Now</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
