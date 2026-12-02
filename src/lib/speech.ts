import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech';
import { speakableText } from './format';
import { getApiBase, getToken } from './api';
import { isNeuralVoice, neuralVoiceId } from './voices';

// ── Shared types ─────────────────────────────────────────────────────────────

export interface SttHandlers {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onStateChange: (listening: boolean) => void;
  onError: (message: string) => void;
  /** Voice activity, 0..1. Only the web implementation can measure it. */
  onLevel?: (level: number) => void;
}

export interface SttSession {
  /** Ends the session; the transcript collected so far is delivered as final. */
  stop: () => void;
  /** Ends the session and discards the transcript. */
  abort: () => void;
}

export interface VoiceOption {
  id: string;
  label: string;
  lang: string;
  local: boolean;
  /** Position in the native voice list (Android only). */
  index?: number;
}

export interface SpeakOptions {
  text: string;
  rate: number;
  pitch: number;
  voiceURI?: string;
  onStart?: () => void;
  onWord?: (charIndex: number) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

const ARABIC_CANDIDATES = ['ar-PS', 'ar-JO', 'ar-LB', 'ar-SY', 'ar-SA', 'ar-EG', 'ar'];

// ── Speech recognition ───────────────────────────────────────────────────────

type WebRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function webRecognitionCtor(): (new () => WebRecognition) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => WebRecognition) | null;
}

export function sttSupported(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return !!webRecognitionCtor();
}

let cachedSttLanguages: string[] | null = null;

export async function resolveSttLanguage(preferred: string): Promise<string> {
  if (preferred && preferred !== 'auto') return preferred;
  if (!Capacitor.isNativePlatform()) return 'ar-JO';
  try {
    if (!cachedSttLanguages) {
      const { languages } = await SpeechRecognition.getSupportedLanguages();
      cachedSttLanguages = languages ?? [];
    }
    const lower = cachedSttLanguages.map((l) => l.toLowerCase());
    for (const candidate of ARABIC_CANDIDATES) {
      if (lower.includes(candidate.toLowerCase())) return candidate;
    }
    const anyArabic = cachedSttLanguages.find((l) => l.toLowerCase().startsWith('ar'));
    return anyArabic ?? 'ar-JO';
  } catch {
    return 'ar-JO';
  }
}

async function startNativeStt(language: string, handlers: SttHandlers): Promise<SttSession> {
  const { available } = await SpeechRecognition.available();
  if (!available) throw new Error('التعرف على الصوت مش متاح على هاد الجهاز.');

  const perm = await SpeechRecognition.checkPermissions();
  if (perm.speechRecognition !== 'granted') {
    const requested = await SpeechRecognition.requestPermissions();
    if (requested.speechRecognition !== 'granted') {
      throw new Error('لازم تسمح بالمايكروفون عشان أقدر أسمعك.');
    }
  }

  let lastText = '';
  let finished = false;
  let cancelled = false;

  const finish = (text: string) => {
    if (finished) return;
    finished = true;
    void SpeechRecognition.removeAllListeners();
    handlers.onStateChange(false);
    if (!cancelled) handlers.onFinal(text.trim());
  };

  await SpeechRecognition.addListener('partialResults', (data) => {
    const text = data.matches?.[0] ?? '';
    if (text) {
      lastText = text;
      handlers.onPartial(text);
    }
  });
  await SpeechRecognition.addListener('listeningState', ({ status }) => {
    if (status === 'started') {
      handlers.onStateChange(true);
    } else {
      finish(lastText);
    }
  });

  const session: SttSession = {
    stop: () => {
      void SpeechRecognition.stop().catch(() => finish(lastText));
    },
    abort: () => {
      cancelled = true;
      void SpeechRecognition.stop().catch(() => undefined);
      finish('');
    },
  };

  try {
    const result = await SpeechRecognition.start({
      language,
      maxResults: 1,
      partialResults: true,
      popup: false,
    });
    const match = result?.matches?.[0];
    if (match) lastText = match;
    finish(lastText);
  } catch (err) {
    if (!finished) {
      void SpeechRecognition.removeAllListeners();
      handlers.onStateChange(false);
      throw err instanceof Error ? err : new Error(String(err));
    }
  }
  return session;
}

