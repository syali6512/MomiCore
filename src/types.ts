export interface User {
  id: string;
  email?: string;
  username: string;
  name: string;
  avatar: string;
  bio: string;
  isAdmin: boolean;
  isOwner?: boolean;
  isVerified: boolean;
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

export interface GameScore {
  id: string;
  userId: string;
  username: string;
  avatar: string;
  gameName: 'memory' | 'speed' | 'quiz' | 'ludo';
  score: number;
  coinsEarned: number;
  createdAt: string;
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
  type: 'deposit' | 'game_win' | 'game_fee' | 'market_purchase' | 'admin_grant';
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
}
