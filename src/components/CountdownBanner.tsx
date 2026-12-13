import React, { useEffect, useState, useCallback } from 'react';
import { AppCountdown, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Clock, Calendar, Pencil, CheckCircle2, AlertCircle, Loader2, Eye, EyeOff, Timer } from 'lucide-react';

interface CountdownBannerProps {
  currentUser: User | null;
}

function toDatetimeLocalInput(iso: string): string {
  const trimmed = String(iso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed) && !/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed.slice(0, 16);
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return '';
  const tzOffsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function fromDatetimeLocalInput(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '2027-01-12T00:00:00';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? '2027-01-12T00:00:00' : parsed.toISOString();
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
    <section className="momi-card rounded-xl px-3.5 py-2.5 border border-amber-500/30 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Timer className="w-4 h-4 momi-gold shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold momi-text truncate">
              {countdown.title}
              {!countdown.isActive && <span className="momi-muted font-normal"> · Hidden</span>}
            </p>
            {countdown.subtitle && (
              <p className="text-[11px] momi-muted truncate">{countdown.subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasEnded ? (
            <span className="text-[11px] font-semibold text-rose-400 font-mono-tabular">
              Ended
            </span>
          ) : (
            <span className="text-xs font-bold momi-gold font-mono-tabular tracking-tight">
              {days > 0 ? `${days}d ` : ''}
              {String(hours).padStart(2, '0')}h:{String(minutes).padStart(2, '0')}m:{String(seconds).padStart(2, '0')}s
            </span>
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
              aria-label="Set countdown end time"
              className="min-h-[32px] px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap"
            >
              <Pencil className="w-3 h-3 momi-gold" />
              <span>{isEditing ? 'Close' : 'Edit'}</span>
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
