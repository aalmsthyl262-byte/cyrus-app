export type ProviderId = 'pollinations' | 'ollama' | 'gemini' | 'groq' | 'openai';

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ProviderReply {
  text: string | null;
  toolCalls: ToolCall[];
}

export interface ProviderChatOptions {
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
}

export interface LlmProvider {
  id: ProviderId;
  label: string;
  model: string;
  chat(turns: ChatTurn[], tools: ToolSpec[], options?: ProviderChatOptions): Promise<ProviderReply>;
}

export class ProviderError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
  }
}
