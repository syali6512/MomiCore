import React, { useEffect, useState, useCallback, useRef } from 'react';
import { AppCountdown, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useRealtimeVisitors, formatDurationCompact, getOrCreateVisitorId } from '../lib/visitorTracker';
import { SHOWCASE_PROFILES } from '../data/showcaseProfiles';
import { AdsterraNativeBanner } from './AdsterraNativeBanner';
import { VerifiedBadge } from './VerifiedBadge';
import { downloadImageWithSoftWatermark } from '../utils/watermark';
import { sanitizeMediaSrc, sanitizeHttpUrl } from '../utils/safeUrl';
import {
  DEFAULT_LAUNCH_ENDS_AT,
  getUmmAlQuraHijriDate,
  normalizeCountdownTarget,
} from '../utils/hijriDate';
import {
  Bell,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Film,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Download,
  LogOut,
  Users,
  Clock,
  Eye,
  X,
  Link as LinkIcon,
  Mail,
  User as UserIcon,
  Layers,
  ExternalLink,
  Play,
} from 'lucide-react';

export interface CreatorMonetizationRow {
  id: string;
  creator: string;
  status: string;
  monetized: string;
  source?: 'submission' | 'partner';
  createdAt?: string;
}

export interface JoinedCreatorPublic {
  id: string;
  creatorName: string;
  createdAt: string;
}

export interface ShowcaseEntryItem {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorUsername: string;
  creatorAvatar: string;
  niche: string;
  title: string;
  description: string;
  imageUrl: string;
  videoLink?: string;
  createdAt: string;
}

export interface ShowcaseUserItem {
  id: string;
  username: string;
  name: string;
  avatar: string;
  role: string;
  category: string;
  bio: string;
  defaultCover: string;
  sampleTitle: string;
  sampleContent: string;
  isVerified: boolean;
  isMonetized: boolean;
  createdAt: string;
}

interface LandingPageViewProps {
  currentUser: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenShorts?: () => void;
  isOwnerPreview?: boolean;
  onExitOwnerPreview?: () => void;
}

const MC_LOGO_SRC =
  '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';

interface TrackableAnalyticsEvent {
  eventType: 'impression' | 'post_open' | 'save_offline' | 'link_click' | 'niche_view';
  postId?: string;
  creatorId?: string;
  niche?: string;
  title?: string;
}

