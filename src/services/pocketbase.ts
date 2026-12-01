import { User, Note, LongVideo, Product, GameScore, Message, NotificationItem, Transaction } from '../types';

/**
 * PocketBase Service Layer for Momi
 * Designed for clean transition to PocketBase SDK (e.g. new PocketBase('http://127.0.0.1:8090'))
 */

const STORAGE_KEYS = {
  CURRENT_USER: 'momi_current_user',
  USERS: 'momi_users',
  NOTES: 'momi_notes',
  LONG_VIDEOS: 'momi_long_videos',
  PRODUCTS: 'momi_products',
  GAME_SCORES: 'momi_game_scores',
  MESSAGES: 'momi_messages',
  NOTIFICATIONS: 'momi_notifications',
  CART: 'momi_cart',
  ADMIN_ACCOUNTS: 'momi_admin_accounts',
  EASYPAISA_DEPOSITS: 'momi_easypaisa_deposits',
  TRANSACTIONS: 'momi_transactions',
};

const INITIAL_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx_1',
    userId: 'user_admin',
    username: 'momi_admin',
    type: 'admin_grant',
    amountCoins: 10000,
    amountPkr: 100000,
    description: 'Initial Platform Genesis Admin Treasury Grant',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_2',
    userId: 'user_1',
    username: 'chloe_style',
    type: 'deposit',
    amountCoins: 100,
    amountPkr: 1000,
    description: 'Easypaisa Deposit Topup (TID987654321)',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_3',
    userId: 'user_1',
    username: 'chloe_style',
    type: 'game_fee',
    amountCoins: -2,
    amountPkr: -20,
    description: 'Ludo Star 20 Rs Pro Room Entry Fee',
    createdAt: new Date(Date.now() - 3600000 * 6).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_4',
    userId: 'user_1',
    username: 'chloe_style',
    type: 'game_win',
    amountCoins: 100,
    amountPkr: 1000,
    description: 'Ludo Star Match Win - Highest Earner Champion',
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_5',
    userId: 'user_2',
    username: 'neo_cyber',
    type: 'game_win',
    amountCoins: 50,
    amountPkr: 500,
    description: 'Speed Reflex Arena 1st Place Victory',
    createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_6',
    userId: 'user_1',
    username: 'chloe_style',
    type: 'deposit',
    amountCoins: 100,
    amountPkr: 1000,
    description: 'Easypaisa Deposit (TID987654321)',
    createdAt: new Date().toISOString(),
    status: 'pending',
  }
];

// Initial Mock Seed Data
const INITIAL_USERS: User[] = [
  {
    id: 'user_admin',
    username: 'momi_admin',
    name: 'MoMi Official & Admin',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
    bio: 'Official MoMi Creator & Platform Administrator. Welcome to the future of social media!',
    isAdmin: true,
    isBanned: false,
    coins: 999999, // Unlimited admin credits capability
    followersCount: 345000,
    followingCount: 42,
    likesCount: 1820000,
  },
  {
    id: 'user_1',
    username: 'chloe_style',
    name: 'Chloe 🖤',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
    bio: 'Minimalist fashion, Tokyo nights & dark aesthetic daily ✨',
    isAdmin: false,
    isBanned: false,
    coins: 340,
    followersCount: 12400,
    followingCount: 310,
    likesCount: 89400,
  },
  {
    id: 'user_2',
    username: 'neo_cyber',
    name: 'Neo / Cyberpunk',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
    bio: 'Coding the future. Tech gear enthusiast & night rider 🏍️',
    isAdmin: false,
    isBanned: false,
    coins: 890,
    followersCount: 45200,
    followingCount: 180,
    likesCount: 312000,
  }
];

const INITIAL_ADMIN_ACCOUNTS: User[] = Array.from({ length: 10 }, (_, i) => ({
  id: `admin_managed_${i + 1}`,
  username: `momi_bot_${i + 1}`,
  name: `MoMi Creator ${i + 1}`,
  avatar: `https://images.unsplash.com/photo-${1500000000000 + i * 123456}?w=400&q=80`,
  bio: `Official managed brand creator account #${i + 1} on MoMi.`,
  isAdmin: true,
  isBanned: false,
  coins: 5000 + i * 1000,
  followersCount: 15000 + i * 2500,
  followingCount: 50,
  likesCount: 95000 + i * 12000,
}));

