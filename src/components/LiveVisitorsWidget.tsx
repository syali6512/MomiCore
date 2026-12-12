import React, { useState } from 'react';
import { useRealtimeVisitors } from '../lib/visitorTracker';
import { Users, Eye, TrendingUp, Activity, X, ChevronRight, Globe } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

interface LiveVisitorsWidgetProps {
  variant?: 'strip' | 'panel';
}

const VIEW_LABELS: Record<string, string> = {
  home: 'Home Feed',
  videos: 'Channels & Videos',
  library: 'No-Copyright Kit',
  notifications: 'Notifications',
  messages: 'Messages',
  profile: 'Profile & Library',
  market: 'Creator Store',
  admin: 'Admin Studio',
  settings: 'Settings',
};

export const LiveVisitorsWidget: React.FC<LiveVisitorsWidgetProps> = ({ variant = 'strip' }) => {
  const { stats } = useRealtimeVisitors();
  const [showModal, setShowModal] = useState(false);

  const liveOnline = stats?.liveOnline ?? 1;
  const dailyVisitors = stats?.dailyVisitors ?? 1;
  const dailyPageViews = stats?.dailyPageViews ?? 1;
  const peakOnlineToday = stats?.peakOnlineToday ?? liveOnline;
  const totalUniqueVisitors = stats?.totalUniqueVisitors ?? dailyVisitors;
  const history = stats?.history ?? [
    { date: new Date().toISOString().slice(0, 10), label: 'Today', visitors: dailyVisitors, pageViews: dailyPageViews, peakOnline: peakOnlineToday },
  ];
  const activeViewsEntries = Object.entries(stats?.activeViews || {}).sort((a, b) => b[1] - a[1]);

  if (variant === 'panel') {
    return (
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-sm sm:text-base font-bold momi-text flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <span>Real-Time Daily Visitors</span>
            </h4>
            <p className="text-xs momi-muted">
              Live audience counter &amp; 7-day visitor activity updated instantly across active sessions.
            </p>
          </div>
          <span className="text-[11px] font-mono-tabular momi-gold shrink-0">
            All-time unique: {totalUniqueVisitors.toLocaleString()}
          </span>
        </div>

        {/* 4 Clean Visitor Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="momi-card rounded-2xl p-4 border momi-border">
            <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1.5 mb-1">
              <Activity className="w-3.5 h-3.5 text-emerald-400" /> Online Now
            </span>
            <p className="text-xl sm:text-2xl font-bold text-emerald-400 font-mono-tabular">
              {liveOnline.toLocaleString()}
            </p>
            <p className="text-[11px] momi-muted mt-0.5 font-mono-tabular">
              {stats?.activeTabs || 1} active {(stats?.activeTabs || 1) === 1 ? 'tab' : 'tabs'}
            </p>
          </div>

          <div className="momi-card rounded-2xl p-4 border momi-border">
            <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1.5 mb-1">
              <Users className="w-3.5 h-3.5 momi-gold" /> Daily Visitors
            </span>
            <p className="text-xl sm:text-2xl font-bold momi-gold font-mono-tabular">
              {dailyVisitors.toLocaleString()}
            </p>
            <p className="text-[11px] momi-muted mt-0.5 font-mono-tabular">Unique today</p>
          </div>

          <div className="momi-card rounded-2xl p-4 border momi-border">
            <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1.5 mb-1">
              <Eye className="w-3.5 h-3.5 text-sky-400" /> Today&apos;s Views
            </span>
            <p className="text-xl sm:text-2xl font-bold text-sky-400 font-mono-tabular">
              {dailyPageViews.toLocaleString()}
            </p>
            <p className="text-[11px] momi-muted mt-0.5 font-mono-tabular">Page transitions</p>
          </div>

          <div className="momi-card rounded-2xl p-4 border momi-border">
            <span className="text-[10px] uppercase tracking-wider momi-muted flex items-center gap-1.5 mb-1">
              <TrendingUp className="w-3.5 h-3.5 text-purple-400" /> Peak Today
            </span>
            <p className="text-xl sm:text-2xl font-bold text-purple-400 font-mono-tabular">
              {peakOnlineToday.toLocaleString()}
            </p>
            <p className="text-[11px] momi-muted mt-0.5 font-mono-tabular">Max simultaneous</p>
          </div>
        </div>

        {/* 7-Day Daily Visitors Chart + Active Pages */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 momi-card rounded-2xl p-4 sm:p-5 border momi-border">
            <h5 className="font-display text-xs sm:text-sm font-bold momi-text mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 momi-gold" />
              <span>Daily Visitors (Last 7 Days)</span>
            </h5>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis dataKey="label" stroke="#a1a1aa" fontSize={11} />
                  <YAxis allowDecimals={false} stroke="#a1a1aa" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      borderColor: '#27272a',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="visitors" fill="#fbbf24" radius={[6, 6, 0, 0]} name="Daily Visitors" />
                  <Bar dataKey="pageViews" fill="#34d399" radius={[6, 6, 0, 0]} name="Page Views" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="momi-card rounded-2xl p-4 sm:p-5 border momi-border flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <h5 className="font-display text-xs sm:text-sm font-bold momi-text flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-400" />
                <span>Live Active Sections</span>
              </h5>

              {activeViewsEntries.length === 0 ? (
                <p className="text-xs momi-muted">Listening for active visitor activity...</p>
              ) : (
                <div className="space-y-2">
                  {activeViewsEntries.map(([viewKey, count]) => (
                    <div
                      key={viewKey}
                      className="flex items-center justify-between text-xs py-1.5 border-b momi-border last:border-b-0"
                    >
                      <span className="momi-text truncate">{VIEW_LABELS[viewKey] || viewKey}</span>
                      <span className="font-mono-tabular font-semibold text-emerald-400 shrink-0">
                        {count} {count === 1 ? 'viewer' : 'viewers'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {stats?.recentEvents && stats.recentEvents.length > 0 && (
              <div className="pt-2 border-t momi-border space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider momi-muted font-semibold block">
                  Recent Live Activity
                </span>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {stats.recentEvents.slice(0, 4).map(evt => (
                    <div key={evt.id} className="flex items-center justify-between gap-2 text-[11px] momi-muted">
                      <span className="truncate">
                        <strong className="momi-text font-medium">{evt.visitorTag}</strong> ·{' '}
                        {VIEW_LABELS[evt.view] || evt.view}
                      </span>
                      <span className="font-mono-tabular shrink-0">
                        {new Date(evt.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      {/* Sleek Single-Line Live Daily Visitors Strip */}
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className="w-full momi-card hover:border-[var(--momi-gold)] rounded-xl px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0 text-xs">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <p className="truncate font-mono-tabular momi-text">
            <strong className="text-emerald-400">{liveOnline.toLocaleString()}</strong> online now
            <span className="momi-muted"> · </span>
            <strong className="momi-gold">{dailyVisitors.toLocaleString()}</strong> daily visitors
            <span className="hidden sm:inline momi-muted">
              {' '}
              · {dailyPageViews.toLocaleString()} views today
            </span>
          </p>
        </div>

        <span className="text-[11px] font-semibold momi-gold flex items-center gap-0.5 shrink-0 whitespace-nowrap">
          <span>Live stats</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>

      {/* Real-Time Daily Visitors Modal */}
      {showModal && (
        <div
          onClick={() => setShowModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b momi-border">
              <h3 className="font-display text-base font-bold momi-text">Live Audience Overview</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close live stats"
                className="w-8 h-8 rounded-full momi-btn-secondary flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <LiveVisitorsWidget variant="panel" />
          </div>
        </div>
      )}
    </>
  );
};
