import { useEffect, useState } from 'react';

export interface DailyVisitorHistoryPoint {
  date: string;
  label: string;
  visitors: number;
  pageViews: number;
  peakOnline: number;
}

export interface RecentVisitEvent {
  id: string;
  visitorTag: string;
  view: string;
  type: 'joined' | 'viewing';
  timestamp: string;
}

export interface VisitorStatsSnapshot {
  date: string;
  liveOnline: number;
  activeTabs: number;
  dailyVisitors: number;
  dailyPageViews: number;
  totalVisits: number;
  avgVisitDurationSeconds: number;
  peakOnlineToday: number;
  totalUniqueVisitors: number;
  activeViews: Record<string, number>;
  history: DailyVisitorHistoryPoint[];
  recentEvents: RecentVisitEvent[];
  serverTime: string;
}

type Listener = (state: { stats: VisitorStatsSnapshot | null; connected: boolean; transport: 'ws' | 'http' }) => void;

const VISITOR_KEY = 'momicore_visitor_id';
const SESSION_KEY = 'momicore_session_id';
const SESSION_START_KEY = 'momicore_session_started_at';

function randomId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return randomId('vis');
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;
    const created = randomId('vis');
    window.localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    return randomId('vis');
  }
}

function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return randomId('ses');
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const created = randomId('ses');
    window.sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return randomId('ses');
  }
}

function getOrCreateSessionStartedAt(): number {
  if (typeof window === 'undefined') return Date.now();
  try {
    const existing = window.sessionStorage.getItem(SESSION_START_KEY);
    const parsed = existing ? Number(existing) : NaN;
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    const now = Date.now();
    window.sessionStorage.setItem(SESSION_START_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

class RealtimeVisitorClient {
  private visitorId = '';
  private sessionId = '';
  private currentView = 'home';
  private ws: WebSocket | null = null;
  private stats: VisitorStatsSnapshot | null = null;
  private connected = false;
  private transport: 'ws' | 'http' = 'http';
  private listeners = new Set<Listener>();
  private started = false;
  private reconnectDelay = 1500;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private httpFallbackTimer: ReturnType<typeof setInterval> | null = null;
  private initialHttpSent = false;

  private notify(): void {
    const state = { stats: this.stats, connected: this.connected, transport: this.transport };
    for (const listener of this.listeners) {
      listener(state);
    }
  }

  public start(initialView = 'home'): void {
    this.currentView = initialView || 'home';
    if (typeof window === 'undefined' || this.started) return;
    this.started = true;
    this.visitorId = getOrCreateVisitorId();
    this.sessionId = getOrCreateSessionId();

    this.sendHttpHeartbeat(true);
    this.connectWebSocket();

    this.httpFallbackTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.sendHttpHeartbeat(false);
      }
    }, 25_000);
  }

  private async sendHttpHeartbeat(isPageView: boolean): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const res = await fetch('/api/visitors/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId: this.visitorId,
          sessionId: this.sessionId,
          view: this.currentView,
          isPageView: isPageView && !this.initialHttpSent,
        }),
      });
      if (isPageView) {
        this.initialHttpSent = true;
      }
      if (res.ok) {
        const snapshot = (await res.json()) as VisitorStatsSnapshot;
        this.stats = snapshot;
        if (!this.connected) {
          this.transport = 'http';
        }
        this.notify();
      }
    } catch {
      // Ignore transient network errors; reconnect will retry
    }
  }

  private connectWebSocket(): void {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/visitors?visitorId=${encodeURIComponent(
        this.visitorId
      )}&sessionId=${encodeURIComponent(this.sessionId)}&view=${encodeURIComponent(this.currentView)}`;

      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.transport = 'ws';
        this.reconnectDelay = 1500;
        this.notify();

        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'visitor:ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = event => {
        try {
          const msg = JSON.parse(String(event.data));
          if ((msg?.type === 'visitors:init' || msg?.type === 'visitors:update') && msg.payload) {
            this.stats = msg.payload as VisitorStatsSnapshot;
            this.notify();
          } else if (msg?.type === 'landing:update' && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('momicore-landing-data-updated'));
          } else if (msg?.type === 'analytics:update' && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('momicore-analytics-updated'));
          } else if (msg?.type === 'messenger:rooms:update' && typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('momi-messenger-rooms-update', { detail: msg.roomId || null })
            );
          }
        } catch {
          // Ignore invalid socket frames
        }
      };

      ws.onclose = () => {
        this.connected = false;
        this.transport = 'http';
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.notify();
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(15_000, this.reconnectDelay * 2);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, delay);
  }

  public reportView(view: string): void {
    const clean = (view || 'home').trim() || 'home';
    if (clean === this.currentView) return;
    this.currentView = clean;

    if (!this.started) {
      this.start(clean);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'visitor:view', view: clean }));
    } else {
      this.sendHttpHeartbeat(true);
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    if (!this.started) {
      this.start(this.currentView);
    }
    listener({ stats: this.stats, connected: this.connected, transport: this.transport });
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const visitorClient = new RealtimeVisitorClient();

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useRealtimeVisitors(activeView?: string): {
  stats: VisitorStatsSnapshot | null;
  connected: boolean;
  transport: 'ws' | 'http';
  visitDurationSeconds: number;
} {
  const [state, setState] = useState<{
    stats: VisitorStatsSnapshot | null;
    connected: boolean;
    transport: 'ws' | 'http';
  }>({
    stats: null,
    connected: false,
    transport: 'http',
  });
  const [visitDurationSeconds, setVisitDurationSeconds] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    return Math.max(0, Math.floor((Date.now() - getOrCreateSessionStartedAt()) / 1000));
  });

  useEffect(() => {
    const unsubscribe = visitorClient.subscribe(setState);
    const startedAt = getOrCreateSessionStartedAt();
    const timer = window.setInterval(() => {
      setVisitDurationSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (activeView) {
      visitorClient.reportView(activeView);
    }
  }, [activeView]);

  return { ...state, visitDurationSeconds };
}
