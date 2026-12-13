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
  totalDurationSeconds?: number;
  completedSessions?: number;
}

interface PersistedVisitorStore {
  days: Record<string, DayVisitorRecord>;
  allTimeVisitors: string[];
  totalVisitsAllTime?: number;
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
  totalVisits: number;
  avgVisitDurationSeconds: number;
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
      const days: Record<string, DayVisitorRecord> =
        parsed?.days && typeof parsed.days === 'object' ? parsed.days : {};
      const summedViews = Object.values(days).reduce((acc, rec) => acc + (Number(rec?.pageViews) || 0), 0);
      return {
        days,
        allTimeVisitors: Array.isArray(parsed?.allTimeVisitors) ? parsed.allTimeVisitors : [],
        totalVisitsAllTime:
          typeof parsed?.totalVisitsAllTime === 'number'
            ? Math.max(parsed.totalVisitsAllTime, summedViews)
            : summedViews,
      };
    }
  } catch {
    // Fall back to fresh store if corrupted
  }
  return { days: {}, allTimeVisitors: [], totalVisitsAllTime: 0 };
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
        totalVisitsAllTime: store.totalVisitsAllTime || 0,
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
      totalDurationSeconds: 0,
      completedSessions: 0,
    };
  }
  return store.days[today];
}

function recordEndedSessionDuration(session?: ActiveSession): void {
  if (!session) return;
  const elapsedSeconds = Math.max(1, Math.round((Date.now() - session.connectedAt) / 1000));
  const todayRecord = getOrCreateTodayRecord();
  todayRecord.totalDurationSeconds = (todayRecord.totalDurationSeconds || 0) + elapsedSeconds;
  todayRecord.completedSessions = (todayRecord.completedSessions || 0) + 1;
  schedulePersist();
}

