import { RoyaltyFreeMediaItem } from '../types';

export interface SynthAudioPreset {
  id: string;
  bpm: number;
  durationSeconds: number;
  rootMidi: number;
  scaleIntervals: number[];
  chords: number[][];
  style: 'lofi' | 'ambient' | 'cinematic' | 'upbeat' | 'acoustic';
}

const SYNTH_PRESETS: Record<string, SynthAudioPreset> = {
  velvet_lofi: {
    id: 'velvet_lofi',
    bpm: 82,
    durationSeconds: 16,
    rootMidi: 57,
    scaleIntervals: [0, 3, 5, 7, 10, 12, 15],
    chords: [
      [0, 3, 7, 10],
      [5, 8, 12, 15],
      [3, 7, 10, 14],
      [7, 10, 14, 17],
    ],
    style: 'lofi',
  },
};

const generatedWavCache = new Map<string, string>();

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length * numChannels * 2 + 44;
  const arrayBuffer = new ArrayBuffer(length);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + buffer.length * numChannels * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, buffer.length * numChannels * 2, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function resolveRoyaltyFreeAudioUrl(item: RoyaltyFreeMediaItem): Promise<string> {
  if (!item.synthPreset && !item.mediaUrl.startsWith('synth:')) {
    return item.mediaUrl;
  }

  const cached = generatedWavCache.get(item.id);
  if (cached) return cached;

  const preset = SYNTH_PRESETS[item.synthPreset || 'velvet_lofi'] || SYNTH_PRESETS.velvet_lofi;
  const sampleRate = 22050;
  const totalSamples = Math.floor(sampleRate * preset.durationSeconds);

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;

  if (!OfflineCtx) {
    return '/media/audio/velvet_midnight_lofi.mp3';
  }

  const ctx = new OfflineCtx(2, totalSamples, sampleRate);
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.65, 0);
  masterGain.connect(ctx.destination);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = midiToFreq(preset.rootMidi);
  osc.connect(masterGain);
  osc.start(0);
  osc.stop(preset.durationSeconds);

  const rendered = await ctx.startRendering();
  const wavBlob = encodeAudioBufferToWavBlob(rendered);
  const blobUrl = URL.createObjectURL(wavBlob);
  generatedWavCache.set(item.id, blobUrl);
  return blobUrl;
}