const INITIAL_NOTES: Note[] = [
  {
    id: 'note_1',
    userId: 'user_1',
    author: {
      name: 'Chloe 🖤',
      username: 'chloe_style',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
    },
    title: 'Dark Aesthetic Outfit Inspiration for Autumn Nights 🌙',
    content: 'Loving this oversized black blazer paired with red statement accents. Perfect vibe for night walks in Shibuya.',
    images: [
      '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
      '/src/assets/images/rednote_grid_fashion_1795994626965.jpg'
    ],
    likes: 3420,
    saves: 1250,
    commentsCount: 184,
    tags: ['#Fashion', '#DarkAesthetic', '#TokyoVibes', '#OOTD'],
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
  },
  {
    id: 'note_2',
    userId: 'user_2',
    author: {
      name: 'Neo / Cyberpunk',
      username: 'neo_cyber',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80',
    },
    title: 'New Mech Keyboards Setup & Desk Tour ⌨️⚡',
    content: 'Upgraded my workspace with custom red LED switches and matte black aluminum chassis. Clean code environment unlocked.',
    images: [
      '/src/assets/images/rednote_grid_fashion_1795994626965.jpg'
    ],
    videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
    likes: 8900,
    saves: 3400,
    commentsCount: 412,
    tags: ['#Tech', '#DeskTour', '#Developer', '#Setup'],
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  }
];

const INITIAL_LONG_VIDEOS: LongVideo[] = [
  {
    id: 'lv_1',
    userId: 'user_1',
    author: {
      name: 'Chloe 🖤',
      username: 'chloe_style',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
    },
    title: 'Complete Shibuya & Akihabara Night Walk Vlog (18 Mins) 🎥',
    description: 'Join me for an immersive 18-minute walking tour through neon-lit streets and underground fashion boutiques.',
    videoUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
    thumbnailUrl: '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    duration: 1080,
    status: 'approved',
    likes: 4520,
    saves: 1890,
    commentsCount: 310,
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  }
];

const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod_1',
    title: 'MoMi Limited Edition Noir Crossbody Leather Bag',
    price: 199.00,
    originalPrice: 299.00,
    image: '/src/assets/images/market_product_bag_1795994626770.jpg',
    category: 'Fashion',
    salesCount: 1420,
    rating: 4.9,
    description: 'Crafted from premium Italian calfskin with signature crimson hardware and secure magnetic clasp.',
  }
];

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

