// Mirrors the server DTOs. Kept intentionally small and explicit.

export interface User {
  id: string;
  email: string;
  name: string;
  timezone: string;
  createdAt: number;
  updatedAt: number;
}

export type AssistantStyle = 'friendly' | 'practical' | 'witty' | 'formal';

export interface Personality {
  warmth: number;
  humor: number;
  sarcasm: number;
  formality: number;
  verbosity: number;
  empathy: number;
}

export interface VoiceSettings {
  ttsEnabled: boolean;
  autoSpeak: boolean;
  rate: number;
  pitch: number;
  sttLanguage: string;
  continuous: boolean;
  bargeIn: boolean;
  voiceURI: string;
}

export type AiMode = 'auto' | 'offline' | 'pollinations' | 'ollama' | 'gemini' | 'groq' | 'openai';

export interface AiSettings {
  mode: AiMode;
  cloudConsent: boolean;
  temperature: number;
  baseUrl: string;
  models: {
    pollinations: string;
    ollama: string;
    gemini: string;
    groq: string;
    openai: string;
  };
  hasApiKey: boolean;
  apiKeyHint: string;
}

export interface NotificationSettings {
  enabled: boolean;
  sound: boolean;
  leadMinutes: number;
}

export interface PrivacySettings {
  memorySuggestions: boolean;
  autoApproveExplicit: boolean;
  saveHistory: boolean;
}

export interface Settings {
  assistantName: string;
  style: AssistantStyle;
  personality: Personality;
  voice: VoiceSettings;
  ai: AiSettings;
  notifications: NotificationSettings;
  privacy: PrivacySettings;
  updatedAt: number;
}

export type MemoryStatus = 'approved' | 'pending' | 'rejected';
export type MemoryCategory =
  | 'general'
  | 'preferences'
  | 'personal'
  | 'work'
  | 'health'
  | 'relationships'
  | 'goals'
  | 'other';

export interface Memory {
  id: string;
  userId: string;
  content: string;
  category: MemoryCategory;
  source: 'user' | 'assistant';
  status: MemoryStatus;
  sensitive: boolean;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
}

export type RepeatRule = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';
export type ReminderStatus = 'pending' | 'done' | 'cancelled';
export type ReminderSource = 'voice' | 'text' | 'ui';

export interface Reminder {
  id: string;
  userId: string;
  title: string;
  note: string | null;
  dueAt: number;
  repeat: RepeatRule;
  status: ReminderStatus;
  notifiedAt: number | null;
  seenAt: number | null;
  source: ReminderSource;
  conversationId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  titleCustom: boolean;
  lastMessagePreview: string | null;
  messageCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ClientAction {
  type: 'flashlight' | 'alarm' | 'open_app' | 'notification' | 'stop_speaking';
  on?: boolean;
  hour?: number;
  minute?: number;
  label?: string;
  name?: string;
  title?: string;
  body?: string;
}

export interface MemoryProposal {
  id: string;
  content: string;
  category: MemoryCategory;
  sensitive: boolean;
}

export interface ToolResultSummary {
  tool: string;
  ok: boolean;
  summary: string;
}

export interface MessageMeta {
  provider?: string;
  providerLabel?: string;
  mode?: 'voice' | 'text';
  latencyMs?: number;
  actions?: ClientAction[];
  toolResults?: ToolResultSummary[];
  memoryProposal?: MemoryProposal | null;
  fallbackFrom?: string;
  offline?: boolean;
}

export interface Message {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  meta: MessageMeta;
  createdAt: number;
}

export interface DeviceCapabilities {
  platform: 'web' | 'android' | 'ios' | 'unknown';
  flashlight: boolean;
  alarm: boolean;
  openApp: boolean;
  notifications: boolean;
  microphone: boolean;
}

export interface ProviderInfo {
  id: string;
  label: string;
  description: string;
  model: string;
  endpoint: string;
  cloud: boolean;
  requiresKey: boolean;
  needsConsent: boolean;
  keySource: 'none' | 'env' | 'user' | 'missing';
  configured: boolean;
}

export interface AiStatus {
  mode: AiMode;
  cloudConsent: boolean;
  active: string;
  activeLabel: string;
  activeModel: string | null;
  cloudPendingConsent: boolean;
  providers: ProviderInfo[];
}

export interface ChatResponse {
  conversationId: string;
  saved: boolean;
  userMessage: Message;
  assistantMessage: Message;
  reply: {
    provider: string;
    providerLabel: string;
    offline: boolean;
    fallbackFrom?: string;
    latencyMs: number;
  };
}