function startWebStt(language: string, handlers: SttHandlers): SttSession {
  const Ctor = webRecognitionCtor();
  if (!Ctor) throw new Error('المتصفح هاد مش بدعم التعرف على الصوت. جرب Chrome.');

  const recognition = new Ctor();
  recognition.lang = language;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalText = '';
  let stopped = false;
  let aborted = false;
  let emptyRestarts = 0;
  let levelCleanup: (() => void) | null = null;

  const emit = () => handlers.onPartial(`${finalText} ${''}`.trim());

  recognition.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    if (finalText || interim) emptyRestarts = 0;
    handlers.onPartial(`${finalText}${interim}`.trim());
  };

  recognition.onerror = (event: any) => {
    const code = event?.error;
    if (code === 'no-speech' || code === 'aborted') return;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      stopped = true;
      handlers.onError('لازم تسمح بالمايكروفون للمتصفح.');
      return;
    }
    if (code === 'network') {
      stopped = true;
      handlers.onError('التعرف على الصوت محتاج إنترنت.');
    }
  };

  recognition.onend = () => {
    if (!stopped && !aborted && emptyRestarts < 4 && finalText.trim() === '') {
      emptyRestarts += 1;
      try {
        recognition.start();
        return;
      } catch {
        /* fall through to finish */
      }
    }
    levelCleanup?.();
    levelCleanup = null;
    handlers.onStateChange(false);
    if (!aborted) handlers.onFinal(finalText.trim());
  };

  recognition.start();
  handlers.onStateChange(true);
  emit();

  // Optional microphone level meter so the orb can react to the user's voice.
  if (navigator.mediaDevices?.getUserMedia) {
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const buffer = new Uint8Array(analyser.frequencyBinCount);
        let timer = 0;
        const tick = () => {
          analyser.getByteFrequencyData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i += 1) sum += buffer[i];
          const level = Math.min(1, sum / buffer.length / 90);
          handlers.onLevel?.(level);
          timer = window.setTimeout(tick, 70);
        };
        tick();
        levelCleanup = () => {
          window.clearTimeout(timer);
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close();
        };
        if (stopped || aborted) levelCleanup();
      } catch {
        /* the meter is optional */
      }
    })();
  }

  return {
    stop: () => {
      stopped = true;
      try {
        recognition.stop();
      } catch {
        handlers.onStateChange(false);
      }
    },
    abort: () => {
      aborted = true;
      stopped = true;
      try {
        recognition.abort();
      } catch {
        /* ignore */
      }
      levelCleanup?.();
      handlers.onStateChange(false);
    },
  };
}

export async function startStt(preferredLanguage: string, handlers: SttHandlers): Promise<SttSession> {
  const language = await resolveSttLanguage(preferredLanguage);
  if (Capacitor.isNativePlatform()) return startNativeStt(language, handlers);
  return startWebStt(language, handlers);
}

// ── Text to speech ───────────────────────────────────────────────────────────

let cachedVoices: VoiceOption[] | null = null;
let cachedTtsLanguages: string[] | null = null;
let currentWordHandler: ((charIndex: number) => void) | null = null;
let rangeListenerReady: Promise<void> | null = null;
let speakToken = 0;
let neuralAudio: HTMLAudioElement | null = null;
let neuralUrl: string | null = null;

