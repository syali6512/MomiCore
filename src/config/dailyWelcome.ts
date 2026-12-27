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
    dayLabel: 'Director’s Desk Edition',
    kicker: 'Studio Edition',
    note: 'Quiet light, sharp frames, and a fresh canvas for your next story.',
    visitorHeadline: 'Stories framed with care.',
    artworkUrl: cinemaImg,
    focalClass: 'object-[50%_28%]',
  },
  {
    id: 'reading-salon',
    dayLabel: 'Reading Salon Edition',
    kicker: 'MomiSphere Spotlight',
    note: 'Step between films, pages, and spoken classics—all in one warm room.',
    visitorHeadline: 'Watch, read, and listen together.',
    artworkUrl: libraryImg,
    focalClass: 'object-[50%_24%]',
  },
  {
    id: 'vinyl-lounge',
    dayLabel: 'Listening Room Edition',
    kicker: 'Sound & Rhythm',
    note: 'Every reel carries a mood. Set your soundtrack and create unhurriedly.',
    visitorHeadline: 'Cinema, sound, and quiet craft.',
    artworkUrl: vinylImg,
    focalClass: 'object-[50%_30%]',
  },
  {
    id: 'golden-horizon',
    dayLabel: 'Golden Horizon Edition',
    kicker: 'Daily Inspiration',
    note: 'New skies, fresh angles, and moments worth keeping beyond the scroll.',
    visitorHeadline: 'Capture the hour before it fades.',
    artworkUrl: horizonImg,
    focalClass: 'object-[50%_20%]',
  },
  {
    id: 'dusk-terrace',
    dayLabel: 'Twilight Terrace Edition',
    kicker: 'Evening Showcase',
    note: 'Close the day with work you are proud to put your studio name behind.',
    visitorHeadline: 'Share your world after dusk.',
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
