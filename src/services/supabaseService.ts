import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { buildAuthRedirectUrl } from '../utils/authRedirect';
import {
  User,
  Note,
  Channel,
  LongVideo,
  Product,
  CartItem,
  Message,
  NotificationItem,
  Transaction,
  EasypaisaDeposit,
  NoteComment,
  ChatProfile,
  PasskeyCredentialInfo,
  SecurityStatus,
  AppCountdown,
  RoyaltyFreeMediaItem,
} from '../types';
import { BUILTIN_ROYALTY_FREE_MEDIA } from '../lib/royaltyFreeCatalog';
import {
  createDevicePasskeyCredential,
  getDefaultDeviceLabel,
  isWebAuthnSupported,
  normalizeWebAuthnError,
  requestPasskeyAssertion,
  verifyWebAuthnAssertionSignature,
} from '../lib/webauthn';
import {
  DEFAULT_LAUNCH_ENDS_AT,
  DEFAULT_LAUNCH_SUBTITLE,
  normalizeCountdownTarget,
} from '../utils/hijriDate';

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return clean === 'syali6512@gmail.com';
}

export function canManageRoyaltyFreeLibrary(user?: User | null): boolean {
  if (!user || user.isBanned) return false;
  return Boolean(
    user.isOwner ||
      user.isAdmin ||
      isOwnerEmail(user.email) ||
      String(user.username || '').trim().toLowerCase() === 'syali6512'
  );
}

const missingSchemaResources = new Set<string>();

function isSchemaMissingError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || error.details || error.hint || '');
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    code === '42883' ||
    /could not find the table|could not find the function|schema cache|relation .* does not exist/i.test(msg)
  );
}

function noteMissingResource(resource: string, error: any): void {
  if (isSchemaMissingError(error)) {
    missingSchemaResources.add(resource);
  }
}

function getLocalProfileBanner(userId?: string): string | undefined {
  if (!userId || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem('momicore_profile_banners');
    if (!raw) return undefined;
    const map = JSON.parse(raw);
    return map[userId] || undefined;
  } catch {
    return undefined;
  }
}

