import { useEffect, useState } from 'react';
import { Bot, Cloud, KeyRound, Mic, Save, ShieldCheck, Trash2, Volume2 } from 'lucide-react';
import { Card, SectionTitle, Slider, Toggle, btnDanger, btnGhost, btnPrimary, inputCls, Spinner } from '../components/ui/primitives';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import type { AiMode, AiStatus, AssistantStyle } from '../lib/types';
import { browserTimezone } from '../lib/format';
import { getApiBase, setApiBase } from '../lib/api';
import { listArabicVoices, resolveTtsLanguage, speak, stopSpeaking, type VoiceOption } from '../lib/speech';
import { ACCENT_THEMES } from '../lib/theme';
import { NEURAL_PREFIX, NEURAL_VOICES } from '../lib/voices';
import { getConnectionMode, getGeminiKey, getGeminiModel, setConnectionMode, setGeminiKey, setGeminiModel, testGemini, type ConnectionMode } from '../lib/directAi';
import { CyrusWake, setWakeEnabled, startWakeWord, stopWakeWord, wakeEnabled } from '../lib/wake';
import { isAndroid } from '../lib/device';

const styles: { id: AssistantStyle; label: string; hint: string }[] = [
  { id: 'friendly', label: 'ودود', hint: 'دافي وقريب' },
  { id: 'practical', label: 'عملي', hint: 'مباشر ومختصر' },
  { id: 'witty', label: 'ظريف', hint: 'خفيف دم' },
  { id: 'formal', label: 'رسمي', hint: 'مهذب ورسمي' },
];
const aiModes: { id: AiMode; label: string }[] = [
  { id: 'auto', label: 'تلقائي (الأفضل المتاح)' }, { id: 'offline', label: 'أوفلاين فقط (خصوصية كاملة)' },
  { id: 'pollinations', label: 'Pollinations (سحابي مجاني)' }, { id: 'ollama', label: 'Ollama (محلي عندك)' },
  { id: 'gemini', label: 'Gemini' }, { id: 'groq', label: 'Groq' }, { id: 'openai', label: 'OpenAI' },
];
const zones = ['Asia/Gaza', 'Asia/Jerusalem', 'Asia/Hebron', 'Asia/Amman', 'Asia/Beirut', 'Asia/Damascus', 'Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'UTC'];

export default function SettingsPage() {
  const { user, settings, updateSettings, updateProfile, toast, accent, setAccent } = useApp();
  const [saving, setSaving] = useState('');
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [ttsLang, setTtsLang] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [serverUrl, setServerUrl] = useState(getApiBase());
  const [name, setName] = useState('');
  const [tz, setTz] = useState(browserTimezone());
  const [curPw, setCurPw] = useState(''); const [newPw, setNewPw] = useState('');
  const [connMode, setConnMode] = useState<ConnectionMode>(() => getConnectionMode());
  const [gemKey, setGemKey] = useState(() => getGeminiKey());
  const [gemModel, setGemModel] = useState(() => getGeminiModel());
  const [wake, setWake] = useState(() => wakeEnabled());

  useEffect(() => { if (user) { setName(user.name); setTz(user.timezone); } }, [user]);
  useEffect(() => { api.aiStatus().then(setAiStatus).catch(() => {}); listArabicVoices().then(setVoices).catch(() => {}); resolveTtsLanguage().then((r) => setTtsLang(r.label)).catch(() => {}); }, [settings?.ai.mode, settings?.ai.cloudConsent]);

  if (!settings || !user) return <div className="grid place-items-center py-20 text-cyan-200"><Spinner /></div>;

  const patch = async (key: string, body: Record<string, unknown>, label = 'انحفظ') => {
    setSaving(key);
    try { await updateSettings(body); toast(label, 'تم تحديث الإعدادات', 'success'); }
    catch (e) { toast('ما انحفظ', e instanceof Error ? e.message : '', 'error'); }
    finally { setSaving(''); }
  };

  return (
    <div className="space-y-4">
      <div><h1 className="font-display text-2xl font-bold text-white sm:text-3xl">الإعدادات</h1><p className="mt-1 text-sm text-slate-400">شخصية {settings.assistantName}، صوته، ذكاءه، وخصوصيتك — كله بإيدك.</p></div>

      <Card>
        <SectionTitle hint="الاسم والمنطقة الزمنية بيأثروا على التذكيرات والتواريخ.">حسابك</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك" className={inputCls} />
          <select value={tz} onChange={(e) => setTz(e.target.value)} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-3 text-sm text-slate-100">{[...new Set([tz, ...zones])].map((z) => <option key={z} value={z}>{z}</option>)}</select>
        </div>
        <p dir="ltr" className="mt-2 text-left text-xs text-slate-500">{user.email}</p>
        <button disabled={saving === 'profile'} onClick={async () => { setSaving('profile'); try { await updateProfile({ name: name.trim(), timezone: tz }); toast('انحفظ حسابك', '', 'success'); } catch (e) { toast('ما انحفظ', e instanceof Error ? e.message : '', 'error'); } finally { setSaving(''); } }} className={`${btnPrimary} mt-3`}>{saving === 'profile' ? <Spinner /> : <Save size={16} />} احفظ الحساب</button>
        <div className="mt-5 grid gap-2 border-t border-white/10 pt-4 sm:grid-cols-2">
          <input type="password" dir="ltr" value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="Current password" className={`${inputCls} text-left`} />
          <input type="password" dir="ltr" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="New password (8+)" className={`${inputCls} text-left`} />
        </div>
        <button disabled={!curPw || newPw.length < 8 || saving === 'pw'} onClick={async () => { setSaving('pw'); try { await api.changePassword(curPw, newPw); setCurPw(''); setNewPw(''); toast('اتغيرت كلمة المرور', '', 'success'); } catch (e) { toast('ما اتغيرت', e instanceof Error ? e.message : '', 'error'); } finally { setSaving(''); } }} className={`${btnGhost} mt-3`}><KeyRound size={16} /> غيّر كلمة المرور</button>
      </Card>

      <Card>
        <SectionTitle hint="بيغيّر لون التوهج والكرة والموجات السائلة بكل التطبيق فورًا.">لون التوهج والمظهر</SectionTitle>
        <div className="flex flex-wrap gap-3">
          {ACCENT_THEMES.map((t) => (
            <button key={t.id} onClick={() => setAccent(t.id)} aria-pressed={accent === t.id} className={`flex items-center gap-2 rounded-full border px-3 py-2 text-sm transition ${accent === t.id ? 'border-white/60 bg-white/10 text-white' : 'border-white/10 bg-white/5 text-slate-300'}`}>
              <span className="h-5 w-5 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, #fff, ${t.accent} 45%, ${t.accent2})`, boxShadow: `0 0 14px ${t.accent}` }} />
              {t.label}
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-4 rounded-3xl bg-black p-4">
          <img src="/cyrus-icon.png" alt="CYRUS" className="h-16 w-16 rounded-2xl object-cover" />
          <p className="text-sm leading-6 text-slate-300">الخلفية سوداء نقية <span dir="ltr">#000000</span> مع موجات طاقة سائلة بنفس لون التوهج المختار.</p>
        </div>
      </Card>

      <Card>
        <SectionTitle hint="غيّر اسم المساعد وأسلوبه وشخصيته.">المساعد والشخصية</SectionTitle>
        <label className="mb-1 block text-sm text-slate-300">اسم المساعد</label>
        <div className="flex gap-2"><input value={settings.assistantName} onChange={(e) => void updateSettings({ assistantName: e.target.value }).catch(() => {})} className={inputCls} maxLength={30} /><span className="grid place-items-center rounded-2xl bg-cyan-400/10 px-3 text-cyan-200"><Bot size={19} /></span></div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {styles.map((s) => <button key={s.id} onClick={() => void patch('style', { style: s.id })} className={`rounded-2xl border p-3 text-start ${settings.style === s.id ? 'border-cyan-300/50 bg-cyan-400/15' : 'border-white/10 bg-white/5'}`}><span className="block text-sm font-bold text-white">{s.label}</span><span className="text-xs text-slate-400">{s.hint}</span></button>)}
        </div>
        <div className="mt-3 grid sm:grid-cols-2 sm:gap-x-6">
          <Slider label="الدفء" value={settings.personality.warmth} onChange={(v) => void updateSettings({ personality: { warmth: v } }).catch(() => {})} />
          <Slider label="خفة الدم" value={settings.personality.humor} onChange={(v) => void updateSettings({ personality: { humor: v } }).catch(() => {})} />
          <Slider label="السخرية الخفيفة" value={settings.personality.sarcasm} onChange={(v) => void updateSettings({ personality: { sarcasm: v } }).catch(() => {})} />
          <Slider label="الرسمية" value={settings.personality.formality} onChange={(v) => void updateSettings({ personality: { formality: v } }).catch(() => {})} />
          <Slider label="طول الرد" value={settings.personality.verbosity} onChange={(v) => void updateSettings({ personality: { verbosity: v } }).catch(() => {})} />
          <Slider label="التعاطف" value={settings.personality.empathy} onChange={(v) => void updateSettings({ personality: { empathy: v } }).catch(() => {})} />
        </div>
      </Card>

      <Card>
        <SectionTitle hint={`حالة الصوت العربي على الجهاز: ${ttsLang || '…'}`}>الصوت</SectionTitle>
        <Toggle label="تفعيل النطق" checked={settings.voice.ttsEnabled} onChange={(v) => void patch('voice', { voice: { ttsEnabled: v } })} />
        <Toggle label="احكِ الردود تلقائيًا بعد الصوت" checked={settings.voice.autoSpeak} onChange={(v) => void patch('voice', { voice: { autoSpeak: v } })} />
        <Toggle label="مقاطعة أثناء الحكي (اضغط الكرة للوقف)" checked={settings.voice.bargeIn} onChange={(v) => void patch('voice', { voice: { bargeIn: v } })} />
        <Slider label="سرعة الحكي" min={0.5} max={2} step={0.05} value={settings.voice.rate} format={(v) => v.toFixed(2) + '×'} onChange={(v) => void updateSettings({ voice: { rate: v } }).catch(() => {})} />
        <Slider label="نبرة الصوت" min={0.5} max={2} step={0.05} value={settings.voice.pitch} format={(v) => v.toFixed(2) + '×'} onChange={(v) => void updateSettings({ voice: { pitch: v } }).catch(() => {})} />
        <div className="mb-3 rounded-3xl border border-white/10 bg-black/40 p-3">
          <p className="mb-1 text-sm font-bold text-white">أصوات بشرية طبيعية (Neural)</p>
          <p className="mb-3 text-xs leading-5 text-slate-400">أصوات Microsoft Edge العصبية بجودة عالية — بتحتاج إنترنت واتصال بالخادم. إذا فشلت، بيتحول تلقائيًا لصوت الجهاز.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {NEURAL_VOICES.map((v) => { const val = NEURAL_PREFIX + v.id; const on = settings.voice.voiceURI === val; return (
              <button key={v.id} onClick={() => void patch('voice', { voice: { voiceURI: val, ttsEnabled: true } })} className={`rounded-2xl border p-3 text-start ${on ? 'border-white/50 bg-white/10' : 'border-white/10 bg-white/5'}`}>
                <span className="block text-sm font-bold text-white">{v.label} · {v.gender}</span><span className="text-xs text-slate-400">{v.dialect} · Neural</span>
              </button>); })}
          </div>
          <button className={`${btnGhost} mt-3`} onClick={() => void speak({ text: 'أهلًا فيك، أنا سايروس. هيك بيكون صوتي الطبيعي الجديد.', rate: settings.voice.rate, pitch: settings.voice.pitch, voiceURI: settings.voice.voiceURI || undefined, onError: (m) => toast('الصوت', m, 'error') })}><Volume2 size={16} /> جرّب الصوت المختار</button>
        </div>
        <div className="grid gap-2 py-2 sm:grid-cols-2">
          <label className="block"><span className="mb-1.5 flex items-center gap-1.5 text-sm text-slate-300"><Mic size={14} /> لغة الاستماع</span>
            <select value={settings.voice.sttLanguage} onChange={(e) => void patch('voice', { voice: { sttLanguage: e.target.value } })} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-3 text-sm text-slate-100"><option value="auto">تلقائي (عربي)</option><option value="ar-PS">العربية (فلسطين)</option><option value="ar-JO">العربية (الأردن)</option><option value="ar-SA">العربية (السعودية)</option><option value="ar-EG">العربية (مصر)</option></select></label>
          <label className="block"><span className="mb-1.5 flex items-center gap-1.5 text-sm text-slate-300"><Volume2 size={14} /> صوت النطق العربي</span>
            <select value={settings.voice.voiceURI} onChange={(e) => void patch('voice', { voice: { voiceURI: e.target.value } })} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-3 text-sm text-slate-100"><option value="">الافتراضي</option>{voices.map((v) => <option key={v.id} value={v.id}>{v.label} · {v.lang}</option>)}</select></label>
        </div>
        {voices.length === 0 && <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-xs leading-5 text-amber-100">ما لقيت صوت عربي على هاد الجهاز/المتصفح. على أندرويد نزّل حزمة العربية من إعدادات Google Speech Services، وعلى الويب جرّب Chrome.</p>}
        <div className="mt-2 flex gap-2"><button className={btnGhost} onClick={() => void speak({ text: 'أهلًا فيك، أنا سايروس. هيك رح يكون صوتي.', rate: settings.voice.rate, pitch: settings.voice.pitch, voiceURI: settings.voice.voiceURI || undefined, onError: (m) => toast('الصوت', m, 'error') })}><Volume2 size={16} /> جرّب الصوت</button><button className={btnGhost} onClick={() => void stopSpeaking()}>وقف</button></div>
      </Card>

      <Card>
        <SectionTitle hint="الذكاء السحابي اختياري. بوضع أوفلاين ما بيطلع أي كلام برا الخادم.">الذكاء الاصطناعي</SectionTitle>
        <label className="block py-1"><span className="mb-1.5 flex items-center gap-1.5 text-sm text-slate-300"><Cloud size={15} /> وضع الذكاء</span>
          <select value={settings.ai.mode} onChange={(e) => void patch('ai', { ai: { mode: e.target.value as AiMode } })} className="w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-3 text-sm text-slate-100">{aiModes.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        <Toggle label="أوافق على الذكاء السحابي" description="من دون موافقتك بيضل شغال بالأوفلاين بس." checked={settings.ai.cloudConsent} onChange={(v) => void patch('ai', { ai: { cloudConsent: v } })} />
        <Slider label="إبداع الردود" min={0} max={1.5} step={0.05} value={settings.ai.temperature} format={(v) => v.toFixed(2)} onChange={(v) => void updateSettings({ ai: { temperature: v } }).catch(() => {})} />
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(settings.ai.models) as (keyof typeof settings.ai.models)[]).map((k) => (
            <label key={k} className="block"><span className="mb-1 block text-xs capitalize text-slate-400">{k} model</span><input dir="ltr" defaultValue={settings.ai.models[k]} onBlur={(e) => { if (e.target.value !== settings.ai.models[k]) void patch('ai', { ai: { models: { [k]: e.target.value } } }); }} className={`${inputCls} text-left`} /></label>
          ))}
        </div>
        <label className="mt-2 block"><span className="mb-1 block text-xs text-slate-400">رابط مخصص (Ollama / OpenAI-compatible)</span><input dir="ltr" defaultValue={settings.ai.baseUrl} onBlur={(e) => void patch('ai', { ai: { baseUrl: e.target.value } })} placeholder="http://localhost:11434" className={`${inputCls} text-left`} /></label>
        <label className="mt-2 block"><span className="mb-1 block text-xs text-slate-400">مفتاح API خاص فيك {settings.ai.hasApiKey ? `· محفوظ (${settings.ai.apiKeyHint})` : '· مش محفوظ'} — بينحفظ مشفّر وما بينعرض أبدًا</span>
          <input type="password" dir="ltr" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-…" className={`${inputCls} text-left`} /></label>
        <div className="mt-2 flex flex-wrap gap-2">
          <button disabled={!apiKey || saving === 'key'} onClick={async () => { await patch('key', { ai: { apiKey } }); setApiKey(''); }} className={btnPrimary}><KeyRound size={15} /> احفظ المفتاح</button>
          {settings.ai.hasApiKey && <button onClick={() => void patch('key', { ai: { clearApiKey: true } })} className={btnDanger}>امسح المفتاح</button>}
          <button disabled={saving === 'test'} onClick={async () => { setSaving('test'); try { const r = await api.aiTest(); toast(r.ok ? 'الاتصال شغال' : 'الاتصال مش شغال', r.message || r.sample || '', r.ok ? 'success' : 'error'); } catch (e) { toast('فشل الاختبار', e instanceof Error ? e.message : '', 'error'); } finally { setSaving(''); } }} className={btnGhost}>{saving === 'test' ? <Spinner /> : null} اختبر الاتصال</button>
        </div>
        {aiStatus && <div className="mt-4 space-y-2">{aiStatus.providers.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/[.03] px-3 py-2.5 text-xs"><span className={`h-2 w-2 rounded-full ${p.configured ? 'bg-emerald-400' : 'bg-slate-600'}`} /><span className="font-bold text-slate-100">{p.label}</span><span dir="ltr" className="text-slate-400">{p.model}</span><span className="text-slate-500">{p.description}</span>{aiStatus.active === p.id && <span className="rounded-full bg-cyan-400/15 px-2 py-0.5 text-cyan-100">الحالي</span>}</div>)}</div>}
      </Card>

      <Card>
        <SectionTitle>الإشعارات والخصوصية</SectionTitle>
        <Toggle label="إشعارات التذكيرات" checked={settings.notifications.enabled} onChange={(v) => void patch('notif', { notifications: { enabled: v } })} />
        <Toggle label="صوت الإشعار" checked={settings.notifications.sound} onChange={(v) => void patch('notif', { notifications: { sound: v } })} />
        <div className="my-2 h-px bg-white/10" />
        <Toggle label="اقتراحات الذاكرة" description="يقترح يحفظ معلومات تعلمها من كلامك، وبانتظار موافقتك للحساس منها." checked={settings.privacy.memorySuggestions} onChange={(v) => void patch('priv', { privacy: { memorySuggestions: v } })} />
        <Toggle label="حفظ تلقائي لما تقول «احفظ» صراحة" checked={settings.privacy.autoApproveExplicit} onChange={(v) => void patch('priv', { privacy: { autoApproveExplicit: v } })} />
        <Toggle label="حفظ سجل المحادثات" description="إذا طفيته، المحادثة ما بتنحفظ بعد ما تخلص." checked={settings.privacy.saveHistory} onChange={(v) => void patch('priv', { privacy: { saveHistory: v } })} />
      </Card>

      <Card>
        <SectionTitle hint="الوضع المباشر بيخلي الجوال يحكي مع Gemini على طول — بدون كمبيوتر وبدون خادم محلي. بهالوضع المحادثة ما بتنحفظ وميزات الذاكرة/التذكيرات بدها خادم.">الاتصال المستقل (بدون كمبيوتر)</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => { setConnectionMode('server'); setConnMode('server'); }} className={`rounded-2xl border p-3 text-sm ${connMode === 'server' ? 'border-white/50 bg-white/10 text-white' : 'border-white/10 bg-white/5 text-slate-300'}`}>خادم CYRUS (ذاكرة + تذكيرات)</button>
          <button onClick={() => { setConnectionMode('direct-gemini'); setConnMode('direct-gemini'); }} className={`rounded-2xl border p-3 text-sm ${connMode === 'direct-gemini' ? 'border-white/50 bg-white/10 text-white' : 'border-white/10 bg-white/5 text-slate-300'}`}>Gemini مباشر ٢٤/٧</button>
        </div>
        {connMode === 'direct-gemini' && <>
          <label className="mt-3 block"><span className="mb-1 block text-xs text-slate-400">مفتاح Google Gemini API — بينحفظ على جهازك بس</span><input type="password" dir="ltr" value={gemKey} onChange={(e) => setGemKey(e.target.value)} placeholder="AIza…" className={`${inputCls} text-left`} /></label>
          <label className="mt-2 block"><span className="mb-1 block text-xs text-slate-400">الموديل</span><input dir="ltr" value={gemModel} onChange={(e) => setGemModel(e.target.value)} className={`${inputCls} text-left`} /></label>
          <div className="mt-2 flex gap-2">
            <button onClick={() => { setGeminiKey(gemKey); setGeminiModel(gemModel); toast('انحفظ الاتصال المباشر', 'ارجع للمحادثة واحكي', 'success'); }} className={btnPrimary}>حفظ</button>
            <button disabled={saving === 'gemtest'} onClick={async () => { setGeminiKey(gemKey); setGeminiModel(gemModel); setSaving('gemtest'); try { const r = await testGemini(); toast('Gemini شغال', r, 'success'); } catch (e) { toast('Gemini مش شغال', e instanceof Error ? e.message : '', 'error'); } finally { setSaving(''); } }} className={btnGhost}>{saving === 'gemtest' ? <Spinner /> : null} اختبر</button>
          </div>
        </>}
        <div className="my-4 h-px bg-white/10" />
        <p className="mb-1 text-sm font-bold text-white">كلمة التنبيه: «سايروس» / Cyrus</p>
        <p className="mb-2 text-xs leading-5 text-slate-400">على أندرويد: خدمة أمامية بتسمع بالخلفية وبتصحّي الشاشة عند سماع الكلمة. بتستهلك بطارية، وبعض الأجهزة بتقيّد الميكروفون بالخلفية.</p>
        <Toggle label="تفعيل الاستماع الدائم لكلمة التنبيه" checked={wake} onChange={async (v) => { setWake(v); setWakeEnabled(v); if (!isAndroid()) { toast('أندرويد فقط', 'كلمة التنبيه بالخلفية بتحتاج تطبيق الأندرويد', 'error'); return; } try { if (v) { await CyrusWake.requestPermissions(); const ok = await startWakeWord(); toast(ok ? 'التنبيه شغال' : 'ما اشتغل', ok ? 'قول «سايروس» بأي وقت' : 'راجع الأذونات', ok ? 'success' : 'error'); } else await stopWakeWord(); } catch (e) { toast('ما اشتغل التنبيه', e instanceof Error ? e.message : '', 'error'); } }} />
        {isAndroid() && <div className="flex flex-wrap gap-2">
          <button className={btnGhost} onClick={async () => { try { await CyrusWake.requestOverlayPermission(); } catch { /* ignore */ } }}>إذن الظهور فوق التطبيقات</button>
          <button className={btnGhost} onClick={async () => { try { await CyrusWake.requestBatteryExemption(); } catch { /* ignore */ } }}>استثناء من توفير البطارية</button>
        </div>}
      </Card>

      <Card>
        <SectionTitle hint="عنوان الخادم مهم بنسخة الأندرويد. بالويب خليه فاضي.">الخادم والبيانات</SectionTitle>
        <div className="flex gap-2"><input dir="ltr" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://192.0.2.10:3001" className={`${inputCls} text-left`} /><button onClick={() => { setApiBase(serverUrl); toast('انحفظ عنوان الخادم', serverUrl || 'نفس الموقع', 'success'); }} className={btnGhost}>حفظ</button></div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={async () => { if (!confirm('تحذف كل المحادثات نهائيًا؟')) return; await api.deleteAllConversations(); toast('انحذفت المحادثات', '', 'success'); }} className={btnDanger}><Trash2 size={15} /> احذف كل المحادثات</button>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck size={14} /> مفاتيح الـ API مشفّرة على الخادم وما بترجع للمتصفح أبدًا.</span>
        </div>
      </Card>
      {saving && <p className="text-center text-xs text-cyan-200">عم يحفظ…</p>}
    </div>
  );
}
