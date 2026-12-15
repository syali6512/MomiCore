import { Note } from '../types';

export interface ShowcasePersona {
  id: string;
  username: string;
  name: string;
  avatar: string;
  role: string;
  category: string;
  bio: string;
  defaultCover: string;
  defaultTags: string[];
  sampleTitle: string;
  sampleContent: string;
  sampleVideoUrl?: string;
  isVerified?: boolean;
  badgeTitle?: string;
}

export const SHOWCASE_PROFILES: ShowcasePersona[] = [];

export function getStarterShowcaseNotes(): Note[] {
  return [];
}
