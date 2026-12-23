import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, Send, ShieldCheck, Sparkles, User, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

type ChatMessage = { role: 'user' | 'model'; text: string };

const starters = [
  'Help me grow MomiCore with no budget.',
  'Find a practical way to approach creators in Abbottabad.',
  'Help me improve my CollabsCafe profile.',
  'Plan the next development steps for MomiCore.',
];

export function MomiCoreAssistant({ onBack }: { onBack: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'model', text: 'I’m your MomiCore AI assistant. I can help with MomiCore operations, creator collaborations, research, planning, writing, and everyday tasks. Account actions will always require your approval.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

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
      setMessages(current => [...current, { role: 'model', text: payload.reply }]);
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
        <ShieldCheck size={18} className="text-[#eeb97a]" />
      </header>
      <section className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-5 py-5">
        <div className="mb-5 rounded-2xl border border-[#d89756]/20 bg-white/[0.035] p-4">
          <div className="flex items-center gap-2 text-[#eeb97a] text-xs font-bold tracking-wide"><Sparkles size={14}/> YOUR WORKSPACE</div>
          <p className="mt-2 text-xs leading-5 text-[#d2c1ab]">A personal assistant and MomiCore operations partner. Connected social accounts and external actions will be added only through secure, permission-based integrations.</p>
        </div>
        <div className="space-y-4">
          {messages.map((message, index) => (
            <div key={index} className={`flex gap-2.5 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {message.role === 'model' && <div className="shrink-0 w-8 h-8 rounded-xl bg-[#4b1026] border border-[#d89756]/30 flex items-center justify-center"><Bot size={16} className="text-[#eeb97a]"/></div>}
              <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 whitespace-pre-wrap ${message.role === 'user' ? 'bg-[#0c503a] border border-emerald-400/20 text-white rounded-br-md' : 'bg-white/[0.06] border border-white/[0.08] text-[#f5eadb] rounded-bl-md'}`}>{message.text}</div>
              {message.role === 'user' && <div className="shrink-0 w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center"><User size={16}/></div>}
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-xs text-[#d2c1ab]"><Loader2 size={15} className="animate-spin"/> Thinking…</div>}
          {error && <div className="ml-10 rounded-xl border border-red-400/30 bg-red-950/30 p-3 text-xs text-red-200">{error}</div>}
          <div ref={endRef}/>
        </div>
        {messages.length === 1 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6">{starters.map(s => <button key={s} onClick={() => void sendMessage(s)} className="text-left text-xs leading-5 rounded-xl border border-[#d89756]/20 bg-white/[0.035] hover:bg-white/[0.07] p-3 text-[#ead8c2]">{s}</button>)}</div>}
      </section>
      <form onSubmit={e => { e.preventDefault(); void sendMessage(); }} className="sticky bottom-0 border-t border-[#d89756]/20 bg-[#100c10]/95 backdrop-blur-xl p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto flex items-end gap-2 rounded-2xl border border-[#d89756]/35 bg-[#1b1218] p-2">
          <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} rows={1} placeholder="Ask MomiCore AI…" className="flex-1 max-h-32 min-h-10 resize-y bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-[#9c8c85]"/>
          <button disabled={!input.trim() || busy} aria-label="Send message" className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center bg-gradient-to-br from-[#d89756] to-[#9f5d24] text-[#19090e] disabled:opacity-40"><Send size={17}/></button>
        </div>
        <p className="max-w-3xl mx-auto mt-2 text-center text-[10px] text-[#9b8c83]">AI can make mistakes. Review important actions before proceeding.</p>
      </form>
    </main>
  );
}
