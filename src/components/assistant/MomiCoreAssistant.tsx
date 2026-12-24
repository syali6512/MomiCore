import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, Send, ShieldCheck, Sparkles, User, Loader2, Link2, ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';

type ActionReceipt = { action: string; status: string; result?: unknown };
type ResearchSource = { title: string; uri: string };
type ChatMessage = { role: 'user' | 'model'; text: string; actions?: ActionReceipt[]; sources?: ResearchSource[] };

const starters = [
  'Help me grow MomiCore with no budget.',
  'Show me live MomiCore visitor and traffic metrics.',
  'Find a practical way to approach creators in Abbottabad.',
  'Help me improve my CollabsCafe profile.',
  'Plan the next development steps for MomiCore.',
];


const launchPosts = [
  { title: 'Meet MomiCore', text: "Your creativity deserves a bigger stage.\\n\\nWelcome to MomiCore — a home for creators, original ideas, and extraordinary content. Whether you create animation, film, photography, music, or something completely different, there is a place for your creativity here.\\n\\nWe are building something different, and we would love you to be part of it.\\n\\nBe among our first creators. Join MomiCore.\\n\\n#MomiCore #CreatorsWelcome #CreativeCommunity" },
  { title: 'Calling All Creators', text: "We are not looking for followers. We are looking for talent.\\n\\nAnimators, filmmakers, artists, storytellers, photographers, and digital creators: if you have something original to share, MomiCore wants to discover you.\\n\\nYour work deserves recognition, opportunity, and an audience that appreciates it.\\n\\nIntroduce yourself. Let us put your creativity in the spotlight.\\n\\n#CreatorCall #MomiCore #CreativeTalent" },
  { title: 'Your Spotlight Starts Here', text: "You create it. We help the world discover it.\\n\\nMomiCore is opening two doors for creators: join as a Creator to submit original work for consideration, or become a Collaborator and work with us on creative projects and special features.\\n\\nYou do not need to be famous. Let your work speak.\\n\\n#CreatorSpotlight #MomiCore #EmergingCreators" },
  { title: 'Originality Matters', text: "Your work. Your identity. Your rights.\\n\\nWe believe creators should receive credit for what they create. MomiCore is building a creator-first community where original work, proper attribution, and creator rights matter.\\n\\nBecause your creativity belongs to you.\\n\\n#CreatorRights #OriginalContent #MomiCore" },
  { title: 'The First Five', text: "Every big creative community starts somewhere.\\n\\nWe are opening the door to our first wave of MomiCore creators. We are especially excited to discover extraordinary animation, storytelling, and visual creativity.\\n\\nYour first feature could be our next Creator Spotlight. Do not wait until everyone knows your name. Give them a reason to remember you.\\n\\nSend us your work. Let us build something remarkable together.\\n\\n#MomiCoreLaunch #CreatorSpotlight #JoinTheMovement" },
];

