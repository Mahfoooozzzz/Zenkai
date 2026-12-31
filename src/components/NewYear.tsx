import { useEffect, useRef, useState } from 'react'

const YEAR = 2027
const MIDNIGHT = new Date(YEAR, 0, 1).getTime()
const HUES = ['#ff2e4d', '#ffd27a', '#ffffff', '#ff7a90']
type P = { x: number; y: number; vx: number; vy: number; tx?: number; ty?: number; life: number; c: string }

/** Tap the night sky for fireworks; every third burst gathers its sparks into the new year. */
export function NewYear({ compact = false }: { compact?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [left, setLeft] = useState(() => MIDNIGHT - Date.now())
  useEffect(() => { const t = setInterval(() => setLeft(MIDNIGHT - Date.now()), 1000); return () => clearInterval(t) }, [])

  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let w = 0, h = 0, ps: P[] = [], n = 0, raf = 0, last = 0, seen = true
    const size = () => { const d = Math.min(devicePixelRatio, 2); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0) }
    const digits = () => {
      const o = document.createElement('canvas'); o.width = w; o.height = h
      const c = o.getContext('2d')!
      c.font = `900 ${Math.min(w / 3, h * 0.45)}px Outfit, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'
      c.fillText(String(YEAR), w / 2, h * 0.3)
      const d = c.getImageData(0, 0, w, h).data, pts: [number, number][] = []
      for (let y = 0; y < h; y += 5) for (let x = 0; x < w; x += 5) if (d[(y * w + x) * 4 + 3] > 128) pts.push([x, y])
      return pts
    }
    const burst = (x: number, y: number) => {
      const c = HUES[n % HUES.length]
      if (++n % 3 === 0) ps.push(...digits().map(([tx, ty]) => ({ x, y, vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.5) * 14, tx, ty, life: 2.4, c })))
      else for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, s = 2 + Math.random() * 4; ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c }) }
      ps = ps.slice(-2500)
    }
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame)
      if (!seen) return
      if (t - last > 1300) { last = t; burst(w * (0.15 + Math.random() * 0.7), h * (0.15 + Math.random() * 0.35)) }
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 0, w, h)
      g.globalCompositeOperation = 'lighter'
      ps = ps.filter((p) => (p.life -= 0.012) > 0)
      for (const p of ps) {
        if (p.tx != null && p.life > 0.6) { p.vx = p.vx * 0.86 + (p.tx - p.x) * 0.012; p.vy = p.vy * 0.86 + (p.ty! - p.y) * 0.012 }
        else { p.vx *= 0.97; p.vy = p.vy * 0.97 + 0.05 }
        p.x += p.vx; p.y += p.vy
        g.globalAlpha = Math.min(1, p.life); g.fillStyle = p.c; g.fillRect(p.x, p.y, 2.4, 2.4)
      }
      g.globalAlpha = 1
    }
    const tap = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); burst(e.clientX - r.left, e.clientY - r.top) }
    const ro = new ResizeObserver(size), io = new IntersectionObserver(([e]) => { seen = e.isIntersecting })
    size(); ro.observe(cv); io.observe(cv); cv.addEventListener('pointerdown', tap); raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); cv.removeEventListener('pointerdown', tap) }
  }, [])

  const s = Math.max(0, Math.floor(left / 1000))
  const clock = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':')
  return (
    <section aria-label={`New Year ${YEAR}`} className={`relative isolate w-full overflow-hidden text-white ${compact ? 'h-40' : 'h-[78svh] min-h-[26rem]'}`} style={{ background: 'radial-gradient(120% 70% at 50% 108%, #ff5a36 0%, #9c0f2e 22%, #1b0614 52%, #05030a 100%)' }}>
      <canvas ref={ref} className="absolute inset-0 size-full touch-pan-y" />
      {!compact && <p aria-hidden className="pointer-events-none absolute right-4 top-20 font-black tracking-[.35em] text-white/80 [writing-mode:vertical-rl]">謹賀新年</p>}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 md:p-10">
        <h2 className={`font-display font-black leading-none tabular-nums ${compact ? 'text-3xl' : 'text-[clamp(3rem,13vw,9rem)]'}`}>{left > 0 ? clock : `Happy ${YEAR}`}</h2>
        <p className="mt-2 text-sm text-white/80">{left > 0 ? `until ${YEAR}. Tap the sky to light it up.` : 'New year, new arc. Tap the sky.'}</p>
      </div>
    </section>
  )
}
