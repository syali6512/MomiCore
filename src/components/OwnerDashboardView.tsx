import React, { useEffect, useState, useCallback } from 'react';
import { User, AppCountdown } from '../types';
import { supabaseService } from '../services/supabaseService';
import { ShowcaseEntryItem, ShowcaseUserItem } from './LandingPageView';
import { LiveVisitorsWidget } from './LiveVisitorsWidget';
import { CreatorAnalyticsPanel } from './CreatorAnalyticsPanel';
import { applyMomiCoreWatermarkToImageFile } from '../utils/watermark';
import { ownerFetch } from '../lib/ownerAuth';
import { sanitizeCsvCell, sanitizeHttpUrl, sanitizeMediaSrc } from '../utils/safeUrl';
import {
  UploadCloud,
  Users,
  Mail,
  Video,
  Timer,
  Eye,
  LogOut,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  Plus,
  ExternalLink,
  Copy,
  Download,
  ShieldCheck,
  RefreshCw,
  Pencil,
  UserPlus,
  X,
  Check,
  BarChart3,
} from 'lucide-react';

interface WaitlistRow {
  id: string;
  creatorName?: string;
  email: string;
  createdAt: string;
}

interface SubmissionRow {
  id: string;
  name: string;
  email: string;
  videoLink: string;
  niche: string;
  status: 'pending' | 'reviewed' | 'approved';
  createdAt: string;
}

interface CreatorDirectoryItem {
  id: string;
  creator: string;
  status: string;
  monetized: string;
  createdAt: string;
}

interface ManagedUserItem {
  id: string;
  username: string;
  name: string;
  email?: string;
  category: string;
  role: string;
  bio: string;
  avatar: string;
  coverUrl: string;
  defaultCover?: string;
  isVerified: boolean;
  isMonetized: boolean;
  isAdmin?: boolean;
  isOwner?: boolean;
  isBanned?: boolean;
  postsCount?: number;
  source?: string;
  createdAt: string;
}

interface OwnerDashboardViewProps {
  currentUser: User;
  onPreviewVisitorPage: () => void;
  onOpenAdminSlides?: () => void;
  onOpenLegacyStudio?: () => void;
  onLogout: () => void;
}

const MC_LOGO_SRC =
  '/assets/aistudio/Meta_AI_932420184_2105717323451916_8593487535929690423_n_20261206_021407_87dfc2b2.webp';

