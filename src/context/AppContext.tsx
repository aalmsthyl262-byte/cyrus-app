import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, eventsUrl, getToken, setToken } from '../lib/api';
import type { Reminder, Settings, User } from '../lib/types';
import { browserTimezone } from '../lib/format';
import { registerNotificationActions, showSystemNotification, syncLocalNotifications } from '../lib/device';
import { applyAccent, getAccentId, setAccentId } from '../lib/theme';

export interface Toast { id: number; title: string; body?: string; tone?: 'info' | 'success' | 'error' }
export interface DueAlert { reminder: Reminder; nextDueAt: number | null; key: number }

interface AppCtx {
  user: User | null;
  settings: Settings | null;
  loading: boolean;
  authError: string;
  login: (e: string, p: string) => Promise<void>;
  register: (n: string, e: string, p: string) => Promise<void>;
  demo: () => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  updateSettings: (patch: Record<string, unknown>) => Promise<Settings>;
  updateProfile: (patch: { name?: string; timezone?: string }) => Promise<void>;
  toasts: Toast[];
  toast: (title: string, body?: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
  dueAlerts: DueAlert[];
  dismissDue: (key: number) => void;
  pendingReminders: Reminder[];
  refreshReminders: () => Promise<Reminder[]>;
  unseenCount: number;
  accent: string;
  setAccent: (id: string) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

let toastId = 1;

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dueAlerts, setDueAlerts] = useState<DueAlert[]>([]);
  const [pendingReminders, setPendingReminders] = useState<Reminder[]>([]);
  const [accent, setAccentState] = useState<string>(() => getAccentId());
  const setAccent = useCallback((id: string) => { setAccentId(id); applyAccent(id); setAccentState(id); }, []);
  useEffect(() => { applyAccent(accent); }, []);
  const settingsRef = useRef<Settings | null>(null);
  settingsRef.current = settings;

  const toast = useCallback((title: string, body?: string, tone: Toast['tone'] = 'info') => {
    const id = toastId++;
    setToasts((t) => [...t.slice(-3), { id, title, body, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const dismissDue = useCallback((key: number) => setDueAlerts((a) => a.filter((x) => x.key !== key)), []);

  const refreshReminders = useCallback(async () => {
    try {
      const { reminders } = await api.listReminders({ status: 'pending' });
      const sorted = [...reminders].sort((a, b) => a.dueAt - b.dueAt);
      setPendingReminders(sorted);
      const enabled = settingsRef.current?.notifications.enabled ?? true;
      void syncLocalNotifications(sorted, enabled);
      return sorted;
    } catch { return []; }
  }, []);

  const applyAuth = useCallback((u: User, s: Settings, token?: string) => {
    if (token) setToken(token);
    setUser(u); setSettings(s); setAuthError('');
  }, []);

  const refreshMe = useCallback(async () => {
    const me = await api.me();
    setUser(me.user); setSettings(me.settings);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (getToken()) { await refreshMe(); }
        else {
          // Cookie session may still exist
          try { await refreshMe(); } catch { /* logged out */ }
        }
      } finally { setLoading(false); }
    })();
  }, [refreshMe]);

  useEffect(() => { if (user) void refreshReminders(); }, [user, refreshReminders]);

  // SSE reminder alerts
  useEffect(() => {
    if (!user) return;
    let source: EventSource | null = null;
    let closed = false;
    try {
      source = new EventSource(eventsUrl());
      source.addEventListener('reminder.due', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { reminder: Reminder; nextDueAt: number | null };
          setDueAlerts((a) => [...a.slice(-2), { reminder: data.reminder, nextDueAt: data.nextDueAt, key: Date.now() }]);
          if (settingsRef.current?.notifications.enabled) {
            void showSystemNotification('⏰ ' + data.reminder.title, data.reminder.note || 'حان وقت التذكير');
          }
          void refreshReminders();
        } catch { /* ignore */ }
      });
    } catch { /* SSE unavailable */ }
    void registerNotificationActions((reminderId, actionId) => {
      if (actionId === 'done') void api.updateReminder(reminderId, { status: 'done' }).then(() => refreshReminders());
      void api.ackReminders([reminderId]);
    });
    return () => { closed = true; source?.close(); };
  }, [user, refreshReminders]);

  const wrapAuth = useCallback(async (fn: () => Promise<{ user: User; settings: Settings; token: string }>) => {
    setAuthError('');
    try { const r = await fn(); applyAuth(r.user, r.settings, r.token); }
    catch (e) { const msg = e instanceof ApiError ? e.message : 'صار خطأ. جرب كمان مرة.'; setAuthError(msg); throw e; }
  }, [applyAuth]);

  const value = useMemo<AppCtx>(() => ({
    user, settings, loading, authError,
    login: (e, p) => wrapAuth(() => api.login(e, p)),
    register: (n, e, p) => wrapAuth(() => api.register(n, e, p, browserTimezone())),
    demo: () => wrapAuth(() => api.demo()),
    logout: async () => { try { await api.logout(); } catch { /* ignore */ } setToken(null); setUser(null); setSettings(null); setPendingReminders([]); },
    refreshMe,
    updateSettings: async (patch) => { const r = await api.updateSettings(patch); setSettings(r.settings); if (patch.notifications) void refreshReminders(); return r.settings; },
    updateProfile: async (patch) => { const r = await api.updateProfile(patch); setUser(r.user); },
    toasts, toast, dismissToast, dueAlerts, dismissDue,
    pendingReminders, refreshReminders,
    unseenCount: pendingReminders.filter((r) => !r.seenAt && r.dueAt <= Date.now()).length,
    accent, setAccent,
  }), [user, settings, loading, authError, wrapAuth, refreshMe, toasts, toast, dismissToast, dueAlerts, dismissDue, pendingReminders, refreshReminders, accent, setAccent]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
