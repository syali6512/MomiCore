export interface User {
  id: string;
  email?: string;
  username: string;
  name: string;
  avatar: string;
  bannerUrl?: string;
  bio: string;
  isAdmin: boolean;
  isOwner?: boolean;
  isVerified: boolean;
  isConfirmed?: boolean;
  badgeTitle?: string;
  isBanned: boolean;
  coins: number;
  followersCount: number;
  followingCount: number;
  likesCount: number;
}

export interface Note {
  id: string;
  userId: string;
  author: {
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  };
  title: string;
  content: string;
  images: string[];
  videoUrl?: string;
  likes: number;
  saves: number;
  commentsCount: number;
  tags: string[];
  isLiked?: boolean;
  isSaved?: boolean;
  createdAt: string;
}

export interface Channel {
  id: string;
  ownerId: string | null;
  handle: string;
  name: string;
  description: string;
  avatar: string;
  bannerUrl: string;
  subscribersCount: number;
  isSubscribed?: boolean;
  createdAt: string;
}

export interface LongVideo {
  id: string;
  userId: string;
  channelId?: string;
  channelName?: string;
  author: {
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  };
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl: string;
  duration: number; // in seconds, up to 1800 (30 mins)
  status: 'pending' | 'approved' | 'rejected';
  likes: number;
  saves: number;
  commentsCount: number;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  oldPrice: number;
  rating: number;
  imageUrl: string;
  description: string;
  salesCount: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  text: string;
  createdAt: string;
  senderName: string;
  senderAvatar: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: 'like' | 'follow' | 'comment' | 'system';
  title: string;
  description: string;
  time: string;
  read: boolean;
  avatar?: string;
}

export interface Transaction {
  id: string;
  userId: string;
  username: string;
  type: 'deposit' | 'market_purchase' | 'admin_grant';
  amountCoins: number;
  amountPkr: number;
  description: string;
  createdAt: string;
  status: 'completed' | 'pending';
}

export interface EasypaisaDeposit {
  id: string;
  userId: string;
  username: string;
  name: string;
  amountPkr: number;
  tid: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface NoteComment {
  id: string;
  noteId: string;
  userId: string;
  name: string;
  avatar: string;
  text: string;
  createdAt: string;
}

export interface ChatProfile {
  id: string;
  username: string;
  name: string;
  avatar: string;
  isVerified?: boolean;
  isAdmin?: boolean;
  badgeTitle?: string;
}

export interface PasskeyCredentialInfo {
  id: string;
  credentialId: string;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt?: string | null;
}

export interface SecurityStatus {
  hasPin: boolean;
  pinUpdatedAt?: string | null;
  passkeys: PasskeyCredentialInfo[];
}

export interface AppCountdown {
  id: string;
  title: string;
  subtitle: string;
  endsAt: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface RoyaltyFreeMediaItem {
  id: string;
  userId?: string | null;
  mediaType: 'video' | 'audio';
  title: string;
  category: string;
  creatorName: string;
  license: string;
  durationSeconds: number;
  mediaUrl: string;
  thumbnailUrl?: string;
  bpm?: number;
  mood?: string;
  synthPreset?: string;
  isBuiltin?: boolean;
  createdAt: string;
}

export interface RoyaltyFreePlaylist {
  id: string;
  name: string;
  description?: string;
  mediaType: 'video' | 'audio';
  itemIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HomeSlide {
  id: string;
  slideNumber: number;
  title: string;
  smallText: string;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

