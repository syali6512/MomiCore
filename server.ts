import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';

let sharedGeminiClient: GoogleGenAI | null = null;
let sharedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!sharedGeminiClient || sharedGeminiKey !== apiKey) {
    sharedGeminiKey = apiKey;
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedGeminiClient;
}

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
  const wss = new WebSocketServer({ noServer: true });
  const liveWss = new WebSocketServer({ noServer: true });
  const socketSessions = new Map<WebSocket, { sessionId: string; isAlive: boolean }>();

  server.on('upgrade', (request, socket, head) => {
    try {
      const pathname = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`).pathname;
      if (pathname === '/ws/visitors') {
        wss.handleUpgrade(request, socket, head, ws => {
          wss.emit('connection', ws, request);
        });
      } else if (pathname === '/ws/live') {
        liveWss.handleUpgrade(request, socket, head, ws => {
          liveWss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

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

  // ---------------- AUTHORITATIVE LIVE STREAMS HUB (/ws/live) ----------------
  type LiveMoodServer = 'natural' | 'beauty' | 'scary' | 'funny';
  type LiveStreamModeServer = 'camera' | 'screen' | 'external';
  type LiveExternalKindServer = 'video' | 'hls' | 'youtube';

  interface LiveRoomChatItem {
    id: string;
    roomId: string;
    senderId: string;
    senderName: string;
    senderAvatar: string;
    text: string;
    createdAt: string;
  }

  interface LiveRoomRecord {
    id: string;
    hostClientId: string;
    hostUserId: string;
    hostName: string;
    hostUsername: string;
    hostAvatar: string;
    title: string;
    category: string;
    mode: LiveStreamModeServer;
    externalUrl?: string;
    externalKind?: LiveExternalKindServer;
    effectMood: LiveMoodServer;
    startedAt: string;
    messages: LiveRoomChatItem[];
    clients: Set<string>;
    hostGraceTimer?: ReturnType<typeof setTimeout>;
  }

  interface LiveSocketMeta {
    clientId: string;
    roomId: string | null;
    role: 'host' | 'viewer' | 'lobby';
    isAlive: boolean;
  }

  const liveRooms = new Map<string, LiveRoomRecord>();
  const liveSockets = new Map<WebSocket, LiveSocketMeta>();
  const liveClientToSocket = new Map<string, WebSocket>();

  const VALID_LIVE_MOODS = new Set<LiveMoodServer>(['natural', 'beauty', 'scary', 'funny']);
  const VALID_LIVE_REACTIONS = new Set(['❤️', '😂', '👻', '✨', '🔥', '👏']);

  function serializeLiveRoom(room: LiveRoomRecord) {
    return {
      id: room.id,
      hostUserId: room.hostUserId,
      hostName: room.hostName,
      hostUsername: room.hostUsername,
      hostAvatar: room.hostAvatar,
      title: room.title,
      category: room.category,
      mode: room.mode,
      externalUrl: room.externalUrl,
      externalKind: room.externalKind,
      effectMood: room.effectMood,
      viewerCount: Math.max(1, room.clients.size),
      startedAt: room.startedAt,
    };
  }

  function sanitizeExternalStreamUrl(raw: unknown): { url: string; kind: LiveExternalKindServer } | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (host.includes('youtube.com') || host === 'youtu.be') {
        return { url: parsed.toString(), kind: 'youtube' };
      }
      if (/\.m3u8(\?|$)/i.test(parsed.pathname + parsed.search)) {
        return { url: parsed.toString(), kind: 'hls' };
      }
      return { url: parsed.toString(), kind: 'video' };
    } catch {
      return null;
    }
  }

  function sendJson(ws: WebSocket | undefined, payload: unknown): void {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket errors
    }
  }

  function broadcastLiveDirectory(): void {
    const rooms = Array.from(liveRooms.values())
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .map(serializeLiveRoom);
    const payload = JSON.stringify({ type: 'live:directory', rooms });
    for (const client of liveWss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  function broadcastToLiveRoom(room: LiveRoomRecord, payload: unknown, excludeClientId?: string): void {
    const encoded = JSON.stringify(payload);
    for (const cid of room.clients) {
      if (excludeClientId && cid === excludeClientId) continue;
      const sock = liveClientToSocket.get(cid);
      if (sock && sock.readyState === WebSocket.OPEN) {
        sock.send(encoded);
      }
    }
  }

  function endLiveRoom(roomId: string, reason = 'Host ended the live stream'): void {
    const room = liveRooms.get(roomId);
    if (!room) return;
    if (room.hostGraceTimer) clearTimeout(room.hostGraceTimer);
    broadcastToLiveRoom(room, { type: 'live:ended', roomId, reason });
    for (const cid of room.clients) {
      const sock = liveClientToSocket.get(cid);
      if (sock) {
        const meta = liveSockets.get(sock);
        if (meta && meta.roomId === roomId) {
          meta.roomId = null;
          meta.role = 'lobby';
        }
      }
    }
    liveRooms.delete(roomId);
    broadcastLiveDirectory();
  }

  app.get('/api/live/rooms', (_req: Request, res: Response) => {
    const rooms = Array.from(liveRooms.values())
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .map(serializeLiveRoom);
    res.json({ rooms });
  });

  liveWss.on('connection', (ws: WebSocket) => {
    const clientId = `lc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const meta: LiveSocketMeta = {
      clientId,
      roomId: null,
      role: 'lobby',
      isAlive: true,
    };
    liveSockets.set(ws, meta);
    liveClientToSocket.set(clientId, ws);

    sendJson(ws, {
      type: 'live:welcome',
      clientId,
      rooms: Array.from(liveRooms.values()).map(serializeLiveRoom),
    });

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', (rawData: Buffer | string) => {
      let msg: any;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }
      const type = String(msg?.type || '');

      if (type === 'live:list') {
        sendJson(ws, {
          type: 'live:directory',
          rooms: Array.from(liveRooms.values()).map(serializeLiveRoom),
        });
        return;
      }

      if (type === 'live:create') {
        const title = String(msg?.title || '').trim().slice(0, 90);
        if (!title) {
          sendJson(ws, { type: 'live:error', error: 'Please add a short stream title.' });
          return;
        }
        const mode: LiveStreamModeServer =
          msg?.mode === 'external'
            ? 'external'
            : msg?.mode === 'screen'
            ? 'screen'
            : 'camera';
        let externalUrl: string | undefined;
        let externalKind: LiveExternalKindServer | undefined;
        if (mode === 'external') {
          const checked = sanitizeExternalStreamUrl(msg?.externalUrl);
          if (!checked) {
            sendJson(ws, { type: 'live:error', error: 'Enter a valid http:// or https:// stream URL.' });
            return;
          }
          externalUrl = checked.url;
          externalKind = checked.kind;
        }

        const rawMood = String(msg?.effectMood || 'natural') as LiveMoodServer;
        const effectMood: LiveMoodServer = VALID_LIVE_MOODS.has(rawMood) ? rawMood : 'natural';
        const roomId = `live_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

        // Clean up any previous room hosted by this socket
        if (meta.roomId && meta.role === 'host') {
          endLiveRoom(meta.roomId, 'Host started a new live stream');
        }

        const room: LiveRoomRecord = {
          id: roomId,
          hostClientId: clientId,
          hostUserId: String(msg?.hostUserId || clientId).slice(0, 80),
          hostName: String(msg?.hostName || 'Creator').trim().slice(0, 60) || 'Creator',
          hostUsername: String(msg?.hostUsername || 'creator').trim().replace(/^@+/, '').slice(0, 40) || 'creator',
          hostAvatar: sanitizeSafeMediaUrl(msg?.hostAvatar, ''),
          title,
          category: String(msg?.category || 'Live').trim().slice(0, 32) || 'Live',
          mode,
          externalUrl,
          externalKind,
          effectMood,
          startedAt: new Date().toISOString(),
          messages: [],
          clients: new Set([clientId]),
        };

        liveRooms.set(roomId, room);
        meta.roomId = roomId;
        meta.role = 'host';

        sendJson(ws, {
          type: 'live:created',
          room: serializeLiveRoom(room),
          messages: [],
        });
        broadcastLiveDirectory();
        return;
      }

      if (type === 'live:join') {
        const roomId = String(msg?.roomId || '');
        const room = liveRooms.get(roomId);
        if (!room) {
          sendJson(ws, { type: 'live:error', error: 'This live stream has ended.' });
          return;
        }
        // Leave prior room cleanly
        if (meta.roomId && meta.roomId !== roomId) {
          const prev = liveRooms.get(meta.roomId);
          if (prev) {
            prev.clients.delete(clientId);
            broadcastToLiveRoom(prev, {
              type: 'live:presence',
              roomId: prev.id,
              viewerCount: Math.max(1, prev.clients.size),
            });
            if (prev.hostClientId && prev.hostClientId !== clientId) {
              sendJson(liveClientToSocket.get(prev.hostClientId), {
                type: 'live:viewer-left',
                roomId: prev.id,
                viewerClientId: clientId,
              });
            }
          }
        }

        room.clients.add(clientId);
        meta.roomId = roomId;
        meta.role = room.hostClientId === clientId ? 'host' : 'viewer';

        sendJson(ws, {
          type: 'live:joined',
          room: serializeLiveRoom(room),
          messages: room.messages.slice(-80),
        });
        broadcastToLiveRoom(room, {
          type: 'live:presence',
          roomId,
          viewerCount: Math.max(1, room.clients.size),
        });
        if (room.mode !== 'external' && meta.role === 'viewer') {
          sendJson(liveClientToSocket.get(room.hostClientId), {
            type: 'live:viewer-joined',
            roomId,
            viewerClientId: clientId,
          });
        }
        broadcastLiveDirectory();
        return;
      }

      if (type === 'live:leave') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const room = liveRooms.get(roomId);
        if (room) {
          if (meta.role === 'host' && room.hostClientId === clientId) {
            endLiveRoom(roomId);
            return;
          }
          room.clients.delete(clientId);
          broadcastToLiveRoom(room, {
            type: 'live:presence',
            roomId,
            viewerCount: Math.max(1, room.clients.size),
          });
          sendJson(liveClientToSocket.get(room.hostClientId), {
            type: 'live:viewer-left',
            roomId,
            viewerClientId: clientId,
          });
          broadcastLiveDirectory();
        }
        meta.roomId = null;
        meta.role = 'lobby';
        return;
      }

      if (type === 'live:end') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const room = liveRooms.get(roomId);
        if (room && room.hostClientId === clientId) {
          endLiveRoom(roomId);
        }
        return;
      }

      if (type === 'live:mood') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const room = liveRooms.get(roomId);
        const nextMood = String(msg?.effectMood || '') as LiveMoodServer;
        if (room && room.hostClientId === clientId && VALID_LIVE_MOODS.has(nextMood)) {
          room.effectMood = nextMood;
          broadcastToLiveRoom(room, { type: 'live:mood', roomId, effectMood: nextMood });
          broadcastLiveDirectory();
        }
        return;
      }

      if (type === 'live:mode') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const room = liveRooms.get(roomId);
        const nextMode = msg?.mode === 'screen' ? 'screen' : msg?.mode === 'camera' ? 'camera' : null;
        if (room && room.hostClientId === clientId && room.mode !== 'external' && nextMode) {
          room.mode = nextMode;
          broadcastToLiveRoom(room, { type: 'live:mode', roomId, mode: nextMode });
          broadcastLiveDirectory();
        }
        return;
      }

      if (type === 'live:chat') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const room = liveRooms.get(roomId);
        const text = String(msg?.text || '').trim().slice(0, 320);
        if (!room || !text) return;
        const msgId = String(msg?.id || `lcmsg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).slice(0, 80);
        if (room.messages.some(m => m.id === msgId)) return; // Idempotent guard
        const item: LiveRoomChatItem = {
          id: msgId,
          roomId,
          senderId: String(msg?.senderId || clientId).slice(0, 80),
          senderName: String(msg?.senderName || 'Viewer').trim().slice(0, 50) || 'Viewer',
          senderAvatar: sanitizeSafeMediaUrl(msg?.senderAvatar, ''),
          text,
          createdAt: new Date().toISOString(),
        };
        room.messages.push(item);
        if (room.messages.length > 200) {
          room.messages = room.messages.slice(-200);
        }
        broadcastToLiveRoom(room, { type: 'live:chat', roomId, message: item });
        return;
      }

      if (type === 'live:react') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const room = liveRooms.get(roomId);
        const emoji = String(msg?.emoji || '❤️');
        if (!room || !VALID_LIVE_REACTIONS.has(emoji)) return;
        broadcastToLiveRoom(room, {
          type: 'live:react',
          roomId,
          event: {
            id: `lre_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            roomId,
            emoji,
            timestamp: Date.now(),
          },
        });
        return;
      }

      // Relay WebRTC SDP offer/answer/ICE strictly inside the same room
      if (type === 'webrtc:offer' || type === 'webrtc:answer' || type === 'webrtc:ice') {
        const roomId = String(msg?.roomId || meta.roomId || '');
        const toClientId = String(msg?.toClientId || '');
        const room = liveRooms.get(roomId);
        if (!room || !toClientId || !room.clients.has(clientId) || !room.clients.has(toClientId)) return;
        sendJson(liveClientToSocket.get(toClientId), {
          type,
          roomId,
          fromClientId: clientId,
          sdp: msg?.sdp,
          candidate: msg?.candidate,
        });
      }
    });

    ws.on('close', () => {
      liveSockets.delete(ws);
      liveClientToSocket.delete(clientId);
      if (meta.roomId) {
        const room = liveRooms.get(meta.roomId);
        if (room) {
          room.clients.delete(clientId);
          if (room.hostClientId === clientId && meta.role === 'host') {
            if (room.mode !== 'external') {
              endLiveRoom(room.id, 'Host disconnected');
            } else {
              room.hostGraceTimer = setTimeout(() => {
                endLiveRoom(room.id, 'Stream ended');
              }, 120_000);
            }
          } else {
            broadcastToLiveRoom(room, {
              type: 'live:presence',
              roomId: room.id,
              viewerCount: Math.max(1, room.clients.size),
            });
            sendJson(liveClientToSocket.get(room.hostClientId), {
              type: 'live:viewer-left',
              roomId: room.id,
              viewerClientId: clientId,
            });
            broadcastLiveDirectory();
          }
        }
      }
    });
  });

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
    for (const [client, meta] of liveSockets.entries()) {
      if (!meta.isAlive) {
        client.terminate();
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
  const assistantLimiter = createRateLimiter(60_000, 20);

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
    const verifiedOwner = await verifySupabaseUser(token);
    if (!verifiedOwner) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    if (verifiedOwner.email !== OWNER_EMAIL) {
      res.status(403).json({ error: 'Restricted strictly to the MomiCore Founder & Owner account.' });
      return;
    }
    (req as Request & { authUser?: VerifiedSupabaseUser }).authUser = verifiedOwner;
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

  // Instagram Business Login (OAuth). Provider tokens are encrypted before database storage.
  const instagramOAuthStates = new Map<string, { userId: string; createdAt: number }>();
  const instagramOAuthLimiter = createRateLimiter(60_000, 8);
  const INSTAGRAM_REDIRECT_URI = String(process.env.META_IG_REDIRECT_URI || '').trim();
  const INSTAGRAM_SCOPES = 'instagram_business_basic';

  function instagramEncryptionKey(): Buffer | null {
    const encoded = String(process.env.INTEGRATION_TOKEN_ENCRYPTION_KEY || '').trim();
    if (!encoded) return null;
    try {
      const key = Buffer.from(encoded, 'base64');
      return key.length === 32 ? key : null;
    } catch { return null; }
  }

  function encryptIntegrationToken(token: string): string | null {
    const key = instagramEncryptionKey();
    if (!key) return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64')).join('.');
  }

  async function instagramStoreRequest(userId: string, method: 'GET' | 'POST' | 'DELETE', body?: Record<string, unknown>) {
    const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !serviceKey) throw new Error('Instagram storage is not configured.');
    const response = await fetch(url + '/rest/v1/integration_connections?on_conflict=user_id,provider', {
      method,
      headers: {
        apikey: serviceKey,
        Authorization: 'Bearer ' + serviceKey,
        'Content-Type': 'application/json',
        Prefer: method === 'POST' ? 'resolution=merge-duplicates,return=minimal' : 'return=representation',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error('Could not access secure integration storage.');
    return response;
  }

  app.get('/api/integrations/instagram/status', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !serviceKey || !process.env.META_IG_APP_ID || !process.env.META_IG_APP_SECRET || !INSTAGRAM_REDIRECT_URI || !instagramEncryptionKey()) { res.status(503).json({ connected: false, configured: false }); return; }
    try {
      const response = await fetch(url + '/rest/v1/integration_connections?select=provider,account_username,account_id,expires_at,updated_at&user_id=eq.' + encodeURIComponent(authUser.id) + '&provider=eq.instagram', {
        headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
      });
      if (!response.ok) throw new Error('Storage unavailable');
      const rows = await response.json() as Array<{ account_username?: string; account_id?: string; expires_at?: string }>;
      res.json({ connected: rows.length > 0, configured: true, account: rows[0] ? { username: rows[0].account_username, id: rows[0].account_id, expiresAt: rows[0].expires_at } : null });
    } catch { res.status(503).json({ connected: false, configured: false, error: 'Connection status is temporarily unavailable.' }); }
  });

  app.post('/api/integrations/instagram/connect', instagramOAuthLimiter, requireAuthenticatedUser, (req: Request, res: Response) => {
    const appId = String(process.env.META_IG_APP_ID || '').trim();
    if (!appId || !process.env.META_IG_APP_SECRET || !INSTAGRAM_REDIRECT_URI || !instagramEncryptionKey() ||
        !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      res.status(503).json({ error: 'Instagram connection is not configured. Add the required server secrets and database migration first.' });
      return;
    }
    let redirect: URL;
    try { redirect = new URL(INSTAGRAM_REDIRECT_URI); } catch { res.status(503).json({ error: 'Instagram redirect URL is invalid.' }); return; }
    if (redirect.protocol !== 'https:' && redirect.hostname !== 'localhost') {
      res.status(503).json({ error: 'Instagram redirect URL must use HTTPS.' }); return;
    }
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const state = crypto.randomBytes(32).toString('hex');
    instagramOAuthStates.set(state, { userId: authUser.id, createdAt: Date.now() });
    for (const [key, value] of instagramOAuthStates) if (Date.now() - value.createdAt > 10 * 60_000) instagramOAuthStates.delete(key);
    const authorize = new URL('https://www.instagram.com/oauth/authorize');
    authorize.searchParams.set('client_id', appId);
    authorize.searchParams.set('redirect_uri', INSTAGRAM_REDIRECT_URI);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('scope', INSTAGRAM_SCOPES);
    authorize.searchParams.set('state', state);
    res.json({ authorizationUrl: authorize.toString() });
  });

  app.get('/api/integrations/instagram/callback', instagramOAuthLimiter, async (req: Request, res: Response) => {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const pending = instagramOAuthStates.get(state);
    if (!pending || Date.now() - pending.createdAt > 10 * 60_000) {
      res.status(400).send('Instagram authorization expired. Return to MomiCore and connect again.');
      return;
    }
    instagramOAuthStates.delete(state);
    if (req.query.error) { res.redirect(302, '/assistant?instagram=cancelled'); return; }
    const code = typeof req.query.code === 'string' ? req.query.code.replace(/#_$/, '') : '';
    const appId = String(process.env.META_IG_APP_ID || '').trim();
    const appSecret = String(process.env.META_IG_APP_SECRET || '').trim();
    if (!code || !appId || !appSecret || !INSTAGRAM_REDIRECT_URI || !instagramEncryptionKey()) {
      res.status(400).send('Instagram authorization could not be completed. Check the server configuration and reconnect.');
      return;
    }
    try {
      const form = new URLSearchParams({
        client_id: appId, client_secret: appSecret, grant_type: 'authorization_code',
        redirect_uri: INSTAGRAM_REDIRECT_URI, code,
      });
      const shortResponse = await fetch('https://api.instagram.com/oauth/access_token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
      });
      if (!shortResponse.ok) throw new Error('Instagram code exchange failed');
      const shortToken = await shortResponse.json() as { access_token?: string; user_id?: string; permissions?: string };
      if (!shortToken.access_token || !shortToken.user_id) throw new Error('Instagram returned an incomplete authorization');
      const longUrl = new URL('https://graph.instagram.com/access_token');
      longUrl.searchParams.set('grant_type', 'ig_exchange_token');
      longUrl.searchParams.set('client_secret', appSecret);
      longUrl.searchParams.set('access_token', shortToken.access_token);
      const longResponse = await fetch(longUrl);
      if (!longResponse.ok) throw new Error('Instagram long-lived token exchange failed');
      const longToken = await longResponse.json() as { access_token?: string; expires_in?: number };
      if (!longToken.access_token || !longToken.expires_in) throw new Error('Instagram returned an invalid long-lived token');
      const profileUrl = new URL('https://graph.instagram.com/me');
      profileUrl.searchParams.set('fields', 'user_id,username');
      profileUrl.searchParams.set('access_token', longToken.access_token);
      const profileResponse = await fetch(profileUrl);
      if (!profileResponse.ok) throw new Error('Instagram profile verification failed');
      const profile = await profileResponse.json() as { user_id?: string; username?: string };
      if (!profile.user_id) throw new Error('Instagram profile ID was not returned');
      const encrypted = encryptIntegrationToken(longToken.access_token);
      if (!encrypted) throw new Error('Token encryption is not configured');
      await instagramStoreRequest(pending.userId, 'POST', {
        user_id: pending.userId, provider: 'instagram', account_id: String(profile.user_id),
        account_username: String(profile.username || ''), encrypted_access_token: encrypted,
        scopes: shortToken.permissions || INSTAGRAM_SCOPES,
        expires_at: new Date(Date.now() + longToken.expires_in * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      });
      res.redirect(302, '/assistant?instagram=connected');
    } catch {
      res.redirect(302, '/assistant?instagram=error');
    }
  });

  app.delete('/api/integrations/instagram', requireAuthenticatedUser, async (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser!;
    const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !serviceKey) { res.status(503).json({ error: 'Secure integration storage is not configured.' }); return; }
    try {
      const response = await fetch(url + '/rest/v1/integration_connections?user_id=eq.' + encodeURIComponent(authUser.id) + '&provider=eq.instagram', {
        method: 'DELETE', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey },
      });
      if (!response.ok) throw new Error('Disconnect failed');
      res.json({ connected: false });
    } catch { res.status(503).json({ error: 'Could not disconnect Instagram right now.' }); }
  });

  // Owner-only MomiCore action performer using the @google/genai Interactions API.
  app.post('/api/assistant/chat', assistantLimiter, requireOwner, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI is not ready yet. Please check your API key in Settings > Secrets.',
      });
      return;
    }

    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-16) : [];
    const normalizedMessages = rawMessages
      .filter(
        (item: any) =>
          item &&
          (item.role === 'user' || item.role === 'model') &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0
      )
      .map((item: any) => ({
        role: item.role as 'user' | 'model',
        text: item.text.trim().slice(0, 4000),
      }));

    if (
      normalizedMessages.length === 0 ||
      normalizedMessages[normalizedMessages.length - 1].role !== 'user'
    ) {
      res.status(400).json({ error: 'Send a message to start the conversation.' });
      return;
    }

    const authUser = (req as Request & { authUser?: VerifiedSupabaseUser }).authUser;
    const systemInstruction = [
      'You are the MomiCore AI assistant: a capable personal assistant and operations partner for the MomiCore founder.',
      'Help with research, planning, writing, creator collaboration strategy, product development, and practical everyday tasks.',
      'MomiCore is a creator collaboration platform: creators should be collaborators, not merely uploaders. Its brand uses a premium dark interface with maroon, emerald green, and gold accents.',
      'The user is building with a near-zero budget. Prioritize free tiers, low-cost steps, and honest cost limits.',
      'You are an action performer: use available tools to execute real, explicitly supported MomiCore tasks; do not merely describe an action when a tool can perform it.',
      'Posting and publishing are absolutely approval-gated: NEVER publish, schedule, or send a post unless the owner explicitly approves that exact final content and destination immediately before execution. A prior general instruction is not approval. If no publishing tool is available, say so and do not claim it was posted.',
      'Never claim you accessed, changed, posted to, messaged from, or connected an external account unless a real integration action confirmed it.',
      'Social account integrations and external actions require explicit authorization. Draft and recommend first; never imply that a draft was sent.',
      'Be concise, concrete, and transparent about uncertainty. Do not expose secrets or ask the user to paste API keys into chat.',
      'The signed-in MomiCore account belongs to ' +
        String(authUser?.name || authUser?.username || 'the account owner') +
        '.',
    ].join(' ');

    const tools = [
      { type: 'google_search' as const },
      {
        type: 'function' as const,
        name: 'get_platform_overview',
        description:
          'Execute a read-only live overview of MomiCore website visitor and traffic metrics.',
        parameters: { type: 'object', properties: {}, required: [] },
      },
    ];

    try {
      let conversationInput: any[] = normalizedMessages.map((msg: { role: 'user' | 'model'; text: string }) =>
        msg.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: msg.text }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: msg.text }] }
      );

      let reply = '';
      const executedActions: Array<{ action: string; status: string; result?: unknown }> = [];
      const sourcesByUri = new Map<string, { title: string; uri: string }>();

      for (let round = 0; round < 3; round += 1) {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: conversationInput,
          tools,
          store: false,
        });

        const steps = Array.isArray(interaction.steps) ? interaction.steps : [];

        for (const step of steps) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
                    sourcesByUri.set(ann.url, {
                      title: String(ann.title || ann.url).slice(0, 180),
                      uri: ann.url,
                    });
                  }
                }
              }
            }
          }
        }

        const calls = steps.filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call'
        );

        if (calls.length === 0) {
          reply = String(interaction.output_text ?? '').trim();
          break;
        }

        const resultSteps = calls.map(call => {
          const name = String(call.name || '');
          if (name === 'get_platform_overview') {
            const snapshot = getSnapshot();
            executedActions.push({ action: name, status: 'completed', result: snapshot });
            return {
              type: 'function_result' as const,
              call_id: call.id,
              name,
              result: JSON.stringify({ ok: true, overview: snapshot }),
            };
          }
          executedActions.push({ action: name, status: 'rejected' });
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name,
            result: JSON.stringify({ ok: false, error: 'This action is not enabled.' }),
          };
        });

        conversationInput = [...conversationInput, ...steps, ...resultSteps];
      }

      if (!reply) {
        res.status(502).json({
          error: 'The AI did not return a final response. Please try again.',
          actions: executedActions,
        });
        return;
      }

      res.json({
        reply,
        actions: executedActions,
        sources: Array.from(sourcesByUri.values()).slice(0, 8),
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.code || 0);
      const msg = String(err?.message || '');
      if (
        status === 400 && /API_KEY_INVALID|invalid.*api.?key/i.test(msg) ||
        status === 403 || /PERMISSION_DENIED/i.test(msg)
      ) {
        res.status(403).json({
          error: 'Please check your attached Gemini API key in the Settings > Secrets panel.',
        });
        return;
      }
      if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        res.status(429).json({
          error: 'Gemini quota reached. You can select a billing-enabled API key in Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({
        error: msg || 'The AI provider is temporarily unavailable. Please try again later.',
      });
    }
  });

  // Owner-only Creator Map Finder powered by Gemini Interactions API + Google Maps grounding.
  app.post('/api/admin/tools/maps-find', assistantLimiter, requireOwner, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI is not ready yet. Please check your API key in Settings > Secrets.',
      });
      return;
    }

    const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 500) : '';
    if (!query) {
      res.status(400).json({ error: 'Enter a city, neighborhood, or studio type to search.' });
      return;
    }

    const rawLat = req.body?.latitude;
    const rawLng = req.body?.longitude;
    const hasCoords =
      typeof rawLat === 'number' &&
      typeof rawLng === 'number' &&
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180;

    const mapsTool: { type: 'google_maps'; latitude?: number; longitude?: number } = hasCoords
      ? { type: 'google_maps', latitude: rawLat, longitude: rawLng }
      : { type: 'google_maps' };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a location scout for MomiCore creators. Use the Google Maps tool to find real production studios, creator meetup spots, coworking venues, coffee shops with outlets, or filming locations matching the request. Summarize top grounded matches concisely with why they suit creators. Never invent addresses, coordinates, ratings, or venues not returned by Google Maps.',
        input: query,
        tools: [mapsTool],
        store: false,
      });

      const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
      const placesByKey = new Map<
        string,
        {
          name: string;
          placeId?: string;
          url?: string;
          reviewSnippets: string[];
        }
      >();
      const sourcesByUri = new Map<string, { title: string; uri: string }>();

      const addPlace = (item: any) => {
        if (!item || typeof item !== 'object') return;
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const rawPlaceId = typeof item.place_id === 'string' ? item.place_id.trim() : '';
        const placeId = rawPlaceId ? rawPlaceId.replace(/^places\//, '') : undefined;
        const url =
          typeof item.url === 'string' && /^https?:\/\//i.test(item.url) ? item.url : undefined;
        if (!name && !url && !placeId) return;

        const key = placeId || url || name.toLowerCase();
        const existing: {
          name: string;
          placeId?: string;
          url?: string;
          reviewSnippets: string[];
        } = placesByKey.get(key) || {
          name: name || 'Google Maps Place',
          placeId,
          url,
          reviewSnippets: [],
        };
        if (!existing.name && name) existing.name = name;
        if (!existing.placeId && placeId) existing.placeId = placeId;
        if (!existing.url && url) existing.url = url;

        const rawSnippets = Array.isArray(item.review_snippets) ? item.review_snippets : [];
        for (const snippet of rawSnippets) {
          const text: string =
            typeof snippet === 'string'
              ? snippet.trim()
              : typeof snippet?.title === 'string'
                ? snippet.title.trim()
                : typeof snippet?.text === 'string'
                  ? snippet.text.trim()
                  : '';
          if (text && !existing.reviewSnippets.includes(text) && existing.reviewSnippets.length < 3) {
            existing.reviewSnippets.push(text.slice(0, 240));
          }
        }
        placesByKey.set(key, existing);
      };

      for (const step of steps) {
        if (step.type === 'google_maps_result' && Array.isArray(step.result)) {
          for (const group of step.result) {
            if (group && Array.isArray(group.places)) {
              for (const place of group.places) {
                addPlace(place);
              }
            }
          }
        } else if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'place_citation') {
                  addPlace(ann);
                } else if (
                  ann.type === 'url_citation' &&
                  ann.url &&
                  /^https?:\/\//i.test(ann.url)
                ) {
                  sourcesByUri.set(ann.url, {
                    title: String(ann.title || ann.url).slice(0, 180),
                    uri: ann.url,
                  });
                }
              }
            }
          }
        }
      }

      const summary = String(interaction.output_text ?? '').trim();
      res.json({
        summary: summary || 'No matching grounded places were returned for this query.',
        places: Array.from(placesByKey.values()).slice(0, 16),
        sources: Array.from(sourcesByUri.values()).slice(0, 8),
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.code || 0);
      const msg = String(err?.message || '');
      if (
        (status === 400 && /API_KEY_INVALID|invalid.*api.?key/i.test(msg)) ||
        status === 403 ||
        /PERMISSION_DENIED/i.test(msg)
      ) {
        res.status(403).json({
          error: 'Please check your attached Gemini API key in the Settings > Secrets panel.',
        });
        return;
      }
      if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        res.status(429).json({
          error: 'Maps grounding quota reached. Please try again later or upgrade your key.',
          code: 'RESOURCE_EXHAUSTED',
        });
        return;
      }
      res.status(502).json({
        error: msg || 'Location search is temporarily unavailable. Please try again later.',
      });
    }
  });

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
        trimmed.startsWith('/pioneers-media/') ||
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
    imageUrls?: string[];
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
    const rawImageUrls = Array.isArray(req.body?.imageUrls)
      ? req.body.imageUrls
          .map((u: unknown) => sanitizeSafeMediaUrl(String(u || ''), ''))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const singleImageUrl = sanitizeSafeMediaUrl(req.body?.imageUrl, '') || undefined;
    const mergedImageUrls = Array.from(
      new Set([...rawImageUrls, ...(singleImageUrl ? [singleImageUrl] : [])])
    ).slice(0, 8);
    const imageUrl = mergedImageUrls[0] || undefined;
    const imageUrls = mergedImageUrls.length > 0 ? mergedImageUrls : undefined;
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
      imageUrls,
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
  app.patch('/api/shorts/profiles/:profileId', requireAuthenticatedUser, async (req: Request, res: Response) => {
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

    // Best-effort sync to Supabase profiles & studios using the verified caller token
    const callerAuthHeader = String(req.headers.authorization || '');
    const callerToken = /^Bearer\s+(.+)$/i.exec(callerAuthHeader)?.[1]?.trim() || '';
    const isUuidProfile = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.userId);
    if (isUuidProfile && SUPABASE_URL && SUPABASE_KEY && callerToken) {
      await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(target.userId)}`, {
          method: 'PATCH',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${callerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: target.name,
            bio: target.bio,
            avatar: target.avatar,
            banner_url: target.coverUrl,
          }),
        }).catch(() => null),
        fetch(`${SUPABASE_URL}/rest/v1/studios?user_id=eq.${encodeURIComponent(target.userId)}`, {
          method: 'PATCH',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${callerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: target.name,
            bio: target.bio,
            category: target.category,
            avatar: target.avatar,
            cover_url: target.coverUrl,
          }),
        }).catch(() => null),
      ]);
    }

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

    // Sync to Supabase public.profiles AND public.studios if row exists & UUID-formatted
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    let supabaseSynced = false;
    let supabaseError = '';
    if (isUuid && SUPABASE_URL && SUPABASE_KEY && ownerToken) {
      const [profSyncRes, studioSyncRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${ownerToken}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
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
        }).catch(err => ({ ok: false, status: 500, _err: err } as any)),
        fetch(`${SUPABASE_URL}/rest/v1/studios?user_id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${ownerToken}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            name: nextName,
            username: nextUsername,
            category: nextCategory,
            bio: nextBio,
            avatar: nextAvatar,
            cover_url: nextCover,
            is_verified: nextVerified,
          }),
        }).catch(err => ({ ok: false, status: 500, _err: err } as any)),
      ]);

      const profOk = Boolean(profSyncRes?.ok);
      const studioOk = Boolean(studioSyncRes?.ok);
      supabaseSynced = profOk || studioOk;

      if (!profOk) {
        const errPayload =
          typeof profSyncRes?.json === 'function'
            ? await profSyncRes.json().catch(() => null)
            : null;
        supabaseError =
          errPayload?.message || errPayload?.details || profSyncRes?._err?.message || 'Could not update profiles row in Supabase.';
      }
      if (!studioOk && !supabaseError) {
        const errPayload =
          typeof studioSyncRes?.json === 'function'
            ? await studioSyncRes.json().catch(() => null)
            : null;
        supabaseError =
          errPayload?.message || errPayload?.details || studioSyncRes?._err?.message || 'Could not update studios row in Supabase.';
      }
      // If studio row didn't exist yet (200 with []), create it so cover_url sticks everywhere
      if (studioOk && typeof studioSyncRes?.json === 'function') {
        const stRows = await studioSyncRes.json().catch(() => null);
        if (Array.isArray(stRows) && stRows.length === 0) {
          await fetch(`${SUPABASE_URL}/rest/v1/studios?on_conflict=user_id`, {
            method: 'POST',
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${ownerToken}`,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates',
            },
            body: JSON.stringify({
              user_id: userId,
              username: nextUsername,
              name: nextName,
              category: nextCategory,
              bio: nextBio,
              avatar: nextAvatar,
              cover_url: nextCover,
              is_verified: nextVerified,
            }),
          }).catch(() => null);
        }
      }
    }

    const isOwnerAccount =
      nextUsername.toLowerCase() === 'syali6512' ||
      nextUsername.toLowerCase() === OWNER_EMAIL.split('@')[0];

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
      isAdmin: isOwnerAccount,
      isOwner: isOwnerAccount,
      isBanned: nextBanned,
      postsCount:
        shortsStore.shorts.filter(s => s.userId === userId || s.profileId === userId).length +
        shortsStore.longVideos.filter(v => v.userId === userId || v.profileId === userId).length +
        landingStore.showcaseEntries.filter(e => e.creatorId === userId).length,
      source: supabaseSynced ? 'supabase+managed' : 'platform',
      createdAt: showcaseTarget?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    res.json({
      user: updatedUser,
      supabaseSynced,
      ...(supabaseError ? { supabaseError } : {}),
    });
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

  // ---------------- MOMICORE PIONEERS CONSTELLATION STORE & API ----------------
  type PioneerVisibilityServer = 'public' | 'private';

  interface PioneerRecordServer {
    id: string;
    name: string;
    imageUrl: string;
    joinedAt: string;
    role?: string;
    handle?: string;
    note?: string;
    createdAt: string;
    updatedAt: string;
  }

  interface PioneersStoreServer {
    visibility: PioneerVisibilityServer;
    pioneers: PioneerRecordServer[];
    updatedAt: string;
  }

  const PIONEERS_STORE_PATH = path.resolve(DATA_DIR, 'pioneers.json');
  const PIONEERS_MEDIA_DIR = path.resolve(DATA_DIR, 'pioneers_media');
  fs.mkdirSync(PIONEERS_MEDIA_DIR, { recursive: true });
  app.use('/pioneers-media', express.static(PIONEERS_MEDIA_DIR, { maxAge: '7d' }));

  function loadPioneersStore(): PioneersStoreServer {
    try {
      if (fs.existsSync(PIONEERS_STORE_PATH)) {
        const raw = fs.readFileSync(PIONEERS_STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const visibility: PioneerVisibilityServer =
            parsed.visibility === 'public' ? 'public' : 'private';
          const pioneers: PioneerRecordServer[] = Array.isArray(parsed.pioneers)
            ? parsed.pioneers.filter(
                (item: any) =>
                  item &&
                  typeof item.id === 'string' &&
                  typeof item.name === 'string' &&
                  typeof item.imageUrl === 'string'
              )
            : [];
          return {
            visibility,
            pioneers,
            updatedAt:
              typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fallback to empty private archive
    }
    return {
      visibility: 'private',
      pioneers: [],
      updatedAt: new Date().toISOString(),
    };
  }

  let pioneersStore: PioneersStoreServer = loadPioneersStore();

  function persistPioneersStore(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${PIONEERS_STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(pioneersStore, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmp, PIONEERS_STORE_PATH);
    } catch {
      // Ignore write errors in restricted FS
    }
  }

  // Public read: strictly hides pioneer records when visibility is private
  app.get('/api/pioneers', (_req: Request, res: Response) => {
    res.json({
      visibility: pioneersStore.visibility,
      pioneers: pioneersStore.visibility === 'public' ? pioneersStore.pioneers : [],
      updatedAt: pioneersStore.updatedAt,
    });
  });

  // Owner-only full read (works regardless of Public/Private toggle)
  app.get('/api/admin/pioneers', requireOwner, (_req: Request, res: Response) => {
    res.json(pioneersStore);
  });

  // Owner-only instant Public / Private toggle
  app.put('/api/admin/pioneers/visibility', requireOwner, (req: Request, res: Response) => {
    const rawVis = req.body?.visibility;
    if (rawVis !== 'public' && rawVis !== 'private') {
      res.status(400).json({ error: 'Visibility must be "public" or "private".' });
      return;
    }
    pioneersStore = {
      ...pioneersStore,
      visibility: rawVis,
      updatedAt: new Date().toISOString(),
    };
    persistPioneersStore();
    res.json(pioneersStore);
  });

  // Owner-only untouched portrait upload (preserves exact original image bytes)
  app.post(
    '/api/admin/pioneers/upload',
    requireOwner,
    express.raw({ type: '*/*', limit: '20mb' }),
    (req: Request, res: Response) => {
      const contentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = ALLOWED_SLIDE_IMAGE_MIME_EXT[contentType];
      if (!ext) {
        res.status(400).json({
          error: 'Unsupported image format. Please upload JPG, PNG, WEBP, or GIF.',
        });
        return;
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ error: 'Uploaded portrait file was empty.' });
        return;
      }
      if (buf.length > 20 * 1024 * 1024) {
        res.status(413).json({ error: 'Portrait exceeds the 20MB upload limit.' });
        return;
      }

      const fileName = `pioneer_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const diskPath = path.resolve(PIONEERS_MEDIA_DIR, fileName);
      if (!diskPath.startsWith(PIONEERS_MEDIA_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(diskPath, buf, { mode: 0o644 });
      res.status(201).json({
        imageUrl: `/pioneers-media/${fileName}`,
        bytes: buf.length,
      });
    }
  );

  // Owner-only add pioneer
  app.post('/api/admin/pioneers', requireOwner, (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    if (!name) {
      res.status(400).json({ error: "Pioneer's exact name is required." });
      return;
    }
    const imageUrl = sanitizeSafeMediaUrl(req.body?.imageUrl, '');
    if (!imageUrl) {
      res.status(400).json({ error: 'Please upload or provide a valid portrait image.' });
      return;
    }
    const joinedAt =
      typeof req.body?.joinedAt === 'string' && req.body.joinedAt.trim()
        ? req.body.joinedAt.trim().slice(0, 60)
        : new Date().toISOString().slice(0, 10);
    const role = typeof req.body?.role === 'string' ? req.body.role.trim().slice(0, 60) : '';
    const handle = typeof req.body?.handle === 'string' ? req.body.handle.trim().slice(0, 50) : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 320) : '';
    const now = new Date().toISOString();
    const record: PioneerRecordServer = {
      id: `pnr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      name,
      imageUrl,
      joinedAt,
      role: role || undefined,
      handle: handle || undefined,
      note: note || undefined,
      createdAt: now,
      updatedAt: now,
    };
    pioneersStore = {
      ...pioneersStore,
      pioneers: [...pioneersStore.pioneers, record],
      updatedAt: now,
    };
    persistPioneersStore();
    res.status(201).json({ pioneer: record, ...pioneersStore });
  });

  // Owner-only update pioneer
  app.put('/api/admin/pioneers/:id', requireOwner, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = pioneersStore.pioneers.find(p => p.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Pioneer not found.' });
      return;
    }
    const name =
      typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : existing.name;
    if (!name) {
      res.status(400).json({ error: "Pioneer's exact name is required." });
      return;
    }
    const imageUrl =
      typeof req.body?.imageUrl === 'string'
        ? sanitizeSafeMediaUrl(req.body.imageUrl, existing.imageUrl)
        : existing.imageUrl;
    const joinedAt =
      typeof req.body?.joinedAt === 'string'
        ? req.body.joinedAt.trim().slice(0, 60) || existing.joinedAt
        : existing.joinedAt;
    const role =
      typeof req.body?.role === 'string' ? req.body.role.trim().slice(0, 60) : existing.role || '';
    const handle =
      typeof req.body?.handle === 'string'
        ? req.body.handle.trim().slice(0, 50)
        : existing.handle || '';
    const note =
      typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 320) : existing.note || '';
    const now = new Date().toISOString();
    const updated: PioneerRecordServer = {
      ...existing,
      name,
      imageUrl,
      joinedAt,
      role: role || undefined,
      handle: handle || undefined,
      note: note || undefined,
      updatedAt: now,
    };
    pioneersStore = {
      ...pioneersStore,
      pioneers: pioneersStore.pioneers.map(p => (p.id === id ? updated : p)),
      updatedAt: now,
    };
    persistPioneersStore();
    res.json({ pioneer: updated, ...pioneersStore });
  });

  // Owner-only delete pioneer
  app.delete('/api/admin/pioneers/:id', requireOwner, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const exists = pioneersStore.pioneers.some(p => p.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Pioneer not found.' });
      return;
    }
    pioneersStore = {
      ...pioneersStore,
      pioneers: pioneersStore.pioneers.filter(p => p.id !== id),
      updatedAt: new Date().toISOString(),
    };
    persistPioneersStore();
    res.json({ ok: true, ...pioneersStore });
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
  const isTradeHtmlRequest = (reqPath: string): boolean => {
    if (reqPath === '/trade' || reqPath === '/trade/') return true;
    if (!reqPath.startsWith('/trade/')) return false;
    const lastSeg = path.basename(reqPath);
    return !lastSeg.includes('.');
  };

  // ── Public-Domain Royalty-Free Ebooks Library (Project Gutenberg OPDS + Gutendex) ──
  const publicEbooksCatalogCache = new Map<string, { expiresAt: number; payload: any }>();
  const publicEbookContentCache = new Map<string, { expiresAt: number; payload: any }>();
  const EBOOKS_CATALOG_TTL_MS = 15 * 60 * 1000;
  const EBOOKS_CONTENT_TTL_MS = 60 * 60 * 1000;
  const GUTENBERG_UA = 'MomiCoreReader/1.0';

  const formatAuthorName = (raw: string): string => {
    const clean = String(raw || '').trim();
    if (!clean) return 'Unknown Author';
    // Gutendex uses "Last, First" — flip cleanly for readability
    if (clean.includes(',')) {
      const [last, first] = clean.split(',').map(s => s.trim());
      if (first && last) return `${first} ${last}`;
    }
    return clean;
  };

  const decodeXmlEntities = (str: string): string =>
    String(str || '')
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .trim();

  const parseGutenbergOpdsCatalog = (xml: string, pageNum: number, topicLabel: string) => {
    const rawEntries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
    const books: Array<{
      id: number;
      title: string;
      author: string;
      summary: string;
      coverUrl: string;
      downloadCount: number;
      subjects: string[];
    }> = [];

    for (const entry of rawEntries) {
      const idMatch = entry.match(/\/ebooks\/(\d+)\.opds/);
      if (!idMatch) continue;
      const numId = Number(idMatch[1]);
      if (!Number.isFinite(numId) || numId <= 0) continue;

      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
      const authorMatch = entry.match(/<content[^>]*>([\s\S]*?)<\/content>/);
      const title = decodeXmlEntities(titleMatch?.[1] || 'Untitled Book').replace(/\s+/g, ' ');
      const rawAuthor = decodeXmlEntities(authorMatch?.[1] || 'Unknown Author').replace(/\s+/g, ' ');

      books.push({
        id: numId,
        title,
        author: rawAuthor || 'Unknown Author',
        summary: topicLabel && topicLabel !== 'Popular'
          ? `Free public-domain ${topicLabel.toLowerCase()} classic from Project Gutenberg.`
          : 'Free public-domain classic book from Project Gutenberg.',
        coverUrl: `https://www.gutenberg.org/cache/epub/${numId}/pg${numId}.cover.medium.jpg`,
        downloadCount: 0,
        subjects: topicLabel && topicLabel !== 'Popular' ? [topicLabel] : ['Classic'],
      });
    }

    const hasNext = /rel="next"/.test(xml);
    return {
      count: hasNext ? pageNum * 25 + 100 : (pageNum - 1) * 25 + books.length,
      page: pageNum,
      hasNext,
      books,
    };
  };

  const stripGutenbergBoilerplate = (rawText: string): string => {
    let text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const startMatch = text.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
    if (startMatch && startMatch.index !== undefined) {
      text = text.slice(startMatch.index + startMatch[0].length);
    }
    const endMatch = text.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
    if (endMatch && endMatch.index !== undefined) {
      text = text.slice(0, endMatch.index);
    }
    // Strip ASCII [Illustration: ...] tags that clutter plain-text classic openings
    text = text.replace(/\[Illustration:[\s\S]*?\]/gi, '');
    return text.replace(/^\s*\n+/g, '').trim();
  };

  const extractHeaderField = (rawText: string, field: string): string => {
    const header = rawText.slice(0, 4000);
    const re = new RegExp(`^${field}:\\s*(.+)$`, 'im');
    const m = header.match(re);
    return m?.[1] ? m[1].trim() : '';
  };

  const splitBookIntoChapters = (body: string): Array<{ title: string; content: string }> => {
    const cleaned = body.trim();
    if (!cleaned) return [{ title: 'Full Book', content: '' }];

    // Match classic chapter/part/letter/act headings at line start
    const headingRegex =
      /^(?:CHAPTER|CHAP\.|BOOK|PART|LETTER|ACT|SECTION|CANTO|STAVE|VOLUME)\s+(?:[IVXLCDM\d]+|[A-Z][a-z]+)(?:[.\s:—–-][^\n]{0,70})?$/gim;

    const matches: Array<{ index: number; end: number; title: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = headingRegex.exec(cleaned)) !== null) {
      const prevChar = m.index > 0 ? cleaned[m.index - 1] : '\n';
      if (prevChar !== '\n') continue;
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        title: m[0].replace(/\s+/g, ' ').trim(),
      });
    }

    const chapters: Array<{ title: string; content: string }> = [];
    // Filter out tiny Table of Contents hits by requiring meaningful content between headings
    if (matches.length >= 2) {
      const realMatches: typeof matches = [];
      for (let i = 0; i < matches.length; i++) {
        const nextStart = i + 1 < matches.length ? matches[i + 1].index : cleaned.length;
        const bodyLen = nextStart - matches[i].end;
        if (bodyLen >= 280) {
          realMatches.push(matches[i]);
        }
      }
      if (realMatches.length >= 2) {
        const intro = cleaned.slice(0, realMatches[0].index).trim();
        // Only keep Opening section when it has substantial prose (skip publisher/cover notes)
        if (intro.length >= 900) {
          chapters.push({ title: 'Opening', content: intro.slice(0, 60000) });
        }
        for (let i = 0; i < realMatches.length && chapters.length < 120; i++) {
          const cur = realMatches[i];
          const nextStart = i + 1 < realMatches.length ? realMatches[i + 1].index : cleaned.length;
          const content = cleaned.slice(cur.end, nextStart).trim();
          if (content.length > 0) {
            chapters.push({ title: cur.title, content });
          }
        }
        if (chapters.length >= 2) return chapters;
      }
    }

    // Fallback: split cleanly into comfortable ~9,000-character reading parts on paragraph breaks
    const paragraphs = cleaned.split(/\n{2,}/);
    const parts: Array<{ title: string; content: string }> = [];
    let chunk: string[] = [];
    let chunkLen = 0;
    const TARGET_LEN = 9000;

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      chunk.push(trimmed);
      chunkLen += trimmed.length + 2;
      if (chunkLen >= TARGET_LEN) {
        parts.push({
          title: `Part ${parts.length + 1}`,
          content: chunk.join('\n\n'),
        });
        chunk = [];
        chunkLen = 0;
        if (parts.length >= 120) break;
      }
    }
    if (chunk.length > 0 && parts.length < 120) {
      parts.push({
        title: parts.length === 0 ? 'Full Text' : `Part ${parts.length + 1}`,
        content: chunk.join('\n\n'),
      });
    }
    return parts.length > 0 ? parts : [{ title: 'Full Book', content: cleaned.slice(0, 60000) }];
  };

  app.get('/api/ebooks/public', async (req: Request, res: Response) => {
    try {
      const search = String(req.query.search || '').trim().slice(0, 100);
      const topic = String(req.query.topic || '').trim().slice(0, 60);
      const pageNum = Math.max(1, Math.min(50, Number(req.query.page) || 1));
      const isPopularBrowse =
        !search && (!topic || topic.toLowerCase() === 'all' || topic.toLowerCase() === 'popular');

      const cacheKey = `${search.toLowerCase()}|${topic.toLowerCase()}|${pageNum}`;
      const cached = publicEbooksCatalogCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json(cached.payload);
      }

      let payload: any = null;

      // For popular landing pages 1–2, try Gutendex first for rich summaries & download counts
      if (isPopularBrowse && pageNum <= 2) {
        try {
          const params = new URLSearchParams({
            languages: 'en',
            copyright: 'false',
            page: String(pageNum),
          });
          const apiRes = await fetch(`https://gutendex.com/books/?${params.toString()}`, {
            headers: { 'User-Agent': GUTENBERG_UA },
            signal: AbortSignal.timeout(5000),
          });
          if (apiRes.ok) {
            const data = (await apiRes.json()) as any;
            const results = Array.isArray(data?.results) ? data.results : [];
            const books = results
              .filter((row: any) => {
                const formats = row?.formats || {};
                return Boolean(
                  formats['text/plain; charset=utf-8'] ||
                    formats['text/plain; charset=us-ascii'] ||
                    formats['text/plain']
                );
              })
              .map((row: any) => {
                const formats = row?.formats || {};
                const rawAuthor = row?.authors?.[0]?.name || 'Unknown Author';
                const rawSummary =
                  Array.isArray(row?.summaries) && row.summaries[0]
                    ? String(row.summaries[0])
                        .replace(/\s*\(This is an automatically generated summary\.\)\s*/i, '')
                        .trim()
                    : Array.isArray(row?.subjects) && row.subjects.length > 0
                    ? row.subjects.slice(0, 2).join(' · ')
                    : 'Public-domain classic book.';
                const coverUrl =
                  typeof formats['image/jpeg'] === 'string' &&
                  formats['image/jpeg'].startsWith('https://')
                    ? formats['image/jpeg']
                    : `https://www.gutenberg.org/cache/epub/${Number(row.id)}/pg${Number(row.id)}.cover.medium.jpg`;
                return {
                  id: Number(row.id),
                  title: String(row.title || 'Untitled Book').trim(),
                  author: formatAuthorName(rawAuthor),
                  summary: rawSummary,
                  coverUrl,
                  downloadCount: Number(row.download_count || 0),
                  subjects: Array.isArray(row?.subjects) ? row.subjects.slice(0, 4) : [],
                };
              });
            if (books.length > 0) {
              payload = {
                count: Number(data?.count || books.length),
                page: pageNum,
                hasNext: Boolean(data?.next),
                books,
              };
            }
          }
        } catch {
          // Fall through cleanly to Project Gutenberg OPDS below
        }
      }

      // Project Gutenberg official OPDS feed (fast & reliable for search, topics, and pagination)
      if (!payload) {
        const queryParts: string[] = [];
        if (search) queryParts.push(search);
        if (!isPopularBrowse && topic) queryParts.push(topic.toLowerCase());
        queryParts.push('l.en');

        const pgParams = new URLSearchParams({
          query: queryParts.join(' '),
          sort_order: 'downloads',
          start_index: String((pageNum - 1) * 25 + 1),
        });
        const pgRes = await fetch(
          `https://www.gutenberg.org/ebooks/search.opds/?${pgParams.toString()}`,
          {
            headers: { 'User-Agent': GUTENBERG_UA },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (!pgRes.ok) {
          return res.status(502).json({ error: 'Could not reach the free book library right now.' });
        }
        const xml = await pgRes.text();
        payload = parseGutenbergOpdsCatalog(xml, pageNum, topic || 'Popular');
      }

      publicEbooksCatalogCache.set(cacheKey, {
        expiresAt: Date.now() + EBOOKS_CATALOG_TTL_MS,
        payload,
      });
      if (publicEbooksCatalogCache.size > 40) {
        const oldestKey = publicEbooksCatalogCache.keys().next().value;
        if (oldestKey) publicEbooksCatalogCache.delete(oldestKey);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(502).json({
        error:
          err?.name === 'TimeoutError'
            ? 'The free book library took too long to respond.'
            : 'Could not load free books right now.',
      });
    }
  });

  app.get('/api/ebooks/public/:id', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!/^\d{1,8}$/.test(id)) {
        return res.status(400).json({ error: 'Invalid book ID.' });
      }

      const cached = publicEbookContentCache.get(id);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json(cached.payload);
      }

      const txtCandidates = [
        `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
        `https://www.gutenberg.org/files/${id}/${id}-0.txt`,
      ];

      // Fetch OPDS metadata and full plain text directly from Project Gutenberg in parallel
      const opdsPromise = fetch(`https://www.gutenberg.org/ebooks/${id}.opds`, {
        headers: { 'User-Agent': GUTENBERG_UA },
        signal: AbortSignal.timeout(8000),
      })
        .then(r => (r.ok ? r.text() : ''))
        .catch(() => '');

      let rawBookText = '';
      for (const url of txtCandidates) {
        try {
          const txtRes = await fetch(url, {
            headers: { 'User-Agent': GUTENBERG_UA },
            signal: AbortSignal.timeout(15000),
          });
          if (txtRes.ok) {
            const text = await txtRes.text();
            if (text.length > 200) {
              rawBookText = text;
              break;
            }
          }
        } catch {
          // Try fallback plain-text URL
        }
      }

      const opdsXml = await opdsPromise;

      if (!rawBookText) {
        return res.status(404).json({ error: 'Book text could not be found in the free library.' });
      }

      // Guard against non-public-domain entries if explicitly flagged copyrighted in OPDS
      if (opdsXml && /Copyrighted\./i.test(opdsXml) && !/Public domain/i.test(opdsXml)) {
        return res.status(403).json({ error: 'Only public-domain books can be loaded.' });
      }

      const headerTitle = extractHeaderField(rawBookText, 'Title');
      const headerAuthor = extractHeaderField(rawBookText, 'Author');
      const opdsTitleRaw = decodeXmlEntities(
        opdsXml.match(/<feed[^>]*>[\s\S]*?<title>([\s\S]*?)<\/title>/)?.[1] || ''
      );
      let opdsTitle = opdsTitleRaw;
      let opdsAuthor = '';
      if (opdsTitleRaw.includes(' by ')) {
        const splitIdx = opdsTitleRaw.lastIndexOf(' by ');
        opdsTitle = opdsTitleRaw.slice(0, splitIdx).trim();
        opdsAuthor = opdsTitleRaw.slice(splitIdx + 4).trim();
      }

      const MAX_BOOK_CHARS = 1_800_000;
      const body = stripGutenbergBoilerplate(rawBookText).slice(0, MAX_BOOK_CHARS);
      const chapters = splitBookIntoChapters(body);

      const finalTitle = (headerTitle || opdsTitle || 'Untitled Book').trim();
      const finalAuthor = formatAuthorName(headerAuthor || opdsAuthor || 'Unknown Author');

      const payload = {
        id: Number(id),
        title: finalTitle,
        author: finalAuthor,
        summary: 'Public-domain classic from Project Gutenberg.',
        coverUrl: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`,
        totalChapters: chapters.length,
        chapters,
        truncated: rawBookText.length > MAX_BOOK_CHARS,
      };

      publicEbookContentCache.set(id, {
        expiresAt: Date.now() + EBOOKS_CONTENT_TTL_MS,
        payload,
      });
      if (publicEbookContentCache.size > 12) {
        const oldestKey = publicEbookContentCache.keys().next().value;
        if (oldestKey) publicEbookContentCache.delete(oldestKey);
      }

      return res.json(payload);
    } catch (err: any) {
      return res.status(502).json({
        error:
          err?.name === 'TimeoutError'
            ? 'Book download timed out. Please try again.'
            : 'Could not open this book right now.',
      });
    }
  });

  // ── Free Human-Narrated Public-Domain Audiobooks (LibriVox via Internet Archive) ──
  const audiobooksCatalogCache = new Map<string, { expiresAt: number; payload: any }>();
  const audiobookDetailCache = new Map<string, { expiresAt: number; payload: any }>();
  const AUDIOBOOKS_CATALOG_TTL_MS = 15 * 60 * 1000;
  const AUDIOBOOK_DETAIL_TTL_MS = 60 * 60 * 1000;

  const stripHtmlToPlain = (raw: string): string => {
    const plain = String(raw || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/p>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
    const boilerIdx = plain.search(/For further information,\s*including links/i);
    return (boilerIdx > 40 ? plain.slice(0, boilerIdx) : plain).trim();
  };

  const formatDurationFromRaw = (raw: any): string => {
    const str = String(raw || '').trim();
    if (!str) return '';
    if (/^\d+:\d{2}(:\d{2})?$/.test(str)) return str;
    const secs = Number(str);
    if (!Number.isFinite(secs) || secs <= 0) return '';
    const total = Math.round(secs);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const parseDurationSeconds = (raw: any): number => {
    const str = String(raw || '').trim();
    if (!str) return 0;
    if (/^\d+(\.\d+)?$/.test(str)) return Math.round(Number(str));
    const parts = str.split(':').map(n => Number(n));
    if (parts.some(n => !Number.isFinite(n))) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return 0;
  };

  const sanitizeIaQuery = (input: string): string =>
    String(input || '')
      .replace(/[():"[\]{}^~*?!\\/+|&]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

  app.get('/api/audiobooks', async (req: Request, res: Response) => {
    try {
      const search = sanitizeIaQuery(String(req.query.search || ''));
      const topic = sanitizeIaQuery(String(req.query.topic || ''));
      const pageNum = Math.max(1, Math.min(30, Number(req.query.page) || 1));
      const rows = 24;

      const cacheKey = `${search.toLowerCase()}|${topic.toLowerCase()}|${pageNum}`;
      const cached = audiobooksCatalogCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json(cached.payload);
      }

      const clauses = [
        'collection:librivoxaudio',
        'mediatype:audio',
        '(language:English OR language:eng)',
      ];
      if (topic && topic.toLowerCase() !== 'popular' && topic.toLowerCase() !== 'all') {
        clauses.push(`(subject:"${topic}" OR description:"${topic}" OR title:"${topic}")`);
      }
      if (search) {
        clauses.push(`(title:(${search}) OR creator:(${search}))`);
      }

      const params = new URLSearchParams({
        q: clauses.join(' AND '),
        'sort[]': 'downloads desc',
        rows: String(rows),
        page: String(pageNum),
        output: 'json',
      });
      for (const field of ['identifier', 'title', 'creator', 'downloads', 'runtime', 'description']) {
        params.append('fl[]', field);
      }

      const apiRes = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`, {
        headers: { 'User-Agent': GUTENBERG_UA },
        signal: AbortSignal.timeout(12000),
      });
      if (!apiRes.ok) {
        return res.status(502).json({ error: 'Could not reach the audiobook library right now.' });
      }
      const data = (await apiRes.json()) as any;
      const docs = Array.isArray(data?.response?.docs) ? data.response.docs : [];
      const total = Number(data?.response?.numFound || docs.length);

      const audiobooks = docs
        .filter((doc: any) => typeof doc?.identifier === 'string' && /^[A-Za-z0-9_.-]{2,120}$/.test(doc.identifier))
        .map((doc: any) => {
          const id = String(doc.identifier);
          const creatorRaw = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
          const descRaw = Array.isArray(doc.description) ? doc.description[0] : doc.description;
          return {
            id,
            title: String(Array.isArray(doc.title) ? doc.title[0] : doc.title || 'Untitled Audiobook').trim(),
            author: String(creatorRaw || 'LibriVox Author').trim(),
            description: stripHtmlToPlain(descRaw || '').slice(0, 260) || 'Free human-narrated classic audiobook.',
            runtime: formatDurationFromRaw(doc.runtime),
            downloads: Number(doc.downloads || 0),
            coverUrl: `https://archive.org/services/img/${encodeURIComponent(id)}`,
          };
        });

      const payload = {
        count: total,
        page: pageNum,
        hasNext: pageNum * rows < total && audiobooks.length > 0,
        audiobooks,
      };

      audiobooksCatalogCache.set(cacheKey, {
        expiresAt: Date.now() + AUDIOBOOKS_CATALOG_TTL_MS,
        payload,
      });
      if (audiobooksCatalogCache.size > 40) {
        const oldestKey = audiobooksCatalogCache.keys().next().value;
        if (oldestKey) audiobooksCatalogCache.delete(oldestKey);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(502).json({
        error:
          err?.name === 'TimeoutError'
            ? 'The audiobook library took too long to respond.'
            : 'Could not load audiobooks right now.',
      });
    }
  });

  app.get('/api/audiobooks/:id', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!/^[A-Za-z0-9_.-]{2,120}$/.test(id)) {
        return res.status(400).json({ error: 'Invalid audiobook ID.' });
      }

      const cached = audiobookDetailCache.get(id);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json(cached.payload);
      }

      const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`, {
        headers: { 'User-Agent': GUTENBERG_UA },
        signal: AbortSignal.timeout(12000),
      });
      if (!metaRes.ok) {
        return res.status(404).json({ error: 'Audiobook not found.' });
      }
      const meta = (await metaRes.json()) as any;
      const md = meta?.metadata || {};
      const collectionsRaw = md.collection;
      const collections = Array.isArray(collectionsRaw)
        ? collectionsRaw.map((c: any) => String(c).toLowerCase())
        : [String(collectionsRaw || '').toLowerCase()];

      // Only serve verified public-domain LibriVox recordings
      if (!collections.some((c: string) => c.includes('librivox'))) {
        return res.status(403).json({ error: 'Only public-domain LibriVox audiobooks are supported.' });
      }

      const allFiles = Array.isArray(meta?.files) ? meta.files : [];
      const mp3_64 = allFiles.filter(
        (f: any) => typeof f?.name === 'string' && /\.mp3$/i.test(f.name) && f.format === '64Kbps MP3'
      );
      const mp3_128 = allFiles.filter(
        (f: any) => typeof f?.name === 'string' && /\.mp3$/i.test(f.name) && f.format === '128Kbps MP3'
      );
      const mp3_vbr = allFiles.filter(
        (f: any) =>
          typeof f?.name === 'string' &&
          /\.mp3$/i.test(f.name) &&
          f.format === 'VBR MP3' &&
          !/_64kb\.mp3$|_128kb\.mp3$/i.test(f.name)
      );

      const chosen = mp3_64.length > 0 ? mp3_64 : mp3_vbr.length > 0 ? mp3_vbr : mp3_128;
      if (chosen.length === 0) {
        return res.status(404).json({ error: 'No audio chapters were found for this audiobook.' });
      }

      const parseTrackNum = (f: any): number => {
        const raw = String(f?.track || '').split('/')[0].trim();
        if (/^\d+$/.test(raw)) return Number(raw);
        return Number.MAX_SAFE_INTEGER;
      };

      const sorted = [...chosen].sort((a: any, b: any) => {
        const ta = parseTrackNum(a);
        const tb = parseTrackNum(b);
        if (ta !== tb) return ta - tb;
        return String(a.name).localeCompare(String(b.name), undefined, { numeric: true });
      });

      const tracks = sorted.slice(0, 150).map((f: any, idx: number) => {
        const encodedPath = String(f.name)
          .split('/')
          .map(seg => encodeURIComponent(seg))
          .join('/');
        const fallbackTitle = String(f.name)
          .replace(/^.*\//, '')
          .replace(/(_64kb|_128kb)?\.mp3$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim();
        return {
          number: idx + 1,
          title: String(f.title || fallbackTitle || `Chapter ${idx + 1}`).trim(),
          duration: formatDurationFromRaw(f.length),
          durationSec: parseDurationSeconds(f.length),
          url: `https://archive.org/download/${encodeURIComponent(id)}/${encodedPath}`,
        };
      });

      const creatorRaw = Array.isArray(md.creator) ? md.creator[0] : md.creator;
      const descRaw = Array.isArray(md.description) ? md.description[0] : md.description;

      const payload = {
        id,
        title: String(Array.isArray(md.title) ? md.title[0] : md.title || 'Untitled Audiobook').trim(),
        author: String(creatorRaw || 'LibriVox Author').trim(),
        runtime: formatDurationFromRaw(md.runtime),
        description: stripHtmlToPlain(descRaw || '').slice(0, 500) || 'Free public-domain human-narrated audiobook from LibriVox.',
        coverUrl: `https://archive.org/services/img/${encodeURIComponent(id)}`,
        totalTracks: tracks.length,
        tracks,
      };

      audiobookDetailCache.set(id, {
        expiresAt: Date.now() + AUDIOBOOK_DETAIL_TTL_MS,
        payload,
      });
      if (audiobookDetailCache.size > 24) {
        const oldestKey = audiobookDetailCache.keys().next().value;
        if (oldestKey) audiobookDetailCache.delete(oldestKey);
      }
      return res.json(payload);
    } catch (err: any) {
      return res.status(502).json({
        error:
          err?.name === 'TimeoutError'
            ? 'Audiobook details timed out. Please try again.'
            : 'Could not open this audiobook right now.',
      });
    }
  });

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

    app.get(/^\/trade(?:\/.*)?$/, async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!isTradeHtmlRequest(req.path || '')) {
          next();
          return;
        }
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'trade.html'), 'utf-8');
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
    const distTradeHtml = path.join(distDir, 'trade.html');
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

    // Handle /trade and /trade/* HTML routes BEFORE express.static so dist/trade/ directory never triggers a redirect
    app.get(/^\/trade(?:\/.*)?$/, (req: Request, res: Response, next: NextFunction) => {
      if (!isTradeHtmlRequest(req.path || '')) {
        next();
        return;
      }
      if (fs.existsSync(distTradeHtml)) {
        res.status(200).sendFile(distTradeHtml);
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
