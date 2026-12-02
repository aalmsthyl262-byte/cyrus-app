import { ProviderError, type ChatTurn, type LlmProvider, type ProviderChatOptions, type ProviderId, type ProviderReply, type ToolCall, type ToolSpec } from '../types.js';

interface OpenAiToolCall {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
}

interface OpenAiMessage {
  role: string;
  content?: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

/** Converts our neutral turn format to the OpenAI chat-completions shape. */
export function toOpenAiMessage(turn: ChatTurn): OpenAiMessage {
  if (turn.role === 'tool') {
    return { role: 'tool', tool_call_id: turn.toolCallId ?? '', content: turn.content };
  }
  if (turn.role === 'assistant' && turn.toolCalls?.length) {
    return {
      role: 'assistant',
      content: turn.content || null,
      tool_calls: turn.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
      })),
    };
  }
  return { role: turn.role, content: turn.content };
}

export function parseOpenAiToolCalls(calls: OpenAiToolCall[] | undefined): ToolCall[] {
  if (!Array.isArray(calls)) return [];
  return calls
    .filter((call) => call?.function?.name)
    .map((call, index) => {
      let args: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(call.function?.arguments || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
      } catch {
        args = {};
      }
      return { id: call.id || `call-${index}`, name: call.function!.name!, arguments: args };
    });
}

/**
 * Works with every OpenAI-compatible `/chat/completions` endpoint: Groq,
 * OpenAI, OpenRouter, Ollama (`/v1`), LM Studio, and the free keyless
 * Pollinations endpoint.
 */
export class OpenAICompatibleProvider implements LlmProvider {
  constructor(
    public id: ProviderId,
    public label: string,
    private baseUrl: string,
    private apiKey: string,
    public model: string,
  ) {}

  async chat(turns: ChatTurn[], tools: ToolSpec[], options: ProviderChatOptions = {}): Promise<ProviderReply> {
    const body: Record<string, unknown> = {
      model: this.model,
      messages: turns.map(toOpenAiMessage),
      temperature: options.temperature ?? 0.7,
      stream: false,
    };
    if (options.maxTokens) body.max_tokens = options.maxTokens;
    if (tools.length) {
      body.tools = tools.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
      body.tool_choice = 'auto';
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: options.signal,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ProviderError(`تعذر الاتصال بمزود الذكاء الاصطناعي: ${message}`);
    }

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new ProviderError(`مزود الذكاء الاصطناعي رجّع خطأ (${res.status}): ${detail}`, res.status);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null; tool_calls?: OpenAiToolCall[] } }>;
    };
    const message = json.choices?.[0]?.message;
    if (!message) throw new ProviderError('مزود الذكاء الاصطناعي ما رجّع جواب');
    return {
      text: typeof message.content === 'string' && message.content.trim() ? message.content : null,
      toolCalls: parseOpenAiToolCalls(message.tool_calls),
    };
  }
}
