import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  User,
  Note,
  Channel,
  LongVideo,
  Product,
  CartItem,
  GameScore,
  Message,
  NotificationItem,
  Transaction,
  EasypaisaDeposit,
  NoteComment,
  ChatProfile,
} from '../types';

function mapProfile(row: any): User {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    avatar: row.avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
    bio: row.bio || '',
    isAdmin: Boolean(row.is_admin),
    isVerified: Boolean(row.is_verified || row.is_admin),
    isBanned: Boolean(row.is_banned),
    coins: Number(row.coins ?? 0),
    followersCount: Number(row.followers_count ?? 0),
    followingCount: Number(row.following_count ?? 0),
    likesCount: Number(row.likes_count ?? 0),
  };
}

function mapNote(row: any, interaction?: { is_liked?: boolean; is_saved?: boolean }): Note {
  return {
    id: row.id,
    userId: row.user_id,
    author: {
      name: row.author_name,
      username: row.author_username,
      avatar: row.author_avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
    },
    title: row.title,
    content: row.content,
    images: Array.isArray(row.images) ? row.images : [],
    videoUrl: row.video_url || undefined,
    likes: Number(row.likes ?? 0),
    saves: Number(row.saves ?? 0),
    commentsCount: Number(row.comments_count ?? 0),
    tags: Array.isArray(row.tags) ? row.tags : [],
    isLiked: Boolean(interaction?.is_liked),
    isSaved: Boolean(interaction?.is_saved),
    createdAt: row.created_at,
  };
}

function mapChannel(row: any, isSubscribed?: boolean): Channel {
  return {
    id: row.id,
    ownerId: row.owner_id ?? null,
    handle: row.handle,
    name: row.name,
    description: row.description || '',
    avatar: row.avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
    bannerUrl: row.banner_url || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    subscribersCount: Number(row.subscribers_count ?? 0),
    isSubscribed: Boolean(isSubscribed),
    createdAt: row.created_at,
  };
}

function mapLongVideo(row: any): LongVideo {
  return {
    id: row.id,
    userId: row.user_id || '',
    channelId: row.channel_id || undefined,
    channelName: row.channel_name || undefined,
    author: {
      name: row.author_name,
      username: row.author_username,
      avatar: row.author_avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
    },
    title: row.title,
    description: row.description || '',
    videoUrl: row.video_url,
    thumbnailUrl: row.thumbnail_url || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    duration: Number(row.duration ?? 0),
    status: row.status,
    likes: Number(row.likes ?? 0),
    saves: Number(row.saves ?? 0),
    commentsCount: Number(row.comments_count ?? 0),
    createdAt: row.created_at,
  };
}

function mapProduct(row: any): Product {
  return {
    id: row.id,
    name: row.name ?? row.title ?? 'MoMi Product',
    category: row.category ?? 'Lifestyle',
    price: Number(row.price ?? 0),
    oldPrice: Number(row.old_price ?? row.original_price ?? row.price ?? 0),
    rating: Number(row.rating ?? 5),
    imageUrl: row.image_url ?? row.image ?? '/src/assets/images/market_product_bag_1795994626770.jpg',
    description: row.description || '',
    salesCount: Number(row.sales_count ?? 0),
  };
}

function mapTransaction(row: any): Transaction {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    type: row.type,
    amountCoins: Number(row.amount_coins),
    amountPkr: Number(row.amount_pkr),
    description: row.description,
    createdAt: row.created_at,
    status: row.status,
  };
}

function mapDeposit(row: any): EasypaisaDeposit {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    name: row.name,
    amountPkr: Number(row.amount_pkr),
    tid: row.tid,
    status: row.status,
    createdAt: row.created_at,
  };
}

function getLiveRedirectUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('localhost')) {
    return window.location.origin;
  }
  return 'https://ais-pre-jjkj2so66eaj4j7ftf2xme-116947563947.asia-east1.run.app';
}

