export interface User {
  id: string;
  username: string;
  name: string;
  avatar: string;
  bio: string;
  isAdmin: boolean;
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

export interface LongVideo {
  id: string;
  userId: string;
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
  title: string;
  price: number;
  originalPrice: number;
  image: string;
  category: string;
  salesCount: number;
  rating: number;
  description: string;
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
  gameName: 'memory' | 'speed' | 'quiz';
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

