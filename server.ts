import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import 'dotenv/config';

interface DayVisitorRecord {
  date: string;
  visitors: string[];
  pageViews: number;
  peakOnline: number;
  hourlyViews: Record<string, number>;
}

interface PersistedVisitorStore {
  days: Record<string, DayVisitorRecord>;
  allTimeVisitors: string[];
}

interface ActiveSession {
  sessionId: string;
  visitorId: string;
  currentView: string;
  connectedAt: number;
  lastSeenAt: number;
  transport: 'ws' | 'http';
}

interface RecentVisitEvent {
  id: string;
  visitorTag: string;
  view: string;
  type: 'joined' | 'viewing';
  timestamp: string;
}

export interface DailyVisitorHistoryPoint {
  date: string;
  label: string;
  visitors: number;
  pageViews: number;
  peakOnline: number;
}

export interface VisitorStatsSnapshot {
  date: string;
  liveOnline: number;
  activeTabs: number;
  dailyVisitors: number;
  dailyPageViews: number;
  peakOnlineToday: number;
  totalUniqueVisitors: number;
  activeViews: Record<string, number>;
  history: DailyVisitorHistoryPoint[];
  recentEvents: RecentVisitEvent[];
  serverTime: string;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'daily_visitors.json');
const HTTP_SESSION_TTL_MS = 45_000;

function getDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getHourKey(date = new Date()): string {
  return String(date.getUTCHours()).padStart(2, '0');
}

function formatDayLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function sanitizeId(raw: unknown, fallbackPrefix: string): string {
  const clean = typeof raw === 'string' ? raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
  return clean || `${fallbackPrefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeView(raw: unknown): string {
  const clean = typeof raw === 'string' ? raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : '';
  return clean || 'home';
}

function loadStore(): PersistedVisitorStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      return {
        days: parsed?.days && typeof parsed.days === 'object' ? parsed.days : {},
        allTimeVisitors: Array.isArray(parsed?.allTimeVisitors) ? parsed.allTimeVisitors : [],
      };
    }
  } catch {
    // Fall back to fresh store if corrupted
  }
  return { days: {}, allTimeVisitors: [] };
}

const store: PersistedVisitorStore = loadStore();
const allTimeSet = new Set<string>(store.allTimeVisitors);
const activeSessions = new Map<string, ActiveSession>();
const recentEvents: RecentVisitEvent[] = [];
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload: PersistedVisitorStore = {
        days: store.days,
        allTimeVisitors: Array.from(allTimeSet),
      };
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch {
      // Ignore disk write issues in read-only environments
    }
  }, 500);
}

function getOrCreateTodayRecord(): DayVisitorRecord {
  const today = getDateKey();
  if (!store.days[today]) {
    store.days[today] = {
      date: today,
      visitors: [],
      pageViews: 0,
      peakOnline: 0,
      hourlyViews: {},
    };
  }
  return store.days[today];
}

function pruneExpiredHttpSessions(): boolean {
  const now = Date.now();
  let removed = false;
  for (const [sid, session] of activeSessions.entries()) {
    if (session.transport === 'http' && now - session.lastSeenAt > HTTP_SESSION_TTL_MS) {
      activeSessions.delete(sid);
      removed = true;
    }
  }
  return removed;
}

function pushEvent(visitorId: string, view: string, type: 'joined' | 'viewing'): void {
  const tag = `Visitor #${visitorId.slice(-4).toUpperCase()}`;
  recentEvents.unshift({
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    visitorTag: tag,
    view,
    type,
    timestamp: new Date().toISOString(),
  });
  if (recentEvents.length > 12) {
    recentEvents.length = 12;
  }
}

function recordVisitorActivity(params: {
  visitorId: string;
  sessionId: string;
  view: string;
  transport: 'ws' | 'http';
  countPageView: boolean;
}): void {
  const now = Date.now();
  const todayRecord = getOrCreateTodayRecord();
  const existingSession = activeSessions.get(params.sessionId);
  const isNewToday = !todayRecord.visitors.includes(params.visitorId);

  if (isNewToday) {
    todayRecord.visitors.push(params.visitorId);
  }
  allTimeSet.add(params.visitorId);

  if (params.countPageView) {
    todayRecord.pageViews += 1;
    const hourKey = getHourKey();
    todayRecord.hourlyViews[hourKey] = (todayRecord.hourlyViews[hourKey] || 0) + 1;
  }

  activeSessions.set(params.sessionId, {
    sessionId: params.sessionId,
    visitorId: params.visitorId,
    currentView: params.view,
    connectedAt: existingSession?.connectedAt || now,
    lastSeenAt: now,
    transport: params.transport,
  });

  const liveVisitorIds = new Set<string>();
  for (const s of activeSessions.values()) {
    liveVisitorIds.add(s.visitorId);
  }
  if (liveVisitorIds.size > todayRecord.peakOnline) {
    todayRecord.peakOnline = liveVisitorIds.size;
  }

  if (!existingSession) {
    pushEvent(params.visitorId, params.view, 'joined');
  } else if (existingSession.currentView !== params.view) {
    pushEvent(params.visitorId, params.view, 'viewing');
  }

  schedulePersist();
}

