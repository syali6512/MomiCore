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
    id: 'persona_chloe',
    username: 'chloe_noir',
    name: 'Chloe Chen',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
    role: 'Haute Couture Designer',
    category: 'Fashion & Atelier',
    bio: 'Atelier leather artisan, noir fashion editorials & tailored silhouettes. Paris · Milan.',
    defaultCover: '/src/assets/images/market_product_bag_1795994626770.jpg',
    defaultTags: ['#Fashion', '#NoirAtelier', '#LeatherCraft', '#MomiCore'],
    sampleTitle: 'Noir Atelier Capsule: Handcrafted Calfskin & Crimson Hardware',
    sampleContent:
      'Exploring sculptural leather work for 2026. Hand-stitched full-grain Italian calfskin with our signature brushed crimson edge dye. Designed for creators who value timeless structure over temporary trends.',
  },
  {
    id: 'persona_zayn',
    username: 'zayn_creator',
    name: 'Zayn Studio',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
    role: 'Studio & Tech Architect',
    category: 'Tech & Desk Setup',
    bio: 'Custom CNC mechanical keyboards, ambient dark aesthetics, 4K color grading rigs.',
    defaultCover: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    defaultTags: ['#DeskSetup', '#StudioWorkflow', '#MechanicalKeyboard', '#TechAesthetic'],
    sampleTitle: '2026 Minimalist Cinema Desk Setup: Warm Lighting & Acoustic Balance',
    sampleContent:
      'Refined the studio desk space with a solid walnut riser, custom lubed holy panda switches, and calibrated OLED reference monitoring. Clean cables and zero distractions keep focus at 100%.',
    sampleVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  },
  {
    id: 'persona_arslan',
    username: 'chef_arslan',
    name: 'Arslan Chaudhry',
    avatar: 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=400&q=80',
    role: 'Executive Chef & Culinary Artist',
    category: 'Culinary Arts',
    bio: 'Traditional spices, modern fusion gastronomy, artisan baking & slow-cooked heritage recipes.',
    defaultCover: '/src/assets/images/rednote_grid_fashion_1795994626965.jpg',
    defaultTags: ['#HeritageSpices', '#ArtisanBaking', '#CulinaryArt', '#FoodPK'],
    sampleTitle: 'The Alchemy of Slow-Cooked Nihari: Spice Balance & Stock Reduction',
    sampleContent:
      'True Nihari requires patience and slow simmering over 8 hours with marrow bones, roasted star anise, and whole cardamom. Here is the secret to achieving a velvety gravy without artificial starches.',
  },
  {
    id: 'persona_aurelia',
    username: 'aurelia_craft',
    name: 'Aurelia Vance',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
    role: 'Horology & Quiet Luxury',
    category: 'Luxury Lifestyle',
    bio: 'Vintage chronographs, espresso bars, timeless architecture & quiet luxury living.',
    defaultCover: '/src/assets/images/rednote_grid_fashion_1795994626965.jpg',
    defaultTags: ['#QuietLuxury', '#Horology', '#VintageWatch', '#AestheticLife'],
    sampleTitle: 'The Architecture of Time: Collecting 1970s Gold Bezels & Chronographs',
    sampleContent:
      'There is poetry in mechanical movements that ticking quartz can never replicate. Examining the proportion of champagne dials paired with chocolate alligator grain straps.',
  },
  {
    id: 'persona_sarah',
    username: 'sarah_daily',
    name: 'Sarah Daily',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80',
    role: 'Lifestyle & Morning Vlogger',
    category: 'Vlog & Wellness',
    bio: 'Cinematic daily vlogs, ceremonial matcha rituals, slow living & creative apartment tours.',
    defaultCover: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    defaultTags: ['#MorningRoutine', '#DailyVlog', '#MatchaRitual', '#SlowLiving'],
    sampleTitle: 'Quiet Mornings in the Atelier: Ceremonial Uji Matcha & Studio Planning',
    sampleContent:
      'Starting every creative day with whisked green tea in handmade ceramic chawan bowls. Slowing down the first sixty minutes changes the entire rhythm of creative output.',
  },
  {
    id: 'persona_amir',
    username: 'amir_cinematics',
    name: 'Amir Khan',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&q=80',
    role: 'Cinematographer & Colorist',
    category: 'Film & Broadcast',
    bio: 'Director of photography. Anamorphic lens tests, DaVinci Resolve color grading & cinema broadcasting.',
    defaultCover: '/src/assets/images/market_product_bag_1795994626770.jpg',
    defaultTags: ['#Cinematography', '#DaVinciResolve', '#AnamorphicLens', '#ColorGrading'],
    sampleTitle: 'Color Grading Low-Light Studio Footage: Rich Shadows Without Digital Noise',
    sampleContent:
      'Shadow roll-off separates amateur digital video from genuine cinema look. Using custom curves in DaVinci to preserve emerald undertones while keeping skin tones luminous.',
    sampleVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
  },
  {
    id: 'persona_elena',
    username: 'elena_style',
    name: 'Elena Street',
    avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&q=80',
    role: 'Streetwear & Denim Curator',
    category: 'Streetwear',
    bio: 'Heavyweight loopback cotton fleece, Japanese selvedge denim & sneaker archive.',
    defaultCover: '/src/assets/images/rednote_grid_fashion_1795994626965.jpg',
    defaultTags: ['#Streetwear', '#RawDenim', '#OOTD', '#SneakerArchive'],
    sampleTitle: 'Heavyweight Loopback Fleece & 16oz Selvedge: The Ultimate Daily Uniform',
    sampleContent:
      'Why 450gsm combed cotton fleece is the gold standard for oversized drops. Structured drape, double-layered hood, and zero shrinkage when properly pre-washed.',
  },
  {
    id: 'persona_official',
    username: 'momicore_official',
    name: 'MomiCore Atelier',
    avatar: '/assets/aistudio/momiroot_custom_logo.jpg',
    role: 'Official Platform HQ',
    category: 'Platform Official',
    bio: 'Official flagship announcements, artisan atelier releases, and creator monetization updates.',
    defaultCover: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    defaultTags: ['#MomiCore', '#OfficialDrop', '#AtelierRelease', '#PlatformUpdate'],
    sampleTitle: 'Welcome to MomiCore: Luxury Atelier, Cinema Broadcasts & PKR Treasury',
    sampleContent:
      'We are proud to introduce MomiCore — combining verified creator notes, high-definition cinema channels, curated market atelier, and instant Easypaisa wallet integration.',
  },
  {
    id: 'persona_kiran',
    username: 'kiran_interior',
    name: 'Kiran Studio',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80',
    role: 'Interior Architecture & Lighting',
    category: 'Interior Design',
    bio: 'Warm brutalism, architectural concrete, ambient lighting design & travertine stone furniture.',
    defaultCover: '/src/assets/images/market_product_bag_1795994626770.jpg',
    defaultTags: ['#InteriorArchitecture', '#WarmBrutalism', '#Travertine', '#LightingDesign'],
    sampleTitle: 'Architectural Lighting: Creating Emotional Depth with Layered Indirect Fixtures',
    sampleContent:
      'Direct recessed spotlights flatten spatial depth. Layering linear cove lighting with floor-level wash fixtures accentuates the porous texture of travertine and raw concrete walls.',
  },
  {
    id: 'persona_bilal',
    username: 'bilal_audio',
    name: 'Bilal Sound',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&q=80',
    role: 'Acoustic Engineer & Vinyl Collector',
    category: 'Hi-Fi Audio',
    bio: 'Vacuum tube amplifiers, horn speakers, rare jazz pressings & acoustic room treatment.',
    defaultCover: '/src/assets/images/rednote_grid_fashion_1795994626965.jpg',
    defaultTags: ['#HiFiAudio', '#VacuumTube', '#VinylCollection', '#AcousticDesign'],
    sampleTitle: 'The Warmth of Triode Tubes: Direct-Drive Turntables & Horn Speakers',
    sampleContent:
      'Listening sessions on custom 300B single-ended tube amplifiers reveal micro-dynamics in brass recordings that modern solid-state electronics often compress.',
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
    likes: 120 + idx * 45,
    saves: 35 + idx * 12,
    commentsCount: 8 + idx * 3,
    tags: p.defaultTags,
    isLiked: idx % 2 === 0,
    isSaved: false,
    createdAt: new Date(Date.now() - (idx + 1) * 3600 * 1000 * 4).toISOString(),
  }));
}
