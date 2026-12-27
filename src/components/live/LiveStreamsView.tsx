import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from '../../types';
import {
  LIVE_MOOD_META,
  LIVE_REACTIONS,
  LiveChatMessage,
  LiveMood,
  LiveReactionEvent,
  LiveRoom,
  LiveStreamMode,
} from '../../types/live';
import { MomiThemeMode } from '../../lib/theme';
import { ThemeMenuButton } from '../ThemeMenuButton';
import { MomiLogo } from '../MomiLogo';
import { StudioAvatar } from '../StudioMedia';
import { buildLiveWsUrl, parseExternalStreamUrl } from '../../utils/liveStreamUrl';
import { shareExactLink } from '../../utils/shareLink';
import {
  LIVE_SOUNDBOARD_CUES,
  LiveSoundboard,
  drawLiveFxFrame,
} from './liveEffectsEngine';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Eye,
  FlipHorizontal2,
  Ghost,
  Link2,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorUp,
  Radio,
  Send,
  Share2,
  Smile,
  Sparkles,
  Square,
  Video,
  Volume2,
} from 'lucide-react';

interface LiveStreamsViewProps {
  currentUser: User | null;
  initialRoomId?: string | null;
  autoOpenHost?: boolean;
  themeMode: MomiThemeMode;
  onSelectTheme?: (mode: MomiThemeMode) => void;
  onCycleTheme: () => void;
  onOpenAuth: () => void;
  onBackHome: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const MOOD_LIST: LiveMood[] = ['natural', 'beauty', 'scary', 'funny'];

function MoodIcon({ mood, className = 'w-4 h-4' }: { mood: LiveMood; className?: string }) {
  if (mood === 'beauty') return <Sparkles className={className} />;
  if (mood === 'scary') return <Ghost className={className} />;
  if (mood === 'funny') return <Smile className={className} />;
  return <Camera className={className} />;
}

export const LiveStreamsView: React.FC<LiveStreamsViewProps> = ({
  currentUser,
  initialRoomId = null,
  autoOpenHost = false,
  themeMode,
  onSelectTheme,
  onCycleTheme,
  onOpenAuth,
  onBackHome,
}) => {
  const [stage, setStage] = useState<'directory' | 'setup' | 'hosting' | 'watching'>(
    autoOpenHost ? 'setup' : 'directory'
  );
  const [rooms, setRooms] = useState<LiveRoom[]>([]);
  const [filterMood, setFilterMood] = useState<'all' | LiveMood>('all');
  const [activeRoom, setActiveRoom] = useState<LiveRoom | null>(null);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [floatingReacts, setFloatingReacts] = useState<Array<LiveReactionEvent & { leftPct: number }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [statusError, setStatusError] = useState('');
  const [endedNotice, setEndedNotice] = useState('');
  const [toast, setToast] = useState('');
  const [wsConnected, setWsConnected] = useState(false);

  // Setup & Host controls
  const [streamMode, setStreamMode] = useState<LiveStreamMode>('camera');
  const [titleInput, setTitleInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('Chat');
  const [externalUrlInput, setExternalUrlInput] = useState('');
  const [mood, setMood] = useState<LiveMood>('natural');
  const [fxIntensity, setFxIntensity] = useState(80);
  const [masksEnabled, setMasksEnabled] = useState(true);
  const [comicCaption, setComicCaption] = useState('HAHA!');
  const [mirrored, setMirrored] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [micMuted, setMicMuted] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [screenReady, setScreenReady] = useState(false);
  const [screenError, setScreenError] = useState('');
  const [screenIncludeMic, setScreenIncludeMic] = useState(true);
  const [screenHasSystemAudio, setScreenHasSystemAudio] = useState(false);
  const [startingLive, setStartingLive] = useState(false);
  const [remoteVideoReady, setRemoteVideoReady] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const myClientIdRef = useRef<string>('');
  const activeRoomRef = useRef<LiveRoom | null>(null);
  const stageRef = useRef(stage);
  const streamModeRef = useRef(streamMode);
  const moodRef = useRef(mood);
  const fxIntensityRef = useRef(fxIntensity);
  const masksRef = useRef(masksEnabled);
  const comicCaptionRef = useRef(comicCaption);
  const mirroredRef = useRef(mirrored);
  const micMutedRef = useRef(micMuted);
  const facingModeRef = useRef(facingMode);

  const hostVideoRef = useRef<HTMLVideoElement | null>(null);
  const hostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerVideoRef = useRef<HTMLVideoElement | null>(null);
  const rawCamStreamRef = useRef<MediaStream | null>(null);
  const rawScreenStreamRef = useRef<MediaStream | null>(null);
  const micOnlyStreamRef = useRef<MediaStream | null>(null);
  const mixedAudioCtxRef = useRef<AudioContext | null>(null);
  const mixedAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const soundboardRef = useRef<LiveSoundboard | null>(null);
  const rafRef = useRef<number>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const joinedInitialRef = useRef(false);

  activeRoomRef.current = activeRoom;
  stageRef.current = stage;
  streamModeRef.current = streamMode;
  moodRef.current = mood;
  fxIntensityRef.current = fxIntensity;
  masksRef.current = masksEnabled;
  comicCaptionRef.current = comicCaption;
  mirroredRef.current = mirrored;
  micMutedRef.current = micMuted;
  facingModeRef.current = facingMode;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2600);
  }, []);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const stopMixedAudio = useCallback(() => {
    if (mixedAudioCtxRef.current) {
      try {
        void mixedAudioCtxRef.current.close();
      } catch {
        // Ignore close errors
      }
      mixedAudioCtxRef.current = null;
      mixedAudioDestRef.current = null;
    }
    if (micOnlyStreamRef.current) {
      micOnlyStreamRef.current.getTracks().forEach(t => t.stop());
      micOnlyStreamRef.current = null;
    }
  }, []);

  const stopScreenStream = useCallback(() => {
    if (rawScreenStreamRef.current) {
      rawScreenStreamRef.current.getTracks().forEach(t => t.stop());
      rawScreenStreamRef.current = null;
    }
    setScreenReady(false);
    setScreenHasSystemAudio(false);
  }, []);

  const stopCameraAndPeers = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    hostPeersRef.current.forEach(pc => {
      try {
        pc.close();
      } catch {
        // Ignore close errors
      }
    });
    hostPeersRef.current.clear();
    if (viewerPeerRef.current) {
      try {
        viewerPeerRef.current.close();
      } catch {
        // Ignore close errors
      }
      viewerPeerRef.current = null;
    }
    if (canvasStreamRef.current) {
      canvasStreamRef.current.getTracks().forEach(t => t.stop());
      canvasStreamRef.current = null;
    }
    if (rawCamStreamRef.current) {
      rawCamStreamRef.current.getTracks().forEach(t => t.stop());
      rawCamStreamRef.current = null;
    }
    stopScreenStream();
    stopMixedAudio();
    if (hostVideoRef.current) {
      hostVideoRef.current.srcObject = null;
    }
    if (viewerVideoRef.current) {
      viewerVideoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setRemoteVideoReady(false);
  }, [stopMixedAudio, stopScreenStream]);

  const rebuildMixedAudioTrack = useCallback((): MediaStreamTrack | null => {
    const sysAudio = rawScreenStreamRef.current?.getAudioTracks()[0] || null;
    const micAudio =
      micOnlyStreamRef.current?.getAudioTracks()[0] ||
      rawCamStreamRef.current?.getAudioTracks()[0] ||
      null;

    if (!sysAudio && !micAudio) return null;
    if (sysAudio && !micAudio) return sysAudio;
    if (!sysAudio && micAudio) return micAudio;

    try {
      stopMixedAudioCtxOnly();
    } catch {
      // Ignore
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return micAudio || sysAudio;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      if (sysAudio) {
        ctx.createMediaStreamSource(new MediaStream([sysAudio])).connect(dest);
      }
      if (micAudio) {
        ctx.createMediaStreamSource(new MediaStream([micAudio])).connect(dest);
      }
      mixedAudioCtxRef.current = ctx;
      mixedAudioDestRef.current = dest;
      return dest.stream.getAudioTracks()[0] || micAudio || sysAudio;
    } catch {
      return micAudio || sysAudio;
    }

    function stopMixedAudioCtxOnly() {
      if (mixedAudioCtxRef.current) {
        void mixedAudioCtxRef.current.close();
        mixedAudioCtxRef.current = null;
        mixedAudioDestRef.current = null;
      }
    }
  }, []);

  const syncPeerAudioTrack = useCallback(
    (nextAudioTrack: MediaStreamTrack | null) => {
      if (canvasStreamRef.current) {
        canvasStreamRef.current.getAudioTracks().forEach(t => {
          canvasStreamRef.current?.removeTrack(t);
        });
        if (nextAudioTrack) {
          canvasStreamRef.current.addTrack(nextAudioTrack);
        }
      }
      hostPeersRef.current.forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'audio');
        if (sender && nextAudioTrack) {
          void sender.replaceTrack(nextAudioTrack).catch(() => {});
        }
      });
    },
    []
  );

  const ensureOutgoingStream = useCallback((): MediaStream | null => {
    const canvas = hostCanvasRef.current;
    if (!canvas) {
      return streamModeRef.current === 'screen'
        ? rawScreenStreamRef.current
        : rawCamStreamRef.current;
    }
    if (!canvasStreamRef.current) {
      const captured = canvas.captureStream(30);
      const audioTrack =
        streamModeRef.current === 'screen'
          ? rebuildMixedAudioTrack()
          : rawCamStreamRef.current?.getAudioTracks()[0] || null;
      if (audioTrack) captured.addTrack(audioTrack);
      canvasStreamRef.current = captured;
    }
    return canvasStreamRef.current;
  }, [rebuildMixedAudioTrack]);

  const createHostPeerForViewer = useCallback(
    async (roomId: string, viewerClientId: string) => {
      const existing = hostPeersRef.current.get(viewerClientId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // Ignore
        }
      }
      const stream = ensureOutgoingStream();
      if (!stream) return;
      const pc = new RTCPeerConnection(RTC_CONFIG);
      hostPeersRef.current.set(viewerClientId, pc);

      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      pc.onicecandidate = ev => {
        if (ev.candidate) {
          sendWs({
            type: 'webrtc:ice',
            roomId,
            toClientId: viewerClientId,
            candidate: ev.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          hostPeersRef.current.delete(viewerClientId);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendWs({
        type: 'webrtc:offer',
        roomId,
        toClientId: viewerClientId,
        sdp: offer,
      });
    },
    [ensureOutgoingStream, sendWs]
  );

  const handleViewerOffer = useCallback(
    async (roomId: string, fromClientId: string, sdp: RTCSessionDescriptionInit) => {
      if (viewerPeerRef.current) {
        try {
          viewerPeerRef.current.close();
        } catch {
          // Ignore
        }
      }
      const pc = new RTCPeerConnection(RTC_CONFIG);
      viewerPeerRef.current = pc;

      pc.ontrack = ev => {
        const videoEl = viewerVideoRef.current;
        if (videoEl && ev.streams[0]) {
          videoEl.srcObject = ev.streams[0];
          videoEl.play().catch(() => {});
          setRemoteVideoReady(true);
        }
      };

      pc.onicecandidate = ev => {
        if (ev.candidate) {
          sendWs({
            type: 'webrtc:ice',
            roomId,
            toClientId: fromClientId,
            candidate: ev.candidate,
          });
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendWs({
        type: 'webrtc:answer',
        roomId,
        toClientId: fromClientId,
        sdp: answer,
      });
    },
    [sendWs]
  );

  // Connect to /ws/live
  useEffect(() => {
    let active = true;
    const url = buildLiveWsUrl();
    if (!url) return;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!active) return;
      setWsConnected(true);
      setStatusError('');
    };

    ws.onmessage = async ev => {
      if (!active) return;
      let msg: any;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }

      if (msg.type === 'live:welcome') {
        myClientIdRef.current = msg.clientId || '';
        if (Array.isArray(msg.rooms)) setRooms(msg.rooms);
        if (initialRoomId && !joinedInitialRef.current) {
          joinedInitialRef.current = true;
          ws.send(JSON.stringify({ type: 'live:join', roomId: initialRoomId }));
        }
      } else if (msg.type === 'live:directory' && Array.isArray(msg.rooms)) {
        setRooms(msg.rooms);
      } else if (msg.type === 'live:created' && msg.room) {
        setActiveRoom(msg.room);
        setMessages(Array.isArray(msg.messages) ? msg.messages : []);
        setStage('hosting');
        setStartingLive(false);
        setEndedNotice('');
        setStatusError('');
      } else if (msg.type === 'live:joined' && msg.room) {
        setActiveRoom(msg.room);
        setMessages(Array.isArray(msg.messages) ? msg.messages : []);
        setStage('watching');
        setEndedNotice('');
        setStatusError('');
        setRemoteVideoReady(false);
      } else if (msg.type === 'live:presence' && activeRoomRef.current?.id === msg.roomId) {
        setActiveRoom(prev => (prev ? { ...prev, viewerCount: msg.viewerCount } : prev));
      } else if (msg.type === 'live:mood' && activeRoomRef.current?.id === msg.roomId) {
        setActiveRoom(prev => (prev ? { ...prev, effectMood: msg.effectMood } : prev));
      } else if (msg.type === 'live:mode' && activeRoomRef.current?.id === msg.roomId) {
        setActiveRoom(prev => (prev ? { ...prev, mode: msg.mode } : prev));
      } else if (msg.type === 'live:chat' && msg.message && activeRoomRef.current?.id === msg.roomId) {
        setMessages(prev =>
          prev.some(m => m.id === msg.message.id) ? prev : [...prev, msg.message].slice(-200)
        );
      } else if (msg.type === 'live:react' && msg.event && activeRoomRef.current?.id === msg.roomId) {
        const leftPct = 18 + Math.random() * 64;
        const entry = { ...msg.event, leftPct };
        setFloatingReacts(prev => [...prev.slice(-14), entry]);
        window.setTimeout(() => {
          setFloatingReacts(prev => prev.filter(r => r.id !== entry.id));
        }, 2400);
      } else if (msg.type === 'live:viewer-joined' && stageRef.current === 'hosting' && activeRoomRef.current?.id === msg.roomId) {
        await createHostPeerForViewer(msg.roomId, msg.viewerClientId);
      } else if (msg.type === 'live:viewer-left') {
        const pc = hostPeersRef.current.get(msg.viewerClientId);
        if (pc) {
          try {
            pc.close();
          } catch {
            // Ignore
          }
          hostPeersRef.current.delete(msg.viewerClientId);
        }
      } else if (msg.type === 'webrtc:offer' && stageRef.current === 'watching' && msg.sdp) {
        await handleViewerOffer(msg.roomId, msg.fromClientId, msg.sdp);
      } else if (msg.type === 'webrtc:answer' && stageRef.current === 'hosting' && msg.sdp) {
        const pc = hostPeersRef.current.get(msg.fromClientId);
        if (pc && pc.signalingState !== 'stable') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
        }
      } else if (msg.type === 'webrtc:ice' && msg.candidate) {
        const pc =
          stageRef.current === 'hosting'
            ? hostPeersRef.current.get(msg.fromClientId)
            : viewerPeerRef.current;
        if (pc) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
      } else if (msg.type === 'live:ended' && activeRoomRef.current?.id === msg.roomId) {
        stopCameraAndPeers();
        setEndedNotice(msg.reason || 'This live stream has ended.');
      } else if (msg.type === 'live:error') {
        setStartingLive(false);
        setStatusError(msg.error || 'Could not complete live stream action.');
      }
    };

    ws.onclose = () => {
      if (active) setWsConnected(false);
    };

    return () => {
      active = false;
      stopCameraAndPeers();
      soundboardRef.current?.dispose();
      soundboardRef.current = null;
      try {
        ws.close();
      } catch {
        // Ignore
      }
    };
  }, [initialRoomId, createHostPeerForViewer, handleViewerOffer, stopCameraAndPeers]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  // Ensure the canvas FX render loop runs for both camera and screen streaming
  const startHostRenderLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const renderLoop = (nowMs: number) => {
      const v = hostVideoRef.current;
      const c = hostCanvasRef.current;
      if (v && c && v.readyState >= 2) {
        const isScreen = streamModeRef.current === 'screen';
        const targetW = isScreen ? 1280 : 960;
        const targetH = isScreen ? 720 : 540;
        if (c.width !== targetW || c.height !== targetH) {
          c.width = targetW;
          c.height = targetH;
        }
        const ctx = c.getContext('2d');
        if (ctx) {
          drawLiveFxFrame(
            ctx,
            v,
            c.width,
            c.height,
            {
              mood: moodRef.current,
              intensity: fxIntensityRef.current,
              masksEnabled: masksRef.current,
              mirrored:
                !isScreen && facingModeRef.current === 'user' ? mirroredRef.current : false,
              fitContain: isScreen,
              comicCaption: comicCaptionRef.current,
            },
            nowMs
          );
        }
      }
      rafRef.current = requestAnimationFrame(renderLoop);
    };
    rafRef.current = requestAnimationFrame(renderLoop);
  }, []);

  // Start local camera stream during setup/hosting camera mode
  useEffect(() => {
    const wantsCamera = (stage === 'setup' || stage === 'hosting') && streamMode === 'camera';
    if (!wantsCamera) {
      if (rawCamStreamRef.current) {
        rawCamStreamRef.current.getTracks().forEach(t => t.stop());
        rawCamStreamRef.current = null;
      }
      setCameraReady(false);
      return;
    }

    let cancelled = false;

    const startCam = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available on this device or browser.');
        return;
      }
      setCameraError('');
      try {
        if (rawCamStreamRef.current) {
          rawCamStreamRef.current.getTracks().forEach(t => t.stop());
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        stream.getAudioTracks().forEach(t => {
          t.enabled = !micMutedRef.current;
        });
        rawCamStreamRef.current = stream;

        const videoEl = hostVideoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }
        setCameraReady(true);
        startHostRenderLoop();
        if (stageRef.current === 'hosting') {
          syncPeerAudioTrack(stream.getAudioTracks()[0] || null);
        }
      } catch (err: any) {
        if (!cancelled) {
          setCameraError(
            err?.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow camera access or switch to Screen Share or External Link.'
              : 'Could not open camera. You can also try Screen Share or an External Stream Link.'
          );
          setCameraReady(false);
        }
      }
    };

    void startCam();

    return () => {
      cancelled = true;
    };
  }, [stage, streamMode, facingMode, startHostRenderLoop, syncPeerAudioTrack]);

  // Trigger browser screen capture (must be called directly from a user click)
  const startScreenCapture = useCallback(async (): Promise<boolean> => {
    setScreenError('');
    setStatusError('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setScreenError(
        'Screen sharing is not supported in this browser or device. Use a desktop browser (Chrome, Edge, Firefox, Safari) or switch to Camera / External Link.'
      );
      return false;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
        },
        audio: true,
      });

      // Stop any previous screen stream cleanly
      if (rawScreenStreamRef.current) {
        rawScreenStreamRef.current.getTracks().forEach(t => t.stop());
      }
      rawScreenStreamRef.current = displayStream;

      const hasSysAudio = displayStream.getAudioTracks().length > 0;
      setScreenHasSystemAudio(hasSysAudio);

      // Optionally capture microphone voiceover to mix with system audio
      if (screenIncludeMic && navigator.mediaDevices.getUserMedia) {
        try {
          if (micOnlyStreamRef.current) {
            micOnlyStreamRef.current.getTracks().forEach(t => t.stop());
          }
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          micStream.getAudioTracks().forEach(t => {
            t.enabled = !micMutedRef.current;
          });
          micOnlyStreamRef.current = micStream;
        } catch {
          // Proceed gracefully with screen audio / video only if mic is unavailable
          micOnlyStreamRef.current = null;
        }
      } else if (micOnlyStreamRef.current) {
        micOnlyStreamRef.current.getTracks().forEach(t => t.stop());
        micOnlyStreamRef.current = null;
      }

      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          setScreenReady(false);
          setScreenHasSystemAudio(false);
          rawScreenStreamRef.current = null;
          if (stageRef.current === 'hosting') {
            showToast('Screen share stopped. Pick a screen or switch to Camera.');
          }
        });
      }

      const videoEl = hostVideoRef.current;
      if (videoEl) {
        videoEl.srcObject = displayStream;
        await videoEl.play().catch(() => {});
      }

      streamModeRef.current = 'screen';
      setScreenReady(true);
      startHostRenderLoop();

      if (stageRef.current === 'hosting') {
        const mixed = rebuildMixedAudioTrack();
        syncPeerAudioTrack(mixed);
      }
      return true;
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
        setScreenError('Screen sharing was cancelled or blocked. Tap "Share Screen" to try again.');
      } else {
        setScreenError('Could not start screen sharing. Check browser permissions and try again.');
      }
      return false;
    }
  }, [rebuildMixedAudioTrack, screenIncludeMic, showToast, startHostRenderLoop, syncPeerAudioTrack]);

  // Live host source toggle: switch Camera <-> Screen mid-stream without dropping viewers
  const handleSwitchLiveSource = useCallback(
    async (nextMode: 'camera' | 'screen') => {
      if (!activeRoom || stage !== 'hosting') return;
      if (nextMode === 'screen') {
        const ok = await startScreenCapture();
        if (!ok) return;
        streamModeRef.current = 'screen';
        setStreamMode('screen');
        setActiveRoom(prev => (prev ? { ...prev, mode: 'screen' } : prev));
        sendWs({ type: 'live:mode', roomId: activeRoom.id, mode: 'screen' });
        showToast('Now sharing your screen live');
      } else {
        stopScreenStream();
        streamModeRef.current = 'camera';
        setStreamMode('camera');
        setActiveRoom(prev => (prev ? { ...prev, mode: 'camera' } : prev));
        sendWs({ type: 'live:mode', roomId: activeRoom.id, mode: 'camera' });
        showToast('Switched back to camera');
      }
    },
    [activeRoom, sendWs, showToast, stage, startScreenCapture, stopScreenStream]
  );

  // Re-bind the active screen/camera MediaStream when Setup remounts into the Hosting stage
  useEffect(() => {
    if (stage !== 'hosting') return;
    if (streamMode === 'external') return;
    const activeStream =
      streamMode === 'screen' ? rawScreenStreamRef.current : rawCamStreamRef.current;
    const videoEl = hostVideoRef.current;
    if (videoEl && activeStream && videoEl.srcObject !== activeStream) {
      videoEl.srcObject = activeStream;
      void videoEl.play().catch(() => {});
    }
    if (hostPeersRef.current.size === 0 && canvasStreamRef.current) {
      canvasStreamRef.current = null;
    }
    if (activeStream) {
      startHostRenderLoop();
    }
  }, [stage, streamMode, startHostRenderLoop]);

  // Clean up screen stream when switching setup away from screen
  useEffect(() => {
    if (stage === 'setup' && streamMode !== 'screen' && rawScreenStreamRef.current) {
      stopScreenStream();
      stopMixedAudio();
    }
    if (stage === 'directory') {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    }
  }, [stage, streamMode, stopMixedAudio, stopScreenStream]);

  // Apply mic mute toggle immediately across camera and screen narration mics
  useEffect(() => {
    rawCamStreamRef.current?.getAudioTracks().forEach(t => {
      t.enabled = !micMuted;
    });
    micOnlyStreamRef.current?.getAudioTracks().forEach(t => {
      t.enabled = !micMuted;
    });
  }, [micMuted]);

  const handleSelectMood = (next: LiveMood) => {
    setMood(next);
    if (stage === 'hosting' && activeRoom) {
      sendWs({ type: 'live:mood', roomId: activeRoom.id, effectMood: next });
    }
  };

  const handlePlaySoundCue = (cueId: Parameters<LiveSoundboard['play']>[0]) => {
    if (!soundboardRef.current) {
      soundboardRef.current = new LiveSoundboard();
    }
    soundboardRef.current.play(cueId);
  };

  const handleStartLive = () => {
    setStatusError('');
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) {
      setStatusError('Give your live stream a short title.');
      return;
    }
    if (streamMode === 'external') {
      const parsed = parseExternalStreamUrl(externalUrlInput);
      if (!parsed) {
        setStatusError('Enter a valid http:// or https:// stream URL (MP4, HLS .m3u8, or YouTube Live).');
        return;
      }
    } else if (streamMode === 'screen') {
      if (!screenReady) {
        setStatusError('Tap "Share Screen" first to pick the tab, window, or display you want to stream.');
        return;
      }
    } else if (!cameraReady) {
      setStatusError('Wait for your camera preview to start, or switch to Screen Share / External Stream Link.');
      return;
    }
    setStartingLive(true);
    sendWs({
      type: 'live:create',
      title: cleanTitle,
      category: categoryInput,
      mode: streamMode,
      externalUrl: streamMode === 'external' ? externalUrlInput.trim() : undefined,
      effectMood: mood,
      hostUserId: currentUser.id,
      hostName: currentUser.name || currentUser.username || 'Creator',
      hostUsername: currentUser.username || 'creator',
      hostAvatar: currentUser.avatar || '',
    });
  };

  const handleEndOrLeave = () => {
    if (activeRoom) {
      sendWs({
        type: stage === 'hosting' ? 'live:end' : 'live:leave',
        roomId: activeRoom.id,
      });
    }
    stopCameraAndPeers();
    setActiveRoom(null);
    setMessages([]);
    setEndedNotice('');
    setStage('directory');
  };

  const handleJoinRoom = (roomId: string) => {
    setStatusError('');
    setEndedNotice('');
    sendWs({ type: 'live:join', roomId });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !activeRoom) return;
    setChatInput('');
    sendWs({
      type: 'live:chat',
      roomId: activeRoom.id,
      id: `lcmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: currentUser?.id || myClientIdRef.current,
      senderName: currentUser?.name || currentUser?.username || 'Viewer',
      senderAvatar: currentUser?.avatar || '',
      text,
    });
  };

  const handleReact = (emoji: string) => {
    if (!activeRoom) return;
    sendWs({ type: 'live:react', roomId: activeRoom.id, emoji });
  };

  const handleShareRoom = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/live?room=${encodeURIComponent(activeRoom.id)}`;
    await shareExactLink({
      title: `${activeRoom.title} — Live on MomiCore`,
      text: `Watch ${activeRoom.hostName} live right now!`,
      url,
    });
    showToast('Stream link copied');
  };

  const visibleRooms = rooms.filter(r => filterMood === 'all' || r.effectMood === filterMood);
  const parsedActiveExternal =
    activeRoom?.mode === 'external' && activeRoom.externalUrl
      ? parseExternalStreamUrl(activeRoom.externalUrl)
      : null;

  return (
    <div className="min-h-[100dvh] w-full momi-shell pb-24">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b momi-border px-4 sm:px-6 h-16 flex items-center">
        <div className="max-w-6xl mx-auto w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (stage === 'hosting' || stage === 'watching') handleEndOrLeave();
                else if (stage === 'setup') setStage('directory');
                else onBackHome();
              }}
              aria-label="Back"
              className="mc-btn-raised w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-[#1E1B18]" />
            </button>
            <MomiLogo size={28} />
            <span className="font-display text-xl font-bold momi-text truncate">
              Live<span className="text-[#BA1D2F]">.</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeMenuButton
              themeMode={themeMode}
              onSelectTheme={onSelectTheme}
              onCycleTheme={onCycleTheme}
              compactOnXs
            />
            {stage === 'directory' && (
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onOpenAuth();
                    return;
                  }
                  setStatusError('');
                  setStage('setup');
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Radio className="w-4 h-4" />
                <span>Go Live</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-6">
        {statusError && (
          <div className="p-3.5 rounded-2xl bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 text-[#7B0D1B] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#BA1D2F]" />
            <span>{statusError}</span>
          </div>
        )}

        {/* DIRECTORY VIEW */}
        {stage === 'directory' && (
          <div className="space-y-5">
            <section className="momi-card rounded-3xl border border-[#E9DDD2] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-label text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BA1D2F]">
                  Live Broadcasts
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold momi-text text-balance">
                  Watch live or start your own stage.
                </h1>
                <p className="text-xs sm:text-sm momi-muted">
                  Broadcast from your camera, share your screen live, or link an external stream with optional Beauty, Scary, and Funny effects.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onOpenAuth();
                    return;
                  }
                  setStage('setup');
                }}
                className="min-h-[44px] px-5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Video className="w-4 h-4" />
                <span>Start a Live Stream</span>
              </button>
            </section>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {(['all', ...MOOD_LIST] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMood(m)}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold capitalize whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
                    filterMood === m
                      ? 'bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200]'
                      : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                  }`}
                >
                  {m !== 'all' && <MoodIcon mood={m} className="w-3.5 h-3.5" />}
                  <span>{m === 'all' ? 'All Live' : LIVE_MOOD_META[m].label}</span>
                </button>
              ))}
            </div>

            {visibleRooms.length === 0 ? (
              <div className="momi-card rounded-3xl border border-[#E9DDD2] p-12 text-center space-y-3">
                <Radio className="w-9 h-9 text-[#BA1D2F] mx-auto opacity-75" />
                <p className="font-display text-lg font-bold momi-text">No live streams right now</p>
                <p className="text-xs momi-muted max-w-sm mx-auto">
                  {wsConnected
                    ? 'Be the first to go live using your camera or an external stream link.'
                    : 'Connecting to live server…'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleRooms.map(room => {
                  const moodMeta = LIVE_MOOD_META[room.effectMood];
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => handleJoinRoom(room.id)}
                      className="momi-card rounded-3xl border border-[#E9DDD2] p-4 text-left space-y-3 hover:border-[#BA1D2F] transition group"
                    >
                      <div className="relative aspect-video rounded-2xl bg-gradient-to-br from-[#2B0C14] to-[#1E1B18] overflow-hidden flex items-center justify-center">
                        <StudioAvatar
                          src={room.hostAvatar}
                          name={room.hostName}
                          className="w-16 h-16 rounded-full border-2 border-[#F8B42E]"
                          textClassName="text-lg"
                        />
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-[#BA1D2F] text-white font-label text-[10px] font-bold uppercase tracking-wider">
                          Live
                        </span>
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-black/65 text-white font-mono-tabular text-[11px] font-semibold inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" />
                          {room.viewerCount}
                        </span>
                        <span className={`absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 ${moodMeta.badgeClass}`}>
                          <MoodIcon mood={room.effectMood} className="w-3 h-3" />
                          {moodMeta.label}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        <h3 className="font-display text-base font-bold momi-text line-clamp-1 group-hover:underline">
                          {room.title}
                        </h3>
                        <p className="text-xs momi-muted truncate">
                          {room.hostName} ·{' '}
                          {room.mode === 'external'
                            ? 'External Stream'
                            : room.mode === 'screen'
                            ? 'Screen Share'
                            : 'Live Camera'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* GO LIVE SETUP VIEW */}
        {stage === 'setup' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
            {/* Left: Camera Preview / External Mode Preview */}
            <div className="lg:col-span-3 space-y-4">
              <div className="momi-card rounded-3xl border border-[#E9DDD2] overflow-hidden">
                <div className="relative aspect-video w-full bg-[#1E1B18] flex items-center justify-center overflow-hidden">
                  {streamMode === 'camera' || streamMode === 'screen' ? (
                    <>
                      <video ref={hostVideoRef} muted playsInline className="hidden" />
                      <canvas
                        ref={hostCanvasRef}
                        className={`w-full h-full ${streamMode === 'screen' ? 'object-contain bg-[#0F0D0C]' : 'object-cover'}`}
                      />
                      {streamMode === 'camera' && !cameraReady && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#F6F1EC] p-6 text-center bg-[#1E1B18]">
                          {cameraError ? (
                            <>
                              <AlertCircle className="w-7 h-7 text-[#F8B42E]" />
                              <p className="text-xs max-w-sm">{cameraError}</p>
                            </>
                          ) : (
                            <>
                              <Loader2 className="w-6 h-6 animate-spin text-[#F8B42E]" />
                              <p className="text-xs">Starting camera preview…</p>
                            </>
                          )}
                        </div>
                      )}
                      {streamMode === 'screen' && !screenReady && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[#F6F1EC] p-6 text-center bg-[#1E1B18]">
                          <div className="w-12 h-12 rounded-2xl bg-[#BA1D2F]/20 border border-[#F8B42E]/40 flex items-center justify-center">
                            <MonitorUp className="w-6 h-6 text-[#F8B42E]" />
                          </div>
                          <div className="space-y-1 max-w-sm">
                            <p className="font-display text-lg font-bold">Share Your Screen Live</p>
                            <p className="text-xs text-[#E9DDD2]">
                              {screenError || 'Stream a browser tab, app window, or entire display with optional mic voiceover and system audio.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void startScreenCapture()}
                            className="min-h-[42px] px-5 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200] active:translate-y-[2px] text-xs font-bold inline-flex items-center gap-2"
                          >
                            <Monitor className="w-4 h-4" />
                            <span>Share Screen</span>
                          </button>
                        </div>
                      )}
                      <div className="absolute bottom-3 right-3 flex items-center gap-2">
                        {streamMode === 'screen' && screenReady && (
                          <button
                            type="button"
                            onClick={() => void startScreenCapture()}
                            className="h-10 px-3 rounded-xl bg-black/65 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <MonitorUp className="w-4 h-4 text-[#F8B42E]" />
                            <span>Change Screen</span>
                          </button>
                        )}
                        {streamMode === 'camera' && (
                          <button
                            type="button"
                            onClick={() => setFacingMode(m => (m === 'user' ? 'environment' : 'user'))}
                            aria-label="Flip camera"
                            className="w-10 h-10 rounded-xl bg-black/60 text-white border border-white/20 flex items-center justify-center"
                          >
                            <FlipHorizontal2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setMicMuted(m => !m)}
                          aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                            micMuted ? 'bg-[#BA1D2F] text-white border-[#F8B42E]' : 'bg-black/60 text-white border-white/20'
                          }`}
                        >
                          {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        </button>
                      </div>
                      {streamMode === 'screen' && screenReady && (
                        <div className="absolute top-3 left-3 flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-black/65 text-white border border-white/15 font-label text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                            <Monitor className="w-3 h-3 text-[#F8B42E]" />
                            <span>{screenHasSystemAudio ? 'Screen + System Audio' : 'Screen Preview'}</span>
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-8 text-center text-[#F6F1EC] space-y-2 max-w-md">
                      <Link2 className="w-8 h-8 text-[#F8B42E] mx-auto" />
                      <p className="font-display text-lg font-bold">External Stream Link Mode</p>
                      <p className="text-xs text-[#E9DDD2]">
                        Paste a direct MP4/WebM video stream, HLS (.m3u8) URL, or YouTube Live link to watch together with real-time chat and reactions.
                      </p>
                    </div>
                  )}
                </div>

                {/* Optional Live Effects Bar */}
                {(streamMode === 'camera' || streamMode === 'screen') && (
                  <div className="p-4 space-y-3 border-t border-[#E9DDD2]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[11px] font-semibold uppercase tracking-wider momi-muted">
                        Optional Live Mode
                      </span>
                      {mood !== 'natural' && (
                        <button
                          type="button"
                          onClick={() => setMasksEnabled(v => !v)}
                          className="text-xs font-bold text-[#BA1D2F] hover:underline"
                        >
                          {masksEnabled ? 'Hide overlays' : 'Show overlays'}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {MOOD_LIST.map(m => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleSelectMood(m)}
                          className={`min-h-[42px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                            mood === m
                              ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F]'
                              : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1]'
                          }`}
                        >
                          <MoodIcon mood={m} className="w-3.5 h-3.5" />
                          <span>{LIVE_MOOD_META[m].label}</span>
                        </button>
                      ))}
                    </div>

                    {mood !== 'natural' && (
                      <div className="space-y-3 pt-1">
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] font-semibold momi-muted w-16 shrink-0">Strength</span>
                          <input
                            type="range"
                            min={15}
                            max={100}
                            value={fxIntensity}
                            onChange={e => setFxIntensity(Number(e.target.value))}
                            className="flex-1 accent-[#BA1D2F]"
                          />
                          <span className="font-mono-tabular text-xs w-9 text-right momi-text">{fxIntensity}%</span>
                        </div>

                        {mood === 'funny' && masksEnabled && (
                          <input
                            type="text"
                            value={comicCaption}
                            onChange={e => setComicCaption(e.target.value)}
                            maxLength={18}
                            placeholder="Comic burst text (e.g. HAHA!)"
                            className="w-full h-9 px-3 rounded-xl momi-input text-xs border"
                          />
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold momi-muted inline-flex items-center gap-1">
                            <Volume2 className="w-3.5 h-3.5" />
                            Sound cues:
                          </span>
                          {LIVE_SOUNDBOARD_CUES[mood].map(cue => (
                            <button
                              key={cue.id}
                              type="button"
                              onClick={() => handlePlaySoundCue(cue.id)}
                              className="min-h-[34px] px-3 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_2px_0_#9E6200] active:translate-y-[1px] text-xs font-bold"
                            >
                              {cue.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Details Form */}
            <div className="lg:col-span-2 momi-card rounded-3xl border border-[#E9DDD2] p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-xl font-bold momi-text">Go Live Setup</h2>

              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#F6F1EC] border border-[#E9DDD2]">
                <button
                  type="button"
                  onClick={() => setStreamMode('camera')}
                  className={`min-h-[40px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap ${
                    streamMode === 'camera'
                      ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_2px_0_#53060F]'
                      : 'text-[#1E1B18]'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStreamMode('screen')}
                  className={`min-h-[40px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap ${
                    streamMode === 'screen'
                      ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_2px_0_#53060F]'
                      : 'text-[#1E1B18]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5 shrink-0" />
                  <span>Screen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStreamMode('external')}
                  className={`min-h-[40px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap ${
                    streamMode === 'external'
                      ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_2px_0_#53060F]'
                      : 'text-[#1E1B18]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Link</span>
                </button>
              </div>

              {streamMode === 'screen' && (
                <div className="rounded-2xl bg-[#F6F1EC] border border-[#E9DDD2] p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold momi-text">Include Microphone</p>
                    <p className="text-[11px] momi-muted truncate">
                      Mix your voice with shared tab/system audio
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScreenIncludeMic(v => !v)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold shrink-0 ${
                      screenIncludeMic
                        ? 'bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_2px_0_#9E6200]'
                        : 'bg-white text-[#6E6259] border border-[#E9DDD2]'
                    }`}
                  >
                    {screenIncludeMic ? 'On' : 'Off'}
                  </button>
                </div>
              )}

              <div>
                <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                  Stream Title
                </label>
                <input
                  type="text"
                  value={titleInput}
                  onChange={e => setTitleInput(e.target.value)}
                  maxLength={90}
                  placeholder="e.g. Late night story session"
                  className="w-full h-11 px-3.5 rounded-xl momi-input text-sm border"
                />
              </div>

              {streamMode === 'external' && (
                <div>
                  <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                    Stream URL (MP4, HLS .m3u8, or YouTube Live)
                  </label>
                  <input
                    type="url"
                    value={externalUrlInput}
                    onChange={e => setExternalUrlInput(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-11 px-3.5 rounded-xl momi-input text-sm border"
                  />
                </div>
              )}

              <div>
                <label className="block font-label text-[11px] font-semibold momi-muted mb-1">
                  Category
                </label>
                <select
                  value={categoryInput}
                  onChange={e => setCategoryInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl momi-input text-sm border"
                >
                  <option value="Chat">Chat &amp; Q&amp;A</option>
                  <option value="Stories">Scary / Stories</option>
                  <option value="Comedy">Comedy &amp; Fun</option>
                  <option value="Beauty">Beauty &amp; Lifestyle</option>
                  <option value="Music">Music &amp; Audio</option>
                </select>
              </div>

              <button
                type="button"
                disabled={startingLive}
                onClick={handleStartLive}
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {startingLive ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />}
                <span>{startingLive ? 'Starting…' : 'Start Live Stream'}</span>
              </button>
            </div>
          </div>
        )}

        {/* HOSTING OR WATCHING STAGE */}
        {(stage === 'hosting' || stage === 'watching') && activeRoom && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
            <div className="lg:col-span-3 space-y-3">
              <div className="relative aspect-video w-full rounded-3xl overflow-hidden bg-[#1E1B18] border border-[#E9DDD2] shadow-lg">
                {endedNotice ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-[#F6F1EC] space-y-3">
                    <Radio className="w-8 h-8 text-[#F8B42E]" />
                    <p className="font-display text-xl font-bold">{endedNotice}</p>
                    <button
                      type="button"
                      onClick={handleEndOrLeave}
                      className="min-h-[42px] px-5 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_3px_0_#9E6200] text-xs font-bold"
                    >
                      Back to Live Directory
                    </button>
                  </div>
                ) : stage === 'hosting' && activeRoom.mode !== 'external' ? (
                  <>
                    <video ref={hostVideoRef} muted playsInline className="hidden" />
                    <canvas
                      ref={hostCanvasRef}
                      className={`w-full h-full ${activeRoom.mode === 'screen' ? 'object-contain bg-[#0F0D0C]' : 'object-cover'}`}
                    />
                    {activeRoom.mode === 'screen' && !screenReady && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#1E1B18]/92 text-[#F6F1EC]">
                        <MonitorUp className="w-8 h-8 text-[#F8B42E]" />
                        <p className="text-xs max-w-xs">
                          Screen sharing paused. Pick a new screen or switch back to your camera.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void startScreenCapture()}
                            className="min-h-[38px] px-4 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_2px_0_#9E6200] text-xs font-bold"
                          >
                            Share Screen
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSwitchLiveSource('camera')}
                            className="min-h-[38px] px-4 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] text-xs font-bold"
                          >
                            Switch to Camera
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : activeRoom.mode === 'external' && parsedActiveExternal ? (
                  parsedActiveExternal.kind === 'youtube' && parsedActiveExternal.embedUrl ? (
                    <iframe
                      src={parsedActiveExternal.embedUrl}
                      title={activeRoom.title}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full"
                    />
                  ) : (
                    <video
                      src={parsedActiveExternal.url}
                      controls
                      autoPlay
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                  )
                ) : (
                  <>
                    <video
                      ref={viewerVideoRef}
                      autoPlay
                      playsInline
                      controls
                      className={`w-full h-full bg-black ${activeRoom.mode === 'screen' ? 'object-contain' : 'object-cover'}`}
                    />
                    {!remoteVideoReady && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#F6F1EC] bg-[#1E1B18]/85 pointer-events-none">
                        <Loader2 className="w-6 h-6 animate-spin text-[#F8B42E]" />
                        <p className="text-xs">Connecting to live host video…</p>
                      </div>
                    )}
                  </>
                )}

                {/* Top Overlay Badges */}
                {!endedNotice && (
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-[#BA1D2F] text-white font-label text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shadow">
                        <Radio className="w-3 h-3" />
                        Live
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-black/65 text-white font-mono-tabular text-[11px] font-semibold inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" />
                        {activeRoom.viewerCount}
                      </span>
                      <span className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 ${LIVE_MOOD_META[activeRoom.effectMood].badgeClass}`}>
                        <MoodIcon mood={activeRoom.effectMood} className="w-3 h-3" />
                        {LIVE_MOOD_META[activeRoom.effectMood].label}
                      </span>
                      {activeRoom.mode === 'screen' && (
                        <span className="px-2 py-1 rounded-lg bg-black/65 text-[#F8B42E] border border-white/15 font-label text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                          <Monitor className="w-3 h-3" />
                          Screen
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Floating Reactions */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  {floatingReacts.map(r => (
                    <span
                      key={r.id}
                      style={{ left: `${r.leftPct}%` }}
                      className="absolute bottom-4 text-2xl animate-bounce drop-shadow-lg"
                    >
                      {r.emoji}
                    </span>
                  ))}
                </div>
              </div>

              {/* Stream Title + Host/Viewer Actions */}
              <div className="momi-card rounded-3xl border border-[#E9DDD2] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <StudioAvatar
                    src={activeRoom.hostAvatar}
                    name={activeRoom.hostName}
                    className="w-11 h-11 rounded-full border-2 border-[#BA1D2F] shrink-0"
                    textClassName="text-xs"
                  />
                  <div className="min-w-0">
                    <h1 className="font-display text-lg font-bold momi-text truncate">
                      {activeRoom.title}
                    </h1>
                    <p className="text-xs momi-muted truncate">
                      {activeRoom.hostName} · {activeRoom.category}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleShareRoom()}
                    className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleEndOrLeave}
                    className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{stage === 'hosting' ? 'End Live' : 'Leave'}</span>
                  </button>
                </div>
              </div>

              {/* Host Live Effect Switcher + Screen/Camera Switch + Soundboard */}
              {stage === 'hosting' && activeRoom.mode !== 'external' && (
                <div className="momi-card rounded-3xl border border-[#E9DDD2] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {MOOD_LIST.map(m => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleSelectMood(m)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1 ${
                            mood === m
                              ? 'bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_2px_0_#53060F]'
                              : 'bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2]'
                          }`}
                        >
                          <MoodIcon mood={m} className="w-3.5 h-3.5" />
                          <span>{LIVE_MOOD_META[m].label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleSwitchLiveSource(activeRoom.mode === 'screen' ? 'camera' : 'screen')
                        }
                        aria-label={activeRoom.mode === 'screen' ? 'Switch to camera' : 'Share screen'}
                        className="h-9 px-3 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_2px_0_#9E6200] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {activeRoom.mode === 'screen' ? (
                          <>
                            <Camera className="w-3.5 h-3.5" />
                            <span>Camera</span>
                          </>
                        ) : (
                          <>
                            <MonitorUp className="w-3.5 h-3.5" />
                            <span>Share Screen</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMicMuted(v => !v)}
                        aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                          micMuted ? 'bg-[#BA1D2F] text-white border-[#7B0D1B]' : 'bg-[#FFFDFB] text-[#1E1B18] border-[#E9DDD2]'
                        }`}
                      >
                        {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>
                      {activeRoom.mode === 'camera' && (
                        <button
                          type="button"
                          onClick={() => setMirrored(v => !v)}
                          aria-label="Mirror video"
                          className="w-9 h-9 rounded-xl bg-[#FFFDFB] text-[#1E1B18] border border-[#E9DDD2] flex items-center justify-center"
                        >
                          <FlipHorizontal2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  {mood !== 'natural' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMasksEnabled(v => !v)}
                        className="min-h-[32px] px-2.5 rounded-lg border border-[#E9DDD2] bg-[#F6F1EC] text-[11px] font-bold text-[#1E1B18]"
                      >
                        {masksEnabled ? 'Overlays: On' : 'Overlays: Off'}
                      </button>
                      {LIVE_SOUNDBOARD_CUES[mood].map(cue => (
                        <button
                          key={cue.id}
                          type="button"
                          onClick={() => handlePlaySoundCue(cue.id)}
                          className="min-h-[32px] px-3 rounded-lg bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_2px_0_#9E6200] text-[11px] font-bold"
                        >
                          {cue.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Real-Time Chat & Reactions */}
            <div className="lg:col-span-2 momi-card rounded-3xl border border-[#E9DDD2] flex flex-col h-[460px] lg:h-[560px] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E9DDD2] flex items-center justify-between">
                <h2 className="font-display text-base font-bold momi-text">Live Chat</h2>
                <span className="font-mono-tabular text-[11px] momi-muted">
                  {activeRoom.viewerCount} watching
                </span>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
                {messages.length === 0 ? (
                  <p className="text-xs momi-muted text-center py-10">
                    No messages yet. Say hello to start the chat.
                  </p>
                ) : (
                  messages.map(m => (
                    <div key={m.id} className="flex items-start gap-2 text-xs">
                      <StudioAvatar
                        src={m.senderAvatar}
                        name={m.senderName}
                        className="w-7 h-7 rounded-full border border-[#E9DDD2] shrink-0"
                        textClassName="text-[10px]"
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-[#7B0D1B] mr-1.5">{m.senderName}</span>
                        <span className="momi-text break-words">{m.text}</span>
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="px-3 py-2 border-t border-[#E9DDD2] flex items-center justify-between gap-1 bg-[#F6F1EC]/60">
                {LIVE_REACTIONS.map(emoji => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleReact(emoji)}
                    aria-label={`React ${emoji}`}
                    className="flex-1 h-9 rounded-xl bg-[#FFFDFB] border border-[#E9DDD2] hover:bg-[#F1E5D8] text-base active:scale-90 transition"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="p-3 border-t border-[#E9DDD2] flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  maxLength={320}
                  placeholder="Write a live comment…"
                  className="flex-1 h-10 px-3 rounded-xl momi-input text-xs border"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  aria-label="Send chat message"
                  className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_3px_0_#53060F] active:translate-y-[2px] flex items-center justify-center disabled:opacity-45 shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#1E1B18] text-[#F6F1EC] text-xs font-semibold shadow-xl border border-[#F8B42E]/40"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
