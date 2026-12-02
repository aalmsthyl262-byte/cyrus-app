export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

export default function CyrusOrb({ state, level = 0, size = 220, onClick }: { state: OrbState; level?: number; size?: number; onClick?: () => void }) {
  const active = state !== 'idle';
  const pulse = state === 'listening' ? 1 + Math.min(0.16, level * 0.2) : state === 'speaking' ? 1.045 : 1;
  const label = state === 'listening' ? 'عم بسمعك…' : state === 'thinking' ? 'عم فكّر…' : state === 'speaking' ? 'عم بحكي…' : 'اضغط واحكي معي';
  const bars = [0.4, 0.75, 1, 0.6, 0.9, 0.5, 0.8, 0.45, 0.7];
  return (
    <button type="button" onClick={onClick} aria-label={label} className="group relative grid place-items-center rounded-full focus:outline-none" style={{ width: size, height: size + 46 }}>
      {/* floor ripples */}
      <span className="pointer-events-none absolute left-1/2 top-[79%] h-10 w-[125%] -translate-x-1/2" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="absolute inset-x-0 mx-auto rounded-[100%] border" style={{ height: 34 - i * 7, top: i * 6, borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)', boxShadow: '0 0 24px color-mix(in srgb, var(--accent) 35%, transparent), inset 0 0 18px color-mix(in srgb, var(--accent) 18%, transparent)', opacity: state === 'idle' ? 0.5 : 0.9, animation: `ripple ${2.6 + i * 0.7}s ease-in-out ${i * 0.35}s infinite` }} />
        ))}
      </span>
      {/* rotating orbital ring */}
      <span className="pointer-events-none absolute left-1/2 top-[46%] h-[38%] w-[118%] -translate-x-1/2 -translate-y-1/2" style={{ transform: 'translate(-50%,-50%) rotateX(68deg)', transformStyle: 'preserve-3d', animation: `orbitspin ${state === 'thinking' ? 3 : 9}s linear infinite` }} aria-hidden>
        <span className="absolute inset-0 rounded-[100%] border border-b-2" style={{ borderColor: 'color-mix(in srgb, var(--accent) 55%, transparent)', boxShadow: '0 6px 22px color-mix(in srgb, var(--accent) 45%, transparent)' }} />
        <span className="absolute -top-1 start-[12%] h-2 w-2 rounded-full" style={{ background: 'var(--accent)', boxShadow: '0 0 14px var(--accent)' }} />
      </span>
      {/* liquid sphere */}
      <span className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full transition-transform duration-200" style={{ width: size * 0.78, height: size * 0.78, transform: `translate(-50%,-50%) scale(${pulse})`, background: 'radial-gradient(circle at 32% 24%, rgba(255,255,255,.75) 0%, color-mix(in srgb, var(--accent) 65%, white) 12%, transparent 34%), radial-gradient(circle at 72% 78%, color-mix(in srgb, var(--accent-2) 85%, black) 0%, transparent 55%), radial-gradient(circle at 50% 55%, color-mix(in srgb, var(--accent) 28%, transparent), #01030a 72%)', boxShadow: '0 0 80px -10px color-mix(in srgb, var(--accent) 75%, transparent), inset 0 -28px 50px color-mix(in srgb, var(--accent-2) 65%, transparent), inset 0 18px 34px rgba(255,255,255,.22)' }}>
        <span className="absolute inset-[8%] opacity-80" style={{ borderRadius: '58% 42% 55% 45% / 48% 58% 42% 52%', background: 'radial-gradient(circle at 65% 20%, transparent 30%, color-mix(in srgb, var(--accent) 38%, transparent) 62%, transparent 78%), radial-gradient(circle at 25% 80%, color-mix(in srgb, var(--accent-2) 55%, transparent), transparent 58%)', animation: `morph ${state === 'speaking' ? 2.2 : 7}s ease-in-out infinite alternate` }} />
        <span className="absolute inset-x-[18%] top-[16%] h-[22%] rounded-[100%] bg-white/25 blur-md" />
        {/* waveform */}
        <span className="absolute inset-0 flex items-center justify-center gap-[3px]" aria-hidden>
          {bars.map((h, i) => (
            <span key={i} className="w-[3px] rounded-full bg-white/95" style={{ height: `${state === 'idle' ? 5 + h * 8 : 6 + h * (state === 'listening' ? 14 + level * 30 : 26)}px`, boxShadow: '0 0 10px var(--accent)', animation: state === 'speaking' ? `orbwave ${0.55 + i * 0.06}s ease-in-out ${i * 0.05}s infinite alternate` : state === 'thinking' ? `orbwave 1.4s ease-in-out ${i * 0.1}s infinite alternate` : undefined, transition: 'height .15s' }} />
          ))}
        </span>
      </span>
      {/* droplets */}
      {[[8, 18], [88, 26], [14, 72], [92, 66]].map(([x, y], i) => (
        <span key={i} className="pointer-events-none absolute rounded-full" style={{ left: `${x}%`, top: `${y}%`, width: 5 + (i % 3) * 2, height: 7 + (i % 3) * 3, background: 'radial-gradient(circle at 35% 30%, #fff, var(--accent) 45%, transparent 75%)', boxShadow: '0 0 12px var(--accent)', animation: `floaty ${5 + i}s ease-in-out ${i * .6}s infinite` }} aria-hidden />
      ))}
      <style>{`@keyframes orbwave{from{transform:scaleY(.5)}to{transform:scaleY(1.3)}}@keyframes ripple{0%,100%{transform:scaleX(.92);opacity:.45}50%{transform:scaleX(1.06);opacity:.95}}@keyframes orbitspin{from{transform:translate(-50%,-50%) rotateX(68deg) rotateZ(0)}to{transform:translate(-50%,-50%) rotateX(68deg) rotateZ(360deg)}}@keyframes morph{from{transform:rotate(0deg) scale(1)}to{transform:rotate(24deg) scale(1.09)}}@keyframes floaty{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}`}</style>
      <span className="absolute -bottom-1 whitespace-nowrap rounded-full bg-black/55 px-3 py-0.5 text-sm backdrop-blur-sm" style={{ color: 'var(--accent)' }}>{label}</span>
      {active && <span className="sr-only">{label}</span>}
    </button>
  );
}