function getSnapshot(): VisitorStatsSnapshot {
  pruneExpiredHttpSessions();
  const todayKey = getDateKey();
  const todayRecord = getOrCreateTodayRecord();

  const liveVisitorIds = new Set<string>();
  const activeViews: Record<string, number> = {};
  for (const session of activeSessions.values()) {
    liveVisitorIds.add(session.visitorId);
    activeViews[session.currentView] = (activeViews[session.currentView] || 0) + 1;
  }

  const liveOnline = liveVisitorIds.size;
  if (liveOnline > todayRecord.peakOnline) {
    todayRecord.peakOnline = liveOnline;
    schedulePersist();
  }

  const history: DailyVisitorHistoryPoint[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(Date.now() - offset * 86_400_000);
    const key = getDateKey(d);
    const rec = store.days[key];
    history.push({
      date: key,
      label: offset === 0 ? 'Today' : formatDayLabel(key),
      visitors: rec ? rec.visitors.length : 0,
      pageViews: rec ? rec.pageViews : 0,
      peakOnline: rec ? rec.peakOnline : 0,
    });
  }

  return {
    date: todayKey,
    liveOnline,
    activeTabs: activeSessions.size,
    dailyVisitors: todayRecord.visitors.length,
    dailyPageViews: todayRecord.pageViews,
    peakOnlineToday: todayRecord.peakOnline,
    totalUniqueVisitors: allTimeSet.size,
    activeViews,
    history,
    recentEvents: recentEvents.slice(0, 8),
    serverTime: new Date().toISOString(),
  };
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/visitors' });
  const socketSessions = new Map<WebSocket, { sessionId: string; isAlive: boolean }>();

  app.use(express.json({ limit: '1mb' }));

  const broadcastVisitors = (): void => {
    const message = JSON.stringify({
      type: 'visitors:update',
      payload: getSnapshot(),
    });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  };

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const url = new URL(req.url || '/ws/visitors', `http://${req.headers.host || 'localhost'}`);
    const visitorId = sanitizeId(url.searchParams.get('visitorId'), 'vis');
    const sessionId = sanitizeId(url.searchParams.get('sessionId'), 'ses');
    const view = sanitizeView(url.searchParams.get('view'));

    socketSessions.set(ws, { sessionId, isAlive: true });
    recordVisitorActivity({
      visitorId,
      sessionId,
      view,
      transport: 'ws',
      countPageView: true,
    });

    ws.send(
      JSON.stringify({
        type: 'visitors:init',
        payload: getSnapshot(),
      })
    );
    broadcastVisitors();

    ws.on('pong', () => {
      const meta = socketSessions.get(ws);
      if (meta) meta.isAlive = true;
      const ses = activeSessions.get(sessionId);
      if (ses) ses.lastSeenAt = Date.now();
    });

    ws.on('message', (rawData: Buffer | string) => {
      try {
        const msg = JSON.parse(String(rawData));
        if (msg?.type === 'visitor:view') {
          const nextView = sanitizeView(msg.view);
          recordVisitorActivity({
            visitorId,
            sessionId,
            view: nextView,
            transport: 'ws',
            countPageView: true,
          });
          broadcastVisitors();
        } else if (msg?.type === 'visitor:ping') {
          const ses = activeSessions.get(sessionId);
          if (ses) ses.lastSeenAt = Date.now();
          ws.send(JSON.stringify({ type: 'visitor:pong', serverTime: Date.now() }));
        }
      } catch {
        // Ignore malformed client payloads
      }
    });

    ws.on('close', () => {
      socketSessions.delete(ws);
      activeSessions.delete(sessionId);
      broadcastVisitors();
    });
  });

  // Prune stale sockets & HTTP heartbeats periodically
  setInterval(() => {
    let changed = pruneExpiredHttpSessions();
    for (const [client, meta] of socketSessions.entries()) {
      if (!meta.isAlive) {
        socketSessions.delete(client);
        activeSessions.delete(meta.sessionId);
        client.terminate();
        changed = true;
        continue;
      }
      meta.isAlive = false;
      client.ping();
    }
    if (changed) {
      broadcastVisitors();
    }
  }, 20_000);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  app.get('/api/visitors', (_req: Request, res: Response) => {
    res.json(getSnapshot());
  });

  app.post('/api/visitors/heartbeat', (req: Request, res: Response) => {
    const visitorId = sanitizeId(req.body?.visitorId, 'vis');
    const sessionId = sanitizeId(req.body?.sessionId, 'ses');
    const view = sanitizeView(req.body?.view);
    const countPageView = Boolean(req.body?.isPageView);
    const existing = activeSessions.get(sessionId);
    const transport: 'ws' | 'http' = existing?.transport === 'ws' ? 'ws' : 'http';

    recordVisitorActivity({
      visitorId,
      sessionId,
      view,
      transport,
      countPageView,
    });
    broadcastVisitors();
    res.json(getSnapshot());
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MomiCore server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start MomiCore server:', err);
  process.exit(1);
});