function pruneExpiredHttpSessions(): boolean {
  const now = Date.now();
  let removed = false;
  for (const [sid, session] of activeSessions.entries()) {
    if (session.transport === 'http' && now - session.lastSeenAt > HTTP_SESSION_TTL_MS) {
      recordEndedSessionDuration(session);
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
    store.totalVisitsAllTime = (store.totalVisitsAllTime || 0) + 1;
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
  const now = Date.now();
  const todayKey = getDateKey();
  const todayRecord = getOrCreateTodayRecord();

  const liveVisitorIds = new Set<string>();
  const activeViews: Record<string, number> = {};
  let liveElapsedSeconds = 0;
  for (const session of activeSessions.values()) {
    liveVisitorIds.add(session.visitorId);
    activeViews[session.currentView] = (activeViews[session.currentView] || 0) + 1;
    liveElapsedSeconds += Math.max(1, Math.round((now - session.connectedAt) / 1000));
  }

  const totalSessionsForAvg = (todayRecord.completedSessions || 0) + activeSessions.size;
  const totalSecondsForAvg = (todayRecord.totalDurationSeconds || 0) + liveElapsedSeconds;
  const avgVisitDurationSeconds =
    totalSessionsForAvg > 0 ? Math.round(totalSecondsForAvg / totalSessionsForAvg) : 0;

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
    totalVisits: Math.max(store.totalVisitsAllTime || 0, todayRecord.pageViews),
    avgVisitDurationSeconds,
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
      recordEndedSessionDuration(activeSessions.get(sessionId));
      activeSessions.delete(sessionId);
      broadcastVisitors();
    });
  });

  const broadcastLandingUpdate = (): void => {
    const message = JSON.stringify({ type: 'landing:update' });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  };

  // Prune stale sockets & HTTP heartbeats periodically
  setInterval(() => {
    let changed = pruneExpiredHttpSessions();
    for (const [client, meta] of socketSessions.entries()) {
      if (!meta.isAlive) {
        socketSessions.delete(client);
        recordEndedSessionDuration(activeSessions.get(meta.sessionId));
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

  // ---------------- LANDING PAGE DATABASE PERSISTENCE ----------------
  interface LandingCountdownRecord {
    id: string;
    title: string;
    subtitle: string;
    endsAt: string;
    isActive: boolean;
    updatedAt: string;
  }

  interface WaitlistSubscriber {
    id: string;
    creatorName: string;
    email: string;
    createdAt: string;
  }

  interface VideoSubmissionRecord {
    id: string;
    name: string;
    email: string;
    videoLink: string;
    niche: string;
    status: 'pending' | 'reviewed' | 'approved';
    createdAt: string;
  }

  interface ShowcaseEntryRecord {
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

  interface CreatorDirectoryRecord {
    id: string;
    creator: string;
    status: string;
    monetized: string;
    createdAt: string;
  }

  interface LandingDatabaseStore {
    countdown: LandingCountdownRecord;
    waitlist: WaitlistSubscriber[];
    submissions: VideoSubmissionRecord[];
    showcaseEntries: ShowcaseEntryRecord[];
    creatorDirectory: CreatorDirectoryRecord[];
  }

  const LANDING_STORE_PATH = path.join(DATA_DIR, 'landing_store.json');

  const DEFAULT_SHOWCASE_ENTRIES: ShowcaseEntryRecord[] = [
    {
      id: 'sc_entry_amir',
      creatorId: 'persona_amir',
      creatorName: 'Amir Khan',
      creatorUsername: 'amir_cinema',
      creatorAvatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&q=80',
      niche: 'Movies & Cinema',
      title: 'The Emerald Horizon — Original Feature Film',
      description: 'Independent cinema showcase crafted for free streaming with full creator protection.',
      imageUrl: '/media/posters/poster_cinema_horizon.jpg',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'sc_entry_sarah',
      creatorId: 'persona_sarah',
      creatorName: 'Sarah Malik',
      creatorUsername: 'sarah_dramas',
      creatorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80',
      niche: 'Drama Series',
      title: 'Crimson Courtyard — Original Drama Series',
      description: 'Original ensemble family drama protected under MomiCore Creator Rights.',
      imageUrl: '/media/posters/poster_drama_courtyard.jpg',
      createdAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 'sc_entry_zayn',
      creatorId: 'persona_zayn',
      creatorName: 'Zayn Tariq',
      creatorUsername: 'zayn_academy',
      creatorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
      niche: 'Learning Courses',
      title: 'Cinema Production & Color Masterclass',
      description: 'Free visual course curriculum covering editing, storytelling, and publishing.',
      imageUrl: '/media/posters/poster_academy_studio.jpg',
      createdAt: '2026-12-03T10:00:00.000Z',
    },
    {
      id: 'sc_entry_bilal',
      creatorId: 'persona_bilal',
      creatorName: 'Bilal Sound',
      creatorUsername: 'bilal_sound',
      creatorAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&q=80',
      niche: 'Music & Audio',
      title: 'Nocturne in Emerald — Concert & Score',
      description: 'Original acoustic instrumentation and orchestral scores owned by the artist.',
      imageUrl: '/media/posters/poster_music_nocturne.jpg',
      createdAt: '2026-12-04T10:00:00.000Z',
    },
    {
      id: 'sc_entry_chloe',
      creatorId: 'persona_chloe',
      creatorName: 'Chloe Chen',
      creatorUsername: 'chloe_atelier',
      creatorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
      niche: 'Fashion & Atelier',
      title: 'Velvet Noir — Evening Atelier Showcase',
      description: 'Original couture silhouettes documented from pattern drafting to showcase.',
      imageUrl: '/media/posters/poster_fashion_atelier.jpg',
      createdAt: '2026-12-05T10:00:00.000Z',
    },
    {
      id: 'sc_entry_arslan',
      creatorId: 'persona_arslan',
      creatorName: 'Arslan Chaudhry',
      creatorUsername: 'chef_arslan',
      creatorAvatar: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=400&q=80',
      niche: 'Culinary Arts',
      title: 'Saffron & Copper — Culinary Documentary',
      description: 'Authentic regional recipes documented with chef plating notes.',
      imageUrl: '/media/posters/poster_culinary_alchemy.jpg',
      createdAt: '2026-12-06T10:00:00.000Z',
    },
    {
      id: 'sc_entry_kiran',
      creatorId: 'persona_kiran',
      creatorName: 'Kiran Studio',
      creatorUsername: 'kiran_spaces',
      creatorAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80',
      niche: 'Architecture & Design',
      title: 'Sunlit Travertine Sanctuary — Design Special',
      description: 'Architectural studies balancing sandstone arches, warm brass light, and emerald stone.',
      imageUrl: '/media/posters/poster_architecture_courtyard.svg',
      createdAt: '2026-12-07T10:00:00.000Z',
    },
    {
      id: 'sc_entry_aurelia',
      creatorId: 'persona_aurelia',
      creatorName: 'Aurelia Vance',
      creatorUsername: 'aurelia_tech',
      creatorAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
      niche: 'Tech & Engineering',
      title: 'Anamorphic Color Pipeline — Studio Edition',
      description: 'Independent workstation engineering and calibration guides for creators.',
      imageUrl: '/media/posters/poster_tech_horizon.svg',
      createdAt: '2026-12-08T10:00:00.000Z',
    },
    {
      id: 'sc_entry_elena',
      creatorId: 'persona_elena',
      creatorName: 'Elena Vance',
      creatorUsername: 'elena_documentary',
      creatorAvatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&q=80',
      niche: 'Travel & Documentaries',
      title: 'Peaks of Emerald — Karakoram Expedition',
      description: 'Photo documentary dispatches spotlighting craftspeople across mountain passes.',
      imageUrl: '/media/posters/poster_travel_expedition.jpg',
      createdAt: '2026-12-09T10:00:00.000Z',
    },
    {
      id: 'sc_entry_official',
      creatorId: 'persona_official',
      creatorName: 'MomiCore Originals',
      creatorUsername: 'momicore_originals',
      creatorAvatar: '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp',
      niche: 'Creator Monetization',
      title: 'Partner Program — Protect & Monetize',
      description: 'Official creator rights, copyright registration, and subscriber revenue sharing.',
      imageUrl: '/assets/landing/partner_banner.jpg',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];

  function csvCell(value: unknown): string {
    const raw = String(value ?? '');
    if (/[",\n\r]/.test(raw)) {
      return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
  }

  function loadLandingStore(): { store: LandingDatabaseStore; migrated: boolean } {
    const fallback: LandingDatabaseStore = {
      countdown: {
        id: 'primary',
        title: 'MomiCore Live Countdown',
        subtitle: 'Tuesday, January 12, 2027 · 12:00 AM',
        endsAt: '2027-01-12T00:00:00',
        isActive: true,
        updatedAt: new Date().toISOString(),
      },
      waitlist: [],
      submissions: [],
      showcaseEntries: DEFAULT_SHOWCASE_ENTRIES,
      creatorDirectory: [],
    };

    try {
      if (fs.existsSync(LANDING_STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(LANDING_STORE_PATH, 'utf8'));
        let migrated = false;

        const loadedCountdown: LandingCountdownRecord = parsed?.countdown?.endsAt
          ? { ...parsed.countdown }
          : fallback.countdown;

        const endsAtRaw = typeof loadedCountdown.endsAt === 'string' ? loadedCountdown.endsAt.trim() : '';
        const isStaleOrShiftedLaunch =
          /^2027-01-0[1-4]/.test(endsAtRaw) ||
          /^2027-01-12T00:00(:00(\.000)?)?Z$/i.test(endsAtRaw) ||
          (/^2027-01-11T1[4-9]:|^2027-01-11T2\d:/.test(endsAtRaw) && endsAtRaw.endsWith('Z'));

        if (isStaleOrShiftedLaunch) {
          loadedCountdown.endsAt = '2027-01-12T00:00:00';
          loadedCountdown.subtitle = 'Tuesday, January 12, 2027 · 12:00 AM';
          loadedCountdown.updatedAt = new Date().toISOString();
          migrated = true;
        }

        const defaultMap = new Map(DEFAULT_SHOWCASE_ENTRIES.map(d => [d.id, d]));
        let loadedShowcase: ShowcaseEntryRecord[] =
          Array.isArray(parsed?.showcaseEntries) && parsed.showcaseEntries.length > 0
            ? parsed.showcaseEntries
            : DEFAULT_SHOWCASE_ENTRIES;

        loadedShowcase = loadedShowcase.map(entry => {
          const freshDefault = defaultMap.get(entry.id);
          if (
            freshDefault &&
            (entry.imageUrl.startsWith('/media/thumbs/') || entry.imageUrl.startsWith('/src/assets/'))
          ) {
            migrated = true;
            return {
              ...entry,
              title: freshDefault.title,
              description: freshDefault.description,
              imageUrl: freshDefault.imageUrl,
            };
          }
          return entry;
        });

        return {
          store: {
            countdown: loadedCountdown,
            waitlist: Array.isArray(parsed?.waitlist) ? parsed.waitlist : [],
            submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
            showcaseEntries: loadedShowcase,
            creatorDirectory: Array.isArray(parsed?.creatorDirectory) ? parsed.creatorDirectory : [],
          },
          migrated,
        };
      }
    } catch {
      // Fallback cleanly
    }
    return { store: fallback, migrated: false };
  }

  const loadedLanding = loadLandingStore();
  const landingStore: LandingDatabaseStore = loadedLanding.store;

  function persistLandingStore(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${LANDING_STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(landingStore, null, 2), 'utf8');
      fs.renameSync(tmp, LANDING_STORE_PATH);
    } catch {
      // Ignore write error in restricted FS
    }
  }

  if (loadedLanding.migrated) {
    persistLandingStore();
  }

  app.get('/api/landing/countdown', (_req: Request, res: Response) => {
    res.json(landingStore.countdown);
  });

  app.put('/api/landing/countdown', (req: Request, res: Response) => {
    const endsAtRaw = typeof req.body?.endsAt === 'string' ? req.body.endsAt.trim() : landingStore.countdown.endsAt;
    const parsed = new Date(endsAtRaw);
    if (Number.isNaN(parsed.getTime())) {
      res.status(400).json({ error: 'Invalid end_date provided.' });
      return;
    }
    const isWallClock = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(endsAtRaw);
    const normalizedEndsAt = isWallClock
      ? endsAtRaw.length === 16
        ? `${endsAtRaw}:00`
        : endsAtRaw
      : parsed.toISOString();
    landingStore.countdown = {
      id: 'primary',
      title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : landingStore.countdown.title,
      subtitle: typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : landingStore.countdown.subtitle,
      endsAt: normalizedEndsAt,
      isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : true,
      updatedAt: new Date().toISOString(),
    };
    persistLandingStore();
    res.json(landingStore.countdown);
  });

  function deriveCreatorName(rawName: unknown, email: string): string {
    const clean = typeof rawName === 'string' ? rawName.trim().slice(0, 80) : '';
    if (clean) return clean;
    const prefix = email.split('@')[0] || 'Creator';
    const words = prefix
      .replace(/[._-]+/g, ' ')
      .replace(/\d+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return 'MomiCore Creator';
    return words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  app.get('/api/landing/waitlist', (_req: Request, res: Response) => {
    res.json(
      landingStore.waitlist.map(w => ({
        ...w,
        creatorName: deriveCreatorName(w.creatorName, w.email),
      }))
    );
  });

  app.get('/api/landing/joined-creators', (_req: Request, res: Response) => {
    const publicCreators = landingStore.waitlist.map(w => ({
      id: w.id,
      creatorName: deriveCreatorName(w.creatorName, w.email),
      createdAt: w.createdAt,
    }));
    res.json(publicCreators);
  });

  app.get('/api/landing/creator-directory', (_req: Request, res: Response) => {
    res.json(landingStore.creatorDirectory);
  });

  app.post('/api/landing/creator-directory', (req: Request, res: Response) => {
    const creator = typeof req.body?.creator === 'string' ? req.body.creator.trim().slice(0, 100) : '';
    const status = typeof req.body?.status === 'string' && req.body.status.trim()
      ? req.body.status.trim().slice(0, 60)
      : 'Verified';
    const monetized = typeof req.body?.monetized === 'string' && req.body.monetized.trim()
      ? req.body.monetized.trim().slice(0, 60)
      : 'Monetized';

    if (!creator) {
      res.status(400).json({ error: 'Creator name is required.' });
      return;
    }

    const record: CreatorDirectoryRecord = {
      id: `dir_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      creator,
      status,
      monetized,
      createdAt: new Date().toISOString(),
    };
    landingStore.creatorDirectory.unshift(record);
    persistLandingStore();
    broadcastLandingUpdate();
    res.status(201).json(record);
  });

  app.patch('/api/landing/creator-directory/:id', (req: Request, res: Response) => {
    const target = landingStore.creatorDirectory.find(r => r.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Directory entry not found.' });
      return;
    }
    if (typeof req.body?.creator === 'string' && req.body.creator.trim()) {
      target.creator = req.body.creator.trim().slice(0, 100);
    }
    if (typeof req.body?.status === 'string' && req.body.status.trim()) {
      target.status = req.body.status.trim().slice(0, 60);
    }
    if (typeof req.body?.monetized === 'string' && req.body.monetized.trim()) {
      target.monetized = req.body.monetized.trim().slice(0, 60);
    }
    persistLandingStore();
    broadcastLandingUpdate();
    res.json(target);
  });

  app.delete('/api/landing/creator-directory/:id', (req: Request, res: Response) => {
    landingStore.creatorDirectory = landingStore.creatorDirectory.filter(r => r.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  app.get('/api/landing/creator-monetization-table', (_req: Request, res: Response) => {
    const manualRows = landingStore.creatorDirectory.map(row => ({
      id: row.id,
      creator: row.creator,
      status: row.status,
      monetized: row.monetized,
      source: 'owner' as const,
      createdAt: row.createdAt,
    }));

    const submittedRows = landingStore.submissions.map(sub => ({
      id: sub.id,
      creator: sub.name,
      status:
        sub.status === 'approved'
          ? 'Approved'
          : sub.status === 'reviewed'
          ? 'In Review'
          : 'Pending Review',
      monetized: sub.status === 'approved' ? 'Yes · Day-1 Launch' : 'Pending Approval',
      source: 'submission' as const,
      createdAt: sub.createdAt,
    }));

    const verifiedCreators = landingStore.showcaseEntries.map(entry => ({
      id: `creator_${entry.id}`,
      creator: entry.creatorName,
      status: 'Verified Partner',
      monetized: 'Monetized',
      source: 'partner' as const,
      createdAt: entry.createdAt,
    }));

    const seenCreators = new Set<string>();
    const combined = [...manualRows, ...submittedRows, ...verifiedCreators].filter(row => {
      const key = row.creator.trim().toLowerCase();
      if (seenCreators.has(key)) return false;
      seenCreators.add(key);
      return true;
    });

    res.json(combined);
  });

  app.get('/api/landing/waitlist/export', (_req: Request, res: Response) => {
    const lines = ['creator_name,email,joined_at'];
    for (const row of landingStore.waitlist) {
      lines.push(`${csvCell(deriveCreatorName(row.creatorName, row.email))},${csvCell(row.email)},${csvCell(row.createdAt)}`);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="momicore-waitlist-emails.csv"');
    res.send(lines.join('\n'));
  });

  app.post('/api/landing/waitlist', (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const rawCreatorName = typeof req.body?.creatorName === 'string' ? req.body.creatorName.trim().slice(0, 80) : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const existing = landingStore.waitlist.find(w => w.email === email);
    if (existing) {
      if (rawCreatorName && existing.creatorName !== rawCreatorName) {
        existing.creatorName = rawCreatorName;
        persistLandingStore();
        broadcastLandingUpdate();
      }
      res.json({
        subscriber: { ...existing, creatorName: deriveCreatorName(existing.creatorName, existing.email) },
        alreadyJoined: true,
      });
      return;
    }
    const subscriber: WaitlistSubscriber = {
      id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      creatorName: deriveCreatorName(rawCreatorName, email),
      email,
      createdAt: new Date().toISOString(),
    };
    landingStore.waitlist.unshift(subscriber);
    persistLandingStore();
    broadcastLandingUpdate();
    res.status(201).json({ subscriber, alreadyJoined: false });
  });

  app.delete('/api/landing/waitlist/:id', (req: Request, res: Response) => {
    landingStore.waitlist = landingStore.waitlist.filter(w => w.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  app.get('/api/landing/submissions', (_req: Request, res: Response) => {
    res.json(landingStore.submissions);
  });

  app.get('/api/landing/submissions/export', (_req: Request, res: Response) => {
    const lines = ['name,email,video_link,status,submitted_at'];
    for (const row of landingStore.submissions) {
      lines.push(
        [
          csvCell(row.name),
          csvCell(row.email),
          csvCell(row.videoLink),
          csvCell(row.status),
          csvCell(row.createdAt),
        ].join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="momicore-video-submissions.csv"');
    res.send(lines.join('\n'));
  });

  app.post('/api/landing/submissions', (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    const videoLink = typeof req.body?.videoLink === 'string' ? req.body.videoLink.trim().slice(0, 500) : '';
    const niche = typeof req.body?.niche === 'string' && req.body.niche.trim() ? req.body.niche.trim().slice(0, 80) : 'General';

    if (!name) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!/^https?:\/\/.+/i.test(videoLink)) {
      res.status(400).json({ error: 'Please enter a valid video link starting with http:// or https://.' });
      return;
    }

    const entry: VideoSubmissionRecord = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      email,
      videoLink,
      niche,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    landingStore.submissions.unshift(entry);
    persistLandingStore();
    broadcastLandingUpdate();
    res.status(201).json(entry);
  });

  app.patch('/api/landing/submissions/:id', (req: Request, res: Response) => {
    const status = req.body?.status;
    if (status !== 'pending' && status !== 'reviewed' && status !== 'approved') {
      res.status(400).json({ error: 'Invalid submission status.' });
      return;
    }
    const target = landingStore.submissions.find(s => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    target.status = status;
    persistLandingStore();
    broadcastLandingUpdate();
    res.json(target);
  });

  app.delete('/api/landing/submissions/:id', (req: Request, res: Response) => {
    landingStore.submissions = landingStore.submissions.filter(s => s.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  app.get('/api/landing/showcase', (_req: Request, res: Response) => {
    res.json(landingStore.showcaseEntries);
  });

  app.post('/api/landing/showcase', (req: Request, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim().slice(0, 80) : '';
    const creatorId = typeof req.body?.creatorId === 'string' ? req.body.creatorId.trim() : '';
    const creatorName = typeof req.body?.creatorName === 'string' ? req.body.creatorName.trim().slice(0, 80) : '';
    const creatorUsername = typeof req.body?.creatorUsername === 'string' ? req.body.creatorUsername.trim().slice(0, 80) : '';
    const creatorAvatar = typeof req.body?.creatorAvatar === 'string' ? req.body.creatorAvatar.trim() : '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const videoLink = typeof req.body?.videoLink === 'string' && req.body.videoLink.trim() ? req.body.videoLink.trim().slice(0, 500) : undefined;

    if (!title || !niche || !creatorName || !imageUrl) {
      res.status(400).json({ error: 'Creator, niche, title, and image are required.' });
      return;
    }

    const entry: ShowcaseEntryRecord = {
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      creatorId: creatorId || `creator_${Date.now()}`,
      creatorName,
      creatorUsername: creatorUsername || creatorName.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      creatorAvatar,
      niche,
      title,
      description,
      imageUrl,
      videoLink,
      createdAt: new Date().toISOString(),
    };
    landingStore.showcaseEntries.unshift(entry);
    persistLandingStore();
    res.status(201).json(entry);
  });

  app.delete('/api/landing/showcase/:id', (req: Request, res: Response) => {
    landingStore.showcaseEntries = landingStore.showcaseEntries.filter(item => item.id !== req.params.id);
    persistLandingStore();
    res.json({ ok: true });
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
