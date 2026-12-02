import { useCallback, useEffect, useRef, useState } from 'react';
import { Brain, Check, History, Menu, MessageSquare, Mic, MicOff, Plus, RotateCcw, Send, Settings as SettingsIcon, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import CyrusOrb, { type OrbState } from '../components/orb/CyrusOrb';
import { btnGhost, inputCls, Spinner } from '../components/ui/primitives';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import type { Conversation, DeviceCapabilities, Message } from '../lib/types';
import { formatClock, greeting } from '../lib/format';
import { getCapabilities, runClientAction } from '../lib/device';
import { speak, startStt, stopSpeaking, sttSupported, ttsSupported, type SttSession } from '../lib/speech';
import { directGeminiChat, getConnectionMode } from '../lib/directAi';
import { CyrusWake } from '../lib/wake';
import { isAndroid } from '../lib/device';

export default function ChatPage() {
  const { user, settings, toast, refreshReminders } = useApp();
  const tz = user?.timezone || 'UTC';
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [partial, setPartial] = useState('');
  const [orb, setOrb] = useState<OrbState>('idle');
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const navigate = useNavigate();
  const sessionRef = useRef<SttSession | null>(null);
  const capsRef = useRef<DeviceCapabilities | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const mutedRef = useRef(muted); mutedRef.current = muted;

  const scrollDown = () => window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 60);

  const loadConversations = useCallback(async () => {
    try { const r = await api.listConversations(); setConversations(r.conversations); return r.conversations; }
    catch { return []; }
  }, []);

  const openConversation = useCallback(async (id: string | null) => {
    setConversationId(id);
    if (!id) { setMessages([]); return; }
    try { const r = await api.getConversation(id); setMessages(r.messages); scrollDown(); }
    catch (e) { setError(e instanceof Error ? e.message : 'ما قدرت أفتح المحادثة'); }
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => { void getCapabilities().then((c) => { capsRef.current = c; }); }, []);
  useEffect(() => {
    if (!isAndroid()) return;
    const t = window.setInterval(async () => {
      try { const w = await CyrusWake.consumeWakeEvent(); if (w.woken) { toast('سايروس صاحي', 'سمعت كلمة التنبيه — احكي أمرك', 'success'); void toggleListen(); } } catch { /* wake service off */ }
    }, 2500);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => { sessionRef.current?.abort(); void stopSpeaking(); }, []);
  useEffect(() => { scrollDown(); }, [messages, partial]);

  const speakReply = useCallback(async (msg: Message) => {
    const s = settingsRef.current; if (!s || !s.voice.ttsEnabled || !s.voice.autoSpeak || mutedRef.current) return;
    setOrb('speaking'); setSpeakingId(msg.id);
    await speak({ text: msg.content, rate: s.voice.rate, pitch: s.voice.pitch, voiceURI: s.voice.voiceURI || undefined, onEnd: () => { setOrb((o) => (o === 'speaking' ? 'idle' : o)); setSpeakingId(null); }, onError: (m) => toast('الصوت', m, 'error') });
  }, [toast]);

  const runActions = useCallback(async (msg: Message) => {
    for (const action of msg.meta?.actions ?? []) {
      if (action.type === 'stop_speaking') { await stopSpeaking(); setOrb('idle'); continue; }
      const outcome = await runClientAction(action);
      toast(outcome.ok ? 'تم تنفيذ الحركة' : 'ما قدرت أنفذ الحركة', outcome.message, outcome.ok ? 'success' : 'error');
    }
  }, [toast]);

  const send = useCallback(async (text: string, mode: 'voice' | 'text') => {
    const clean = text.trim(); if (!clean || busy) return;
    setBusy(true); setError(''); setOrb('thinking'); setInput(''); setPartial('');
    try {
      if (getConnectionMode() === 'direct-gemini') {
        const now = Date.now();
        const um: Message = { id: `direct-u-${now}`, conversationId: conversationId ?? 'direct', userId: user?.id ?? 'me', role: 'user', content: clean, meta: { mode }, createdAt: now };
        setMessages((m) => [...m, um]);
        const reply = await directGeminiChat(clean, settingsRef.current?.assistantName || 'CYRUS');
        const am: Message = { id: `direct-a-${now}`, conversationId: conversationId ?? 'direct', userId: user?.id ?? 'me', role: 'assistant', content: reply, meta: { provider: 'gemini-direct', providerLabel: 'Gemini مباشر (بدون خادم)', mode }, createdAt: now + 1 };
        setMessages((m) => [...m, am]);
        if (mode === 'voice') void speakReply(am); else setOrb('idle');
        return;
      }
      if (!capsRef.current) capsRef.current = await getCapabilities();
      const res = await api.chat({ conversationId, message: clean, mode, timezone: tz, capabilities: capsRef.current });
      setConversationId(res.conversationId);
      if (res.saved) setMessages((m) => [...m, res.userMessage, res.assistantMessage]);
      else setMessages((m) => [...m, res.userMessage, res.assistantMessage]);
      void loadConversations(); void refreshReminders();
      await runActions(res.assistantMessage);
      if (mode === 'voice') void speakReply(res.assistantMessage); else setOrb('idle');
    } catch (e) {
      setOrb('idle');
      setError(e instanceof Error ? e.message : 'صار خطأ. جرب كمان مرة.');
    } finally { setBusy(false); scrollDown(); }
  }, [busy, conversationId, tz, loadConversations, refreshReminders, runActions, speakReply]);

  const toggleListen = useCallback(async () => {
    if (orb === 'listening') { sessionRef.current?.stop(); return; }
    if (orb === 'speaking') { await stopSpeaking(); setOrb('idle'); setSpeakingId(null); return; }
    if (busy) return;
    await stopSpeaking();
    try {
      const session = await startStt(settingsRef.current?.voice.sttLanguage || 'auto', {
        onPartial: (t) => { setPartial(t); },
        onFinal: (t) => { setPartial(''); setOrb('idle'); if (t) void send(t, 'voice'); },
        onStateChange: (listening) => setOrb(listening ? 'listening' : 'idle'),
        onError: (m) => { setError(m); setOrb('idle'); },
        onLevel: setLevel,
      });
      sessionRef.current = session;
    } catch (e) { setError(e instanceof Error ? e.message : 'ما قدرت أشغّل المايك'); setOrb('idle'); }
  }, [orb, busy, send]);

  const proposal = async (msg: Message, status: 'approved' | 'rejected') => {
    const p = msg.meta?.memoryProposal; if (!p) return;
    try {
      await api.updateMemory(p.id, { status });
      setMessages((ms) => ms.map((m) => m.id === msg.id ? { ...m, meta: { ...m.meta, memoryProposal: null } } : m));
      toast(status === 'approved' ? 'انحفظت بالذاكرة' : 'تم تجاهل الاقتراح', p.content, status === 'approved' ? 'success' : 'info');
    } catch (e) { toast('ما تم', e instanceof Error ? e.message : '', 'error'); }
  };

  const speakOne = async (msg: Message) => {
    if (speakingId === msg.id) { await stopSpeaking(); setSpeakingId(null); setOrb('idle'); return; }
    const s = settings; if (!s) return;
    setOrb('speaking'); setSpeakingId(msg.id);
    await speak({ text: msg.content, rate: s.voice.rate, pitch: s.voice.pitch, voiceURI: s.voice.voiceURI || undefined, onEnd: () => { setOrb('idle'); setSpeakingId(null); }, onError: (m) => toast('الصوت', m, 'error') });
  };

  const canListen = sttSupported(); const canSpeak = ttsSupported();

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">{greeting(tz, user?.name?.split(' ')[0])}</h1>
          <p className="mt-1 text-sm text-slate-400">احكي مع {settings?.assistantName || 'CYRUS'} أو اكتب اللي بدك إياه.</p>
        </div>
        <div className="flex gap-2">
          <select value={conversationId ?? ''} onChange={(e) => void openConversation(e.target.value || null)} className="max-w-52 rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-slate-100">
            <option value="">محادثة جديدة</option>
            {conversations.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <button className={btnGhost} onClick={() => void openConversation(null)}><Plus size={16} /> جديد</button>
          {conversationId && <button className={btnGhost} aria-label="حذف المحادثة" onClick={async () => { if (!confirm('تحذف هاي المحادثة؟')) return; await api.deleteConversation(conversationId); setConversationId(null); setMessages([]); void loadConversations(); }}><Trash2 size={16} /></button>}
        </div>
      </div>

      <div className="liquid-frame relative mb-3 overflow-hidden rounded-[2.2rem] border border-white/5 px-4 pb-16 pt-16 shadow-[inset_0_0_80px_rgba(0,0,0,.9)]">
        {/* liquid energy frame + droplets */}
        <svg className="animate-wave pointer-events-none absolute -inset-6 h-[115%] w-[110%] opacity-70" viewBox="0 0 400 560" preserveAspectRatio="none" aria-hidden>
          <path d="M-20 90 C60 20 90 150 40 230 C5 285 25 390 -20 450 L-20 0 Z" fill="color-mix(in srgb, var(--accent-2) 42%, transparent)" />
          <path d="M420 40 C350 130 390 220 430 300 L430 0 Z" fill="color-mix(in srgb, var(--accent) 30%, transparent)" />
          <path d="M-20 560 C90 470 180 540 260 480 C330 430 390 500 430 450 L430 560 Z" fill="color-mix(in srgb, var(--accent-2) 45%, transparent)" />
          <path d="M-20 30 C80 -10 200 35 430 5" stroke="var(--accent)" strokeWidth="3" fill="none" opacity=".65" />
        </svg>
        {[[12,16],[86,12],[8,62],[92,70],[20,88],[78,90]].map(([x,y],i)=>(<span key={i} className="pointer-events-none absolute rounded-full" style={{left:`${x}%`,top:`${y}%`,width:5+(i%3)*2,height:7+(i%3)*3,background:'radial-gradient(circle at 35% 30%,#fff,var(--accent) 45%,transparent 75%)',boxShadow:'0 0 12px var(--accent)',animation:`floaty ${5+i}s ease-in-out ${i*.5}s infinite`}} aria-hidden />))}
        {/* circular controls, matching the reference layout */}
        <div dir="ltr" className="absolute inset-x-3 top-3 z-20 flex items-start justify-between">
          <button onClick={() => setShowHistory((v) => !v)} aria-label="القائمة" className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-black/45 backdrop-blur-md transition hover:scale-105" style={{ color: 'var(--accent)', boxShadow: '0 0 18px color-mix(in srgb, var(--accent) 28%, transparent)' }}><Menu size={19} /></button>
          <div className="flex gap-2">
            <button onClick={() => navigate('/settings')} aria-label="الإعدادات" className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-black/45 backdrop-blur-md transition hover:scale-105" style={{ color: 'var(--accent)' }}><SettingsIcon size={19} /></button>
            <button onClick={() => navigate('/memories')} aria-label="الذاكرة" className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-black/45 backdrop-blur-md transition hover:scale-105" style={{ color: 'var(--accent)' }}><Brain size={19} /></button>
          </div>
        </div>
        <div className="relative z-10 grid place-items-center">
          <CyrusOrb state={orb} level={level} size={218} onClick={() => void toggleListen()} />
        </div>
        <div dir="ltr" className="absolute inset-x-4 bottom-3 z-20 flex items-end justify-between">
          <button onClick={() => document.querySelector<HTMLTextAreaElement>('textarea')?.focus()} aria-label="وضع الكتابة" className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-black/45 backdrop-blur-md" style={{ color: 'var(--accent)' }}><MessageSquare size={19} /></button>
          <button onClick={() => void toggleListen()} aria-label="الميكروفون" className="grid h-14 w-14 place-items-center rounded-full border backdrop-blur-md transition hover:scale-105" style={{ color: '#fff', borderColor: 'var(--accent)', background: orb === 'listening' ? '#e11d48' : 'color-mix(in srgb, var(--accent-2) 45%, black)', boxShadow: '0 0 30px color-mix(in srgb, var(--accent) 65%, transparent)' }}>{orb === 'listening' ? <MicOff size={23} /> : <Mic size={23} />}</button>
          <button onClick={() => setShowHistory((v) => !v)} aria-label="السجل" className="relative grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-black/45 backdrop-blur-md" style={{ color: 'var(--accent)' }}><History size={19} /></button>
        </div>
        {showHistory && (
          <div className="absolute inset-x-3 bottom-20 z-30 max-h-52 overflow-auto rounded-3xl border border-white/10 bg-black/85 p-2 backdrop-blur-xl">
            <button onClick={() => { void openConversation(null); setShowHistory(false); }} className="w-full rounded-2xl px-3 py-2 text-start text-sm text-white hover:bg-white/10">+ محادثة جديدة</button>
            {conversations.map((c) => <button key={c.id} onClick={() => { void openConversation(c.id); setShowHistory(false); }} className="w-full truncate rounded-2xl px-3 py-2 text-start text-sm text-slate-200 hover:bg-white/10">{c.title}</button>)}
          </div>
        )}
      </div>
      <div className="mb-2 flex flex-wrap justify-center gap-2 text-[11px]">
        <span className="glass rounded-full px-2.5 py-1 text-slate-300">{canListen ? '🎙️ الاستماع متاح' : '🎙️ الاستماع مش متاح بالمتصفح'}</span>
        <span className="glass rounded-full px-2.5 py-1 text-slate-300">{canSpeak ? '🔊 النطق متاح' : '🔊 النطق مش متاح'}</span>
        <span className="glass rounded-full px-2.5 py-1" style={{ color: 'var(--accent)' }}>{busy ? 'عم يعالج طلبك…' : orb === 'listening' ? 'احكي هسا' : 'اضغط على الكرة واحكي'}</span>
      </div>

      {error && <p role="alert" className="mb-3 flex items-center justify-between rounded-2xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}<button onClick={() => setError('')} aria-label="إغلاق"><X size={16} /></button></p>}

      <div className="space-y-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="glass rounded-3xl px-5 py-6">
            <p className="font-display font-bold text-slate-50">جرّب تقول:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {['ذكرني بكرا الساعة ٩ الصبح أشرب الدوا', 'احفظ إني بحب القهوة سادة', 'شو عندي تذكيرات؟', 'شغّل الكشاف', 'شو الساعة هسا؟', 'احسب ٢٥ × ٤'].map((ex) => (
                <button key={ex} onClick={() => void send(ex, 'text')} className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1.5 text-xs text-cyan-100 transition hover:bg-cyan-400/20">{ex}</button>
              ))}
            </div>
          </div>
        )}
        {messages.filter((m) => m.role !== 'system').map((m) => (
          <article key={m.id} className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}>
            <div className={`max-w-[88%] rounded-3xl px-4 py-3 sm:max-w-[75%] ${m.role === 'user' ? 'rounded-br-md bg-cyan-600/25 ring-1 ring-cyan-300/20' : 'glass rounded-bl-md'}`}>
              <p className="whitespace-pre-wrap text-[15px] leading-7 text-slate-50">{m.content}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>{formatClock(m.createdAt, tz)}</span>
                {m.meta?.providerLabel && <span className="rounded-full bg-white/5 px-2 py-0.5">{m.meta.providerLabel}{m.meta.offline ? ' · أوفلاين' : ''}</span>}
                {m.role === 'assistant' && <button onClick={() => void speakOne(m)} className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-cyan-200 hover:bg-white/10">{speakingId === m.id ? <Square size={11} /> : <Volume2 size={11} />}{speakingId === m.id ? 'وقف' : 'اسمع'}</button>}
              </div>
              {m.meta?.memoryProposal && (
                <div className="mt-3 rounded-2xl border border-amber-300/25 bg-amber-400/10 p-3">
                  <p className="text-xs font-bold text-amber-100">أحفظ هاي بالذاكرة؟ {m.meta.memoryProposal.sensitive && '· معلومة حساسة'}</p>
                  <p className="mt-1 text-sm text-slate-100">{m.meta.memoryProposal.content}</p>
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => void proposal(m, 'approved')} className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950"><Check size={13} /> احفظ</button>
                    <button onClick={() => void proposal(m, 'rejected')} className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs text-slate-100"><X size={13} /> لا تحفظ</button>
                  </div>
                </div>
              )}
            </div>
          </article>
        ))}
        {partial && <div className="flex justify-start"><p className="max-w-[80%] rounded-3xl rounded-br-md bg-cyan-600/15 px-4 py-3 text-[15px] text-cyan-50 ring-1 ring-cyan-300/15">{partial}<span className="text-cyan-300"> …</span></p></div>}
        {busy && orb !== 'speaking' && <div className="flex justify-end"><p className="glass inline-flex items-center gap-2 rounded-3xl rounded-bl-md px-4 py-3 text-sm text-slate-300"><Spinner /> عم فكّر…</p></div>}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void send(input, 'text'); }} className="sticky bottom-[4.7rem] z-20 mt-5 flex items-end gap-2 rounded-[1.7rem] border border-white/10 bg-[#050d22]/92 p-2 shadow-2xl backdrop-blur-xl lg:bottom-4">
        <button type="button" onClick={() => void toggleListen()} disabled={!canListen} aria-label={orb === 'listening' ? 'وقف الاستماع' : 'احكي'} className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition disabled:opacity-40 ${orb === 'listening' ? 'bg-red-500 text-white' : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'}`}>{orb === 'listening' ? <MicOff size={20} /> : <Mic size={20} />}</button>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input, 'text'); } }} rows={1} placeholder={orb === 'listening' ? 'عم بسمعك…' : 'اكتب رسالتك أو اضغط المايك…'} className={`${inputCls} max-h-32 min-h-12 resize-none border-0 bg-transparent py-3 focus:ring-0`} />
        <button type="button" onClick={() => { setMuted((v) => !v); if (!muted) void stopSpeaking(); }} aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-300 hover:bg-white/10">{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
        <button disabled={!input.trim() || busy} aria-label="إرسال" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-cyan-500 text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40"><Send size={19} className="-scale-x-100" /></button>
      </form>
      <p className="mt-2 flex items-center gap-1.5 text-center text-[11px] text-slate-500"><RotateCcw size={11} /> إذا الصوت العربي مش شغال على جهازك، تجربة الكتابة بتضل شغالة بالكامل.</p>
    </div>
  );
}
