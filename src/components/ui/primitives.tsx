import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`glass rounded-3xl p-5 ${className}`}>{children}</section>;
}
export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return <div className="mb-4"><h2 className="font-display text-lg font-bold text-slate-50">{children}</h2>{hint && <p className="mt-1 text-sm leading-6 text-slate-400">{hint}</p>}</div>;
}
export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span><span className="block text-sm font-medium text-slate-100">{label}</span>{description && <span className="mt-0.5 block text-xs leading-5 text-slate-400">{description}</span>}</span>
      <button type="button" role="switch" aria-checked={checked} onClick={(e) => { e.preventDefault(); onChange(!checked); }} className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-cyan-500' : 'bg-slate-700'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'start-6' : 'start-1'}`} />
      </button>
    </label>
  );
}
export function Slider({ label, value, onChange, min = 0, max = 1, step = 0.05, format }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; format?: (v: number) => string }) {
  return (
    <label className="block py-2">
      <span className="mb-2 flex justify-between text-sm"><span className="text-slate-200">{label}</span><span className="text-cyan-200">{format ? format(value) : Math.round(value * 100) + '٪'}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-cyan-400" />
    </label>
  );
}
export const inputCls = 'w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-500/20';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50';
export const btnGhost = 'inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-100 transition hover:bg-white/10 disabled:opacity-50';
export const btnDanger = 'inline-flex items-center justify-center gap-2 rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50';
export function Empty({ title, body }: { title: string; body: string }) {
  return <div className="glass rounded-3xl px-5 py-10 text-center"><p className="font-display text-base font-bold text-slate-100">{title}</p><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">{body}</p></div>;
}
export function Spinner() { return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />; }
