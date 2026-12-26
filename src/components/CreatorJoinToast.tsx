import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type CreatorJoin = {
  id: string;
  username?: string | null;
  name?: string | null;
  avatar?: string | null;
  created_at?: string | null;
};

const SEEN_KEY = 'momicore_seen_creator_join_events_v1';

export const CreatorJoinToast: React.FC<{ suppressed?: boolean }> = ({ suppressed = false }) => {
  const [active, setActive] = useState<CreatorJoin | null>(null);
  const [queueVersion, setQueueVersion] = useState(0);
  const queue = useRef<CreatorJoin[]>([]);
  const seen = useRef<Set<string>>(new Set());
  const mountedAt = useRef(Date.now());
  const busy = useRef(false);
  const lastShownAt = useRef(0);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);

  const loadSeen = useCallback(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(SEEN_KEY) || '[]');
      if (Array.isArray(saved)) seen.current = new Set(saved.map(String));
    } catch {
      seen.current = new Set();
    }
  }, []);

  const rememberSeen = useCallback((id: string) => {
    seen.current.add(id);
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen.current).slice(-300)));
    } catch {
      // Storage is optional; the in-memory set still prevents duplicates this session.
    }
  }, []);

  const refresh = useCallback(async () => {
    if (suppressed || !isSupabaseConfigured || document.visibilityState === 'hidden') return;
    try {
      const since = new Date(mountedAt.current).toISOString();
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, name, avatar, created_at')
        .eq('is_confirmed', true)
        .eq('is_admin', false)
        .eq('role', 'creator')
        .gte('created_at', since)
        .order('created_at', { ascending: true })
        .limit(30);
      if (error || !data) return;
      const fresh = (data as CreatorJoin[]).filter(row => row.id && !seen.current.has(row.id));
      for (const row of fresh) {
        rememberSeen(row.id);
        queue.current.push(row);
      }
      if (fresh.length) setQueueVersion(version => version + 1);
    } catch {
      // Public join notices remain silent if profile visibility is restricted.
    }
  }, [rememberSeen, suppressed]);

  useEffect(() => {
    loadSeen();
    void refresh();
    const poll = window.setInterval(() => void refresh(), 30000);
    return () => window.clearInterval(poll);
  }, [loadSeen, refresh]);

  useEffect(() => {
    if (suppressed || active || busy.current || queue.current.length === 0) return;
    busy.current = true;
    const wait = lastShownAt.current ? Math.max(0, 150000 - (Date.now() - lastShownAt.current)) : 0;
    showTimer.current = window.setTimeout(() => {
      const next = queue.current.shift() || null;
      if (!next) { busy.current = false; return; }
      lastShownAt.current = Date.now();
      setActive(next);
      hideTimer.current = window.setTimeout(() => {
        setActive(null);
        busy.current = false;
      }, 7500);
    }, wait);
    return () => {
      if (showTimer.current !== null) window.clearTimeout(showTimer.current);
      showTimer.current = null;
    };
  }, [active, suppressed, queueVersion]);

  useEffect(() => () => {
    if (showTimer.current !== null) window.clearTimeout(showTimer.current);
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
  }, []);

  useEffect(() => {
    if (suppressed) {
      mountedAt.current = Date.now();
      queue.current = [];
      setActive(null);
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
      busy.current = false;
    }
  }, [suppressed]);

  if (!active || suppressed) return null;

  const label = active.name?.trim() || (active.username ? `@${active.username}` : 'A new creator');
  const avatar = active.avatar?.trim();

  return (
    <div className="fixed top-[max(14px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[120] w-[min(92vw,390px)] pointer-events-none" aria-live="polite">
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-[#d9ad67]/45 bg-[#171018]/95 px-3.5 py-3 text-[#fff8eb] shadow-[0_14px_45px_rgba(0,0,0,.42)] backdrop-blur-xl animate-in slide-in-from-top-3 fade-in duration-500">
        {avatar ? (
          <img src={avatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover border border-[#d9ad67]/60" />
        ) : (
          <div className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-br from-[#9c2347] to-[#d5a34f] flex items-center justify-center text-sm font-bold text-white">
            {label.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[.14em] text-[#e8c77e]">
            <CheckCircle2 className="h-3 w-3" /> Creator joined MomiCore
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold">{label}</div>
          <div className="text-[10px] text-white/55">Welcome to the creator community</div>
        </div>
        <button type="button" aria-label="Dismiss notification" onClick={() => { if (hideTimer.current !== null) window.clearTimeout(hideTimer.current); hideTimer.current = null; busy.current = false; setActive(null); }} className="shrink-0 rounded-full p-1 text-white/55 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
