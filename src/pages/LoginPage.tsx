import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogIn, Sparkles, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { btnGhost, btnPrimary, inputCls, Spinner } from '../components/ui/primitives';
import { getApiBase, setApiBase } from '../lib/api';
import { isNative } from '../lib/device';

export default function LoginPage() {
  const { user, loading, login, register, demo, authError } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [serverUrl, setServerUrl] = useState(getApiBase());

  if (loading) return <div className="grid min-h-dvh place-items-center text-cyan-200"><Spinner /></div>;
  if (user) return <Navigate to="/" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy('auth');
    try {
      if (mode === 'login') await login(email.trim(), password); else await register(name.trim(), email.trim(), password);
      navigate('/');
    } catch { /* error shown */ } finally { setBusy(''); }
  };

  return (
    <div className="relative mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-2">
      <div className="stage-grid pointer-events-none absolute inset-0" />
      <div className="relative text-center lg:text-start">
        <div dir="ltr" className="wordmark text-5xl font-bold sm:text-6xl">CYRUS</div>
        <h1 className="mt-6 font-display text-3xl font-bold leading-snug text-white sm:text-4xl">مساعدك اللي بيحكي<br />فلسطيني وبيفهمك</h1>
        <p className="mx-auto mt-4 max-w-md text-base leading-8 text-slate-300 lg:mx-0">احكي أو اكتب: تذكيرات، ذاكرة شخصية، أسئلة، وحركات على جهازك — بصوت عربي طبيعي وبخصوصية واضحة. الذكاء السحابي ما بيشتغل إلا بموافقتك.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-cyan-100/80 lg:justify-start">
          {['🎙️ صوت عربي', '⏰ تذكيرات ذكية', '🧠 ذاكرة بموافقتك', '📱 كشاف وتطبيقات بالأندرويد'].map((c) => <span key={c} className="glass rounded-full px-3 py-1.5">{c}</span>)}
        </div>
      </div>

      <div className="glass-strong relative rounded-[2rem] p-6 shadow-2xl sm:p-8">
        <div className="mb-6 grid grid-cols-2 rounded-2xl bg-slate-950/60 p-1">
          <button onClick={() => setMode('login')} className={`rounded-xl py-2.5 text-sm font-bold ${mode === 'login' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}>دخول</button>
          <button onClick={() => setMode('register')} className={`rounded-xl py-2.5 text-sm font-bold ${mode === 'register' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}>حساب جديد</button>
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك" className={inputCls} autoComplete="name" />}
          <input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" className={`${inputCls} text-left`} autoComplete="email" />
          <input required type="password" dir="ltr" minLength={mode === 'register' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="كلمة المرور" className={`${inputCls} text-left`} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {authError && <p role="alert" className="rounded-2xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{authError}</p>}
          <button disabled={busy !== ''} className={`${btnPrimary} w-full py-3.5`}>{busy === 'auth' ? <Spinner /> : mode === 'login' ? <LogIn size={18} /> : <UserPlus size={18} />}{mode === 'login' ? 'ادخل' : 'اعمل حساب'}</button>
        </form>
        <div className="my-5 flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-white/10" />أو<span className="h-px flex-1 bg-white/10" /></div>
        <button disabled={busy !== ''} onClick={async () => { setBusy('demo'); try { await demo(); navigate('/'); } catch { /* shown */ } finally { setBusy(''); } }} className={`${btnGhost} w-full py-3.5`}><Sparkles size={18} className="text-cyan-300" /> جرّب الحساب التجريبي{busy === 'demo' && <Spinner />}</button>
        <p dir="ltr" className="mt-3 text-center text-[11px] text-slate-500">demo@cyrus.app · cyrus1234</p>

        {isNative && (
          <div className="mt-6 border-t border-white/10 pt-4">
            <label className="mb-2 block text-xs text-slate-400">عنوان الخادم (للتطبيق على الجوال)</label>
            <div className="flex gap-2">
              <input dir="ltr" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://192.0.2.10:3001" className={`${inputCls} text-left`} />
              <button type="button" onClick={() => setApiBase(serverUrl)} className={btnGhost}>حفظ</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
