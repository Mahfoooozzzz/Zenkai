import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ENDS, MIDNIGHT, YEAR } from '../lib/newYear'

type P = { x: number; y: number; vx: number; vy: number; life: number }

/** New Year countdown, styled like any other Zenkai section. Retires itself after the first week of January. */
export function NewYear({ compact = false, note, action }: { compact?: boolean; note?: string; action?: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const burst = useRef<(x?: number, y?: number) => void>(() => {})
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])

  useEffect(() => {
    const cv = ref.current
    if (!cv || Date.now() > ENDS || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const g = cv.getContext('2d')
    if (!g) return
    const accent = getComputedStyle(cv).getPropertyValue('--accent').trim() || '#e8294c'
    const colors = [accent, '#ffffff', '#fbbf24', '#f472b6']
    let ps: (P & { color: string })[] = [], raf = 0
    const frame = () => {
      g.clearRect(0, 0, cv.width, cv.height)
      ps = ps.filter((p) => (p.life -= 0.015) > 0)
      for (const p of ps) {
        p.vx *= 0.96; p.vy = p.vy * 0.96 + 0.04; p.x += p.vx; p.y += p.vy
        g.globalAlpha = p.life
        g.fillStyle = p.color
        g.fillRect(p.x, p.y, 3, 3)
      }
      raf = ps.length ? requestAnimationFrame(frame) : 0
    }
    // Sparks only run while there is something to draw.
    burst.current = (x, y) => {
      if (cv.width !== cv.clientWidth) { cv.width = cv.clientWidth; cv.height = cv.clientHeight }
      const bx = x ?? cv.width * (0.45 + Math.random() * 0.45), by = y ?? cv.height * (0.3 + Math.random() * 0.35)
      for (let i = 0; i < 65; i++) {
        const a = (i / 65) * Math.PI * 2
        const v = 1.4 + Math.random() * 3.8
        ps.push({ x: bx, y: by, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color: colors[i % colors.length] })
      }
      ps = ps.slice(-600)
      if (!raf) raf = requestAnimationFrame(frame)
    }
    const hello = setTimeout(() => burst.current(), 500)
    const second = setTimeout(() => burst.current(), 1300)
    return () => { clearTimeout(hello); clearTimeout(second); cancelAnimationFrame(raf); burst.current = () => {} }
  }, [])

  if (now > ENDS) return null
  const s = Math.max(0, Math.floor((MIDNIGHT - now) / 1000))
  const clock = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':')
  const here = MIDNIGHT <= now

  return (
    <section aria-label={`New Year ${YEAR}`} className={`mx-auto w-full max-w-7xl px-4 sm:px-6 ${compact ? 'py-2' : ''}`}>
      <div
        role="link"
        tabIndex={0}
        onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); burst.current(e.clientX - r.left, e.clientY - r.top) }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a,button')) return
          window.location.href = '/newyear.html'
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            window.location.href = '/newyear.html'
          }
        }}
        className={`relative flex cursor-pointer flex-wrap items-center justify-between gap-x-6 gap-y-3 overflow-hidden rounded-2xl border border-border bg-card-2 transition hover:border-foreground/30 ${compact ? 'p-4' : 'min-h-44 p-5 sm:p-8'}`}
      >
        <div aria-hidden className="ny-sun" />
        <div aria-hidden className="ny-circle ny-circle-c" style={{ opacity: 0.35 }} />
        <span aria-hidden className="ny-year">{YEAR}</span>
        <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
        <div className="relative">
          {!compact && (
            <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-accent backdrop-blur-sm">
              ✨ New Year {YEAR} · Tap for fireworks
            </span>
          )}
          <h2 className={`font-display font-black tracking-tight ${compact ? 'text-lg' : 'text-2xl sm:text-4xl'}`}>{here ? 'Happy New Year' : `${YEAR} starts in`}</h2>
          {!here && <p role="timer" className={`font-display font-black tabular-nums text-accent ${compact ? 'text-xl' : 'text-3xl sm:text-4xl'}`}>{clock}</p>}
          <p className="mt-1 text-sm text-muted">{note ?? (here ? 'New year, new arc.' : 'One more episode before midnight?')}</p>
        </div>
        {action ?? (!compact && (
          <a href="/newyear.html" className="relative rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background transition active:scale-95">
            Enter New Year {YEAR}
          </a>
        ))}
      </div>
    </section>
  )
}
