import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import { btnGhost, btnPrimary, Empty, inputCls, Spinner } from '../components/ui/primitives';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import type { Reminder, RepeatRule } from '../lib/types';
import { formatDateTime, formatRelative, fromLocalInput, REPEAT_LABELS, toLocalInput } from '../lib/format';
import { requestNotificationPermission } from '../lib/device';

export default function RemindersPage() {
  const { user, toast, refreshReminders } = useApp();
  const tz = user?.timezone || 'UTC';
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(Date.now() + 3600_000, tz));
  const [repeat, setRepeat] = useState<RepeatRule>('none');
  const [smart, setSmart] = useState('');
  const [preview, setPreview] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await api.listReminders({ status: filter }); setReminders([...r.reminders].sort((a, b) => a.dueAt - b.dueAt)); }
    catch (e) { toast('التذكيرات', e instanceof Error ? e.message : '', 'error'); }
    finally { setLoading(false); }
  }, [filter, toast]);
  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); const due = fromLocalInput(when, tz); if (!title.trim() || !due) return;
    if (due <= Date.now()) { toast('الوقت مرّ', 'اختر وقت بالمستقبل', 'error'); return; }
    setBusy(true);
    try { await api.createReminder({ title: title.trim(), dueAt: due, repeat }); setTitle(''); void load(); void refreshReminders(); toast('تم التذكير', `${title} · ${formatDateTime(due, tz)}`, 'success'); }
    catch (err) { toast('ما تم', err instanceof Error ? err.message : '', 'error'); } finally { setBusy(false); }
  };

  const parseSmart = async () => {
    if (!smart.trim()) return; setBusy(true);
    try { const r = await api.parseReminder(smart); setPreview(r.isReminderRequest && r.dueAt ? `رح أذكرك: «${r.title}» — ${r.formatted || formatDateTime(r.dueAt, tz)}${r.assumptions.length ? ` (${r.assumptions.join('، ')})` : ''}` : 'ما فهمتها كتذكير. جرّب: ذكرني بكرا الساعة ٩ أشرب الدوا'); if (r.isReminderRequest && r.dueAt) { setTitle(r.title); setWhen(toLocalInput(r.dueAt, tz)); } }
    catch (err) { setPreview(err instanceof Error ? err.message : ''); } finally { setBusy(false); }
  };

  const act = async (r: Reminder, patch: Record<string, unknown>) => { try { await api.updateReminder(r.id, patch); void load(); void refreshReminders(); } catch (e) { toast('ما تم', e instanceof Error ? e.message : '', 'error'); } };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="font-display text-2xl font-bold text-white sm:text-3xl">التذكيرات</h1><p className="mt-1 text-sm text-slate-400">على الأندرويد بتنحفظ كمان بإشعارات الجهاز، فبتوصلك حتى لو التطبيق مسكّر.</p></div>
        <button className={btnGhost} onClick={async () => { const ok = await requestNotificationPermission(); toast(ok ? 'الإشعارات مفعّلة' : 'الإشعارات مش مفعّلة', ok ? 'تمام، رح توصلك التذكيرات' : 'فعّلها من إعدادات الجهاز عشان توصلك برا التطبيق', ok ? 'success' : 'error'); void refreshReminders(); }}><Bell size={16} /> تفعيل إشعارات الجهاز</button>
      </div>

      <div className="glass mb-4 rounded-3xl p-4">
        <label className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-100"><Sparkles size={16} className="text-cyan-300" /> تذكير ذكي بالعربي</label>
        <div className="flex gap-2"><input value={smart} onChange={(e) => setSmart(e.target.value)} placeholder="ذكرني بعد ساعتين أتصل بأمي" className={inputCls} /><button onClick={() => void parseSmart()} disabled={busy} className={btnGhost}>افهمها</button></div>
        {preview && <p className="mt-2 rounded-2xl bg-cyan-400/10 px-3 py-2 text-sm text-cyan-50">{preview}</p>}
      </div>

      <form onSubmit={create} className="glass mb-5 rounded-3xl p-4">
        <label className="mb-2 block text-sm font-bold text-slate-100">تذكير جديد</label>
        <div className="grid gap-2 sm:grid-cols-[1fr_220px_150px_auto]">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="شو أذكرك؟" className={inputCls} />
          <input required type="datetime-local" dir="ltr" value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputCls} text-left`} />
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatRule)} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-3 text-sm text-slate-100">{(Object.keys(REPEAT_LABELS) as RepeatRule[]).map((r) => <option key={r} value={r}>{REPEAT_LABELS[r]}</option>)}</select>
          <button disabled={busy} className={btnPrimary}>{busy ? <Spinner /> : <Plus size={17} />} أضف</button>
        </div>
      </form>

      <div className="mb-4 flex gap-1 rounded-2xl bg-slate-950/60 p-1 w-fit">
        {[['pending', 'الجاية'], ['done', 'المنجزة'], ['cancelled', 'الملغية'], ['all', 'الكل']].map(([v, l]) => <button key={v} onClick={() => setFilter(v)} className={`rounded-xl px-3.5 py-2 text-xs font-medium ${filter === v ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}>{l}</button>)}
      </div>

      {loading ? <div className="grid place-items-center py-16 text-cyan-200"><Spinner /></div> : reminders.length === 0 ? <Empty title="ما في تذكيرات هون" body="قوله «ذكرني بكرا الساعة ٩…» أو أضف تذكير من فوق." /> : (
        <div className="space-y-3">
          {reminders.map((r) => {
            const overdue = r.status === 'pending' && r.dueAt < Date.now();
            return (
              <article key={r.id} className={`glass flex flex-wrap items-center gap-3 rounded-3xl p-4 ${overdue ? 'border-red-300/25' : ''}`}>
                <span className={`grid h-11 w-11 place-items-center rounded-2xl ${overdue ? 'bg-red-500/15 text-red-200' : 'bg-cyan-500/15 text-cyan-200'}`}><Bell size={20} /></span>
                <div className="min-w-48 flex-1">
                  <p className={`font-bold ${r.status !== 'pending' ? 'text-slate-400 line-through' : 'text-slate-50'}`}>{r.title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-slate-400">{formatDateTime(r.dueAt, tz)} · {formatRelative(r.dueAt)}{r.repeat !== 'none' ? ` · ${REPEAT_LABELS[r.repeat]}` : ''}{r.note ? ` · ${r.note}` : ''}</p>
                </div>
                {r.status === 'pending' && <button onClick={() => void act(r, { status: 'done' })} className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950"><Check size={14} /> تم</button>}
                <button onClick={async () => { if (!confirm('تحذف هاد التذكير؟')) return; await api.deleteReminder(r.id); void load(); void refreshReminders(); }} className="grid h-9 w-9 place-items-center rounded-xl text-slate-400 hover:bg-red-500/10 hover:text-red-200" aria-label="حذف"><Trash2 size={17} /></button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
