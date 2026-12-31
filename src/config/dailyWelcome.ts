import { useEffect, useState } from 'react';
import cinemaImg from '../assets/images/welcome_banner_cinema_1798244396388.jpg';
import libraryImg from '../assets/images/welcome_banner_library_1798244397488.jpg';
import vinylImg from '../assets/images/welcome_banner_vinyl_1798244397356.jpg';
import horizonImg from '../assets/images/welcome_banner_horizon_1798244397285.jpg';
import rooftopImg from '../assets/images/welcome_banner_rooftop_1798244397527.jpg';

export interface DailyWelcomeEdition {
  id: string;
  dayLabel: string;
  kicker: string;
  note: string;
  visitorHeadline: string;
  artworkUrl: string;
  focalClass: string;
}

export const DAILY_WELCOME_EDITIONS: DailyWelcomeEdition[] = [
  {
    id: 'cinema-desk',
    dayLabel: 'The Director’s Desk',
    kicker: 'Today’s Creative Spark',
    note: 'One frame can hold an entire world. Find the detail others overlook, then build a story around it.',
    visitorHeadline: 'Make every frame feel like a first look.',
    artworkUrl: cinemaImg,
    focalClass: 'object-[50%_28%]',
  },
  {
    id: 'reading-salon',
    dayLabel: 'The Reading Salon',
    kicker: 'Ideas Worth Sharing',
    note: 'A line, a voice, a scene, a discovery. Let something you learn today become something someone remembers.',
    visitorHeadline: 'Let curiosity lead the next story.',
    artworkUrl: libraryImg,
    focalClass: 'object-[50%_24%]',
  },
  {
    id: 'vinyl-lounge',
    dayLabel: 'The Listening Room',
    kicker: 'Find Your Rhythm',
    note: 'Start with a sound, a feeling, or a quiet moment. Give it a shape—and let your own style do the talking.',
    visitorHeadline: 'Turn a feeling into something unforgettable.',
    artworkUrl: vinylImg,
    focalClass: 'object-[50%_30%]',
  },
  {
    id: 'golden-horizon',
    dayLabel: 'The Golden Hour',
    kicker: 'A Fresh Perspective',
    note: 'Look again at an ordinary moment. Change the angle, follow the light, and find the image only you could make.',
    visitorHeadline: 'The extraordinary is hiding in the everyday.',
    artworkUrl: horizonImg,
    focalClass: 'object-[50%_20%]',
  },
  {
    id: 'dusk-terrace',
    dayLabel: 'The Afterglow',
    kicker: 'Create. Then Share.',
    note: 'Your next idea does not need to be perfect to begin. Make a first version, give it your signature, and let it meet the world.',
    visitorHeadline: 'Give your next idea a place to shine.',
    artworkUrl: rooftopImg,
    focalClass: 'object-[50%_28%]',
  },
];

/** Returns a stable YYYY-MM-DD local calendar key so the banner rotates cleanly every 24h. */
export function getLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyDayIndex(date: Date = new Date()): number {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diffMs = date.getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diffMs / 86_400_000);
  return Math.abs(date.getFullYear() * 366 + dayOfYear);
}

export function getDailyWelcomeEdition(date: Date = new Date()): DailyWelcomeEdition {
  const idx = getDailyDayIndex(date) % DAILY_WELCOME_EDITIONS.length;
  return DAILY_WELCOME_EDITIONS[idx];
}

export function useDailyWelcomeEdition(): {
  edition: DailyWelcomeEdition;
  dayKey: string;
} {
  const [dayKey, setDayKey] = useState<string>(() => getLocalDayKey());

  useEffect(() => {
    const syncDay = () => {
      const nextKey = getLocalDayKey();
      setDayKey(prev => (prev === nextKey ? prev : nextKey));
    };

    // Check once a minute and whenever the user returns to the tab so rollover is automatic
    const timer = window.setInterval(syncDay, 60_000);
    window.addEventListener('focus', syncDay);
    document.addEventListener('visibilitychange', syncDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncDay);
      document.removeEventListener('visibilitychange', syncDay);
    };
  }, []);

  const edition = getDailyWelcomeEdition(new Date(`${dayKey}T12:00:00`));
  return { edition, dayKey };
}
