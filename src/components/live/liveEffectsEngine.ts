import { LiveMood } from '../../types/live';
import {
  DEFAULT_BEAUTY_ADJUSTMENTS,
  drawBeautyFilteredImage,
} from '../shorts/beautyCamEngine';
import { getFilterById } from '../shorts/videoFilters';

export interface LiveFxConfig {
  mood: LiveMood;
  intensity: number; // 0..100
  masksEnabled: boolean;
  mirrored: boolean;
  fitContain?: boolean;
  comicCaption?: string;
}

export type LiveSoundCueId =
  | 'sparkle'
  | 'haunt_chime'
  | 'rumble'
  | 'boing'
  | 'rimshot'
  | 'horn';

export const LIVE_SOUNDBOARD_CUES: Record<
  Exclude<LiveMood, 'natural'>,
  Array<{ id: LiveSoundCueId; label: string }>
> = {
  beauty: [{ id: 'sparkle', label: 'Sparkle Chime' }],
  scary: [
    { id: 'haunt_chime', label: 'Haunted Chime' },
    { id: 'rumble', label: 'Low Rumble' },
  ],
  funny: [
    { id: 'boing', label: 'Boing' },
    { id: 'rimshot', label: 'Rimshot' },
    { id: 'horn', label: 'Party Horn' },
  ],
};

/**
 * Draws a single filtered frame from the host video element onto the target canvas,
 * reusing the existing Beauty smoothing engine and layering optional Scary/Funny
 * mood grading and animated canvas masks.
 */