export const BUILTIN_ROYALTY_FREE_MEDIA: RoyaltyFreeMediaItem[] = [
  // LOCAL STREAMABLE HD NO-COPYRIGHT VIDEO CLIPS (H.264 + AAC)
  {
    id: 'rf_vid_atelier',
    mediaType: 'video',
    title: 'Atelier Editorial Cinema Reel',
    category: 'Editorial & Luxury',
    creatorName: 'MomiCore Open Studio',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 10,
    mediaUrl: '/media/video/atelier_editorial_reel.mp4',
    thumbnailUrl: '/media/thumbs/hero.jpg',
    mood: 'Calm · Editorial',
    isBuiltin: true,
    createdAt: '2026-12-08T10:00:00Z',
  },
  {
    id: 'rf_vid_fashion',
    mediaType: 'video',
    title: 'Fashion Lookbook Motion Pan',
    category: 'Fashion & Lifestyle',
    creatorName: 'MomiCore Open Studio',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 10,
    mediaUrl: '/media/video/fashion_lookbook_motion.mp4',
    thumbnailUrl: '/media/thumbs/fashion.jpg',
    mood: 'Warm · Runway',
    isBuiltin: true,
    createdAt: '2026-12-07T10:00:00Z',
  },
  {
    id: 'rf_vid_noir_bag',
    mediaType: 'video',
    title: 'Noir Product Studio Showcase',
    category: 'Product & Unboxing',
    creatorName: 'MomiCore Open Studio',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 10,
    mediaUrl: '/media/video/noir_product_showcase.mp4',
    thumbnailUrl: '/media/thumbs/bag.jpg',
    mood: 'Sleek · Commercial',
    isBuiltin: true,
    createdAt: '2026-12-06T10:00:00Z',
  },
  {
    id: 'rf_vid_crimson_waves',
    mediaType: 'video',
    title: 'Crimson & Gold Audio Waves Backdrop',
    category: 'Abstract & Motion',
    creatorName: 'MomiCore Open Studio',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 10,
    mediaUrl: '/media/video/crimson_ember_waves.mp4',
    thumbnailUrl: '/media/thumbs/hero.jpg',
    mood: 'Bold · Podcast Visualizer',
    isBuiltin: true,
    createdAt: '2026-12-05T10:00:00Z',
  },
  {
    id: 'rf_vid_amber_spectrum',
    mediaType: 'video',
    title: 'Amber Vector Spectrum Visualizer',
    category: 'Abstract & Motion',
    creatorName: 'MomiCore Open Studio',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 10,
    mediaUrl: '/media/video/amber_spectrum_motion.mp4',
    thumbnailUrl: '/media/thumbs/bag.jpg',
    mood: 'Dynamic · Tech Intro',
    isBuiltin: true,
    createdAt: '2026-12-04T10:00:00Z',
  },
  {
    id: 'rf_vid_golden_broll',
    mediaType: 'video',
    title: 'Golden Horizon Gradient Flow',
    category: 'Ambient & Backgrounds',
    creatorName: 'MomiCore Open Studio',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 10,
    mediaUrl: '/media/video/golden_horizon_broll.mp4',
    thumbnailUrl: '/media/thumbs/fashion.jpg',
    mood: 'Dreamy · Title Screen',
    isBuiltin: true,
    createdAt: '2026-12-03T10:00:00Z',
  },

  // LOCAL STREAMABLE NO-COPYRIGHT STUDIO MP3 TRACKS
  {
    id: 'rf_aud_velvet',
    mediaType: 'audio',
    title: 'Velvet Midnight Lo-Fi',
    category: 'Lo-Fi & Chill',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 16,
    bpm: 82,
    mood: 'Warm · Study · Vlog',
    mediaUrl: '/media/audio/velvet_midnight_lofi.mp3',
    isBuiltin: true,
    createdAt: '2026-12-08T12:00:00Z',
  },
  {
    id: 'rf_aud_amber',
    mediaType: 'audio',
    title: 'Amber Horizon Pad',
    category: 'Ambient & Drone',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 18,
    bpm: 72,
    mood: 'Atmospheric · Calm',
    mediaUrl: '/media/audio/amber_horizon_pad.mp3',
    isBuiltin: true,
    createdAt: '2026-12-07T12:00:00Z',
  },
  {
    id: 'rf_aud_emerald',
    mediaType: 'audio',
    title: 'Emerald Pulse Beat',
    category: 'Upbeat & Tech',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 16,
    bpm: 112,
    mood: 'Modern · Product Reel',
    mediaUrl: '/media/audio/emerald_pulse_beat.mp3',
    isBuiltin: true,
    createdAt: '2026-12-06T12:00:00Z',
  },
  {
    id: 'rf_aud_cinema',
    mediaType: 'audio',
    title: 'Noir Atelier Underscore',
    category: 'Cinematic Score',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 18,
    bpm: 66,
    mood: 'Moody · Documentary',
    mediaUrl: '/media/audio/noir_atelier_score.mp3',
    isBuiltin: true,
    createdAt: '2026-12-05T12:00:00Z',
  },
  {
    id: 'rf_aud_matcha',
    mediaType: 'audio',
    title: 'Morning Matcha Rhodes',
    category: 'Acoustic & Lifestyle',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 16,
    bpm: 94,
    mood: 'Bright · Morning Routine',
    mediaUrl: '/media/audio/morning_matcha_rhodes.mp3',
    isBuiltin: true,
    createdAt: '2026-12-04T12:00:00Z',
  },
  {
    id: 'rf_aud_tech',
    mediaType: 'audio',
    title: 'Desk Setup Groove',
    category: 'Upbeat & Tech',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 16,
    bpm: 118,
    mood: 'Crisp · Desk & Unboxing',
    mediaUrl: '/media/audio/desk_setup_groove.mp3',
    isBuiltin: true,
    createdAt: '2026-12-03T12:00:00Z',
  },
  {
    id: 'rf_aud_golden',
    mediaType: 'audio',
    title: 'Golden Hour Ambient Drift',
    category: 'Ambient & Drone',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 20,
    bpm: 68,
    mood: 'Dreamy · Travel B-Roll',
    mediaUrl: '/media/audio/golden_hour_drift.mp3',
    isBuiltin: true,
    createdAt: '2026-12-02T12:00:00Z',
  },
  {
    id: 'rf_aud_rhodes',
    mediaType: 'audio',
    title: 'Late Night Rhodes Loop',
    category: 'Lo-Fi & Chill',
    creatorName: 'MomiCore Sound Lab',
    license: 'CC0 · Zero Copyright Claims',
    durationSeconds: 16,
    bpm: 88,
    mood: 'Smooth · Fashion Editorial',
    mediaUrl: '/media/audio/late_night_rhodes.mp3',
    isBuiltin: true,
    createdAt: '2026-12-01T12:00:00Z',
  },
];