function saveLocalProfileBanner(userId: string, bannerUrl?: string): void {
  if (!userId || !bannerUrl || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem('momicore_profile_banners');
    const map = raw ? JSON.parse(raw) : {};
    map[userId] = bannerUrl;
    window.localStorage.setItem('momicore_profile_banners', JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

const DEFAULT_MC_AVATAR = '/media/posters/poster_cinema_horizon.jpg';

function getLocalProfileAvatar(userId?: string): string | undefined {
  if (!userId || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem('momicore_profile_avatars');
    if (!raw) return undefined;
    const map = JSON.parse(raw);
    return map[userId] || undefined;
  } catch {
    return undefined;
  }
}

function saveLocalProfileAvatar(userId: string, avatarUrl?: string): void {
  if (!userId || !avatarUrl || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem('momicore_profile_avatars');
    const map = raw ? JSON.parse(raw) : {};
    map[userId] = avatarUrl;
    window.localStorage.setItem('momicore_profile_avatars', JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

function mapProfile(row: any, emailOrIndex?: string | number): User {
  const email = typeof emailOrIndex === 'string' ? emailOrIndex : undefined;
  const isOwner =
    isOwnerEmail(email) ||
    isOwnerEmail(row?.email) ||
    String(row?.username || '').toLowerCase() === 'syali6512';

  const isAdmin = Boolean(row.is_admin) || isOwner;
  const isVerified = Boolean(row.is_verified || isAdmin);

  let coins = Number(row.coins ?? (isOwner ? 999999999 : 1000));
  if (isOwner && coins < 999999999) {
    coins = 999999999;
  }

  const badgeTitle =
    row.badge_title ||
    (isOwner ? 'Platform Master' : isAdmin ? 'Administrator' : isVerified ? 'Verified Creator' : 'Momi Creator');

  const rowAvatar = typeof row.avatar === 'string' ? row.avatar.trim() : '';
  const localAvatar = getLocalProfileAvatar(row.id);
  const resolvedAvatar = rowAvatar || localAvatar || '';
  const rowBanner = typeof row.banner_url === 'string' ? row.banner_url.trim() : '';
  const resolvedBanner = rowBanner || getLocalProfileBanner(row.id) || '';

  return {
    id: row.id,
    email: email || row.email,
    username: row.username,
    name: row.name,
    avatar: resolvedAvatar,
    bannerUrl: resolvedBanner,
    bio: row.bio || (isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Creator ✨'),
    isAdmin,
    isOwner,
    isVerified,
    isConfirmed: Boolean(row.is_confirmed),
    badgeTitle,
    isBanned: Boolean(row.is_banned),
    coins,
    followersCount: Number(row.followers_count ?? (isOwner ? 12500 : 0)),
    followingCount: Number(row.following_count ?? 0),
    likesCount: Number(row.likes_count ?? (isOwner ? 8500 : 0)),
  };
}

function mapNote(row: any, interaction?: { is_liked?: boolean; is_saved?: boolean }): Note {
  return {
    id: row.id,
    userId: row.user_id,
    author: {
      name: row.author_name,
      username: row.author_username,
      avatar: row.author_avatar || '/media/posters/poster_cinema_horizon.jpg',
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
    avatar: row.avatar || '',
    bannerUrl: row.banner_url || '',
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
      avatar: row.author_avatar || '/media/posters/poster_cinema_horizon.jpg',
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
    name: row.name ?? row.title ?? 'MomiCore Product',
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

function getLiveRedirectUrl(returnPath?: string): string {
  return buildAuthRedirectUrl(returnPath);
}

export const supabaseService = {
  // Local persistent session helpers
  getLocallyStoredUser(): User | null {
    try {
      const raw = window.localStorage.getItem('momicore_auth_user');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id) {
        const isOwner = isOwnerEmail(parsed.email) || String(parsed.username || '').toLowerCase() === 'syali6512';
        if (isOwner) {
          parsed.isAdmin = true;
          parsed.isOwner = true;
          parsed.isVerified = true;
          if (Number(parsed.coins || 0) < 999999999) {
            parsed.coins = 999999999;
          }
        }
        return parsed;
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  },

  saveLocallyStoredUser(user: User): void {
    try {
      window.localStorage.setItem('momicore_auth_user', JSON.stringify(user));
      window.localStorage.setItem('momicore_stay_signed_in', 'true');
    } catch {
      // Ignore storage errors
    }
  },

  clearLocallyStoredUser(): void {
    try {
      window.localStorage.removeItem('momicore_auth_user');
    } catch {
      // Ignore
    }
  },

  // ---------------- AUTH & PROFILES ----------------
  async getCurrentProfile(): Promise<User | null> {
    let authUser: any = null;

    if (isSupabaseConfigured) {
      try {
        const { data: authData, error: authErr } = await supabase.auth.getUser();
        if (!authErr && authData?.user) {
          authUser = authData.user;
        } else {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData?.session?.user) {
            authUser = sessionData.session.user;
          }
        }
      } catch (err) {
        console.warn('Auth check warning:', err);
      }
    }

    // When Supabase Auth is active, require a real verified auth session (never elevate from localStorage alone)
    if (!authUser) {
      if (isSupabaseConfigured) {
        this.clearLocallyStoredUser();
        return null;
      }
      const cached = this.getLocallyStoredUser();
      if (cached && typeof window !== 'undefined' && window.localStorage.getItem('momicore_stay_signed_in') !== 'false') {
        return cached;
      }
      return null;
    }

    const email = authUser.email || '';
    const emailPrefix = (email || 'user').split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');
    const fallbackUsername = (authUser.user_metadata?.username || emailPrefix).toLowerCase();
    const fallbackName = authUser.user_metadata?.name || emailPrefix;
    const isOwner = isOwnerEmail(email) || fallbackUsername === 'syali6512';

    // 1. Try querying `profiles` table
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (data) {
        const profile = mapProfile(data, email);
        if (profile.isBanned) {
          await this.signOut();
          return null;
        }

        // Fallback to studios.cover_url / avatar if profiles row is missing them
        if (!data.banner_url || !data.avatar) {
          try {
            const { data: studioRow } = await supabase
              .from('studios')
              .select('cover_url, avatar')
              .eq('user_id', authUser.id)
              .maybeSingle();
            if (studioRow) {
              if (!data.banner_url && studioRow.cover_url) {
                profile.bannerUrl = String(studioRow.cover_url).trim();
              }
              if (!data.avatar && studioRow.avatar) {
                profile.avatar = String(studioRow.avatar).trim();
              }
            }
          } catch {
            // Non-fatal studio fallback
          }
        }

        // If owner, ensure Supabase DB has master admin and unlimited credits
        if (isOwner && (!data.is_admin || data.coins < 999999999)) {
          (async () => {
            try {
              await supabase
                .from('profiles')
                .update({ is_admin: true, is_verified: true, coins: 999999999 })
                .eq('id', authUser.id);
            } catch {
              // Ignore
            }
          })();
        }

        this.saveLocallyStoredUser(profile);
        return profile;
      }
    } catch (fetchErr) {
      console.warn('Could not read profiles table:', fetchErr);
    }

    // 2. Try inserting / upserting into `profiles` table automatically
    try {
      const payload = {
        id: authUser.id,
        username: fallbackUsername,
        name: fallbackName,
        avatar: authUser.user_metadata?.avatar || '',
        banner_url: '',
        is_admin: isOwner,
        is_verified: isOwner,
        coins: isOwner ? 999999999 : 1000,
      };

      const { data: created } = await supabase
        .from('profiles')
        .upsert(payload, { onConflict: 'id' })
        .select()
        .maybeSingle();

      if (created) {
        const profile = mapProfile(created, email);
        this.saveLocallyStoredUser(profile);
        return profile;
      }
    } catch (insertErr) {
      console.warn('Could not insert profile into profiles:', insertErr);
    }

    // 3. Check `members` view / table for compatibility
    try {
      const { data: memberData } = await supabase
        .from('members')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (memberData) {
        const profile = mapProfile(memberData, email);
        this.saveLocallyStoredUser(profile);
        return profile;
      }
    } catch {
      // Ignore if members view does not exist yet
    }

    // 4. Always synthesize valid User profile so login NEVER fails even if table is missing or RLS restricts
    const syntheticProfile: User = {
      id: authUser.id,
      email,
      username: fallbackUsername,
      name: fallbackName,
      avatar: authUser.user_metadata?.avatar || getLocalProfileAvatar(authUser.id) || '',
      bannerUrl: authUser.user_metadata?.banner_url || getLocalProfileBanner(authUser.id) || '',
      bio: isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Creator ✨',
      isAdmin: isOwner || Boolean(authUser.user_metadata?.is_admin),
      isOwner,
      isVerified: isOwner || Boolean(authUser.user_metadata?.is_verified),
      isBanned: false,
      coins: isOwner ? 999999999 : 1000,
      followersCount: isOwner ? 12500 : 0,
      followingCount: 0,
      likesCount: isOwner ? 8500 : 0,
    };

    this.saveLocallyStoredUser(syntheticProfile);
    return syntheticProfile;
  },

  async signUp(email: string, password: string, username: string, name: string): Promise<User> {
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const cleanEmail = email.trim().toLowerCase();
    const isOwner = isOwnerEmail(cleanEmail) || cleanUsername === 'syali6512';

    if (!isSupabaseConfigured) {
      const fallback: User = {
        id: `user_${Date.now()}`,
        email: cleanEmail,
        username: cleanUsername,
        name: name.trim() || cleanUsername,
        avatar: '',
        bannerUrl: '',
        bio: isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Member ✨',
        isAdmin: isOwner,
        isOwner,
        isVerified: isOwner,
        isBanned: false,
        coins: isOwner ? 999999999 : 1000,
        followersCount: isOwner ? 12500 : 0,
        followingCount: 0,
        likesCount: isOwner ? 8500 : 0,
      };
      this.saveLocallyStoredUser(fallback);
      return fallback;
    }

    let authUserId: string = `user_${Date.now()}`;

    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: getLiveRedirectUrl(),
          data: {
            username: cleanUsername,
            name: name.trim() || cleanUsername,
            app_name: 'MomiCore',
            is_admin: isOwner,
            is_verified: isOwner,
          },
        },
      });

      if (error) {
        const errMsg = error.message?.toLowerCase() || '';
        if (errMsg.includes('already registered') || errMsg.includes('already exists') || errMsg.includes('identities')) {
          try {
            return await this.signIn(cleanEmail, password);
          } catch {
            throw new Error('An account with this email already exists. Please sign in with your password.');
          }
        }
        console.warn('Supabase sign-up notice:', error.message);
      }

      if (data?.user?.id) {
        authUserId = data.user.id;
      }
    } catch (err: any) {
      const msg = err?.message?.toLowerCase() || '';
      if (msg.includes('already exists') || msg.includes('already registered')) {
        throw err;
      }
      console.warn('Supabase signup fallback triggered:', err);
    }

    // Try signing in immediately with credentials
    try {
      const user = await this.signIn(cleanEmail, password);
      return user;
    } catch {
      // If sign in throws because Supabase requires email confirmation or has rate limit,
      // create and save their member profile locally and try to sync to database
      const fallback: User = {
        id: authUserId,
        email: cleanEmail,
        username: cleanUsername,
        name: name.trim() || cleanUsername,
        avatar: '',
        bannerUrl: '',
        bio: isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Member ✨',
        isAdmin: isOwner,
        isOwner,
        isVerified: isOwner,
        isBanned: false,
        coins: isOwner ? 999999999 : 1000,
        followersCount: isOwner ? 12500 : 0,
        followingCount: 0,
        likesCount: isOwner ? 8500 : 0,
      };

      try {
        void supabase.from('profiles').upsert(
          {
            id: authUserId,
            username: cleanUsername,
            name: name.trim() || cleanUsername,
            avatar: '',
            banner_url: '',
            is_admin: isOwner,
            is_verified: isOwner,
            coins: isOwner ? 999999999 : 1000,
          },
          { onConflict: 'id' }
        );
      } catch {
        // Ignore
      }

      this.saveLocallyStoredUser(fallback);
      return fallback;
    }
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
          app_name: 'MomiCore',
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
          data: { app_name: 'MomiCore' },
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
    const cleanEmail = email.trim().toLowerCase();
    const isOwner = isOwnerEmail(cleanEmail);

    if (!isSupabaseConfigured) {
      const emailPrefix = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');
      const user: User = {
        id: `user_${Date.now()}`,
        email: cleanEmail,
        username: emailPrefix,
        name: emailPrefix,
        avatar: '',
        bannerUrl: '',
        bio: isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Member ✨',
        isAdmin: isOwner,
        isOwner,
        isVerified: isOwner,
        isBanned: false,
        coins: isOwner ? 999999999 : 1000,
        followersCount: isOwner ? 12500 : 0,
        followingCount: 0,
        likesCount: isOwner ? 8500 : 0,
      };
      this.saveLocallyStoredUser(user);
      return user;
    }

    const { data: authData, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) throw error;

    let profile = await this.getCurrentProfile();
    if (!profile && authData?.user) {
      const emailPrefix = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');
      profile = {
        id: authData.user.id,
        email: cleanEmail,
        username: emailPrefix,
        name: emailPrefix,
        avatar: '',
        bannerUrl: '',
        bio: isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Member ✨',
        isAdmin: isOwner,
        isOwner,
        isVerified: isOwner,
        isBanned: false,
        coins: isOwner ? 999999999 : 1000,
        followersCount: isOwner ? 12500 : 0,
        followingCount: 0,
        likesCount: isOwner ? 8500 : 0,
      };
      this.saveLocallyStoredUser(profile);
    }

    if (!profile) {
      const emailPrefix = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');
      profile = {
        id: `user_${Date.now()}`,
        email: cleanEmail,
        username: emailPrefix,
        name: emailPrefix,
        avatar: '',
        bannerUrl: '',
        bio: isOwner ? 'MomiCore Platform Owner & Master Administrator' : 'MomiCore Member ✨',
        isAdmin: isOwner,
        isOwner,
        isVerified: isOwner,
        isBanned: false,
        coins: isOwner ? 999999999 : 1000,
        followersCount: isOwner ? 12500 : 0,
        followingCount: 0,
        likesCount: isOwner ? 8500 : 0,
      };
      this.saveLocallyStoredUser(profile);
    }

    if (profile.isBanned) {
      await this.signOut();
      throw new Error('This account has been suspended by an administrator.');
    }

    this.saveLocallyStoredUser(profile);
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

  async updatePasswordDirectly(newPassword: string): Promise<User> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) throw updateErr;

    const profile = await this.getCurrentProfile();
    if (profile) {
      this.saveLocallyStoredUser(profile);
      return profile;
    }

    const fallback: User = {
      id: 'updated_user',
      username: 'member',
      name: 'MomiCore Member',
      avatar: '',
      bannerUrl: '',
      bio: 'Exploring MomiCore ✨',
      isAdmin: false,
      isVerified: false,
      isBanned: false,
      coins: 1000,
      followersCount: 0,
      followingCount: 0,
      likesCount: 0,
    };
    this.saveLocallyStoredUser(fallback);
    return fallback;
  },

  async signOut(): Promise<void> {
    this.clearLocallyStoredUser();
    if (!isSupabaseConfigured) return;
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore
    }
  },

  async grantOwnerUnlimitedCredits(targetIdentifier?: string): Promise<number> {
    const target = targetIdentifier?.trim() || 'syali6512';
    if (isSupabaseConfigured) {
      try {
        await supabase.rpc('admin_grant_credits', {
          p_target_identifier: target,
          p_amount_coins: 999999999,
        });
      } catch {
        try {
          await supabase
            .from('profiles')
            .update({ coins: 999999999, is_admin: true, is_verified: true })
            .or(`username.eq.${target},id.eq.${target}`);
        } catch {
          // Ignore
        }
      }
    }
    const cached = this.getLocallyStoredUser();
    if (cached) {
      cached.coins = 999999999;
      cached.isAdmin = true;
      cached.isOwner = true;
      this.saveLocallyStoredUser(cached);
    }
    return 999999999;
  },

  async updateProfile(
    userId: string,
    updates: {
      name: string;
      bio: string;
      avatar: string;
      bannerUrl?: string;
      username?: string;
      category?: string;
      isVerified?: boolean;
    }
  ): Promise<User> {
    const cleanAvatar = updates.avatar.trim();
    const hasBannerUpdate = updates.bannerUrl !== undefined;
    const cleanBanner = updates.bannerUrl?.trim() ?? '';

    const basePayload: Record<string, unknown> = {
      name: updates.name.trim(),
      bio: updates.bio.trim(),
      avatar: cleanAvatar,
    };
    if (updates.username?.trim()) {
      basePayload.username = updates.username.trim();
    }
    if (typeof updates.isVerified === 'boolean') {
      basePayload.is_verified = updates.isVerified;
    }

    const fullPayload: Record<string, unknown> = hasBannerUpdate
      ? { ...basePayload, banner_url: cleanBanner }
      : basePayload;

    let data: any = null;
    let error: any = null;
    let studioSynced = false;

    if (isSupabaseConfigured) {
      const updateRes = await supabase
        .from('profiles')
        .update(fullPayload)
        .eq('id', userId)
        .select()
        .maybeSingle();

      data = updateRes.data;
      error = updateRes.error;

      if (error && hasBannerUpdate && String(error.message || '').toLowerCase().includes('banner_url')) {
        const retry = await supabase
          .from('profiles')
          .update(basePayload)
          .eq('id', userId)
          .select()
          .maybeSingle();
        data = retry.data;
        error = retry.error;
      }

      // If no profile row existed yet, upsert cleanly
      if (!data && (!error || error.code === 'PGRST116')) {
        const cached = this.getLocallyStoredUser();
        const fallbackUsername =
          updates.username?.trim() ||
          (cached?.id === userId ? cached.username : '') ||
          `user_${String(userId).replace(/[^a-z0-9]/gi, '').slice(0, 8) || Date.now()}`;
        const upsertRes = await supabase
          .from('profiles')
          .upsert(
            {
              id: userId,
              username: fallbackUsername,
              ...fullPayload,
            },
            { onConflict: 'id' }
          )
          .select()
          .maybeSingle();
        if (upsertRes.data) {
          data = upsertRes.data;
          error = null;
        } else if (upsertRes.error) {
          error = upsertRes.error;
        }
      }

      // CRITICAL: Keep public.studios synchronized so Home, Explore, Shorts, Studio & Admin
      // NEVER display a stale studios.cover_url over the updated profiles.banner_url.
      const studioPatch: Record<string, unknown> = {
        name: basePayload.name,
        bio: basePayload.bio,
        avatar: cleanAvatar,
      };
      if (hasBannerUpdate) studioPatch.cover_url = cleanBanner;
      if (updates.category?.trim()) studioPatch.category = updates.category.trim();
      if (typeof updates.isVerified === 'boolean') studioPatch.is_verified = updates.isVerified;

      try {
        const { data: stUpdated, error: stErr } = await supabase
          .from('studios')
          .update(studioPatch)
          .eq('user_id', userId)
          .select('id')
          .maybeSingle();

        if (!stErr && stUpdated) {
          studioSynced = true;
        } else if (!stErr && !stUpdated) {
          // Ensure a studio row exists so cover_url persists cleanly everywhere
          const stUsername = String(
            updates.username?.trim() ||
              data?.username ||
              `studio_${String(userId).replace(/[^a-z0-9]/gi, '').slice(0, 8)}`
          );
          const { error: stInsErr } = await supabase.from('studios').upsert(
            {
              user_id: userId,
              username: stUsername,
              name: String(basePayload.name || stUsername),
              bio: String(basePayload.bio || ''),
              category: updates.category?.trim() || 'Studio',
              avatar: cleanAvatar,
              cover_url: hasBannerUpdate ? cleanBanner : '',
              ...(typeof updates.isVerified === 'boolean' ? { is_verified: updates.isVerified } : {}),
            },
            { onConflict: 'user_id' }
          );
          if (!stInsErr) studioSynced = true;
        }
      } catch {
        // Non-fatal if studios table is not deployed yet
      }

      // Do NOT silently lie about saving if Supabase returned a real error
      if (error && !data && !studioSynced) {
        throw new Error(error.message || 'Could not save profile changes to the database.');
      }

      // Keep auth user metadata synchronized when updating own profile
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user?.id === userId) {
          const authMetaPayload: Record<string, string> = { name: String(basePayload.name) };
          if (cleanAvatar && !cleanAvatar.startsWith('data:')) {
            authMetaPayload.avatar = cleanAvatar;
          }
          if (hasBannerUpdate && cleanBanner && !cleanBanner.startsWith('data:')) {
            authMetaPayload.banner_url = cleanBanner;
          }
          await supabase.auth.updateUser({ data: authMetaPayload });
        }
      } catch {
        // Non-fatal metadata sync
      }
    }

    if (cleanAvatar) {
      saveLocalProfileAvatar(userId, cleanAvatar);
    }
    if (hasBannerUpdate && cleanBanner) {
      saveLocalProfileBanner(userId, cleanBanner);
    }

    if (!data) {
      if (isSupabaseConfigured && !studioSynced) {
        throw new Error(error?.message || 'Could not find user profile to update.');
      }
      const cached = this.getLocallyStoredUser();
      if (cached && cached.id === userId) {
        const merged: User = {
          ...cached,
          name: String(basePayload.name),
          bio: String(basePayload.bio),
          avatar: cleanAvatar || cached.avatar,
          bannerUrl: hasBannerUpdate ? cleanBanner : cached.bannerUrl,
        };
        this.saveLocallyStoredUser(merged);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('momicore-profile-updated', { detail: merged }));
        }
        return merged;
      }
      throw new Error(error?.message || 'Could not find user profile to update.');
    }

    const profile = mapProfile(data);
    if (cleanAvatar) profile.avatar = cleanAvatar;
    if (hasBannerUpdate) profile.bannerUrl = cleanBanner;

    const cached = this.getLocallyStoredUser();
    if (cached && cached.id === userId) {
      this.saveLocallyStoredUser({ ...cached, ...profile });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('momicore-profile-updated', { detail: profile }));
    }
    return profile;
  },

  async deleteUserAdmin(userId: string): Promise<void> {
    if (!isSupabaseConfigured || missingSchemaResources.has('profiles')) return;
    const { error } = await supabase.from('profiles').delete().eq('id', userId);
    if (error) {
      noteMissingResource('profiles', error);
      if (!isSchemaMissingError(error)) {
        throw new Error(error.message || 'Could not remove user from Supabase profiles.');
      }
    }
  },

  async getAllUsersAdmin(): Promise<User[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('profiles')) {
      const local = this.getLocallyStoredUser();
      return local ? [local] : [];
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      noteMissingResource('profiles', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice loading users:', error.message);
      }
      const local = this.getLocallyStoredUser();
      return local ? [local] : [];
    }
    return (data || []).map(mapProfile);
  },

  async getChatContacts(): Promise<ChatProfile[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('profiles')) return [];
    let currentUid: string | null = null;
    try {
      const { data: authData } = await supabase.auth.getUser();
      currentUid = authData.user?.id ?? null;
    } catch {
      currentUid = null;
    }

    const cachedUser = this.getLocallyStoredUser();
    if (cachedUser && (!cachedUser.isVerified && !cachedUser.isAdmin || cachedUser.isBanned)) {
      return [];
    }

    // Only Verified Content Creators (or Admins) appear in Private Creator Chat
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, name, avatar, is_verified, is_admin, badge_title, is_banned')
      .eq('is_banned', false)
      .or('is_verified.eq.true,is_admin.eq.true')
      .order('created_at', { ascending: false });

    if (!error && data) {
      return data
        .filter((row: any) => !currentUid || row.id !== currentUid)
        .map((row: any) => ({
          id: row.id,
          username: row.username,
          name: row.name,
          avatar: row.avatar || '',
          isVerified: Boolean(row.is_verified || row.is_admin),
          isAdmin: Boolean(row.is_admin),
          badgeTitle: row.badge_title || (row.is_admin ? 'Platform Master' : 'Verified Creator'),
        }));
    }

    if (error) noteMissingResource('profiles', error);
    if (missingSchemaResources.has('get_chat_contacts')) return [];

    // Fallback to RPC if direct query is blocked
    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_chat_contacts');
    if (rpcErr) {
      noteMissingResource('get_chat_contacts', rpcErr);
      if (!isSchemaMissingError(rpcErr)) {
        console.warn('Notice fetching chat contacts:', rpcErr.message);
      }
      return [];
    }
    return (rpcData || []).map((row: any) => ({
      id: row.id,
      username: row.username,
      name: row.name,
      avatar: row.avatar || '',
      isVerified: Boolean(row.is_verified ?? true),
      isAdmin: Boolean(row.is_admin ?? false),
      badgeTitle: row.badge_title || 'Verified Creator',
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
      .update({ is_admin: isAdmin, ...(isAdmin ? { is_verified: true } : {}) })
      .eq('id', userId);
    if (error) throw error;
  },

  async setVerifiedStatus(userId: string, isVerified: boolean, badgeTitle?: string): Promise<void> {
    const payload: Record<string, any> = { is_verified: isVerified };
    if (badgeTitle !== undefined) {
      payload.badge_title = isVerified ? badgeTitle.trim() || 'Verified Creator' : null;
    }

    let { error } = await supabase.from('profiles').update(payload).eq('id', userId);

    if (error && badgeTitle !== undefined && String(error.message || '').toLowerCase().includes('badge_title')) {
      const retry = await supabase.from('profiles').update({ is_verified: isVerified }).eq('id', userId);
      error = retry.error;
    }
    if (error) throw error;

    const cached = this.getLocallyStoredUser();
    if (cached && cached.id === userId) {
      cached.isVerified = isVerified;
      if (badgeTitle !== undefined) cached.badgeTitle = badgeTitle;
      this.saveLocallyStoredUser(cached);
    }

    try {
      await supabase.from('notifications').insert({
        user_id: userId,
        type: 'system',
        title: isVerified ? 'Verified Creator Badge Granted' : 'Verified Badge Revoked',
        description: isVerified
          ? 'An Administrator granted you the official MomiCore Verified Creator Badge. Private Creator Chat is now unlocked!'
          : 'Your Verified Creator Badge was removed by an Administrator.',
      });
    } catch {
      // Ignore notification insert errors if RLS blocks cross-user notification inserts
    }
  },

  // ---------------- NOTES & INTERACTIONS ----------------
  async getNotes(): Promise<Note[]> {
    if (!isSupabaseConfigured) return [];

    const { data: authData } = await supabase.auth.getUser();
    const [notesRes, interRes] = await Promise.all([
      supabase.from('notes').select('*').order('created_at', { ascending: false }),
      authData.user ? supabase.from('note_interactions').select('*').eq('user_id', authData.user.id) : Promise.resolve({ data: [] }),
    ]);

    if (notesRes.error) {
      throw new Error(notesRes.error.message || 'Could not fetch posts from Supabase.');
    }

    const interMap = new Map<string, { is_liked: boolean; is_saved: boolean }>();
    for (const row of (interRes as any).data || []) {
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
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.');
    }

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

    if (error) {
      throw new Error(error.message || 'Could not save post to Supabase.');
    }
    return mapNote(data);
  },

  async deleteNote(noteId: string): Promise<void> {
    if (typeof window !== 'undefined') {
      try {
        const existing = getLocalNotes();
        if (existing.some(n => n.id === noteId)) {
          window.localStorage.setItem(
            'momicore_local_notes',
            JSON.stringify(existing.filter(n => n.id !== noteId))
          );
        }
        if (noteId.startsWith('starter_')) {
          const rawDeleted = window.localStorage.getItem('momicore_deleted_note_ids');
          const deletedIds: string[] = rawDeleted ? JSON.parse(rawDeleted) : [];
          if (!deletedIds.includes(noteId)) {
            deletedIds.push(noteId);
            window.localStorage.setItem('momicore_deleted_note_ids', JSON.stringify(deletedIds));
          }
          return;
        }
      } catch {
        // Ignore storage errors
      }
      if (noteId.startsWith('local_')) {
        return;
      }
    }

    if (!isSupabaseConfigured) return;
    const { error } = await supabase.from('notes').delete().eq('id', noteId);
    if (error) throw error;
  },

  getDeletedStarterNoteIds(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('momicore_deleted_note_ids');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  async toggleLikeNote(noteId: string): Promise<{ isLiked: boolean; likes: number } | null> {
    if (!isSupabaseConfigured || missingSchemaResources.has('toggle_note_like')) return null;
    const { data, error } = await supabase.rpc('toggle_note_like', { p_note_id: noteId });
    if (error) {
      noteMissingResource('toggle_note_like', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice toggling like:', error.message);
      }
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    return row ? { isLiked: Boolean(row.is_liked), likes: Number(row.likes) } : null;
  },

  async toggleSaveNote(noteId: string): Promise<{ isSaved: boolean; saves: number } | null> {
    if (!isSupabaseConfigured || missingSchemaResources.has('toggle_note_save')) return null;
    const { data, error } = await supabase.rpc('toggle_note_save', { p_note_id: noteId });
    if (error) {
      noteMissingResource('toggle_note_save', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice toggling save:', error.message);
      }
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    return row ? { isSaved: Boolean(row.is_saved), saves: Number(row.saves) } : null;
  },

  async getNoteComments(noteId: string): Promise<NoteComment[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('note_comments')) return [];
    const { data, error } = await supabase
      .from('note_comments')
      .select('*')
      .eq('note_id', noteId)
      .order('created_at', { ascending: false });

    if (error) {
      noteMissingResource('note_comments', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice fetching comments:', error.message);
      }
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      noteId: row.note_id,
      userId: row.user_id,
      name: row.author_name,
      avatar: row.author_avatar || '/media/posters/poster_cinema_horizon.jpg',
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
      avatar: data.author_avatar || '/media/posters/poster_cinema_horizon.jpg',
      text: data.text,
      createdAt: data.created_at,
    };
  },

  // ---------------- CHANNELS & LONG VIDEOS ----------------
  async getChannels(): Promise<Channel[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('channels')) return [];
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
      noteMissingResource('channels', error);
      if (isSchemaMissingError(error)) return [];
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

  async updateChannelBranding(
    channelId: string,
    updates: { name?: string; description?: string; avatar?: string; bannerUrl?: string }
  ): Promise<Channel> {
    const payload: Record<string, any> = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.description !== undefined) payload.description = updates.description.trim();
    if (updates.avatar !== undefined) payload.avatar = updates.avatar.trim();
    if (updates.bannerUrl !== undefined) payload.banner_url = updates.bannerUrl.trim();

    const { data, error } = await supabase
      .from('channels')
      .update(payload)
      .eq('id', channelId)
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
    if (!isSupabaseConfigured || missingSchemaResources.has('long_videos')) return [];
    const { data, error } = await supabase
      .from('long_videos')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      noteMissingResource('long_videos', error);
      if (isSchemaMissingError(error)) return [];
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

  async deleteLongVideo(videoId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.from('long_videos').delete().eq('id', videoId);
    if (error) throw error;
  },

  async deleteChannel(channelId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.from('channels').delete().eq('id', channelId);
    if (error) throw error;
  },

  // ---------------- MARKET & CART ----------------
  async getProducts(): Promise<Product[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('products')) return [];
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      noteMissingResource('products', error);
      if (isSchemaMissingError(error)) return [];
      throw new Error(error.message);
    }
    return (data || []).map(mapProduct);
  },

  async getCart(userId: string): Promise<CartItem[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('cart_items')) return [];
    const { data, error } = await supabase
      .from('cart_items')
      .select('quantity, product:products(*)')
      .eq('user_id', userId);

    if (error) {
      noteMissingResource('cart_items', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice fetching cart:', error.message);
      }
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
    if (!isSupabaseConfigured || missingSchemaResources.has('easypaisa_deposits')) return [];
    const { data, error } = await supabase
      .from('easypaisa_deposits')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      noteMissingResource('easypaisa_deposits', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice fetching deposits:', error.message);
      }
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
    if (!isSupabaseConfigured || missingSchemaResources.has('transactions')) return [];
    let query = supabase
      .from('transactions')
      .select('*')
      .order('created_at', { ascending: false });

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data, error } = await query;
    if (error) {
      noteMissingResource('transactions', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice fetching transactions:', error.message);
      }
      return [];
    }
    return (data || []).map(mapTransaction);
  },


  // ---------------- MESSAGES & NOTIFICATIONS ----------------
  async getMessages(): Promise<Message[]> {
    if (!isSupabaseConfigured || missingSchemaResources.has('messages')) return [];
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      noteMissingResource('messages', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice fetching messages:', error.message);
      }
      return [];
    }
    return (data || []).map((row: any) => ({
      id: row.id,
      senderId: row.sender_id,
      receiverId: row.receiver_id,
      text: row.text,
      createdAt: row.created_at,
      senderName: row.sender_name,
      senderAvatar: row.sender_avatar || '/media/posters/poster_cinema_horizon.jpg',
    }));
  },

  async sendMessage(sender: User, receiverId: string, text: string): Promise<Message> {
    if (sender.isBanned || (!sender.isVerified && !sender.isAdmin)) {
      throw new Error('Private Chat is restricted to Verified Content Creators and Administrators.');
    }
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
    if (!isSupabaseConfigured || missingSchemaResources.has('notifications')) return [];
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      noteMissingResource('notifications', error);
      if (!isSchemaMissingError(error)) {
        console.warn('Notice fetching notifications:', error.message);
      }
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

  // ---------------- LIVE PASSKEY & QUICK PIN SECURITY ----------------
  async getSecurityStatus(): Promise<SecurityStatus> {
    if (!isSupabaseConfigured) {
      return { hasPin: false, pinUpdatedAt: null, passkeys: [] };
    }

    let hasPin = false;
    let pinUpdatedAt: string | null = null;
    let passkeys: PasskeyCredentialInfo[] = [];

    try {
      const { data, error } = await supabase.rpc('get_my_security_status');
      if (!error && data) {
        hasPin = Boolean(data.has_pin);
        pinUpdatedAt = data.pin_updated_at || null;
        if (Array.isArray(data.passkeys)) {
          passkeys = data.passkeys.map((k: any) => ({
            id: String(k.id),
            credentialId: String(k.credentialId || k.credential_id || ''),
            deviceLabel: String(k.deviceLabel || k.device_label || 'Biometric Passkey'),
            createdAt: String(k.createdAt || k.created_at || new Date().toISOString()),
            lastUsedAt: k.lastUsedAt || k.last_used_at || null,
          }));
        }
      }
    } catch {
      // Schema not applied yet or unauthenticated
    }

    // Merge Supabase native passkeys if enabled on project
    try {
      const passkeyApi = (supabase.auth as unknown as {
        passkey?: {
          listPasskeys?: () => Promise<{ data?: { passkeys?: any[] } | null; error?: any }>;
        };
      }).passkey;
      if (passkeyApi?.listPasskeys) {
        const { data: nativeData, error: nativeErr } = await passkeyApi.listPasskeys();
        if (!nativeErr && Array.isArray(nativeData?.passkeys)) {
          const existingIds = new Set(passkeys.map(p => p.credentialId));
          for (const nk of nativeData.passkeys) {
            const credId = String(nk.credential_id || nk.id);
            if (!existingIds.has(credId)) {
              passkeys.push({
                id: String(nk.id),
                credentialId: credId,
                deviceLabel: String(nk.friendly_name || 'Supabase Passkey'),
                createdAt: String(nk.created_at || new Date().toISOString()),
                lastUsedAt: nk.last_used_at || null,
              });
            }
          }
        }
      }
    } catch {
      // Ignore if native passkeys not enabled
    }

    return { hasPin, pinUpdatedAt, passkeys };
  },

  async setUserPin(pin: string): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured yet.');
    }
    const cleanPin = pin.trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      throw new Error('PIN must be 4 to 6 numeric digits.');
    }
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      throw new Error('Please sign in with your email and password (or Magic Code) first before setting a PIN.');
    }
    const { error } = await supabase.rpc('set_user_pin', { p_pin: cleanPin });
    if (error) {
      if (/could not find the function|schema cache/i.test(error.message)) {
        throw new Error('Run the latest supabase_schema.sql in your Supabase SQL Editor to enable live PIN authentication.');
      }
      throw new Error(error.message || 'Could not save PIN.');
    }
  },

  async removeUserPin(): Promise<void> {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.rpc('remove_user_pin');
    if (error) throw new Error(error.message || 'Could not remove PIN.');
  },

  async signInWithPin(identifier: string, pin: string): Promise<User> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    const cleanIdent = identifier.trim();
    const cleanPin = pin.trim();
    if (!cleanIdent) {
      throw new Error('Please enter your email or username.');
    }
    if (!/^\d{4,6}$/.test(cleanPin)) {
      throw new Error('PIN must be 4 to 6 numeric digits.');
    }

    const { data, error } = await supabase.rpc('verify_user_pin', {
      p_identifier: cleanIdent,
      p_pin: cleanPin,
    });

    if (error) {
      if (/could not find the function|schema cache/i.test(error.message)) {
        throw new Error('Run the latest supabase_schema.sql in your Supabase SQL Editor to enable live PIN sign-in.');
      }
      throw new Error(error.message || 'Invalid account or PIN.');
    }

    const row = data?.profile;
    const email = typeof data?.email === 'string' ? data.email : undefined;
    if (!row || !row.id) {
      throw new Error('Invalid account or PIN.');
    }

    const profile = mapProfile(row, email);
    if (profile.isBanned) {
      throw new Error('This account has been suspended by an administrator.');
    }

    this.saveLocallyStoredUser(profile);
    return profile;
  },

  async registerPasskey(deviceLabel?: string): Promise<PasskeyCredentialInfo> {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured yet.');
    }
    if (!isWebAuthnSupported()) {
      throw new Error('This browser or device does not support WebAuthn passkeys.');
    }

    const { data: authData } = await supabase.auth.getUser();
    const authUser = authData?.user;
    if (!authUser) {
      throw new Error('Please sign in with your email and password first before registering a passkey.');
    }

    const profile = await this.getCurrentProfile();
    const label = (deviceLabel || '').trim() || getDefaultDeviceLabel();

    // 1. Try Supabase Native Passkey endpoint first (if enabled in Supabase Dashboard)
    const passkeyApi = (supabase.auth as unknown as {
      passkey?: {
        registerPasskey?: (opts?: { friendlyName?: string }) => Promise<{ data?: any; error?: any }>;
      };
    }).passkey;

    if (passkeyApi?.registerPasskey) {
      const { data: nativeData, error: nativeErr } = await passkeyApi.registerPasskey({ friendlyName: label });
      if (!nativeErr && nativeData) {
        return {
          id: String(nativeData.id || Date.now()),
          credentialId: String(nativeData.credential_id || nativeData.id || ''),
          deviceLabel: label,
          createdAt: String(nativeData.created_at || new Date().toISOString()),
          lastUsedAt: null,
        };
      }
      // If user explicitly cancelled or iframe blocked, propagate that immediately
      const errName = nativeErr?.name || '';
      const errMsg = String(nativeErr?.message || '');
      if (errName === 'NotAllowedError' || /cancelled|permissions policy|iframe/i.test(errMsg)) {
        throw normalizeWebAuthnError(nativeErr);
      }
      // Otherwise fall through to live WebAuthn + user_passkeys RPC when GoTrue passkeys aren't toggled on
    }

    // 2. Live WebAuthn credential creation + Supabase user_passkeys registration
    const cred = await createDevicePasskeyCredential({
      userId: authUser.id,
      username: profile?.username || authUser.email || 'momicore_user',
      displayName: profile?.name || profile?.username || 'MomiCore Creator',
    });

    const { data: passkeyId, error: rpcErr } = await supabase.rpc('register_user_passkey', {
      p_credential_id: cred.credentialId,
      p_public_key_spki: cred.publicKeySpki,
      p_device_label: label,
      p_transports: cred.transports,
    });

    if (rpcErr) {
      if (/could not find the function|schema cache/i.test(rpcErr.message)) {
        throw new Error('Run the latest supabase_schema.sql in your Supabase SQL Editor to enable live Passkey registration.');
      }
      throw new Error(rpcErr.message || 'Could not save passkey to Supabase.');
    }

    return {
      id: String(passkeyId || Date.now()),
      credentialId: cred.credentialId,
      deviceLabel: label,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
  },

  async removePasskey(passkeyId: string): Promise<void> {
    if (!isSupabaseConfigured) return;

    const passkeyApi = (supabase.auth as unknown as {
      passkey?: {
        deletePasskey?: (params: { passkeyId: string }) => Promise<{ error?: any }>;
      };
    }).passkey;

    if (passkeyApi?.deletePasskey) {
      await passkeyApi.deletePasskey({ passkeyId }).catch(() => {});
    }

    const { error } = await supabase.rpc('delete_user_passkey', { p_passkey_id: passkeyId });
    if (error) {
      throw new Error(error.message || 'Failed to remove passkey.');
    }
  },

  async signInWithPasskey(identifier?: string): Promise<User> {
    if (!isSupabaseConfigured) {
      throw new Error('Authentication service is not configured yet.');
    }
    if (!isWebAuthnSupported()) {
      throw new Error('Passkeys are not supported in this browser. Try PIN or Email sign-in.');
    }

    // 1. Try Supabase Native Passkey sign-in first
    const passkeyApi = (supabase.auth as unknown as {
      passkey?: {
        signInWithPasskey?: () => Promise<{ data?: any; error?: any }>;
      };
    }).passkey;

    if (passkeyApi?.signInWithPasskey) {
      const { data: nativeData, error: nativeErr } = await passkeyApi.signInWithPasskey();
      if (!nativeErr && nativeData?.user) {
        const profile = await this.getCurrentProfile();
        if (profile) {
          if (profile.isBanned) {
            await this.signOut();
            throw new Error('This account has been suspended by an administrator.');
          }
          this.saveLocallyStoredUser(profile);
          return profile;
        }
      }
      const errName = nativeErr?.name || '';
      const errMsg = String(nativeErr?.message || '');
      if (errName === 'NotAllowedError' || /cancelled|permissions policy|iframe/i.test(errMsg)) {
        throw normalizeWebAuthnError(nativeErr);
      }
    }

    // 2. Live WebAuthn challenge + cryptographic assertion verified against Supabase user_passkeys
    const { data: optData, error: optErr } = await supabase.rpc('get_passkey_options_for_identifier', {
      p_identifier: identifier?.trim() || null,
    });

    if (optErr || !optData?.challenge) {
      if (optErr && /could not find the function|schema cache/i.test(optErr.message)) {
        throw new Error('Run the latest supabase_schema.sql in your Supabase SQL Editor to enable live Passkey sign-in.');
      }
      throw new Error(optErr?.message || 'Could not start passkey sign-in.');
    }

    const challenge = String(optData.challenge);
    const allowCredentialIds = Array.isArray(optData.credential_ids)
      ? optData.credential_ids.map((x: unknown) => String(x)).filter(Boolean)
      : undefined;

    const assertion = await requestPasskeyAssertion({
      challengeBase64Url: challenge,
      allowCredentialIds,
    });

    const { data: verified, error: verifyErr } = await supabase.rpc('verify_user_passkey', {
      p_credential_id: assertion.credentialId,
    });

    if (verifyErr || !verified?.profile) {
      throw new Error(verifyErr?.message || 'Passkey not recognized for any MomiCore account.');
    }

    const isCryptoValid = await verifyWebAuthnAssertionSignature({
      expectedChallenge: challenge,
      storedPublicKeySpki: String(verified.public_key_spki || ''),
      authenticatorData: assertion.authenticatorData,
      clientDataJSON: assertion.clientDataJSON,
      signature: assertion.signature,
    });

    if (!isCryptoValid) {
      throw new Error('Passkey cryptographic signature verification failed.');
    }

    const profile = mapProfile(verified.profile, typeof verified.email === 'string' ? verified.email : undefined);
    if (profile.isBanned) {
      throw new Error('This account has been suspended by an administrator.');
    }

    this.saveLocallyStoredUser(profile);
    return profile;
  },

  // ---------------- LIVE COUNTDOWN SETTINGS ----------------
  async getCountdown(): Promise<AppCountdown> {
    const normalizeCountdown = (cd: AppCountdown): AppCountdown => {
      const normalizedEndsAt = normalizeCountdownTarget(cd.endsAt);
      if (normalizedEndsAt !== cd.endsAt) {
        return {
          ...cd,
          subtitle: DEFAULT_LAUNCH_SUBTITLE,
          endsAt: normalizedEndsAt,
        };
      }
      return cd;
    };

    // Check local server database /api/landing/countdown first so updates reflect universally
    if (typeof fetch !== 'undefined') {
      try {
        const res = await fetch('/api/landing/countdown');
        if (res.ok) {
          const data = await res.json();
          if (data?.endsAt) {
            const normalized = normalizeCountdown(data as AppCountdown);
            if (typeof window !== 'undefined') {
              try {
                window.localStorage.setItem('momicore_countdown_override', JSON.stringify(normalized));
              } catch {
                // Ignore storage errors
              }
            }
            return normalized;
          }
        }
      } catch {
        // Fallback below
      }
    }

    let localFallback: AppCountdown | null = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('momicore_countdown_override');
        if (raw) {
          localFallback = normalizeCountdown(JSON.parse(raw) as AppCountdown);
        }
      } catch {
        // Ignore storage error
      }
    }

    if (isSupabaseConfigured && !missingSchemaResources.has('app_countdown')) {
      try {
        const { data, error } = await supabase
          .from('app_countdown')
          .select('*')
          .eq('id', 'primary')
          .maybeSingle();

        if (error) {
          noteMissingResource('app_countdown', error);
        } else if (data) {
          const live = normalizeCountdown({
            id: data.id,
            title: data.title || 'MomiCore Live Countdown',
            subtitle: data.subtitle || DEFAULT_LAUNCH_SUBTITLE,
            endsAt: data.ends_at,
            isActive: Boolean(data.is_active),
            updatedAt: data.updated_at,
          });
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem('momicore_countdown_override', JSON.stringify(live));
            } catch {
              // Ignore
            }
          }
          return live;
        }
      } catch {
        // Fallback below
      }
    }

    if (localFallback && localFallback.endsAt) {
      return localFallback;
    }

    return {
      id: 'primary',
      title: 'MomiCore Live Countdown',
      subtitle: DEFAULT_LAUNCH_SUBTITLE,
      endsAt: DEFAULT_LAUNCH_ENDS_AT,
      isActive: true,
    };
  },

  async updateCountdown(payload: {
    title: string;
    subtitle: string;
    endsAt: string;
    isActive: boolean;
  }): Promise<AppCountdown> {
    const cleanTitle = payload.title.trim() || 'MomiCore Live Countdown';
    const cleanSubtitle = payload.subtitle.trim();
    const rawEndsAt = payload.endsAt.trim();
    const parsedDate = new Date(rawEndsAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error('Please choose a valid ending date and time.');
    }
    const isWallClock = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(rawEndsAt);
    const isoEndsAt = isWallClock
      ? rawEndsAt.length === 16
        ? `${rawEndsAt}:00`
        : rawEndsAt
      : parsedDate.toISOString();

    const nextValue: AppCountdown = {
      id: 'primary',
      title: cleanTitle,
      subtitle: cleanSubtitle,
      endsAt: isoEndsAt,
      isActive: payload.isActive,
      updatedAt: new Date().toISOString(),
    };

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('momicore_countdown_override', JSON.stringify(nextValue));
      } catch {
        // Ignore
      }
    }

    if (typeof fetch !== 'undefined') {
      try {
        let authHeader: Record<string, string> = {};
        if (isSupabaseConfigured) {
          const { data } = await supabase.auth.getSession();
          if (data?.session?.access_token) {
            authHeader = { Authorization: `Bearer ${data.session.access_token}` };
          }
        }
        const res = await fetch('/api/landing/countdown', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'MomiCoreOwner',
            ...authHeader,
          },
          body: JSON.stringify(nextValue),
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody?.error || 'Owner authentication required to update countdown.');
        }
      } catch (err) {
        throw err instanceof Error ? err : new Error('Failed to update countdown.');
      }
    }

    if (isSupabaseConfigured && !missingSchemaResources.has('app_countdown')) {
      const { data, error } = await supabase
        .from('app_countdown')
        .upsert(
          {
            id: 'primary',
            title: cleanTitle,
            subtitle: cleanSubtitle,
            ends_at: isoEndsAt,
            is_active: payload.isActive,
            updated_at: nextValue.updatedAt,
          },
          { onConflict: 'id' }
        )
        .select()
        .maybeSingle();

      if (error) {
        noteMissingResource('app_countdown', error);
        if (!isSchemaMissingError(error)) {
          throw new Error(error.message);
        }
      } else if (data) {
        return {
          id: data.id,
          title: data.title,
          subtitle: data.subtitle || '',
          endsAt: data.ends_at,
          isActive: Boolean(data.is_active),
          updatedAt: data.updated_at,
        };
      }
    }

    return nextValue;
  },

  // ---------------- NO-COPYRIGHT VIDEO & AUDIO LIBRARY ----------------
  async getRoyaltyFreeMedia(): Promise<RoyaltyFreeMediaItem[]> {
    let localItems: RoyaltyFreeMediaItem[] = [];
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('momicore_royalty_free_media');
        if (raw) localItems = JSON.parse(raw);
      } catch {
        localItems = [];
      }
    }

    let remoteItems: RoyaltyFreeMediaItem[] = [];
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('royalty_free_media')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && data) {
          remoteItems = data.map((row: any) => ({
            id: row.id,
            userId: row.user_id || null,
            mediaType: row.media_type === 'audio' ? 'audio' : 'video',
            title: row.title,
            category: row.category || 'General',
            creatorName: row.creator_name || 'Community Contributor',
            license: row.license || 'CC0 · No Copyright',
            durationSeconds: Number(row.duration_seconds ?? 30),
            mediaUrl: row.media_url,
            thumbnailUrl: row.thumbnail_url || undefined,
            bpm: row.bpm ? Number(row.bpm) : undefined,
            mood: row.mood || undefined,
            isBuiltin: false,
            createdAt: row.created_at,
          }));
        }
      } catch {
        // Fallback smoothly if table isn't created yet
      }
    }

    const mergedMap = new Map<string, RoyaltyFreeMediaItem>();
    for (const item of remoteItems) mergedMap.set(item.id, item);
    for (const item of localItems) mergedMap.set(item.id, item);
    for (const item of BUILTIN_ROYALTY_FREE_MEDIA) mergedMap.set(item.id, item);

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  async addRoyaltyFreeMedia(payload: {
    userId?: string | null;
    mediaType: 'video' | 'audio';
    title: string;
    category: string;
    creatorName: string;
    license?: string;
    durationSeconds: number;
    mediaUrl: string;
    thumbnailUrl?: string;
    bpm?: number;
    mood?: string;
  }): Promise<RoyaltyFreeMediaItem> {
    // Enforce owner/admin authorization
    const cachedUser = this.getLocallyStoredUser();
    let authorized = canManageRoyaltyFreeLibrary(cachedUser);
    if (!authorized && isSupabaseConfigured) {
      const profile = await this.getCurrentProfile();
      authorized = canManageRoyaltyFreeLibrary(profile);
    }
    if (!authorized) {
      throw new Error('Only the platform owner can publish videos or audio to the No-Copyright Library.');
    }

    const cleanTitle = payload.title.trim();
    const cleanUrl = payload.mediaUrl.trim();
    if (!cleanTitle || !cleanUrl) {
      throw new Error('Title and media file or URL are required.');
    }

    const isSafeMediaUrl =
      cleanUrl.startsWith('https://') ||
      cleanUrl.startsWith('http://') ||
      cleanUrl.startsWith('/media/') ||
      cleanUrl.startsWith('/assets/') ||
      cleanUrl.startsWith('blob:') ||
      cleanUrl.startsWith('data:audio/') ||
      cleanUrl.startsWith('data:video/');
    if (!isSafeMediaUrl) {
      throw new Error('Please provide a valid HTTPS URL, /media path, or uploaded audio/video file.');
    }

    if (isSupabaseConfigured && payload.userId && !cleanUrl.startsWith('blob:')) {
      try {
        const { data, error } = await supabase
          .from('royalty_free_media')
          .insert({
            user_id: payload.userId,
            media_type: payload.mediaType,
            title: cleanTitle,
            category: payload.category.trim() || 'General',
            creator_name: payload.creatorName.trim() || 'MomiCore Studio',
            license: payload.license?.trim() || 'CC0 · Zero Copyright Claims',
            duration_seconds: Math.max(1, Math.round(payload.durationSeconds || 30)),
            media_url: cleanUrl,
            thumbnail_url: payload.thumbnailUrl || null,
            bpm: payload.bpm || null,
            mood: payload.mood?.trim() || null,
          })
          .select()
          .single();

        if (!error && data) {
          return {
            id: data.id,
            userId: data.user_id || null,
            mediaType: data.media_type === 'audio' ? 'audio' : 'video',
            title: data.title,
            category: data.category,
            creatorName: data.creator_name,
            license: data.license,
            durationSeconds: Number(data.duration_seconds ?? 30),
            mediaUrl: data.media_url,
            thumbnailUrl: data.thumbnail_url || undefined,
            bpm: data.bpm ? Number(data.bpm) : undefined,
            mood: data.mood || undefined,
            isBuiltin: false,
            createdAt: data.created_at,
          };
        }
      } catch {
        // Fallback to local library below
      }
    }

    const localEntry: RoyaltyFreeMediaItem = {
      id: `local_rf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: payload.userId || null,
      mediaType: payload.mediaType,
      title: cleanTitle,
      category: payload.category.trim() || 'General',
      creatorName: payload.creatorName.trim() || 'MomiCore Studio',
      license: payload.license?.trim() || 'CC0 · Zero Copyright Claims',
      durationSeconds: Math.max(1, Math.round(payload.durationSeconds || 30)),
      mediaUrl: cleanUrl,
      thumbnailUrl: payload.thumbnailUrl,
      bpm: payload.bpm,
      mood: payload.mood?.trim(),
      isBuiltin: false,
      createdAt: new Date().toISOString(),
    };

    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('momicore_royalty_free_media');
        const list: RoyaltyFreeMediaItem[] = raw ? JSON.parse(raw) : [];
        window.localStorage.setItem('momicore_royalty_free_media', JSON.stringify([localEntry, ...list]));
      } catch {
        // Ignore quota errors
      }
    }
    return localEntry;
  },

  async deleteRoyaltyFreeMedia(itemId: string): Promise<void> {
    const cachedUser = this.getLocallyStoredUser();
    let authorized = canManageRoyaltyFreeLibrary(cachedUser);
    if (!authorized && isSupabaseConfigured) {
      const profile = await this.getCurrentProfile();
      authorized = canManageRoyaltyFreeLibrary(profile);
    }
    if (!authorized) {
      throw new Error('Only the platform owner can remove items from the No-Copyright Library.');
    }

    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('momicore_royalty_free_media');
        if (raw) {
          const list: RoyaltyFreeMediaItem[] = JSON.parse(raw);
          window.localStorage.setItem(
            'momicore_royalty_free_media',
            JSON.stringify(list.filter(i => i.id !== itemId))
          );
        }
      } catch {
        // Ignore
      }
    }
    if (itemId.startsWith('local_rf_') || itemId.startsWith('rf_')) return;
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.from('royalty_free_media').delete().eq('id', itemId);
    if (error) throw error;
  },
};

function getLocalNotes(): Note[] {
  try {
    const raw = localStorage.getItem('momicore_local_notes');
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

function synthesizeLocalNote(noteData: {
  userId: string;
  author: { name: string; username: string; avatar: string };
  title: string;
  content: string;
  images: string[];
  videoUrl?: string;
  tags: string[];
}): Note {
  const newNote: Note = {
    id: 'local_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    userId: noteData.userId,
    author: noteData.author,
    title: noteData.title,
    content: noteData.content,
    images: noteData.images.length > 0 ? noteData.images : ['/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'],
    videoUrl: noteData.videoUrl,
    tags: noteData.tags,
    likes: 1,
    saves: 0,
    commentsCount: 0,
    isLiked: true,
    isSaved: false,
    createdAt: new Date().toISOString(),
  };
  try {
    const existing = getLocalNotes();
    localStorage.setItem('momicore_local_notes', JSON.stringify([newNote, ...existing]));
  } catch {}
  return newNote;
}

