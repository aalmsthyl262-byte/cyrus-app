const KEY_KEY = 'cyrus.geminiKey';
const MODE_KEY = 'cyrus.connectionMode';
const MODEL_KEY = 'cyrus.geminiModel';
export type ConnectionMode = 'server' | 'direct-gemini';
export function getConnectionMode(): ConnectionMode { try { return localStorage.getItem(MODE_KEY) === 'direct-gemini' ? 'direct-gemini' : 'server'; } catch { return 'server'; } }
export function setConnectionMode(m: ConnectionMode): void { try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ } }
export function getGeminiKey(): string { try { return localStorage.getItem(KEY_KEY) || ''; } catch { return ''; } }
export function setGeminiKey(k: string): void { try { if (k.trim()) localStorage.setItem(KEY_KEY, k.trim()); else localStorage.removeItem(KEY_KEY); } catch { /* ignore */ } }
export function getGeminiModel(): string { try { return localStorage.getItem(MODEL_KEY) || 'gemini-2.5-flash'; } catch { return 'gemini-2.5-flash'; } }
export function setGeminiModel(m: string): void { try { localStorage.setItem(MODEL_KEY, m.trim() || 'gemini-2.5-flash'); } catch { /* ignore */ } }

export async function directGeminiChat(message: string, assistantName = 'CYRUS'): Promise<string> {
  const key = getGeminiKey();
  if (!key) throw new Error('حط مفتاح Gemini API من الإعدادات أولًا عشان يشتغل الوضع المباشر.');
  const model = getGeminiModel();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `You are ${assistantName}, a helpful Arabic personal assistant. Reply in Palestinian Levantine Arabic unless asked otherwise. Be concise and warm.` }] },
      contents: [{ role: 'user', parts: [{ text: message }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 800 },
    }),
  });
  const data = await res.json().catch(() => null) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } } | null;
  if (!res.ok) throw new Error(data?.error?.message || 'Gemini ما رد. تأكد من المفتاح والإنترنت.');
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini رد فاضي. جرب كمان مرة.');
  return text;
}
export async function testGemini(): Promise<string> { return directGeminiChat('قول: تمام، أنا جاهز'); }
