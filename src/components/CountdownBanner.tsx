import React, { useEffect, useState, useCallback } from 'react';
import { AppCountdown, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Clock, Calendar, Pencil, CheckCircle2, AlertCircle, Loader2, Eye, EyeOff, Timer } from 'lucide-react';

interface CountdownBannerProps {
  currentUser: User | null;
}

function toDatetimeLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const tzOffsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function fromDatetimeLocalInput(val: string): string {
  if (!val) return new Date().toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export const CountdownBanner: React.FC<CountdownBannerProps> = ({ currentUser }) => {
  const [countdown, setCountdown] = useState<AppCountdown | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isEditing, setIsEditing] = useState(false);

  // Editor state
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [endsAtInput, setEndsAtInput] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadCountdown = useCallback(async () => {
    try {
      const data = await supabaseService.getCountdown();
      setCountdown(data);
      setTitle(data.title);
      setSubtitle(data.subtitle);
      setEndsAtInput(toDatetimeLocalInput(data.endsAt));
      setIsActive(data.isActive);
    } catch {
      // Ignore load errors
    }
  }, []);

  useEffect(() => {
    loadCountdown();
    const handleCustomUpdate = () => {
      loadCountdown();
    };
    window.addEventListener('momicore-countdown-updated', handleCustomUpdate);

    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured) {
      channel = supabase
        .channel('momicore-countdown-banner')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_countdown' }, () => {
          loadCountdown();
        })
        .subscribe();
    }

    return () => {
      window.removeEventListener('momicore-countdown-updated', handleCustomUpdate);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [loadCountdown]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!countdown) return null;
  if (!countdown.isActive && !currentUser?.isAdmin) return null;

  const targetMs = new Date(countdown.endsAt).getTime();
  const diffMs = Number.isNaN(targetMs) ? 0 : Math.max(0, targetMs - nowMs);
  const hasEnded = diffMs <= 0;

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const applyQuickOffset = (hoursToAdd: number) => {
    const nextIso = new Date(Date.now() + hoursToAdd * 3600 * 1000).toISOString();
    setEndsAtInput(toDatetimeLocalInput(nextIso));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await supabaseService.updateCountdown({
        title,
        subtitle,
        endsAt: fromDatetimeLocalInput(endsAtInput),
        isActive,
      });
      setCountdown(updated);
      setIsEditing(false);
      window.dispatchEvent(new CustomEvent('momicore-countdown-updated'));
      setFeedback({ type: 'success', text: 'Live countdown updated across the platform.' });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not update countdown.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="momi-hero rounded-2xl p-4 sm:p-5 border border-amber-500/35 relative overflow-hidden space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.16em] ${
                !countdown.isActive
                  ? 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                  : hasEnded
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
              }`}
            >
              <Timer className="w-3 h-3" />
              {!countdown.isActive ? 'Hidden from Feed' : hasEnded ? 'Countdown Ended' : 'Live Countdown'}
            </span>
            <span className="text-[11px] momi-muted font-mono-tabular flex items-center gap-1">
              <Calendar className="w-3 h-3 momi-gold shrink-0" />
              Ends:{' '}
              {Number.isNaN(targetMs)
                ? 'Not set'
                : new Date(targetMs).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
            </span>
          </div>

          <h3 className="font-display text-base sm:text-lg font-bold momi-text break-words">
            {countdown.title}
          </h3>
          {countdown.subtitle && (
            <p className="text-xs momi-muted break-words">{countdown.subtitle}</p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
          {hasEnded ? (
            <div className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Countdown Ended — Target Time Reached</span>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 font-mono-tabular">
              {[
                { label: 'Days', value: days },
                { label: 'Hrs', value: hours },
                { label: 'Min', value: minutes },
                { label: 'Sec', value: seconds },
              ].map(unit => (
                <div
                  key={unit.label}
                  className="momi-card rounded-xl px-2.5 sm:px-3 py-2 text-center border momi-border min-w-[54px] sm:min-w-[62px]"
                >
                  <p className="text-base sm:text-lg font-bold momi-gold leading-none">
                    {String(unit.value).padStart(2, '0')}
                  </p>
                  <p className="text-[9px] uppercase tracking-wider momi-muted mt-1">{unit.label}</p>
                </div>
              ))}
            </div>
          )}

          {currentUser?.isAdmin && (
            <button
              type="button"
              onClick={() => {
                setTitle(countdown.title);
                setSubtitle(countdown.subtitle);
                setEndsAtInput(toDatetimeLocalInput(countdown.endsAt));
                setIsActive(countdown.isActive);
                setIsEditing(prev => !prev);
              }}
              className="min-h-[40px] px-3.5 py-2 momi-btn-secondary text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5 momi-gold" />
              <span>{isEditing ? 'Close Editor' : 'Set End Time'}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              : 'bg-red-500/15 border-red-500/40 text-red-400'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {currentUser?.isAdmin && isEditing && (
        <form onSubmit={handleSave} className="pt-4 border-t momi-border space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold momi-muted mb-1">Countdown Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Grand Drop Launch"
                className="w-full momi-input rounded-xl px-3.5 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold momi-muted mb-1">Target End Date &amp; Time</label>
              <input
                type="datetime-local"
                required
                value={endsAtInput}
                onChange={e => setEndsAtInput(e.target.value)}
                className="w-full momi-input rounded-xl px-3.5 py-2 text-xs font-mono-tabular"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold momi-muted mb-1">Subtitle / Note</label>
            <input
              type="text"
              value={subtitle}
              onChange={e => setSubtitle(e.target.value)}
              placeholder="Optional message shown beneath the title..."
              className="w-full momi-input rounded-xl px-3.5 py-2 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider momi-muted mr-1">Quick Set:</span>
              {[
                { label: '+1h', hrs: 1 },
                { label: '+6h', hrs: 6 },
                { label: '+24h', hrs: 24 },
                { label: '+3d', hrs: 72 },
                { label: '+7d', hrs: 168 },
              ].map(preset => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickOffset(preset.hrs)}
                  className="px-2.5 py-1 rounded-lg momi-btn-secondary text-[11px] font-mono-tabular font-semibold"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsActive(v => !v)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                  isActive
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'momi-btn-secondary momi-muted'
                }`}
              >
                {isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{isActive ? 'Visible on Feed' : 'Hidden'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl momi-btn-secondary text-xs font-semibold"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[36px] px-4 py-1.5 rounded-xl momi-btn-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Live</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
};
