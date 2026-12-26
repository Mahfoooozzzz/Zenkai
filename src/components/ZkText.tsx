import type { CSSProperties, ReactNode } from 'react'

// ponytail: gradient + glow only, from ZenkaiTextEffectsBundle.kt. Particles and per-glyph motion not ported.
const FX = {
  shimmer: ['#94a3b8,#e2e8f0,#94a3b8', 4.2, '#38bdf8'],
  molten: ['#dc2626,#f97316,#fde68a,#f97316', 2.8, '#ea580c'],
  neonPrism: ['#ff4da6,#a855f7,#3b82f6,#2dd4bf', 3, '#c026d3'],
  aurora: ['#34d399,#22d3ee,#818cf8,#c084fc', 6, 'transparent'],
  holographic: ['#fca5a5,#fde68a,#6ee7b7,#93c5fd,#c4b5fd', 5, '#a78bfa'],
  frostbite: ['#38bdf8,#e0f2fe,#7dd3fc,#0ea5e9', 4, '#0284c7'],
  chrome: ['#8a94a6,#cbd5e1,#475569,#94a3b8', 5, 'transparent'],
  sunset: ['#fbbf24,#fb7185,#d946ef,#8b5cf6', 6.5, '#e11d75'],
} as const

export type ZkFx = keyof typeof FX

export function ZkText({ fx = 'chrome', className = '', children }: { fx?: ZkFx; className?: string; children: ReactNode }) {
  const [colors, seconds, glow] = FX[fx]
  const style = { '--c': colors, '--s': `${seconds}s`, '--g': glow } as CSSProperties
  return <span className={`zk-fx ${className}`} style={style}>{children}</span>
}
