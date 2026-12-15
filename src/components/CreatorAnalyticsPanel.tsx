import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Eye,
  Users,
  MousePointerClick,
  Percent,
  Download,
  RefreshCw,
  Search,
  ArrowUpDown,
  Loader2,
  AlertCircle,
  FilterX,
  BarChart3,
} from 'lucide-react';
import { ownerFetch } from '../lib/ownerAuth';
import { sanitizeMediaSrc } from '../utils/safeUrl';
import { VerifiedBadge } from './VerifiedBadge';

interface AnalyticsSummary {
  totalViews: number;
  totalImpressions: number;
  uniqueReach: number;
  totalEngagements: number;
  posterOpens: number;
  offlineSaves: number;
  linkClicks: number;
  engagementRate: number;
  activeCreatorsCount: number;
  trackedPostsCount: number;
  liveOnline: number;
  totalVisits: number;
  avgVisitDurationSeconds: number;
}

interface TimeSeriesPoint {
  date: string;
  label: string;
  views: number;
  impressions: number;
  reach: number;
  engagements: number;
  opens: number;
  saves: number;
}

interface CreatorStatRow {
  creatorId: string;
  name: string;
  username: string;
  avatar: string;
  niche: string;
  isVerified: boolean;
  isMonetized: boolean;
  postsCount: number;
  impressions: number;
  opens: number;
  saves: number;
  clicks: number;
  views: number;
  engagements: number;
  uniqueReach: number;
  engagementRate: number;
}

interface PostStatRow {
  postId: string;
  creatorId: string;
  creatorName: string;
  creatorUsername: string;
  niche: string;
  title: string;
  imageUrl: string;
  createdAt: string;
  impressions: number;
  opens: number;
  saves: number;
  clicks: number;
  views: number;
  uniqueReach: number;
  engagements: number;
  engagementRate: number;
  lastEventAt: string | null;
}

interface NicheStatRow {
  niche: string;
  postsCount: number;
  impressions: number;
  opens: number;
  saves: number;
  clicks: number;
  views: number;
  engagements: number;
  filterClicks: number;
  uniqueReach: number;
  engagementRate: number;
}

interface RecentActivityRow {
  id: string;
  eventType: 'impression' | 'post_open' | 'save_offline' | 'link_click' | 'niche_view';
  postId?: string;
  title: string;
  creatorId?: string;
  creatorName: string;
  niche: string;
  visitorTag: string;
  timestamp: string;
}

interface CreatorAnalyticsReport {
  windowDays: number;
  summary: AnalyticsSummary;
  timeSeries: TimeSeriesPoint[];
  creators: CreatorStatRow[];
  posts: PostStatRow[];
  niches: NicheStatRow[];
  recentActivity: RecentActivityRow[];
}

type SortKey = 'views' | 'uniqueReach' | 'opens' | 'saves' | 'engagements' | 'engagementRate';
type TimeframeOption = '7' | '14' | '30' | 'all';

const MC_FALLBACK_IMG =
  '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';

const EVENT_LABEL_MAP: Record<RecentActivityRow['eventType'], string> = {
  impression: 'Post Impression',
  post_open: 'Opened Poster',
  save_offline: 'Saved Offline',
  link_click: 'Opened Reference Link',
  niche_view: 'Filtered Category',
};

function formatCompactTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const CreatorAnalyticsPanel: React.FC = () => {
  const [days, setDays] = useState<TimeframeOption>('7');
  const [creatorIdFilter, setCreatorIdFilter] = useState<string>('ALL');
  const [nicheFilter, setNicheFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('views');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [showViewsSeries, setShowViewsSeries] = useState(true);
  const [showReachSeries, setShowReachSeries] = useState(true);
  const [showEngSeries, setShowEngSeries] = useState(true);

  const [report, setReport] = useState<CreatorAnalyticsReport | null>(null);
  const [allCreatorsOptions, setAllCreatorsOptions] = useState<Array<{ id: string; name: string; niche: string }>>([]);
  const [allNichesOptions, setAllNichesOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchReport = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setErrorMsg(null);

      try {
        const params = new URLSearchParams({
          days,
          creatorId: creatorIdFilter,
          niche: nicheFilter,
        });
        const res = await ownerFetch(`/api/analytics/creators?${params.toString()}`);
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) {
          throw new Error(data?.error || 'Unable to load creator analytics.');
        }

        const typed = data as CreatorAnalyticsReport;
        setReport(typed);

        // Preserve full dropdown options when viewing unfiltered catalog
        if (creatorIdFilter === 'ALL' && nicheFilter === 'ALL') {
          setAllCreatorsOptions(
            typed.creators.map(c => ({ id: c.creatorId, name: c.name, niche: c.niche }))
          );
          setAllNichesOptions(typed.niches.map(n => n.niche));
        } else {
          setAllCreatorsOptions(prev =>
            prev.length > 0 ? prev : typed.creators.map(c => ({ id: c.creatorId, name: c.name, niche: c.niche }))
          );
          setAllNichesOptions(prev =>
            prev.length > 0 ? prev : typed.niches.map(n => n.niche)
          );
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to fetch analytics telemetry.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [days, creatorIdFilter, nicheFilter]
  );

  useEffect(() => {
    void fetchReport(false);
  }, [fetchReport]);

  useEffect(() => {
    let debounceTimer: number | null = null;
    const onLiveUpdate = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void fetchReport(true);
      }, 350);
    };
    window.addEventListener('momicore-analytics-updated', onLiveUpdate);
    window.addEventListener('momicore-landing-data-updated', onLiveUpdate);
    return () => {
      window.removeEventListener('momicore-analytics-updated', onLiveUpdate);
      window.removeEventListener('momicore-landing-data-updated', onLiveUpdate);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    };
  }, [fetchReport]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleResetFilters = () => {
    setCreatorIdFilter('ALL');
    setNicheFilter('ALL');
    setSearchQuery('');
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        days,
        creatorId: creatorIdFilter,
        niche: nicheFilter,
      });
      const res = await ownerFetch(`/api/analytics/creators/export?${params.toString()}`);
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || 'Export failed.');
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `momicore-creator-analytics-${days}d.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to export analytics CSV.');
    } finally {
      setExporting(false);
    }
  };

  const filteredAndSortedPosts = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = report.posts.filter(p => {
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.creatorName.toLowerCase().includes(q) ||
        p.creatorUsername.toLowerCase().includes(q) ||
        p.niche.toLowerCase().includes(q)
      );
    });
    const dirFactor = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const diff = (a[sortKey] - b[sortKey]) * dirFactor;
      if (diff !== 0) return diff;
      return (b.engagements - a.engagements) || a.title.localeCompare(b.title);
    });
  }, [report, searchQuery, sortKey, sortDir]);

  const hasChartData = useMemo(() => {
    if (!report) return false;
    return report.timeSeries.some(pt => pt.views > 0 || pt.reach > 0 || pt.engagements > 0);
  }, [report]);

  const nicheBarData = useMemo(() => {
    if (!report) return [];
    return report.niches.slice(0, 10).map(n => ({
      name: n.niche.length > 20 ? `${n.niche.slice(0, 18)}…` : n.niche,
      fullNiche: n.niche,
      Views: n.views,
      Reach: n.uniqueReach,
      Engagements: n.engagements,
    }));
  }, [report]);

  const hasActiveFilters = creatorIdFilter !== 'ALL' || nicheFilter !== 'ALL' || searchQuery.trim().length > 0;

  if (loading && !report) {
    return (
      <div className="rounded-3xl border border-[#d99b52]/30 bg-black/35 p-12 flex flex-col items-center justify-center gap-3 text-xs text-[#cbbba2]">
        <Loader2 className="w-6 h-6 animate-spin text-[#e5c158]" />
        <span>Loading creator analytics telemetry...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="rounded-3xl border border-[#d99b52]/35 bg-[linear-gradient(155deg,rgba(46,9,22,0.9),rgba(7,37,29,0.9))] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f7e7c4] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#e5c158] shrink-0" />
              <span>Creator Analytics &amp; Post Reach</span>
            </h2>
            <p className="text-xs text-[#cbbba2]">
              Real-time tracking of post views, deduplicated visitor reach, poster opens, and offline saves.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Timeframe Segmented Control */}
            <div
              role="group"
              aria-label="Analytics timeframe"
              className="inline-flex items-center rounded-xl bg-black/45 border border-white/10 p-1"
            >
              {(
                [
                  { id: '7', label: '7D' },
                  { id: '14', label: '14D' },
                  { id: '30', label: '30D' },
                  { id: 'all', label: 'All Time' },
                ] as Array<{ id: TimeframeOption; label: string }>
              ).map(tf => {
                const active = days === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setDays(tf.id)}
                    className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                      active
                        ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-white shadow'
                        : 'text-[#cbbba2] hover:text-white'
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void fetchReport(true)}
              disabled={refreshing}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-black/40 hover:bg-white/10 border border-white/15 text-xs font-semibold text-[#f5ebd6] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#d99b52] ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={exporting || !report || report.posts.length === 0}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Creator & Category Dropdown Filters */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-2 border-t border-white/10">
          <div className="flex-1 min-w-[200px]">
            <label htmlFor="analytics-creator-select" className="sr-only">
              Filter by Creator
            </label>
            <select
              id="analytics-creator-select"
              value={creatorIdFilter}
              onChange={e => setCreatorIdFilter(e.target.value)}
              className="w-full min-h-[40px] rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-[#e5c158]"
            >
              <option value="ALL" className="bg-[#19090f] text-white">
                All Creators ({allCreatorsOptions.length})
              </option>
              {allCreatorsOptions.map(c => (
                <option key={c.id} value={c.id} className="bg-[#19090f] text-white">
                  {c.name} · {c.niche}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 min-w-[200px]">
            <label htmlFor="analytics-niche-select" className="sr-only">
              Filter by Category
            </label>
            <select
              id="analytics-niche-select"
              value={nicheFilter}
              onChange={e => setNicheFilter(e.target.value)}
              className="w-full min-h-[40px] rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-[#e5c158]"
            >
              <option value="ALL" className="bg-[#19090f] text-white">
                All Categories ({allNichesOptions.length})
              </option>
              {allNichesOptions.map(nicheName => (
                <option key={nicheName} value={nicheName} className="bg-[#19090f] text-white">
                  {nicheName}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-[#e5c158]/40 text-xs font-semibold text-[#f0cf7b] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
            >
              <FilterX className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {report && (
        <>
          {/* 4 Single-Elevation KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  Total Post Views
                </span>
                <Eye className="w-4 h-4 text-[#e5c158]" />
              </div>
              <p className="font-mono-tabular text-3xl font-bold text-[#f9eed4]">
                {report.summary.totalViews.toLocaleString()}
              </p>
              <p className="text-xs text-[#cbbba2] font-mono-tabular">
                {report.summary.totalImpressions.toLocaleString()} feed impressions
              </p>
            </div>

            <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  Unique Post Reach
                </span>
                <Users className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="font-mono-tabular text-3xl font-bold text-emerald-300">
                {report.summary.uniqueReach.toLocaleString()}
              </p>
              <p className="text-xs text-[#cbbba2] font-mono-tabular">
                {report.summary.totalVisits.toLocaleString()} site visits · {report.summary.liveOnline} online
              </p>
            </div>

            <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  Total Engagements
                </span>
                <MousePointerClick className="w-4 h-4 text-[#f0cf7b]" />
              </div>
              <p className="font-mono-tabular text-3xl font-bold text-[#f0cf7b]">
                {report.summary.totalEngagements.toLocaleString()}
              </p>
              <p className="text-xs text-[#cbbba2] font-mono-tabular">
                {report.summary.posterOpens.toLocaleString()} opens · {report.summary.offlineSaves.toLocaleString()} saves
              </p>
            </div>

            <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  Engagement Rate
                </span>
                <Percent className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="font-mono-tabular text-3xl font-bold text-[#f9eed4]">
                {report.summary.engagementRate.toFixed(1)}%
              </p>
              <p className="text-xs text-[#cbbba2] font-mono-tabular">
                Across {report.summary.trackedPostsCount} tracked posts
              </p>
            </div>
          </div>

          {/* Daily Views, Unique Reach & Engagement Curve */}
          <div className="rounded-3xl border border-[#d99b52]/30 bg-black/35 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#f7e7c4]">
                  Daily Views, Reach &amp; Engagement Trend
                </h3>
                <p className="text-xs text-[#cbbba2]">
                  {days === 'all' ? 'Last 14 days breakdown (totals include all time)' : `Last ${days} days daily performance`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowViewsSeries(v => !v)}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap transition ${
                    showViewsSeries
                      ? 'bg-[#e5c158]/20 border-[#e5c158]/60 text-[#f5dfaa]'
                      : 'bg-black/30 border-white/10 text-[#9c8f7b]'
                  }`}
                >
                  Views
                </button>
                <button
                  type="button"
                  onClick={() => setShowReachSeries(v => !v)}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap transition ${
                    showReachSeries
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : 'bg-black/30 border-white/10 text-[#9c8f7b]'
                  }`}
                >
                  Unique Reach
                </button>
                <button
                  type="button"
                  onClick={() => setShowEngSeries(v => !v)}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap transition ${
                    showEngSeries
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                      : 'bg-black/30 border-white/10 text-[#9c8f7b]'
                  }`}
                >
                  Engagements
                </button>
              </div>
            </div>

            {!hasChartData ? (
              <div className="h-[220px] rounded-2xl border border-white/10 bg-black/25 flex flex-col items-center justify-center text-center px-4 gap-2">
                <p className="text-sm font-semibold text-[#f7e7c4]">No views recorded for this selection yet</p>
                <p className="text-xs text-[#cbbba2] max-w-md">
                  Tracking is live. As visitors scroll through showcase posters, open cards, or save images offline, daily curves populate automatically.
                </p>
              </div>
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.timeSeries} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="mcViewsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#e5c158" stopOpacity={0.45} />
                        <stop offset="95%" stopColor="#e5c158" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="mcReachGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#34d399" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="mcEngGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#fb7185" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#fb7185" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis
                      dataKey="label"
                      stroke="#a89b87"
                      tick={{ fill: '#cbbba2', fontSize: 11 }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="#a89b87"
                      tick={{ fill: '#cbbba2', fontSize: 11 }}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#160a0f',
                        border: '1px solid rgba(217, 155, 82, 0.45)',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#faf5ea',
                      }}
                    />
                    {showViewsSeries && (
                      <Area
                        type="monotone"
                        dataKey="views"
                        name="Views"
                        stroke="#e5c158"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#mcViewsGrad)"
                      />
                    )}
                    {showReachSeries && (
                      <Area
                        type="monotone"
                        dataKey="reach"
                        name="Unique Reach"
                        stroke="#34d399"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#mcReachGrad)"
                      />
                    )}
                    {showEngSeries && (
                      <Area
                        type="monotone"
                        dataKey="engagements"
                        name="Engagements"
                        stroke="#fb7185"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#mcEngGrad)"
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Creator Breakdown + Niche Reach Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Niche Reach & Views Comparison */}
            <div className="lg:col-span-6 rounded-3xl border border-[#d99b52]/30 bg-black/35 p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#f7e7c4]">
                  Category Reach &amp; Views
                </h3>
                <p className="text-xs text-[#cbbba2]">
                  Compares total post views against unique visitor reach per showcase category.
                </p>
              </div>

              {nicheBarData.length === 0 ? (
                <p className="text-xs text-[#cbbba2] py-12 text-center">No categories available for this filter.</p>
              ) : (
                <div className="h-[310px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={nicheBarData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fill: '#cbbba2', fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={132}
                        tick={{ fill: '#e8dcc6', fontSize: 11 }}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#160a0f',
                          border: '1px solid rgba(217, 155, 82, 0.45)',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#faf5ea',
                        }}
                      />
                      <Bar dataKey="Views" fill="#e5c158" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="Reach" fill="#34d399" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Right: Creator Performance Ranking (Click row to filter) */}
            <div className="lg:col-span-6 rounded-3xl border border-[#d99b52]/30 bg-black/35 p-5 sm:p-6 space-y-4 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-[#f7e7c4]">
                    Creator Leaderboard
                  </h3>
                  <p className="text-xs text-[#cbbba2]">
                    Click any creator to drill down into their post reach and engagement.
                  </p>
                </div>
                {creatorIdFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setCreatorIdFilter('ALL')}
                    className="text-xs font-semibold text-[#e5c158] hover:underline whitespace-nowrap shrink-0"
                  >
                    Show All
                  </button>
                )}
              </div>

              {report.creators.length === 0 ? (
                <p className="text-xs text-[#cbbba2] py-12 text-center">No creators match the active filter.</p>
              ) : (
                <div className="divide-y divide-white/10 max-h-[310px] overflow-y-auto pr-1">
                  {report.creators.map(creator => {
                    const isSelected = creatorIdFilter === creator.creatorId;
                    return (
                      <button
                        key={creator.creatorId}
                        type="button"
                        onClick={() =>
                          setCreatorIdFilter(prev => (prev === creator.creatorId ? 'ALL' : creator.creatorId))
                        }
                        className={`w-full py-3 px-2.5 text-left flex items-center justify-between gap-3 transition rounded-xl ${
                          isSelected ? 'bg-[#e5c158]/15' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={sanitizeMediaSrc(creator.avatar, MC_FALLBACK_IMG)}
                            alt={creator.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-[#d99b52]/40 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#f9eed4] truncate">{creator.name}</span>
                              <VerifiedBadge isVerified={creator.isVerified} mode="icon" />
                            </div>
                            <p className="text-[11px] text-[#cbbba2] truncate">
                              @{creator.username} · {creator.niche} · {creator.postsCount}{' '}
                              {creator.postsCount === 1 ? 'post' : 'posts'}
                            </p>
                          </div>
                        </div>

                        <div className="text-right font-mono-tabular shrink-0">
                          <p className="text-sm font-bold text-[#f0cf7b]">
                            {creator.views.toLocaleString()} <span className="text-[10px] font-normal text-[#cbbba2]">views</span>
                          </p>
                          <p className="text-[11px] text-emerald-300">
                            {creator.uniqueReach.toLocaleString()} reach · {creator.engagementRate.toFixed(1)}%
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sortable Post Reach & Engagement Table */}
          <div className="rounded-3xl border border-[#d99b52]/30 bg-black/35 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#f7e7c4]">
                  Post Reach &amp; Engagement Breakdown
                </h3>
                <p className="text-xs text-[#cbbba2]">
                  Detailed impressions, unique reach, opens, and offline saves per showcase entry.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#cbbba2] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search post title, creator, or niche..."
                  className="w-full min-h-[38px] rounded-xl bg-black/45 border border-[#d99b52]/30 pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                />
              </div>
            </div>

            {filteredAndSortedPosts.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-black/25 p-8 text-center space-y-3">
                <p className="text-xs sm:text-sm text-[#cbbba2]">
                  No posts match the current search or creator filter.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="min-h-[36px] px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-[#e5c158]/40 text-xs font-semibold text-[#f0cf7b]"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/10 bg-black/25">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead>
                    <tr className="border-b border-white/10 bg-black/40 text-[11px] font-bold uppercase tracking-[0.14em] text-[#f0cf7b]">
                      <th className="py-3 px-4">Post &amp; Creator</th>
                      {(
                        [
                          { key: 'views', label: 'Views' },
                          { key: 'uniqueReach', label: 'Reach' },
                          { key: 'opens', label: 'Opens' },
                          { key: 'saves', label: 'Saves' },
                          { key: 'engagements', label: 'Engagements' },
                          { key: 'engagementRate', label: 'Eng. Rate' },
                        ] as Array<{ key: SortKey; label: string }>
                      ).map(col => (
                        <th key={col.key} className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSort(col.key)}
                            className={`inline-flex items-center justify-end gap-1 whitespace-nowrap hover:text-white transition ${
                              sortKey === col.key ? 'text-white underline underline-offset-4' : ''
                            }`}
                          >
                            <span>{col.label}</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 text-xs">
                    {filteredAndSortedPosts.map(post => (
                      <tr key={post.postId} className="hover:bg-white/[0.03] transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={sanitizeMediaSrc(post.imageUrl, MC_FALLBACK_IMG)}
                              alt={post.title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-12 rounded-lg object-cover border border-[#d99b52]/30 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#f9eed4] truncate max-w-[260px]" title={post.title}>
                                {post.title}
                              </p>
                              <p className="text-[11px] text-[#cbbba2] truncate max-w-[260px]">
                                {post.creatorName} · {post.niche}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[#f9eed4]">
                          {post.views.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-emerald-300">
                          {post.uniqueReach.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-[#dcd0bc]">
                          {post.opens.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-[#dcd0bc]">
                          {post.saves.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[#f0cf7b]">
                          {post.engagements.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-[#e8dcc6]">
                          {post.engagementRate.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Content Activity Log */}
          <div className="rounded-3xl border border-[#d99b52]/30 bg-black/35 p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-[#f7e7c4]">
                Recent Content Activity
              </h3>
              <p className="text-xs text-[#cbbba2]">
                Latest poster opens, offline downloads, and category filter interactions.
              </p>
            </div>

            {report.recentActivity.length === 0 ? (
              <p className="text-xs text-[#cbbba2] rounded-2xl border border-white/10 bg-black/25 py-8 text-center">
                No post opens, downloads, or category filter interactions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-white/10 max-h-[280px] overflow-y-auto pr-1">
                {report.recentActivity.slice(0, 15).map(item => (
                  <div
                    key={item.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#f9eed4] truncate">
                        <span className="text-[#e5c158] font-semibold">
                          {EVENT_LABEL_MAP[item.eventType] || item.eventType}
                        </span>
                        <span className="text-[#cbbba2] mx-1.5">·</span>
                        <span>{item.title}</span>
                      </p>
                      <p className="text-[11px] text-[#cbbba2] truncate">
                        {item.creatorName} · {item.niche} · {item.visitorTag}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-[#a89b87] shrink-0">
                      {formatCompactTime(item.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