async function sendAnalyticsEvents(events: TrackableAnalyticsEvent[]): Promise<void> {
  if (events.length === 0) return;
  try {
    const visitorId = getOrCreateVisitorId();
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, events }),
      keepalive: true,
    });
  } catch {
    // Non-blocking analytics beacon
  }
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  currentUser,
  onOpenAuth,
  onLogout,
  onOpenShorts,
  isOwnerPreview = false,
  onExitOwnerPreview,
}) => {
  const [countdown, setCountdown] = useState<AppCountdown>({
    id: 'primary',
    title: 'MomiCore Live Countdown',
    subtitle: 'Tuesday, January 12, 2027 · 12:00 AM',
    endsAt: '2027-01-12T00:00:00',
    isActive: true,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [logoTapCount, setLogoTapCount] = useState(0);

  // Waitlist ("Be First. Join MomiCore.")
  const [waitlistCreatorName, setWaitlistCreatorName] = useState('');
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistFeedback, setWaitlistFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Public Creator | Status | Monetized table & Public Joined Creators list
  const [creatorTableRows, setCreatorTableRows] = useState<CreatorMonetizationRow[]>([]);
  const [joinedCreators, setJoinedCreators] = useState<JoinedCreatorPublic[]>([]);

  // Submit Your Video form (Name + Email + Video Link only)
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [submitName, setSubmitName] = useState('');
  const [submitEmail, setSubmitEmail] = useState('');
  const [submitVideoLink, setSubmitVideoLink] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Showcase Creators by Separate Niche
  const [showcaseUsers, setShowcaseUsers] = useState<ShowcaseUserItem[] | null>(null);
  const [showcaseEntries, setShowcaseEntries] = useState<ShowcaseEntryItem[]>([]);
  const [selectedNiche, setSelectedNiche] = useState<string>('ALL');
  const [selectedPoster, setSelectedPoster] = useState<ShowcaseEntryItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const showcaseSectionRef = useRef<HTMLElement | null>(null);
  const seenPostImpressionsRef = useRef<Set<string>>(new Set());
  const pendingImpressionsRef = useRef<Map<string, TrackableAnalyticsEvent>>(new Map());
  const impressionFlushTimerRef = useRef<number | null>(null);

  const { stats, visitDurationSeconds } = useRealtimeVisitors();

  const loadLandingData = useCallback(async () => {
    try {
      const cd = await supabaseService.getCountdown();
      if (cd?.endsAt) setCountdown(cd);
    } catch {
      // Keep default Tuesday, January 12, 2027 target
    }

    try {
      const [usersRes, scRes, tableRes, joinedRes] = await Promise.all([
        fetch('/api/landing/showcase-users'),
        fetch('/api/landing/showcase'),
        fetch('/api/landing/creator-monetization-table'),
        fetch('/api/landing/joined-creators'),
      ]);
      if (usersRes.ok) {
        const users = await usersRes.json();
        if (Array.isArray(users)) setShowcaseUsers(users);
      }
      if (scRes.ok) {
        const items = await scRes.json();
        if (Array.isArray(items)) setShowcaseEntries(items);
      }
      if (tableRes.ok) {
        const rows = await tableRes.json();
        if (Array.isArray(rows)) setCreatorTableRows(rows);
      }
      if (joinedRes.ok) {
        const creators = await joinedRes.json();
        if (Array.isArray(creators)) setJoinedCreators(creators);
      }
    } catch {
      // Fallback below if network temporarily busy
    }
  }, []);

  useEffect(() => {
    void loadLandingData();

    const onUpdated = () => {
      void loadLandingData();
    };
    window.addEventListener('momicore-countdown-updated', onUpdated);
    window.addEventListener('momicore-landing-data-updated', onUpdated);

    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured) {
      channel = supabase
        .channel('momicore-landing-countdown')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_countdown' }, () => {
          void loadLandingData();
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('momicore-countdown-updated', onUpdated);
      window.removeEventListener('momicore-landing-data-updated', onUpdated);
      if (channel) supabase.removeChannel(channel);
    };
  }, [loadLandingData]);

  // Live 1-second tick for countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const targetStr = normalizeCountdownTarget(countdown.endsAt);
  const launchDateObj = (() => {
    const d = new Date(targetStr);
    return Number.isNaN(d.getTime()) ? new Date(DEFAULT_LAUNCH_ENDS_AT) : d;
  })();
  const targetMs = launchDateObj.getTime();
  const diffMs = Number.isNaN(targetMs) ? 0 : Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const formattedEndDate = launchDateObj.toLocaleString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  const launchHijri = getUmmAlQuraHijriDate(launchDateObj);
  const todayDateObj = new Date(nowMs);
  const todayGregorian = todayDateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const todayHijri = getUmmAlQuraHijriDate(todayDateObj);

  const handleSecretOwnerLogoTap = () => {
    const next = logoTapCount + 1;
    if (next >= 5) {
      setLogoTapCount(0);
      onOpenAuth();
      return;
    }
    setLogoTapCount(next);
    window.setTimeout(() => {
      setLogoTapCount(c => (c === next ? 0 : c));
    }, 2000);
  };

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaitlistFeedback(null);
    const cleanEmail = waitlistEmail.trim().toLowerCase();
    const cleanCreatorName = waitlistCreatorName.trim().slice(0, 80);
    if (!cleanCreatorName) {
      setWaitlistFeedback({ type: 'error', text: 'Please enter your Creator Name.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setWaitlistFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    setWaitlistLoading(true);
    try {
      const res = await fetch('/api/landing/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creatorName: cleanCreatorName, email: cleanEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save your email.');
      }

      if (isSupabaseConfigured) {
        supabase
          .from('waitlist_emails')
          .insert({ email: cleanEmail, creator_name: cleanCreatorName })
          .then(() => {}, () => {});
      }

      void loadLandingData();
      setWaitlistCreatorName('');
      setWaitlistEmail('');
      setWaitlistFeedback({
        type: 'success',
        text: data.alreadyJoined
          ? `Welcome back, ${cleanCreatorName}! Your email is saved for launch updates.`
          : `Welcome ${cleanCreatorName}! Your Creator Name & email are saved for launch updates.`,
      });
    } catch (err: any) {
      setWaitlistFeedback({
        type: 'error',
        text: err?.message || 'Unable to register email right now. Please try again.',
      });
    } finally {
      setWaitlistLoading(false);
    }
  };

  const handleSubmitVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitFeedback(null);

    if (!submitName.trim()) {
      setSubmitFeedback({ type: 'error', text: 'Please enter your name.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitEmail.trim())) {
      setSubmitFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (!/^https?:\/\/.+/i.test(submitVideoLink.trim())) {
      setSubmitFeedback({ type: 'error', text: 'Please enter a valid video link starting with https:// or http://.' });
      return;
    }

    setSubmitLoading(true);
    try {
      const payload = {
        name: submitName.trim(),
        email: submitEmail.trim().toLowerCase(),
        videoLink: submitVideoLink.trim(),
      };
      const res = await fetch('/api/landing/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not submit video link.');
      }

      if (isSupabaseConfigured) {
        supabase
          .from('video_submissions')
          .insert({
            name: payload.name,
            email: payload.email,
            video_link: payload.videoLink,
            status: 'pending',
          })
          .then(() => {}, () => {});
      }

      void loadLandingData();
      setSubmitName('');
      setSubmitEmail('');
      setSubmitVideoLink('');
      setSubmitFeedback({
        type: 'success',
        text: 'Video link saved privately for founder review! If your video is approved, your channel will be monetized from the first day as we launch.',
      });
    } catch (err: any) {
      setSubmitFeedback({
        type: 'error',
        text: err?.message || 'Unable to submit right now. Please try again.',
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleSaveOffline = async (
    id: string,
    url: string,
    title: string,
    trackMeta?: Omit<TrackableAnalyticsEvent, 'eventType'>
  ) => {
    setDownloadingId(id);
    try {
      const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'momicore';
      await downloadImageWithSoftWatermark(url, `${safeName}-momicore.jpg`);
      if (trackMeta?.postId) {
        void sendAnalyticsEvents([{ eventType: 'save_offline', ...trackMeta }]);
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenPoster = (entry: ShowcaseEntryItem) => {
    setSelectedPoster(entry);
    void sendAnalyticsEvents([
      {
        eventType: 'post_open',
        postId: entry.id,
        creatorId: entry.creatorId,
        niche: entry.niche,
        title: entry.title,
      },
    ]);
  };

  const handleSelectNiche = (nicheName: string) => {
    setSelectedNiche(nicheName);
    if (nicheName !== 'ALL') {
      const matchedPersona = (showcaseUsers ?? []).find(u => u.category === nicheName);
      void sendAnalyticsEvents([
        {
          eventType: 'niche_view',
          creatorId: matchedPersona?.id,
          niche: nicheName,
          title: nicheName,
        },
      ]);
    }
  };

  const activeShowcaseUsers: ShowcaseUserItem[] =
    showcaseUsers !== null
      ? showcaseUsers
      : SHOWCASE_PROFILES.map(p => ({
          id: p.id,
          username: p.username,
          name: p.name,
          avatar: p.avatar,
          role: p.role,
          category: p.category,
          bio: p.bio,
          defaultCover: p.defaultCover,
          sampleTitle: p.sampleTitle,
          sampleContent: p.sampleContent,
          isVerified: p.isVerified ?? true,
          isMonetized: true,
          createdAt: '2026-12-01T10:00:00.000Z',
        }));

  // Group showcase entries strictly by separate creator niche
  const nicheSections = activeShowcaseUsers.map(persona => {
    const entries = showcaseEntries.filter(
      item => item.creatorId === persona.id || item.niche.toLowerCase() === persona.category.toLowerCase()
    );
    const itemsToShow: ShowcaseEntryItem[] =
      entries.length > 0
        ? entries
        : [
            {
              id: `default_${persona.id}`,
              creatorId: persona.id,
              creatorName: persona.name,
              creatorUsername: persona.username,
              creatorAvatar: persona.avatar,
              niche: persona.category,
              title: persona.sampleTitle,
              description: persona.sampleContent,
              imageUrl: persona.defaultCover,
              createdAt: persona.createdAt || new Date().toISOString(),
            },
          ];
    return { persona, items: itemsToShow };
  });

  const visibleNicheSections =
    selectedNiche === 'ALL'
      ? nicheSections
      : nicheSections.filter(sec => sec.persona.category === selectedNiche);

  // Real viewport impression tracking for showcase posts via IntersectionObserver
  useEffect(() => {
    const rootEl = showcaseSectionRef.current;
    if (!rootEl || typeof IntersectionObserver === 'undefined') return;

    const flushImpressions = () => {
      impressionFlushTimerRef.current = null;
      if (pendingImpressionsRef.current.size === 0) return;
      const batch = Array.from(pendingImpressionsRef.current.values());
      pendingImpressionsRef.current.clear();
      void sendAnalyticsEvents(batch);
    };

    const observer = new IntersectionObserver(
      entries => {
        let added = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          const postId = el.dataset.trackPostId;
          if (!postId || seenPostImpressionsRef.current.has(postId)) continue;
          seenPostImpressionsRef.current.add(postId);
          pendingImpressionsRef.current.set(postId, {
            eventType: 'impression',
            postId,
            creatorId: el.dataset.trackCreatorId || undefined,
            niche: el.dataset.trackNiche || undefined,
            title: el.dataset.trackTitle || undefined,
          });
          added = true;
        }
        if (added && impressionFlushTimerRef.current === null) {
          impressionFlushTimerRef.current = window.setTimeout(flushImpressions, 450);
        }
      },
      { threshold: 0.35 }
    );

    const cards = rootEl.querySelectorAll<HTMLElement>('[data-track-post-id]');
    cards.forEach(card => observer.observe(card));

    return () => {
      observer.disconnect();
      if (impressionFlushTimerRef.current !== null) {
        window.clearTimeout(impressionFlushTimerRef.current);
        impressionFlushTimerRef.current = null;
      }
      if (pendingImpressionsRef.current.size > 0) {
        const remaining = Array.from(pendingImpressionsRef.current.values());
        pendingImpressionsRef.current.clear();
        void sendAnalyticsEvents(remaining);
      }
    };
  }, [selectedNiche, showcaseEntries, showcaseUsers]);

  // Close poster preview modal with Escape key
  useEffect(() => {
    if (!selectedPoster) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPoster(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPoster]);

  return (
    <div className="min-h-[100dvh] w-full pb-16 bg-[linear-gradient(155deg,#2b0612_0%,#111918_45%,#052b21_100%)] text-[#faf5ea]">
      {/* Subtle Ambient Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_70%_45%_at_15%_0%,rgba(145,20,52,0.34),transparent_65%),radial-gradient(ellipse_65%_45%_at_85%_15%,rgba(11,110,82,0.28),transparent_65%),radial-gradient(ellipse_50%_30%_at_50%_50%,rgba(217,155,82,0.08),transparent_70%)]"
      />

      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#1a060e]/85 border-b border-[#d99b52]/25">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div
            onClick={handleSecretOwnerLogoTap}
            className="flex items-center gap-3 min-w-0 select-none cursor-default"
          >
            <img
              src={MC_LOGO_SRC}
              alt="MC Logo"
              className="w-10 h-10 rounded-xl object-cover border border-[#d99b52]/60 shadow-lg shrink-0"
            />
            <div className="min-w-0">
              <span className="font-display font-bold text-lg sm:text-xl tracking-wide text-[#f7e7c4] block leading-none">
                MomiCore
              </span>
              <span className="text-[10px] tracking-[0.22em] uppercase text-[#d99b52] font-semibold">
                Creator Sanctuary
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Real-time visits & live duration pill */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/35 border border-emerald-400/30 text-xs font-mono-tabular">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="text-emerald-300 font-semibold">{stats?.liveOnline ?? 1}</span>
              <span className="text-[#cbbba2] hidden sm:inline">online</span>
              <span className="text-[#cbbba2]/40">·</span>
              <span className="text-[#f0cf7b] font-semibold">{stats?.totalVisits ?? stats?.dailyPageViews ?? 1}</span>
              <span className="text-[#cbbba2]">visits</span>
              <span className="text-[#cbbba2]/40 hidden sm:inline">·</span>
              <span className="text-emerald-200 font-semibold hidden sm:inline">
                {formatDurationCompact(visitDurationSeconds)}
              </span>
            </div>

            {isOwnerPreview && onExitOwnerPreview ? (
              <button
                type="button"
                onClick={onExitOwnerPreview}
                className="min-h-[38px] px-4 py-1.5 rounded-full bg-gradient-to-r from-[#d99b52] to-[#e5c158] text-[#1d050c] text-xs font-bold shadow-lg hover:brightness-105 transition"
              >
                Back to Owner Dashboard
              </button>
            ) : currentUser ? (
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-[#d99b52]/30 text-xs font-semibold text-[#f5ebd6] flex items-center gap-1.5 transition"
              >
                <LogOut className="w-3.5 h-3.5 text-[#d99b52]" />
                <span>Sign Out</span>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-14 sm:space-y-20">
        {/* 1. TOP: MC LOGO, LIVE COUNTDOWN PILL, MOMICORE LIVE COUNTDOWN, DAYS/HRS/MIN/SEC */}
        <section className="relative rounded-3xl overflow-hidden border border-[#d99b52]/40 bg-[linear-gradient(135deg,rgba(78,12,33,0.92)_0%,rgba(19,24,26,0.9)_48%,rgba(7,59,45,0.92)_100%)] p-6 sm:p-10 md:p-12 shadow-2xl text-center">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex flex-col items-center gap-3">
              <img
                src={MC_LOGO_SRC}
                alt="MC Emblem"
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-2 border-[#e5c158]/70 shadow-[0_0_40px_rgba(217,155,82,0.28)]"
              />

              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/40 border border-[#e5c158]/50 text-[11px] font-bold tracking-[0.25em] uppercase text-[#f0cf7b]">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                LIVE COUNTDOWN
              </span>
            </div>

            <div className="space-y-2.5">
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#f7e7c4] via-[#e5c158] to-[#c7f5df]">
                {countdown.title || 'MomiCore Live Countdown'}
              </h1>
              <p className="text-sm sm:text-base text-[#dfd2bc] font-medium">
                Official Launch: <span className="text-[#f0cf7b] font-semibold">{formattedEndDate}</span>
              </p>
              {(launchHijri.arabic || launchHijri.english) && (
                <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl bg-black/35 border border-[#d99b52]/30 text-xs sm:text-sm">
                  <span dir="rtl" className="font-semibold text-[#f5dfaa]">
                    {launchHijri.arabic}
                  </span>
                  {launchHijri.arabic && launchHijri.english && <span className="text-[#cbbba2]/50">·</span>}
                  <span className="text-emerald-200 font-medium">{launchHijri.english}</span>
                </div>
              )}
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-[11px] sm:text-xs text-[#cbbba2]">
                <span>Today: {todayGregorian}</span>
                {todayHijri.arabic && (
                  <>
                    <span className="text-[#cbbba2]/40">|</span>
                    <span dir="rtl" className="text-[#f0cf7b] font-medium">
                      {todayHijri.arabic}
                    </span>
                  </>
                )}
                {todayHijri.english && (
                  <>
                    <span className="text-[#cbbba2]/40">·</span>
                    <span className="text-emerald-300">{todayHijri.english}</span>
                  </>
                )}
              </div>
            </div>

            {/* Countdown Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 max-w-2xl mx-auto pt-2">
              {[
                { label: 'DAYS', value: String(days).padStart(2, '0') },
                { label: 'HRS', value: String(hours).padStart(2, '0') },
                { label: 'MIN', value: String(minutes).padStart(2, '0') },
                { label: 'SEC', value: String(seconds).padStart(2, '0') },
              ].map(card => (
                <div
                  key={card.label}
                  className="rounded-2xl bg-[linear-gradient(160deg,rgba(45,9,21,0.9),rgba(6,43,33,0.9))] border border-[#d99b52]/45 py-4 sm:py-5 px-3 shadow-xl"
                >
                  <div className="font-mono-tabular text-3xl sm:text-5xl font-extrabold text-[#f5dfaa] tracking-tight">
                    {card.value}
                  </div>
                  <div className="text-[11px] font-bold tracking-[0.26em] text-[#d99b52] mt-1.5">
                    {card.label}
                  </div>
                </div>
              ))}
            </div>

            {/* Real-Time Visits, Daily Visitors & Live Visitor Duration Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-2xl mx-auto pt-2 text-xs font-mono-tabular text-[#d7cab4]">
              <div className="rounded-xl bg-black/35 border border-emerald-500/30 px-3 py-2 flex flex-col items-center gap-0.5">
                <span className="flex items-center gap-1.5 text-emerald-300 font-bold text-sm">
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  {stats?.liveOnline ?? 1}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[#cbbba2]">Online Now</span>
              </div>

              <div className="rounded-xl bg-black/35 border border-[#d99b52]/30 px-3 py-2 flex flex-col items-center gap-0.5">
                <span className="flex items-center gap-1.5 text-[#f0cf7b] font-bold text-sm">
                  <Eye className="w-3.5 h-3.5 text-[#d99b52]" />
                  {stats?.totalVisits ?? stats?.dailyPageViews ?? 1}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[#cbbba2]">Real-Time Visits</span>
              </div>

              <div className="rounded-xl bg-black/35 border border-emerald-500/30 px-3 py-2 flex flex-col items-center gap-0.5">
                <span className="flex items-center gap-1.5 text-emerald-200 font-bold text-sm">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  {formatDurationCompact(visitDurationSeconds)}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[#cbbba2]">Your Duration</span>
              </div>

              <div className="rounded-xl bg-black/35 border border-[#d99b52]/30 px-3 py-2 flex flex-col items-center gap-0.5">
                <span className="flex items-center gap-1.5 text-[#f7e7c4] font-bold text-sm">
                  <Sparkles className="w-3.5 h-3.5 text-[#f0cf7b]" />
                  {stats?.dailyVisitors ?? 1} · {formatDurationCompact(stats?.avgVisitDurationSeconds ?? visitDurationSeconds)}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[#cbbba2]">Today · Avg Stay</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (onOpenShorts) {
                    onOpenShorts();
                  } else {
                    window.location.href = '/shorts';
                  }
                }}
                className="min-h-[46px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#d99b52] to-[#f0cf7b] hover:brightness-110 text-[#1d050c] text-sm font-extrabold tracking-wide shadow-lg transition flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Watch Shorts</span>
              </button>

              <a
                href="#join-waitlist"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#8b1738] via-[#a31d43] to-[#c98b40] border border-[#f0cf7b]/50 text-white text-sm font-bold tracking-wide shadow-lg hover:brightness-110 transition flex items-center gap-2"
              >
                <Bell className="w-4 h-4 text-[#f7e7c4]" />
                <span>Be First. Join MomiCore.</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  setSubmitFeedback(null);
                  setIsSubmitOpen(true);
                }}
                className="min-h-[46px] px-6 py-3 rounded-xl bg-emerald-950/75 hover:bg-emerald-900/80 border border-emerald-400/45 text-emerald-100 text-sm font-bold tracking-wide shadow-lg transition flex items-center gap-2"
              >
                <UploadCloud className="w-4 h-4 text-emerald-300" />
                <span>Submit Your Video</span>
              </button>
            </div>
          </div>
        </section>

        {/* BOX UNDER COUNTDOWN: 3-COLUMN CREATOR | STATUS | MONETIZED TABLE (VISIBLE TO ALL VISITORS) */}
        <section className="rounded-3xl border border-[#d99b52]/35 bg-[linear-gradient(145deg,rgba(45,9,21,0.88),rgba(7,41,32,0.88))] p-5 sm:p-8 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#e5c158]">
                Live Creator Directory
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f9eed4]">
                Creator Verification &amp; Monetization Status
              </h2>
            </div>
            <span className="px-3 py-1 rounded-full bg-black/40 border border-emerald-400/35 text-xs font-mono-tabular text-emerald-300">
              {creatorTableRows.length} Creators Listed
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#d99b52]/25 bg-black/35">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#d99b52]/25 bg-black/45 text-[11px] font-bold uppercase tracking-[0.18em] text-[#f0cf7b]">
                  <th className="py-3.5 px-4 sm:px-5">Creator</th>
                  <th className="py-3.5 px-4 sm:px-5">Status</th>
                  <th className="py-3.5 px-4 sm:px-5">Monetized</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs sm:text-sm">
                {(creatorTableRows.length > 0
                  ? creatorTableRows
                  : activeShowcaseUsers.map(p => ({
                      id: p.id,
                      creator: p.name,
                      status: p.isVerified ? 'Verified Partner' : 'Showcase Creator',
                      monetized: p.isMonetized ? 'Monetized' : 'Pending Approval',
                    }))
                ).map(row => {
                  const isApprovedOrVerified =
                    /approved|verified/i.test(row.status) || /monetized|yes/i.test(row.monetized);
                  return (
                    <tr key={row.id} className="hover:bg-white/[0.03] transition">
                      <td className="py-3.5 px-4 sm:px-5 font-semibold text-[#f9eed4]">
                        {row.creator}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            isApprovedOrVerified
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 sm:px-5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            /monetized|yes/i.test(row.monetized)
                              ? 'bg-[#e5c158]/15 border-[#e5c158]/50 text-[#f5dfaa]'
                              : 'bg-white/5 border-white/15 text-[#cbbba2]'
                          }`}
                        >
                          {row.monetized}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 2. IMAGE 1 — WATCH EVERYTHING. FREE. */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-3xl border border-[#d99b52]/30 bg-[linear-gradient(145deg,rgba(49,10,23,0.86),rgba(7,46,35,0.84))] p-6 sm:p-10 shadow-2xl">
          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border border-[#d99b52]/40 bg-black/40 shadow-2xl">
              <img
                src="/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg"
                alt="We Launch Tuesday, January 12, 2027 — Watch Everything. Free."
                className="w-full h-auto max-h-[540px] object-contain mx-auto block"
              />
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={downloadingId === 'img1'}
                onClick={() =>
                  void handleSaveOffline(
                    'img1',
                    '/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg',
                    'momicore-launch-teaser'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-black/30 hover:bg-black/45 border border-white/10 text-[11px] text-[#dcd0bc] flex items-center gap-1.5 transition"
              >
                {downloadingId === 'img1' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[#d99b52]" />
                )}
                <span>Save Offline</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#7a1632]/60 border border-[#d99b52]/40 text-[11px] font-bold uppercase tracking-[0.2em] text-[#f0cf7b]">
              <Film className="w-3.5 h-3.5" />
              Viewer Access
            </span>

            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#f9eed4] leading-tight">
              Watch Everything. Free.
            </h2>

            <p className="text-base sm:text-lg text-[#e3d7c3] leading-relaxed">
              Movies, Dramas, Learning Courses, More. Free for Every Viewer.
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2">
              {['Original Movies', 'Drama Series', 'Learning Courses', 'Free for Every Viewer'].map(label => (
                <div
                  key={label}
                  className="rounded-xl bg-black/30 border border-[#d99b52]/25 px-4 py-3 text-xs sm:text-sm font-semibold text-[#f2e4c8]"
                >
                  {label}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. IMAGE 2 — PARTNER PROGRAM — CREATE. PROTECT. EARN. */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-3xl border border-emerald-400/30 bg-[linear-gradient(145deg,rgba(7,46,35,0.88),rgba(53,11,25,0.84))] p-6 sm:p-10 shadow-2xl">
          <div className="lg:col-span-6 order-2 lg:order-1 space-y-5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-400/40 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Partner Program
            </span>

            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#f9eed4] leading-tight">
              Partner Program — Create. Protect. Earn.
            </h2>

            <ul className="space-y-3 text-sm sm:text-base text-[#e3d7c3]">
              <li className="flex items-start gap-3 rounded-xl bg-black/25 border border-white/10 p-3.5">
                <CheckCircle2 className="w-5 h-5 text-[#e5c158] shrink-0 mt-0.5" />
                <span>Upload Your Original</span>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-black/25 border border-white/10 p-3.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>We Copyright and Protect It</span>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-black/25 border border-white/10 p-3.5">
                <CheckCircle2 className="w-5 h-5 text-[#e5c158] shrink-0 mt-0.5" />
                <span>As Subs Grow, You Earn Revenue</span>
              </li>
            </ul>

            <p className="font-display text-lg sm:text-xl font-bold text-[#f0cf7b] pt-1">
              Your Work. Our Protection. Your Earnings.
            </p>
          </div>

          <div className="lg:col-span-6 order-1 lg:order-2">
            <div className="rounded-2xl overflow-hidden border border-[#d99b52]/40 bg-black/40 shadow-2xl">
              <img
                src="/assets/landing/partner_banner.jpg"
                alt="MomiCore — Your Voice. Your Brand. Your MOMI."
                className="w-full h-auto max-h-[540px] object-contain mx-auto block"
              />
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={downloadingId === 'img2'}
                onClick={() =>
                  void handleSaveOffline('img2', '/assets/landing/partner_banner.jpg', 'momicore-partner-program')
                }
                className="px-3 py-1.5 rounded-lg bg-black/30 hover:bg-black/45 border border-white/10 text-[11px] text-[#dcd0bc] flex items-center gap-1.5 transition"
              >
                {downloadingId === 'img2' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[#d99b52]" />
                )}
                <span>Save Offline</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4. IMAGE 3 — HOW IT WORKS */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-3xl border border-[#d99b52]/30 bg-[linear-gradient(145deg,rgba(56,11,26,0.88),rgba(6,44,34,0.86))] p-6 sm:p-10 shadow-2xl">
          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border border-[#d99b52]/40 bg-black/40 shadow-2xl">
              <img
                src="/assets/landing/how_it_works.jpg"
                alt="How it Works — MomiCore"
                className="w-full h-auto max-h-[520px] object-contain mx-auto block"
              />
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={downloadingId === 'img3'}
                onClick={() =>
                  void handleSaveOffline('img3', '/assets/landing/how_it_works.jpg', 'momicore-how-it-works')
                }
                className="px-3 py-1.5 rounded-lg bg-black/30 hover:bg-black/45 border border-white/10 text-[11px] text-[#dcd0bc] flex items-center gap-1.5 transition"
              >
                {downloadingId === 'img3' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[#d99b52]" />
                )}
                <span>Save Offline</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#7a1632]/60 border border-[#d99b52]/40 text-[11px] font-bold uppercase tracking-[0.2em] text-[#f0cf7b]">
              <Sparkles className="w-3.5 h-3.5" />
              3 Simple Steps
            </span>

            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#f9eed4] leading-tight">
              How it Works
            </h2>

            <div className="space-y-3">
              {[
                { num: '1', title: 'Watch Free', desc: 'Explore original movies, dramas, and learning courses completely free.' },
                { num: '2', title: 'Creators Upload Original', desc: 'Creators submit original productions across distinct niches.' },
                { num: '3', title: 'Get Verified and Monetized', desc: 'We protect copyright and unlock creator revenue as subscribers grow.' },
              ].map(step => (
                <div
                  key={step.num}
                  className="flex items-start gap-4 rounded-2xl bg-black/30 border border-[#d99b52]/25 p-4"
                >
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8b1738] to-[#c98b40] text-white font-display font-bold flex items-center justify-center shrink-0">
                    {step.num}
                  </div>
                  <div>
                    <h3 className="font-semibold text-base text-[#f7e7c4]">{step.title}</h3>
                    <p className="text-xs sm:text-sm text-[#d6cab6] mt-0.5">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <p className="font-display text-lg font-bold text-[#f0cf7b]">
              Simple. Secure. Free to Join.
            </p>
          </div>
        </section>

        {/* SPONSORED BOX (PRESERVED WORKING) */}
        <section aria-label="Sponsored">
          <AdsterraNativeBanner />
        </section>

        {/* 5 & 6. BE FIRST. JOIN MOMICORE. + SUBMIT YOUR VIDEO */}
        <section id="join-waitlist" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 5: Be First. Join MomiCore. */}
          <div className="rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(62,11,27,0.9),rgba(11,34,28,0.9))] p-6 sm:p-8 shadow-2xl flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#e5c158]">
                Launch Updates
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f9eed4]">
                Be First. Join MomiCore.
              </h2>
              <p className="text-sm text-[#d8cbb8]">
                Get early access the moment MomiCore opens its doors.
              </p>
            </div>

            <form onSubmit={handleJoinWaitlist} className="space-y-3">
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#d99b52] absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={waitlistCreatorName}
                  onChange={e => setWaitlistCreatorName(e.target.value)}
                  placeholder="Enter your Creator Name"
                  className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#a89b87] focus:outline-none focus:border-[#e5c158]"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Mail className="w-4 h-4 text-[#d99b52] absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={waitlistEmail}
                    onChange={e => setWaitlistEmail(e.target.value)}
                    placeholder="Enter your email address"
                    className="w-full min-h-[46px] rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#a89b87] focus:outline-none focus:border-[#e5c158]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={waitlistLoading}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-sm font-bold whitespace-nowrap flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 transition"
                >
                  {waitlistLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
                  <span>Notify Me</span>
                </button>
              </div>
              <p className="text-xs text-[#cbbba2]">No spam. Only launch updates.</p>

              {waitlistFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 border ${
                    waitlistFeedback.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                  }`}
                >
                  {waitlistFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{waitlistFeedback.text}</span>
                </div>
              )}
            </form>
          </div>

          {/* Card 6: Submit Your Video */}
          <div className="rounded-3xl border border-emerald-400/35 bg-[linear-gradient(155deg,rgba(7,46,35,0.9),rgba(48,10,23,0.88))] p-6 sm:p-8 shadow-2xl flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                Creator Onboarding
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f9eed4]">
                Creators — Share Your Original Link
              </h2>
              <p className="text-sm text-[#d8cbb8]">
                Have an original movie, drama, course, or channel ready for MomiCore? Send your details for verification and launch inclusion.
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setSubmitFeedback(null);
                  setIsSubmitOpen(true);
                }}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-700 via-emerald-600 to-[#b57b37] hover:brightness-110 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Submit Your Video</span>
              </button>
              <p className="text-xs text-[#cbbba2] text-center">
                Requires Name, Email, and Video Link. Reviewed directly by MomiCore.
              </p>
            </div>
          </div>
        </section>

        {/* PUBLIC SECTION: CREATOR NAMES WHO SUBMITTED EMAILS (VISIBLE TO ALL VISITORS, EMAILS KEPT PRIVATE) */}
        <section className="rounded-3xl border border-[#d99b52]/30 bg-[linear-gradient(145deg,rgba(41,10,20,0.86),rgba(7,37,29,0.86))] p-5 sm:p-7 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#e5c158]">
                Launch Community
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f9eed4]">
                Creators Registered for Launch Updates
              </h2>
            </div>
            <span className="px-3 py-1 rounded-full bg-black/40 border border-[#d99b52]/40 text-xs font-mono-tabular text-[#f0cf7b]">
              {joinedCreators.length} {joinedCreators.length === 1 ? 'Creator' : 'Creators'} Joined
            </span>
          </div>

          {joinedCreators.length === 0 ? (
            <p className="text-xs sm:text-sm text-[#cbbba2] rounded-2xl border border-white/10 bg-black/25 px-4 py-5 text-center">
              Be the first creator to enter your Creator Name and email above — your Creator Name will appear here automatically.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {joinedCreators.map(creator => (
                <div
                  key={creator.id}
                  className="rounded-2xl border border-[#d99b52]/25 bg-black/35 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#8b1738] to-[#c98b40] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                      {creator.creatorName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#f9eed4] truncate">{creator.creatorName}</p>
                      <p className="text-[11px] text-[#cbbba2]">
                        Joined {new Date(creator.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-semibold text-emerald-300 shrink-0">
                    Early Creator
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 7. SHOWCASE: 10 SHOWCASE USERS — EACH NICHE KEPT COMPLETELY SEPARATE (IMAGES ONLY, NO VIDEO SECTION) */}
        <section ref={showcaseSectionRef} className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#d99b52]/25 pb-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f9eed4] flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#e5c158]" />
              <span>Categories</span>
            </h2>
          </div>

          {/* Niche Separation Filter Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <button
              type="button"
              onClick={() => handleSelectNiche('ALL')}
              className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition border ${
                selectedNiche === 'ALL'
                  ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] border-[#f0cf7b]/60 text-white shadow'
                  : 'bg-black/30 border-white/15 text-[#dcd0bc] hover:border-[#d99b52]/50'
              }`}
            >
              All {activeShowcaseUsers.length} Niches
            </button>
            {activeShowcaseUsers.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectNiche(p.category)}
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition border ${
                  selectedNiche === p.category
                    ? 'bg-emerald-800/90 border-emerald-400/60 text-white shadow'
                    : 'bg-black/30 border-white/15 text-[#dcd0bc] hover:border-emerald-400/45'
                }`}
              >
                {p.category}
              </button>
            ))}
          </div>

          {/* 10 Separate Niche Containers */}
          <div className="space-y-6">
            {visibleNicheSections.map(({ persona, items }, idx) => (
              <div
                key={persona.id}
                className="rounded-3xl border border-[#d99b52]/25 bg-[linear-gradient(145deg,rgba(41,10,20,0.84),rgba(7,37,29,0.84))] p-5 sm:p-6 shadow-xl space-y-4"
              >
                {/* Dedicated Niche & Creator Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={sanitizeMediaSrc(persona.avatar, MC_LOGO_SRC)}
                      alt={persona.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border border-[#d99b52]/50 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display font-bold text-base sm:text-lg text-[#f9eed4] truncate">
                          {persona.name}
                        </h3>
                        <VerifiedBadge isVerified={persona.isVerified} mode="icon" />
                      </div>
                      <p className="text-xs text-[#cbbba2] truncate">
                        @{persona.username} · {persona.role}
                      </p>
                    </div>
                  </div>

                  <span className="px-3.5 py-1.5 rounded-full bg-black/40 border border-[#e5c158]/45 text-xs font-bold text-[#f0cf7b] whitespace-nowrap">
                    Niche #{idx + 1}: {persona.category}
                  </span>
                </div>

                {/* Theatrical Movie-Poster Cards inside this Separate Niche */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {items.map(entry => {
                    const safeEntryImg = sanitizeMediaSrc(
                      entry.imageUrl,
                      '/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg'
                    );
                    return (
                    <article
                      key={entry.id}
                      data-track-post-id={entry.id}
                      data-track-creator-id={entry.creatorId}
                      data-track-niche={entry.niche}
                      data-track-title={entry.title}
                      onClick={() => handleOpenPoster(entry)}
                      className="group cursor-pointer rounded-2xl overflow-hidden border border-[#d99b52]/30 bg-black/40 shadow-xl flex flex-col justify-between transition hover:border-[#e5c158]/60"
                    >
                      <div className="relative aspect-[3/4] w-full bg-[#12070c] overflow-hidden">
                        <img
                          src={safeEntryImg}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition duration-500 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/30 to-transparent"
                        />
                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/70 backdrop-blur-sm border border-[#e5c158]/40 text-[10px] font-bold uppercase tracking-[0.16em] text-[#f0cf7b]">
                          {entry.niche}
                        </span>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <h4 className="font-display font-bold text-base text-[#f8edd5] leading-snug">
                            {entry.title}
                          </h4>
                          {entry.description && (
                            <p className="text-xs text-[#cbbba2] line-clamp-2 leading-relaxed">
                              {entry.description}
                            </p>
                          )}
                        </div>

                        <div className="pt-2.5 border-t border-white/10 flex items-center justify-between">
                          <span className="text-[11px] text-[#cbbba2]">Poster Edition</span>
                          <button
                            type="button"
                            disabled={downloadingId === entry.id}
                            onClick={e => {
                              e.stopPropagation();
                              void handleSaveOffline(entry.id, safeEntryImg, entry.title, {
                                postId: entry.id,
                                creatorId: entry.creatorId,
                                niche: entry.niche,
                                title: entry.title,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-[#e5d8c2] flex items-center gap-1 transition"
                          >
                            {downloadingId === entry.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3 text-[#d99b52]" />
                            )}
                            <span>Save Offline</span>
                          </button>
                        </div>
                      </div>
                    </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Clean Minimal Footer (Zero Social Follow Links) */}
        <footer className="border-t border-[#d99b52]/20 pt-6 pb-8 text-center text-xs text-[#b8aa95] space-y-1">
          <p className="font-display text-sm text-[#f0cf7b]">MomiCore</p>
          <p>
            Your Voice. Your Brand. Your MOMI. · Launch{' '}
            {launchDateObj.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </p>
          {(launchHijri.arabic || launchHijri.english) && (
            <p className="text-[11px] text-[#cbbba2]">
              <span dir="rtl" className="text-[#f0cf7b]">{launchHijri.arabic}</span>
              {launchHijri.arabic && launchHijri.english ? ' · ' : ''}
              <span>{launchHijri.english}</span>
            </p>
          )}
        </footer>
      </main>

      {/* Submit Your Video Modal */}
      {isSubmitOpen && (
        <div
          onClick={() => setIsSubmitOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-6 sm:p-7 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-xl font-bold text-[#f9eed4]">Submit Your Video</h3>
                <p className="text-xs text-[#cbbba2]">Share your original link with MomiCore</p>
              </div>
              <button
                type="button"
                onClick={() => setIsSubmitOpen(false)}
                aria-label="Close submission form"
                className="w-9 h-9 rounded-xl bg-black/35 border border-white/15 flex items-center justify-center text-[#e5d8c2] hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-950/55 px-4 py-3 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[#f0cf7b] shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm font-medium text-[#f5ebd6] leading-relaxed">
                If your video is approved, your channel will be monetized from the first day as we launch.
              </p>
            </div>

            <form onSubmit={handleSubmitVideo} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#d99b52] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={submitName}
                    onChange={e => setSubmitName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#d99b52] absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={submitEmail}
                    onChange={e => setSubmitEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Video Link</label>
                <div className="relative">
                  <LinkIcon className="w-4 h-4 text-[#d99b52] absolute left-3.5 top-3" />
                  <input
                    type="url"
                    required
                    value={submitVideoLink}
                    onChange={e => setSubmitVideoLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                  />
                </div>
              </div>

              {submitFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-start gap-2 border ${
                    submitFeedback.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                  }`}
                >
                  {submitFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{submitFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitLoading}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
              >
                {submitLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                <span>Submit Video Link</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Poster Preview Lightbox Modal */}
      {selectedPoster && (() => {
        const posterImg = sanitizeMediaSrc(
          selectedPoster.imageUrl,
          '/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg'
        );
        const safeVideoHref = sanitizeHttpUrl(selectedPoster.videoLink);
        const matchedPersona = activeShowcaseUsers.find(u => u.id === selectedPoster.creatorId);
        return (
          <div
            onClick={() => setSelectedPoster(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
            role="dialog"
            aria-modal="true"
            aria-label={selectedPoster.title}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-3xl border border-[#d99b52]/50 bg-[linear-gradient(155deg,#2a0813,#0a261e)] p-5 sm:p-6 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-5"
            >
              <div className="md:col-span-6 rounded-2xl overflow-hidden border border-[#d99b52]/35 bg-black/50 flex items-center justify-center">
                <img
                  src={posterImg}
                  alt={selectedPoster.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-auto max-h-[65dvh] object-contain block"
                />
              </div>

              <div className="md:col-span-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={sanitizeMediaSrc(selectedPoster.creatorAvatar, MC_LOGO_SRC)}
                        alt={selectedPoster.creatorName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover border border-[#d99b52]/50 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-bold text-sm text-[#f9eed4] truncate">
                            {selectedPoster.creatorName}
                          </span>
                          <VerifiedBadge isVerified={matchedPersona?.isVerified ?? true} mode="icon" />
                        </div>
                        <p className="text-[11px] text-[#cbbba2] truncate">
                          @{selectedPoster.creatorUsername} · {selectedPoster.niche}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedPoster(null)}
                      aria-label="Close preview"
                      className="w-8 h-8 rounded-xl bg-black/40 border border-white/15 flex items-center justify-center text-[#e5d8c2] hover:bg-white/10 shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <h3 className="font-display text-xl font-bold text-[#f9eed4] leading-snug">
                    {selectedPoster.title}
                  </h3>

                  {selectedPoster.description && (
                    <p className="text-xs sm:text-sm text-[#dcd0bc] leading-relaxed">
                      {selectedPoster.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingId === selectedPoster.id}
                    onClick={() =>
                      void handleSaveOffline(selectedPoster.id, posterImg, selectedPoster.title, {
                        postId: selectedPoster.id,
                        creatorId: selectedPoster.creatorId,
                        niche: selectedPoster.niche,
                        title: selectedPoster.title,
                      })
                    }
                    className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition"
                  >
                    {downloadingId === selectedPoster.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>Save Offline</span>
                  </button>

                  {safeVideoHref && (
                    <a
                      href={safeVideoHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        void sendAnalyticsEvents([
                          {
                            eventType: 'link_click',
                            postId: selectedPoster.id,
                            creatorId: selectedPoster.creatorId,
                            niche: selectedPoster.niche,
                            title: selectedPoster.title,
                          },
                        ])
                      }
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/45 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Watch Reference</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
