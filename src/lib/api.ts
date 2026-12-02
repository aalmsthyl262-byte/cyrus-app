import type { AiStatus, ChatResponse, Conversation, Memory, Message, Reminder, Settings, User } from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const TOKEN_KEY = 'cyrus.token';
const BASE_KEY = 'cyrus.apiBase';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** '' means same-origin (the normal web case). The Android app needs a full URL. */
export function getApiBase(): string {
  try {
    const stored = localStorage.getItem(BASE_KEY);
    if (stored !== null) return stored.replace(/\/$/, '');
  } catch {
    /* ignore */
  }
  return (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '';
}

export function setApiBase(url: string): void {
  try {
    const clean = url.trim().replace(/\/$/, '');
    if (clean) localStorage.setItem(BASE_KEY, clean);
    else localStorage.removeItem(BASE_KEY);
  } catch {
    /* ignore */
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  query?: Record<string, string | number | boolean | undefined>;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, query } = options;
  let url = `${getApiBase()}${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
      signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError(0, 'network', 'ما قدرت أوصل للخادم. تأكد من الاتصال أو من عنوان الخادم.');
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const payload = (data ?? {}) as { error?: string; message?: string };
    throw new ApiError(res.status, payload.error ?? 'http_error', payload.message ?? 'صار خطأ. جرب كمان مرة.');
  }
  return data as T;
}

export function eventsUrl(): string {
  const token = getToken();
  return `${getApiBase()}/api/events${token ? `?token=${encodeURIComponent(token)}` : ''}`;
}

// ── Typed endpoints ──────────────────────────────────────────────────────────

export interface AuthPayload {
  user: User;
  settings: Settings;
  token: string;
}

export const api = {
  health: () => apiFetch<{ ok: boolean; name: string; version: string }>('/api/health'),

  login: (email: string, password: string) =>
    apiFetch<AuthPayload>('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (name: string, email: string, password: string, timezone: string) =>
    apiFetch<AuthPayload>('/api/auth/register', { method: 'POST', body: { name, email, password, timezone } }),
  demo: () => apiFetch<AuthPayload>('/api/auth/demo', { method: 'POST' }),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => apiFetch<{ user: User; settings: Settings }>('/api/auth/me'),
  updateProfile: (patch: { name?: string; timezone?: string }) =>
    apiFetch<{ user: User }>('/api/auth/profile', { method: 'PATCH', body: patch }),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/password', { method: 'POST', body: { currentPassword, newPassword } }),

  getSettings: () => apiFetch<{ settings: Settings }>('/api/settings'),
  updateSettings: (patch: Record<string, unknown>) =>
    apiFetch<{ settings: Settings }>('/api/settings', { method: 'PATCH', body: patch }),

  aiStatus: () => apiFetch<AiStatus>('/api/ai/status'),
  aiTest: (provider?: string) => apiFetch<{ ok: boolean; message?: string; sample?: string; latencyMs?: number }>('/api/ai/test', { method: 'POST', body: { provider } }),

  chat: (body: {
    conversationId?: string | null;
    message: string;
    mode: 'voice' | 'text';
    timezone?: string;
    capabilities: unknown;
  }) =>
    apiFetch<ChatResponse>('/api/chat', {
      method: 'POST',
      body: { ...body, conversationId: body.conversationId ?? undefined },
    }),

  listConversations: (q?: string) =>
    apiFetch<{ conversations: Conversation[] }>('/api/conversations', { query: { q } }),
  getConversation: (id: string) =>
    apiFetch<{ conversation: Conversation; messages: Message[] }>(`/api/conversations/${id}`),
  createConversation: (title?: string) =>
    apiFetch<{ conversation: Conversation }>('/api/conversations', { method: 'POST', body: { title } }),
  renameConversation: (id: string, title: string) =>
    apiFetch<{ conversation: Conversation }>(`/api/conversations/${id}`, { method: 'PATCH', body: { title } }),
  deleteConversation: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/conversations/${id}`, { method: 'DELETE' }),
  deleteAllConversations: () => apiFetch<{ ok: boolean; deleted: number }>('/api/conversations', { method: 'DELETE' }),

  listMemories: (params?: { status?: string; category?: string; q?: string }) =>
    apiFetch<{ memories: Memory[] }>('/api/memories', { query: params }),
  createMemory: (body: { content: string; category?: string; pinned?: boolean }) =>
    apiFetch<{ memory: Memory }>('/api/memories', { method: 'POST', body }),
  updateMemory: (id: string, patch: Record<string, unknown>) =>
    apiFetch<{ memory: Memory }>(`/api/memories/${id}`, { method: 'PATCH', body: patch }),
  deleteMemory: (id: string) => apiFetch<{ ok: boolean }>(`/api/memories/${id}`, { method: 'DELETE' }),

  listReminders: (params?: { status?: string; unseen?: string }) =>
    apiFetch<{ reminders: Reminder[] }>('/api/reminders', { query: params }),
  parseReminder: (text: string) =>
    apiFetch<{
      title: string;
      isReminderRequest: boolean;
      dueAt: number | null;
      formatted: string | null;
      assumptions: string[];
      isPast: boolean;
    }>('/api/reminders/parse', { method: 'POST', body: { text } }),
  createReminder: (body: { title: string; note?: string | null; dueAt: number | string; repeat?: string }) =>
    apiFetch<{ reminder: Reminder }>('/api/reminders', { method: 'POST', body }),
  updateReminder: (id: string, patch: Record<string, unknown>) =>
    apiFetch<{ reminder: Reminder; advanced?: boolean }>(`/api/reminders/${id}`, { method: 'PATCH', body: patch }),
  deleteReminder: (id: string) => apiFetch<{ ok: boolean }>(`/api/reminders/${id}`, { method: 'DELETE' }),
  ackReminders: (ids: string[]) =>
    apiFetch<{ ok: boolean; updated: number }>('/api/reminders/ack', { method: 'POST', body: { ids } }),
};
