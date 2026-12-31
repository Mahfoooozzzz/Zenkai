import { useEffect, useRef, useState } from 'react'
import { MIDNIGHT, YEAR, splashKey } from '../lib/newYear'

const seen = (k: string, s: Storage = localStorage) => { try { return !!s.getItem(k) } catch { return false } }
const mark = (k: string, s: Storage = localStorage) => { try { s.setItem(k, '1') } catch {} }
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const PALETTE = ['#ff3b5c', '#fbbf24', '#ffffff', '#fb7185', '#fde047', '#38bdf8']

type Rocket = { x: number; y: number; vx: number; vy: number; targetY: number; color: string }
type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; decay: number; size: number; color: string; twinkle: boolean }

/** Like the app: flashbang intro on the first visit, short Z splash after, then a one-time "no more ads" popup. */
export function Intro() {
  const [stage, setStage] = useState<'newyear' | 'video' | 'splash' | 'popup' | 'done'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/games')) return 'done'
    const ny = splashKey()
    if (ny && !reduced() && !seen(ny)) return 'newyear'
    if (!reduced() && !seen('zk_intro_seen')) return 'video'
    if (!reduced() && !seen('zk_splash', sessionStorage)) return 'splash'
    return seen('zk_noads_seen') ? 'done' : 'popup'
  })
  const [leavingNy, setLeavingNy] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const fwCanvas = useRef<HTMLCanvasElement>(null)
  const launchSalvo = useRef<() => void>(() => {})

  const finish = () => {
    const ny = splashKey()
    if (stage === 'newyear' && ny) mark(ny)
    else mark('zk_intro_seen')
    mark('zk_splash', sessionStorage)
    setStage(seen('zk_noads_seen') ? 'done' : 'popup')
  }

  const triggerNewYearEnter = () => {
    if (leavingNy) return
    setLeavingNy(true)
    launchSalvo.current()
    setTimeout(finish, 2200)
  }

  useEffect(() => {
    if (stage !== 'newyear' || reduced()) return
    const cv = fwCanvas.current
    if (!cv) return
    const g = cv.getContext('2d')
    if (!g) return
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let w = 0, h = 0
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = cv.clientWidth || window.innerWidth
      h = cv.clientHeight || window.innerHeight
      cv.width = Math.floor(w * dpr)
      cv.height = Math.floor(h * dpr)
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const rockets: Rocket[] = []
    const sparks: Spark[] = []
    let raf = 0

    const explode = (bx: number, by: number, baseColor: string, count = 88) => {
      const altColor = PALETTE[(PALETTE.indexOf(baseColor) + 2) % PALETTE.length]
      // Inner golden core + outer chrysanthemum petals
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14
        const isInner = i % 3 === 0
        const speed = isInner ? 1.8 + Math.random() * 2.4 : 3.6 + Math.random() * 4.4
        sparks.push({
          x: bx, y: by, px: bx, py: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.6,
          life: 1,
          decay: isInner ? 0.013 + Math.random() * 0.008 : 0.01 + Math.random() * 0.009,
          size: isInner ? 2.1 : 2.6,
          color: isInner ? altColor : baseColor,
          twinkle: Math.random() > 0.45,
        })
      }
    }

    const spawnRocket = (xRatio: number, yRatio: number, color: string) => {
      const rx = w * xRatio
      rockets.push({
        x: rx,
        y: h + 12,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -(8.5 + Math.random() * 3.2),
        targetY: h * yRatio,
        color,
      })
    }

    const frame = () => {
      g.globalCompositeOperation = 'source-over'
      g.fillStyle = 'rgba(0, 0, 0, 0.2)'
      g.fillRect(0, 0, w, h)
      g.globalCompositeOperation = 'lighter'

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]
        const px = r.x, py = r.y
        r.x += r.vx
        r.y += r.vy
        r.vy += 0.12
        g.strokeStyle = r.color
        g.lineWidth = 2.4
        g.beginPath()
        g.moveTo(px, py)
        g.lineTo(r.x, r.y)
        g.stroke()
        // ember trail spark
        if (Math.random() > 0.35) {
          sparks.push({
            x: r.x, y: r.y, px: r.x, py: r.y,
            vx: (Math.random() - 0.5) * 0.8, vy: 0.8 + Math.random(),
            life: 0.55, decay: 0.04, size: 1.5, color: '#fbbf24', twinkle: false,
          })
        }
        if (r.y <= r.targetY || r.vy >= -1.2) {
          explode(r.x, r.y, r.color, 96)
          rockets.splice(i, 1)
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.px = s.x
        s.py = s.y
        s.vx *= 0.968
        s.vy = s.vy * 0.968 + 0.075
        s.x += s.vx
        s.y += s.vy
        s.life -= s.decay
        if (s.life <= 0) {
          sparks.splice(i, 1)
          continue
        }
        const alpha = s.twinkle ? s.life * (0.55 + 0.45 * Math.sin(s.life * 32)) : s.life
        g.globalAlpha = Math.max(0, Math.min(1, alpha))
        g.strokeStyle = s.color
        g.lineWidth = s.size * (0.5 + s.life * 0.7)
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(s.px, s.py)
        g.lineTo(s.x, s.y)
        g.stroke()
      }
      g.globalAlpha = 1

      if (rockets.length || sparks.length) {
        raf = requestAnimationFrame(frame)
      } else {
        g.clearRect(0, 0, w, h)
        raf = 0
      }
    }

    const ensureLoop = () => { if (!raf) raf = requestAnimationFrame(frame) }

    // Ambient welcome burst when splash opens
    const t0 = setTimeout(() => { spawnRocket(0.24, 0.28, '#ff3b5c'); ensureLoop() }, 350)
    const t1 = setTimeout(() => { spawnRocket(0.76, 0.26, '#fbbf24'); ensureLoop() }, 750)

    // Grand celebratory salvo when user clicks "Happy New Year"
    launchSalvo.current = () => {
      explode(w * 0.5, h * 0.58, '#ffffff', 72)
      spawnRocket(0.18, 0.24, '#ff3b5c')
      spawnRocket(0.82, 0.24, '#fbbf24')
      setTimeout(() => { spawnRocket(0.36, 0.18, '#fb7185'); ensureLoop() }, 140)
      setTimeout(() => { spawnRocket(0.64, 0.18, '#38bdf8'); ensureLoop() }, 240)
      setTimeout(() => { spawnRocket(0.5, 0.22, '#fde047'); ensureLoop() }, 360)
      ensureLoop()
    }

    return () => {
      clearTimeout(t0)
      clearTimeout(t1)
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      launchSalvo.current = () => {}
    }
  }, [stage])

  // A tab left open on New Year's Eve gets the greeting at midnight.
  useEffect(() => {
    const wait = MIDNIGHT - Date.now()
    if (wait <= 0 || wait > 86_400_000 || reduced()) return
    const t = setTimeout(() => {
      setLeavingNy(false)
      setStage('newyear')
    }, wait)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (stage === 'popup') {
      try {
        if (dialog.current && !dialog.current.open) dialog.current.showModal()
      } catch {}
    }
    // browsers often block sound on load: retry muted, and skip the intro if it still cannot play
    const v = video.current
    v?.play().catch(() => { v.muted = true; v.play().catch(finish) })
    // New Year splash waits for user click — never auto-fades on its own
    if (stage === 'done' || stage === 'popup' || stage === 'newyear') return
    const t = setTimeout(finish, stage === 'video' ? 11000 : 2600)
    return () => clearTimeout(t)
  }, [stage])

  if (stage === 'done') return null
  if (stage === 'popup')
    return (
      <dialog ref={dialog} className="zk-pop" aria-labelledby="zk-pop-title" onClose={() => { mark('zk_noads_seen'); setStage('done') }}>
        <h2 id="zk-pop-title" className="text-2xl font-extrabold">No more ads</h2>
        <p className="mt-2 text-muted">Zenkai on the web no longer shows ads.</p>
        <form method="dialog"><button className="mt-5 h-12 w-full rounded-full bg-foreground font-bold text-background">Yay!</button></form>
      </dialog>
    )
  return (
    <div className={`zk-intro ${stage === 'newyear' && leavingNy ? 'ny-intro-leaving' : ''}`}>
      {stage === 'newyear' ? (
        <div className={`ny-splash ${leavingNy ? 'is-leaving' : ''}`}>
          <canvas ref={fwCanvas} aria-hidden className="pointer-events-none absolute inset-0 z-10 size-full" />
          <div aria-hidden className="ny-circle ny-circle-a" />
          <div aria-hidden className="ny-circle ny-circle-b" />
          <div aria-hidden className="ny-circle ny-circle-c" />
          <div aria-hidden className="ny-sun" />
          <p className="ny-splash-year z-20">{YEAR}</p>
          <h2 className="z-20">{Date.now() < MIDNIGHT ? 'See you next year' : 'Happy New Year'}</h2>
          <p className="ny-splash-sub z-20">from Zenkai</p>
          <button
            type="button"
            onClick={triggerNewYearEnter}
            className="ny-enter-btn z-20"
          >
            <span>Happy New Year {YEAR}</span>
            <span aria-hidden className="ny-enter-arrow">→</span>
          </button>
        </div>
      ) : stage === 'video' ? (
        <video ref={video} src="/intro.mp4" playsInline preload="auto" onEnded={finish} onError={finish} className="h-full w-full object-contain" />
      ) : (
        <svg viewBox="180 320 660 390" className="w-3/5 max-w-sm" aria-label="Zenkai">
          <path pathLength={1} fill="#f0f0f0" d="M411 340H716L336 637H638L747 565L636 684H205L590 387H410L315 450Z" />
          <path pathLength={1} fill="#a3a3a3" d="M753 340H820L450 620H387Z" />
        </svg>
      )}
      {stage !== 'newyear' && (
        <button type="button" onClick={finish} className="absolute bottom-6 right-4 rounded-full bg-white/15 px-5 py-2.5 text-sm font-semibold text-white">Skip</button>
      )}
    </div>
  )
}