export function ttsSupported(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function ensureRangeListener(): Promise<void> {
  if (!rangeListenerReady) {
    rangeListenerReady = TextToSpeech.addListener('onRangeStart', (info) => {
      currentWordHandler?.(info.start);
    })
      .then(() => undefined)
      .catch(() => undefined);
  }
  return rangeListenerReady;
}

export async function listArabicVoices(): Promise<VoiceOption[]> {
  if (cachedVoices) return cachedVoices;
  try {
    if (Capacitor.isNativePlatform()) {
      const { voices } = await TextToSpeech.getSupportedVoices();
      cachedVoices = voices
        .map((v, index) => ({ id: v.voiceURI || String(index), label: v.name || v.voiceURI, lang: v.lang, local: v.localService, index }))
        .filter((v) => v.lang.toLowerCase().startsWith('ar'));
      return cachedVoices;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const all = window.speechSynthesis.getVoices();
      cachedVoices = all
        .filter((v) => v.lang.toLowerCase().startsWith('ar'))
        .map((v) => ({ id: v.voiceURI, label: v.name, lang: v.lang, local: v.localService }));
      return cachedVoices;
    }
  } catch {
    /* fall through */
  }
  cachedVoices = [];
  return cachedVoices;
}

export async function resolveTtsLanguage(): Promise<{ lang: string | null; label: string }> {
  if (!Capacitor.isNativePlatform()) return { lang: 'ar-JO', label: 'العربية' };
  try {
    if (!cachedTtsLanguages) {
      const { languages } = await TextToSpeech.getSupportedLanguages();
      cachedTtsLanguages = languages ?? [];
    }
    const lower = cachedTtsLanguages.map((l) => l.toLowerCase());
    for (const candidate of ARABIC_CANDIDATES) {
      if (lower.includes(candidate.toLowerCase())) {
        return { lang: candidate, label: candidate === 'ar-PS' ? 'العربية (فلسطين)' : `العربية (${candidate.split('-')[1] ?? ''})` };
      }
    }
    const anyArabic = cachedTtsLanguages.find((l) => l.toLowerCase().startsWith('ar'));
    if (anyArabic) return { lang: anyArabic, label: `العربية (${anyArabic})` };
  } catch {
    /* fall through */
  }
  return { lang: null, label: 'ما في صوت عربي' };
}

async function speakNative(options: SpeakOptions, text: string): Promise<void> {
  const token = speakToken;
  const { lang } = await resolveTtsLanguage();
  if (!lang) throw new Error('ما في صوت عربي على الجهاز. نزّل حزمة الصوت العربي من إعدادات Google Speech.');

  await ensureRangeListener();
  currentWordHandler = (index) => {
    if (token === speakToken) options.onWord?.(index);
  };

  let voiceIndex = -1;
  if (options.voiceURI) {
    const voices = await listArabicVoices();
    const found = voices.find((v) => v.id === options.voiceURI);
    if (found && typeof (found as { index?: number }).index === 'number') {
      voiceIndex = (found as { index: number }).index;
    }
  }

  options.onStart?.();
  const safetyMs = Math.ceil((text.length * 260) / Math.max(0.5, options.rate)) + 15_000;
  let timer = 0;
  const done = () => {
    window.clearTimeout(timer);
    if (token === speakToken) options.onEnd?.();
  };
  timer = window.setTimeout(done, safetyMs);

  try {
    await TextToSpeech.speak({
      text,
      lang,
      rate: options.rate,
      pitch: options.pitch,
      volume: 1,
      voice: voiceIndex >= 0 ? voiceIndex : undefined,
      queueStrategy: QueueStrategy.Flush,
    });
  } finally {
    currentWordHandler = null;
  }
  done();
}

function chunkForSpeech(text: string): string[] {
  const sentences = text.split(/(?<=[.!؟?،\n])\s+/).map((s) => s.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if ((current + ' ' + sentence).trim().length > 170 && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = `${current} ${sentence}`.trim();
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [text];
}

async function speakWeb(options: SpeakOptions, text: string): Promise<void> {
  const synth = window.speechSynthesis;
  const token = speakToken;
  const voices = await listArabicVoices();
  const voice = voices.find((v) => v.id === options.voiceURI);
  const lang = voice?.lang ?? 'ar-JO';

  options.onStart?.();
  for (const chunk of chunkForSpeech(text)) {
    if (token !== speakToken) return;
    await new Promise<void>((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = lang;
      utterance.rate = options.rate;
      utterance.pitch = options.pitch;
      if (voice) utterance.voice = synth.getVoices().find((v) => v.voiceURI === voice.id) ?? null;
      utterance.onboundary = (event) => {
        if (token === speakToken) options.onWord?.(event.charIndex);
      };
      utterance.onend = () => resolve();
      utterance.onerror = (event) => {
        if (event.error === 'interrupted' || event.error === 'canceled') resolve();
        else reject(new Error('ما قدرت أحكي. تأكد من وجود صوت عربي على جهازك.'));
      };
      synth.speak(utterance);
    });
  }
  if (token === speakToken) options.onEnd?.();
}


async function speakNeural(options: SpeakOptions, text: string): Promise<void> {
  const token = speakToken;
  const res = await fetch(`${getApiBase()}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
    body: JSON.stringify({ text, voice: neuralVoiceId(options.voiceURI), rate: options.rate, pitch: options.pitch }),
  });
  if (!res.ok) throw new Error('neural_tts_failed');
  const blob = await res.blob();
  if (token !== speakToken) return;
  if (neuralUrl) URL.revokeObjectURL(neuralUrl);
  neuralUrl = URL.createObjectURL(blob);
  const audio = new Audio(neuralUrl);
  neuralAudio = audio;
  audio.playbackRate = 1;
  options.onStart?.();
  audio.ontimeupdate = () => { if (audio.duration > 0) options.onWord?.(Math.floor((audio.currentTime / audio.duration) * text.length)); };
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => resolve();
    audio.onpause = () => resolve();
    audio.onerror = () => reject(new Error('audio_playback_failed'));
    void audio.play().catch(reject);
  });
  if (token === speakToken) options.onEnd?.();
}

/** Speaks `options.text`. Resolves when speech ends or is stopped. */
export async function speak(options: SpeakOptions): Promise<void> {
  const text = speakableText(options.text);
  if (!text) {
    options.onEnd?.();
    return;
  }
  speakToken += 1;
  const token = speakToken;
  try {
    if (isNeuralVoice(options.voiceURI)) {
      try { await speakNeural(options, text); return; }
      catch { if (token !== speakToken) return; /* fall back to the device voice */ }
    }
    if (Capacitor.isNativePlatform()) await speakNative(options, text);
    else await speakWeb(options, text);
  } catch (err) {
    if (token !== speakToken) return;
    const message = err instanceof Error ? err.message : String(err);
    options.onError?.(message);
    options.onEnd?.();
  }
}

/** Interrupts CYRUS mid-sentence. Safe to call when nothing is playing. */
export async function stopSpeaking(): Promise<void> {
  speakToken += 1;
  try { neuralAudio?.pause(); neuralAudio = null; } catch { /* ignore */ }
  currentWordHandler = null;
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    /* nothing to stop */
  }
}
