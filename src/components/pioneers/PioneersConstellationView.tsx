import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PioneerRecord, PioneerVisibility } from '../../types/pioneers';
import {
  PIONEERS_SYNC_EVENT,
  PioneerPayload,
  createPioneer,
  deletePioneer,
  fetchAdminPioneers,
  fetchPublicPioneers,
  updatePioneer,
  updatePioneersVisibility,
} from '../../services/pioneersService';
import { sanitizeMediaSrc } from '../../utils/safeUrl';
import { PioneerEditorModal } from './PioneerEditorModal';
import {
  ArrowLeft,
  Calendar,
  Globe,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

interface PioneersConstellationViewProps {
  isOwner: boolean;
  onBack: () => void;
}

interface OrbitParams {
  id: string;
  baseAngle: number;
  speed: number; // radians/sec
  direction: 1 | -1;
  radiusXRatio: number; // fraction of stage min-half-dimension
  radiusYRatio: number;
  tiltX: number; // inclination radians
  rollZ: number; // orbital plane rotation radians
  sizePx: number;
}

interface StarMote {
  x: number;
  y: number;
  size: number;
  alpha: number;
  speed: number;
  phase: number;
  isGold: boolean;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildOrbitParams(
  pioneer: PioneerRecord,
  index: number,
  total: number
): OrbitParams {
  const rand = seededRand(hashString(`${pioneer.id}_${pioneer.name}`));
  const ringLayer = total <= 1 ? 0 : index % 3;
  const rxBase = [0.64, 0.84, 1.02][ringLayer] + rand() * 0.14;
  const ryBase = [0.34, 0.44, 0.54][ringLayer] + rand() * 0.1;
  const direction: 1 | -1 = index % 2 === 0 ? 1 : -1;
  const speed = 0.095 + (2 - ringLayer) * 0.032 + rand() * 0.04;
  const baseAngle =
    (index / Math.max(1, total)) * Math.PI * 2 + (rand() - 0.5) * 0.45;
  const tiltX = ((rand() - 0.5) * 58 * Math.PI) / 180;
  const rollZ = (((index * 47 + rand() * 28) % 180) - 90) * (Math.PI / 180);
  const sizePx = Math.round(54 + rand() * 26);

  return {
    id: pioneer.id,
    baseAngle,
    speed,
    direction,
    radiusXRatio: rxBase,
    radiusYRatio: ryBase,
    tiltX,
    rollZ,
    sizePx,
  };
}

function formatJoinedDate(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }
  const dt = new Date(trimmed);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return trimmed;
}

export const PioneersConstellationView: React.FC<PioneersConstellationViewProps> = ({
  isOwner,
  onBack,
}) => {
  const [visibility, setVisibility] = useState<PioneerVisibility>('private');
  const [pioneers, setPioneers] = useState<PioneerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPioneer, setEditingPioneer] = useState<PioneerRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [tetherLine, setTetherLine] = useState<{ x2: number; y2: number } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const starCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const nodeRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const angleRefs = useRef<Map<string, number>>(new Map());
  const selectedIdRef = useRef<string | null>(null);
  const reducedMotionRef = useRef(false);

  selectedIdRef.current = selectedId;

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast(prev => (prev === message ? '' : prev));
    }, 3000);
  }, []);

  const loadState = useCallback(async () => {
    try {
      const next = isOwner
        ? await fetchAdminPioneers()
        : await fetchPublicPioneers();
      setVisibility(next.visibility);
      setPioneers(next.pioneers);
    } catch {
      try {
        const pub = await fetchPublicPioneers();
        setVisibility(pub.visibility);
        setPioneers(pub.pioneers);
      } catch {
        // Leave empty gracefully
      }
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadState();
    const onSync = () => void loadState();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'momicore_pioneers_sync') void loadState();
    };
    const onFocus = () => {
      if (document.visibilityState === 'visible') void loadState();
    };
    window.addEventListener(PIONEERS_SYNC_EVENT, onSync);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener(PIONEERS_SYNC_EVENT, onSync);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadState]);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = Boolean(mq?.matches);
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, []);

  // Close dossier on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editorOpen) {
          setEditorOpen(false);
          setEditingPioneer(null);
        } else if (selectedId) {
          setSelectedId(null);
          setConfirmDeleteId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorOpen, selectedId]);

  const orbits = useMemo(() => {
    const list = pioneers.map((p, i) => buildOrbitParams(p, i, pioneers.length));
    list.forEach(o => {
      if (!angleRefs.current.has(o.id)) {
        angleRefs.current.set(o.id, o.baseAngle);
      }
    });
    return list;
  }, [pioneers]);

  const orbitMap = useMemo(() => {
    const m = new Map<string, OrbitParams>();
    orbits.forEach(o => m.set(o.id, o));
    return m;
  }, [orbits]);

  const canViewConstellation = isOwner || visibility === 'public';
  const selectedPioneer = useMemo(
    () => pioneers.find(p => p.id === selectedId) || null,
    [pioneers, selectedId]
  );

  // Ambient emerald & gold stardust canvas
  useEffect(() => {
    const canvas = starCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rand = seededRand(13012026);
    const stars: StarMote[] = Array.from({ length: 110 }, () => ({
      x: rand(),
      y: rand(),
      size: 0.7 + rand() * 1.9,
      alpha: 0.14 + rand() * 0.56,
      speed: 0.004 + rand() * 0.012,
      phase: rand() * Math.PI * 2,
      isGold: rand() > 0.34,
    }));

    let rafId = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (nowMs: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const t = nowMs / 1000;
      ctx.clearRect(0, 0, w, h);

      for (const s of stars) {
        const twinkle = 0.62 + 0.38 * Math.sin(t * (1.1 + s.speed * 40) + s.phase);
        const driftY = reducedMotionRef.current ? 0 : Math.sin(t * s.speed * 18 + s.phase) * 9;
        const px = s.x * w;
        const py = (s.y * h + driftY + h) % h;
        ctx.beginPath();
        ctx.arc(px, py, s.size, 0, Math.PI * 2);
        ctx.fillStyle = s.isGold
          ? `rgba(232, 197, 110, ${(s.alpha * twinkle).toFixed(3)})`
          : `rgba(52, 211, 153, ${(s.alpha * twinkle * 0.85).toFixed(3)})`;
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // 3D Orbital Engine — mutates DOM transforms directly at 60fps for silk-smooth motion
  useEffect(() => {
    if (!canViewConstellation || pioneers.length === 0) {
      setTetherLine(null);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const stage = stageRef.current;
      const rect = stage?.getBoundingClientRect();
      const stageW = rect?.width || window.innerWidth;
      const stageH = rect?.height || window.innerHeight;
      const isCompact = stageW < 640;
      const baseUnit = Math.min(stageW * (isCompact ? 0.43 : 0.37), stageH * (isCompact ? 0.34 : 0.39), 340);
      const activeSelectedId = selectedIdRef.current;
      const motionScale = reducedMotionRef.current ? 0.12 : activeSelectedId ? 0.24 : 1;

      let pausedCoords: { x2: number; y2: number } | null = null;

      for (const pioneer of pioneers) {
        const orbit = orbitMap.get(pioneer.id);
        const el = nodeRefs.current.get(pioneer.id);
        if (!orbit || !el) continue;

        const isPaused = pioneer.id === activeSelectedId;
        const currentAngle = angleRefs.current.get(pioneer.id) ?? orbit.baseAngle;
        const nextAngle = isPaused
          ? currentAngle
          : currentAngle + orbit.speed * orbit.direction * dt * motionScale;
        angleRefs.current.set(pioneer.id, nextAngle);

        const rx = baseUnit * orbit.radiusXRatio;
        const ry = baseUnit * orbit.radiusYRatio;

        // 3D ellipse coordinates
        const x0 = Math.cos(nextAngle) * rx;
        const y0 = Math.sin(nextAngle) * ry;

        // Apply inclination (X-axis tilt) for realistic depth crossing
        const y1 = y0 * Math.cos(orbit.tiltX);
        const z1 = Math.sin(nextAngle) * Math.sin(orbit.tiltX) + Math.sin(nextAngle) * 0.72;
        const depth = Math.max(-1, Math.min(1, z1 / 1.4)); // -1 (far behind logo) -> +1 (near front)

        // Apply roll (Z-axis orbital plane tilt)
        const cosR = Math.cos(orbit.rollZ);
        const sinR = Math.sin(orbit.rollZ);
        const screenX = x0 * cosR - y1 * sinR;
        const screenY = x0 * sinR + y1 * cosR;

        // Depth perspective scaling, opacity & layering around central logo (z=20)
        const baseScale = 0.66 + (depth + 1) * 0.29; // 0.66 -> 1.24
        const sizeFactor = isCompact ? 0.76 : 1;
        const finalScale = isPaused ? Math.max(1.22, baseScale * 1.16) : baseScale * sizeFactor;
        const opacity = isPaused
          ? 1
          : activeSelectedId
          ? Math.max(0.28, (0.48 + (depth + 1) * 0.26) * 0.65)
          : 0.56 + (depth + 1) * 0.22;
        const zIndex = isPaused ? 35 : depth >= -0.02 ? 24 + Math.round(depth * 6) : 10 + Math.round((depth + 1) * 4);

        el.style.transform = `translate(-50%, -50%) translate3d(${screenX.toFixed(2)}px, ${screenY.toFixed(2)}px, 0) scale(${finalScale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(zIndex);

        if (isPaused) {
          pausedCoords = { x2: screenX, y2: screenY };
        }
      }

      setTetherLine(prev => {
        if (!pausedCoords && !prev) return null;
        if (!pausedCoords) return null;
        if (
          prev &&
          Math.abs(prev.x2 - pausedCoords.x2) < 0.8 &&
          Math.abs(prev.y2 - pausedCoords.y2) < 0.8
        ) {
          return prev;
        }
        return pausedCoords;
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [canViewConstellation, pioneers, orbitMap]);

  const handleToggleVisibility = async () => {
    if (!isOwner || togglingVisibility) return;
    const next: PioneerVisibility = visibility === 'public' ? 'private' : 'public';
    setTogglingVisibility(true);
    try {
      const updated = await updatePioneersVisibility(next);
      setVisibility(updated.visibility);
      setPioneers(updated.pioneers);
      showToast(
        next === 'public'
          ? 'Pioneers is now Public — visible to everyone.'
          : 'Pioneers is now Private — visible only to you.'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not change visibility.');
    } finally {
      setTogglingVisibility(false);
    }
  };

  const handleSavePioneer = async (payload: PioneerPayload, editingId?: string) => {
    if (editingId) {
      const res = await updatePioneer(editingId, payload);
      setPioneers(res.state.pioneers);
      setVisibility(res.state.visibility);
      showToast(`${res.pioneer.name} updated.`);
    } else {
      const res = await createPioneer(payload);
      setPioneers(res.state.pioneers);
      setVisibility(res.state.visibility);
      showToast(`${res.pioneer.name} joined the constellation.`);
    }
    setEditingPioneer(null);
  };

  const handleDeletePioneer = async (pioneer: PioneerRecord) => {
    try {
      const next = await deletePioneer(pioneer.id);
      setPioneers(next.pioneers);
      setVisibility(next.visibility);
      if (selectedId === pioneer.id) setSelectedId(null);
      setConfirmDeleteId(null);
      showToast(`${pioneer.name} removed.`);
    } catch (err: any) {
      showToast(err?.message || 'Could not remove pioneer.');
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-[#020A07] text-[#FBF2DA] select-none flex flex-col">
      {/* Layered deep emerald & obsidian radial nebula atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 48%, rgba(16, 102, 74, 0.34) 0%, rgba(6, 42, 30, 0.28) 38%, rgba(2, 10, 7, 0.96) 78%), radial-gradient(circle at 22% 18%, rgba(212, 175, 90, 0.08) 0%, transparent 45%), radial-gradient(circle at 80% 82%, rgba(20, 118, 86, 0.16) 0%, transparent 50%)',
        }}
      />

      {/* Ambient twinkling gold & emerald stardust */}
      <canvas
        ref={starCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Subtle architectural vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 42%, rgba(1, 5, 4, 0.72) 100%)',
        }}
      />

      {/* Floating Minimal Top Bar */}
      <header className="relative z-40 px-4 sm:px-7 h-16 sm:h-[72px] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Return to MomiCore"
          className="min-h-[40px] px-3.5 rounded-full border border-[#D4AF5A]/28 bg-[#031710]/70 hover:bg-[#06291D]/85 backdrop-blur-md text-[#F4D992] text-xs font-medium inline-flex items-center gap-2 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Back</span>
        </button>

        <div className="text-center pointer-events-none">
          <p className="font-label text-[9px] sm:text-[10px] uppercase tracking-[0.34em] text-[#D4AF5A]/90">
            MomiCore
          </p>
          <h1
            className="font-display text-lg sm:text-xl font-bold tracking-[0.04em] bg-clip-text text-transparent"
            style={{
              backgroundImage:
                'linear-gradient(180deg, #FFF7E0 0%, #E7C36A 56%, #B48426 100%)',
            }}
          >
            Pioneers
          </h1>
        </div>

        {/* Owner-Only Instant Public / Private Toggle + Add Pioneer */}
        {isOwner ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleVisibility()}
              disabled={togglingVisibility}
              aria-label={
                visibility === 'public'
                  ? 'Pioneers is Public. Click to switch to Private.'
                  : 'Pioneers is Private. Click to switch to Public.'
              }
              className={`min-h-[38px] px-3 rounded-full border backdrop-blur-md text-[11px] font-bold inline-flex items-center gap-1.5 transition active:scale-95 disabled:opacity-60 ${
                visibility === 'public'
                  ? 'border-emerald-400/55 bg-emerald-950/75 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.22)]'
                  : 'border-[#D4AF5A]/45 bg-[#0B1713]/80 text-[#E8C56E]'
              }`}
            >
              {togglingVisibility ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : visibility === 'public' ? (
                <Globe className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>{visibility === 'public' ? 'Public' : 'Private'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingPioneer(null);
                setEditorOpen(true);
              }}
              aria-label="Add Pioneer"
              className="min-h-[38px] px-3.5 rounded-full bg-gradient-to-b from-[#F4D279] to-[#BE9029] text-[#1C1400] shadow-[0_3px_0_#72520F,0_0_24px_rgba(212,175,90,0.26)] active:translate-y-[2px] text-[11px] font-bold inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
              <span className="hidden sm:inline">Add Pioneer</span>
            </button>
          </div>
        ) : (
          <div className="w-10 sm:w-20" aria-hidden="true" />
        )}
      </header>

      {/* Main 3D Orbital Stage */}
      <main
        ref={stageRef}
        onClick={() => {
          if (selectedId) {
            setSelectedId(null);
            setConfirmDeleteId(null);
          }
        }}
        className="relative flex-1 w-full flex items-center justify-center overflow-hidden"
        style={{ perspective: '1100px' }}
      >
        {/* Ultra-thin atmospheric 3D orbital rings */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
        >
          <div
            className="absolute w-[250px] h-[250px] sm:w-[390px] sm:h-[390px] rounded-full border border-[#D4AF5A]/18"
            style={{
              transform: 'rotateX(68deg) rotateZ(-14deg)',
              boxShadow: '0 0 40px rgba(16, 130, 92, 0.14)',
            }}
          />
          <div
            className="absolute w-[340px] h-[340px] sm:w-[540px] sm:h-[540px] rounded-full border border-emerald-400/14"
            style={{
              transform: 'rotateX(62deg) rotateZ(26deg)',
            }}
          />
          <div
            className="absolute w-[440px] h-[440px] sm:w-[690px] sm:h-[690px] rounded-full border border-dashed border-[#D4AF5A]/12"
            style={{
              transform: 'rotateX(70deg) rotateZ(-36deg)',
            }}
          />
        </div>

        {/* Luminous gold tether connecting untouched central logo to paused portrait */}
        {selectedPioneer && tetherLine && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full z-[18]"
          >
            <defs>
              <linearGradient id="pioneerTether" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(212,175,90,0.08)" />
                <stop offset="50%" stopColor="rgba(244,210,121,0.55)" />
                <stop offset="100%" stopColor="rgba(244,210,121,0.92)" />
              </linearGradient>
            </defs>
            <line
              x1="50%"
              y1="50%"
              x2={`calc(50% + ${tetherLine.x2}px)`}
              y2={`calc(50% + ${tetherLine.y2}px)`}
              stroke="url(#pioneerTether)"
              strokeWidth="1.25"
              strokeDasharray="4 4"
            />
          </svg>
        )}

        {/* Central Untouched Original MomiCore Logo */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center justify-center"
          aria-hidden="true"
        >
          <div
            className="absolute w-36 h-36 sm:w-48 sm:h-48 rounded-full blur-2xl opacity-65"
            style={{
              background:
                'radial-gradient(circle, rgba(212,175,90,0.28) 0%, rgba(16,130,92,0.26) 52%, transparent 76%)',
            }}
          />
          <div className="relative w-24 h-24 sm:w-32 sm:h-32 md:w-36 md:h-36 rounded-full flex items-center justify-center shadow-[0_0_55px_rgba(212,175,90,0.28),0_0_95px_rgba(16,120,86,0.3)]">
            <img
              src="/logo.png"
              alt="MomiCore"
              draggable={false}
              className="w-full h-full object-contain"
            />
          </div>
        </div>

        {/* Orbiting Pioneer Portraits */}
        {canViewConstellation &&
          pioneers.map(pioneer => {
            const orbit = orbitMap.get(pioneer.id);
            const sizePx = orbit?.sizePx ?? 64;
            const isSelected = selectedId === pioneer.id;
            const portraitSrc = sanitizeMediaSrc(pioneer.imageUrl, '');

            return (
              <button
                key={pioneer.id}
                ref={el => {
                  if (el) nodeRefs.current.set(pioneer.id, el);
                  else nodeRefs.current.delete(pioneer.id);
                }}
                type="button"
                aria-label={`${pioneer.name} — tap to pause and view details`}
                aria-pressed={isSelected}
                onClick={e => {
                  e.stopPropagation();
                  setConfirmDeleteId(null);
                  setSelectedId(prev => (prev === pioneer.id ? null : pioneer.id));
                }}
                style={{
                  width: `${sizePx}px`,
                  height: `${sizePx}px`,
                  willChange: 'transform, opacity',
                }}
                className="group absolute left-1/2 top-1/2 rounded-full focus:outline-none cursor-pointer"
              >
                {/* Outer emerald/gold celestial halo (never touches or filters the portrait itself) */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -inset-1.5 rounded-full transition-opacity duration-300 ${
                    isSelected
                      ? 'opacity-100 bg-gradient-to-tr from-[#D4AF5A]/65 via-emerald-400/45 to-[#FFF3CE]/70 blur-[6px]'
                      : 'opacity-0 group-hover:opacity-80 bg-[#D4AF5A]/45 blur-[5px]'
                  }`}
                />
                <span
                  className={`relative block w-full h-full rounded-full overflow-hidden border transition-all duration-300 ${
                    isSelected
                      ? 'border-[#F7DA88] ring-2 ring-[#F7DA88]/65 shadow-[0_0_32px_rgba(244,210,121,0.55)]'
                      : 'border-[#D4AF5A]/65 group-hover:border-[#F7DA88] shadow-[0_10px_28px_rgba(0,0,0,0.68),0_0_16px_rgba(16,130,92,0.3)]'
                  }`}
                >
                  <img
                    src={portraitSrc}
                    alt={pioneer.name}
                    draggable={false}
                    className="w-full h-full object-cover object-top"
                  />
                </span>
              </button>
            );
          })}

        {/* Serene States (Loading / Private Archive / Awaiting First Pioneers) */}
        {loading && (
          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 text-xs font-label tracking-[0.16em] uppercase text-[#D4AF5A]/80">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Aligning constellation</span>
          </div>
        )}

        {!loading && !canViewConstellation && (
          <div className="absolute bottom-14 sm:bottom-16 left-1/2 -translate-x-1/2 z-30 w-[90vw] max-w-sm text-center space-y-2 px-5 py-4 rounded-3xl border border-[#D4AF5A]/22 bg-[#03140E]/72 backdrop-blur-md">
            <div className="inline-flex items-center gap-1.5 font-label text-[10px] uppercase tracking-[0.22em] text-[#D4AF5A]">
              <Lock className="w-3 h-3" />
              <span>Private Archive</span>
            </div>
            <p className="font-display text-lg text-[#FBF2DA]">
              Held behind the emerald veil.
            </p>
            <p className="text-xs text-[#9BBBAE] leading-relaxed">
              This constellation is currently private. Check back when its doors open.
            </p>
          </div>
        )}

        {!loading && canViewConstellation && pioneers.length === 0 && (
          <div className="absolute bottom-12 sm:bottom-16 left-1/2 -translate-x-1/2 z-30 w-[90vw] max-w-md text-center space-y-3 px-6 py-4 rounded-3xl border border-[#D4AF5A]/22 bg-[#03140E]/68 backdrop-blur-md">
            <p className="font-display text-lg sm:text-xl text-[#FBF2DA]">
              Awaiting the first Pioneers
            </p>
            <p className="text-xs text-[#A3C2B4] leading-relaxed">
              {isOwner
                ? 'Upload each pioneer’s original portrait, exact name, and joining details to awaken the constellation.'
                : 'The founding orbits are quiet for now. Pioneers will appear here as they are enshrined.'}
            </p>
            {isOwner && (
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setEditingPioneer(null);
                  setEditorOpen(true);
                }}
                className="min-h-[40px] px-5 rounded-full bg-gradient-to-b from-[#F4D279] to-[#BE9029] text-[#1C1400] shadow-[0_3px_0_#72520F] active:translate-y-[2px] text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Pioneer</span>
              </button>
            )}
          </div>
        )}

        {/* Quiet whisper hint when constellation is active and no portrait is paused */}
        {!loading && canViewConstellation && pioneers.length > 0 && !selectedPioneer && (
          <div className="pointer-events-none absolute bottom-6 sm:bottom-8 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full border border-[#D4AF5A]/18 bg-[#020E0A]/55 backdrop-blur-sm">
            <p className="font-label text-[10px] uppercase tracking-[0.22em] text-[#D8C188]/85 whitespace-nowrap">
              Tap any portrait to pause &amp; reveal
            </p>
          </div>
        )}

        {/* Floating Pioneer Dossier Card (when a portrait is tapped & paused) */}
        {selectedPioneer && (
          <aside
            role="dialog"
            aria-label={`${selectedPioneer.name} details`}
            onClick={e => e.stopPropagation()}
            className="absolute bottom-5 sm:bottom-8 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-md rounded-3xl border border-[#D4AF5A]/45 bg-[linear-gradient(155deg,rgba(7,40,29,0.92)_0%,rgba(2,14,10,0.95)_100%)] backdrop-blur-xl shadow-[0_24px_70px_-10px_rgba(0,0,0,0.88),0_0_38px_rgba(212,175,90,0.16)] p-5 sm:p-6"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setConfirmDeleteId(null);
              }}
              aria-label="Resume orbit"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full border border-[#D4AF5A]/30 bg-black/35 hover:bg-[#D4AF5A]/20 text-[#F2D37A] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-4 pr-6">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 border-[#E8C56E] shadow-[0_0_28px_rgba(212,175,90,0.32)] shrink-0 bg-[#041C14]">
                <img
                  src={sanitizeMediaSrc(selectedPioneer.imageUrl, '')}
                  alt={selectedPioneer.name}
                  draggable={false}
                  className="w-full h-full object-cover object-top"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                {selectedPioneer.role && (
                  <p className="font-label text-[10px] uppercase tracking-[0.2em] text-[#D4AF5A]">
                    {selectedPioneer.role}
                  </p>
                )}
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FFF5DC] leading-tight break-words">
                  {selectedPioneer.name}
                </h2>
                {selectedPioneer.handle && (
                  <p className="font-label text-xs text-emerald-300/90 truncate">
                    {selectedPioneer.handle.startsWith('@')
                      ? selectedPioneer.handle
                      : `@${selectedPioneer.handle}`}
                  </p>
                )}
                {selectedPioneer.joinedAt && (
                  <p className="font-label text-[11px] text-[#C8B994] flex items-center gap-1.5 pt-1">
                    <Calendar className="w-3.5 h-3.5 text-[#D4AF5A] shrink-0" />
                    <span>Joined {formatJoinedDate(selectedPioneer.joinedAt)}</span>
                  </p>
                )}
              </div>
            </div>

            {selectedPioneer.note && (
              <p className="mt-4 pt-3.5 border-t border-[#D4AF5A]/20 text-xs sm:text-[13px] text-[#D6E6DF] leading-relaxed">
                {selectedPioneer.note}
              </p>
            )}

            <div className="mt-4 pt-3 border-t border-[#D4AF5A]/15 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setConfirmDeleteId(null);
                }}
                className="font-label text-[10px] uppercase tracking-[0.18em] text-[#E8C56E] hover:text-[#FFF3CE] transition"
              >
                Resume Orbit
              </button>

              {isOwner && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPioneer(selectedPioneer);
                      setEditorOpen(true);
                    }}
                    className="min-h-[34px] px-3 rounded-xl border border-[#D4AF5A]/35 bg-black/25 hover:bg-[#D4AF5A]/15 text-[#F4D992] text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  {confirmDeleteId === selectedPioneer.id ? (
                    <button
                      type="button"
                      onClick={() => void handleDeletePioneer(selectedPioneer)}
                      className="min-h-[34px] px-3 rounded-xl border border-rose-400/50 bg-rose-900/75 text-rose-100 text-xs font-bold inline-flex items-center gap-1.5 transition"
                    >
                      <span>Confirm</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedPioneer.id)}
                      aria-label={`Remove ${selectedPioneer.name}`}
                      className="w-9 h-8 rounded-xl border border-rose-400/30 bg-black/25 hover:bg-rose-950/60 text-rose-300 flex items-center justify-center transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </main>

      {/* Owner Add / Edit Modal */}
      {isOwner && (
        <PioneerEditorModal
          isOpen={editorOpen}
          editing={editingPioneer}
          onClose={() => {
            setEditorOpen(false);
            setEditingPioneer(null);
          }}
          onSave={handleSavePioneer}
        />
      )}

      {/* Subtle emerald-gold feedback toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-[130] max-w-[92vw] px-4 py-2 rounded-full border border-[#D4AF5A]/45 bg-[#041D14]/92 backdrop-blur-md text-[#FBF2DA] text-xs font-medium shadow-2xl whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