export function MomiCoreAssistant({ onBack }: { onBack: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'model', text: 'I’m your MomiCore AI assistant. I can help with MomiCore operations, creator collaborations, research, planning, writing, and everyday tasks. Account actions will always require your approval.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showConnections, setShowConnections] = useState(false);
  const [showCampaign, setShowCampaign] = useState(false);
  const [instagramStatus, setInstagramStatus] = useState<{ connected: boolean; configured?: boolean; account?: { username?: string; expiresAt?: string } | null }>({ connected: false, configured: false });
  const [connectionBusy, setConnectionBusy] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  useEffect(() => {
    if (!showConnections) return;
    let active = true;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const response = await fetch('/api/integrations/instagram/status', { headers: { Authorization: `Bearer ${token}` } });
        const payload = await response.json().catch(() => ({}));
        if (active && response.ok) setInstagramStatus(payload);
      } catch { /* Keep the safe disconnected state when status cannot be loaded. */ }
    })();
    return () => { active = false; };
  }, [showConnections]);

  async function connectInstagram() {
    setConnectionBusy(true); setConnectionError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Sign in to MomiCore first.');
      const response = await fetch('/api/integrations/instagram/connect', {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.authorizationUrl) throw new Error(payload.error || 'Instagram connection is not configured yet.');
      window.location.assign(payload.authorizationUrl);
    } catch (e) {
      setConnectionError(e instanceof Error ? e.message : 'Could not start Instagram connection.');
      setConnectionBusy(false);
    }
  }

  async function disconnectInstagram() {
    setConnectionBusy(true); setConnectionError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Sign in to MomiCore first.');
      const response = await fetch('/api/integrations/instagram', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Could not disconnect Instagram.');
      setInstagramStatus({ connected: false, configured: true });
    } catch (e) { setConnectionError(e instanceof Error ? e.message : 'Could not disconnect Instagram.'); }
    finally { setConnectionBusy(false); }
  }


  async function sendMessage(text = input) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    setInput('');
    setError('');
    const next = [...messages, { role: 'user' as const, text: prompt }];
    setMessages(next);
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Sign in to MomiCore before using the AI assistant.');
      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: next.slice(1).slice(-16).map(m => ({ role: m.role, text: m.text })) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'The assistant could not respond. Please try again.');
      setMessages(current => [...current, { role: 'model', text: payload.reply, actions: Array.isArray(payload.actions) ? payload.actions : [], sources: Array.isArray(payload.sources) ? payload.sources : [] }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] flex flex-col text-[#fbf4e8]" style={{ background: 'radial-gradient(ellipse at top, #3b0b1b 0%, #100b10 48%, #061b15 100%)' }}>
      <header className="sticky top-0 z-10 border-b border-[#d89756]/25 bg-[#160b12]/90 backdrop-blur-xl px-4 py-3 flex items-center gap-3">
        <button onClick={onBack} aria-label="Back" className="p-2 rounded-xl hover:bg-white/5"><ArrowLeft size={19}/></button>
        <div className="w-10 h-10 rounded-2xl flex items-center justify-center border border-[#d89756]/50 bg-gradient-to-br from-[#5a1027] to-[#07513a]"><Bot className="text-[#f1c27d]" size={22}/></div>
        <div className="min-w-0 flex-1"><div className="font-bold text-sm">MomiCore AI</div><div className="text-[11px] text-emerald-300 flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400"/> Assistant workspace</div></div>
        <button type="button" onClick={() => { setShowCampaign(false); setShowConnections(v => !v); }} className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-semibold ${showConnections ? 'border-[#eeb97a]/60 bg-[#eeb97a]/10 text-[#f5d6a8]' : 'border-white/10 text-[#d2c1ab]'}`}><Link2 size={14}/> Accounts</button>
        <button type="button" onClick={() => { setShowConnections(false); setShowCampaign(v => !v); }} className="rounded-xl border border-white/10 px-3 py-2 text-[11px] font-semibold text-[#d2c1ab]">Launch posts</button>
        <ShieldCheck size={18} className="text-[#eeb97a]" />
      </header>
      <section className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-5 py-5">
        {showCampaign ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#d89756]/25 bg-white/[0.035] p-4">
              <div className="text-xs font-bold tracking-wide text-[#eeb97a]">MOMICORE · FIRST FIVE POSTS</div>
              <p className="mt-2 text-xs leading-5 text-[#d2c1ab]">Five launch drafts prepared for review. Nothing is published or scheduled from this screen. Copy a draft, review it, then approve the exact content and destination before any future publishing action.</p>
            </div>
            {launchPosts.map((post, index) => (
              <article key={post.title} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div><div className="text-[10px] font-bold tracking-widest text-[#eeb97a]">POST 0{index + 1}</div><h2 className="mt-1 text-sm font-bold text-[#f5eadb]">{post.title}</h2></div>
                  <button type="button" onClick={() => void navigator.clipboard.writeText(post.text)} className="shrink-0 rounded-lg border border-emerald-400/25 px-3 py-2 text-[11px] font-semibold text-emerald-200">Copy draft</button>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-[#d2c1ab]">{post.text}</p>
              </article>
            ))}
          </div>
        ) : showConnections ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#d89756]/20 bg-white/[0.035] p-4">
              <div className="flex items-center gap-2 text-[#eeb97a] text-xs font-bold tracking-wide"><ShieldCheck size={14}/> ACCOUNT CONNECTIONS</div>
              <p className="mt-2 text-xs leading-5 text-[#d2c1ab]">These are your saved public profile references. They are not OAuth connections, and MomiCore cannot post, read private messages, or manage them until each provider authorizes access.</p>
            </div>
            {[
              { name: 'Facebook', detail: 'MomiCore Facebook profile', url: 'https://www.facebook.com/share/1J2vET8tDT/', access: 'Profile reference saved' },
              { name: 'Instagram', detail: instagramStatus.connected ? `@${instagramStatus.account?.username || 'connected'} · Business account` : '@razishah572 · Business account', url: 'https://www.instagram.com/razishah572?bqrl=bGl6NmNya2ZyNXFy', access: instagramStatus.connected ? 'Connected' : 'Profile reference saved' },
              { name: 'TikTok', detail: '@momicoreofficial', url: 'https://www.tiktok.com/@momicoreofficial?_r=1&_t=ZS-9CTatlUEUTu', access: 'Profile reference saved' },
              { name: 'YouTube', detail: 'Channel not supplied yet', url: '', access: 'Not configured' },
              { name: 'CollabsCafe', detail: 'Creator collaboration dashboard', url: 'https://collabscafe.com/dashboard', access: 'Dashboard reference saved' },
            ].map(account => (
              <div key={account.name} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div><div className="text-sm font-semibold text-[#f5eadb]">{account.name}</div><div className="mt-1 text-xs text-[#b9a99a]">{account.detail}</div></div>
                  <span className="shrink-0 rounded-full border border-[#d89756]/25 bg-[#d89756]/10 px-2.5 py-1 text-[10px] text-[#eeb97a]">{account.access}</span>
                </div>
                {account.url ? <a href={account.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs text-emerald-300 hover:text-emerald-200">Open profile <ExternalLink size={12}/></a> : <p className="mt-3 text-[11px] text-[#9b8c83]">Add the channel URL when ready.</p>}
                {account.name === 'Instagram' ? (
                  <div className="mt-3 border-t border-white/[0.07] pt-3 flex flex-wrap items-center gap-2">
                    {instagramStatus.connected ? (
                      <>
                        <span className="text-[11px] text-emerald-300">Instagram authorized</span>
                        <button type="button" disabled={connectionBusy} onClick={() => void disconnectInstagram()} className="ml-auto rounded-lg border border-white/15 px-3 py-2 text-[11px] text-[#e7d5c4] disabled:opacity-50">{connectionBusy ? 'Please wait…' : 'Disconnect'}</button>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] text-amber-200">Not connected</span>
                        <button type="button" disabled={connectionBusy} onClick={() => void connectInstagram()} className="ml-auto rounded-lg bg-gradient-to-r from-[#d89756] to-[#9f5d24] px-3 py-2 text-[11px] font-semibold text-[#19090e] disabled:opacity-50">{connectionBusy ? 'Checking…' : 'Connect Instagram'}</button>
                      </>
                    )}
                  </div>
                ) : <div className="mt-3 border-t border-white/[0.07] pt-3 text-[11px] text-[#b9a99a]">Automation access: <span className="text-amber-200">Not connected</span></div>}
              </div>
            ))}
            {connectionError && <div className="rounded-xl border border-red-400/30 bg-red-950/30 p-3 text-xs text-red-200">{connectionError}</div>}
            {!instagramStatus.configured && <div className="rounded-2xl border border-amber-300/20 bg-amber-950/20 p-4 text-xs leading-5 text-amber-100/90">Instagram connection is built but awaits Meta app credentials, the database migration, and server encryption settings. Never enter your social password here.</div>}
          </div>
        ) : (
        <>
        <div className="mb-5 rounded-2xl border border-[#d89756]/20 bg-white/[0.035] p-4">
          <div className="flex items-center gap-2 text-[#eeb97a] text-xs font-bold tracking-wide"><Sparkles size={14}/> YOUR WORKSPACE</div>
          <p className="mt-2 text-xs leading-5 text-[#d2c1ab]">A personal assistant and MomiCore operations partner. Connected social accounts and external actions will be added only through secure, permission-based integrations.</p>
        </div>
        <div className="space-y-4">
          {messages.map((message, index) => (
            <div key={index} className={`flex gap-2.5 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {message.role === 'model' && <div className="shrink-0 w-8 h-8 rounded-xl bg-[#4b1026] border border-[#d89756]/30 flex items-center justify-center"><Bot size={16} className="text-[#eeb97a]"/></div>}
              <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 whitespace-pre-wrap ${message.role === 'user' ? 'bg-[#0c503a] border border-emerald-400/20 text-white rounded-br-md' : 'bg-white/[0.06] border border-white/[0.08] text-[#f5eadb] rounded-bl-md'}`}>{message.text}
                {message.actions && message.actions.length > 0 && <div className="mt-3 border-t border-white/10 pt-2 space-y-1.5">{message.actions.map((action, actionIndex) => <div key={actionIndex} className="flex items-center gap-2 text-[11px] text-emerald-200"><ShieldCheck size={13}/><span>{action.action.replace(/_/g, ' ')} · {action.status}</span></div>)}</div>}
                {message.sources && message.sources.length > 0 && <div className="mt-3 border-t border-white/10 pt-2 space-y-1.5"><div className="text-[10px] font-bold tracking-wide text-[#eeb97a]">RESEARCH SOURCES</div>{message.sources.map((source, sourceIndex) => <a key={sourceIndex} href={source.uri} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-emerald-200 underline underline-offset-2">{source.title || source.uri}</a>)}</div>}
              </div>
              {message.role === 'user' && <div className="shrink-0 w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center"><User size={16}/></div>}
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-xs text-[#d2c1ab]"><Loader2 size={15} className="animate-spin"/> Thinking…</div>}
          {error && <div className="ml-10 rounded-xl border border-red-400/30 bg-red-950/30 p-3 text-xs text-red-200">{error}</div>}
          <div ref={endRef}/>
        </div>
        {messages.length === 1 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6">{starters.map(s => <button key={s} onClick={() => void sendMessage(s)} className="text-left text-xs leading-5 rounded-xl border border-[#d89756]/20 bg-white/[0.035] hover:bg-white/[0.07] p-3 text-[#ead8c2]">{s}</button>)}</div>}
        </>
        )}
      </section>
      {!showConnections && <form onSubmit={e => { e.preventDefault(); void sendMessage(); }} className="sticky bottom-0 border-t border-[#d89756]/20 bg-[#100c10]/95 backdrop-blur-xl p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto flex items-end gap-2 rounded-2xl border border-[#d89756]/35 bg-[#1b1218] p-2">
          <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} rows={1} placeholder="Ask MomiCore AI…" className="flex-1 max-h-32 min-h-10 resize-y bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-[#9c8c85]"/>
          <button disabled={!input.trim() || busy} aria-label="Send message" className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center bg-gradient-to-br from-[#d89756] to-[#9f5d24] text-[#19090e] disabled:opacity-40"><Send size={17}/></button>
        </div>
        <p className="max-w-3xl mx-auto mt-2 text-center text-[10px] text-[#9b8c83]">AI can make mistakes. Review important actions before proceeding.</p>
      </form>}
    </main>
  );
}
