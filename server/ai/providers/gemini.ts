import { ProviderError, type ChatTurn, type LlmProvider, type ProviderChatOptions, type ProviderReply, type ToolCall, type ToolSpec } from '../types.js';

interface GeminiPart {
  text?: string;
  functionCall?: { name?: string; args?: Record<string, unknown> };
  functionResponse?: { name?: string; response?: Record<string, unknown> };
}

/** Gemini accepts a subset of JSON Schema; drop the keywords it rejects. */
function toGeminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'additionalProperties' || key === '$schema' || key === 'default') continue;
    if (key === 'properties' && value && typeof value === 'object') {
      const props: Record<string, unknown> = {};
      for (const [name, prop] of Object.entries(value as Record<string, unknown>)) {
        props[name] = prop && typeof prop === 'object' ? toGeminiSchema(prop as Record<string, unknown>) : prop;
      }
      out.properties = props;
    } else if (key === 'items' && value && typeof value === 'object') {
      out.items = toGeminiSchema(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export class GeminiProvider implements LlmProvider {
  id = 'gemini' as const;
  label = 'Google Gemini';

  constructor(
    private apiKey: string,
    public model: string,
  ) {}

  async chat(turns: ChatTurn[], tools: ToolSpec[], options: ProviderChatOptions = {}): Promise<ProviderReply> {
    const system = turns
      .filter((turn) => turn.role === 'system')
      .map((turn) => turn.content)
      .join('\n\n');

    const contents: Array<{ role: 'user' | 'model'; parts: GeminiPart[] }> = [];
    for (const turn of turns) {
      if (turn.role === 'system') continue;
      if (turn.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: turn.content }] });
      } else if (turn.role === 'assistant') {
        const parts: GeminiPart[] = [];
        if (turn.content) parts.push({ text: turn.content });
        for (const call of turn.toolCalls ?? []) {
          parts.push({ functionCall: { name: call.name, args: call.arguments ?? {} } });
        }
        if (parts.length) contents.push({ role: 'model', parts });
      } else if (turn.role === 'tool') {
        let response: Record<string, unknown> = { result: turn.content };
        try {
          const parsed = JSON.parse(turn.content);
          if (parsed && typeof parsed === 'object') response = parsed as Record<string, unknown>;
        } catch {
          /* keep the raw string */
        }
        contents.push({ role: 'user', parts: [{ functionResponse: { name: turn.name, response } }] });
      }
    }

    const body: Record<string, unknown> = {
      contents,
      generationConfig: { temperature: options.temperature ?? 0.7 },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (tools.length) {
      body.tools = [
        {
          functionDeclarations: tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parameters: toGeminiSchema(tool.parameters),
          })),
        },
      ];
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify(body),
        signal: options.signal,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ProviderError(`تعذر الاتصال بـ Gemini: ${message}`);
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new ProviderError(`Gemini رجّع خطأ (${res.status}): ${detail}`, res.status);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
    };
    const parts = json.candidates?.[0]?.content?.parts ?? [];
    if (!parts.length) throw new ProviderError('Gemini ما رجّع جواب');
    const text = parts
      .map((part) => part.text ?? '')
      .join('')
      .trim();
    const toolCalls: ToolCall[] = parts
      .filter((part) => part.functionCall?.name)
      .map((part, index) => ({
        id: `gemini-${index}`,
        name: part.functionCall!.name!,
        arguments: part.functionCall!.args ?? {},
      }));
    return { text: text || null, toolCalls };
  }
}