export const pbService = {
  init() {
    if (!localStorage.getItem(STORAGE_KEYS.USERS)) {
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(INITIAL_USERS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.ADMIN_ACCOUNTS)) {
      localStorage.setItem(STORAGE_KEYS.ADMIN_ACCOUNTS, JSON.stringify(INITIAL_ADMIN_ACCOUNTS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.NOTES)) {
      localStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(INITIAL_NOTES));
    }
    if (!localStorage.getItem(STORAGE_KEYS.LONG_VIDEOS)) {
      localStorage.setItem(STORAGE_KEYS.LONG_VIDEOS, JSON.stringify(INITIAL_LONG_VIDEOS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.PRODUCTS)) {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(INITIAL_PRODUCTS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.CURRENT_USER)) {
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(INITIAL_USERS[0]));
    }
    if (!localStorage.getItem(STORAGE_KEYS.TRANSACTIONS)) {
      localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.EASYPAISA_DEPOSITS)) {
      localStorage.setItem(STORAGE_KEYS.EASYPAISA_DEPOSITS, JSON.stringify([
        {
          id: 'dep_1',
          userId: 'user_1',
          username: 'chloe_style',
          name: 'Chloe 🖤',
          amountPkr: 1000,
          tid: 'TID987654321',
          status: 'pending',
          createdAt: new Date().toISOString()
        }
      ]));
    }
  },

  getTransactions(userId?: string): Transaction[] {
    this.init();
    const all: Transaction[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.TRANSACTIONS) || '[]');
    const sorted = all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    if (userId) {
      return sorted.filter(t => t.userId === userId || t.username === userId);
    }
    return sorted;
  },

  addTransaction(txData: Omit<Transaction, 'id' | 'createdAt'>): Transaction {
    this.init();
    const all: Transaction[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.TRANSACTIONS) || '[]');
    const newTx: Transaction = {
      ...txData,
      id: `tx_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      createdAt: new Date().toISOString(),
    };
    all.unshift(newTx);
    localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(all));
    return newTx;
  },

  getCurrentUser(): User {
    this.init();
    const data = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
    return data ? JSON.parse(data) : INITIAL_USERS[0];
  },

  setCurrentUser(user: User) {
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
  },

  getUsers(): User[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS) || '[]');
  },

  updateUser(updatedUser: User): User {
    const users = this.getUsers();
    const index = users.findIndex(u => u.id === updatedUser.id);
    if (index !== -1) {
      users[index] = updatedUser;
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    }
    const current = this.getCurrentUser();
    if (current.id === updatedUser.id) {
      this.setCurrentUser(updatedUser);
    }
    return updatedUser;
  },

  // Easypaisa Deposits & Unlimited Admin Add Credits
  getDeposits(): EasypaisaDeposit[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.EASYPAISA_DEPOSITS) || '[]');
  },

  submitDeposit(amountPkr: number, tid: string): EasypaisaDeposit {
    const user = this.getCurrentUser();
    const deposits = this.getDeposits();
    const newDep: EasypaisaDeposit = {
      id: `dep_${Date.now()}`,
      userId: user.id,
      username: user.username,
      name: user.name,
      amountPkr,
      tid,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    deposits.unshift(newDep);
    localStorage.setItem(STORAGE_KEYS.EASYPAISA_DEPOSITS, JSON.stringify(deposits));

    // Log pending transaction so user can monitor status in transaction log
    this.addTransaction({
      userId: user.id,
      username: user.username,
      type: 'deposit',
      amountCoins: Math.floor(amountPkr / 10),
      amountPkr,
      description: `Easypaisa Deposit Topup (TID: ${tid})`,
      status: 'pending',
    });

    return newDep;
  },

  adminApproveDeposit(depositId: string) {
    const deposits = this.getDeposits();
    const dep = deposits.find(d => d.id === depositId);
    if (dep && dep.status === 'pending') {
      dep.status = 'approved';
      localStorage.setItem(STORAGE_KEYS.EASYPAISA_DEPOSITS, JSON.stringify(deposits));

      // Credit coins to user (1 coin = 10 PKR)
      const users = this.getUsers();
      const targetUser = users.find(u => u.id === dep.userId);
      const coinsToAdd = Math.floor(dep.amountPkr / 10);
      if (targetUser) {
        targetUser.coins += coinsToAdd;
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
        const current = this.getCurrentUser();
        if (current.id === targetUser.id) {
          this.setCurrentUser(targetUser);
        }
      }

      // Record approved completed deposit transaction
      this.addTransaction({
        userId: dep.userId,
        username: dep.username,
        type: 'deposit',
        amountCoins: coinsToAdd,
        amountPkr: dep.amountPkr,
        description: `Approved Easypaisa Topup (TID: ${dep.tid})`,
        status: 'completed',
      });
    }
  },

  adminAddUnlimitedCredits(userId: string, amountCoins: number) {
    const users = this.getUsers();
    const targetUser = users.find(u => u.id === userId || u.username === userId);
    if (targetUser) {
      targetUser.coins += amountCoins;
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      const current = this.getCurrentUser();
      if (current.id === targetUser.id) {
        this.setCurrentUser(targetUser);
      }

      // Record admin credit injection transaction
      this.addTransaction({
        userId: targetUser.id,
        username: targetUser.username,
        type: 'admin_grant',
        amountCoins,
        amountPkr: amountCoins * 10,
        description: `Admin Grant: Added Unlimited Credits (+${amountCoins} Coins / Rs. ${(amountCoins * 10).toLocaleString()} PKR)`,
        status: 'completed',
      });
    }
  },

  getAdminAccounts(): User[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.ADMIN_ACCOUNTS) || '[]');
  },

  updateAdminAccount(updated: User): User[] {
    const list = this.getAdminAccounts();
    const idx = list.findIndex(u => u.id === updated.id);
    if (idx !== -1) {
      list[idx] = updated;
      localStorage.setItem(STORAGE_KEYS.ADMIN_ACCOUNTS, JSON.stringify(list));
    }
    return list;
  },

  getNotes(): Note[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTES) || '[]');
  },

  createNote(noteData: Omit<Note, 'id' | 'createdAt' | 'likes' | 'saves' | 'commentsCount'>): Note {
    const notes = this.getNotes();
    const newNote: Note = {
      ...noteData,
      id: `note_${Date.now()}`,
      likes: Math.floor(Math.random() * 50) + 5,
      saves: Math.floor(Math.random() * 20) + 2,
      commentsCount: 0,
      createdAt: new Date().toISOString(),
    };
    notes.unshift(newNote);
    localStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
    return newNote;
  },

  deleteNote(noteId: string) {
    const notes = this.getNotes().filter(n => n.id !== noteId);
    localStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
  },

  toggleLikeNote(noteId: string): Note | null {
    const notes = this.getNotes();
    const note = notes.find(n => n.id === noteId);
    if (note) {
      note.isLiked = !note.isLiked;
      note.likes += note.isLiked ? 1 : -1;
      localStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      return note;
    }
    return null;
  },

  toggleSaveNote(noteId: string): Note | null {
    const notes = this.getNotes();
    const note = notes.find(n => n.id === noteId);
    if (note) {
      note.isSaved = !note.isSaved;
      note.saves += note.isSaved ? 1 : -1;
      localStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(notes));
      return note;
    }
    return null;
  },

  getLongVideos(): LongVideo[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.LONG_VIDEOS) || '[]');
  },

  createLongVideo(videoData: Omit<LongVideo, 'id' | 'createdAt' | 'status' | 'likes' | 'saves' | 'commentsCount'>): LongVideo {
    const videos = this.getLongVideos();
    const newVid: LongVideo = {
      ...videoData,
      id: `lv_${Date.now()}`,
      status: 'pending',
      likes: 0,
      saves: 0,
      commentsCount: 0,
      createdAt: new Date().toISOString(),
    };
    videos.unshift(newVid);
    localStorage.setItem(STORAGE_KEYS.LONG_VIDEOS, JSON.stringify(videos));
    return newVid;
  },

  updateLongVideoStatus(videoId: string, status: 'approved' | 'rejected') {
    const videos = this.getLongVideos();
    const vid = videos.find(v => v.id === videoId);
    if (vid) {
      vid.status = status;
      localStorage.setItem(STORAGE_KEYS.LONG_VIDEOS, JSON.stringify(videos));
    }
  },

  getProducts(): Product[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.PRODUCTS) || '[]');
  },

  getCart(): { product: Product; quantity: number }[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.CART) || '[]');
  },

  addToCart(product: Product) {
    const cart = this.getCart();
    const existing = cart.find(item => item.product.id === product.id);
    if (existing) {
      existing.quantity += 1;
    } else {
      cart.push({ product, quantity: 1 });
    }
    localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(cart));
  },

  clearCart() {
    localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify([]));
  },

  saveGameScore(gameName: 'memory' | 'speed' | 'quiz', score: number, coinsEarned: number): GameScore {
    const user = this.getCurrentUser();
    user.coins += coinsEarned;
    this.updateUser(user);

    const scores: GameScore[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.GAME_SCORES) || '[]');
    const newScore: GameScore = {
      id: `score_${Date.now()}`,
      userId: user.id,
      username: user.username,
      avatar: user.avatar,
      gameName,
      score,
      coinsEarned,
      createdAt: new Date().toISOString(),
    };
    scores.unshift(newScore);
    localStorage.setItem(STORAGE_KEYS.GAME_SCORES, JSON.stringify(scores));

    if (coinsEarned > 0) {
      const gameLabel = gameName === 'memory' ? 'Memory Flip Card' : gameName === 'speed' ? 'Speed Reflex Tap' : 'Ludo & Brain Quiz';
      this.addTransaction({
        userId: user.id,
        username: user.username,
        type: 'game_win',
        amountCoins: coinsEarned,
        amountPkr: coinsEarned * 10,
        description: `${gameLabel} Victory Reward (Score: ${score})`,
        status: 'completed',
      });
    }

    return newScore;
  },

  getLeaderboard(): GameScore[] {
    this.init();
    const scores: GameScore[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.GAME_SCORES) || '[]');
    return scores.sort((a, b) => b.score - a.score).slice(0, 20);
  },

  getMessages(): Message[] {
    this.init();
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.MESSAGES) || '[]');
  },

  sendMessage(receiverId: string, text: string): Message {
    const user = this.getCurrentUser();
    const messages = this.getMessages();
    const msg: Message = {
      id: `msg_${Date.now()}`,
      senderId: user.id,
      receiverId,
      text,
      createdAt: new Date().toISOString(),
      senderName: user.name,
      senderAvatar: user.avatar,
    };
    messages.push(msg);
    localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(messages));
    return msg;
  },

  banUser(userId: string, isBanned: boolean) {
    const users = this.getUsers();
    const user = users.find(u => u.id === userId);
    if (user) {
      user.isBanned = isBanned;
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    }
  }
};