export const supabaseService = {
  // ---------------- AUTH & PROFILES ----------------
  async getCurrentProfile(): Promise<User | null> {
    if (!isSupabaseConfigured) return null;
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (error) {
      console.error('Error fetching profile:', error.message);
      return null;
    }

    if (data) {
      const profile = mapProfile(data);
      if (profile.isBanned) {
        await supabase.auth.signOut();
        return null;
      }
      return profile;
    }

    // Ensure profile exists if user signed up before trigger ran
    const emailPrefix = (authData.user.email || 'user').split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');
    const fallbackUsername = `${emailPrefix}_${authData.user.id.slice(0, 4)}`.toLowerCase();
    const { data: created, error: insertErr } = await supabase
      .from('profiles')
      .insert({
        id: authData.user.id,
        username: authData.user.user_metadata?.username || fallbackUsername,
        name: authData.user.user_metadata?.name || emailPrefix,
        avatar: authData.user.user_metadata?.avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
      })
      .select()
      .single();

    if (insertErr) {
      console.error('Error creating fallback profile:', insertErr.message);
      return null;
    }
    return mapProfile(created);
  },

  async signUp(email: string, password: string, username: string, name: string): Promise<{ user: User | null; needsConfirmation: boolean }> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }

    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: getLiveRedirectUrl(),
        data: {
          username: cleanUsername,
          name: name.trim() || cleanUsername,
          app_name: 'MoMi',
        },
      },
    });

    if (error) throw error;

    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email already exists. Please sign in or use Email Code.');
    }

    // Session remains null until the user enters the 6-digit verification code
    if (!data.session) {
      return { user: null, needsConfirmation: true };
    }

    const profile = await this.getCurrentProfile();
    return { user: profile, needsConfirmation: false };
  },

  async sendEmailOtp(
    email: string,
    metadata?: { username?: string; name?: string }
  ): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const cleanEmail = email.trim();
    const cleanUsername = metadata?.username
      ? metadata.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
      : undefined;

    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        emailRedirectTo: getLiveRedirectUrl(),
        shouldCreateUser: true,
        data: {
          app_name: 'MoMi',
          ...(cleanUsername
            ? {
                username: cleanUsername,
                name: metadata?.name?.trim() || cleanUsername,
              }
            : {}),
        },
      },
    });
    if (error) throw error;
  },

  async resendConfirmationOtp(email: string, mode: 'signup' | 'email' | 'recovery' = 'signup'): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const cleanEmail = email.trim();
    if (mode === 'email') {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: getLiveRedirectUrl(),
          shouldCreateUser: true,
          data: { app_name: 'MoMi' },
        },
      });
      if (error) throw error;
      return;
    }

    if (mode === 'recovery') {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: getLiveRedirectUrl(),
      });
      if (error) throw error;
      return;
    }

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: {
        emailRedirectTo: getLiveRedirectUrl(),
      },
    });
    if (error) throw error;
  },

  async verifyEmailOtp(
    email: string,
    token: string,
    mode: 'signup' | 'email' = 'signup'
  ): Promise<User> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const cleanEmail = email.trim();
    const cleanToken = token.trim().replace(/\D/g, '');

    if (cleanToken.length !== 6) {
      throw new Error('Please enter the 6-digit verification code sent to your email.');
    }

    let { data, error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: mode,
    });

    if (error) {
      const altType = mode === 'signup' ? 'email' : 'signup';
      const fallback = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: altType,
      });
      if (!fallback.error) {
        data = fallback.data;
        error = null;
      }
    }

    if (error) throw error;
    if (!data.session && !data.user) {
      throw new Error('Verification did not establish a session. Please request a new 6-digit code.');
    }

    const profile = await this.getCurrentProfile();
    if (!profile) {
      throw new Error('Account verified, but could not load member profile.');
    }
    if (profile.isBanned) {
      await supabase.auth.signOut();
      throw new Error('This account has been suspended by an administrator.');
    }
    return profile;
  },

  async signIn(email: string, password: string): Promise<User> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;

    const profile = await this.getCurrentProfile();
    if (!profile) {
      throw new Error('Signed in, but could not load member profile.');
    }
    if (profile.isBanned) {
      await supabase.auth.signOut();
      throw new Error('This account has been suspended by an administrator.');
    }
    return profile;
  },

  async resetPassword(email: string): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getLiveRedirectUrl(),
    });
    if (error) throw error;
  },

  async verifyRecoveryOtpAndUpdatePassword(
    email: string,
    token: string,
    newPassword: string
  ): Promise<User> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const cleanEmail = email.trim();
    const cleanToken = token.trim().replace(/\D/g, '');
    if (cleanToken.length !== 6) {
      throw new Error('Please enter the 6-digit verification code sent to your email.');
    }

    const { error: verifyErr } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'recovery',
    });
    if (verifyErr) throw verifyErr;

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) throw updateErr;

    const profile = await this.getCurrentProfile();
    if (!profile) {
      throw new Error('Password updated, but could not load member profile.');
    }
    if (profile.isBanned) {
      await supabase.auth.signOut();
      throw new Error('This account has been suspended by an administrator.');
    }
    return profile;
  },

  async signOut(): Promise<void> {
    if (!isSupabaseConfigured) return;
    await supabase.auth.signOut();
  },

  async updateProfile(userId: string, updates: { name: string; bio: string; avatar: string }): Promise<User> {
    const { data, error } = await supabase
      .from('profiles')
      .update({
        name: updates.name.trim(),
        bio: updates.bio.trim(),
        avatar: updates.avatar.trim(),
      })
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;
    return mapProfile(data);
  },

  async getAllUsersAdmin(): Promise<User[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error loading users:', error.message);
      return [];
    }
    return (data || []).map(mapProfile);
  },

  async getChatContacts(): Promise<ChatProfile[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase.rpc('get_chat_contacts');
    if (error) {
      console.error('Error fetching chat contacts:', error.message);
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      username: row.username,
      name: row.name,
      avatar: row.avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
    }));
  },

  async banUser(userId: string, isBanned: boolean): Promise<void> {
    const { error } = await supabase
      .from('profiles')
      .update({ is_banned: isBanned })
      .eq('id', userId);
    if (error) throw error;
  },

  async setAdminRole(userId: string, isAdmin: boolean): Promise<void> {
    const { error } = await supabase
      .from('profiles')
      .update({ is_admin: isAdmin })
      .eq('id', userId);
    if (error) throw error;
  },

  // ---------------- NOTES & INTERACTIONS ----------------
  async getNotes(): Promise<Note[]> {
    if (!isSupabaseConfigured) return [];
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) return [];

    const [notesRes, interRes] = await Promise.all([
      supabase.from('notes').select('*').order('created_at', { ascending: false }),
      supabase.from('note_interactions').select('*').eq('user_id', authData.user.id),
    ]);

    if (notesRes.error) {
      console.error('Error fetching notes:', notesRes.error.message);
      return [];
    }

    const interMap = new Map<string, { is_liked: boolean; is_saved: boolean }>();
    for (const row of interRes.data || []) {
      interMap.set(row.note_id, { is_liked: row.is_liked, is_saved: row.is_saved });
    }

    return (notesRes.data || []).map(row => mapNote(row, interMap.get(row.id)));
  },

  async createNote(noteData: {
    userId: string;
    author: { name: string; username: string; avatar: string };
    title: string;
    content: string;
    images: string[];
    videoUrl?: string;
    tags: string[];
  }): Promise<Note> {
    const { data, error } = await supabase
      .from('notes')
      .insert({
        user_id: noteData.userId,
        author_name: noteData.author.name,
        author_username: noteData.author.username,
        author_avatar: noteData.author.avatar,
        title: noteData.title,
        content: noteData.content,
        images: noteData.images,
        video_url: noteData.videoUrl || null,
        tags: noteData.tags,
      })
      .select()
      .single();

    if (error) throw error;
    return mapNote(data);
  },

  async deleteNote(noteId: string): Promise<void> {
    const { error } = await supabase.from('notes').delete().eq('id', noteId);
    if (error) throw error;
  },

  async toggleLikeNote(noteId: string): Promise<{ isLiked: boolean; likes: number } | null> {
    const { data, error } = await supabase.rpc('toggle_note_like', { p_note_id: noteId });
    if (error) {
      console.error('Error toggling like:', error.message);
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    return row ? { isLiked: Boolean(row.is_liked), likes: Number(row.likes) } : null;
  },

  async toggleSaveNote(noteId: string): Promise<{ isSaved: boolean; saves: number } | null> {
    const { data, error } = await supabase.rpc('toggle_note_save', { p_note_id: noteId });
    if (error) {
      console.error('Error toggling save:', error.message);
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    return row ? { isSaved: Boolean(row.is_saved), saves: Number(row.saves) } : null;
  },

  async getNoteComments(noteId: string): Promise<NoteComment[]> {
    const { data, error } = await supabase
      .from('note_comments')
      .select('*')
      .eq('note_id', noteId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching comments:', error.message);
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      noteId: row.note_id,
      userId: row.user_id,
      name: row.author_name,
      avatar: row.author_avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
      text: row.text,
      createdAt: row.created_at,
    }));
  },

  async addNoteComment(noteId: string, text: string): Promise<NoteComment> {
    const { data, error } = await supabase.rpc('add_note_comment', {
      p_note_id: noteId,
      p_text: text.trim(),
    });
    if (error) throw error;
    return {
      id: data.id,
      noteId: data.note_id,
      userId: data.user_id,
      name: data.author_name,
      avatar: data.author_avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
      text: data.text,
      createdAt: data.created_at,
    };
  },

  // ---------------- CHANNELS & LONG VIDEOS ----------------
  async getChannels(): Promise<Channel[]> {
    if (!isSupabaseConfigured) return [];
    let currentUid: string | null = null;
    try {
      const { data: authData } = await supabase.auth.getUser();
      currentUid = authData.user?.id ?? null;
    } catch {
      currentUid = null;
    }

    const { data, error } = await supabase
      .from('channels')
      .select('*')
      .order('subscribers_count', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    const subscribedIds = new Set<string>();
    if (currentUid) {
      const { data: subs } = await supabase
        .from('channel_subscriptions')
        .select('channel_id')
        .eq('user_id', currentUid);
      for (const s of subs || []) {
        subscribedIds.add(s.channel_id);
      }
    }

    return (data || []).map(row => mapChannel(row, subscribedIds.has(row.id)));
  },

  async createChannel(channelData: {
    ownerId: string;
    name: string;
    handle: string;
    description: string;
    avatar: string;
    bannerUrl: string;
  }): Promise<Channel> {
    const cleanHandle = channelData.handle.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const { data, error } = await supabase
      .from('channels')
      .insert({
        owner_id: channelData.ownerId,
        name: channelData.name.trim(),
        handle: cleanHandle,
        description: channelData.description.trim(),
        avatar: channelData.avatar,
        banner_url: channelData.bannerUrl,
      })
      .select()
      .single();

    if (error) throw error;
    return mapChannel(data, false);
  },

  async tipCreator(recipientId: string, amountCoins: number): Promise<number> {
    const { data, error } = await supabase.rpc('tip_creator', {
      p_recipient_id: recipientId,
      p_amount_coins: amountCoins,
    });
    if (error) throw error;
    return Number(data);
  },

  async toggleChannelSubscription(channelId: string): Promise<{ isSubscribed: boolean; subscribersCount: number }> {
    const { data, error } = await supabase.rpc('toggle_channel_subscription', { p_channel_id: channelId });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return {
      isSubscribed: Boolean(row?.is_subscribed),
      subscribersCount: Number(row?.subscribers_count ?? 0),
    };
  },

  async getLongVideos(): Promise<LongVideo[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('long_videos')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }
    return (data || []).map(mapLongVideo);
  },

  async createLongVideo(videoData: {
    userId: string;
    channelId?: string;
    channelName?: string;
    author: { name: string; username: string; avatar: string };
    title: string;
    description: string;
    videoUrl: string;
    thumbnailUrl: string;
    duration: number;
  }): Promise<LongVideo> {
    const { data, error } = await supabase
      .from('long_videos')
      .insert({
        user_id: videoData.userId,
        channel_id: videoData.channelId || null,
        channel_name: videoData.channelName || null,
        author_name: videoData.author.name,
        author_username: videoData.author.username,
        author_avatar: videoData.author.avatar,
        title: videoData.title,
        description: videoData.description,
        video_url: videoData.videoUrl,
        thumbnail_url: videoData.thumbnailUrl,
        duration: videoData.duration,
        status: 'pending',
      })
      .select()
      .single();

    if (error) throw error;
    return mapLongVideo(data);
  },

  async updateLongVideoStatus(videoId: string, status: 'approved' | 'rejected'): Promise<void> {
    const { error } = await supabase
      .from('long_videos')
      .update({ status })
      .eq('id', videoId);
    if (error) throw error;
  },

  // ---------------- MARKET & CART ----------------
  async getProducts(): Promise<Product[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      throw new Error(error.message);
    }
    return (data || []).map(mapProduct);
  },

  async getCart(userId: string): Promise<CartItem[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('cart_items')
      .select('quantity, product:products(*)')
      .eq('user_id', userId);

    if (error) {
      console.error('Error fetching cart:', error.message);
      return [];
    }
    return (data || [])
      .filter((row: any) => Boolean(row.product))
      .map((row: any) => ({
        product: mapProduct(row.product),
        quantity: Number(row.quantity),
      }));
  },

  async addToCart(userId: string, product: Product): Promise<void> {
    const { data: existing } = await supabase
      .from('cart_items')
      .select('id, quantity')
      .eq('user_id', userId)
      .eq('product_id', product.id)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('cart_items')
        .update({ quantity: Number(existing.quantity) + 1 })
        .eq('id', existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('cart_items')
        .insert({ user_id: userId, product_id: product.id, quantity: 1 });
      if (error) throw error;
    }
  },

  async removeCartItem(userId: string, productId: string): Promise<void> {
    const { error } = await supabase
      .from('cart_items')
      .delete()
      .eq('user_id', userId)
      .eq('product_id', productId);
    if (error) throw error;
  },

  async checkoutCart(): Promise<number> {
    const { data, error } = await supabase.rpc('checkout_cart');
    if (error) throw error;
    return Number(data);
  },

  // ---------------- EASYPAISA DEPOSITS & TRANSACTIONS ----------------
  async getDeposits(): Promise<EasypaisaDeposit[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('easypaisa_deposits')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching deposits:', error.message);
      return [];
    }
    return (data || []).map(mapDeposit);
  },

  async submitDeposit(user: User, amountPkr: number, tid: string): Promise<EasypaisaDeposit> {
    const { data, error } = await supabase
      .from('easypaisa_deposits')
      .insert({
        user_id: user.id,
        username: user.username,
        name: user.name,
        amount_pkr: amountPkr,
        tid,
        status: 'pending',
      })
      .select()
      .single();

    if (error) throw error;

    await supabase.from('transactions').insert({
      user_id: user.id,
      username: user.username,
      type: 'deposit',
      amount_coins: Math.floor(amountPkr / 10),
      amount_pkr: amountPkr,
      description: `Easypaisa Deposit Topup (TID: ${tid})`,
      status: 'pending',
    });

    return mapDeposit(data);
  },

  async adminApproveDeposit(depositId: string): Promise<void> {
    const { error } = await supabase.rpc('admin_approve_deposit', {
      p_deposit_id: depositId,
    });
    if (error) throw error;
  },

  async adminRejectDeposit(depositId: string): Promise<void> {
    const { error } = await supabase.rpc('admin_reject_deposit', {
      p_deposit_id: depositId,
    });
    if (error) throw error;
  },

  async adminAddUnlimitedCredits(targetIdentifier: string, amountCoins: number): Promise<void> {
    const { error } = await supabase.rpc('admin_grant_credits', {
      p_target_identifier: targetIdentifier.trim(),
      p_amount_coins: amountCoins,
    });
    if (error) throw error;
  },

  async getTransactions(userId?: string): Promise<Transaction[]> {
    if (!isSupabaseConfigured) return [];
    let query = supabase
      .from('transactions')
      .select('*')
      .order('created_at', { ascending: false });

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching transactions:', error.message);
      return [];
    }
    return (data || []).map(mapTransaction);
  },

  // ---------------- GAMES & LUDO ----------------
  async enterLudoPaidRoom(roomName: string, entryFeePkr: number): Promise<number> {
    const { data, error } = await supabase.rpc('enter_ludo_paid_room', {
      p_room_name: roomName,
      p_entry_fee_pkr: entryFeePkr,
    });
    if (error) throw error;
    return Number(data);
  },

  async saveGameReward(
    gameName: 'memory' | 'speed' | 'quiz' | 'ludo',
    score: number,
    coinsEarned: number,
    description: string
  ): Promise<number> {
    const { data, error } = await supabase.rpc('award_game_reward', {
      p_game_name: gameName,
      p_score: score,
      p_coins: coinsEarned,
      p_description: description,
    });
    if (error) throw error;
    return Number(data);
  },

  async getLeaderboard(): Promise<GameScore[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('game_scores')
      .select('*')
      .order('score', { ascending: false })
      .limit(20);

    if (error) {
      console.error('Error fetching leaderboard:', error.message);
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      username: row.username,
      avatar: row.avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
      gameName: row.game_name,
      score: Number(row.score),
      coinsEarned: Number(row.coins_earned),
      createdAt: row.created_at,
    }));
  },

  // ---------------- MESSAGES & NOTIFICATIONS ----------------
  async getMessages(): Promise<Message[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching messages:', error.message);
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      senderId: row.sender_id,
      receiverId: row.receiver_id,
      text: row.text,
      createdAt: row.created_at,
      senderName: row.sender_name,
      senderAvatar: row.sender_avatar || '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
    }));
  },

  async sendMessage(sender: User, receiverId: string, text: string): Promise<Message> {
    const { data, error } = await supabase
      .from('messages')
      .insert({
        sender_id: sender.id,
        receiver_id: receiverId,
        text: text.trim(),
        sender_name: sender.name,
        sender_avatar: sender.avatar,
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      senderId: data.sender_id,
      receiverId: data.receiver_id,
      text: data.text,
      createdAt: data.created_at,
      senderName: data.sender_name,
      senderAvatar: data.sender_avatar,
    };
  },

  async getNotifications(): Promise<NotificationItem[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching notifications:', error.message);
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      type: row.type,
      title: row.title,
      description: row.description,
      time: row.created_at,
      read: Boolean(row.read),
      avatar: row.avatar || undefined,
    }));
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    await supabase.from('notifications').update({ read: true }).eq('id', notificationId);
  },
};
