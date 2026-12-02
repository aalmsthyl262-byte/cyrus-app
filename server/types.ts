// ── Users ────────────────────────────────────────────────────────────────────
export interface User {
  id: string;
  email: string;
  name: string;
  timezone: string;
  createdAt: number;
  updatedAt: number;
}

export interface UserRow extends User {
  passwordHash: string;
}

// ── Settings ─────────────────────────────────────────────────────────────────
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
  apiKeyEnc: string;
  models: {
    pollinations: string;
    ollama: string;
    gemini: string;
    groq: string;
    openai: string;
  };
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

// ── Memories ─────────────────────────────────────────────────────────────────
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

// ── Reminders ────────────────────────────────────────────────────────────────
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

// ── Conversations & messages ─────────────────────────────────────────────────
export interface ConversationState {
  /** Offline-engine follow-up state (e.g. waiting for a reminder time). */
  pending?: PendingFollowUp | null;
  /** Recently used reply variants so the engine does not repeat itself. */
  lastVariants?: Record<string, number>;
  /** Ids shown in the last "list" answer, so that "الأول" / "التاني" resolve. */
  lastListedReminders?: string[];
  lastListedMemories?: string[];
  /** The cloud-AI hint is only offered once per conversation. */
  cloudHintShown?: boolean;
}

export type PendingFollowUp =
  | { kind: 'await_reminder_time'; title: string; source: ReminderSource }
  | { kind: 'await_reminder_title'; dueAt: number; source: ReminderSource }
  | { kind: 'await_memory_confirm'; memoryId: string }
  | { kind: 'await_forget_all' };

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  titleCustom: boolean;
  lastMessagePreview: string | null;
  messageCount: number;
  state: ConversationState;
  createdAt: number;
  updatedAt: number;
}

export type MessageRole = 'user' | 'assistant' | 'system';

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

export interface ToolResultSummary {
  tool: string;
  ok: boolean;
  summary: string;
}

export interface Message {
  id: string;
  conversationId: string;
  userId: string;
  role: MessageRole;
  content: string;
  meta: MessageMeta;
  createdAt: number;
}