function toDatetimeLocalInput(iso: string): string {
  const trimmed = String(iso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed) && !/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed.slice(0, 16);
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return '';
  const tzOffsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  currentUser,
  onPreviewVisitorPage,
  onOpenAdminSlides,
  onOpenLegacyStudio,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<
    'upload' | 'users' | 'directory' | 'submissions' | 'waitlist' | 'countdown' | 'visitors' | 'analytics'
  >('users');

  const [platformUsers, setPlatformUsers] = useState<ManagedUserItem[]>([]);
  const [showcaseEntries, setShowcaseEntries] = useState<ShowcaseEntryItem[]>([]);
  const [directoryEntries, setDirectoryEntries] = useState<CreatorDirectoryItem[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistRow[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Posts Create / Edit form
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [selectedCreatorId, setSelectedCreatorId] = useState('');
  const [entryTitle, setEntryTitle] = useState('');
  const [entryDescription, setEntryDescription] = useState('');
  const [entryImageUrl, setEntryImageUrl] = useState('');
  const [entryVideoLink, setEntryVideoLink] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Users Create / Edit form (DP + Cover Image + Email + Password)
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState('');
  const [userHandle, setUserHandle] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userCategory, setUserCategory] = useState('General');
  const [userRole, setUserRole] = useState('Creator');
  const [userBio, setUserBio] = useState('');
  const [userAvatar, setUserAvatar] = useState('');
  const [userCover, setUserCover] = useState('');
  const [userVerified, setUserVerified] = useState(true);
  const [userMonetized, setUserMonetized] = useState(true);
  const [userSyncToDir, setUserSyncToDir] = useState(false);
  const [userInitPostTitle, setUserInitPostTitle] = useState('');
  const [userInitPostImage, setUserInitPostImage] = useState('');
  const [userInitPostDesc, setUserInitPostDesc] = useState('');
  const [userSaving, setUserSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Owner-only: Add / Edit Verify & Monetized Directory
  const [editingDirId, setEditingDirId] = useState<string | null>(null);
  const [dirCreatorName, setDirCreatorName] = useState('');
  const [dirStatus, setDirStatus] = useState('Verified Partner');
  const [dirMonetized, setDirMonetized] = useState('Monetized');
  const [dirSaving, setDirSaving] = useState(false);

  // Owner-only: Add / Edit Waitlist Users
  const [wlCreatorName, setWlCreatorName] = useState('');
  const [wlEmail, setWlEmail] = useState('');
  const [wlSaving, setWlSaving] = useState(false);
  const [editingWlId, setEditingWlId] = useState<string | null>(null);
  const [editWlName, setEditWlName] = useState('');
  const [editWlEmail, setEditWlEmail] = useState('');

  // Owner-only: Add Submission manually
  const [subName, setSubName] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subVideoLink, setSubVideoLink] = useState('');
  const [subNiche, setSubNiche] = useState('Movies & Cinema');
  const [subStatus, setSubStatus] = useState<'pending' | 'reviewed' | 'approved'>('approved');
  const [subSaving, setSubSaving] = useState(false);

  // Countdown controls
  const [cdTitle, setCdTitle] = useState('MomiCore Live Countdown');
  const [cdSubtitle, setCdSubtitle] = useState('Tuesday, January 12, 2027 · 12:00 AM');
  const [cdEndsAt, setCdEndsAt] = useState('2027-01-12T00:00');
  const [cdSaving, setCdSaving] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const broadcastSync = () => {
    window.dispatchEvent(new CustomEvent('momicore-landing-data-updated'));
  };

  const parseJsonSafe = async (res: Response) => {
    try {
      return await res.json();
    } catch {
      return null;
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, scRes, dirRes, wlRes, subRes, countdownData] = await Promise.all([
        ownerFetch('/api/owner/users'),
        fetch('/api/landing/showcase'),
        ownerFetch('/api/landing/creator-directory'),
        ownerFetch('/api/landing/waitlist'),
        ownerFetch('/api/landing/submissions'),
        supabaseService.getCountdown().catch(() => null as AppCountdown | null),
      ]);

      const usersPayload = usersRes.ok ? await parseJsonSafe(usersRes) : { users: [] };
      const scData = scRes.ok ? await parseJsonSafe(scRes) : [];

      if (!usersRes.ok || !dirRes.ok || !wlRes.ok || !subRes.ok) {
        const errPayload =
          (!usersRes.ok && (await parseJsonSafe(usersRes))) ||
          (!wlRes.ok && (await parseJsonSafe(wlRes))) ||
          (!subRes.ok && (await parseJsonSafe(subRes))) ||
          (!dirRes.ok && (await parseJsonSafe(dirRes)));
        if (errPayload?.error) {
          notify('error', errPayload.error);
        }
      }

      const dirData = dirRes.ok ? await parseJsonSafe(dirRes) : [];
      const wlData = wlRes.ok ? await parseJsonSafe(wlRes) : [];
      const subData = subRes.ok ? await parseJsonSafe(subRes) : [];

      const safeUsers: ManagedUserItem[] = Array.isArray(usersPayload?.users)
        ? usersPayload.users
        : Array.isArray(usersPayload)
          ? usersPayload
          : [];
      setPlatformUsers(safeUsers);
      if (safeUsers.length > 0 && !safeUsers.some(u => u.id === selectedCreatorId)) {
        setSelectedCreatorId(safeUsers[0].id);
      } else if (safeUsers.length === 0) {
        setSelectedCreatorId('');
      }
      setShowcaseEntries(Array.isArray(scData) ? scData : []);
      setDirectoryEntries(Array.isArray(dirData) ? dirData : []);
      setWaitlist(Array.isArray(wlData) ? wlData : []);
      setSubmissions(Array.isArray(subData) ? subData : []);

      if (countdownData) {
        setCdTitle(countdownData.title);
        setCdSubtitle(countdownData.subtitle);
        setCdEndsAt(toDatetimeLocalInput(countdownData.endsAt));
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCreatorId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedPersona = platformUsers.find(p => p.id === selectedCreatorId) || platformUsers[0];

  // ---------------- POSTS CRUD ----------------
  const resetPostForm = () => {
    setEditingPostId(null);
    setEntryTitle('');
    setEntryDescription('');
    setEntryImageUrl('');
    setEntryVideoLink('');
  };

  const startEditPost = (item: ShowcaseEntryItem) => {
    setEditingPostId(item.id);
    if (platformUsers.some(u => u.id === item.creatorId)) {
      setSelectedCreatorId(item.creatorId);
    }
    setEntryTitle(item.title);
    setEntryDescription(item.description || '');
    setEntryImageUrl(item.imageUrl);
    setEntryVideoLink(item.videoLink || '');
    setActiveTab('upload');
  };

  const handleImageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (url: string) => void,
    setBusy: (b: boolean) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      let blob: Blob = file;
      let contentType = file.type || 'image/jpeg';
      if (!/image\/gif/i.test(contentType) && typeof document !== 'undefined') {
        const previewUrl = URL.createObjectURL(file);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Could not decode selected image'));
            el.src = previewUrl;
          });
          const maxDim = 1600;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
          canvas.height = Math.max(1, Math.round((img.naturalHeight || 800) * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const out = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.9));
            if (out) {
              blob = out;
              contentType = 'image/jpeg';
            }
          }
        } catch {
          // Keep original file if canvas decode skipped
        } finally {
          URL.revokeObjectURL(previewUrl);
        }
      }

      const uploadRes = await ownerFetch('/api/shorts/upload-media', {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body: blob,
      });
      const data = await parseJsonSafe(uploadRes);
      if (uploadRes.ok && data?.mediaUrl) {
        setter(String(data.mediaUrl));
        notify('success', 'Image uploaded and ready.');
        return;
      }

      const cleanDataUrl = await applyMomiCoreWatermarkToImageFile(file, 'media');
      setter(cleanDataUrl);
      notify('success', 'Image prepared for upload.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not process image file.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishOrUpdatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPersona) {
      notify('error', 'Add a user first before publishing a post.');
      return;
    }
    if (!entryTitle.trim() || !entryImageUrl.trim()) {
      notify('error', 'Please enter a title and upload or paste a valid image URL.');
      return;
    }

    setPublishing(true);
    try {
      if (editingPostId) {
        const res = await ownerFetch(`/api/landing/showcase/${encodeURIComponent(editingPostId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creatorId: selectedPersona.id,
            title: entryTitle.trim(),
            description: entryDescription.trim(),
            imageUrl: entryImageUrl.trim(),
            videoLink: entryVideoLink.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not update post.');
        setShowcaseEntries(prev => prev.map(p => (p.id === editingPostId ? data : p)));
        resetPostForm();
        broadcastSync();
        notify('success', `Updated post "${data.title}" (${data.niche}).`);
      } else {
        const res = await ownerFetch('/api/landing/showcase', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creatorId: selectedPersona.id,
            creatorName: selectedPersona.name,
            creatorUsername: selectedPersona.username,
            creatorAvatar: selectedPersona.avatar,
            niche: selectedPersona.category,
            title: entryTitle.trim(),
            description: entryDescription.trim(),
            imageUrl: entryImageUrl.trim(),
            videoLink: entryVideoLink.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not upload showcase item.');
        setShowcaseEntries(prev => [data, ...prev]);
        resetPostForm();
        broadcastSync();
        notify('success', `Published "${data.title}" under ${selectedPersona.category}!`);
      }
    } catch (err: any) {
      notify('error', err?.message || 'Failed to save showcase post.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteShowcaseEntry = async (id: string) => {
    try {
      const res = await ownerFetch(`/api/landing/showcase/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      setShowcaseEntries(prev => prev.filter(item => item.id !== id));
      if (editingPostId === id) resetPostForm();
      broadcastSync();
      notify('success', 'Showcase post removed.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not delete showcase post.');
    }
  };

  // ---------------- PLATFORM USERS CRUD ----------------
  const resetUserForm = () => {
    setEditingUserId(null);
    setUserName('');
    setUserHandle('');
    setUserEmail('');
    setUserPassword('');
    setUserCategory('General');
    setUserRole('Creator');
    setUserBio('');
    setUserAvatar('');
    setUserCover('');
    setUserVerified(true);
    setUserMonetized(true);
    setUserSyncToDir(false);
    setUserInitPostTitle('');
    setUserInitPostImage('');
    setUserInitPostDesc('');
  };

  const startEditUser = (u: ManagedUserItem) => {
    setEditingUserId(u.id);
    setUserName(u.name);
    setUserHandle(u.username);
    setUserEmail(u.email || '');
    setUserPassword('');
    setUserCategory(u.category || 'General');
    setUserRole(u.role || 'Creator');
    setUserBio(u.bio || '');
    setUserAvatar(u.avatar || '');
    setUserCover(u.coverUrl || u.defaultCover || '');
    setUserVerified(u.isVerified);
    setUserMonetized(u.isMonetized);
    setActiveTab('users');
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim()) {
      notify('error', 'User Name is required.');
      return;
    }

    setUserSaving(true);
    try {
      if (editingUserId) {
        const res = await ownerFetch(`/api/owner/users/${encodeURIComponent(editingUserId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: userName.trim(),
            username: userHandle.trim(),
            category: userCategory.trim() || 'General',
            role: userRole.trim() || 'Creator',
            bio: userBio.trim(),
            avatar: userAvatar.trim() || undefined,
            coverUrl: userCover.trim() || undefined,
            isVerified: userVerified,
            isMonetized: userMonetized,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not update user.');
        const updated: ManagedUserItem = data.user || data;
        setPlatformUsers(prev => prev.map(u => (u.id === editingUserId ? updated : u)));
        setShowcaseEntries(prev =>
          prev.map(entry =>
            entry.creatorId === editingUserId
              ? {
                  ...entry,
                  creatorName: updated.name,
                  creatorUsername: updated.username,
                  creatorAvatar: updated.avatar,
                  niche: updated.category,
                }
              : entry
          )
        );
        resetUserForm();
        broadcastSync();
        notify('success', `Updated user "${updated.name}" (DP, Cover & profile synced).`);
      } else {
        const res = await ownerFetch('/api/owner/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: userName.trim(),
            username: userHandle.trim(),
            email: userEmail.trim() || undefined,
            password: userPassword || undefined,
            category: userCategory.trim() || 'General',
            role: userRole.trim() || 'Creator',
            bio: userBio.trim(),
            avatar: userAvatar.trim() || undefined,
            coverUrl: userCover.trim() || undefined,
            isVerified: userVerified,
            isMonetized: userMonetized,
            syncToDirectory: userSyncToDir,
            initialPostTitle: userInitPostTitle.trim() || undefined,
            initialPostImage: userInitPostImage.trim() || undefined,
            initialPostDescription: userInitPostDesc.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not add user.');
        const newUser: ManagedUserItem = data.user;
        setPlatformUsers(prev => [newUser, ...prev]);
        if (data.post) {
          setShowcaseEntries(prev => [data.post, ...prev]);
        }
        setSelectedCreatorId(newUser.id);
        resetUserForm();
        await loadAll();
        broadcastSync();
        notify(
          'success',
          data.post
            ? `Added user "${newUser.name}" and published initial post!`
            : `Added user "${newUser.name}" successfully.`
        );
      }
    } catch (err: any) {
      notify('error', err?.message || 'Failed to save user.');
    } finally {
      setUserSaving(false);
    }
  };

  const handleQuickToggleUser = async (
    u: ManagedUserItem,
    patch: { isVerified?: boolean; isMonetized?: boolean }
  ) => {
    try {
      const res = await ownerFetch(`/api/owner/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Update failed');
      const updated: ManagedUserItem = data.user || data;
      setPlatformUsers(prev => prev.map(row => (row.id === u.id ? updated : row)));
      broadcastSync();
      notify('success', `Updated status for ${updated.name}.`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not update user status.');
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      const res = await ownerFetch(`/api/owner/users/${encodeURIComponent(id)}?cascadePosts=true`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      setPlatformUsers(prev => prev.filter(u => u.id !== id));
      setShowcaseEntries(prev => prev.filter(e => e.creatorId !== id));
      setConfirmDeleteUserId(null);
      if (editingUserId === id) resetUserForm();
      broadcastSync();
      notify('success', 'User and their posts removed.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not remove user.');
    }
  };

  // ---------------- SUBMISSIONS CRUD ----------------
  const handleAddSubmissionOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim() || !subEmail.trim() || !subVideoLink.trim()) {
      notify('error', 'Name, email, and public http(s) video link are required.');
      return;
    }
    setSubSaving(true);
    try {
      const res = await ownerFetch('/api/landing/submissions/owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: subName.trim(),
          email: subEmail.trim().toLowerCase(),
          videoLink: subVideoLink.trim(),
          niche: subNiche.trim() || 'General',
          status: subStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not add submission.');
      setSubmissions(prev => [data, ...prev]);
      setSubName('');
      setSubEmail('');
      setSubVideoLink('');
      broadcastSync();
      notify('success', `Added video submission for ${data.name}.`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not save submission.');
    } finally {
      setSubSaving(false);
    }
  };

  const handleUpdateSubmissionStatus = async (id: string, status: 'pending' | 'reviewed' | 'approved') => {
    try {
      const res = await ownerFetch(`/api/landing/submissions/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const updated = await res.json();
      if (!res.ok) throw new Error(updated?.error || 'Update failed');
      setSubmissions(prev => prev.map(s => (s.id === id ? updated : s)));
      broadcastSync();
      notify('success', `Submission marked as ${status}.`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not update submission status.');
    }
  };

  const handlePromoteSubmissionToShowcase = async (sub: SubmissionRow) => {
    try {
      const res = await ownerFetch('/api/owner/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: sub.name,
          email: sub.email,
          category: sub.niche && sub.niche !== 'General' ? sub.niche : 'Creator Originals',
          role: 'Approved Partner Creator',
          bio: `Approved creator channel from MomiCore launch review.`,
          isVerified: true,
          isMonetized: true,
          syncToDirectory: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Promotion failed');

      await handleUpdateSubmissionStatus(sub.id, 'approved');
      await loadAll();
      broadcastSync();
      notify('success', `Promoted ${sub.name} to Users & Verified/Monetized directory!`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not promote creator.');
    }
  };

  const handleDeleteSubmission = async (id: string) => {
    try {
      const res = await ownerFetch(`/api/landing/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      setSubmissions(prev => prev.filter(s => s.id !== id));
      broadcastSync();
      notify('success', 'Submission removed.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not delete submission.');
    }
  };

  // ---------------- WAITLIST CRUD ----------------
  const handleAddWaitlistUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlEmail.trim()) {
      notify('error', 'Email address is required.');
      return;
    }
    setWlSaving(true);
    try {
      const res = await ownerFetch('/api/landing/waitlist/owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creatorName: wlCreatorName.trim(),
          email: wlEmail.trim().toLowerCase(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not add waitlist user.');
      setWaitlist(prev => {
        const exists = prev.some(w => w.id === data.id);
        return exists ? prev.map(w => (w.id === data.id ? data : w)) : [data, ...prev];
      });
      setWlCreatorName('');
      setWlEmail('');
      broadcastSync();
      notify('success', `Saved ${data.creatorName || data.email} to waitlist.`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not add waitlist user.');
    } finally {
      setWlSaving(false);
    }
  };

  const handleSaveEditWaitlist = async (id: string) => {
    try {
      const res = await ownerFetch(`/api/landing/waitlist/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creatorName: editWlName.trim(),
          email: editWlEmail.trim().toLowerCase(),
        }),
      });
      const updated = await res.json();
      if (!res.ok) throw new Error(updated?.error || 'Update failed');
      setWaitlist(prev => prev.map(w => (w.id === id ? updated : w)));
      setEditingWlId(null);
      broadcastSync();
      notify('success', 'Waitlist subscriber updated.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not update waitlist entry.');
    }
  };

  const handleDeleteWaitlist = async (id: string) => {
    try {
      const res = await ownerFetch(`/api/landing/waitlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      setWaitlist(prev => prev.filter(w => w.id !== id));
      broadcastSync();
      notify('success', 'Subscriber removed.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not delete waitlist entry.');
    }
  };

  const handleCopyWaitlistEmails = async () => {
    const text = waitlist.map(w => w.email).join(', ');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `Copied ${waitlist.length} waitlist emails.`);
    } catch {
      notify('error', 'Clipboard access blocked.');
    }
  };

  const handleDownloadWaitlistCsv = () => {
    if (waitlist.length === 0) return;
    const csv = [
      'creator_name,email,joined_at',
      ...waitlist.map(
        w =>
          `${sanitizeCsvCell(w.creatorName || 'MomiCore Creator')},${sanitizeCsvCell(w.email)},${sanitizeCsvCell(
            w.createdAt
          )}`
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'momicore-waitlist-emails.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('success', `Exported ${waitlist.length} waitlist emails safely to CSV.`);
  };

  const handleDownloadSubmissionsCsv = () => {
    if (submissions.length === 0) return;
    const csv = [
      'name,email,video_link,status,submitted_at',
      ...submissions.map(s =>
        [
          sanitizeCsvCell(s.name),
          sanitizeCsvCell(s.email),
          sanitizeCsvCell(s.videoLink),
          sanitizeCsvCell(s.status),
          sanitizeCsvCell(s.createdAt),
        ].join(',')
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'momicore-video-submissions.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('success', `Exported ${submissions.length} video submissions safely to CSV.`);
  };

  // ---------------- VERIFY & MONETIZED DIRECTORY CRUD ----------------
  const resetDirForm = () => {
    setEditingDirId(null);
    setDirCreatorName('');
    setDirStatus('Verified Partner');
    setDirMonetized('Monetized');
  };

  const handleSaveDirectoryCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirCreatorName.trim()) {
      notify('error', 'Please enter the Creator name.');
      return;
    }
    setDirSaving(true);
    try {
      if (editingDirId) {
        const res = await ownerFetch(`/api/landing/creator-directory/${encodeURIComponent(editingDirId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creator: dirCreatorName.trim(),
            status: dirStatus.trim() || 'Verified Partner',
            monetized: dirMonetized.trim() || 'Monetized',
          }),
        });
        const updated = await res.json();
        if (!res.ok) throw new Error(updated?.error || 'Could not update creator.');
        setDirectoryEntries(prev => prev.map(row => (row.id === editingDirId ? updated : row)));
        resetDirForm();
        broadcastSync();
        notify('success', `Updated "${updated.creator}".`);
      } else {
        const res = await ownerFetch('/api/landing/creator-directory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creator: dirCreatorName.trim(),
            status: dirStatus.trim() || 'Verified Partner',
            monetized: dirMonetized.trim() || 'Monetized',
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not add creator.');
        setDirectoryEntries(prev => [data, ...prev]);
        resetDirForm();
        broadcastSync();
        notify('success', `Added "${data.creator}" to the public Verify & Monetized table.`);
      }
    } catch (err: any) {
      notify('error', err?.message || 'Failed to save directory entry.');
    } finally {
      setDirSaving(false);
    }
  };

  const handleUpdateDirectoryCreator = async (id: string, patch: { status?: string; monetized?: string }) => {
    try {
      const res = await ownerFetch(`/api/landing/creator-directory/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const updated = await res.json();
      if (!res.ok) throw new Error(updated?.error || 'Update failed');
      setDirectoryEntries(prev => prev.map(row => (row.id === id ? updated : row)));
      broadcastSync();
      notify('success', `Updated "${updated.creator}".`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not update creator entry.');
    }
  };

  const handleDeleteDirectoryCreator = async (id: string) => {
    try {
      const res = await ownerFetch(`/api/landing/creator-directory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data?.error || 'Delete failed');
      setDirectoryEntries(prev => prev.filter(r => r.id !== id));
      if (editingDirId === id) resetDirForm();
      broadcastSync();
      notify('success', 'Creator removed from list.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not remove creator.');
    }
  };

  const handleSaveCountdown = async (e: React.FormEvent) => {
    e.preventDefault();
    setCdSaving(true);
    try {
      const parsed = new Date(cdEndsAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error('Please choose a valid target launch date and time.');
      }
      const wallClockEndsAt =
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(cdEndsAt.trim())
          ? `${cdEndsAt.trim()}:00`
          : cdEndsAt.trim();
      const formattedSubtitle = parsed
        .toLocaleString('en-US', {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
        .replace(', 12:00 AM', ' · 12:00 AM');
      await supabaseService.updateCountdown({
        title: cdTitle.trim() || 'MomiCore Live Countdown',
        subtitle: cdSubtitle.trim() || formattedSubtitle,
        endsAt: wallClockEndsAt,
        isActive: true,
      });
      window.dispatchEvent(new CustomEvent('momicore-countdown-updated'));
      notify('success', 'Launch countdown updated live across the visitor page.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not update countdown.');
    } finally {
      setCdSaving(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[linear-gradient(155deg,#2b0612_0%,#111918_45%,#052b21_100%)] text-[#faf5ea]">
      {/* Owner Header */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#1a060e]/90 border-b border-[#d99b52]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-[4rem] py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={MC_LOGO_SRC}
              alt="MC Logo"
              className="w-10 h-10 rounded-xl object-cover border border-[#e5c158]/70 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-lg text-[#f7e7c4]">
                  Owner Upload &amp; Admin Studio
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#e5c158]/20 border border-[#e5c158]/50 text-[10px] font-bold uppercase tracking-wider text-[#f0cf7b]">
                  Owner
                </span>
              </div>
              <p className="text-xs text-[#cbbba2] truncate">{currentUser.email || 'syali6512@gmail.com'}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPreviewVisitorPage}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/45 text-xs font-semibold text-white flex items-center gap-1.5 transition"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Visitor Page</span>
            </button>

            {onOpenAdminSlides && (
              <button
                type="button"
                onClick={onOpenAdminSlides}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 border border-[#f0cf7b]/40 text-xs font-semibold text-white flex items-center gap-1.5 transition"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Post Slides</span>
              </button>
            )}

            {onOpenLegacyStudio && (
              <button
                type="button"
                onClick={onOpenLegacyStudio}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-black/35 hover:bg-black/50 border border-[#d99b52]/35 text-xs font-semibold text-[#f0cf7b] flex items-center gap-1.5 transition"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Full Studio</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadAll()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#d99b52]" />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-400/40 text-xs font-semibold text-rose-100 flex items-center gap-1.5 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                : 'bg-rose-500/15 border-rose-400/45 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Quick Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Platform Users</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#f0cf7b] mt-1">{platformUsers.length}</p>
            <span className="text-[11px] text-emerald-300">
              {showcaseEntries.length} published posts
            </span>
          </div>
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Waitlist Emails</span>
            <p className="font-mono-tabular text-2xl font-bold text-emerald-300 mt-1">{waitlist.length}</p>
            <span className="text-[11px] text-[#cbbba2]">Notify Me signups</span>
          </div>
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Video Submissions</span>
            <p className="font-mono-tabular text-2xl font-bold text-[#f7e7c4] mt-1">{submissions.length}</p>
            <span className="text-[11px] text-[#cbbba2]">
              {submissions.filter(s => s.status === 'pending').length} pending review
            </span>
          </div>
          <div className="rounded-2xl border border-[#d99b52]/30 bg-black/35 p-4">
            <span className="text-[11px] uppercase tracking-wider text-[#cbbba2] block">Launch Target</span>
            <p className="font-mono-tabular text-sm font-bold text-[#f0cf7b] mt-2 truncate">
              {new Date(`${cdEndsAt}`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
            <span className="text-[11px] text-emerald-300">Live Countdown Active</span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-white/10">
          {[
            { id: 'users', label: `Users (${platformUsers.length})`, icon: UserPlus },
            { id: 'upload', label: `Posts (${showcaseEntries.length})`, icon: UploadCloud },
            { id: 'analytics', label: 'Creator Analytics', icon: BarChart3 },
            { id: 'directory', label: `Verify & Monetized (${directoryEntries.length})`, icon: ShieldCheck },
            { id: 'submissions', label: `Submitted Videos (${submissions.length})`, icon: Video },
            { id: 'waitlist', label: `Waitlist (${waitlist.length})`, icon: Mail },
            { id: 'countdown', label: 'Countdown Settings', icon: Timer },
            { id: 'visitors', label: 'Real-Time Visitors', icon: Users },
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition border ${
                  active
                    ? 'bg-gradient-to-r from-[#8b1738] to-[#c98b40] border-[#f0cf7b]/60 text-white shadow'
                    : 'bg-black/30 border-white/10 text-[#dcd0bc] hover:border-[#d99b52]/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-[#cbbba2] gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#e5c158]" />
            <span>Loading owner studio data...</span>
          </div>
        ) : (
          <>
            {/* TAB 1: UPLOAD / EDIT POSTS */}
            {activeTab === 'upload' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handlePublishOrUpdatePost}
                  className="lg:col-span-5 rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4 h-fit"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <h2 className="font-display text-lg font-bold text-[#f7e7c4] flex items-center gap-2">
                        {editingPostId ? (
                          <Pencil className="w-4 h-4 text-[#e5c158]" />
                        ) : (
                          <Plus className="w-4 h-4 text-[#e5c158]" />
                        )}
                        <span>{editingPostId ? 'Edit Post' : 'Publish New Post'}</span>
                      </h2>
                      <p className="text-xs text-[#cbbba2]">
                        {editingPostId
                          ? 'Update post details or reassign to another creator.'
                          : 'Publish an entry under any registered creator.'}
                      </p>
                    </div>
                    {editingPostId && (
                      <button
                        type="button"
                        onClick={resetPostForm}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-[#f0cf7b]"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-[#dfd2bc]">
                        Creator
                      </label>
                      <button
                        type="button"
                        onClick={() => setActiveTab('users')}
                        className="text-[11px] font-semibold text-emerald-300 hover:underline"
                      >
                        + Add / Manage Users
                      </button>
                    </div>
                    {platformUsers.length === 0 ? (
                      <p className="rounded-xl bg-black/40 border border-[#d99b52]/30 px-3.5 py-2.5 text-xs text-[#cbbba2]">
                        No users found yet. Add a user in the Users tab first.
                      </p>
                    ) : (
                      <select
                        value={selectedCreatorId}
                        onChange={e => setSelectedCreatorId(e.target.value)}
                        className="w-full rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#e5c158]"
                      >
                        {platformUsers.map((p, idx) => (
                          <option key={p.id} value={p.id} className="bg-[#19090f] text-white">
                            #{idx + 1} · {p.name} (@{p.username}) · {p.category}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Title</label>
                    <input
                      type="text"
                      required
                      value={entryTitle}
                      onChange={e => setEntryTitle(e.target.value)}
                      placeholder="e.g. Emerald Horizon — Official Poster"
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Description</label>
                    <textarea
                      rows={3}
                      value={entryDescription}
                      onChange={e => setEntryDescription(e.target.value)}
                      placeholder="Short summary for this niche showcase card..."
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158] resize-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#dfd2bc]">Image Upload or URL</label>
                    <div className="flex items-center gap-2">
                      <label className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-800/75 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5 shrink-0">
                        {uploadingImage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>Choose File</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={e => void handleImageFileChange(e, setEntryImageUrl, setUploadingImage)}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        required
                        value={entryImageUrl}
                        onChange={e => setEntryImageUrl(e.target.value)}
                        placeholder="https://... or /media/posters/..."
                        className="flex-1 rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                    {entryImageUrl && (
                      <img
                        src={sanitizeMediaSrc(
                          entryImageUrl,
                          '/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg'
                        )}
                        alt="Upload preview"
                        referrerPolicy="no-referrer"
                        className="w-36 aspect-[3/4] object-cover rounded-xl border border-[#d99b52]/40"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">
                      Future Video Reference Link <span className="text-[#9c8f7b]">(optional)</span>
                    </label>
                    <input
                      type="url"
                      value={entryVideoLink}
                      onChange={e => setEntryVideoLink(e.target.value)}
                      placeholder="Saved for launch day video rollout"
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={publishing || uploadingImage || !selectedPersona}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                  >
                    {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                    <span>
                      {editingPostId
                        ? `Save Changes (${selectedPersona?.category || 'Showcase'})`
                        : `Publish to ${selectedPersona?.category || 'Showcase'}`}
                    </span>
                  </button>
                </form>

                {/* Published Showcase Entries */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                      Published Niche Showcase Posters ({showcaseEntries.length})
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {showcaseEntries.map(item => {
                      const safeImg = sanitizeMediaSrc(
                        item.imageUrl,
                        '/assets/aistudio/Meta_AI_AQPn4qrwKDItJQW6OzvNlc9SYdqA9blCRAu3606LPd7trwVRu0dvDSY-G6lecvCCRYXCYU52EJ8EpzaVOP8vB8Lb_20261214_212205_c000b946.jpg'
                      );
                      const safeVid = sanitizeHttpUrl(item.videoLink);
                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[#d99b52]/25 bg-black/35 overflow-hidden flex flex-col justify-between shadow-lg"
                        >
                          <div className="relative aspect-[3/4] bg-[#12070c] overflow-hidden">
                            <img
                              src={safeImg}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 to-transparent"
                            />
                          </div>
                          <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                                  {item.niche}
                                </span>
                                <span className="text-[10px] text-[#cbbba2] font-mono-tabular">
                                  @{item.creatorUsername}
                                </span>
                              </div>
                              <h4 className="text-sm font-semibold text-[#f8edd5]">{item.title}</h4>
                              {item.description && (
                                <p className="text-xs text-[#cbbba2] line-clamp-2 mt-1">{item.description}</p>
                              )}
                              {safeVid && (
                                <a
                                  href={safeVid}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline mt-1"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Video Link Saved</span>
                                </a>
                              )}
                            </div>

                            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-[#cbbba2]">
                                {new Date(item.createdAt).toLocaleDateString()}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEditPost(item)}
                                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[#f0cf7b] text-xs font-semibold flex items-center gap-1"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteShowcaseEntry(item.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-xs font-semibold flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: UNIFIED USERS CRUD (ADD, EDIT DP/COVER, VERIFY, REMOVE) */}
            {activeTab === 'users' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleSaveUser}
                  className="lg:col-span-5 rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4 h-fit"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <h2 className="font-display text-lg font-bold text-[#f7e7c4] flex items-center gap-2">
                        {editingUserId ? (
                          <Pencil className="w-4 h-4 text-[#e5c158]" />
                        ) : (
                          <UserPlus className="w-4 h-4 text-[#e5c158]" />
                        )}
                        <span>{editingUserId ? 'Edit User Profile' : 'Add New User'}</span>
                      </h2>
                      <p className="text-xs text-[#cbbba2]">
                        {editingUserId
                          ? 'Update name, DP, cover image, verification, or bio.'
                          : 'Add a user to MomiCore with DP, cover image, and optional login email/password.'}
                      </p>
                    </div>
                    {editingUserId && (
                      <button
                        type="button"
                        onClick={resetUserForm}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-[#f0cf7b]"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={userName}
                        onChange={e => setUserName(e.target.value)}
                        placeholder="e.g. Tariq Studios"
                        className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">@Username</label>
                      <input
                        type="text"
                        value={userHandle}
                        onChange={e => setUserHandle(e.target.value)}
                        placeholder="auto_from_name"
                        className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                  </div>

                  {!editingUserId && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">
                          Email <span className="text-[#9c8f7b]">(optional)</span>
                        </label>
                        <input
                          type="email"
                          value={userEmail}
                          onChange={e => setUserEmail(e.target.value)}
                          placeholder="user@example.com"
                          className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">
                          Password <span className="text-[#9c8f7b]">(6+ chars, required with email)</span>
                        </label>
                        <input
                          type="password"
                          required={Boolean(userEmail.trim())}
                          minLength={userPassword ? 6 : undefined}
                          value={userPassword}
                          onChange={e => setUserPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">Category</label>
                      <input
                        type="text"
                        value={userCategory}
                        onChange={e => setUserCategory(e.target.value)}
                        placeholder="General"
                        className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">Role</label>
                      <input
                        type="text"
                        value={userRole}
                        onChange={e => setUserRole(e.target.value)}
                        placeholder="Creator"
                        className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1">Bio</label>
                    <textarea
                      rows={2}
                      value={userBio}
                      onChange={e => setUserBio(e.target.value)}
                      placeholder="Brief creator bio..."
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158] resize-none"
                    />
                  </div>

                  {/* DP (Avatar) Upload + Live Preview */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#dfd2bc]">DP (Profile Picture)</label>
                    <div className="flex items-center gap-2">
                      {userAvatar && (
                        <img
                          src={sanitizeMediaSrc(userAvatar, MC_LOGO_SRC)}
                          alt="DP preview"
                          className="w-9 h-9 rounded-full object-cover border border-[#e5c158]/60 shrink-0"
                        />
                      )}
                      <label className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-800/75 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5 shrink-0">
                        {uploadingAvatar ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>Upload DP</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={e => void handleImageFileChange(e, setUserAvatar, setUploadingAvatar)}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={userAvatar}
                        onChange={e => setUserAvatar(e.target.value)}
                        placeholder="DP URL or upload"
                        className="flex-1 rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                  </div>

                  {/* Cover Image Upload + Live Preview */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#dfd2bc]">Cover Image</label>
                    <div className="flex items-center gap-2">
                      <label className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-800/75 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white cursor-pointer flex items-center gap-1.5 shrink-0">
                        {uploadingCover ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>Upload Cover</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={e => void handleImageFileChange(e, setUserCover, setUploadingCover)}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={userCover}
                        onChange={e => setUserCover(e.target.value)}
                        placeholder="Cover URL or upload"
                        className="flex-1 rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                      />
                    </div>
                    {userCover && (
                      <img
                        src={sanitizeMediaSrc(userCover, '/media/posters/poster_cinema_horizon.jpg')}
                        alt="Cover preview"
                        className="w-full h-24 rounded-xl object-cover border border-[#d99b52]/40"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-[#dfd2bc] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={userVerified}
                        onChange={e => setUserVerified(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>Verified Creator</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-[#dfd2bc] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={userMonetized}
                        onChange={e => setUserMonetized(e.target.checked)}
                        className="accent-[#e5c158]"
                      />
                      <span>Monetized</span>
                    </label>
                    {!editingUserId && (
                      <label className="inline-flex items-center gap-2 text-xs text-[#dfd2bc] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={userSyncToDir}
                          onChange={e => setUserSyncToDir(e.target.checked)}
                          className="accent-[#e5c158]"
                        />
                        <span>Add to Verify &amp; Monetized List</span>
                      </label>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={userSaving || uploadingAvatar || uploadingCover}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                  >
                    {userSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                    <span>{editingUserId ? 'Save User Changes' : 'Add User'}</span>
                  </button>
                </form>

                {/* Active Platform Users List */}
                <div className="lg:col-span-7 rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                      Registered Users ({platformUsers.length})
                    </h3>
                    <p className="text-xs text-[#cbbba2]">
                      Add users, edit DP &amp; cover images, verify, monetize, or remove any non-owner account.
                    </p>
                  </div>

                  {platformUsers.length === 0 ? (
                    <p className="text-xs text-[#cbbba2] py-10 text-center">
                      No users registered yet. Use the form on the left to add a user.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {platformUsers.map(u => {
                        const safeAvatar = sanitizeMediaSrc(u.avatar, MC_LOGO_SRC);
                        const safeCover = sanitizeMediaSrc(u.coverUrl || u.defaultCover, '/media/posters/poster_cinema_horizon.jpg');
                        return (
                          <div
                            key={u.id}
                            className="rounded-2xl border border-white/15 bg-black/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={safeAvatar}
                                alt={u.name}
                                referrerPolicy="no-referrer"
                                className="w-12 h-12 rounded-full object-cover border border-[#d99b52]/40 shrink-0"
                              />
                              <img
                                src={safeCover}
                                alt={`${u.name} cover`}
                                referrerPolicy="no-referrer"
                                className="w-16 h-12 rounded-lg object-cover border border-white/15 shrink-0 hidden sm:block"
                              />
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-sm text-[#f7e7c4] truncate">{u.name}</span>
                                  <span className="text-[11px] text-[#cbbba2] font-mono-tabular">@{u.username}</span>
                                  {u.isOwner && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#e5c158]/20 border border-[#e5c158]/50 text-[10px] font-bold text-[#f0cf7b]">
                                      Owner
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-[#f0cf7b] font-semibold">
                                    {u.category}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span
                                    className={`px-2 py-0.5 rounded-full border font-semibold ${
                                      u.isVerified
                                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                                        : 'bg-white/5 border-white/15 text-[#cbbba2]'
                                    }`}
                                  >
                                    {u.isVerified ? 'Verified' : 'Unverified'}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full border font-semibold ${
                                      u.isMonetized
                                        ? 'bg-[#e5c158]/15 border-[#e5c158]/40 text-[#f5dfaa]'
                                        : 'bg-white/5 border-white/15 text-[#cbbba2]'
                                    }`}
                                  >
                                    {u.isMonetized ? 'Monetized' : 'Standard'}
                                  </span>
                                  <span className="text-[#cbbba2] pl-1">{u.postsCount ?? 0} posts</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  resetPostForm();
                                  setSelectedCreatorId(u.id);
                                  setActiveTab('upload');
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold"
                              >
                                + Post
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditUser(u)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[#f0cf7b] text-[11px] font-semibold"
                              >
                                Edit DP / Cover
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleQuickToggleUser(u, { isVerified: !u.isVerified })}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-[#dcd0bc]"
                              >
                                {u.isVerified ? 'Unverify' : 'Verify'}
                              </button>
                              {!u.isOwner && (
                                confirmDeleteUserId === u.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteUser(u.id)}
                                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold"
                                    >
                                      Confirm Remove
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserId(null)}
                                      className="min-h-[32px] px-2 py-1 rounded-lg bg-white/10 text-xs"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUserId(u.id)}
                                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-[11px] font-semibold"
                                  >
                                    Remove
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: OWNER-ONLY VERIFY & MONETIZED LIST */}
            {activeTab === 'directory' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleSaveDirectoryCreator}
                  className="lg:col-span-5 rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4 h-fit"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <h2 className="font-display text-lg font-bold text-[#f7e7c4] flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#e5c158]" />
                        <span>
                          {editingDirId
                            ? 'Edit Verify & Monetized Entry'
                            : 'Add User to Verify & Monetized List'}
                        </span>
                      </h2>
                      <p className="text-xs text-[#cbbba2]">
                        Only you (Owner) can add, edit, or remove creators in the 3-column Creator | Status | Monetized table under the countdown.
                      </p>
                    </div>
                    {editingDirId && (
                      <button
                        type="button"
                        onClick={resetDirForm}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-[#f0cf7b]"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Creator Name</label>
                    <input
                      type="text"
                      required
                      value={dirCreatorName}
                      onChange={e => setDirCreatorName(e.target.value)}
                      placeholder="e.g. Ayesha Noor Studio"
                      className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b] focus:outline-none focus:border-[#e5c158]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Verification Status</label>
                    <select
                      value={dirStatus}
                      onChange={e => setDirStatus(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#e5c158]"
                    >
                      <option value="Verified Partner" className="bg-[#19090f]">Verified Partner</option>
                      <option value="Approved" className="bg-[#19090f]">Approved</option>
                      <option value="Verified" className="bg-[#19090f]">Verified</option>
                      <option value="In Review" className="bg-[#19090f]">In Review</option>
                      <option value="Pending Review" className="bg-[#19090f]">Pending Review</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Monetized Status</label>
                    <select
                      value={dirMonetized}
                      onChange={e => setDirMonetized(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#e5c158]"
                    >
                      <option value="Monetized" className="bg-[#19090f]">Monetized</option>
                      <option value="Yes · Day-1 Launch" className="bg-[#19090f]">Yes · Day-1 Launch</option>
                      <option value="Pending Approval" className="bg-[#19090f]">Pending Approval</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={dirSaving}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                  >
                    {dirSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>{editingDirId ? 'Save Changes' : 'Add to Verify & Monetized List'}</span>
                  </button>
                </form>

                <div className="lg:col-span-7 rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                      Owner-Added Verified &amp; Monetized Creators ({directoryEntries.length})
                    </h3>
                    <p className="text-xs text-[#cbbba2]">
                      These appear at the top of the public Creator | Status | Monetized table alongside approved submissions and showcase partners.
                    </p>
                  </div>

                  {directoryEntries.length === 0 ? (
                    <p className="text-xs text-[#cbbba2] py-10 text-center">
                      No custom creators added yet. Use the form on the left to add any creator to the verified and monetized list.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {directoryEntries.map(row => (
                        <div
                          key={row.id}
                          className="rounded-2xl border border-white/15 bg-black/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="font-semibold text-sm text-[#f7e7c4] truncate">{row.creator}</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-semibold text-emerald-300">
                                {row.status}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#e5c158]/15 border border-[#e5c158]/40 text-[11px] font-semibold text-[#f5dfaa]">
                                {row.monetized}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDirId(row.id);
                                setDirCreatorName(row.creator);
                                setDirStatus(row.status);
                                setDirMonetized(row.monetized);
                              }}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[#f0cf7b] text-xs font-semibold"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateDirectoryCreator(row.id, {
                                  status: 'Verified Partner',
                                  monetized: 'Monetized',
                                })
                              }
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Verify &amp; Monetize
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDirectoryCreator(row.id)}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-xs font-semibold"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: SUBMITTED VIDEOS */}
            {activeTab === 'submissions' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddSubmissionOwner}
                  className="rounded-3xl border border-[#d99b52]/35 bg-[linear-gradient(155deg,rgba(56,11,26,0.86),rgba(7,37,29,0.86))] p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                        Add Video Submission Manually
                      </h3>
                      <p className="text-xs text-[#cbbba2]">
                        Register a creator submission directly and promote approved creators into Showcase Users.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <input
                      type="text"
                      required
                      value={subName}
                      onChange={e => setSubName(e.target.value)}
                      placeholder="Creator Name"
                      className="rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b]"
                    />
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={e => setSubEmail(e.target.value)}
                      placeholder="creator@example.com"
                      className="rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b]"
                    />
                    <input
                      type="url"
                      required
                      value={subVideoLink}
                      onChange={e => setSubVideoLink(e.target.value)}
                      placeholder="https://..."
                      className="rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b]"
                    />
                    <input
                      type="text"
                      value={subNiche}
                      onChange={e => setSubNiche(e.target.value)}
                      placeholder="Niche"
                      className="rounded-xl bg-black/40 border border-[#d99b52]/35 px-3 py-2 text-xs text-white placeholder:text-[#9c8f7b]"
                    />
                    <div className="flex gap-2">
                      <select
                        value={subStatus}
                        onChange={e => setSubStatus(e.target.value as any)}
                        className="rounded-xl bg-black/50 border border-[#d99b52]/35 px-2.5 py-2 text-xs text-white"
                      >
                        <option value="approved">Approved</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="pending">Pending</option>
                      </select>
                      <button
                        type="submit"
                        disabled={subSaving}
                        className="flex-1 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] px-3 py-2 text-xs font-bold text-white"
                      >
                        {subSaving ? 'Saving...' : 'Add'}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#f7e7c4]">
                        Submitted Creator Video Links ({submissions.length})
                      </h2>
                      <p className="text-xs text-[#cbbba2]">
                        Saved privately for founder analysis &amp; day-one monetization approval.
                      </p>
                    </div>

                    {submissions.length > 0 && (
                      <button
                        type="button"
                        onClick={handleDownloadSubmissionsCsv}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Submissions CSV</span>
                      </button>
                    )}
                  </div>

                  {submissions.length === 0 ? (
                    <p className="text-xs text-[#cbbba2] py-10 text-center">
                      No creator submissions yet. Visitors can submit their Name, Email, and Video Link from the landing page.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {submissions.map(sub => {
                        const safeVideoUrl = sanitizeHttpUrl(sub.videoLink);
                        return (
                          <div
                            key={sub.id}
                            className="rounded-2xl border border-white/15 bg-black/35 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-sm text-[#f7e7c4]">{sub.name}</span>
                                <span className="text-xs text-[#cbbba2] font-mono-tabular">{sub.email}</span>
                                <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/15 text-[10px] text-[#e5c158]">
                                  {sub.niche}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    sub.status === 'approved'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : sub.status === 'reviewed'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-white/10 text-[#dcd0bc]'
                                  }`}
                                >
                                  {sub.status}
                                </span>
                              </div>

                              {safeVideoUrl ? (
                                <a
                                  href={safeVideoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs text-emerald-300 hover:underline flex items-center gap-1 break-all"
                                >
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                  <span>{safeVideoUrl}</span>
                                </a>
                              ) : (
                                <span className="text-xs text-rose-300">Invalid link blocked</span>
                              )}
                              <p className="text-[11px] text-[#9c8f7b]">
                                Submitted {new Date(sub.createdAt).toLocaleString()}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleUpdateSubmissionStatus(sub.id, 'approved')}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePromoteSubmissionToShowcase(sub)}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-[#c98b40]/25 hover:bg-[#c98b40]/40 border border-[#e5c158]/40 text-[#f5dfaa] text-xs font-semibold"
                              >
                                Promote to Showcase
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleUpdateSubmissionStatus(sub.id, 'reviewed')}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold"
                              >
                                Mark Reviewed
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSubmission(sub.id)}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 text-xs font-semibold"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: WAITLIST EMAILS */}
            {activeTab === 'waitlist' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddWaitlistUser}
                  className="rounded-3xl border border-[#d99b52]/35 bg-[linear-gradient(155deg,rgba(56,11,26,0.86),rgba(7,37,29,0.86))] p-5 sm:p-6 space-y-3"
                >
                  <h3 className="font-display text-base font-bold text-[#f7e7c4]">
                    Add Waitlist User Manually
                  </h3>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={wlCreatorName}
                      onChange={e => setWlCreatorName(e.target.value)}
                      placeholder="Creator Name"
                      className="flex-1 rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b]"
                    />
                    <input
                      type="email"
                      required
                      value={wlEmail}
                      onChange={e => setWlEmail(e.target.value)}
                      placeholder="creator@example.com"
                      className="flex-1 rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-xs text-white placeholder:text-[#9c8f7b]"
                    />
                    <button
                      type="submit"
                      disabled={wlSaving}
                      className="min-h-[40px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] text-xs font-bold text-white"
                    >
                      {wlSaving ? 'Saving...' : 'Add Subscriber'}
                    </button>
                  </div>
                </form>

                <div className="rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#f7e7c4]">
                        Early Launch Waitlist ({waitlist.length})
                      </h2>
                      <p className="text-xs text-[#cbbba2]">
                        Collected from &ldquo;Be First. Join MomiCore.&rdquo; — saved privately for post-launch outreach.
                      </p>
                    </div>

                    {waitlist.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyWaitlistEmails()}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-black/40 hover:bg-white/10 border border-[#d99b52]/40 text-xs font-semibold text-[#f0cf7b] flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy All Emails</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadWaitlistCsv}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-white flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Emails CSV</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {waitlist.length === 0 ? (
                    <p className="text-xs text-[#cbbba2] py-10 text-center">No waitlist subscribers yet.</p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {waitlist.map(row => (
                        <div key={row.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          {editingWlId === row.id ? (
                            <div className="flex-1 flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={editWlName}
                                onChange={e => setEditWlName(e.target.value)}
                                className="flex-1 rounded-lg bg-black/50 border border-[#d99b52]/40 px-2.5 py-1.5 text-xs text-white"
                              />
                              <input
                                type="email"
                                value={editWlEmail}
                                onChange={e => setEditWlEmail(e.target.value)}
                                className="flex-1 rounded-lg bg-black/50 border border-[#d99b52]/40 px-2.5 py-1.5 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveEditWaitlist(row.id)}
                                className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingWlId(null)}
                                className="px-2.5 py-1 rounded-lg bg-white/10 text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#f7e7c4] truncate">
                                  {row.creatorName || 'MomiCore Creator'}
                                </p>
                                <p className="text-xs text-emerald-300 font-mono-tabular truncate">{row.email}</p>
                                <p className="text-[11px] text-[#9c8f7b]">
                                  Joined {new Date(row.createdAt).toLocaleString()}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWlId(row.id);
                                    setEditWlName(row.creatorName || '');
                                    setEditWlEmail(row.email);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[#f0cf7b] text-xs font-semibold"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteWaitlist(row.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-semibold"
                                >
                                  Remove
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: COUNTDOWN SETTINGS */}
            {activeTab === 'countdown' && (
              <form
                onSubmit={handleSaveCountdown}
                className="max-w-xl rounded-3xl border border-[#d99b52]/40 bg-[linear-gradient(155deg,rgba(56,11,26,0.9),rgba(7,37,29,0.9))] p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-[#f7e7c4]">
                    MomiCore Live Countdown Target
                  </h2>
                  <p className="text-xs text-[#cbbba2]">
                    Controls the live ticking countdown displayed at the top of the visitor landing page.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">Heading</label>
                  <input
                    type="text"
                    required
                    value={cdTitle}
                    onChange={e => setCdTitle(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#e5c158]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#dfd2bc] mb-1.5">
                    Target Date &amp; Time (end_date)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={cdEndsAt}
                    onChange={e => setCdEndsAt(e.target.value)}
                    className="w-full rounded-xl bg-black/40 border border-[#d99b52]/35 px-3.5 py-2.5 text-sm font-mono-tabular text-white focus:outline-none focus:border-[#e5c158]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCdEndsAt('2027-01-12T00:00')}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-[#f0cf7b]"
                  >
                    Reset to Tue, Jan 12, 2027 · 12:00 AM
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={cdSaving}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8b1738] to-[#c98b40] hover:brightness-110 text-white text-xs font-bold flex items-center gap-2 shadow-lg disabled:opacity-50"
                >
                  {cdSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Live Countdown</span>
                </button>
              </form>
            )}

            {/* TAB 7: REAL-TIME DAILY VISITORS */}
            {activeTab === 'visitors' && (
              <div className="rounded-3xl border border-[#d99b52]/30 bg-black/30 p-5 sm:p-6">
                <LiveVisitorsWidget variant="panel" />
              </div>
            )}

            {/* TAB 8: CREATOR ANALYTICS */}
            {activeTab === 'analytics' && <CreatorAnalyticsPanel />}
          </>
        )}
      </main>
    </div>
  );
};
