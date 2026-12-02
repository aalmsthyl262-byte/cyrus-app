import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, BellRing, Brain, Check, LogOut, MessageCircle, Settings, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatClock } from '../../lib/format';

const nav = [
  { to: '/', label: 'المحادثة', icon: MessageCircle, end: true },
  { to: '/memories', label: 'الذاكرة', icon: Brain },
  { to: '/reminders', label: 'التذكيرات', icon: Bell },
  { to: '/settings', label: 'الإعدادات', icon: Settings },
];

export default function AppShell() {
  const { user, settings, logout, toasts, dismissToast, dueAlerts, dismissDue, unseenCount } = useApp();
  const navigate = useNavigate();
  const tz = user?.timezone || 'UTC';
  const linkCls = ({ isActive }: { isActive: boolean }) => `flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition ${isActive ? 'bg-cyan-500/15 text-cyan-100 ring-1 ring-cyan-400/20' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1500px] text-slate-100">
      {/* Desktop sidebar — in RTL this sits on the right */}
      <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col border-s border-white/5 bg-slate-950/40 p-5 backdrop-blur-xl lg:flex">
        <div className="mb-8 px-2 pt-2">
          <div dir="ltr" className="wordmark text-2xl font-bold">CYRUS</div>
          <p className="mt-2 text-xs leading-5 text-slate-400">مساعدك الشخصي بالعربي، بيحكي فلسطيني وبيفهمك.</p>
        </div>
        <nav className="space-y-1.5">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>
              <n.icon size={19} />
              <span className="flex-1">{n.label}</span>
              {n.to === '/reminders' && unseenCount > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{unseenCount}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="glass rounded-3xl p-4">
            <p className="text-sm font-bold text-slate-50">{user?.name}</p>
            <p dir="ltr" className="mt-1 truncate text-left text-xs text-slate-400">{user?.email}</p>
            <p className="mt-2 text-xs text-cyan-200/80">{settings ? `المساعد: ${settings.assistantName}` : ''}</p>
          </div>
          <button onClick={async () => { await logout(); navigate('/login'); }} className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white"><LogOut size={18} /> تسجيل الخروج</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/5 bg-[#02040a]/85 px-4 py-3 backdrop-blur-xl lg:hidden">
          <div dir="ltr" className="wordmark text-lg font-bold">CYRUS</div>
          <span className="text-xs text-slate-400">{user?.name}</span>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-8">
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-white/10 bg-[#030816]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="التنقل">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `relative flex flex-col items-center gap-1 py-2.5 text-[11px] ${isActive ? 'text-cyan-300' : 'text-slate-400'}`}>
              <n.icon size={21} />
              {n.label}
              {n.to === '/reminders' && unseenCount > 0 && <span className="absolute end-[22%] top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">{unseenCount}</span>}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Due reminder alerts */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3">
        {dueAlerts.map((a) => (
          <div key={a.key} className="glass-strong pointer-events-auto w-full max-w-md rounded-3xl p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-cyan-500/20 text-cyan-200"><BellRing size={21} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white">{a.reminder.title}</p>
                <p className="mt-0.5 text-xs text-slate-300">{a.reminder.note || 'حان الوقت'} · الساعة {formatClock(a.reminder.dueAt, tz)}</p>
              </div>
              <button onClick={() => dismissDue(a.key)} className="text-slate-400 hover:text-white" aria-label="إغلاق"><X size={17} /></button>
            </div>
            <div className="mt-3 flex gap-2">
              <button onClick={async () => { const { api } = await import('../../lib/api'); await api.updateReminder(a.reminder.id, { status: 'done' }).catch(() => {}); await api.ackReminders([a.reminder.id]).catch(() => {}); dismissDue(a.key); }} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-500 py-2 text-xs font-bold text-slate-950"><Check size={14} /> تم</button>
              <button onClick={async () => { const { api } = await import('../../lib/api'); await api.ackReminders([a.reminder.id]).catch(() => {}); dismissDue(a.key); }} className="flex-1 rounded-xl bg-white/10 py-2 text-xs text-slate-100">تأجيل الإشعار</button>
            </div>
          </div>
        ))}
      </div>

      {/* Toasts */}
      <div className="pointer-events-none fixed bottom-24 z-50 flex w-full flex-col items-center gap-2 px-3 lg:bottom-6">
        {toasts.map((t) => (
          <button key={t.id} onClick={() => dismissToast(t.id)} className={`glass-strong pointer-events-auto w-full max-w-md rounded-2xl px-4 py-3 text-start shadow-xl ${t.tone === 'error' ? 'border-red-400/30' : ''}`}>
            <span className="block text-sm font-bold text-white">{t.title}</span>
            {t.body && <span className="mt-0.5 block text-xs leading-5 text-slate-300">{t.body}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
