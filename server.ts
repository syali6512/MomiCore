import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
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
      fs.writeFileSync(tmpPath, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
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

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });
  app.use(express.json({ limit: '6mb' }));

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

  // Rate limiting for public write endpoints
  function createRateLimiter(windowMs: number, maxRequests: number) {
    const hits = new Map<string, number[]>();
    return (req: Request, res: Response, next: NextFunction) => {
      const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
      const now = Date.now();
      const recent = (hits.get(ip) || []).filter(ts => now - ts < windowMs);
      if (recent.length >= maxRequests) {
        res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
        return;
      }
      recent.push(now);
      hits.set(ip, recent);
      if (hits.size > 2000) {
        for (const [key, list] of hits.entries()) {
          if (list.every(ts => now - ts >= windowMs)) {
            hits.delete(key);
          }
        }
      }
      next();
    };
  }

  const publicHeartbeatLimiter = createRateLimiter(60_000, 120);
  const publicFormLimiter = createRateLimiter(60_000, 20);

  // Server-side Owner authentication via verified Supabase Auth JWT
  const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'syali6512@gmail.com').trim().toLowerCase();
  const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const SUPABASE_KEY = (
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const ownerTokenCache = new Map<string, { email: string; expiresAt: number }>();

  async function verifyOwnerToken(token: string): Promise<string | null> {
    if (!token) return null;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const cached = ownerTokenCache.get(tokenHash);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.email;
    }

    if (!SUPABASE_URL || !SUPABASE_KEY) {
      return null;
    }

    try {
      const authRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!authRes.ok) {
        ownerTokenCache.delete(tokenHash);
        return null;
      }
      const userData = (await authRes.json()) as { email?: string };
      const email = typeof userData?.email === 'string' ? userData.email.trim().toLowerCase() : '';
      if (!email) return null;
      ownerTokenCache.set(tokenHash, { email, expiresAt: Date.now() + 30_000 });
      return email;
    } catch {
      return null;
    }
  }

  async function requireOwner(req: Request, res: Response, next: NextFunction): Promise<void> {
    const authHeader = String(req.headers.authorization || '');
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const token = match?.[1]?.trim() || '';
    if (!token) {
      res.status(401).json({ error: 'Owner authentication required.' });
      return;
    }
    const verifiedEmail = await verifyOwnerToken(token);
    if (!verifiedEmail) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    if (verifiedEmail !== OWNER_EMAIL) {
      res.status(403).json({ error: 'Restricted strictly to the MomiCore Founder & Owner account.' });
      return;
    }
    next();
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  app.get('/api/visitors', (_req: Request, res: Response) => {
    res.json(getSnapshot());
  });

  app.post('/api/visitors/heartbeat', publicHeartbeatLimiter, (req: Request, res: Response) => {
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

  interface ShowcaseUserRecord {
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
    showcaseUsers: ShowcaseUserRecord[];
    showcaseEntries: ShowcaseEntryRecord[];
    creatorDirectory: CreatorDirectoryRecord[];
  }

  const LANDING_STORE_PATH = path.join(DATA_DIR, 'landing_store.json');
  const DEFAULT_AVATAR_URL =
    '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';
  const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

  function isPrivateOrLocalHostname(hostname: string): boolean {
    const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (
      clean === 'localhost' ||
      clean === '127.0.0.1' ||
      clean === '0.0.0.0' ||
      clean === '::1' ||
      clean === '169.254.169.254' ||
      clean.endsWith('.local') ||
      clean.endsWith('.internal')
    ) {
      return true;
    }
    if (/^10\./.test(clean) || /^192\.168\./.test(clean)) return true;
    const match172 = /^172\.(\d+)\./.exec(clean);
    if (match172) {
      const second = Number(match172[1]);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  }

  function sanitizeSafeHttpUrl(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim().slice(0, 500);
    if (!trimmed) return undefined;
    try {
      const parsed = new URL(trimmed);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !isPrivateOrLocalHostname(parsed.hostname)) {
        return parsed.toString();
      }
    } catch {
      // Invalid URL
    }
    return undefined;
  }

  function sanitizeSafeMediaUrl(raw: unknown, fallback = ''): string {
    if (typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    if (
      (trimmed.startsWith('/assets/') ||
        trimmed.startsWith('/media/') ||
        trimmed.startsWith('/src/assets/')) &&
      !trimmed.includes('..') &&
      !/[\s<>"'`\\]/.test(trimmed)
    ) {
      return trimmed.slice(0, 500);
    }
    if (SAFE_DATA_IMAGE_RE.test(trimmed) && trimmed.length <= 5_000_000) {
      return trimmed;
    }
    return sanitizeSafeHttpUrl(trimmed) || fallback;
  }

  const DEFAULT_SHOWCASE_USERS: ShowcaseUserRecord[] = [
    {
      id: 'persona_amir',
      username: 'amir_cinema',
      name: 'Amir Khan',
      avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&q=80',
      role: 'Independent Film Director',
      category: 'Movies & Cinema',
      bio: 'Original independent films, director cuts, and theatrical visual storytelling.',
      defaultCover: '/media/posters/poster_cinema_horizon.jpg',
      sampleTitle: 'The Emerald Horizon — Original Feature Film',
      sampleContent: 'Independent cinema showcase crafted for free streaming with full creator protection.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'persona_sarah',
      username: 'sarah_dramas',
      name: 'Sarah Malik',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80',
      role: 'Drama Series Showrunner',
      category: 'Drama Series',
      bio: 'Original episodic dramas, scripted family sagas, and ensemble productions.',
      defaultCover: '/media/posters/poster_drama_courtyard.jpg',
      sampleTitle: 'Crimson Courtyard — Original Drama Series',
      sampleContent: 'Original ensemble family drama protected under MomiCore Creator Rights.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 'persona_zayn',
      username: 'zayn_academy',
      name: 'Zayn Tariq',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
      role: 'Curriculum & Course Lead',
      category: 'Learning Courses',
      bio: 'Structured filmmaking, design, and digital career courses free for every student.',
      defaultCover: '/media/posters/poster_academy_studio.jpg',
      sampleTitle: 'Cinema Production & Color Masterclass',
      sampleContent: 'Free visual course curriculum covering editing, storytelling, and publishing.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-03T10:00:00.000Z',
    },
    {
      id: 'persona_bilal',
      username: 'bilal_sound',
      name: 'Bilal Sound',
      avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&q=80',
      role: 'Acoustic & Music Producer',
      category: 'Music & Audio',
      bio: 'Original acoustic sessions, orchestral scores, and studio mastering logs.',
      defaultCover: '/media/posters/poster_music_nocturne.jpg',
      sampleTitle: 'Nocturne in Emerald — Concert & Score',
      sampleContent: 'Original acoustic instrumentation and orchestral scores owned by the artist.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-04T10:00:00.000Z',
    },
    {
      id: 'persona_chloe',
      username: 'chloe_atelier',
      name: 'Chloe Chen',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
      role: 'Haute Couture Designer',
      category: 'Fashion & Atelier',
      bio: 'Handcrafted tailoring, runway capsule collections, and artisanal textiles.',
      defaultCover: '/media/posters/poster_fashion_atelier.jpg',
      sampleTitle: 'Velvet Noir — Evening Atelier Showcase',
      sampleContent: 'Original couture silhouettes documented from pattern drafting to showcase.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-05T10:00:00.000Z',
    },
    {
      id: 'persona_arslan',
      username: 'chef_arslan',
      name: 'Arslan Chaudhry',
      avatar: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=400&q=80',
      role: 'Executive Culinary Artist',
      category: 'Culinary Arts',
      bio: 'Heritage regional recipes, artisan spice blends, and slow-fire gastronomy.',
      defaultCover: '/media/posters/poster_culinary_alchemy.jpg',
      sampleTitle: 'Saffron & Copper — Culinary Documentary',
      sampleContent: 'Authentic regional recipes documented with chef plating notes.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-06T10:00:00.000Z',
    },
    {
      id: 'persona_kiran',
      username: 'kiran_spaces',
      name: 'Kiran Studio',
      avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80',
      role: 'Interior Architect',
      category: 'Architecture & Design',
      bio: 'Warm brutalism, travertine craftsmanship, and architectural lighting concepts.',
      defaultCover: '/media/posters/poster_architecture_courtyard.svg',
      sampleTitle: 'Sunlit Travertine Sanctuary — Design Special',
      sampleContent: 'Architectural studies balancing sandstone arches, warm brass light, and emerald stone.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-07T10:00:00.000Z',
    },
    {
      id: 'persona_aurelia',
      username: 'aurelia_tech',
      name: 'Aurelia Vance',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
      role: 'Hardware & Tech Reviewer',
      category: 'Tech & Engineering',
      bio: 'Camera rigs, workstation engineering, and independent product breakdowns.',
      defaultCover: '/media/posters/poster_tech_horizon.svg',
      sampleTitle: 'Anamorphic Color Pipeline — Studio Edition',
      sampleContent: 'Independent workstation engineering and calibration guides for creators.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-08T10:00:00.000Z',
    },
    {
      id: 'persona_elena',
      username: 'elena_documentary',
      name: 'Elena Vance',
      avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&q=80',
      role: 'Travel & Culture Documentarian',
      category: 'Travel & Documentaries',
      bio: 'Cross-border cultural stories, mountain expeditions, and artisan portraits.',
      defaultCover: '/media/posters/poster_travel_expedition.jpg',
      sampleTitle: 'Peaks of Emerald — Karakoram Expedition',
      sampleContent: 'Photo documentary dispatches spotlighting craftspeople across mountain passes.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-09T10:00:00.000Z',
    },
    {
      id: 'persona_official',
      username: 'momicore_originals',
      name: 'MomiCore Originals',
      avatar: DEFAULT_AVATAR_URL,
      role: 'Partner Program Showcase',
      category: 'Creator Monetization',
      bio: 'Official creator spotlight, copyright protection updates, and partner program milestones.',
      defaultCover: '/assets/landing/partner_banner.jpg',
      sampleTitle: 'Partner Program — Protect & Monetize',
      sampleContent: 'Official creator rights, copyright registration, and subscriber revenue sharing.',
      isVerified: true,
      isMonetized: true,
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];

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
      creatorAvatar: DEFAULT_AVATAR_URL,
      niche: 'Creator Monetization',
      title: 'Partner Program — Protect & Monetize',
      description: 'Official creator rights, copyright registration, and subscriber revenue sharing.',
      imageUrl: '/assets/landing/partner_banner.jpg',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];

  function csvCell(value: unknown): string {
    let raw = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(raw)) {
      raw = `'${raw}`;
    }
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
      showcaseUsers: DEFAULT_SHOWCASE_USERS,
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

        const hasSavedUsers = Array.isArray(parsed?.showcaseUsers);
        const loadedShowcaseUsers: ShowcaseUserRecord[] = hasSavedUsers
          ? parsed.showcaseUsers
          : DEFAULT_SHOWCASE_USERS;
        if (!hasSavedUsers) {
          migrated = true;
        }

        const defaultMap = new Map(DEFAULT_SHOWCASE_ENTRIES.map(d => [d.id, d]));
        let loadedShowcase: ShowcaseEntryRecord[] = Array.isArray(parsed?.showcaseEntries)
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
            showcaseUsers: loadedShowcaseUsers,
            showcaseEntries: loadedShowcase,
            creatorDirectory: Array.isArray(parsed?.creatorDirectory) ? parsed.creatorDirectory : [],
          },
          migrated,
        };
      }
    } catch {
      // Fallback cleanly
    }
    return { store: fallback, migrated: true };
  }

  const loadedLanding = loadLandingStore();
  const landingStore: LandingDatabaseStore = loadedLanding.store;

  function persistLandingStore(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${LANDING_STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(landingStore, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, LANDING_STORE_PATH);
    } catch {
      // Ignore write error in restricted FS
    }
  }

  if (loadedLanding.migrated) {
    persistLandingStore();
  }

  // ---------------- PUBLIC READ ENDPOINTS (NO PII EXPOSED) ----------------
  app.get('/api/landing/countdown', (_req: Request, res: Response) => {
    res.json(landingStore.countdown);
  });

  app.get('/api/landing/joined-creators', (_req: Request, res: Response) => {
    const publicCreators = landingStore.waitlist.map(w => ({
      id: w.id,
      creatorName: deriveCreatorName(w.creatorName, w.email),
      createdAt: w.createdAt,
    }));
    res.json(publicCreators);
  });

  app.get('/api/landing/showcase-users', (_req: Request, res: Response) => {
    res.json(landingStore.showcaseUsers);
  });

  app.get('/api/landing/showcase', (_req: Request, res: Response) => {
    res.json(landingStore.showcaseEntries);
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

    const userPartners = landingStore.showcaseUsers.map(u => ({
      id: `user_${u.id}`,
      creator: u.name,
      status: u.isVerified ? 'Verified Partner' : 'Showcase Creator',
      monetized: u.isMonetized ? 'Monetized' : 'Pending Approval',
      source: 'partner' as const,
      createdAt: u.createdAt,
    }));

    const entryPartners = landingStore.showcaseEntries.map(entry => ({
      id: `creator_${entry.id}`,
      creator: entry.creatorName,
      status: 'Verified Partner',
      monetized: 'Monetized',
      source: 'partner' as const,
      createdAt: entry.createdAt,
    }));

    const seenCreators = new Set<string>();
    const combined = [...manualRows, ...submittedRows, ...userPartners, ...entryPartners].filter(row => {
      const key = row.creator.trim().toLowerCase();
      if (seenCreators.has(key)) return false;
      seenCreators.add(key);
      return true;
    });

    res.json(combined);
  });

  // ---------------- PUBLIC FORM SUBMISSIONS (RATE-LIMITED) ----------------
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

  app.post('/api/landing/waitlist', publicFormLimiter, (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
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
        creatorName: deriveCreatorName(existing.creatorName, existing.email),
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
    res.status(201).json({ creatorName: subscriber.creatorName, alreadyJoined: false });
  });

  app.post('/api/landing/submissions', publicFormLimiter, (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    const safeVideoLink = sanitizeSafeHttpUrl(req.body?.videoLink);
    const niche = typeof req.body?.niche === 'string' && req.body.niche.trim() ? req.body.niche.trim().slice(0, 80) : 'General';

    if (!name) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!safeVideoLink) {
      res.status(400).json({ error: 'Please enter a valid public video link starting with http:// or https://.' });
      return;
    }

    const entry: VideoSubmissionRecord = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      email,
      videoLink: safeVideoLink,
      niche,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    landingStore.submissions.unshift(entry);
    persistLandingStore();
    broadcastLandingUpdate();
    res.status(201).json({ ok: true, id: entry.id, name: entry.name, status: entry.status });
  });

  // ---------------- OWNER-PROTECTED ADMIN & PII ENDPOINTS ----------------
  app.put('/api/landing/countdown', requireOwner, (req: Request, res: Response) => {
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
      title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 120) : landingStore.countdown.title,
      subtitle: typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim().slice(0, 160) : landingStore.countdown.subtitle,
      endsAt: normalizedEndsAt,
      isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : true,
      updatedAt: new Date().toISOString(),
    };
    persistLandingStore();
    broadcastLandingUpdate();
    res.json(landingStore.countdown);
  });

  // Owner Waitlist PII & User Management
  app.get('/api/landing/waitlist', requireOwner, (_req: Request, res: Response) => {
    res.json(
      landingStore.waitlist.map(w => ({
        ...w,
        creatorName: deriveCreatorName(w.creatorName, w.email),
      }))
    );
  });

  app.get('/api/landing/waitlist/export', requireOwner, (_req: Request, res: Response) => {
    const lines = ['creator_name,email,joined_at'];
    for (const row of landingStore.waitlist) {
      lines.push(`${csvCell(deriveCreatorName(row.creatorName, row.email))},${csvCell(row.email)},${csvCell(row.createdAt)}`);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="momicore-waitlist-emails.csv"');
    res.send(lines.join('\n'));
  });

  app.post('/api/landing/waitlist/owner', requireOwner, (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    const rawCreatorName = typeof req.body?.creatorName === 'string' ? req.body.creatorName.trim().slice(0, 80) : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const existing = landingStore.waitlist.find(w => w.email === email);
    if (existing) {
      if (rawCreatorName) existing.creatorName = rawCreatorName;
      persistLandingStore();
      broadcastLandingUpdate();
      res.json(existing);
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
    res.status(201).json(subscriber);
  });

  app.patch('/api/landing/waitlist/:id', requireOwner, (req: Request, res: Response) => {
    const target = landingStore.waitlist.find(w => w.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Subscriber not found.' });
      return;
    }
    if (typeof req.body?.creatorName === 'string' && req.body.creatorName.trim()) {
      target.creatorName = req.body.creatorName.trim().slice(0, 80);
    }
    if (typeof req.body?.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email.trim())) {
      target.email = req.body.email.trim().toLowerCase().slice(0, 160);
    }
    persistLandingStore();
    broadcastLandingUpdate();
    res.json(target);
  });

  app.delete('/api/landing/waitlist/:id', requireOwner, (req: Request, res: Response) => {
    landingStore.waitlist = landingStore.waitlist.filter(w => w.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  // Owner Directory Management
  app.get('/api/landing/creator-directory', requireOwner, (_req: Request, res: Response) => {
    res.json(landingStore.creatorDirectory);
  });

  app.post('/api/landing/creator-directory', requireOwner, (req: Request, res: Response) => {
    const creator = typeof req.body?.creator === 'string' ? req.body.creator.trim().slice(0, 100) : '';
    const status = typeof req.body?.status === 'string' && req.body.status.trim()
      ? req.body.status.trim().slice(0, 60)
      : 'Verified Partner';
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

  app.patch('/api/landing/creator-directory/:id', requireOwner, (req: Request, res: Response) => {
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

  app.delete('/api/landing/creator-directory/:id', requireOwner, (req: Request, res: Response) => {
    landingStore.creatorDirectory = landingStore.creatorDirectory.filter(r => r.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  // Owner Video Submissions PII & Management
  app.get('/api/landing/submissions', requireOwner, (_req: Request, res: Response) => {
    res.json(landingStore.submissions);
  });

  app.get('/api/landing/submissions/export', requireOwner, (_req: Request, res: Response) => {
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

  app.post('/api/landing/submissions/owner', requireOwner, (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    const safeVideoLink = sanitizeSafeHttpUrl(req.body?.videoLink);
    const niche = typeof req.body?.niche === 'string' && req.body.niche.trim() ? req.body.niche.trim().slice(0, 80) : 'General';
    const status = req.body?.status === 'approved' || req.body?.status === 'reviewed' ? req.body.status : 'pending';

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !safeVideoLink) {
      res.status(400).json({ error: 'Valid name, email, and public http(s) video link are required.' });
      return;
    }

    const entry: VideoSubmissionRecord = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      email,
      videoLink: safeVideoLink,
      niche,
      status,
      createdAt: new Date().toISOString(),
    };
    landingStore.submissions.unshift(entry);
    persistLandingStore();
    broadcastLandingUpdate();
    res.status(201).json(entry);
  });

  app.patch('/api/landing/submissions/:id', requireOwner, (req: Request, res: Response) => {
    const target = landingStore.submissions.find(s => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (req.body?.status !== undefined) {
      const status = req.body.status;
      if (status !== 'pending' && status !== 'reviewed' && status !== 'approved') {
        res.status(400).json({ error: 'Invalid submission status.' });
        return;
      }
      target.status = status;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      target.name = req.body.name.trim().slice(0, 120);
    }
    if (typeof req.body?.niche === 'string' && req.body.niche.trim()) {
      target.niche = req.body.niche.trim().slice(0, 80);
    }
    persistLandingStore();
    broadcastLandingUpdate();
    res.json(target);
  });

  app.delete('/api/landing/submissions/:id', requireOwner, (req: Request, res: Response) => {
    landingStore.submissions = landingStore.submissions.filter(s => s.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  // Owner Showcase Users (Creators) Full CRUD + Optional Post/Directory Sync
  app.post('/api/landing/showcase-users', requireOwner, (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : '';
    const role = typeof req.body?.role === 'string' && req.body.role.trim() ? req.body.role.trim().slice(0, 80) : 'Original Creator';
    const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 300) : '';
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const cleanUsername = (rawUsername || name)
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40) || `creator_${Date.now().toString(36)}`;
    const avatar = sanitizeSafeMediaUrl(req.body?.avatar, DEFAULT_AVATAR_URL);
    const defaultCover = sanitizeSafeMediaUrl(req.body?.defaultCover, '/media/posters/poster_cinema_horizon.jpg');
    const isVerified = typeof req.body?.isVerified === 'boolean' ? req.body.isVerified : true;
    const isMonetized = typeof req.body?.isMonetized === 'boolean' ? req.body.isMonetized : true;

    if (!name || !category) {
      res.status(400).json({ error: 'Creator name and niche category are required.' });
      return;
    }

    const userRecord: ShowcaseUserRecord = {
      id: `persona_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      username: cleanUsername,
      name,
      avatar,
      role,
      category,
      bio: bio || `Original productions in ${category}.`,
      defaultCover,
      sampleTitle:
        typeof req.body?.sampleTitle === 'string' && req.body.sampleTitle.trim()
          ? req.body.sampleTitle.trim().slice(0, 140)
          : `${name} — ${category} Showcase`,
      sampleContent:
        typeof req.body?.sampleContent === 'string' && req.body.sampleContent.trim()
          ? req.body.sampleContent.trim().slice(0, 400)
          : bio || `Original creator works under ${category}.`,
      isVerified,
      isMonetized,
      createdAt: new Date().toISOString(),
    };

    landingStore.showcaseUsers.push(userRecord);

    // Optionally sync into Verify & Monetized directory
    if (req.body?.syncToDirectory) {
      const existsInDir = landingStore.creatorDirectory.some(
        d => d.creator.trim().toLowerCase() === userRecord.name.toLowerCase()
      );
      if (!existsInDir) {
        landingStore.creatorDirectory.unshift({
          id: `dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          creator: userRecord.name,
          status: isVerified ? 'Verified Partner' : 'Pending Review',
          monetized: isMonetized ? 'Monetized' : 'Pending Approval',
          createdAt: new Date().toISOString(),
        });
      }
    }

    // Optionally create an initial showcase post right away ("users, posts and vice versa")
    let createdPost: ShowcaseEntryRecord | null = null;
    const initialPostTitle = typeof req.body?.initialPostTitle === 'string' ? req.body.initialPostTitle.trim().slice(0, 140) : '';
    const initialPostImage = sanitizeSafeMediaUrl(req.body?.initialPostImage, '');
    if (initialPostTitle && initialPostImage) {
      createdPost = {
        id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        creatorId: userRecord.id,
        creatorName: userRecord.name,
        creatorUsername: userRecord.username,
        creatorAvatar: userRecord.avatar,
        niche: userRecord.category,
        title: initialPostTitle,
        description:
          typeof req.body?.initialPostDescription === 'string'
            ? req.body.initialPostDescription.trim().slice(0, 500)
            : userRecord.sampleContent,
        imageUrl: initialPostImage,
        videoLink: sanitizeSafeHttpUrl(req.body?.initialPostVideoLink),
        createdAt: new Date().toISOString(),
      };
      landingStore.showcaseEntries.unshift(createdPost);
    }

    persistLandingStore();
    broadcastLandingUpdate();
    res.status(201).json({ user: userRecord, post: createdPost });
  });

  app.patch('/api/landing/showcase-users/:id', requireOwner, (req: Request, res: Response) => {
    const target = landingStore.showcaseUsers.find(u => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Showcase user not found.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      target.name = req.body.name.trim().slice(0, 80);
    }
    if (typeof req.body?.username === 'string' && req.body.username.trim()) {
      const clean = req.body.username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .slice(0, 40);
      if (clean) target.username = clean;
    }
    if (typeof req.body?.category === 'string' && req.body.category.trim()) {
      target.category = req.body.category.trim().slice(0, 80);
    }
    if (typeof req.body?.role === 'string' && req.body.role.trim()) {
      target.role = req.body.role.trim().slice(0, 80);
    }
    if (typeof req.body?.bio === 'string') {
      target.bio = req.body.bio.trim().slice(0, 300);
    }
    if (typeof req.body?.avatar === 'string' && req.body.avatar.trim()) {
      target.avatar = sanitizeSafeMediaUrl(req.body.avatar, target.avatar);
    }
    if (typeof req.body?.defaultCover === 'string' && req.body.defaultCover.trim()) {
      target.defaultCover = sanitizeSafeMediaUrl(req.body.defaultCover, target.defaultCover);
    }
    if (typeof req.body?.isVerified === 'boolean') {
      target.isVerified = req.body.isVerified;
    }
    if (typeof req.body?.isMonetized === 'boolean') {
      target.isMonetized = req.body.isMonetized;
    }

    // Cascade updated creator metadata to their showcase posts
    landingStore.showcaseEntries = landingStore.showcaseEntries.map(entry =>
      entry.creatorId === target.id
        ? {
            ...entry,
            creatorName: target.name,
            creatorUsername: target.username,
            creatorAvatar: target.avatar,
            niche: target.category,
          }
        : entry
    );

    persistLandingStore();
    broadcastLandingUpdate();
    res.json(target);
  });

  app.delete('/api/landing/showcase-users/:id', requireOwner, (req: Request, res: Response) => {
    const target = landingStore.showcaseUsers.find(u => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Showcase user not found.' });
      return;
    }
    landingStore.showcaseUsers = landingStore.showcaseUsers.filter(u => u.id !== target.id);
    const removePosts = req.query.cascadePosts !== 'false';
    if (removePosts) {
      landingStore.showcaseEntries = landingStore.showcaseEntries.filter(e => e.creatorId !== target.id);
    }
    persistLandingStore();
    broadcastLandingUpdate();
    res.json({ ok: true });
  });

  // Owner Showcase Posts Full CRUD
  app.post('/api/landing/showcase', requireOwner, (req: Request, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const creatorId = typeof req.body?.creatorId === 'string' ? req.body.creatorId.trim() : '';
    const linkedUser = landingStore.showcaseUsers.find(u => u.id === creatorId);

    const niche =
      linkedUser?.category ||
      (typeof req.body?.niche === 'string' ? req.body.niche.trim().slice(0, 80) : '');
    const creatorName =
      linkedUser?.name ||
      (typeof req.body?.creatorName === 'string' ? req.body.creatorName.trim().slice(0, 80) : '');
    const creatorUsername =
      linkedUser?.username ||
      (typeof req.body?.creatorUsername === 'string' ? req.body.creatorUsername.trim().slice(0, 80) : '');
    const creatorAvatar = sanitizeSafeMediaUrl(linkedUser?.avatar || req.body?.creatorAvatar, DEFAULT_AVATAR_URL);
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
    const imageUrl = sanitizeSafeMediaUrl(req.body?.imageUrl, '');
    const videoLink = sanitizeSafeHttpUrl(req.body?.videoLink);

    if (!title || !niche || !creatorName || !imageUrl) {
      res.status(400).json({ error: 'Creator, niche, title, and a valid image URL/file are required.' });
      return;
    }

    const entry: ShowcaseEntryRecord = {
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      creatorId: linkedUser?.id || creatorId || `creator_${Date.now()}`,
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
    broadcastLandingUpdate();
    res.status(201).json(entry);
  });

  app.patch('/api/landing/showcase/:id', requireOwner, (req: Request, res: Response) => {
    const target = landingStore.showcaseEntries.find(item => item.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Showcase post not found.' });
      return;
    }

    if (typeof req.body?.creatorId === 'string' && req.body.creatorId.trim()) {
      const reassignedUser = landingStore.showcaseUsers.find(u => u.id === req.body.creatorId.trim());
      if (reassignedUser) {
        target.creatorId = reassignedUser.id;
        target.creatorName = reassignedUser.name;
        target.creatorUsername = reassignedUser.username;
        target.creatorAvatar = reassignedUser.avatar;
        target.niche = reassignedUser.category;
      }
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      target.title = req.body.title.trim().slice(0, 140);
    }
    if (typeof req.body?.description === 'string') {
      target.description = req.body.description.trim().slice(0, 500);
    }
    if (typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim()) {
      const validImg = sanitizeSafeMediaUrl(req.body.imageUrl, '');
      if (!validImg) {
        res.status(400).json({ error: 'Invalid image URL or unsupported image format.' });
        return;
      }
      target.imageUrl = validImg;
    }
    if (req.body?.videoLink !== undefined) {
      const rawLink = typeof req.body.videoLink === 'string' ? req.body.videoLink.trim() : '';
      target.videoLink = rawLink ? sanitizeSafeHttpUrl(rawLink) : undefined;
    }

    persistLandingStore();
    broadcastLandingUpdate();
    res.json(target);
  });

  app.delete('/api/landing/showcase/:id', requireOwner, (req: Request, res: Response) => {
    landingStore.showcaseEntries = landingStore.showcaseEntries.filter(item => item.id !== req.params.id);
    persistLandingStore();
    broadcastLandingUpdate();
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