export function drawLiveFxFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  config: LiveFxConfig,
  nowMs: number
): void {
  if (video.readyState < 2 || width <= 0 || height <= 0) return;

  const strength = Math.max(0, Math.min(1, config.intensity / 100));
  const t = nowMs / 1000;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  if (config.mood === 'natural' || strength === 0) {
    ctx.save();
    if (config.mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    drawCoverVideo(ctx, video, width, height, config.fitContain);
    ctx.restore();
    ctx.restore();
    return;
  }

  if (config.mood === 'beauty') {
    const scaledBeauty = {
      smooth: Math.round(DEFAULT_BEAUTY_ADJUSTMENTS.smooth * 1.45 * strength),
      brighten: Math.round(24 * strength),
      glow: Math.round(34 * strength),
      warmth: Math.round(14 * strength),
      rosy: Math.round(24 * strength),
      clarity: Math.round(8 * strength),
    };
    drawBeautyFilteredImage(
      ctx,
      video,
      width,
      height,
      getFilterById('original'),
      0,
      scaledBeauty,
      {
        mirrored: config.mirrored,
        coverFit: !config.fitContain,
      }
    );
    if (config.masksEnabled) {
      drawBeautySparkles(ctx, width, height, t, strength);
    }
    ctx.restore();
    return;
  }

  if (config.mood === 'scary') {
    const flicker = 0.88 + Math.sin(t * 23.0) * 0.04 + (Math.random() > 0.96 ? -0.14 : 0);
    ctx.save();
    if (config.mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    const sat = 1 - 0.72 * strength;
    const con = 1 + 0.5 * strength;
    const bri = Math.max(0.55, (1 - 0.22 * strength) * flicker);
    ctx.filter = `saturate(${sat.toFixed(2)}) contrast(${con.toFixed(2)}) brightness(${bri.toFixed(2)}) hue-rotate(${Math.round(
      -25 * strength
    )}deg)`;
    drawCoverVideo(ctx, video, width, height, config.fitContain);
    ctx.filter = 'none';
    ctx.restore();

    // Subtle cold emerald/crimson gloom tint
    ctx.fillStyle = `rgba(12, 24, 28, ${(0.22 * strength).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);

    // Creeping pulsing vignette
    const pulse = 0.55 + Math.sin(t * 2.2) * 0.08;
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.22,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.68
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(6, 4, 8, ${(0.88 * pulse * strength).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle analog scanlines
    ctx.fillStyle = `rgba(255,255,255,${(0.03 * strength).toFixed(3)})`;
    const offset = Math.floor((t * 48) % 6);
    for (let y = offset; y < height; y += 6) {
      ctx.fillRect(0, y, width, 1);
    }

    if (config.masksEnabled) {
      drawScaryOverlay(ctx, width, height, t, strength);
    }
    ctx.restore();
    return;
  }

  // FUNNY MODE: playful color pop + optional mirror/squeeze wobble + comic props
  ctx.save();
  if (config.mirrored) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  const wobbleX = config.masksEnabled && !config.fitContain ? 1 + Math.sin(t * 4.5) * 0.045 * strength : 1;
  const wobbleY = config.masksEnabled && !config.fitContain ? 1 - Math.sin(t * 4.5) * 0.045 * strength : 1;
  ctx.translate(width / 2, height / 2);
  ctx.scale(wobbleX, wobbleY);
  ctx.translate(-width / 2, -height / 2);
  ctx.filter = `saturate(${(1 + 0.65 * strength).toFixed(2)}) contrast(${(
    1 + 0.14 * strength
  ).toFixed(2)}) brightness(${(1 + 0.06 * strength).toFixed(2)})`;
  drawCoverVideo(ctx, video, width, height, config.fitContain);
  ctx.filter = 'none';
  ctx.restore();

  if (config.masksEnabled) {
    drawFunnyOverlay(ctx, width, height, t, strength, config.comicCaption);
  }
  ctx.restore();
}

function drawCoverVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  fitContain = false
): void {
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  if (fitContain) {
    ctx.fillStyle = '#0F0D0C';
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width / vw, height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (width - dw) / 2;
    const dy = (height - dh) / 2;
    ctx.drawImage(video, dx, dy, dw, dh);
    return;
  }
  const scale = Math.max(width / vw, height / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (width - dw) / 2;
  const dy = (height - dh) * 0.25; // Preserve headroom on vertical/wide crops
  ctx.drawImage(video, dx, dy, dw, dh);
}

function drawBeautySparkles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  strength: number
): void {
  const spots = [
    [0.14, 0.22],
    [0.86, 0.18],
    [0.18, 0.72],
    [0.84, 0.64],
    [0.52, 0.12],
  ];
  spots.forEach(([sx, sy], idx) => {
    const alpha = Math.max(0, Math.sin(t * 2.4 + idx * 1.4)) * 0.75 * strength;
    if (alpha <= 0.05) return;
    const x = sx * width;
    const y = sy * height + Math.sin(t * 1.5 + idx) * 6;
    const r = 7 + (idx % 2) * 4;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = `rgba(255, 240, 198, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

function drawScaryOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  strength: number
): void {
  // Subtle drifting bottom mist
  const mistGrad = ctx.createLinearGradient(0, height * 0.62, 0, height);
  mistGrad.addColorStop(0, 'rgba(180, 200, 195, 0)');
  mistGrad.addColorStop(1, `rgba(180, 200, 195, ${(0.22 * strength).toFixed(3)})`);
  ctx.fillStyle = mistGrad;
  ctx.fillRect(0, height * 0.62, width, height * 0.38);

  // Drifting corner bats silhouettes
  for (let i = 0; i < 3; i++) {
    const progress = ((t * (0.14 + i * 0.04) + i * 0.33) % 1.2) - 0.1;
    const bx = progress * width;
    const by = height * (0.14 + i * 0.08) + Math.sin(t * 4 + i) * 14;
    const wing = Math.sin(t * 14 + i * 2) * 8;
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = `rgba(12, 8, 12, ${(0.72 * strength).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-12, -10 + wing, -22, 2 + wing);
    ctx.quadraticCurveTo(-10, 6, -4, 4);
    ctx.lineTo(0, 8);
    ctx.lineTo(4, 4);
    ctx.quadraticCurveTo(10, 6, 22, 2 + wing);
    ctx.quadraticCurveTo(12, -10 + wing, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle glowing amber eyes peeking from top corner shadow
  const blink = Math.sin(t * 1.1) > -0.88 ? 1 : 0.1;
  ctx.save();
  ctx.fillStyle = `rgba(248, 180, 46, ${(0.62 * blink * strength).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(width * 0.13, height * 0.22, 5, 2.8 * blink, 0, 0, Math.PI * 2);
  ctx.ellipse(width * 0.165, height * 0.22, 5, 2.8 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFunnyOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  strength: number,
  caption?: string
): void {
  // Playful confetti dots drifting near top edges
  const colors = ['#F8B42E', '#BA1D2F', '#FFFDFB', '#10B981', '#F97316'];
  for (let i = 0; i < 12; i++) {
    const cx = ((i * 97 + t * (28 + (i % 4) * 9)) % (width + 40)) - 20;
    const cy = ((i * 61 + t * (45 + (i % 3) * 14)) % (height * 0.88));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 2 + i);
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.72 * strength;
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }

  // Optional comic speech burst badge in corner
  const label = (caption || 'HAHA!').trim().slice(0, 18).toUpperCase();
  if (label) {
    const bx = width * 0.8;
    const by = height * 0.18 + Math.sin(t * 5) * 4;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.sin(t * 3) * 0.08);
    ctx.fillStyle = '#F8B42E';
    ctx.strokeStyle = '#3A2200';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const spikes = 10;
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i * Math.PI) / spikes;
      const rad = i % 2 === 0 ? 46 : 36;
      const px = Math.cos(ang) * rad * 1.15;
      const py = Math.sin(ang) * rad * 0.68;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#3A2200';
    ctx.font = 'bold 14px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }
}

/** Synthesizes clean, zero-dependency Web Audio soundboard cues for live moods. */
export class LiveSoundboard {
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;

  private ensureContext(): { ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.dest = this.ctx.createMediaStreamDestination();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return { ctx: this.ctx, dest: this.dest! };
  }

  public getStreamAudioTrack(): MediaStreamTrack | null {
    const info = this.ensureContext();
    return info?.dest.stream.getAudioTracks()[0] || null;
  }

  public play(cue: LiveSoundCueId): void {
    const info = this.ensureContext();
    if (!info) return;
    const { ctx, dest } = info;
    const now = ctx.currentTime;

    const connect = (node: AudioNode) => {
      node.connect(ctx.destination);
      node.connect(dest);
    };

    if (cue === 'sparkle') {
      [880, 1175, 1568, 2093].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.06);
        gain.gain.setValueAtTime(0.001, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.06 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.35);
        osc.connect(gain);
        connect(gain);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.38);
      });
      return;
    }

    if (cue === 'haunt_chime') {
      [311, 293, 220].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.2);
        gain.gain.setValueAtTime(0.001, now + i * 0.2);
        gain.gain.exponentialRampToValueAtTime(0.15, now + i * 0.2 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.2 + 0.85);
        osc.connect(gain);
        connect(gain);
        osc.start(now + i * 0.2);
        osc.stop(now + i * 0.2 + 0.9);
      });
      return;
    }

    if (cue === 'rumble') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(72, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 1.0);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 140;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      osc.connect(filter);
      filter.connect(gain);
      connect(gain);
      osc.start(now);
      osc.stop(now + 1.2);
      return;
    }

    if (cue === 'boing') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.34);
      osc.frequency.exponentialRampToValueAtTime(410, now + 0.48);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      osc.connect(gain);
      connect(gain);
      osc.start(now);
      osc.stop(now + 0.6);
      return;
    }

    if (cue === 'rimshot') {
      // Quick snare-snare-crash feel
      [0, 0.16].forEach(delay => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now + delay);
        osc.frequency.exponentialRampToValueAtTime(90, now + delay + 0.1);
        gain.gain.setValueAtTime(0.22, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
        osc.connect(gain);
        connect(gain);
        osc.start(now + delay);
        osc.stop(now + delay + 0.14);
      });
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now + 0.34);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      noise.connect(gain);
      connect(gain);
      noise.start(now + 0.34);
      return;
    }

    if (cue === 'horn') {
      [523, 659, 784].forEach(freq => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.09, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(filter);
        filter.connect(gain);
        connect(gain);
        osc.start(now);
        osc.stop(now + 0.45);
      });
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.dest = null;
    }
  }
}
