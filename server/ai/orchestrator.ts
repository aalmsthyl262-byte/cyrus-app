import type {
  ClientAction,
  ConversationState,
  Memory,
  MemoryProposal,
  Message,
  Reminder,
  ReminderSource,
  Settings,
  ToolResultSummary,
  User,
} from '../types.js';
import { runOffline, type DeviceCapabilities } from './offline/engine.js';
import { buildSystemPrompt } from './prompt.js';
import { cloudProviderPendingConsent, resolveProvider } from './providers/index.js';
import { executeTool, TOOL_SPECS, type ToolContext } from './tools.js';
import { ProviderError, type ChatTurn, type LlmProvider } from './types.js';

const PROVIDER_TIMEOUT_MS = 45_000;
const MAX_TOOL_ROUNDS = 4;
const HISTORY_LIMIT = 14;

export interface AssistantRequest {
  user: User;
  settings: Settings;
  conversationId: string;
  text: string;
  source: ReminderSource;
  history: Message[];
  memories: Memory[];
  reminders: Reminder[];
  state: ConversationState;
  capabilities: DeviceCapabilities;
  nowMs: number;
}

export interface AssistantReply {
  text: string;
  provider: string;
  providerLabel: string;
  offline: boolean;
  fallbackFrom?: string;
  actions: ClientAction[];
  toolResults: ToolResultSummary[];
  memoryProposal: MemoryProposal | null;
  state: ConversationState;
  latencyMs: number;
}

interface EngineResult {
  text: string;
  actions: ClientAction[];
  toolResults: ToolResultSummary[];
  memoryProposal: MemoryProposal | null;
  state: ConversationState;
}

function runOfflineEngine(req: AssistantRequest): EngineResult {
  const out = runOffline({
    text: req.text,
    user: req.user,
    settings: req.settings,
    memories: req.memories,
    reminders: req.reminders,
    history: req.history,
    state: req.state,
    nowMs: req.nowMs,
    source: req.source,
    conversationId: req.conversationId,
    capabilities: req.capabilities,
    cloudAvailable: cloudProviderPendingConsent(req.settings),
  });
  return {
    text: out.text,
    actions: out.actions,
    toolResults: out.toolResults,
    memoryProposal: out.memoryProposal,
    state: out.state,
  };
}

async function runProvider(req: AssistantRequest, provider: LlmProvider): Promise<EngineResult> {
  const ctx: ToolContext = {
    user: req.user,
    timezone: req.user.timezone,
    nowMs: req.nowMs,
    conversationId: req.conversationId,
    source: req.source,
    capabilities: req.capabilities,
    memories: req.memories,
    reminders: req.reminders,
    actions: [],
    toolResults: [],
    memoryProposal: null,
  };

  const turns: ChatTurn[] = [
    {
      role: 'system',
      content: buildSystemPrompt({
        user: req.user,
        settings: req.settings,
        memories: req.memories,
        capabilities: req.capabilities,
        nowMs: req.nowMs,
      }),
    },
  ];
  for (const message of req.history.slice(-HISTORY_LIMIT)) {
    if (message.role === 'user' || message.role === 'assistant') {
      turns.push({ role: message.role, content: message.content });
    }
  }
  turns.push({ role: 'user', content: req.text });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    let finalText: string | null = null;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const reply = await provider.chat(turns, TOOL_SPECS, {
        signal: controller.signal,
        temperature: req.settings.ai.temperature,
      });
      if (!reply.toolCalls.length) {
        finalText = reply.text;
        break;
      }
      turns.push({ role: 'assistant', content: reply.text ?? '', toolCalls: reply.toolCalls });
      for (const call of reply.toolCalls) {
        let result: Record<string, unknown>;
        try {
          result = await executeTool(call.name, call.arguments ?? {}, ctx);
        } catch (err) {
          result = { ok: false, error: 'tool_failed', message: err instanceof Error ? err.message : String(err) };
        }
        turns.push({ role: 'tool', toolCallId: call.id, name: call.name, content: JSON.stringify(result) });
      }
    }
    if (finalText === null) {
      // The model kept calling tools; ask once more for a plain answer.
      const reply = await provider.chat(turns, [], {
        signal: controller.signal,
        temperature: req.settings.ai.temperature,
      });
      finalText = reply.text;
    }
    const text = (finalText ?? '').trim();
    if (!text) throw new ProviderError('المزود رجّع رد فاضي');
    return {
      text,
      actions: ctx.actions,
      toolResults: ctx.toolResults,
      memoryProposal: ctx.memoryProposal,
      state: req.state,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Produces the assistant's reply. A configured, consented LLM provider is used
 * when available; on any failure the built-in offline engine answers instead
 * and the reply is marked so the UI can be transparent about it.
 */
export async function generateReply(req: AssistantRequest): Promise<AssistantReply> {
  const started = Date.now();
  const resolved = resolveProvider(req.settings);

  if (resolved) {
    try {
      const result = await runProvider(req, resolved.provider);
      return {
        ...result,
        provider: resolved.provider.id,
        providerLabel: resolved.provider.label,
        offline: false,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[ai] ${resolved.provider.id} failed, using the offline engine: ${message}`);
      const offline = runOfflineEngine(req);
      return {
        ...offline,
        provider: 'offline',
        providerLabel: 'المحرك المحلي',
        offline: true,
        fallbackFrom: resolved.provider.label,
        latencyMs: Date.now() - started,
      };
    }
  }

  return {
    ...runOfflineEngine(req),
    provider: 'offline',
    providerLabel: 'المحرك المحلي',
    offline: true,
    latencyMs: Date.now() - started,
  };
}
