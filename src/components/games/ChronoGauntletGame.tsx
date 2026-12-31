import { useCallback, useEffect, useRef, useState } from 'react'
import { Crown, Flame, Shield, Sparkles, Timer, Trophy } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  addCumulativeGameScore,
  fetchGameLeaderboard,
  fetchNyGauntletEvent,
  onGameScoreUpdated,
  type GameLeaderboardRow,
} from '../../lib/games/gameLeaderboard'
import { redeemPromoCode } from '../../lib/wallet'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/utils'

const GAME_ID = 'chrono-gauntlet-2027'
const PRIZE_CODES = ['NY27WIN1ST', 'NY27WIN2ND', 'NY27WIN3RD'] as const
const PRIZE_AMOUNTS = [20000, 15000, 10000] as const

interface Hazard {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  homing: boolean
  life: number
}

interface Laser {
  x1: number
  y1: number
  x2: number
  y2: number
  warn: number
  active: number
}

interface Orb {
  x: number
  y: number
  r: number
  pulse: number
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  color: string
}

export function ChronoGauntletGame({ sound = true }: { sound?: boolean }) {
  const { user } = useAuth()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scoreTextRef = useRef<HTMLSpanElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [runScore, setRunScore] = useState(0)
  const [totalScore, setTotalScore] = useState(0)
  const [combo, setCombo] = useState(1)
  const [hp, setHp] = useState(2)
  const [top3, setTop3] = useState<GameLeaderboardRow[]>([])
  const [myRank, setMyRank] = useState<number | null>(null)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [secsLeft, setSecsLeft] = useState<number | null>(null)
  const [claimBanner, setClaimBanner] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const soundRef = useRef(sound)
  soundRef.current = sound
  const acRef = useRef<AudioContext | null>(null)

  const beep = useCallback((freq: number, dur = 0.08, vol = 0.08, type: OscillatorType = 'triangle') => {
    if (!soundRef.current) return
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      if (!acRef.current) acRef.current = new AC()
      const ac = acRef.current
      if (ac.state !== 'running') void ac.resume()
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, ac.currentTime)
      g.gain.setValueAtTime(vol, ac.currentTime)
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur)
      o.connect(g).connect(ac.destination)
      o.start()
      o.stop(ac.currentTime + dur)
    } catch {}
  }, [])

  const loadEventAndBoard = useCallback(async () => {
    const [ev, lb] = await Promise.all([
      fetchNyGauntletEvent(),
      fetchGameLeaderboard(GAME_ID, user?.id).catch(() => ({ rows: [], myEntry: null })),
    ])
    if (ev?.ends_at) {
      const ms = new Date(ev.ends_at).getTime()
      if (Number.isFinite(ms)) setEndsAt(ms)
    }
    setTop3(lb.rows.slice(0, 3))
    if (lb.myEntry) {
      setTotalScore(lb.myEntry.row.highScore)
      setMyRank(lb.myEntry.rank)
    }
  }, [user?.id])

  useEffect(() => {
    void loadEventAndBoard()
    const unsub = onGameScoreUpdated((id) => {
      if (id === GAME_ID) void loadEventAndBoard()
    })
    const poll = window.setInterval(() => void loadEventAndBoard(), 8000)
    return () => {
      unsub()
      window.clearInterval(poll)
    }
  }, [loadEventAndBoard])

  // 10-minute event countdown + automatic top-3 direct coin payout when ended
  useEffect(() => {
    if (!endsAt) return
    const tick = () => {
      const rem = Math.max(0, Math.floor((endsAt - Date.now()) / 1000))
      setSecsLeft(rem)
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [endsAt])

  useEffect(() => {
    if (secsLeft !== 0 || !user?.id || top3.length === 0) return
    const idx = top3.findIndex((r) => r.userId === user.id)
    if (idx < 0 || idx > 2) return
    const claimKey = `zk_ny27_claimed_${user.id}`
    try {
      const prev = localStorage.getItem(claimKey)
      if (prev) {
        setClaimBanner(prev)
        return
      }
    } catch {}

    const code = PRIZE_CODES[idx]
    const amt = PRIZE_AMOUNTS[idx]
    void redeemPromoCode(code)
      .then((res) => {
        const msg = `Rank #${idx + 1} Winner! +${res.coin_amount.toLocaleString()} ZC added to your wallet`
        setClaimBanner(msg)
        try { localStorage.setItem(claimKey, msg) } catch {}
        toast(msg, 'success')
      })
      .catch((err) => {
        const msg = String(err?.message || '')
        if (msg.toLowerCase().includes('already')) {
          const doneMsg = `Rank #${idx + 1} Prize (+${amt.toLocaleString()} ZC) already claimed!`
          setClaimBanner(doneMsg)
          try { localStorage.setItem(claimKey, doneMsg) } catch {}
        }
      })
  }, [secsLeft, top3, user?.id])

  const eventEnded = secsLeft === 0

  // Game loop refs
  const stateRef = useRef({
    running: false,
    px: 0,
    py: 0,
    tx: 0,
    ty: 0,
    hasPointer: false,
    keys: new Set<string>(),
    hp: 2,
    invuln: 0,
    shake: 0,
    elapsed: 0,
    score: 0,
    combo: 1,
    comboTimer: 0,
    spawnTimer: 0,
    laserTimer: 1.4,
    hazards: [] as Hazard[],
    lasers: [] as Laser[],
    orbs: [] as Orb[],
    sparks: [] as Spark[],
    touchPrev: null as { id: number; x: number; y: number } | null,
  })

  const startRun = useCallback(() => {
    const cv = canvasRef.current
    if (!cv) return
    const w = cv.clientWidth || 640
    const h = cv.clientHeight || 400
    const s = stateRef.current
    s.running = true
    s.px = w / 2
    s.py = h / 2
    s.tx = w / 2
    s.ty = h / 2
    s.hasPointer = false
    s.hp = 2
    s.invuln = 0.8
    s.shake = 0
    s.elapsed = 0
    s.score = 0
    s.combo = 1
    s.comboTimer = 0
    s.spawnTimer = 0.4
    s.laserTimer = 1.6
    s.hazards = []
    s.lasers = []
    s.orbs = [{ x: w * 0.25, y: h * 0.3, r: 9, pulse: 0 }, { x: w * 0.75, y: h * 0.7, r: 9, pulse: 1.5 }]
    s.sparks = []
    s.touchPrev = null
    setHp(2)
    setCombo(1)
    setRunScore(0)
    setPhase('playing')
    beep(520, 0.1, 0.09)
  }, [beep])

  const finishRun = useCallback(async (finalRunScore: number) => {
    setPhase('over')
    setRunScore(finalRunScore)
    beep(160, 0.25, 0.12, 'sawtooth')
    if (finalRunScore > 0 && user?.id && !eventEnded) {
      setSaving(true)
      const updated = await addCumulativeGameScore(GAME_ID, finalRunScore)
      if (updated !== null) setTotalScore(updated)
      setSaving(false)
      void loadEventAndBoard()
    }
  }, [beep, eventEnded, loadEventAndBoard, user?.id])

  useEffect(() => {
    const cv = canvasRef.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        if (stateRef.current.running) e.preventDefault()
      }
      stateRef.current.keys.add(e.key.toLowerCase())
      stateRef.current.hasPointer = false
    }
    const onKeyUp = (e: KeyboardEvent) => {
      stateRef.current.keys.delete(e.key.toLowerCase())
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    let raf = 0
    let last = performance.now()
    let drewIdle = false

    const drawBg = (w: number, h: number) => {
      ctx.fillStyle = '#07080d'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = 'rgba(255,255,255,0.04)'
      ctx.lineWidth = 1
      const gSize = 48
      ctx.beginPath()
      for (let gx = 0; gx < w; gx += gSize) {
        ctx.moveTo(gx, 0); ctx.lineTo(gx, h)
      }
      for (let gy = 0; gy < h; gy += gSize) {
        ctx.moveTo(0, gy); ctx.lineTo(w, gy)
      }
      ctx.stroke()
    }

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = cv.clientWidth || 640
      const h = cv.clientHeight || 400
      const resized = cv.width !== Math.floor(w * dpr) || cv.height !== Math.floor(h * dpr)
      if (resized) {
        cv.width = Math.floor(w * dpr)
        cv.height = Math.floor(h * dpr)
        drewIdle = false
      }

      const s = stateRef.current
      if (!s.running) {
        if (!drewIdle) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          drawBg(w, h)
          drewIdle = true
        }
        raf = requestAnimationFrame(step)
        return
      }
      drewIdle = false
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawBg(w, h)

      if (s.running) {
        s.elapsed += dt
        const diff = 1 + s.elapsed * 0.055 // ramps up briskly

        // Keyboard movement
        let kx = 0
        let ky = 0
        if (s.keys.has('a') || s.keys.has('arrowleft')) kx -= 1
        if (s.keys.has('d') || s.keys.has('arrowright')) kx += 1
        if (s.keys.has('w') || s.keys.has('arrowup')) ky -= 1
        if (s.keys.has('s') || s.keys.has('arrowdown')) ky += 1
        if (kx || ky) {
          const len = Math.hypot(kx, ky)
          const spd = 340
          s.px += (kx / len) * spd * dt
          s.py += (ky / len) * spd * dt
          s.tx = s.px
          s.ty = s.py
        } else if (s.hasPointer) {
          const lerp = Math.min(1, dt * 18)
          s.px += (s.tx - s.px) * lerp
          s.py += (s.ty - s.py) * lerp
        }
        s.px = Math.max(14, Math.min(w - 14, s.px))
        s.py = Math.max(14, Math.min(h - 14, s.py))

        if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt)
        if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 20)
        if (s.comboTimer > 0) {
          s.comboTimer -= dt
          if (s.comboTimer <= 0 && s.combo > 1) {
            s.combo = 1
            setCombo(1)
          }
        }

        // Survival points (direct DOM update to avoid 60fps React re-renders)
        s.score += dt * 14 * s.combo
        if (scoreTextRef.current) {
          scoreTextRef.current.textContent = Math.floor(s.score).toLocaleString()
        }

        // Spawn hazards from edges
        s.spawnTimer -= dt
        if (s.spawnTimer <= 0) {
          s.spawnTimer = Math.max(0.24, 0.85 - s.elapsed * 0.015)
          const side = Math.floor(Math.random() * 4)
          const sx = side === 0 ? Math.random() * w : side === 1 ? w + 18 : side === 2 ? Math.random() * w : -18
          const sy = side === 0 ? -18 : side === 1 ? Math.random() * h : side === 2 ? h + 18 : Math.random() * h
          const ang = Math.atan2(s.py - sy, s.px - sx) + (Math.random() - 0.5) * 0.45
          const spd = (155 + Math.random() * 115) * Math.min(2.3, diff)
          const homing = s.elapsed > 5 && Math.random() < 0.32
          s.hazards.push({
            x: sx,
            y: sy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            r: homing ? 7.5 : 6 + Math.random() * 4,
            homing,
            life: 7,
          })
        }

        // Spawn telegraphed lasers
        s.laserTimer -= dt
        if (s.laserTimer <= 0) {
          s.laserTimer = Math.max(0.85, 2.2 - s.elapsed * 0.025)
          const horiz = Math.random() < 0.5
          if (horiz) {
            const y = 30 + Math.random() * (h - 60)
            s.lasers.push({ x1: 0, y1: y, x2: w, y2: y, warn: 0.65, active: 0.32 })
          } else {
            const x = 30 + Math.random() * (w - 60)
            s.lasers.push({ x1: x, y1: 0, x2: x, y2: h, warn: 0.65, active: 0.32 })
          }
        }

        const takeHit = () => {
          if (s.invuln > 0) return
          s.hp -= 1
          s.invuln = 0.85
          s.shake = 10
          s.combo = 1
          setCombo(1)
          setHp(s.hp)
          for (let i = 0; i < 18; i++) {
            const a = Math.random() * Math.PI * 2
            const sp = 80 + Math.random() * 180
            s.sparks.push({ x: s.px, y: s.py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5, color: '#fb7185' })
          }
          if (s.hp <= 0) {
            s.running = false
            void finishRun(Math.floor(s.score))
          } else {
            beep(220, 0.14, 0.11, 'sawtooth')
          }
        }

        // Update & draw lasers
        for (let i = s.lasers.length - 1; i >= 0; i--) {
          const l = s.lasers[i]
          if (l.warn > 0) {
            l.warn -= dt
            ctx.save()
            ctx.setLineDash([8, 8])
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)'
            ctx.lineWidth = 2
            ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke()
            ctx.restore()
          } else if (l.active > 0) {
            l.active -= dt
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)'
            ctx.lineWidth = 13
            ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke()
            ctx.strokeStyle = '#fb7185'
            ctx.lineWidth = 5
            ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke()
            // Point-to-segment distance
            const dx = l.x2 - l.x1
            const dy = l.y2 - l.y1
            const t = Math.max(0, Math.min(1, ((s.px - l.x1) * dx + (s.py - l.y1) * dy) / (dx * dx + dy * dy || 1)))
            const dist = Math.hypot(s.px - (l.x1 + t * dx), s.py - (l.y1 + t * dy))
            if (dist < 12) takeHit()
          } else {
            s.lasers.splice(i, 1)
          }
        }

        // Update & draw hazards
        for (let i = s.hazards.length - 1; i >= 0; i--) {
          const hz = s.hazards[i]
          hz.life -= dt
          if (hz.homing) {
            const ang = Math.atan2(s.py - hz.y, s.px - hz.x)
            const spd = Math.hypot(hz.vx, hz.vy)
            hz.vx += Math.cos(ang) * 210 * dt
            hz.vy += Math.sin(ang) * 210 * dt
            const cur = Math.hypot(hz.vx, hz.vy) || 1
            hz.vx = (hz.vx / cur) * spd
            hz.vy = (hz.vy / cur) * spd
          }
          hz.x += hz.vx * dt
          hz.y += hz.vy * dt
          if (hz.life <= 0 || hz.x < -60 || hz.x > w + 60 || hz.y < -60 || hz.y > h + 60) {
            s.hazards.splice(i, 1)
            continue
          }
          ctx.fillStyle = hz.homing ? '#f59e0b' : '#f43f5e'
          ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2); ctx.fill()
          if (Math.hypot(hz.x - s.px, hz.y - s.py) < hz.r + 9) takeHit()
        }

        // Update & draw gold orbs
        while (s.orbs.length < 2) {
          s.orbs.push({ x: 36 + Math.random() * (w - 72), y: 36 + Math.random() * (h - 72), r: 9, pulse: Math.random() * 3 })
        }
        for (let i = s.orbs.length - 1; i >= 0; i--) {
          const o = s.orbs[i]
          o.pulse += dt * 4
          const pr = o.r + Math.sin(o.pulse) * 2
          ctx.fillStyle = 'rgba(250, 204, 21, 0.25)'
          ctx.beginPath(); ctx.arc(o.x, o.y, pr + 5, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = '#facc15'
          ctx.beginPath(); ctx.arc(o.x, o.y, pr, 0, Math.PI * 2); ctx.fill()
          if (Math.hypot(o.x - s.px, o.y - s.py) < o.r + 13) {
            s.combo = Math.min(5, s.combo + 1)
            s.comboTimer = 4.5
            s.score += 40 * s.combo
            setCombo(s.combo)
            if (scoreTextRef.current) {
              scoreTextRef.current.textContent = Math.floor(s.score).toLocaleString()
            }
            beep(660 + s.combo * 80, 0.07, 0.08)
            for (let j = 0; j < 10; j++) {
              const a = Math.random() * Math.PI * 2
              const sp = 60 + Math.random() * 120
              s.sparks.push({ x: o.x, y: o.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35, color: '#facc15' })
            }
            s.orbs.splice(i, 1)
          }
        }

        // Sparks
        for (let i = s.sparks.length - 1; i >= 0; i--) {
          const sp = s.sparks[i]
          sp.life -= dt
          sp.x += sp.vx * dt
          sp.y += sp.vy * dt
          if (sp.life <= 0) { s.sparks.splice(i, 1); continue }
          ctx.globalAlpha = Math.max(0, sp.life * 2)
          ctx.fillStyle = sp.color
          ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4)
        }
        ctx.globalAlpha = 1

        // Draw Player Core
        const blink = s.invuln > 0 && Math.floor(s.invuln * 18) % 2 === 0
        if (!blink) {
          if (s.hp >= 2) {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)'
            ctx.lineWidth = 2.5
            ctx.beginPath(); ctx.arc(s.px, s.py, 15, 0, Math.PI * 2); ctx.stroke()
          }
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)'
          ctx.beginPath(); ctx.arc(s.px, s.py, 13, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = '#ffffff'
          ctx.beginPath(); ctx.arc(s.px, s.py, 9.5, 0, Math.PI * 2); ctx.fill()
        }
      }

      raf = requestAnimationFrame(step)
    }

    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [beep, finishRun])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stateRef.current
    if (!s.running) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (e.pointerType === 'touch') {
      s.touchPrev = { id: e.pointerId, x: e.clientX, y: e.clientY }
    } else {
      s.hasPointer = true
      s.tx = e.clientX - rect.left
      s.ty = e.clientY - rect.top
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stateRef.current
    if (!s.running) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (e.pointerType === 'touch') {
      if (s.touchPrev && s.touchPrev.id === e.pointerId) {
        const dx = e.clientX - s.touchPrev.x
        const dy = e.clientY - s.touchPrev.y
        s.px = Math.max(14, Math.min(rect.width - 14, s.px + dx * 1.15))
        s.py = Math.max(14, Math.min(rect.height - 14, s.py + dy * 1.15))
        s.tx = s.px
        s.ty = s.py
        s.hasPointer = false
        s.touchPrev = { id: e.pointerId, x: e.clientX, y: e.clientY }
      }
    } else {
      s.hasPointer = true
      s.tx = e.clientX - rect.left
      s.ty = e.clientY - rect.top
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stateRef.current.touchPrev?.id === e.pointerId) {
      stateRef.current.touchPrev = null
    }
  }

  const fmtTime = (sec: number | null) => {
    if (sec === null) return '--:--'
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }

  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-[#07080d] text-white">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
        className="block h-full w-full cursor-crosshair"
      />

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-4">
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/70 px-3 py-1 backdrop-blur">
          <Timer className={cn('size-3.5', eventEnded ? 'text-rose-400' : 'text-amber-400')} />
          <span className="font-mono text-xs font-bold">{eventEnded ? 'ENDED' : fmtTime(secsLeft)}</span>
          <span className="hidden text-[11px] text-white/60 sm:inline">10m Event</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/70 px-2.5 py-1 text-xs backdrop-blur">
            <Shield className={cn('size-3.5', hp >= 2 ? 'text-sky-400' : 'text-white/25')} />
            <Flame className={cn('size-3.5', hp >= 1 ? 'text-rose-400' : 'text-white/25')} />
          </div>
          <div className="rounded-full border border-amber-400/30 bg-black/75 px-3 py-1 font-mono text-xs font-bold text-amber-300 backdrop-blur">
            <span ref={scoreTextRef}>{runScore.toLocaleString()}</span> <span className="text-[10px] text-amber-200/70">x{combo}</span>
          </div>
          <div className="rounded-full border border-white/10 bg-black/75 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur">
            Total: {totalScore.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Live Top 3 Mini-Bar (Bottom Left) */}
      {top3.length > 0 && (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 hidden flex-col gap-1 rounded-xl border border-white/10 bg-black/70 p-2 text-[11px] backdrop-blur sm:flex">
          <div className="flex items-center gap-1 font-bold text-amber-300">
            <Crown className="size-3" /> Top 3 (20k / 15k / 10k ZC)
          </div>
          {top3.map((r, i) => (
            <div key={r.userId} className="flex items-center justify-between gap-4 font-mono">
              <span className="truncate max-w-[120px] text-white/85">#{i + 1} {r.name}</span>
              <span className="text-amber-200">{r.highScore.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}

      {/* Ready / Game Over Overlay */}
      {phase !== 'playing' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0e1018]/95 p-5 text-center shadow-2xl">
            <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="size-3.5" /> New Year 2027 · 10-Min Event
            </div>
            <h3 className="font-display text-2xl font-black tracking-tight">
              {phase === 'ready' ? 'Chrono Gauntlet' : eventEnded ? 'Event Finished!' : 'Core Shattered'}
            </h3>
            <p className="mt-1 text-xs text-white/70">
              {phase === 'ready'
                ? 'Dodge lasers & seekers, grab gold shards. Every run adds to your total score!'
                : `Run: +${runScore.toLocaleString()} pts · Total: ${totalScore.toLocaleString()} pts${myRank ? ` (#${myRank})` : ''}`}
            </p>

            {claimBanner && (
              <div className="mt-3 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300">
                {claimBanner}
              </div>
            )}

            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-black/40 p-2 text-[11px]">
              <div><span className="block font-bold text-amber-300">#1</span>20,000 ZC</div>
              <div><span className="block font-bold text-slate-200">#2</span>15,000 ZC</div>
              <div><span className="block font-bold text-amber-600">#3</span>10,000 ZC</div>
            </div>

            {!user && (
              <p className="mt-2.5 text-[11px] text-rose-300">
                Sign in to save cumulative score &amp; receive Top 3 Zenkai Coins directly.
              </p>
            )}

            <p className="mt-2.5 text-[11px] text-white/55">
              Phone: Drag anywhere · Desktop: Mouse or WASD / Arrows
            </p>

            <button
              type="button"
              onClick={startRun}
              disabled={saving}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-extrabold text-black transition hover:bg-amber-300 active:scale-[0.98]"
            >
              <Trophy className="size-4" />
              {phase === 'ready' ? 'Start Challenge' : eventEnded ? 'Practice Again' : 'Play Again (Add Score)'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
