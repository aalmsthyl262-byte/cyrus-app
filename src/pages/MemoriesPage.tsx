import { useCallback, useEffect, useState } from 'react';
import { Brain, Check, Pin, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { btnGhost, btnPrimary, Empty, inputCls, Spinner } from '../components/ui/primitives';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import type { Memory, MemoryCategory } from '../lib/types';
import { CATEGORY_LABELS, formatRelative } from '../lib/format';

const cats = Object.keys(CATEGORY_LABELS) as MemoryCategory[];

export default function MemoriesPage() {
  const { toast } = useApp();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('general');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await api.listMemories({ q: q || undefined, status: status === 'all' ? undefined : status }); setMemories(r.memories); }
    catch (e) { toast('الذاكرة', e instanceof Error ? e.message : '', 'error'); }
    finally { setLoading(false); }
  }, [q, status, toast]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);

  const act = async (m: Memory, patch: Record<string, unknown>) => { try { const r = await api.updateMemory(m.id, patch); setMemories((x) => x.map((y) => y.id === m.id ? r.memory : y).filter((y) => status === 'all' || y.status === status)); } catch (e) { toast('ما تم', e instanceof Error ? e.message : '', 'error'); } };
  const remove = async (m: Memory) => { if (!confirm('تحذف هاي المعلومة نهائيًا؟')) return; await api.deleteMemory(m.id); setMemories((x) => x.filter((y) => y.id !== m.id)); toast('انحذفت', m.content, 'success'); };

  return (
    <div>
      <div className="mb-5"><h1 className="font-display text-2xl font-bold text-white sm:text-3xl">الذاكرة</h1><p className="mt-1 text-sm leading-6 text-slate-400">كل معلومة محفوظة تحت سيطرتك. المعلومات الحساسة ما بتنحفظ إلا بموافقتك الصريحة.</p></div>

      <form onSubmit={async (e) => { e.preventDefault(); if (!content.trim()) return; setBusy(true); try { await api.createMemory({ content: content.trim(), category }); setContent(''); void load(); toast('انحفظت', 'أضفتها لذاكرتك', 'success'); } catch (err) { toast('ما انحفظت', err instanceof Error ? err.message : '', 'error'); } finally { setBusy(false); } }} className="glass mb-4 rounded-3xl p-4">
        <label className="mb-2 block text-sm font-bold text-slate-100">أضف معلومة بنفسك</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="مثال: بحب القهوة سادة الصبح" className={inputCls} />
          <select value={category} onChange={(e) => setCategory(e.target.value as MemoryCategory)} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-3 text-sm text-slate-100">{cats.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select>
          <button disabled={busy} className={btnPrimary}>{busy ? <Spinner /> : <Plus size={17} />} احفظ</button>
        </div>
      </form>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><Search size={17} className="absolute start-3 top-3.5 text-slate-500" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر بالذاكرة…" className={`${inputCls} ps-10`} /></label>
        <div className="flex gap-1 rounded-2xl bg-slate-950/60 p-1">
          {[['all', 'الكل'], ['approved', 'محفوظة'], ['pending', 'بانتظار موافقة'], ['rejected', 'مرفوضة']].map(([v, l]) => <button key={v} onClick={() => setStatus(v)} className={`rounded-xl px-3 py-2 text-xs font-medium ${status === v ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}>{l}</button>)}
        </div>
      </div>

      {loading ? <div className="grid place-items-center py-16 text-cyan-200"><Spinner /></div> : memories.length === 0 ? <Empty title="ما في معلومات هون" body="احكي مع CYRUS وقوله «احفظ إني…» أو أضف معلومة بنفسك من فوق." /> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {memories.map((m) => (
            <article key={m.id} className={`glass rounded-3xl p-4 ${m.status === 'pending' ? 'border-amber-300/30' : ''}`}>
              <div className="mb-2 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full bg-cyan-400/10 px-2 py-1 text-cyan-100">{CATEGORY_LABELS[m.category]}</span>
                <span className="rounded-full bg-white/5 px-2 py-1 text-slate-300">{m.status === 'approved' ? 'محفوظة' : m.status === 'pending' ? 'بانتظار موافقتك' : 'مرفوضة'}</span>
                {m.sensitive && <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-1 text-amber-100"><ShieldAlert size={11} /> حساسة</span>}
                {m.pinned && <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-1 text-slate-200"><Pin size={11} /> مثبّتة</span>}
              </div>
              <p className="min-h-12 text-[15px] leading-7 text-slate-50">{m.content}</p>
              <p className="mt-1 text-[11px] text-slate-500">انضافت {formatRelative(m.createdAt)}{m.lastUsedAt ? ` · آخر استخدام ${formatRelative(m.lastUsedAt)}` : ''}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {m.status === 'pending' && <><button onClick={() => void act(m, { status: 'approved' })} className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950"><Check size={13} /> وافق</button><button onClick={() => void act(m, { status: 'rejected' })} className={btnGhost + ' px-3 py-1.5 text-xs'}><X size={13} /> ارفض</button></>}
                <button onClick={() => void act(m, { pinned: !m.pinned })} className={btnGhost + ' px-3 py-1.5 text-xs'}><Pin size={13} /> {m.pinned ? 'شيل التثبيت' : 'ثبّت'}</button>
                <button onClick={() => void remove(m)} className="inline-flex items-center gap-1 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-1.5 text-xs text-red-200"><Trash2 size={13} /> احذف وانسَ</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="mt-5 flex items-center gap-2 text-xs leading-5 text-slate-500"><Brain size={14} /> الحذف نهائي من قاعدة البيانات، مش بس إخفاء من الشاشة.</p>
    </div>
  );
}
