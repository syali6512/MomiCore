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

export const SHOWCASE_PROFILES: ShowcasePersona[] = [
  {
    id: 'persona_amir',
    username: 'amir_cinema',
    name: 'Amir Khan',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&q=80',
    role: 'Independent Film Director',
    category: 'Movies & Cinema',
    bio: 'Original independent films, director cuts, and theatrical visual storytelling.',
    defaultCover: '/media/thumbs/intro_noir_gold_opener.jpg',
    defaultTags: ['#Movies', '#OriginalCinema', '#MomiCore'],
    sampleTitle: 'The Emerald Horizon — Original Feature Showcase',
    sampleContent:
      'Protected theatrical cinema series crafted for free public streaming with verified creator copyright protection.',
    isVerified: true,
  },
  {
    id: 'persona_sarah',
    username: 'sarah_dramas',
    name: 'Sarah Malik',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80',
    role: 'Drama Series Showrunner',
    category: 'Drama Series',
    bio: 'Original episodic dramas, scripted family sagas, and ensemble productions.',
    defaultCover: '/media/thumbs/hero.jpg',
    defaultTags: ['#Dramas', '#OriginalSeries', '#Storytelling'],
    sampleTitle: 'Crimson Courtyard — Episode Guide & Cast Lookbook',
    sampleContent:
      'Original multi-episode drama production protected under MomiCore Creator Copyright Registry.',
    isVerified: true,
  },
  {
    id: 'persona_zayn',
    username: 'zayn_academy',
    name: 'Zayn Tariq',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
    role: 'Curriculum & Course Lead',
    category: 'Learning Courses',
    bio: 'Structured filmmaking, design, and digital career courses free for every student.',
    defaultCover: '/media/thumbs/intro_kinetic_creator.jpg',
    defaultTags: ['#LearningCourses', '#FreeEducation', '#Masterclass'],
    sampleTitle: 'Complete Creator Production & Color Suite Masterclass',
    sampleContent:
      'Step-by-step free visual curriculum helping students master editing, storytelling, and monetization.',
    isVerified: true,
  },
  {
    id: 'persona_bilal',
    username: 'bilal_sound',
    name: 'Bilal Sound',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&q=80',
    role: 'Acoustic & Music Producer',
    category: 'Music & Audio',
    bio: 'Original acoustic sessions, orchestral scores, and studio mastering logs.',
    defaultCover: '/media/thumbs/outro_lofi_thanks.jpg',
    defaultTags: ['#Music', '#AcousticSessions', '#OriginalScore'],
    sampleTitle: 'Nocturne in Emerald — Live Analog Recording Session',
    sampleContent:
      'Original studio instrumentation recorded direct to tape with verified artist ownership.',
    isVerified: true,
  },
  {
    id: 'persona_chloe',
    username: 'chloe_atelier',
    name: 'Chloe Chen',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
    role: 'Haute Couture Designer',
    category: 'Fashion & Atelier',
    bio: 'Handcrafted tailoring, runway capsule collections, and artisanal textiles.',
    defaultCover: '/media/thumbs/fashion.jpg',
    defaultTags: ['#Fashion', '#Atelier', '#Craftsmanship'],
    sampleTitle: 'Crimson & Gold Evening Capsule — Lookbook Preview',
    sampleContent:
      'Original couture silhouettes documented from pattern drafting through final runway presentation.',
    isVerified: true,
  },
  {
    id: 'persona_arslan',
    username: 'chef_arslan',
    name: 'Arslan Chaudhry',
    avatar: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=400&q=80',
    role: 'Executive Culinary Artist',
    category: 'Culinary Arts',
    bio: 'Heritage regional recipes, artisan spice blends, and slow-fire gastronomy.',
    defaultCover: '/media/thumbs/intro_minimal_horizon.jpg',
    defaultTags: ['#CulinaryArts', '#HeritageRecipes', '#Gastronomy'],
    sampleTitle: 'Slow-Simmered Heritage Gastronomy — Chef Field Notes',
    sampleContent:
      'Authentic regional dishes preserved through step-by-step culinary documentation.',
    isVerified: true,
  },
  {
    id: 'persona_kiran',
    username: 'kiran_spaces',
    name: 'Kiran Studio',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80',
    role: 'Interior Architect',
    category: 'Architecture & Design',
    bio: 'Warm brutalism, travertine craftsmanship, and architectural lighting concepts.',
    defaultCover: '/media/thumbs/bag.jpg',
    defaultTags: ['#Architecture', '#InteriorDesign', '#SpatialArt'],
    sampleTitle: 'Layered Warm Lighting in Modern Travertine Courtyards',
    sampleContent:
      'Architectural material studies balancing indirect brass light against natural stone textures.',
    isVerified: true,
  },
  {
    id: 'persona_aurelia',
    username: 'aurelia_tech',
    name: 'Aurelia Vance',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
    role: 'Hardware & Tech Reviewer',
    category: 'Tech & Engineering',
    bio: 'Camera rigs, workstation engineering, and independent product breakdowns.',
    defaultCover: '/media/thumbs/gs_countdown_timer.jpg',
    defaultTags: ['#Tech', '#CreatorHardware', '#Engineering'],
    sampleTitle: 'Reference Display & Color Pipeline Calibration Guide',
    sampleContent:
      'Independent studio benchmarks built for creators building reliable home production rigs.',
    isVerified: true,
  },
  {
    id: 'persona_elena',
    username: 'elena_documentary',
    name: 'Elena Vance',
    avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&q=80',
    role: 'Travel & Culture Documentarian',
    category: 'Travel & Documentaries',
    bio: 'Cross-border cultural stories, mountain expeditions, and artisan portraits.',
    defaultCover: '/media/thumbs/outro_cinematic_credits.jpg',
    defaultTags: ['#Travel', '#Documentaries', '#CulturalStories'],
    sampleTitle: 'Highland Passes & Ancient Craft Guilds — Photo Dispatch',
    sampleContent:
      'Visual field dispatches spotlighting craftspeople and landscapes rarely seen on mainstream feeds.',
    isVerified: true,
  },
  {
    id: 'persona_official',
    username: 'momicore_originals',
    name: 'MomiCore Originals',
    avatar: '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp',
    role: 'Partner Program Showcase',
    category: 'Creator Monetization',
    bio: 'Official creator spotlight, copyright protection updates, and partner program milestones.',
    defaultCover: '/assets/landing/partner_banner.jpg',
    defaultTags: ['#MomiCore', '#PartnerProgram', '#CreatorRights'],
    sampleTitle: 'Your Voice. Your Brand. Your MOMI. — Creator Rights Guide',
    sampleContent:
      'How verified creators protect original work, grow subscribers, and earn sustainable revenue.',
    isVerified: true,
  },
];

export function getStarterShowcaseNotes(): Note[] {
  return SHOWCASE_PROFILES.map((p, idx) => ({
    id: `starter_note_${p.id}`,
    userId: `showcase_user_${p.id}`,
    author: {
      name: p.name,
      username: p.username,
      avatar: p.avatar,
      isVerified: p.isVerified ?? true,
    },
    title: p.sampleTitle,
    content: p.sampleContent,
    images: [p.defaultCover],
    videoUrl: p.sampleVideoUrl,
    likes: 0,
    saves: 0,
    commentsCount: 0,
    tags: p.defaultTags,
    isLiked: false,
    isSaved: false,
    createdAt: new Date(Date.now() - (idx + 1) * 3600 * 1000 * 4).toISOString(),
  }));
}
