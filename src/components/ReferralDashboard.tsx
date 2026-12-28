import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Copy, Gift, Link2, Loader2, Share2, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { User } from '../types';

interface Props { currentUser: User | null; onBack: () => void; }

function makeCode() {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return 'MOMI' + Array.from(bytes, b => (b % 36).toString(36)).join('').toUpperCase();
}

export const ReferralDashboard: React.FC<Props> = ({ currentUser, onBack }) => {
  const [code, setCode] = useState('');
  const [counts, setCounts] = useState({ registered: 0, verified: 0, active: 0 });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const shareUrl = code && typeof window !== 'undefined'
    ? window.location.origin + '/signup?ref=' + encodeURIComponent(code)
    : '';

  const load = useCallback(async () => {
    if (!currentUser?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      let { data: ownCode } = await supabase.from('referral_codes')
        .select('code').eq('user_id', currentUser.id).maybeSingle();
      if (!ownCode?.code) {
        let created = false;
        for (let attempt = 0; attempt < 4 && !created; attempt += 1) {
          const candidate = makeCode();
          const result = await supabase.from('referral_codes')
            .insert({ user_id: currentUser.id, code: candidate }).select('code').single();
          if (!result.error && result.data?.code) {
            ownCode = result.data;
            created = true;
          } else if (!String(result.error?.message || '').toLowerCase().includes('duplicate')) {
            throw result.error || new Error('Could not create your invitation code.');
          }
        }
      }
      if (!ownCode?.code) throw new Error('Could not create a unique invitation code. Please retry.');
      setCode(ownCode.code);
      const { data, error } = await supabase.from('referrals')
        .select('status').eq('referrer_id', currentUser.id);
      if (error) throw error;
      const rows = data || [];
      setCounts({
        registered: rows.length,
        verified: rows.filter(r => r.status === 'verified' || r.status === 'active').length,
        active: rows.filter(r => r.status === 'active').length,
      });
    } catch (error: any) {
      setMessage(error?.message || 'Referral dashboard is not ready yet.');
    } finally { setLoading(false); }
  }, [currentUser?.id]);

  useEffect(() => { void load(); }, [load]);

  const copy = async () => {
    if (!shareUrl) return;
    try { await navigator.clipboard.writeText(shareUrl); setMessage('Invitation link copied.'); }
    catch { setMessage(shareUrl); }
  };
  const share = async () => {
    if (!shareUrl) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'Join me on MomiCore', text: 'Create your place on MomiCore.', url: shareUrl }); }
      catch { /* user cancelled */ }
    } else { await copy(); }
  };

  return <div className="min-h-[100dvh] momi-shell px-4 py-6">
    <div className="max-w-3xl mx-auto">
      <button onClick={onBack} className="mc-btn-raised rounded-xl px-3 py-2 flex items-center gap-2 text-sm"><ArrowLeft size={16}/> Back</button>
      <div className="mt-6 rounded-2xl border border-white/10 bg-black/10 p-5 sm:p-7">
        <div className="flex items-center gap-3"><div className="rounded-xl p-3 bg-amber-500/10 text-amber-500"><Gift size={25}/></div><div><p className="text-xs tracking-widest opacity-60">MOMICORE GROWTH</p><h1 className="text-2xl font-bold">Invite & grow together</h1></div></div>
        <p className="mt-3 opacity-75">Share your personal invitation link. Genuine signups are counted after account creation; email verification confirms the referral.</p>
        <div className="mt-5 rounded-xl border border-white/10 p-4">
          <p className="text-xs opacity-60 mb-2">YOUR INVITATION LINK</p>
          {loading ? <Loader2 className="animate-spin"/> : <div className="break-all font-mono text-sm">{shareUrl || 'Invitation link unavailable'}</div>}
          <div className="flex flex-wrap gap-2 mt-4">
            <button disabled={!shareUrl} onClick={copy} className="mc-btn-raised rounded-lg px-4 py-2 text-sm flex items-center gap-2"><Copy size={15}/> Copy link</button>
            <button disabled={!shareUrl} onClick={share} className="rounded-lg px-4 py-2 text-sm bg-amber-500 text-black font-semibold flex items-center gap-2"><Share2 size={15}/> Share</button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          <div className="rounded-xl p-3 bg-white/5"><Users size={18}/><div className="text-2xl font-bold mt-2">{counts.registered}</div><div className="text-xs opacity-65">Registered</div></div>
          <div className="rounded-xl p-3 bg-white/5"><Link2 size={18}/><div className="text-2xl font-bold mt-2">{counts.verified}</div><div className="text-xs opacity-65">Verified</div></div>
          <div className="rounded-xl p-3 bg-white/5"><Gift size={18}/><div className="text-2xl font-bold mt-2">{counts.active}</div><div className="text-xs opacity-65">Active</div></div>
        </div>
        {message && <p role="status" className="mt-4 text-sm opacity-80 break-words">{message}</p>}
        <p className="text-xs opacity-55 mt-5">No cash rewards are enabled. Referral counts are based on verified accounts, not link clicks.</p>
      </div>
    </div>
  </div>;
};
