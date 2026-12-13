import React, { useEffect, useState, useCallback } from 'react';
import { User, AppCountdown } from '../types';
import { supabaseService } from '../services/supabaseService';
import { SHOWCASE_PROFILES } from '../data/showcaseProfiles';
import { ShowcaseEntryItem } from './LandingPageView';
import { LiveVisitorsWidget } from './LiveVisitorsWidget';
import { applyMomiCoreWatermarkToImageFile } from '../utils/watermark';
import {
  UploadCloud,
  Users,
  Mail,
  Video,
  Timer,
  Eye,
  LogOut,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  Plus,
  ExternalLink,
  Copy,
  Download,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';

interface WaitlistRow {
  id: string;
  creatorName?: string;
  email: string;
  createdAt: string;
}

interface SubmissionRow {
  id: string;
  name: string;
  email: string;
  videoLink: string;
  niche: string;
  status: 'pending' | 'reviewed' | 'approved';
  createdAt: string;
}

interface OwnerDashboardViewProps {
  currentUser: User;
  onPreviewVisitorPage: () => void;
  onOpenLegacyStudio?: () => void;
  onLogout: () => void;
}

const MC_LOGO_SRC =
  '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';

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

interface CreatorDirectoryItem {
  id: string;
  creator: string;
  status: string;
  monetized: string;
  createdAt: string;
}

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  currentUser,
  onPreviewVisitorPage,
  onOpenLegacyStudio,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'upload' | 'directory' | 'submissions' | 'waitlist' | 'countdown' | 'visitors'>('upload');

  const [showcaseEntries, setShowcaseEntries] = useState<ShowcaseEntryItem[]>([]);
  const [directoryEntries, setDirectoryEntries] = useState<CreatorDirectoryItem[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistRow[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Owner-only: Add Creator to Verify & Monetized List
  const [dirCreatorName, setDirCreatorName] = useState('');
  const [dirStatus, setDirStatus] = useState('Verified Partner');
  const [dirMonetized, setDirMonetized] = useState('Monetized');
  const [dirSaving, setDirSaving] = useState(false);

  // Upload new showcase item form
  const [selectedCreatorId, setSelectedCreatorId] = useState(SHOWCASE_PROFILES[0]?.id || 'persona_amir');
  const [entryTitle, setEntryTitle] = useState('');
  const [entryDescription, setEntryDescription] = useState('');
  const [entryImageUrl, setEntryImageUrl] = useState('');
  const [entryVideoLink, setEntryVideoLink] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Countdown controls
  const [cdTitle, setCdTitle] = useState('MomiCore Live Countdown');
  const [cdSubtitle, setCdSubtitle] = useState('Tuesday, January 12, 2027 · 12:00 AM');
  const [cdEndsAt, setCdEndsAt] = useState('2027-01-12T00:00');
  const [cdSaving, setCdSaving] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [scRes, dirRes, wlRes, subRes, countdownData] = await Promise.all([
        fetch('/api/landing/showcase').then(r => (r.ok ? r.json() : [])).catch(() => []),
        fetch('/api/landing/creator-directory').then(r => (r.ok ? r.json() : [])).catch(() => []),
        fetch('/api/landing/waitlist').then(r => (r.ok ? r.json() : [])).catch(() => []),
        fetch('/api/landing/submissions').then(r => (r.ok ? r.json() : [])).catch(() => []),
        supabaseService.getCountdown().catch(() => null as AppCountdown | null),
      ]);
      setShowcaseEntries(Array.isArray(scRes) ? scRes : []);
      setDirectoryEntries(Array.isArray(dirRes) ? dirRes : []);
      setWaitlist(Array.isArray(wlRes) ? wlRes : []);
      setSubmissions(Array.isArray(subRes) ? subRes : []);
      if (countdownData) {
        setCdTitle(countdownData.title);
        setCdSubtitle(countdownData.subtitle);
        setCdEndsAt(toDatetimeLocalInput(countdownData.endsAt));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedPersona = SHOWCASE_PROFILES.find(p => p.id === selectedCreatorId) || SHOWCASE_PROFILES[0];

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const cleanDataUrl = await applyMomiCoreWatermarkToImageFile(file, 'media');
      setEntryImageUrl(cleanDataUrl);
      notify('success', 'Image prepared for upload.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not process image file.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handlePublishShowcaseEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryTitle.trim() || !entryImageUrl.trim()) {
      notify('error', 'Please enter a title and upload or paste an image URL.');
      return;
    }

    setPublishing(true);
    try {
      const res = await fetch('/api/landing/showcase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creatorId: selectedPersona.id,
          creatorName: selectedPersona.name,
          creatorUsername: selectedPersona.username,
          creatorAvatar: selectedPersona.avatar,
          niche: selectedPersona.category,
          title: entryTitle.trim(),
          description: entryDescription.trim(),
          imageUrl: entryImageUrl.trim(),
          videoLink: entryVideoLink.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not upload showcase item.');
      setShowcaseEntries(prev => [data, ...prev]);
      setEntryTitle('');
      setEntryDescription('');
      setEntryImageUrl('');
      setEntryVideoLink('');
      notify('success', `Published "${data.title}" under ${selectedPersona.category}!`);
    } catch (err: any) {
      notify('error', err?.message || 'Failed to publish showcase item.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteShowcaseEntry = async (id: string) => {
    try {
      const res = await fetch(`/api/landing/showcase/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setShowcaseEntries(prev => prev.filter(item => item.id !== id));
      notify('success', 'Showcase item removed.');
    } catch {
      notify('error', 'Could not delete showcase item.');
    }
  };

  const handleUpdateSubmissionStatus = async (id: string, status: 'pending' | 'reviewed' | 'approved') => {
    try {
      const res = await fetch(`/api/landing/submissions/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Update failed');
      const updated = await res.json();
      setSubmissions(prev => prev.map(s => (s.id === id ? updated : s)));
      notify('success', `Submission marked as ${status}.`);
    } catch {
      notify('error', 'Could not update submission status.');
    }
  };

  const handleDeleteSubmission = async (id: string) => {
    try {
      const res = await fetch(`/api/landing/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setSubmissions(prev => prev.filter(s => s.id !== id));
      notify('success', 'Submission removed.');
    } catch {
      notify('error', 'Could not delete submission.');
    }
  };

  const handleDeleteWaitlist = async (id: string) => {
    try {
      const res = await fetch(`/api/landing/waitlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setWaitlist(prev => prev.filter(w => w.id !== id));
      notify('success', 'Subscriber removed.');
    } catch {
      notify('error', 'Could not delete waitlist entry.');
    }
  };

  const handleCopyWaitlistEmails = async () => {
    const text = waitlist.map(w => w.email).join(', ');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `Copied ${waitlist.length} waitlist emails.`);
    } catch {
      notify('error', 'Clipboard access blocked.');
    }
  };

  const handleDownloadWaitlistCsv = () => {
    if (waitlist.length === 0) return;
    const escapeCell = (val: string) =>
      /[",\n\r]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
    const csv = [
      'creator_name,email,joined_at',
      ...waitlist.map(w => `${escapeCell(w.creatorName || 'MomiCore Creator')},${escapeCell(w.email)},${escapeCell(w.createdAt)}`),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'momicore-waitlist-emails.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('success', `Exported ${waitlist.length} waitlist emails to CSV.`);
  };

  const handleDownloadSubmissionsCsv = () => {
    if (submissions.length === 0) return;
    const escapeCell = (val: string) =>
      /[",\n\r]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
    const csv = [
      'name,email,video_link,status,submitted_at',
      ...submissions.map(s =>
        [escapeCell(s.name), escapeCell(s.email), escapeCell(s.videoLink), escapeCell(s.status), escapeCell(s.createdAt)].join(',')
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'momicore-video-submissions.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('success', `Exported ${submissions.length} video submissions to CSV.`);
  };

  const handleAddDirectoryCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirCreatorName.trim()) {
      notify('error', 'Please enter the Creator name.');
      return;
    }
    setDirSaving(true);
    try {
      const res = await fetch('/api/landing/creator-directory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creator: dirCreatorName.trim(),
          status: dirStatus.trim() || 'Verified Partner',
          monetized: dirMonetized.trim() || 'Monetized',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not add creator.');
      setDirectoryEntries(prev => [data, ...prev]);
      setDirCreatorName('');
      notify('success', `Added "${data.creator}" to the public Verify & Monetized table.`);
    } catch (err: any) {
      notify('error', err?.message || 'Failed to add creator.');
    } finally {
      setDirSaving(false);
    }
  };

  const handleUpdateDirectoryCreator = async (id: string, patch: { status?: string; monetized?: string }) => {
    try {
      const res = await fetch(`/api/landing/creator-directory/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Update failed');
      const updated = await res.json();
      setDirectoryEntries(prev => prev.map(row => (row.id === id ? updated : row)));
      notify('success', `Updated "${updated.creator}".`);
    } catch {
      notify('error', 'Could not update creator entry.');
    }
  };

  const handleDeleteDirectoryCreator = async (id: string) => {
    try {
      const res = await fetch(`/api/landing/creator-directory/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setDirectoryEntries(prev => prev.filter(r => r.id !== id));
      notify('success', 'Creator removed from list.');
    } catch {
      notify('error', 'Could not remove creator.');
    }
  };

  const handleSaveCountdown = async (e: React.FormEvent) => {
    e.preventDefault();
    setCdSaving(true);
    try {
      const parsed = new Date(cdEndsAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error('Please choose a valid target launch date and time.');
      }
      const wallClockEndsAt =
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(cdEndsAt.trim())
          ? `${cdEndsAt.trim()}:00`
          : cdEndsAt.trim();
      const formattedSubtitle = parsed.toLocaleString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).replace(', 12:00 AM', ' · 12:00 AM');
      await supabaseService.updateCountdown({
        title: cdTitle.trim() || 'MomiCore Live Countdown',
        subtitle: cdSubtitle.trim() || formattedSubtitle,
        endsAt: wallClockEndsAt,
        isActive: true,
      });
      window.dispatchEvent(new CustomEvent('momicore-countdown-updated'));
      notify('success', 'Launch countdown updated live across the visitor page.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not update countdown.');
    } finally {
      setCdSaving(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[linear-gradient(155deg,#2b0612_0%,#111918_45%,#052b21_100%)] text-[#faf5ea]">
      {/* Owner Header */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#1a060e]/90 border-b border-[#d99b52]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-[4rem] py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={MC_LOGO_SRC}
              alt="MC Logo"
              className="w-10 h-10 rounded-xl object-cover border border-[#e5c158]/70 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-lg text-[#f7e7c4]">
                  Owner Upload &amp; Admin Studio
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#e5c158]/20 border border-[#e5c158]/50 text-[10px] font-bold uppercase tracking-wider text-[#f0cf7b]">
                  Owner
                </span>
              </div>
              <p className="text-xs text-[#cbbba2] truncate">{currentUser.email || 'syali6512@gmail.com'}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPreviewVisitorPage}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/45 text-xs font-semibold text-white flex items-center gap-1.5 transition"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Visitor Page</span>
            </button>

            {onOpenLegacyStudio && (
              <button
                type="button"
                onClick={onOpenLegacyStudio}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-black/35 hover:bg-black/50 border border-[#d99b52]/35 text-xs font-semibold text-[#f0cf7b] flex items-center gap-1.5 transition"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Full Studio</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadAll()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#d99b52]" />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-400/40 text-xs font-semibold text-rose-100 flex items-center gap-1.5 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                : 'bg-rose-500/15 border-rose-400/45 text-rose-300'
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

        {/* Quick Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Showcase Entries</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#f0cf7b] mt-1">{showcaseEntries.length}</p>
            <span className="text-[11px] text-emerald-300">Across 10 separate niches</span>
          </div>
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Waitlist Emails</span>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-300 mt-1">{waitlist.length}</p>
            <span className="text-[11px] text-[#cbbba2]">Notify Me signups</span>
          </div>
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Video Submissions</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#f7e7c4] mt-1">{submissions.length}</p>
            <span className="text-[11px] text-[#cbbba2]">
              {submissions.filter(s => s.status === 'pending').length} pending review
            </span>
          </div>
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Launch Target</span>
            <p className="font-mono-tabular text-sm font-bold text-[#f0cf7b] mt-2 truncate">
              {new Date(`${cdEndsAt}`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
            <span className="text-[11px] text-emerald-300">Live Countdown Active</span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/10">
          {[
            { id: 'upload', label: 'Upload Showcase Data', icon: UploadCloud },
            { id: 'directory', label: `Verify & Monetized List (${directoryEntries.length})`, icon: ShieldCheck },
            { id: 'submissions', label: `Submitted Videos (${submissions.length})`, icon: Video },
            { id: 'waitlist', label: `Waitlist Emails (${waitlist.length})`, icon: Mail },
            { id: 'countdown', label: 'Countdown Settings', icon: Timer },
            { id: 'visitors', label: 'Real-Time Visitors', icon: Users },
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition border ${
                  active
                    ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] border-[#f0cf7b]/60 text-white shadow'
                    : 'bg-black/30 border-white/10 text-[#dcd0bc] hover:border-[#d99b52]/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-[#cbbba2] gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#e5c158]" />
            <span>Loading owner studio data...</span>
          </div>
        ) : (
          <>
            {/* TAB 1: UPLOAD SHOWCASE DATA */}
            {activeTab === 'upload' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handlePublishShowcaseEntry}
                  className="lg:col-span-5 rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4 h-fit"
                >
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-[#f7e7c4] flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#e5c158]" />
                      <span>Upload New Niche Entry</span>
                    </h2>
                    <p className="text-xs text-[#cbbba2]">
                      Assign an upload to any of the 10 showcase users. Each niche stays separate on the landing page.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">
                      Showcase Creator &amp; Niche
                    </label>
                    <select
                      value={selectedCreatorId}
                      onChange={e => setSelectedCreatorId(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#e5c158]"
                    >
                      {SHOWCASE_PROFILES.map((p, idx) => (
                        <option key={p.id} value={p.id} className="bg-[#19090f] text-white">
                          #{idx + 1} · {p.category} ({p.name})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Title</label>
                    <input
                      type="text"
                      required
                      value={entryTitle}
                      onChange={e => setEntryTitle(e.target.value)}
                      placeholder="e.g. Emerald Horizon — Official Poster"
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      value={entryDescription}
                      onChange={e => setEntryDescription(e.target.value)}
                      placeholder="Short summary for this niche showcase card..."
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158] resize-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#dfd2bc]">
                      Image Upload or URL
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-800/75 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5 shrink-0">
                        {uploadingImage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>Choose File</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageFileChange}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        required
                        value={entryImageUrl}
                        onChange={e => setEntryImageUrl(e.target.value)}
                        placeholder="https://... or /media/posters/..."
                        className="flex-1 rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                    {entryImageUrl && (
                      <img
                        src={entryImageUrl}
                        alt="Upload preview"
                        referrerPolicy="no-referrer"
                        className="w-36 aspect-[3/4] object-cover rounded-xl border border-[#d99b52]/40"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">
                      Future Video Reference Link <span className="text-[#9c8f7b]">(optional)</span>
                    </label>
                    <input
                      type="url"
                      value={entryVideoLink}
                      onChange={e => setEntryVideoLink(e.target.value)}
                      placeholder="Saved for launch day video rollout"
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={publishing || uploadingImage}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                  >
                    {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                    <span>Publish to {selectedPersona.category}</span>
                  </button>
                </form>

                {/* Published Showcase Entries */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                      Published Niche Showcase Posters ({showcaseEntries.length})
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {showcaseEntries.map(item => (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-[#d99b52]/25 bg-black/35 overflow-hidden flex flex-col justify-between shadow-lg"
                      >
                        <div className="relative aspect-[3/4] bg-[#12070c] overflow-hidden">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 to-transparent"
                          />
                        </div>
                        <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                                {item.niche}
                              </span>
                              <span className="text-[10px] text-[#cbbba2] font-mono-tabular">
                                @{item.creatorUsername}
                              </span>
                            </div>
                            <h4 className="text-sm font-semibold text-[#f8edd5]">{item.title}</h4>
                            {item.description && (
                              <p className="text-xs text-[#cbbba2] line-clamp-2 mt-1">{item.description}</p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                            <span className="text-[11px] text-[#cbbba2]">
                              {new Date(item.createdAt).toLocaleDateString()}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteShowcaseEntry(item.id)}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-xs font-semibold flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 1B: OWNER-ONLY VERIFY & MONETIZED LIST */}
            {activeTab === 'directory' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleAddDirectoryCreator}
                  className="lg:col-span-5 rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4 h-fit"
                >
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-[#f7e7c4] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#e5c158]" />
                      <span>Add User to Verify &amp; Monetized List</span>
                    </h2>
                    <p className="text-xs text-[#cbbba2]">
                      Only you (Owner) can add or manage creators shown in the 3-column Creator | Status | Monetized table under the countdown.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Creator Name</label>
                    <input
                      type="text"
                      required
                      value={dirCreatorName}
                      onChange={e => setDirCreatorName(e.target.value)}
                      placeholder="e.g. Ayesha Noor Studio"
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Verification Status</label>
                    <select
                      value={dirStatus}
                      onChange={e => setDirStatus(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#e5c158]"
                    >
                      <option value="Verified Partner" className="bg-[#19090f]">Verified Partner</option>
                      <option value="Approved" className="bg-[#19090f]">Approved</option>
                      <option value="Verified" className="bg-[#19090f]">Verified</option>
                      <option value="In Review" className="bg-[#19090f]">In Review</option>
                      <option value="Pending Review" className="bg-[#19090f]">Pending Review</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Monetized Status</label>
                    <select
                      value={dirMonetized}
                      onChange={e => setDirMonetized(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#e5c158]"
                    >
                      <option value="Monetized" className="bg-[#19090f]">Monetized</option>
                      <option value="Yes · Day-1 Launch" className="bg-[#19090f]">Yes · Day-1 Launch</option>
                      <option value="Pending Approval" className="bg-[#19090f]">Pending Approval</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={dirSaving}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                  >
                    {dirSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>Add to Verify &amp; Monetized List</span>
                  </button>
                </form>

                <div className="lg:col-span-7 rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                      Owner-Added Verified &amp; Monetized Creators ({directoryEntries.length})
                    </h3>
                    <p className="text-xs text-[#cbbba2]">
                      These appear at the top of the public Creator | Status | Monetized table alongside approved submissions and showcase partners.
                    </p>
                  </div>

                  {directoryEntries.length === 0 ? (
                    <p className="text-xs text-[#cbbba2] py-10 text-center">
                      No custom creators added yet. Use the form on the left to add any creator to the verified and monetized list.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {directoryEntries.map(row => (
                        <div
                          key={row.id}
                          className="rounded-2xl border border-white/15 bg-black/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="font-semibold text-sm text-[#f7e7c4] truncate">{row.creator}</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-semibold text-emerald-300">
                                {row.status}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#e5c158]/15 border border-[#e5c158]/40 text-[11px] font-semibold text-[#f5dfaa]">
                                {row.monetized}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateDirectoryCreator(row.id, {
                                  status: 'Verified Partner',
                                  monetized: 'Monetized',
                                })
                              }
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Verify &amp; Monetize
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDirectoryCreator(row.id)}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-xs font-semibold"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SUBMITTED VIDEOS */}
            {activeTab === 'submissions' && (
              <div className="rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#f7e7c4]">
                      Submitted Creator Video Links ({submissions.length})
                    </h2>
                    <p className="text-xs text-[#cbbba2]">
                      Saved privately for founder analysis &amp; day-one monetization approval.
                    </p>
                  </div>

                  {submissions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDownloadSubmissionsCsv}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Submissions CSV</span>
                    </button>
                  )}
                </div>

                {submissions.length === 0 ? (
                  <p className="text-xs text-[#cbbba2] py-10 text-center">
                    No creator submissions yet. Visitors can submit their Name, Email, and Video Link from the landing page.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {submissions.map(sub => (
                      <div
                        key={sub.id}
                        className="rounded-2xl border border-white/15 bg-black/35 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-[#f7e7c4]">{sub.name}</span>
                            <span className="text-xs text-[#cbbba2] font-mono-tabular">{sub.email}</span>
                            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/15 text-[10px] text-[#e5c158]">
                              {sub.niche}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                sub.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : sub.status === 'reviewed'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-white/10 text-[#dcd0bc]'
                              }`}
                            >
                              {sub.status}
                            </span>
                          </div>

                          <a
                            href={sub.videoLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-emerald-300 hover:underline flex items-center gap-1 break-all"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>{sub.videoLink}</span>
                          </a>
                          <p className="text-[11px] text-[#9c8f7b]">
                            Submitted {new Date(sub.createdAt).toLocaleString()}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleUpdateSubmissionStatus(sub.id, 'approved')}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateSubmissionStatus(sub.id, 'reviewed')}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold"
                          >
                            Mark Reviewed
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSubmission(sub.id)}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-xs font-semibold"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: WAITLIST EMAILS */}
            {activeTab === 'waitlist' && (
              <div className="rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#f7e7c4]">
                      Early Launch Waitlist ({waitlist.length})
                    </h2>
                    <p className="text-xs text-[#cbbba2]">
                      Collected from &ldquo;Be First. Join MomiCore.&rdquo; — saved for post-launch outreach.
                    </p>
                  </div>

                  {waitlist.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyWaitlistEmails()}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-black/40 hover:bg-white/10 border border-[#d99b52]/40 text-xs font-semibold text-[#f0cf7b] flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy All Emails</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadWaitlistCsv}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Emails CSV</span>
                      </button>
                    </div>
                  )}
                </div>

                {waitlist.length === 0 ? (
                  <p className="text-xs text-[#cbbba2] py-10 text-center">
                    No waitlist subscribers yet.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {waitlist.map(row => (
                      <div key={row.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#f7e7c4] truncate">
                            {row.creatorName || 'MomiCore Creator'}
                          </p>
                          <p className="text-xs text-emerald-300 font-mono-tabular truncate">{row.email}</p>
                          <p className="text-[11px] text-[#9c8f7b]">
                            Joined {new Date(row.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteWaitlist(row.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-semibold shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: COUNTDOWN SETTINGS */}
            {activeTab === 'countdown' && (
              <form
                onSubmit={handleSaveCountdown}
                className="max-w-xl rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-[#f7e7c4]">
                    MomiCore Live Countdown Target
                  </h2>
                  <p className="text-xs text-[#cbbba2]">
                    Controls the live ticking countdown displayed at the top of the visitor landing page.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Heading</label>
                  <input
                    type="text"
                    required
                    value={cdTitle}
                    onChange={e => setCdTitle(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#e5c158]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">
                    Target Date &amp; Time (end_date)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={cdEndsAt}
                    onChange={e => setCdEndsAt(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm font-mono-tabular text-white focus:outline-none focus:border-[#e5c158]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCdEndsAt('2027-01-12T00:00')}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-[#f0cf7b]"
                  >
                    Reset to Tue, Jan 12, 2027 · 12:00 AM
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={cdSaving}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center gap-2 shadow-lg disabled:opacity-50"
                >
                  {cdSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Live Countdown</span>
                </button>
              </form>
            )}

            {/* TAB 5: REAL-TIME DAILY VISITORS */}
            {activeTab === 'visitors' && (
              <div className="rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6">
                <LiveVisitorsWidget variant="panel" />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
