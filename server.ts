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
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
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

  const broadcastAnalyticsUpdate = (): void => {
    const message = JSON.stringify({ type: 'analytics:update' });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  };

  const broadcastMessengerRoomsUpdate = (roomId?: string): void => {
    const message = JSON.stringify({
      type: 'messenger:rooms:update',
      roomId: roomId || null,
    });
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
  interface VerifiedSupabaseUser {
    id: string;
    email: string;
    username: string;
    name: string;
    avatar?: string;
  }

  const userTokenCache = new Map<string, { user: VerifiedSupabaseUser; expiresAt: number }>();

  async function verifySupabaseUser(token: string): Promise<VerifiedSupabaseUser | null> {
    if (!token) return null;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const cached = userTokenCache.get(tokenHash);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.user;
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
        userTokenCache.delete(tokenHash);
        return null;
      }
      const userData = (await authRes.json()) as {
        id?: string;
        email?: string;
        user_metadata?: { username?: string; name?: string; avatar?: string };
      };
      const id = typeof userData?.id === 'string' ? userData.id.trim() : '';
      const email = typeof userData?.email === 'string' ? userData.email.trim().toLowerCase() : '';
      if (!id || !email) return null;
      const emailPrefix = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_') || 'creator';
      const verifiedUser: VerifiedSupabaseUser = {
        id,
        email,
        username: String(userData?.user_metadata?.username || emailPrefix)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '_') || emailPrefix,
        name: String(userData?.user_metadata?.name || emailPrefix).trim().slice(0, 80) || emailPrefix,
        avatar: typeof userData?.user_metadata?.avatar === 'string' ? userData.user_metadata.avatar : undefined,
      };
      userTokenCache.set(tokenHash, { user: verifiedUser, expiresAt: Date.now() + 30_000 });
      return verifiedUser;
    } catch {
      return null;
    }
  }

  async function verifyOwnerToken(token: string): Promise<string | null> {
    const user = await verifySupabaseUser(token);
    return user ? user.email : null;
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

  async function requireAuthenticatedUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    const authHeader = String(req.headers.authorization || '');
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const token = match?.[1]?.trim() || '';
    if (!token) {
      res.status(401).json({ error: 'Please sign in to upload or edit your profile.' });
      return;
    }
    const verifiedUser = await verifySupabaseUser(token);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    (req as Request & { authUser?: VerifiedSupabaseUser }).authUser = verifiedUser;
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
    isBanned?: boolean;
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
        trimmed.startsWith('/shorts-media/') ||
        trimmed.startsWith('/slides-media/') ||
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

  const DEMO_PERSONA_IDS = new Set([
    'persona_amir',
    'persona_sarah',
    'persona_zayn',
    'persona_bilal',
    'persona_chloe',
    'persona_arslan',
    'persona_kiran',
    'persona_aurelia',
    'persona_elena',
    'persona_official',
  ]);
  const DEMO_ENTRY_IDS = new Set([
    'sc_entry_amir',
    'sc_entry_sarah',
    'sc_entry_zayn',
    'sc_entry_bilal',
    'sc_entry_chloe',
    'sc_entry_arslan',
    'sc_entry_kiran',
    'sc_entry_aurelia',
    'sc_entry_elena',
    'sc_entry_official',
  ]);
  const DEMO_SHORT_IDS = new Set([
    'short_seed_atelier',
    'short_seed_cinema',
    'short_seed_drama',
    'short_seed_music',
    'short_seed_tech',
    'short_seed_culinary',
  ]);

  const DEFAULT_SHOWCASE_USERS: ShowcaseUserRecord[] = [];

  const DEFAULT_SHOWCASE_ENTRIES: ShowcaseEntryRecord[] = [];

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

        const rawUsers: ShowcaseUserRecord[] = Array.isArray(parsed?.showcaseUsers)
          ? parsed.showcaseUsers
          : [];
        const loadedShowcaseUsers = rawUsers.filter(u => u && !DEMO_PERSONA_IDS.has(u.id));
        if (loadedShowcaseUsers.length !== rawUsers.length || !Array.isArray(parsed?.showcaseUsers)) {
          migrated = true;
        }

        const rawShowcase: ShowcaseEntryRecord[] = Array.isArray(parsed?.showcaseEntries)
          ? parsed.showcaseEntries
          : [];
        const loadedShowcase = rawShowcase.filter(
          entry => entry && !DEMO_ENTRY_IDS.has(entry.id) && !DEMO_PERSONA_IDS.has(entry.creatorId)
        );
        if (loadedShowcase.length !== rawShowcase.length || !Array.isArray(parsed?.showcaseEntries)) {
          migrated = true;
        }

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
    const avatar = sanitizeSafeMediaUrl(req.body?.avatar, '');
    const defaultCover = sanitizeSafeMediaUrl(req.body?.defaultCover, '');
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
    const linkedShowcaseUser = landingStore.showcaseUsers.find(u => u.id === creatorId);
    const linkedShortsProfile = !linkedShowcaseUser && creatorId ? shortsStore.profiles[creatorId] : undefined;
    const linkedUser = linkedShowcaseUser || (linkedShortsProfile
      ? {
          id: linkedShortsProfile.id,
          name: linkedShortsProfile.name,
          username: linkedShortsProfile.username,
          avatar: linkedShortsProfile.avatar,
          category: linkedShortsProfile.category || 'General',
        }
      : undefined);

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
      const requestedCreatorId = req.body.creatorId.trim();
      const reassignedShowcase = landingStore.showcaseUsers.find(u => u.id === requestedCreatorId);
      const reassignedShorts = !reassignedShowcase ? shortsStore.profiles[requestedCreatorId] : undefined;
      if (reassignedShowcase) {
        target.creatorId = reassignedShowcase.id;
        target.creatorName = reassignedShowcase.name;
        target.creatorUsername = reassignedShowcase.username;
        target.creatorAvatar = reassignedShowcase.avatar;
        target.niche = reassignedShowcase.category;
      } else if (reassignedShorts) {
        target.creatorId = reassignedShorts.id;
        target.creatorName = reassignedShorts.name;
        target.creatorUsername = reassignedShorts.username;
        target.creatorAvatar = reassignedShorts.avatar;
        target.niche = reassignedShorts.category || 'General';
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

  // ---------------- CREATOR ANALYTICS (VIEWS, ENGAGEMENT, POST REACH) ----------------
  type AnalyticsEventType = 'impression' | 'post_open' | 'save_offline' | 'link_click' | 'niche_view';

  interface DailyPostAnalytics {
    impressions: number;
    opens: number;
    saves: number;
    clicks: number;
    reachVisitors: string[];
  }

  interface PostAnalyticsRecord {
    postId: string;
    creatorId: string;
    niche: string;
    title: string;
    impressions: number;
    opens: number;
    saves: number;
    clicks: number;
    reachVisitors: string[];
    daily: Record<string, DailyPostAnalytics>;
    lastEventAt: string;
  }

  interface NicheAnalyticsRecord {
    niche: string;
    filterClicks: number;
    reachVisitors: string[];
    daily: Record<string, { filterClicks: number; reachVisitors: string[] }>;
    lastEventAt: string;
  }

  interface AnalyticsActivityItem {
    id: string;
    eventType: AnalyticsEventType;
    postId?: string;
    title: string;
    creatorId?: string;
    creatorName: string;
    niche: string;
    visitorTag: string;
    timestamp: string;
  }

  interface PersistedCreatorAnalyticsStore {
    posts: Record<string, PostAnalyticsRecord>;
    niches: Record<string, NicheAnalyticsRecord>;
    recentActivity: AnalyticsActivityItem[];
  }

  const ANALYTICS_STORE_PATH = path.join(DATA_DIR, 'creator_analytics.json');
  const MAX_REACH_IDS_PER_BUCKET = 25_000;
  const impressionDedupeSet = new Set<string>();
  let analyticsPersistTimer: ReturnType<typeof setTimeout> | null = null;

  function loadAnalyticsStore(): PersistedCreatorAnalyticsStore {
    try {
      if (fs.existsSync(ANALYTICS_STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(ANALYTICS_STORE_PATH, 'utf8'));
        const rawPosts = parsed?.posts && typeof parsed.posts === 'object' ? parsed.posts : {};
        const cleanPosts: Record<string, PostAnalyticsRecord> = {};
        for (const [k, v] of Object.entries(rawPosts)) {
          const rec = v as PostAnalyticsRecord;
          if (!DEMO_ENTRY_IDS.has(k) && !DEMO_PERSONA_IDS.has(rec?.creatorId)) {
            cleanPosts[k] = rec;
          }
        }
        return {
          posts: cleanPosts,
          niches: parsed?.niches && typeof parsed.niches === 'object' ? parsed.niches : {},
          recentActivity: Array.isArray(parsed?.recentActivity)
            ? parsed.recentActivity.filter((a: AnalyticsActivityItem) => !DEMO_ENTRY_IDS.has(a?.postId || '') && !DEMO_PERSONA_IDS.has(a?.creatorId || ''))
            : [],
        };
      }
    } catch {
      // Fallback cleanly if file unreadable
    }
    return { posts: {}, niches: {}, recentActivity: [] };
  }

  const analyticsStore: PersistedCreatorAnalyticsStore = loadAnalyticsStore();

  function scheduleAnalyticsPersist(): void {
    if (analyticsPersistTimer) return;
    analyticsPersistTimer = setTimeout(() => {
      analyticsPersistTimer = null;
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = `${ANALYTICS_STORE_PATH}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(analyticsStore), { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(tmp, ANALYTICS_STORE_PATH);
      } catch {
        // Ignore restricted FS write error
      }
    }, 500);
  }

  function pushUniqueVisitor(arr: string[], visitorId: string): void {
    if (!visitorId || arr.includes(visitorId)) return;
    if (arr.length >= MAX_REACH_IDS_PER_BUCKET) return;
    arr.push(visitorId);
  }

  function resolveTrackedTarget(rawPostId: unknown, rawCreatorId: unknown, rawNiche: unknown, rawTitle: unknown) {
    const cleanPostId = typeof rawPostId === 'string' ? rawPostId.trim().slice(0, 120) : '';
    const cleanCreatorId = typeof rawCreatorId === 'string' ? rawCreatorId.trim().slice(0, 120) : '';
    const matchedEntry = cleanPostId
      ? landingStore.showcaseEntries.find(e => e.id === cleanPostId)
      : undefined;

    if (matchedEntry) {
      return {
        postId: matchedEntry.id,
        creatorId: matchedEntry.creatorId,
        creatorName: matchedEntry.creatorName,
        niche: matchedEntry.niche,
        title: matchedEntry.title,
      };
    }

    const defaultPersonaId = cleanPostId.startsWith('default_') ? cleanPostId.slice('default_'.length) : cleanCreatorId;
    const matchedUser = defaultPersonaId
      ? landingStore.showcaseUsers.find(u => u.id === defaultPersonaId)
      : undefined;

    if (matchedUser) {
      return {
        postId: cleanPostId || `default_${matchedUser.id}`,
        creatorId: matchedUser.id,
        creatorName: matchedUser.name,
        niche: matchedUser.category,
        title:
          typeof rawTitle === 'string' && rawTitle.trim()
            ? rawTitle.trim().slice(0, 140)
            : matchedUser.sampleTitle,
      };
    }

    const fallbackNiche =
      typeof rawNiche === 'string' && rawNiche.trim() ? rawNiche.trim().slice(0, 80) : 'General';
    const fallbackTitle =
      typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim().slice(0, 140) : fallbackNiche;

    return {
      postId: cleanPostId || '',
      creatorId: cleanCreatorId || '',
      creatorName: fallbackNiche,
      niche: fallbackNiche,
      title: fallbackTitle,
    };
  }

  function recordAnalyticsEvent(
    visitorId: string,
    rawEvent: { eventType?: unknown; postId?: unknown; creatorId?: unknown; niche?: unknown; title?: unknown }
  ): boolean {
    const allowedTypes: AnalyticsEventType[] = ['impression', 'post_open', 'save_offline', 'link_click', 'niche_view'];
    const eventType = allowedTypes.includes(rawEvent.eventType as AnalyticsEventType)
      ? (rawEvent.eventType as AnalyticsEventType)
      : null;
    if (!eventType) return false;

    const now = new Date();
    const dateKey = getDateKey(now);
    const hourKey = `${dateKey}_${getHourKey(now)}`;
    const nowIso = now.toISOString();
    const target = resolveTrackedTarget(rawEvent.postId, rawEvent.creatorId, rawEvent.niche, rawEvent.title);

    if (eventType === 'niche_view') {
      const nicheKey = target.niche;
      if (!nicheKey) return false;
      const existingNiche =
        analyticsStore.niches[nicheKey] ||
        (analyticsStore.niches[nicheKey] = {
          niche: nicheKey,
          filterClicks: 0,
          reachVisitors: [],
          daily: {},
          lastEventAt: nowIso,
        });
      existingNiche.filterClicks += 1;
      existingNiche.lastEventAt = nowIso;
      pushUniqueVisitor(existingNiche.reachVisitors, visitorId);
      const dayBucket =
        existingNiche.daily[dateKey] ||
        (existingNiche.daily[dateKey] = { filterClicks: 0, reachVisitors: [] });
      dayBucket.filterClicks += 1;
      pushUniqueVisitor(dayBucket.reachVisitors, visitorId);

      analyticsStore.recentActivity.unshift({
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        eventType,
        title: `${nicheKey} Category`,
        creatorName: target.creatorName,
        niche: nicheKey,
        visitorTag: `Visitor #${visitorId.slice(-4).toUpperCase()}`,
        timestamp: nowIso,
      });
      if (analyticsStore.recentActivity.length > 40) analyticsStore.recentActivity.length = 40;
      return true;
    }

    if (!target.postId) return false;

    if (eventType === 'impression') {
      const dedupeKey = `${visitorId}:${target.postId}:${hourKey}`;
      if (impressionDedupeSet.has(dedupeKey)) {
        return false;
      }
      impressionDedupeSet.add(dedupeKey);
      if (impressionDedupeSet.size > 50_000) {
        impressionDedupeSet.clear();
      }
    }

    const postRec =
      analyticsStore.posts[target.postId] ||
      (analyticsStore.posts[target.postId] = {
        postId: target.postId,
        creatorId: target.creatorId,
        niche: target.niche,
        title: target.title,
        impressions: 0,
        opens: 0,
        saves: 0,
        clicks: 0,
        reachVisitors: [],
        daily: {},
        lastEventAt: nowIso,
      });

    // Keep metadata fresh if post/creator was edited
    if (target.creatorId) postRec.creatorId = target.creatorId;
    if (target.niche) postRec.niche = target.niche;
    if (target.title) postRec.title = target.title;
    postRec.lastEventAt = nowIso;

    const dayRec =
      postRec.daily[dateKey] ||
      (postRec.daily[dateKey] = {
        impressions: 0,
        opens: 0,
        saves: 0,
        clicks: 0,
        reachVisitors: [],
      });

    pushUniqueVisitor(postRec.reachVisitors, visitorId);
    pushUniqueVisitor(dayRec.reachVisitors, visitorId);

    if (eventType === 'impression') {
      postRec.impressions += 1;
      dayRec.impressions += 1;
    } else if (eventType === 'post_open') {
      postRec.opens += 1;
      dayRec.opens += 1;
    } else if (eventType === 'save_offline') {
      postRec.saves += 1;
      dayRec.saves += 1;
    } else if (eventType === 'link_click') {
      postRec.clicks += 1;
      dayRec.clicks += 1;
    }

    if (eventType !== 'impression') {
      analyticsStore.recentActivity.unshift({
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        eventType,
        postId: target.postId,
        title: target.title,
        creatorId: target.creatorId,
        creatorName: target.creatorName,
        niche: target.niche,
        visitorTag: `Visitor #${visitorId.slice(-4).toUpperCase()}`,
        timestamp: nowIso,
      });
      if (analyticsStore.recentActivity.length > 40) analyticsStore.recentActivity.length = 40;
    }

    return true;
  }

  app.post('/api/analytics/track', publicHeartbeatLimiter, (req: Request, res: Response) => {
    const visitorId = sanitizeId(req.body?.visitorId, 'vis');
    const batch = Array.isArray(req.body?.events) ? req.body.events.slice(0, 25) : [req.body];
    let recorded = 0;

    for (const item of batch) {
      if (item && typeof item === 'object' && recordAnalyticsEvent(visitorId, item)) {
        recorded += 1;
      }
    }

    if (recorded > 0) {
      scheduleAnalyticsPersist();
      broadcastAnalyticsUpdate();
    }
    res.json({ ok: true, recorded });
  });

  function buildCreatorAnalyticsReport(options: { daysParam?: unknown; creatorFilter?: unknown; nicheFilter?: unknown }) {
    const rawDays = String(options.daysParam || '7').toLowerCase();
    const daysCount = rawDays === 'all' ? 0 : rawDays === '30' ? 30 : rawDays === '14' ? 14 : 7;
    const creatorFilter = typeof options.creatorFilter === 'string' && options.creatorFilter !== 'ALL'
      ? options.creatorFilter.trim()
      : '';
    const nicheFilter = typeof options.nicheFilter === 'string' && options.nicheFilter !== 'ALL'
      ? options.nicheFilter.trim()
      : '';

    const allowedDateKeys: string[] = [];
    const seriesDays = daysCount > 0 ? daysCount : 14;
    for (let offset = seriesDays - 1; offset >= 0; offset -= 1) {
      allowedDateKeys.push(getDateKey(new Date(Date.now() - offset * 86_400_000)));
    }
    const windowDateSet = daysCount > 0 ? new Set(allowedDateKeys) : null;

    // Build unified catalog of active showcase posts + default creator showcase slots
    const userMap = new Map(landingStore.showcaseUsers.map(u => [u.id, u]));
    const catalogMap = new Map<
      string,
      {
        postId: string;
        creatorId: string;
        creatorName: string;
        creatorUsername: string;
        niche: string;
        title: string;
        imageUrl: string;
        createdAt: string;
      }
    >();

    for (const entry of landingStore.showcaseEntries) {
      catalogMap.set(entry.id, {
        postId: entry.id,
        creatorId: entry.creatorId,
        creatorName: entry.creatorName,
        creatorUsername: entry.creatorUsername,
        niche: entry.niche,
        title: entry.title,
        imageUrl: entry.imageUrl,
        createdAt: entry.createdAt,
      });
    }

    for (const user of landingStore.showcaseUsers) {
      const hasCustom = landingStore.showcaseEntries.some(
        e => e.creatorId === user.id || e.niche.toLowerCase() === user.category.toLowerCase()
      );
      const fallbackId = `default_${user.id}`;
      if (!hasCustom || analyticsStore.posts[fallbackId]) {
        if (!catalogMap.has(fallbackId)) {
          catalogMap.set(fallbackId, {
            postId: fallbackId,
            creatorId: user.id,
            creatorName: user.name,
            creatorUsername: user.username,
            niche: user.category,
            title: user.sampleTitle,
            imageUrl: user.defaultCover,
            createdAt: user.createdAt,
          });
        }
      }
    }

    // Also include any previously tracked post still in analytics store
    for (const tracked of Object.values(analyticsStore.posts)) {
      if (!catalogMap.has(tracked.postId)) {
        const linkedUser = userMap.get(tracked.creatorId);
        catalogMap.set(tracked.postId, {
          postId: tracked.postId,
          creatorId: tracked.creatorId,
          creatorName: linkedUser?.name || tracked.niche || 'Creator',
          creatorUsername: linkedUser?.username || 'creator',
          niche: tracked.niche,
          title: tracked.title,
          imageUrl: linkedUser?.defaultCover || DEFAULT_AVATAR_URL,
          createdAt: tracked.lastEventAt,
        });
      }
    }

    const globalReachSet = new Set<string>();
    const creatorReachSets = new Map<string, Set<string>>();
    const nicheReachSets = new Map<string, Set<string>>();
    const dayBuckets = new Map<
      string,
      { impressions: number; opens: number; saves: number; clicks: number; reachSet: Set<string> }
    >();
    for (const dk of allowedDateKeys) {
      dayBuckets.set(dk, { impressions: 0, opens: 0, saves: 0, clicks: 0, reachSet: new Set<string>() });
    }

    const postsReport: Array<{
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
    }> = [];

    const creatorAgg = new Map<
      string,
      {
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
      }
    >();

    for (const u of landingStore.showcaseUsers) {
      creatorAgg.set(u.id, {
        creatorId: u.id,
        name: u.name,
        username: u.username,
        avatar: u.avatar,
        niche: u.category,
        isVerified: u.isVerified,
        isMonetized: u.isMonetized,
        postsCount: 0,
        impressions: 0,
        opens: 0,
        saves: 0,
        clicks: 0,
        views: 0,
        engagements: 0,
      });
      creatorReachSets.set(u.id, new Set<string>());
    }

    const nicheAgg = new Map<
      string,
      {
        niche: string;
        postsCount: number;
        impressions: number;
        opens: number;
        saves: number;
        clicks: number;
        views: number;
        engagements: number;
        filterClicks: number;
      }
    >();

    let totalImpressions = 0;
    let totalOpens = 0;
    let totalSaves = 0;
    let totalClicks = 0;

    for (const item of catalogMap.values()) {
      if (creatorFilter && item.creatorId !== creatorFilter) continue;
      if (nicheFilter && item.niche !== nicheFilter) continue;

      const tracked = analyticsStore.posts[item.postId];
      let impressions = 0;
      let opens = 0;
      let saves = 0;
      let clicks = 0;
      const postReachSet = new Set<string>();

      if (tracked) {
        if (!windowDateSet) {
          impressions = tracked.impressions;
          opens = tracked.opens;
          saves = tracked.saves;
          clicks = tracked.clicks;
          for (const vid of tracked.reachVisitors) {
            postReachSet.add(vid);
          }
          for (const [dk, dRec] of Object.entries(tracked.daily || {})) {
            const chartBucket = dayBuckets.get(dk);
            if (chartBucket) {
              chartBucket.impressions += dRec.impressions;
              chartBucket.opens += dRec.opens;
              chartBucket.saves += dRec.saves;
              chartBucket.clicks += dRec.clicks;
              for (const vid of dRec.reachVisitors) chartBucket.reachSet.add(vid);
            }
          }
        } else {
          for (const dk of allowedDateKeys) {
            const dRec = tracked.daily?.[dk];
            if (!dRec) continue;
            impressions += dRec.impressions;
            opens += dRec.opens;
            saves += dRec.saves;
            clicks += dRec.clicks;
            for (const vid of dRec.reachVisitors) {
              postReachSet.add(vid);
            }
            const chartBucket = dayBuckets.get(dk);
            if (chartBucket) {
              chartBucket.impressions += dRec.impressions;
              chartBucket.opens += dRec.opens;
              chartBucket.saves += dRec.saves;
              chartBucket.clicks += dRec.clicks;
              for (const vid of dRec.reachVisitors) chartBucket.reachSet.add(vid);
            }
          }
        }
      }

      const views = impressions + opens;
      const engagements = opens + saves + clicks;
      const uniqueReach = postReachSet.size;
      const engagementRate = views > 0 ? Number(((engagements / views) * 100).toFixed(1)) : 0;

      totalImpressions += impressions;
      totalOpens += opens;
      totalSaves += saves;
      totalClicks += clicks;
      for (const vid of postReachSet) globalReachSet.add(vid);

      postsReport.push({
        ...item,
        impressions,
        opens,
        saves,
        clicks,
        views,
        uniqueReach,
        engagements,
        engagementRate,
        lastEventAt: tracked?.lastEventAt || null,
      });

      // Aggregate per creator
      if (item.creatorId) {
        const cEntry =
          creatorAgg.get(item.creatorId) ||
          (() => {
            const created = {
              creatorId: item.creatorId,
              name: item.creatorName,
              username: item.creatorUsername,
              avatar: DEFAULT_AVATAR_URL,
              niche: item.niche,
              isVerified: true,
              isMonetized: true,
              postsCount: 0,
              impressions: 0,
              opens: 0,
              saves: 0,
              clicks: 0,
              views: 0,
              engagements: 0,
            };
            creatorAgg.set(item.creatorId, created);
            creatorReachSets.set(item.creatorId, new Set<string>());
            return created;
          })();
        cEntry.postsCount += 1;
        cEntry.impressions += impressions;
        cEntry.opens += opens;
        cEntry.saves += saves;
        cEntry.clicks += clicks;
        cEntry.views += views;
        cEntry.engagements += engagements;
        const cReach = creatorReachSets.get(item.creatorId)!;
        for (const vid of postReachSet) cReach.add(vid);
      }

      // Aggregate per niche
      const nEntry =
        nicheAgg.get(item.niche) ||
        (() => {
          const created = {
            niche: item.niche,
            postsCount: 0,
            impressions: 0,
            opens: 0,
            saves: 0,
            clicks: 0,
            views: 0,
            engagements: 0,
            filterClicks: 0,
          };
          nicheAgg.set(item.niche, created);
          nicheReachSets.set(item.niche, new Set<string>());
          return created;
        })();
      nEntry.postsCount += 1;
      nEntry.impressions += impressions;
      nEntry.opens += opens;
      nEntry.saves += saves;
      nEntry.clicks += clicks;
      nEntry.views += views;
      nEntry.engagements += engagements;
      const nReach = nicheReachSets.get(item.niche)!;
      for (const vid of postReachSet) nReach.add(vid);
    }

    // Add niche filter clicks from nicheStats
    for (const [nicheKey, nStats] of Object.entries(analyticsStore.niches)) {
      if (nicheFilter && nicheKey !== nicheFilter) continue;
      const nEntry = nicheAgg.get(nicheKey);
      if (!nEntry) continue;
      if (!windowDateSet) {
        nEntry.filterClicks += nStats.filterClicks;
      } else {
        for (const dk of allowedDateKeys) {
          nEntry.filterClicks += nStats.daily?.[dk]?.filterClicks || 0;
        }
      }
    }

    const totalViews = totalImpressions + totalOpens;
    const totalEngagements = totalOpens + totalSaves + totalClicks;
    const totalUniqueReach = globalReachSet.size;
    const avgEngagementRate = totalViews > 0 ? Number(((totalEngagements / totalViews) * 100).toFixed(1)) : 0;

    const visitorSnap = getSnapshot();

    const creatorsList = Array.from(creatorAgg.values())
      .filter(c => (!creatorFilter || c.creatorId === creatorFilter) && (!nicheFilter || c.niche === nicheFilter))
      .map(c => {
        const reach = creatorReachSets.get(c.creatorId)?.size || 0;
        return {
          ...c,
          uniqueReach: reach,
          engagementRate: c.views > 0 ? Number(((c.engagements / c.views) * 100).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => b.views - a.views || b.engagements - a.engagements || a.name.localeCompare(b.name));

    const nichesList = Array.from(nicheAgg.values())
      .map(n => {
        const reach = nicheReachSets.get(n.niche)?.size || 0;
        return {
          ...n,
          uniqueReach: reach,
          engagementRate: n.views > 0 ? Number(((n.engagements / n.views) * 100).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => b.views - a.views || b.filterClicks - a.filterClicks);

    const timeSeries = allowedDateKeys.map((dk, idx) => {
      const b = dayBuckets.get(dk)!;
      const views = b.impressions + b.opens;
      const engagements = b.opens + b.saves + b.clicks;
      return {
        date: dk,
        label: idx === allowedDateKeys.length - 1 ? 'Today' : formatDayLabel(dk),
        views,
        impressions: b.impressions,
        reach: b.reachSet.size,
        engagements,
        opens: b.opens,
        saves: b.saves,
      };
    });

    postsReport.sort((a, b) => b.views - a.views || b.engagements - a.engagements);

    const filteredActivity = analyticsStore.recentActivity
      .filter(act => (!creatorFilter || act.creatorId === creatorFilter) && (!nicheFilter || act.niche === nicheFilter))
      .slice(0, 25);

    return {
      windowDays: daysCount,
      summary: {
        totalViews,
        totalImpressions,
        uniqueReach: totalUniqueReach,
        totalEngagements,
        posterOpens: totalOpens,
        offlineSaves: totalSaves,
        linkClicks: totalClicks,
        engagementRate: avgEngagementRate,
        activeCreatorsCount: creatorsList.length,
        trackedPostsCount: postsReport.length,
        liveOnline: visitorSnap.liveOnline,
        totalVisits: visitorSnap.totalVisits,
        avgVisitDurationSeconds: visitorSnap.avgVisitDurationSeconds,
      },
      timeSeries,
      creators: creatorsList,
      posts: postsReport,
      niches: nichesList,
      recentActivity: filteredActivity,
    };
  }

  app.get('/api/analytics/creators', requireOwner, (req: Request, res: Response) => {
    const report = buildCreatorAnalyticsReport({
      daysParam: req.query.days,
      creatorFilter: req.query.creatorId,
      nicheFilter: req.query.niche,
    });
    res.json(report);
  });

  app.get('/api/analytics/creators/export', requireOwner, (req: Request, res: Response) => {
    const report = buildCreatorAnalyticsReport({
      daysParam: req.query.days,
      creatorFilter: req.query.creatorId,
      nicheFilter: req.query.niche,
    });
    const lines = [
      'post_title,creator_name,username,niche,views,impressions,unique_reach,poster_opens,offline_saves,link_clicks,engagements,engagement_rate_pct',
    ];
    for (const p of report.posts) {
      lines.push(
        [
          csvCell(p.title),
          csvCell(p.creatorName),
          csvCell(`@${p.creatorUsername}`),
          csvCell(p.niche),
          csvCell(p.views),
          csvCell(p.impressions),
          csvCell(p.uniqueReach),
          csvCell(p.opens),
          csvCell(p.saves),
          csvCell(p.clicks),
          csvCell(p.engagements),
          csvCell(p.engagementRate),
        ].join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="momicore-creator-analytics.csv"');
    res.send(lines.join('\n'));
  });

  // ---------------- PUBLIC /shorts REELS, AUTO-ROUTING UPLOAD & PROFILES ----------------
  interface ShortsProfileRecord {
    id: string;
    userId: string;
    username: string;
    name: string;
    avatar: string;
    coverUrl: string;
    category: string;
    bio: string;
    isVerified: boolean;
    isBanned?: boolean;
    updatedAt: string;
  }

  interface ShortPostRecord {
    id: string;
    userId: string;
    profileId: string;
    mediaType: 'video' | 'image';
    mediaUrl: string;
    thumbnailUrl?: string;
    caption: string;
    category: string;
    durationSeconds: number;
    likesCount: number;
    likedBy: string[];
    createdAt: string;
  }

  interface LongVideoRecord {
    id: string;
    userId: string;
    profileId: string;
    title: string;
    caption: string;
    category: string;
    videoUrl: string;
    thumbnailUrl: string;
    durationSeconds: number;
    likesCount: number;
    createdAt: string;
  }

  interface PersistedShortsStore {
    profiles: Record<string, ShortsProfileRecord>;
    shorts: ShortPostRecord[];
    longVideos: LongVideoRecord[];
  }

  const SHORTS_STORE_PATH = path.join(DATA_DIR, 'shorts_store.json');
  const SHORTS_MEDIA_DIR = path.join(DATA_DIR, 'shorts_media');
  fs.mkdirSync(SHORTS_MEDIA_DIR, { recursive: true });
  app.use('/shorts-media', express.static(SHORTS_MEDIA_DIR, { maxAge: '7d', acceptRanges: true }));

  function createSeededShortsStore(): PersistedShortsStore {
    return {
      profiles: {},
      shorts: [],
      longVideos: [],
    };
  }

  function loadShortsStore(): PersistedShortsStore {
    try {
      if (fs.existsSync(SHORTS_STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(SHORTS_STORE_PATH, 'utf8'));
        const rawProfiles = parsed?.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {};
        const cleanProfiles: Record<string, ShortsProfileRecord> = {};
        let stripped = false;
        for (const [pid, prof] of Object.entries(rawProfiles)) {
          if (DEMO_PERSONA_IDS.has(pid)) {
            stripped = true;
            continue;
          }
          cleanProfiles[pid] = prof as ShortsProfileRecord;
        }
        const rawShorts: ShortPostRecord[] = Array.isArray(parsed?.shorts) ? parsed.shorts : [];
        const cleanShorts = rawShorts.filter(s => {
          const isDemo = s && (DEMO_SHORT_IDS.has(s.id) || DEMO_PERSONA_IDS.has(s.userId) || DEMO_PERSONA_IDS.has(s.profileId));
          if (isDemo) stripped = true;
          return s && !isDemo;
        });
        const cleanLongVideos: LongVideoRecord[] = Array.isArray(parsed?.longVideos)
          ? parsed.longVideos.filter((v: LongVideoRecord) => v && !DEMO_PERSONA_IDS.has(v.userId) && !DEMO_PERSONA_IDS.has(v.profileId))
          : [];
        const store = {
          profiles: cleanProfiles,
          shorts: cleanShorts,
          longVideos: cleanLongVideos,
        };
        if (stripped) {
          try {
            fs.mkdirSync(DATA_DIR, { recursive: true });
            fs.writeFileSync(SHORTS_STORE_PATH, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
          } catch {}
        }
        return store;
      }
    } catch {
      // Fallback to empty store
    }
    const fresh = createSeededShortsStore();
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SHORTS_STORE_PATH, JSON.stringify(fresh, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Ignore write error in restricted FS
    }
    return fresh;
  }

  const shortsStore: PersistedShortsStore = loadShortsStore();

  function persistShortsStore(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${SHORTS_STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(shortsStore, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, SHORTS_STORE_PATH);
    } catch {
      // Ignore write error in restricted FS
    }
  }

  function resolveShortsProfile(profileId: string): ShortsProfileRecord | null {
    if (shortsStore.profiles[profileId]) return shortsStore.profiles[profileId];
    const byMatch = Object.values(shortsStore.profiles).find(
      p => p.userId === profileId || p.username.toLowerCase() === profileId.toLowerCase()
    );
    if (byMatch) return byMatch;
    const showcase = landingStore.showcaseUsers.find(
      u => u.id === profileId || u.username.toLowerCase() === profileId.toLowerCase()
    );
    if (showcase) {
      const created: ShortsProfileRecord = {
        id: showcase.id,
        userId: showcase.id,
        username: showcase.username,
        name: showcase.name,
        avatar: showcase.avatar,
        coverUrl: showcase.defaultCover || '/media/posters/poster_cinema_horizon.jpg',
        category: showcase.category,
        bio: showcase.bio,
        isVerified: showcase.isVerified,
        updatedAt: showcase.createdAt || new Date().toISOString(),
      };
      shortsStore.profiles[created.id] = created;
      return created;
    }
    return null;
  }

  function hydrateShort(s: ShortPostRecord, viewerKey: string) {
    const profile = resolveShortsProfile(s.profileId) || resolveShortsProfile(s.userId);
    const likedBy = Array.isArray(s.likedBy) ? s.likedBy : [];
    return {
      ...s,
      isLiked: viewerKey ? likedBy.includes(viewerKey) : false,
      likesCount: Math.max(s.likesCount || 0, likedBy.length),
      author: profile
        ? {
            id: profile.id,
            userId: profile.userId,
            username: profile.username,
            name: profile.name,
            avatar: profile.avatar,
            coverUrl: profile.coverUrl,
            category: profile.category,
            bio: profile.bio,
            isVerified: profile.isVerified,
          }
        : {
            id: s.profileId,
            userId: s.userId,
            username: 'creator',
            name: 'MomiCore Creator',
            avatar: DEFAULT_AVATAR_URL,
            coverUrl: '/media/posters/poster_cinema_horizon.jpg',
            category: s.category,
            bio: 'MomiCore Creator',
            isVerified: false,
          },
    };
  }

  function hydrateLongVideo(v: LongVideoRecord) {
    const profile = resolveShortsProfile(v.profileId) || resolveShortsProfile(v.userId);
    return {
      ...v,
      author: profile
        ? {
            id: profile.id,
            userId: profile.userId,
            username: profile.username,
            name: profile.name,
            avatar: profile.avatar,
            coverUrl: profile.coverUrl,
            category: profile.category,
            bio: profile.bio,
            isVerified: profile.isVerified,
          }
        : {
            id: v.profileId,
            userId: v.userId,
            username: 'creator',
            name: 'MomiCore Creator',
            avatar: DEFAULT_AVATAR_URL,
            coverUrl: '/media/posters/poster_cinema_horizon.jpg',
            category: v.category,
            bio: 'MomiCore Creator',
            isVerified: false,
          },
    };
  }

  const MAX_MEDIA_UPLOAD_BYTES = 75 * 1024 * 1024;
  const ALLOWED_UPLOAD_MIME_EXT: Record<string, { ext: string; mediaType: 'image' | 'video' }> = {
    'image/jpeg': { ext: 'jpg', mediaType: 'image' },
    'image/jpg': { ext: 'jpg', mediaType: 'image' },
    'image/png': { ext: 'png', mediaType: 'image' },
    'image/webp': { ext: 'webp', mediaType: 'image' },
    'image/gif': { ext: 'gif', mediaType: 'image' },
    'video/mp4': { ext: 'mp4', mediaType: 'video' },
    'video/webm': { ext: 'webm', mediaType: 'video' },
    'video/quicktime': { ext: 'mov', mediaType: 'video' },
    'video/x-m4v': { ext: 'm4v', mediaType: 'video' },
    'video/3gpp': { ext: '3gp', mediaType: 'video' },
  };

  // Public Shorts Feed (no login required)
  app.get('/api/shorts', (req: Request, res: Response) => {
    const viewerKey = typeof req.query.viewerId === 'string' ? req.query.viewerId.trim().slice(0, 80) : '';
    const shorts = shortsStore.shorts.map(s => hydrateShort(s, viewerKey));
    const longVideos = shortsStore.longVideos.map(v => hydrateLongVideo(v));
    res.json({
      shorts,
      longVideos,
      profiles: Object.values(shortsStore.profiles),
    });
  });

  // Public Like Toggle on Short
  app.post('/api/shorts/:id/like', publicFormLimiter, (req: Request, res: Response) => {
    const target = shortsStore.shorts.find(s => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Short not found.' });
      return;
    }
    const rawActor = req.body?.visitorId || req.ip || 'anon';
    const actorKey = sanitizeId(rawActor, 'vis');
    if (!Array.isArray(target.likedBy)) target.likedBy = [];

    const idx = target.likedBy.indexOf(actorKey);
    let isLiked: boolean;
    if (idx >= 0) {
      target.likedBy.splice(idx, 1);
      target.likesCount = Math.max(0, (target.likesCount || 1) - 1);
      isLiked = false;
    } else {
      target.likedBy.push(actorKey);
      target.likesCount = (target.likesCount || 0) + 1;
      isLiked = true;
    }
    persistShortsStore();
    res.json({ id: target.id, likesCount: target.likesCount, isLiked });
  });

  // Public Profile Lookup (for tapping DP)
  app.get('/api/shorts/profiles/:profileId', (req: Request, res: Response) => {
    const viewerKey = typeof req.query.viewerId === 'string' ? req.query.viewerId.trim().slice(0, 80) : '';
    const profile = resolveShortsProfile(req.params.profileId);
    if (!profile) {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }
    const shorts = shortsStore.shorts
      .filter(s => s.profileId === profile.id || s.userId === profile.userId)
      .map(s => hydrateShort(s, viewerKey));
    const longVideos = shortsStore.longVideos
      .filter(v => v.profileId === profile.id || v.userId === profile.userId)
      .map(v => hydrateLongVideo(v));
    res.json({ profile, shorts, longVideos });
  });

  // ---------------- MESSENGER GROUP CHATS & CREATOR BROADCAST CHANNELS ----------------
  interface MessengerRoomMessageRecord {
    id: string;
    roomId: string;
    senderId: string;
    senderName: string;
    senderUsername: string;
    senderAvatar: string;
    text: string;
    imageUrl?: string;
    audioUrl?: string;
    audioDuration?: number;
    shortId?: string;
    shortUrl?: string;
    shortCaption?: string;
    shortThumbUrl?: string;
    reactions: Record<string, string>; // userId -> emoji
    createdAt: string;
  }

  interface MessengerRoomRecord {
    id: string;
    type: 'group' | 'channel';
    name: string;
    description: string;
    avatar: string;
    creatorId: string;
    creatorName: string;
    creatorUsername: string;
    memberIds: string[];
    adminIds: string[];
    createdAt: string;
    updatedAt: string;
  }

  interface MessengerRoomsStore {
    rooms: MessengerRoomRecord[];
    messages: MessengerRoomMessageRecord[];
  }

  const MESSENGER_ROOMS_STORE_PATH = path.join(DATA_DIR, 'messenger_rooms.json');
  const ALLOWED_ROOM_EMOJIS = new Set(['❤️', '👍', '😂', '😮', '🙏', '🔥']);

  function readMessengerRoomsStore(): MessengerRoomsStore {
    try {
      if (fs.existsSync(MESSENGER_ROOMS_STORE_PATH)) {
        const raw = fs.readFileSync(MESSENGER_ROOMS_STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<MessengerRoomsStore>;
        return {
          rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        };
      }
    } catch {
      // Return empty store if unreadable
    }
    return { rooms: [], messages: [] };
  }

  function writeMessengerRoomsStore(store: MessengerRoomsStore): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${MESSENGER_ROOMS_STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, MESSENGER_ROOMS_STORE_PATH);
  }

  function sanitizeRoomId(raw: unknown): string {
    return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  }

  function summarizeRoomForUser(
    room: MessengerRoomRecord,
    userId: string,
    allMessages: MessengerRoomMessageRecord[]
  ) {
    const roomMsgs = allMessages.filter(m => m.roomId === room.id);
    const lastMessage = roomMsgs.length > 0 ? roomMsgs[roomMsgs.length - 1] : null;
    return {
      ...room,
      memberCount: room.memberIds.length,
      messageCount: roomMsgs.length,
      isMember: room.memberIds.includes(userId),
      isAdmin: room.creatorId === userId || room.adminIds.includes(userId),
      lastMessage,
    };
  }

  app.get('/api/messenger/rooms', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const store = readMessengerRoomsStore();
    const visible = store.rooms
      .filter(
        r =>
          r.type === 'channel' ||
          r.creatorId === authUser.id ||
          r.memberIds.includes(authUser.id)
      )
      .map(r => summarizeRoomForUser(r, authUser.id, store.messages))
      .sort((a, b) => {
        const tA = new Date(a.lastMessage?.createdAt || a.updatedAt || a.createdAt).getTime();
        const tB = new Date(b.lastMessage?.createdAt || b.updatedAt || b.createdAt).getTime();
        return tB - tA;
      });
    res.json({ rooms: visible });
  });

  app.post('/api/messenger/rooms', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const type: 'group' | 'channel' = req.body?.type === 'channel' ? 'channel' : 'group';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 220) : '';
    const avatar = sanitizeSafeMediaUrl(req.body?.avatar, '');
    const creatorName =
      typeof req.body?.creatorName === 'string' && req.body.creatorName.trim()
        ? req.body.creatorName.trim().slice(0, 60)
        : authUser.email?.split('@')[0] || 'Creator';
    const creatorUsername =
      typeof req.body?.creatorUsername === 'string' && req.body.creatorUsername.trim()
        ? req.body.creatorUsername.trim().replace(/^@+/, '').slice(0, 40)
        : 'creator';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter a name (at least 2 characters).' });
      return;
    }

    const rawMembers = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const memberSet = new Set<string>([authUser.id]);
    for (const mid of rawMembers) {
      const clean = String(mid || '').trim().slice(0, 80);
      if (clean && /^[a-zA-Z0-9_-]+$/.test(clean)) {
        memberSet.add(clean);
      }
      if (memberSet.size >= 100) break;
    }

    const nowIso = new Date().toISOString();
    const room: MessengerRoomRecord = {
      id: `${type === 'channel' ? 'ch' : 'grp'}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      type,
      name,
      description,
      avatar,
      creatorId: authUser.id,
      creatorName,
      creatorUsername,
      memberIds: Array.from(memberSet),
      adminIds: [authUser.id],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const store = readMessengerRoomsStore();
    store.rooms.push(room);
    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(room.id);

    res.status(201).json({
      room: summarizeRoomForUser(room, authUser.id, store.messages),
    });
  });

  app.get('/api/messenger/rooms/:roomId/messages', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (room.type === 'group' && !room.memberIds.includes(authUser.id) && room.creatorId !== authUser.id) {
      res.status(403).json({ error: 'You are not a member of this group chat.' });
      return;
    }
    const messages = store.messages.filter(m => m.roomId === roomId).slice(-250);
    res.json({
      room: summarizeRoomForUser(room, authUser.id, store.messages),
      messages,
    });
  });

  app.post('/api/messenger/rooms/:roomId/messages', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }

    const isAdmin = room.creatorId === authUser.id || room.adminIds.includes(authUser.id);
    if (room.type === 'channel' && !isAdmin) {
      res.status(403).json({ error: 'Only the channel creator can broadcast messages here.' });
      return;
    }
    if (room.type === 'group' && !room.memberIds.includes(authUser.id) && !isAdmin) {
      res.status(403).json({ error: 'Join this group to send messages.' });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
    const imageUrl = sanitizeSafeMediaUrl(req.body?.imageUrl, '') || undefined;
    const audioUrl = sanitizeSafeMediaUrl(req.body?.audioUrl, '') || undefined;
    const audioDuration =
      typeof req.body?.audioDuration === 'number' && Number.isFinite(req.body.audioDuration)
        ? Math.max(0, Math.min(600, Math.round(req.body.audioDuration)))
        : undefined;
    const shortId =
      typeof req.body?.shortId === 'string' ? req.body.shortId.trim().slice(0, 80) || undefined : undefined;
    const shortUrl = sanitizeSafeHttpUrl(req.body?.shortUrl) || undefined;
    const shortCaption =
      typeof req.body?.shortCaption === 'string'
        ? req.body.shortCaption.trim().slice(0, 200) || undefined
        : undefined;
    const shortThumbUrl = sanitizeSafeMediaUrl(req.body?.shortThumbUrl, '') || undefined;

    if (!text && !imageUrl && !audioUrl && !shortUrl && !shortId) {
      res.status(400).json({ error: 'Type a message, attach a photo, record voice, or share a Short.' });
      return;
    }

    const senderName =
      typeof req.body?.senderName === 'string' && req.body.senderName.trim()
        ? req.body.senderName.trim().slice(0, 60)
        : authUser.email?.split('@')[0] || 'Member';
    const senderUsername =
      typeof req.body?.senderUsername === 'string' && req.body.senderUsername.trim()
        ? req.body.senderUsername.trim().replace(/^@+/, '').slice(0, 40)
        : 'member';
    const senderAvatar = sanitizeSafeMediaUrl(req.body?.senderAvatar, '');

    const msg: MessengerRoomMessageRecord = {
      id: `rm_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      roomId,
      senderId: authUser.id,
      senderName,
      senderUsername,
      senderAvatar,
      text,
      imageUrl,
      audioUrl,
      audioDuration,
      shortId,
      shortUrl,
      shortCaption,
      shortThumbUrl,
      reactions: {},
      createdAt: new Date().toISOString(),
    };

    store.messages.push(msg);
    if (store.messages.length > 5000) {
      store.messages = store.messages.slice(-5000);
    }
    room.updatedAt = msg.createdAt;
    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(roomId);

    res.status(201).json({ message: msg });
  });

  app.post('/api/messenger/rooms/:roomId/messages/:msgId/react', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const msgId = sanitizeRoomId(req.params.msgId);
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';

    if (emoji && !ALLOWED_ROOM_EMOJIS.has(emoji)) {
      res.status(400).json({ error: 'Unsupported reaction emoji.' });
      return;
    }

    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (room.type === 'group' && !room.memberIds.includes(authUser.id) && room.creatorId !== authUser.id) {
      res.status(403).json({ error: 'You are not a member of this group.' });
      return;
    }

    const msg = store.messages.find(m => m.id === msgId && m.roomId === roomId);
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    if (!msg.reactions || typeof msg.reactions !== 'object') msg.reactions = {};
    if (!emoji || msg.reactions[authUser.id] === emoji) {
      delete msg.reactions[authUser.id];
    } else {
      msg.reactions[authUser.id] = emoji;
    }

    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(roomId);
    res.json({ reactions: msg.reactions });
  });

  app.delete('/api/messenger/rooms/:roomId/messages/:msgId', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const msgId = sanitizeRoomId(req.params.msgId);
    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const idx = store.messages.findIndex(m => m.id === msgId && m.roomId === roomId);
    if (idx < 0) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const msg = store.messages[idx];
    const isAdmin = room.creatorId === authUser.id || room.adminIds.includes(authUser.id);
    if (msg.senderId !== authUser.id && !isAdmin) {
      res.status(403).json({ error: 'You can only delete your own messages.' });
      return;
    }
    store.messages.splice(idx, 1);
    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(roomId);
    res.json({ ok: true });
  });

  app.post('/api/messenger/rooms/:roomId/join', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (room.type === 'group' && !room.memberIds.includes(authUser.id)) {
      res.status(403).json({ error: 'Groups are invite-only. Ask a group admin to add you.' });
      return;
    }
    if (!room.memberIds.includes(authUser.id)) {
      room.memberIds.push(authUser.id);
      room.updatedAt = new Date().toISOString();
      writeMessengerRoomsStore(store);
      broadcastMessengerRoomsUpdate(roomId);
    }
    res.json({ room: summarizeRoomForUser(room, authUser.id, store.messages) });
  });

  app.post('/api/messenger/rooms/:roomId/leave', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (room.creatorId === authUser.id) {
      res.status(400).json({ error: 'Creators must delete the room instead of leaving it.' });
      return;
    }
    room.memberIds = room.memberIds.filter(id => id !== authUser.id);
    room.adminIds = room.adminIds.filter(id => id !== authUser.id);
    room.updatedAt = new Date().toISOString();
    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(roomId);
    res.json({ ok: true });
  });

  app.post('/api/messenger/rooms/:roomId/members', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const store = readMessengerRoomsStore();
    const room = store.rooms.find(r => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const isAdmin = room.creatorId === authUser.id || room.adminIds.includes(authUser.id);
    if (!isAdmin) {
      res.status(403).json({ error: 'Only group admins can add members.' });
      return;
    }
    const rawIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const set = new Set(room.memberIds);
    for (const id of rawIds) {
      const clean = String(id || '').trim().slice(0, 80);
      if (clean && /^[a-zA-Z0-9_-]+$/.test(clean)) set.add(clean);
      if (set.size >= 100) break;
    }
    room.memberIds = Array.from(set);
    room.updatedAt = new Date().toISOString();
    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(roomId);
    res.json({ room: summarizeRoomForUser(room, authUser.id, store.messages) });
  });

  app.delete('/api/messenger/rooms/:roomId', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const roomId = sanitizeRoomId(req.params.roomId);
    const store = readMessengerRoomsStore();
    const idx = store.rooms.findIndex(r => r.id === roomId);
    if (idx < 0) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (store.rooms[idx].creatorId !== authUser.id) {
      res.status(403).json({ error: 'Only the creator can delete this room.' });
      return;
    }
    store.rooms.splice(idx, 1);
    store.messages = store.messages.filter(m => m.roomId !== roomId);
    writeMessengerRoomsStore(store);
    broadcastMessengerRoomsUpdate(roomId);
    res.json({ ok: true });
  });

  // Binary Media Upload for Authenticated Users (supports large mobile phone videos without base64 bloat)
  app.post(
    '/api/shorts/upload-media',
    requireAuthenticatedUser,
    express.raw({ type: '*/*', limit: '76mb' }),
    (req: Request, res: Response) => {
      const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const spec = ALLOWED_UPLOAD_MIME_EXT[contentType];
      if (!spec) {
        res.status(400).json({ error: 'Unsupported media format. Please choose an MP4/WebM/MOV video or JPG/PNG/WEBP image.' });
        return;
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ error: 'Uploaded file was empty.' });
        return;
      }
      if (buf.length > MAX_MEDIA_UPLOAD_BYTES) {
        res.status(413).json({ error: 'File exceeds the 75MB mobile upload limit.' });
        return;
      }

      const fileId = `media_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${spec.ext}`;
      const diskPath = path.join(SHORTS_MEDIA_DIR, fileId);
      fs.writeFileSync(diskPath, buf, { mode: 0o644 });
      res.status(201).json({
        mediaUrl: `/shorts-media/${fileId}`,
        mediaType: spec.mediaType,
        bytes: buf.length,
      });
    }
  );

  // Create Post (Auto Rule: Image -> Shorts, Video < 120s -> Shorts, Video >= 120s -> Long Videos)
  app.post('/api/shorts', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const mediaType: 'image' | 'video' = req.body?.mediaType === 'video' ? 'video' : 'image';
    const mediaUrl = sanitizeSafeMediaUrl(req.body?.mediaUrl, '');
    const thumbnailUrl = sanitizeSafeMediaUrl(req.body?.thumbnailUrl, mediaType === 'image' ? mediaUrl : '/media/posters/poster_cinema_horizon.jpg');
    const rawDuration = Number(req.body?.durationSeconds ?? 0);
    const durationSeconds = mediaType === 'image' ? 0 : Math.max(1, Math.round(Number.isFinite(rawDuration) ? rawDuration : 0));
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 500) : '';
    const title = typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim().slice(0, 140)
      : caption.split('\n')[0].slice(0, 80) || 'MomiCore Original';
    const category = typeof req.body?.category === 'string' && req.body.category.trim()
      ? req.body.category.trim().slice(0, 60)
      : 'General';

    if (!mediaUrl) {
      res.status(400).json({ error: 'Valid image or video file is required.' });
      return;
    }

    // Ensure creator profile exists and stays synced
    let profile = resolveShortsProfile(authUser.id);
    if (!profile) {
      profile = {
        id: authUser.id,
        userId: authUser.id,
        username: authUser.username,
        name: (typeof req.body?.authorName === 'string' && req.body.authorName.trim().slice(0, 80)) || authUser.name,
        avatar: sanitizeSafeMediaUrl(req.body?.authorAvatar || authUser.avatar, ''),
        coverUrl: sanitizeSafeMediaUrl(req.body?.authorCover, ''),
        category,
        bio: (typeof req.body?.authorBio === 'string' && req.body.authorBio.trim().slice(0, 300)) || 'MomiCore Creator',
        isVerified: authUser.email === OWNER_EMAIL,
        updatedAt: new Date().toISOString(),
      };
      shortsStore.profiles[profile.id] = profile;
    } else if (!profile.category || profile.category === 'General') {
      profile.category = category;
    }

    const goesToLongVideos = mediaType === 'video' && durationSeconds >= 120;

    if (goesToLongVideos) {
      const longItem: LongVideoRecord = {
        id: `lv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: authUser.id,
        profileId: profile.id,
        title,
        caption: caption || title,
        category,
        videoUrl: mediaUrl,
        thumbnailUrl,
        durationSeconds,
        likesCount: 0,
        createdAt: new Date().toISOString(),
      };
      shortsStore.longVideos.unshift(longItem);
      persistShortsStore();
      res.status(201).json({
        destination: 'long_video',
        item: hydrateLongVideo(longItem),
        profile,
      });
      return;
    }

    const shortItem: ShortPostRecord = {
      id: `sh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: authUser.id,
      profileId: profile.id,
      mediaType,
      mediaUrl,
      thumbnailUrl: mediaType === 'image' ? mediaUrl : thumbnailUrl,
      caption: caption || title,
      category,
      durationSeconds,
      likesCount: 0,
      likedBy: [],
      createdAt: new Date().toISOString(),
    };
    shortsStore.shorts.unshift(shortItem);
    persistShortsStore();
    res.status(201).json({
      destination: 'short',
      item: hydrateShort(shortItem, authUser.id),
      profile,
    });
  });

  // Owner or Self Profile Edit (DP, Cover Image, Name, Category, Bio)
  app.patch('/api/shorts/profiles/:profileId', requireAuthenticatedUser, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const profileId = req.params.profileId;
    let target = resolveShortsProfile(profileId);
    const isPlatformOwner = authUser.email === OWNER_EMAIL;

    if (!target) {
      if (authUser.id !== profileId && !isPlatformOwner) {
        res.status(403).json({ error: 'Only the profile owner or MomiCore founder can edit this profile.' });
        return;
      }
      target = {
        id: profileId,
        userId: profileId,
        username: authUser.username,
        name: authUser.name,
        avatar: authUser.avatar || '',
        coverUrl: '',
        category: 'General',
        bio: 'MomiCore Creator',
        isVerified: isPlatformOwner,
        updatedAt: new Date().toISOString(),
      };
      shortsStore.profiles[target.id] = target;
    }

    if (target.userId !== authUser.id && target.id !== authUser.id && !isPlatformOwner) {
      res.status(403).json({ error: 'Only the profile owner can edit these details.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      target.name = req.body.name.trim().slice(0, 80);
    }
    if (typeof req.body?.category === 'string' && req.body.category.trim()) {
      target.category = req.body.category.trim().slice(0, 60);
    }
    if (typeof req.body?.bio === 'string') {
      target.bio = req.body.bio.trim().slice(0, 300);
    }
    if (typeof req.body?.avatar === 'string' && req.body.avatar.trim()) {
      target.avatar = sanitizeSafeMediaUrl(req.body.avatar, target.avatar);
    }
    const rawCoverUrl =
      typeof req.body?.coverUrl === 'string' && req.body.coverUrl.trim()
        ? req.body.coverUrl
        : typeof req.body?.bannerUrl === 'string' && req.body.bannerUrl.trim()
          ? req.body.bannerUrl
          : '';
    if (rawCoverUrl) {
      target.coverUrl = sanitizeSafeMediaUrl(rawCoverUrl, target.coverUrl);
    }
    target.updatedAt = new Date().toISOString();

    // Sync edits back to landing showcase user if matching
    const showcaseTarget = landingStore.showcaseUsers.find(u => u.id === target!.id || u.id === target!.userId);
    if (showcaseTarget) {
      showcaseTarget.name = target.name;
      showcaseTarget.category = target.category;
      showcaseTarget.bio = target.bio;
      showcaseTarget.avatar = target.avatar;
      showcaseTarget.defaultCover = target.coverUrl;
      landingStore.showcaseEntries = landingStore.showcaseEntries.map(entry =>
        entry.creatorId === showcaseTarget.id
          ? {
              ...entry,
              creatorName: showcaseTarget.name,
              creatorAvatar: showcaseTarget.avatar,
              niche: showcaseTarget.category,
            }
          : entry
      );
      persistLandingStore();
      broadcastLandingUpdate();
    }

    persistShortsStore();
    res.json({ profile: target });
  });

  // ---------------- OWNER UNIFIED USERS MANAGEMENT (ADD / EDIT / DELETE USERS) ----------------
  interface ManagedPlatformUser {
    id: string;
    username: string;
    name: string;
    email?: string;
    category: string;
    role: string;
    bio: string;
    avatar: string;
    coverUrl: string;
    isVerified: boolean;
    isMonetized: boolean;
    isAdmin: boolean;
    isOwner: boolean;
    isBanned: boolean;
    postsCount: number;
    source: string;
    createdAt: string;
    updatedAt: string;
  }

  function sanitizeUsernameSlug(raw: string, fallbackPrefix = 'creator'): string {
    return (
      raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 40) || `${fallbackPrefix}_${Date.now().toString(36)}`
    );
  }

  async function fetchSupabaseProfilesRest(ownerBearerToken?: string): Promise<any[]> {
    const authToken = ownerBearerToken || '';
    if (!SUPABASE_URL || !SUPABASE_KEY || !authToken) return [];
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=*&order=created_at.desc`, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (!res.ok) return [];
      const rows = await res.json();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  function buildManagedUsersList(supabaseRows: any[] = []): ManagedPlatformUser[] {
    const byId = new Map<string, ManagedPlatformUser>();

    const countPostsForUser = (id: string) =>
      shortsStore.shorts.filter(s => s.userId === id || s.profileId === id).length +
      shortsStore.longVideos.filter(v => v.userId === id || v.profileId === id).length +
      landingStore.showcaseEntries.filter(e => e.creatorId === id).length;

    for (const row of supabaseRows) {
      if (!row?.id || DEMO_PERSONA_IDS.has(String(row.id))) continue;
      const id = String(row.id);
      const uname = String(row.username || 'creator');
      const isOwnerAccount = uname.toLowerCase() === 'syali6512' || uname.toLowerCase() === OWNER_EMAIL.split('@')[0];
      byId.set(id, {
        id,
        username: uname,
        name: String(row.name || uname),
        email: typeof row.email === 'string' ? row.email : undefined,
        category: 'General',
        role: row.is_admin ? 'Administrator' : 'Creator',
        bio: String(row.bio || 'MomiCore Creator ✨'),
        avatar: sanitizeSafeMediaUrl(row.avatar, ''),
        coverUrl: sanitizeSafeMediaUrl(row.banner_url, ''),
        isVerified: Boolean(row.is_verified || row.is_admin),
        isMonetized: Boolean(row.is_verified || row.is_admin),
        isAdmin: Boolean(row.is_admin),
        isOwner: isOwnerAccount,
        isBanned: Boolean(row.is_banned),
        postsCount: countPostsForUser(id),
        source: 'supabase',
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.created_at || new Date().toISOString()),
      });
    }

    for (const u of landingStore.showcaseUsers) {
      if (DEMO_PERSONA_IDS.has(u.id)) continue;
      const existing = byId.get(u.id);
      byId.set(u.id, {
        id: u.id,
        username: u.username,
        name: u.name,
        email: existing?.email,
        category: u.category || existing?.category || 'General',
        role: u.role || existing?.role || 'Original Creator',
        bio: u.bio || existing?.bio || '',
        avatar: sanitizeSafeMediaUrl(u.avatar, existing?.avatar || ''),
        coverUrl: sanitizeSafeMediaUrl(u.defaultCover, existing?.coverUrl || ''),
        isVerified: u.isVerified,
        isMonetized: u.isMonetized,
        isAdmin: existing?.isAdmin || false,
        isOwner: existing?.isOwner || u.username.toLowerCase() === 'syali6512',
        isBanned: Boolean(u.isBanned ?? existing?.isBanned),
        postsCount: countPostsForUser(u.id),
        source: existing ? 'supabase+managed' : 'managed',
        createdAt: u.createdAt || existing?.createdAt || new Date().toISOString(),
        updatedAt: u.createdAt || existing?.updatedAt || new Date().toISOString(),
      });
    }

    for (const p of Object.values(shortsStore.profiles)) {
      if (DEMO_PERSONA_IDS.has(p.id)) continue;
      const existing = byId.get(p.id);
      const isOwnerAccount =
        existing?.isOwner || p.username.toLowerCase() === 'syali6512' || p.username.toLowerCase() === OWNER_EMAIL.split('@')[0];
      byId.set(p.id, {
        id: p.id,
        username: p.username || existing?.username || 'creator',
        name: p.name || existing?.name || 'MomiCore Creator',
        email: existing?.email,
        category: p.category || existing?.category || 'General',
        role: existing?.role || (isOwnerAccount ? 'Founder & Owner' : 'Creator'),
        bio: p.bio ?? existing?.bio ?? '',
        avatar: sanitizeSafeMediaUrl(p.avatar, existing?.avatar || ''),
        coverUrl: sanitizeSafeMediaUrl(p.coverUrl, existing?.coverUrl || ''),
        isVerified: Boolean(p.isVerified || existing?.isVerified),
        isMonetized: existing ? existing.isMonetized : Boolean(p.isVerified),
        isAdmin: existing?.isAdmin || isOwnerAccount,
        isOwner: isOwnerAccount,
        isBanned: Boolean(p.isBanned ?? existing?.isBanned),
        postsCount: countPostsForUser(p.id),
        source: existing ? existing.source : 'platform',
        createdAt: existing?.createdAt || p.updatedAt || new Date().toISOString(),
        updatedAt: p.updatedAt || existing?.updatedAt || new Date().toISOString(),
      });
    }

    return Array.from(byId.values()).sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
    });
  }

  app.get('/api/owner/users', requireOwner, async (req: Request, res: Response) => {
    const authHeader = String(req.headers.authorization || '');
    const token = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1]?.trim() || '';
    const supabaseRows = await fetchSupabaseProfilesRest(token);
    const users = buildManagedUsersList(supabaseRows);
    res.json({ users });
  });

  app.post('/api/owner/users', requireOwner, async (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim().slice(0, 80)
        : 'General';
    const role =
      typeof req.body?.role === 'string' && req.body.role.trim()
        ? req.body.role.trim().slice(0, 80)
        : 'Original Creator';
    const bio =
      typeof req.body?.bio === 'string' && req.body.bio.trim()
        ? req.body.bio.trim().slice(0, 300)
        : `MomiCore Creator · ${category}`;
    const avatar = sanitizeSafeMediaUrl(req.body?.avatar, '');
    const coverUrl = sanitizeSafeMediaUrl(req.body?.coverUrl || req.body?.defaultCover, '');
    const isVerified = typeof req.body?.isVerified === 'boolean' ? req.body.isVerified : true;
    const isMonetized = typeof req.body?.isMonetized === 'boolean' ? req.body.isMonetized : isVerified;

    if (!name) {
      res.status(400).json({ error: 'User name is required.' });
      return;
    }
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (rawEmail && !rawPassword) {
      res.status(400).json({ error: 'Password is required when creating a user with an email address.' });
      return;
    }
    if (rawPassword && rawPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    let cleanUsername = sanitizeUsernameSlug(rawUsername || (rawEmail ? rawEmail.split('@')[0] : name));
    let createdId: string = crypto.randomUUID();
    const ownerAuthHeader = String(req.headers.authorization || '');
    const ownerToken = /^Bearer\s+(.+)$/i.exec(ownerAuthHeader)?.[1]?.trim() || '';

    if (rawEmail && (!SUPABASE_URL || !SUPABASE_KEY)) {
      res.status(400).json({
        error: 'Supabase is not configured. Configure SUPABASE_URL and SUPABASE_ANON_KEY.',
      });
      return;
    }

    // Create user with SUPABASE_URL + SUPABASE_ANON_KEY and auto-confirm via profiles table (no Service Key)
    if (rawEmail && SUPABASE_URL && SUPABASE_KEY) {
      try {
        const signupRes = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: rawEmail,
            password: rawPassword,
            data: {
              name,
              display_name: name,
              full_name: name,
              username: cleanUsername,
              avatar,
            },
          }),
        });
        const signupPayload = (await signupRes.json().catch(() => null)) as any;
        const signupUser = signupPayload?.user || signupPayload;
        const signedUpId = typeof signupUser?.id === 'string' ? signupUser.id : '';
        const errMsg = String(
          signupPayload?.msg ||
            signupPayload?.message ||
            signupPayload?.error_description ||
            ''
        ).toLowerCase();
        const emptyIdentities =
          Array.isArray(signupUser?.identities) && signupUser.identities.length === 0;
        const alreadyExists =
          emptyIdentities ||
          (!signupRes.ok &&
            (signupRes.status === 422 ||
              errMsg.includes('already') ||
              errMsg.includes('exists') ||
              errMsg.includes('registered')));

        if (!signupRes.ok && !alreadyExists) {
          res.status(400).json({
            error:
              signupPayload?.msg ||
              signupPayload?.message ||
              signupPayload?.error_description ||
              'Could not create Supabase Auth user.',
          });
          return;
        }

        // Auto-confirm via public.profiles (RPC + trigger syncs auth.users.email_confirmed_at using only Anon Key + Owner JWT)
        const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_provision_user_profile`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${ownerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            p_user_id: signedUpId && !emptyIdentities ? signedUpId : null,
            p_email: rawEmail,
            p_username: cleanUsername,
            p_name: name,
            p_avatar: avatar,
            p_bio: bio,
            p_banner_url: coverUrl,
            p_is_verified: isVerified,
            p_password: rawPassword,
            p_reset_password_if_exists: alreadyExists,
          }),
        });

        if (rpcRes.ok) {
          const rpcRows = (await rpcRes.json().catch(() => null)) as any;
          const provisioned = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
          if (provisioned?.id) {
            createdId = String(provisioned.id);
          } else if (signedUpId) {
            createdId = signedUpId;
          }
          if (provisioned?.username) {
            cleanUsername = String(provisioned.username);
          }
        } else {
          const rpcErr = (await rpcRes.json().catch(() => null)) as any;
          const rpcCode = String(rpcErr?.code || '');
          const rpcMsg = String(rpcErr?.message || rpcErr?.details || '');
          const missingRpc =
            rpcCode === 'PGRST202' ||
            rpcCode === '42883' ||
            /admin_provision_user_profile|could not find the function/i.test(rpcMsg);

          if (missingRpc && signedUpId && !emptyIdentities) {
            const directRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
              method: 'POST',
              headers: {
                apikey: SUPABASE_KEY,
                Authorization: `Bearer ${ownerToken}`,
                'Content-Type': 'application/json',
                Prefer: 'resolution=merge-duplicates,return=representation',
              },
              body: JSON.stringify({
                id: signedUpId,
                email: rawEmail,
                username: cleanUsername,
                name,
                avatar,
                bio,
                banner_url: coverUrl,
                is_verified: isVerified,
                is_confirmed: true,
              }),
            });
            if (!directRes.ok) {
              const dErr = (await directRes.json().catch(() => null)) as any;
              res.status(400).json({
                error:
                  dErr?.message ||
                  'Run Section 18 of supabase_schema.sql in Supabase SQL Editor to enable profile-based auto-confirmation.',
              });
              return;
            }
            createdId = signedUpId;
          } else {
            res.status(400).json({
              error:
                rpcMsg ||
                'Run Section 18 of supabase_schema.sql in Supabase SQL Editor to auto-confirm admin-created users via profiles.',
            });
            return;
          }
        }
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'Failed to provision user in Supabase.' });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    shortsStore.profiles[createdId] = {
      id: createdId,
      userId: createdId,
      username: cleanUsername,
      name,
      avatar,
      coverUrl,
      category,
      bio,
      isVerified,
      updatedAt: nowIso,
    };
    persistShortsStore();

    const showcaseRecord: ShowcaseUserRecord = {
      id: createdId,
      username: cleanUsername,
      name,
      avatar,
      role,
      category,
      bio,
      defaultCover: coverUrl,
      sampleTitle:
        typeof req.body?.initialPostTitle === 'string' && req.body.initialPostTitle.trim()
          ? req.body.initialPostTitle.trim().slice(0, 140)
          : `${name} — ${category}`,
      sampleContent: bio,
      isVerified,
      isMonetized,
      createdAt: nowIso,
    };
    landingStore.showcaseUsers.unshift(showcaseRecord);

    if (req.body?.syncToDirectory) {
      const existsInDir = landingStore.creatorDirectory.some(
        d => d.creator.trim().toLowerCase() === name.toLowerCase()
      );
      if (!existsInDir) {
        landingStore.creatorDirectory.unshift({
          id: `dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          creator: name,
          status: isVerified ? 'Verified Partner' : 'Pending Review',
          monetized: isMonetized ? 'Monetized' : 'Pending Approval',
          createdAt: nowIso,
        });
      }
    }

    let createdPost: ShowcaseEntryRecord | null = null;
    const initialPostTitle = typeof req.body?.initialPostTitle === 'string' ? req.body.initialPostTitle.trim().slice(0, 140) : '';
    const initialPostImage = sanitizeSafeMediaUrl(req.body?.initialPostImage, '');
    if (initialPostTitle && initialPostImage) {
      createdPost = {
        id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        creatorId: createdId,
        creatorName: name,
        creatorUsername: cleanUsername,
        creatorAvatar: avatar,
        niche: category,
        title: initialPostTitle,
        description:
          typeof req.body?.initialPostDescription === 'string'
            ? req.body.initialPostDescription.trim().slice(0, 500)
            : bio,
        imageUrl: initialPostImage,
        videoLink: sanitizeSafeHttpUrl(req.body?.initialPostVideoLink),
        createdAt: nowIso,
      };
      landingStore.showcaseEntries.unshift(createdPost);
    }

    persistLandingStore();
    broadcastLandingUpdate();

    const userSummary: ManagedPlatformUser = {
      id: createdId,
      username: cleanUsername,
      name,
      email: rawEmail || undefined,
      category,
      role,
      bio,
      avatar,
      coverUrl,
      isVerified,
      isMonetized,
      isAdmin: false,
      isOwner: false,
      isBanned: false,
      postsCount: createdPost ? 1 : 0,
      source: rawEmail && SUPABASE_URL && SUPABASE_KEY ? 'supabase+managed' : 'platform',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    res.status(201).json({ user: userSummary, post: createdPost });
  });

  app.patch('/api/owner/users/:id', requireOwner, async (req: Request, res: Response) => {
    const userId = String(req.params.id || '').trim();
    if (!userId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    const ownerToken = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1]?.trim() || '';
    const nowIso = new Date().toISOString();

    let shortsTarget = resolveShortsProfile(userId);
    const showcaseTarget = landingStore.showcaseUsers.find(u => u.id === userId);

    const nextName = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 80)
      : shortsTarget?.name || showcaseTarget?.name || 'MomiCore Creator';
    const nextUsername = typeof req.body?.username === 'string' && req.body.username.trim()
      ? sanitizeUsernameSlug(req.body.username)
      : shortsTarget?.username || showcaseTarget?.username || sanitizeUsernameSlug(nextName);
    const nextCategory = typeof req.body?.category === 'string' && req.body.category.trim()
      ? req.body.category.trim().slice(0, 80)
      : shortsTarget?.category || showcaseTarget?.category || 'General';
    const nextRole = typeof req.body?.role === 'string' && req.body.role.trim()
      ? req.body.role.trim().slice(0, 80)
      : showcaseTarget?.role || 'Creator';
    const nextBio = typeof req.body?.bio === 'string'
      ? req.body.bio.trim().slice(0, 300)
      : shortsTarget?.bio ?? showcaseTarget?.bio ?? '';
    const rawAvatar = typeof req.body?.avatar === 'string' ? req.body.avatar.trim() : '';
    const nextAvatar = rawAvatar
      ? sanitizeSafeMediaUrl(rawAvatar, shortsTarget?.avatar || showcaseTarget?.avatar || '')
      : shortsTarget?.avatar || showcaseTarget?.avatar || '';
    const rawCover = typeof req.body?.coverUrl === 'string' && req.body.coverUrl.trim()
      ? req.body.coverUrl.trim()
      : typeof req.body?.defaultCover === 'string' && req.body.defaultCover.trim()
        ? req.body.defaultCover.trim()
        : '';
    const nextCover = rawCover
      ? sanitizeSafeMediaUrl(rawCover, shortsTarget?.coverUrl || showcaseTarget?.defaultCover || '')
      : shortsTarget?.coverUrl || showcaseTarget?.defaultCover || '';
    const nextVerified = typeof req.body?.isVerified === 'boolean'
      ? req.body.isVerified
      : shortsTarget?.isVerified ?? showcaseTarget?.isVerified ?? false;
    const nextMonetized = typeof req.body?.isMonetized === 'boolean'
      ? req.body.isMonetized
      : showcaseTarget?.isMonetized ?? nextVerified;
    const nextBanned = typeof req.body?.isBanned === 'boolean'
      ? req.body.isBanned
      : shortsTarget?.isBanned ?? showcaseTarget?.isBanned ?? false;

    if (!shortsTarget) {
      shortsTarget = {
        id: userId,
        userId,
        username: nextUsername,
        name: nextName,
        avatar: nextAvatar,
        coverUrl: nextCover,
        category: nextCategory,
        bio: nextBio,
        isVerified: nextVerified,
        isBanned: nextBanned,
        updatedAt: nowIso,
      };
      shortsStore.profiles[userId] = shortsTarget;
    } else {
      shortsTarget.name = nextName;
      shortsTarget.username = nextUsername;
      shortsTarget.category = nextCategory;
      shortsTarget.bio = nextBio;
      shortsTarget.avatar = nextAvatar;
      shortsTarget.coverUrl = nextCover;
      shortsTarget.isVerified = nextVerified;
      shortsTarget.isBanned = nextBanned;
      shortsTarget.updatedAt = nowIso;
    }
    persistShortsStore();

    if (showcaseTarget) {
      showcaseTarget.name = nextName;
      showcaseTarget.username = nextUsername;
      showcaseTarget.category = nextCategory;
      showcaseTarget.role = nextRole;
      showcaseTarget.bio = nextBio;
      showcaseTarget.avatar = nextAvatar;
      showcaseTarget.defaultCover = nextCover;
      showcaseTarget.isVerified = nextVerified;
      showcaseTarget.isMonetized = nextMonetized;
      showcaseTarget.isBanned = nextBanned;
    }
    landingStore.showcaseEntries = landingStore.showcaseEntries.map(entry =>
      entry.creatorId === userId
        ? {
            ...entry,
            creatorName: nextName,
            creatorUsername: nextUsername,
            creatorAvatar: nextAvatar,
            niche: nextCategory,
          }
        : entry
    );
    persistLandingStore();
    broadcastLandingUpdate();

    // Best-effort sync to Supabase public.profiles if row exists & UUID-formatted
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (isUuid && SUPABASE_URL && SUPABASE_KEY && ownerToken) {
      await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${ownerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: nextName,
          username: nextUsername,
          bio: nextBio,
          avatar: nextAvatar,
          banner_url: nextCover,
          is_verified: nextVerified,
          is_banned: nextBanned,
        }),
      }).catch(() => null);
    }

    const updatedUser: ManagedPlatformUser = {
      id: userId,
      username: nextUsername,
      name: nextName,
      category: nextCategory,
      role: nextRole,
      bio: nextBio,
      avatar: nextAvatar,
      coverUrl: nextCover,
      isVerified: nextVerified,
      isMonetized: nextMonetized,
      isAdmin: false,
      isOwner: nextUsername.toLowerCase() === 'syali6512',
      isBanned: nextBanned,
      postsCount:
        shortsStore.shorts.filter(s => s.userId === userId || s.profileId === userId).length +
        shortsStore.longVideos.filter(v => v.userId === userId || v.profileId === userId).length +
        landingStore.showcaseEntries.filter(e => e.creatorId === userId).length,
      source: 'platform',
      createdAt: showcaseTarget?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    res.json({ user: updatedUser });
  });

  app.delete('/api/owner/users/:id', requireOwner, async (req: Request, res: Response) => {
    const userId = String(req.params.id || '').trim();
    if (!userId) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    const ownerToken = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1]?.trim() || '';
    const currentOwner = ownerToken ? await verifySupabaseUser(ownerToken) : null;
    const shortsTarget = resolveShortsProfile(userId);
    const showcaseTarget = landingStore.showcaseUsers.find(u => u.id === userId);
    const targetName = shortsTarget?.name || showcaseTarget?.name || '';
    const targetUsername = (shortsTarget?.username || showcaseTarget?.username || '').toLowerCase();

    if (
      (currentOwner && currentOwner.id === userId) ||
      targetUsername === 'syali6512' ||
      targetUsername === OWNER_EMAIL.split('@')[0]
    ) {
      res.status(403).json({ error: 'Cannot delete the platform owner account.' });
      return;
    }

    // Remove from shortsStore.profiles
    for (const [key, prof] of Object.entries(shortsStore.profiles)) {
      if (key === userId || prof.id === userId || prof.userId === userId) {
        delete shortsStore.profiles[key];
      }
    }

    const cascadePosts = req.query.cascadePosts !== 'false';
    if (cascadePosts) {
      shortsStore.shorts = shortsStore.shorts.filter(s => s.userId !== userId && s.profileId !== userId);
      shortsStore.longVideos = shortsStore.longVideos.filter(v => v.userId !== userId && v.profileId !== userId);
      landingStore.showcaseEntries = landingStore.showcaseEntries.filter(e => e.creatorId !== userId);
    }
    persistShortsStore();

    landingStore.showcaseUsers = landingStore.showcaseUsers.filter(u => u.id !== userId);
    if (targetName) {
      landingStore.creatorDirectory = landingStore.creatorDirectory.filter(
        d => d.creator.trim().toLowerCase() !== targetName.trim().toLowerCase()
      );
    }
    persistLandingStore();
    broadcastLandingUpdate();

    // Best-effort remove from Supabase public.profiles if UUID-formatted (using Anon Key + Owner JWT)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (isUuid && SUPABASE_URL && SUPABASE_KEY && ownerToken) {
      await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${ownerToken}`,
        },
      }).catch(() => null);
    }

    res.json({ ok: true, deletedId: userId });
  });

  // ---------------- HOME POST SLIDES (1-6) ----------------
  interface SlideRecord {
    id: string;
    slideNumber: number;
    title: string;
    smallText: string;
    imageUrl: string;
    createdAt: string;
    updatedAt: string;
  }

  const SLIDES_STORE_PATH = path.join(DATA_DIR, 'slides_store.json');
  const SLIDES_MEDIA_DIR = path.resolve(DATA_DIR, 'slides_media');
  fs.mkdirSync(SLIDES_MEDIA_DIR, { recursive: true });
  app.use('/slides-media', express.static(SLIDES_MEDIA_DIR, { maxAge: '7d' }));

  const ALLOWED_SLIDE_IMAGE_MIME_EXT: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };

  function loadSlidesStore(): SlideRecord[] {
    try {
      if (fs.existsSync(SLIDES_STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(SLIDES_STORE_PATH, 'utf8'));
        const list = Array.isArray(parsed?.slides) ? parsed.slides : [];
        return list
          .filter((s: SlideRecord) => s && Number.isInteger(s.slideNumber) && s.slideNumber >= 1 && s.slideNumber <= 6 && s.imageUrl)
          .sort((a: SlideRecord, b: SlideRecord) => a.slideNumber - b.slideNumber);
      }
    } catch {
      // Fallback to empty slides
    }
    return [];
  }

  let slidesStore: SlideRecord[] = loadSlidesStore();

  function persistSlidesStore(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${SLIDES_STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ slides: slidesStore }, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, SLIDES_STORE_PATH);
    } catch {
      // Ignore write error in restricted FS
    }
  }

  // Public: Read published slides for home page slideshow (sorted 1..6)
  app.get('/api/slides', (_req: Request, res: Response) => {
    const sorted = [...slidesStore].sort((a, b) => a.slideNumber - b.slideNumber);
    res.json({ slides: sorted });
  });

  // Owner-only: Read slides for /admin/slides
  app.get('/api/admin/slides', requireOwner, (_req: Request, res: Response) => {
    const sorted = [...slidesStore].sort((a, b) => a.slideNumber - b.slideNumber);
    res.json({ slides: sorted });
  });

  // Owner-only: Upload slide image cleanly
  app.post(
    '/api/admin/slides/upload',
    requireOwner,
    express.raw({ type: '*/*', limit: '20mb' }),
    (req: Request, res: Response) => {
      const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const ext = ALLOWED_SLIDE_IMAGE_MIME_EXT[contentType];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported image format. Please upload JPG, PNG, WEBP, or GIF.' });
        return;
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ error: 'Uploaded image file was empty.' });
        return;
      }
      if (buf.length > 20 * 1024 * 1024) {
        res.status(413).json({ error: 'Image exceeds the 20MB upload limit.' });
        return;
      }

      const fileName = `slide_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const diskPath = path.resolve(SLIDES_MEDIA_DIR, fileName);
      if (!diskPath.startsWith(SLIDES_MEDIA_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(diskPath, buf, { mode: 0o644 });
      res.status(201).json({
        imageUrl: `/slides-media/${fileName}`,
        bytes: buf.length,
      });
    }
  );

  // Owner-only: Publish or update a slide slot (1..6)
  app.post('/api/admin/slides', requireOwner, (req: Request, res: Response) => {
    const slideNumber = Number(req.body?.slideNumber);
    if (!Number.isInteger(slideNumber) || slideNumber < 1 || slideNumber > 6) {
      res.status(400).json({ error: 'Slide number must be 1, 2, 3, 4, 5, or 6.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    if (!title) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }

    const smallText = typeof req.body?.smallText === 'string' ? req.body.smallText.trim().slice(0, 280) : '';
    const imageUrl = sanitizeSafeMediaUrl(req.body?.imageUrl, '');
    if (!imageUrl) {
      res.status(400).json({ error: 'Please upload a valid slide image.' });
      return;
    }

    const now = new Date().toISOString();
    const existing = slidesStore.find(s => s.slideNumber === slideNumber);
    const record: SlideRecord = {
      id: existing?.id || `slide_${slideNumber}`,
      slideNumber,
      title,
      smallText,
      imageUrl,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    slidesStore = [...slidesStore.filter(s => s.slideNumber !== slideNumber), record].sort(
      (a, b) => a.slideNumber - b.slideNumber
    );
    persistSlidesStore();

    res.status(existing ? 200 : 201).json({ slide: record, slides: slidesStore });
  });

  // Owner-only: Delete a slide by slide number (1..6)
  app.delete('/api/admin/slides/:slideNumber', requireOwner, (req: Request, res: Response) => {
    const slideNumber = Number(req.params.slideNumber);
    if (!Number.isInteger(slideNumber) || slideNumber < 1 || slideNumber > 6) {
      res.status(400).json({ error: 'Invalid slide number.' });
      return;
    }

    const exists = slidesStore.some(s => s.slideNumber === slideNumber);
    if (!exists) {
      res.status(404).json({ error: 'Slide not found.' });
      return;
    }

    slidesStore = slidesStore.filter(s => s.slideNumber !== slideNumber);
    persistSlidesStore();
    res.json({ ok: true, slides: slidesStore });
  });

  // ---------------- WHATSAPP ONE-TIME PASSWORD AUTH ----------------
  interface WhatsAppOtpRecord {
    hashHex: string;
    expiresAt: number;
    lastSentAt: number;
    attempts: number;
  }

  const waRateMap = new Map<string, number[]>();

  function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (waRateMap.get(bucketKey) || []).filter(ts => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      waRateMap.set(bucketKey, recent);
      return false;
    }
    recent.push(now);
    waRateMap.set(bucketKey, recent);
    return true;
  }

  async function getWaOtpRecord(phone: string): Promise<WhatsAppOtpRecord | null> {
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_otp_codes?phone_e164=eq.${encodeURIComponent(phone)}&select=otp_hash,expires_at,last_sent_at,attempts&limit=1`,
      { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } }
    );
    if (!response.ok) throw new Error('Could not read WhatsApp verification record.');
    const rows = await response.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    return {
      hashHex: String(row.otp_hash || ''),
      expiresAt: new Date(row.expires_at).getTime(),
      lastSentAt: new Date(row.last_sent_at).getTime(),
      attempts: Number(row.attempts || 0),
    };
  }

  async function saveWaOtpRecord(phone: string, record: WhatsAppOtpRecord): Promise<void> {
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const response = await fetch(`${SUPABASE_URL}/rest/v1/whatsapp_otp_codes?on_conflict=phone_e164`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        phone_e164: phone,
        otp_hash: record.hashHex,
        expires_at: new Date(record.expiresAt).toISOString(),
        last_sent_at: new Date(record.lastSentAt).toISOString(),
        attempts: record.attempts,
      }),
    });
    if (!response.ok) throw new Error('Could not save WhatsApp verification record.');
  }

  async function deleteWaOtpRecord(phone: string): Promise<void> {
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/whatsapp_otp_codes?phone_e164=eq.${encodeURIComponent(phone)}`,
      {
        method: 'DELETE',
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
      }
    );
    if (!response.ok) throw new Error('Could not clear WhatsApp verification record.');
  }

  function hashWaOtp(phone: string, code: string): string {
    const stableSecret = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    return crypto.createHmac('sha256', stableSecret).update(`${phone}:${code}`).digest('hex');
  }

  function maskPhone(phone: string): string {
    if (phone.length <= 6) return phone;
    return `${phone.slice(0, 4)}••••${phone.slice(-3)}`;
  }

  function getClientIp(req: Request): string {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return forwarded || req.ip || 'unknown';
  }

  async function sendWhatsAppMessage(toPhone: string, otpCode: string): Promise<{ ok: boolean; error?: string }> {
    const messageBody = `Your MomiCore login password is: ${otpCode}. It expires in 10 minutes. Do not share this code.`;

    const metaToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const metaPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    if (metaToken && metaPhoneId) {
      try {
        const cleanTo = toPhone.replace(/^\+/, '');
        const metaRes = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(metaPhoneId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${metaToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: cleanTo,
              type: 'template',
              template: {
                name: (process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'momicore_login_otp').trim(),
                language: { code: (process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE || 'en_US').trim() },
                components: [
                  { type: 'body', parameters: [{ type: 'text', text: otpCode }] },
                  {
                    type: 'button',
                    sub_type: 'otp',
                    index: '0',
                    parameters: [{ type: 'action', action: { otp: otpCode } }],
                  },
                ],
              },
            }),
          }
        );
        if (!metaRes.ok) {
          const errBody = await metaRes.json().catch(() => null) as any;
          return {
            ok: false,
            error: errBody?.error?.message || 'WhatsApp Cloud API rejected the delivery request.',
          };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not reach the Meta WhatsApp Cloud API.' };
      }
    }

    const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
    const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
    const twilioFrom = (process.env.TWILIO_WHATSAPP_FROM || '').trim();
    if (twilioSid && twilioToken && twilioFrom) {
      try {
        const fromNormalized = twilioFrom.startsWith('whatsapp:') ? twilioFrom : `whatsapp:${twilioFrom}`;
        const form = new URLSearchParams({
          From: fromNormalized,
          To: `whatsapp:${toPhone}`,
          Body: messageBody,
        });
        const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
          }
        );
        if (!twRes.ok) {
          const errBody = await twRes.json().catch(() => null) as any;
          return {
            ok: false,
            error: errBody?.message || 'Twilio WhatsApp API rejected the delivery request.',
          };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not reach Twilio WhatsApp API.' };
      }
    }

    return {
      ok: false,
      error:
        'WhatsApp message delivery is not configured yet on the server. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID (or Twilio WhatsApp variables) in Settings → Secrets, or log in with Google / Gmail.',
    };
  }

  app.post('/api/auth/whatsapp/send-code', async (req: Request, res: Response) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const phone = rawPhone.replace(/[\s\-()]/g, '');
    if (!/^\+[1-9]\d{6,14}$/.test(phone)) {
      res.status(400).json({ error: 'Please enter a valid WhatsApp number with country code.' });
      return;
    }

    const ip = getClientIp(req);
    if (!checkRateLimit(`wa_send_phone:${phone}`, 3, 60 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many WhatsApp code requests for this number. Please try again later.' });
      return;
    }
    if (!checkRateLimit(`wa_send_ip:${ip}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many code requests. Please wait a few minutes and try again.' });
      return;
    }

    if (!(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) {
      res.status(503).json({ error: 'WhatsApp signup needs the Supabase service-role secret configured on the server before codes can be issued.' });
      return;
    }

    let existing: WhatsAppOtpRecord | null = null;
    try { existing = await getWaOtpRecord(phone); } catch {
      res.status(503).json({ error: 'WhatsApp verification storage is not ready. Apply the WhatsApp SQL setup file in Supabase.' });
      return;
    }
    const now = Date.now();
    if (existing && now - existing.lastSentAt < 60_000) {
      const waitSec = Math.ceil((60_000 - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting a new WhatsApp password.` });
      return;
    }

    const code = String(crypto.randomInt(100000, 1_000_000));
    const delivery = await sendWhatsAppMessage(phone, code);
    if (!delivery.ok) {
      res.status(503).json({ error: delivery.error });
      return;
    }

    try {
      await saveWaOtpRecord(phone, {
        hashHex: hashWaOtp(phone, code),
        expiresAt: now + 10 * 60 * 1000,
        lastSentAt: now,
        attempts: 0,
      });
    } catch {
      res.status(503).json({ error: 'The WhatsApp code was sent, but verification storage failed. Please contact support before requesting another code.' });
      return;
    }

    res.json({
      sent: true,
      maskedPhone: maskPhone(phone),
      expiresInSeconds: 600,
    });
  });

  app.post('/api/auth/whatsapp/verify-code', async (req: Request, res: Response) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const phone = rawPhone.replace(/[\s\-()]/g, '');
    const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '') : '';
    const creatorName = typeof req.body?.creatorName === 'string' ? req.body.creatorName.trim().slice(0, 80) : '';
    const studioName = typeof req.body?.studioName === 'string' ? req.body.studioName.trim().slice(0, 80) : '';
    const mode = req.body?.mode === 'signin' ? 'signin' : 'signup';
    if (mode === 'signup' && (!creatorName || !studioName)) {
      res.status(400).json({ error: 'Your name and Studio name are required to create a MomiCore account.' });
      return;
    }
    if (!/^\+[1-9]\d{6,14}$/.test(phone) || code.length !== 6) {
      res.status(400).json({ error: 'Enter a valid WhatsApp number and 6-digit password.' });
      return;
    }

    const ip = getClientIp(req);
    if (!checkRateLimit(`wa_verify_ip:${ip}`, 20, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many verification attempts. Please wait and try again.' });
      return;
    }

    let record: WhatsAppOtpRecord | null = null;
    try { record = await getWaOtpRecord(phone); } catch {
      res.status(503).json({ error: 'WhatsApp verification storage is unavailable. Please try again shortly.' });
      return;
    }
    if (!record || Date.now() > record.expiresAt) {
      await deleteWaOtpRecord(phone).catch(() => undefined);
      res.status(400).json({ error: 'WhatsApp password expired or not found. Request a new code.' });
      return;
    }

    if (record.attempts >= 5) {
      await deleteWaOtpRecord(phone).catch(() => undefined);
      res.status(429).json({ error: 'Too many incorrect attempts. Please request a new WhatsApp password.' });
      return;
    }

    const expectedBuf = Buffer.from(record.hashHex, 'hex');
    const actualBuf = Buffer.from(hashWaOtp(phone, code), 'hex');
    const match = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
    if (!match) {
      record.attempts += 1;
      try {
        await saveWaOtpRecord(phone, record);
      } catch {
        res.status(503).json({ error: 'Could not update verification attempts. Please request a new code.' });
        return;
      }
      res.status(400).json({ error: 'Incorrect WhatsApp password. Please check and try again.' });
      return;
    }

    try {
      await deleteWaOtpRecord(phone);
    } catch {
      res.status(503).json({ error: 'Could not safely complete verification. Please request a new code.' });
      return;
    }

    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!SUPABASE_URL || !SUPABASE_KEY || !serviceRoleKey) {
      res.status(503).json({
        error:
          'WhatsApp password verified, but SUPABASE_SERVICE_ROLE_KEY is required on the server to finish creating your sign-in session. Add it in Settings → Secrets or sign in with Google / Gmail.',
      });
      return;
    }

    try {
      const phoneDigest = crypto.createHash('sha256').update(phone).digest('hex').slice(0, 20);
      const syntheticEmail = `wa_${phoneDigest}@whatsapp.momicore.local`;
      const ephemeralPassword = crypto.randomBytes(24).toString('base64url');
      const fallbackName = creatorName || `WA ${phone.slice(-4)}`;
      const fallbackStudioName = studioName || fallbackName;
      const fallbackUsername = `wa_${phoneDigest.slice(0, 10)}`;

      const adminHeaders = {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      };

      let userId = '';
      for (let page = 1; page <= 10 && !userId; page++) {
        const listRes = await fetch(
          `${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=100`,
          { headers: adminHeaders }
        );
        if (!listRes.ok) break;
        const listData = await listRes.json().catch(() => null) as any;
        const usersArr = Array.isArray(listData?.users) ? listData.users : [];
        if (usersArr.length === 0) break;
        const existingUser = usersArr.find(
          (u: any) => String(u?.email || '').toLowerCase() === syntheticEmail
        );
        if (existingUser?.id) {
          userId = String(existingUser.id);
          break;
        }
        if (usersArr.length < 100) break;
      }

      if (!userId && mode === 'signin') {
        res.status(404).json({ error: 'No MomiCore account is linked to this WhatsApp number. Choose Sign Up first.' });
        return;
      }

      if (!userId) {
        const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            email: syntheticEmail,
            password: ephemeralPassword,
            email_confirm: true,
            user_metadata: {
              name: fallbackName,
              full_name: fallbackName,
              studio_name: fallbackStudioName,
              username: fallbackUsername,
              phone_masked: maskPhone(phone),
              auth_channel: 'whatsapp',
            },
          }),
        });
        if (createRes.ok) {
          const created = await createRes.json().catch(() => null) as any;
          userId = String(created?.id || '');
        }
      } else {
        const updateRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
          method: 'PUT',
          headers: adminHeaders,
          body: JSON.stringify({
            password: ephemeralPassword,
            email_confirm: true,
            ...(mode === 'signup' ? {
              user_metadata: {
                name: fallbackName,
                full_name: fallbackName,
                studio_name: fallbackStudioName,
                username: fallbackUsername,
                phone_masked: maskPhone(phone),
                auth_channel: 'whatsapp',
              },
            } : {}),
          }),
        });
        if (!updateRes.ok) {
          res.status(500).json({ error: 'Could not refresh the WhatsApp account session.' });
          return;
        }
      }

      if (!userId) {
        res.status(500).json({ error: 'Could not provision WhatsApp creator account in Supabase.' });
        return;
      }

      if (mode === 'signup') {
        await fetch(`${SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
          method: 'POST',
          headers: { ...adminHeaders, Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            id: userId,
            email: syntheticEmail,
            username: fallbackUsername,
            name: fallbackName,
            is_confirmed: true,
          }),
        });

        const studioRes = await fetch(`${SUPABASE_URL}/rest/v1/studios?on_conflict=user_id`, {
          method: 'POST',
          headers: { ...adminHeaders, Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            user_id: userId,
            name: fallbackStudioName,
            username: fallbackUsername,
            avatar: '',
            cover_url: '',
            bio: '',
            is_verified: false,
          }),
        });
        if (!studioRes.ok) {
          await fetch(`${SUPABASE_URL}/rest/v1/studios`, {
            method: 'POST',
            headers: adminHeaders,
            body: JSON.stringify({ user_id: userId, name: fallbackStudioName, handle: fallbackUsername, is_verified: false }),
          }).catch(() => undefined);
        }
      }

      const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: syntheticEmail,
          password: ephemeralPassword,
        }),
      });
      const tokenPayload = await tokenRes.json().catch(() => null) as any;
      if (!tokenRes.ok || !tokenPayload?.access_token || !tokenPayload?.refresh_token) {
        res.status(500).json({ error: 'Could not create authenticated session after WhatsApp verification.' });
        return;
      }

      res.json({
        ok: true,
        session: {
          access_token: tokenPayload.access_token,
          refresh_token: tokenPayload.refresh_token,
        },
      });
    } catch {
      res.status(500).json({ error: 'Failed to complete WhatsApp login.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const isLiteHtmlRequest = (reqPath: string): boolean => {
    if (reqPath === '/lite' || reqPath === '/lite/') return true;
    if (!reqPath.startsWith('/lite/')) return false;
    const lastSeg = path.basename(reqPath);
    return !lastSeg.includes('.');
  };
  const isMessengerHtmlRequest = (reqPath: string): boolean => {
    if (reqPath === '/messenger' || reqPath === '/messenger/') return true;
    if (!reqPath.startsWith('/messenger/')) return false;
    const lastSeg = path.basename(reqPath);
    return !lastSeg.includes('.');
  };

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });

    app.get(/^\/lite(?:\/.*)?$/, async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!isLiteHtmlRequest(req.path || '')) {
          next();
          return;
        }
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'lite.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.get(/^\/messenger(?:\/.*)?$/, async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!isMessengerHtmlRequest(req.path || '')) {
          next();
          return;
        }
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'messenger.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distLiteHtml = path.join(distDir, 'lite.html');
    const distMessengerHtml = path.join(distDir, 'messenger.html');
    const distIndexHtml = path.join(distDir, 'index.html');

    // Handle /lite and /lite/* HTML routes BEFORE express.static so dist/lite/ directory never triggers a redirect
    app.get(/^\/lite(?:\/.*)?$/, (req: Request, res: Response, next: NextFunction) => {
      if (!isLiteHtmlRequest(req.path || '')) {
        next();
        return;
      }
      if (fs.existsSync(distLiteHtml)) {
        res.status(200).sendFile(distLiteHtml);
        return;
      }
      res.status(200).sendFile(distIndexHtml);
    });

    // Handle /messenger and /messenger/* HTML routes BEFORE express.static so dist/messenger/ directory never triggers a redirect
    app.get(/^\/messenger(?:\/.*)?$/, (req: Request, res: Response, next: NextFunction) => {
      if (!isMessengerHtmlRequest(req.path || '')) {
        next();
        return;
      }
      if (fs.existsSync(distMessengerHtml)) {
        res.status(200).sendFile(distMessengerHtml);
        return;
      }
      res.status(200).sendFile(distIndexHtml);
    });

    app.use(express.static(distDir, { redirect: false }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(distIndexHtml);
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
