import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Crown, Gamepad2, Maximize2, Minimize2, Timer, Trophy, Volume2, VolumeX } from 'lucide-react'
import { GameLeaderboard } from '../components/games/GameLeaderboard'
import { NeonHyperdriveGame } from '../components/games/NeonHyperdriveGame'
import { SkyFlap3DGame } from '../components/games/SkyFlap3DGame'
import { useAuth } from '../context/AuthContext'
import {
  fetchGameLeaderboard,
  fetchNyGauntletEvent,
  onGameScoreUpdated,
  syncGameHighScore,
  type GameLeaderboardRow,
  type NyGauntletEventConfig,
} from '../lib/games/gameLeaderboard'
import { getBestScore, type PbrQuality } from '../lib/games/pbrEngine'
import { redeemPromoCode } from '../lib/wallet'
import { toast } from '../lib/toast'
import { cn } from '../lib/utils'

type GameId = 'neon-hyperdrive' | 'sky-flap-3d' | 'project-shadow'

interface GameMeta {
  id: GameId
  title: string
  category: 'arcade' | 'fps'
  tagline: string
  controls: string
  accent: string
  specs: string[]
}

const GAMES: GameMeta[] = [
  {
    id: 'neon-hyperdrive',
    title: 'Neon Hyperdrive',
    category: 'arcade',
    tagline: 'Endless 3D road racer with random curves, hills, fuel cans and speed pads.',
    controls: 'A / D or ← / → to steer',
    accent: 'from-cyan-500/25 via-rose-500/15 to-transparent',
    specs: ['Endless Track', 'GPU Particles', 'Single Sun Light'],
  },
  {
    id: 'sky-flap-3d',
    title: 'Sky Flap 3D',
    category: 'arcade',
    tagline: '3D reimagining of Sky Flap with brushed-emerald pillars, cyber-bird model, and reflective water floor.',
    controls: 'Click, Tap, or Space to Flap',
    accent: 'from-emerald-500/25 via-sky-500/15 to-transparent',
    specs: ['Brushed Metal', 'Water Clearcoat', 'Point Lighting'],
  },
  {
    id: 'project-shadow',
    title: 'Project Shadow',
    category: 'fps',
    tagline: 'Tactical 3D first-person shooter with 6 weapons, variable scopes, and combat missions.',
    controls: 'WASD Move · Mouse Aim / Click Shoot · R Reload · Space Jump · 1-6 Weapons',
    accent: 'from-amber-500/25 via-rose-500/15 to-transparent',
    specs: ['3D FPS', 'Tactical Scopes', '6 Weapons'],
  },
]

/** A game that fails shows its error here instead of taking down the whole page. */
class GameBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
  render() {
    if (!this.state.error) return this.props.children
    return <p className="grid h-full place-items-center p-6 text-center text-sm text-white">Game failed to start: {this.state.error}</p>
  }
}

const PRIZE_CODES = ['NY27WIN1ST', 'NY27WIN2ND', 'NY27WIN3RD'] as const
const PRIZE_AMOUNTS = [20000, 15000, 10000] as const

function Ny27RaceEventBar() {
  const { user } = useAuth()
  const [ev, setEv] = useState<NyGauntletEventConfig | null>(null)
  const [top3, setTop3] = useState<GameLeaderboardRow[]>([])
  const [secsLeft, setSecsLeft] = useState<number | null>(null)
  const [preSecs, setPreSecs] = useState<number | null>(null)
  const [claimMsg, setClaimMsg] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      const cfg = await fetchNyGauntletEvent()
      setEv(cfg)
      if (!cfg) return
      const lb = await fetchGameLeaderboard(cfg.game_id, user?.id).catch(() => ({ rows: [], myEntry: null }))
      const excluded = new Set(cfg.excluded_user_ids || [])
      setTop3(lb.rows.filter((r) => !excluded.has(r.userId)).slice(0, 3))
    }
    void load()
    const unsub = onGameScoreUpdated(() => void load())
    const poll = window.setInterval(() => void load(), 8000)
    return () => { unsub(); window.clearInterval(poll) }
  }, [user?.id])

  useEffect(() => {
    if (!ev || ev.status !== 'active' || !ev.ends_at) {
      setSecsLeft(null)
      setPreSecs(null)
      return
    }
    const startMs = ev.starts_at ? new Date(ev.starts_at).getTime() : 0
    const endMs = new Date(ev.ends_at).getTime()
    const tick = () => {
      const now = Date.now()
      if (startMs && now < startMs) {
        setPreSecs(Math.max(0, Math.ceil((startMs - now) / 1000)))
        setSecsLeft(null)
      } else {
        setPreSecs(null)
        setSecsLeft(Math.max(0, Math.floor((endMs - now) / 1000)))
      }
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [ev])

  useEffect(() => {
    if (!ev || ev.status !== 'active' || secsLeft !== 0 || !user?.id || top3.length === 0) return
    const idx = top3.findIndex((r) => r.userId === user.id)
    if (idx < 0 || idx > 2) return
    const k = `zk_ny27_claimed_${user.id}`
    try { const prev = localStorage.getItem(k); if (prev) { setClaimMsg(prev); return } } catch {}
    void redeemPromoCode(PRIZE_CODES[idx])
      .then((res) => {
        const msg = `Rank #${idx + 1} Winner! +${res.coin_amount.toLocaleString()} ZC added to your account`
        setClaimMsg(msg)
        try { localStorage.setItem(k, msg) } catch {}
        toast(msg, 'success')
      })
      .catch((err) => {
        if (String(err?.message || '').toLowerCase().includes('already')) {
          const msg = `Rank #${idx + 1} Prize (+${PRIZE_AMOUNTS[idx].toLocaleString()} ZC) claimed!`
          setClaimMsg(msg)
          try { localStorage.setItem(k, msg) } catch {}
        }
      })
  }, [ev, secsLeft, top3, user?.id])

  if (!ev) return null
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  const timerLabel =
    ev.status === 'waiting'
      ? 'Starts Soon'
      : preSecs !== null && preSecs > 0
        ? `Starts in ${fmt(preSecs)}`
        : secsLeft === 0 || ev.status === 'ended'
          ? 'ENDED'
          : secsLeft !== null
            ? `${fmt(secsLeft)} left`
            : '--:--'

  return (
    <div className="mb-6 rounded-2xl border border-amber-400/25 bg-card/70 p-4 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crown className="size-4 text-amber-400" />
          <span className="font-display text-sm font-bold">New Year 2027 · Neon Hyperdrive 10m Event</span>
          <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
            20k · 15k · 10k ZC
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1 font-mono text-xs font-bold text-amber-300">
          <Timer className="size-3.5" /> {timerLabel}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        Scores add up every run during the 10-minute event. Top 3 players receive Zenkai Coins directly in their wallet.
      </p>
      {claimMsg && (
        <div className="mt-2.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300">
          {claimMsg}
        </div>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((i) => {
          const r = top3[i]
          return (
            <div key={i} className="flex items-center justify-between rounded-xl border border-border/70 bg-background/50 px-3 py-2 text-xs">
              <span className="truncate font-semibold">
                #{i + 1} · {r ? `${r.name} (${r.highScore.toLocaleString()} pts)` : 'Open Slot'}
              </span>
              <span className="shrink-0 font-mono font-bold text-amber-300">{PRIZE_AMOUNTS[i].toLocaleString()} ZC</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function GameZonePage() {
  const [searchParams] = useSearchParams()
  const initialGame = searchParams.get('game') as GameId | null
  const [selected, setSelected] = useState<GameId>(
    initialGame && GAMES.some((g) => g.id === initialGame) ? initialGame : 'neon-hyperdrive',
  )
  const [quality, setQuality] = useState<PbrQuality>('ultra')
  const [sound, setSound] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = 'Game Zone — Zenkai'
    for (const g of GAMES) {
      const localBest = getBestScore(g.id)
      if (localBest > 0) void syncGameHighScore(g.id, localBest)
    }
  }, [])

  useEffect(() => {
    const onFs = () => {
      const fs = Boolean(document.fullscreenElement)
      setIsFullscreen(fs)
      if (!fs) {
        try { (screen.orientation as unknown as { unlock?: () => void })?.unlock?.() } catch {}
      }
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const toggleFullscreen = async () => {
    const el = stageRef.current
    if (!el) return
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {})
    } else {
      await el.requestFullscreen?.().catch(() => {})
      try {
        await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')
      } catch {}
    }
  }

  const activeGame = GAMES.find((g) => g.id === selected) ?? GAMES[0]

  return (
    <main className="mx-auto w-full max-w-7xl overflow-x-hidden px-3 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-16">
      {/* Header */}
      <div className="mb-5 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 inline-flex items-center gap-1.5 eyebrow text-accent">
            <Gamepad2 className="size-3.5" /> Zenkai Arcade
          </p>
          <h1 className="font-display text-2xl font-black tracking-tight sm:text-4xl">3D Game Zone</h1>
          <p className="mt-1 max-w-2xl text-xs text-muted sm:mt-1.5 sm:text-sm">
            Real-time WebGL 3D games with Physically Based Rendering, procedural normal &amp; roughness maps, clearcoat reflections, and soft shadows.
          </p>
        </div>
      </div>

      {/* Main 3D Stage */}
      {selected === 'neon-hyperdrive' && <Ny27RaceEventBar />}
      <section
        ref={stageRef}
        className={cn(
          'w-full max-w-full overflow-hidden border border-border bg-card/60 shadow-2xl shadow-black/40 backdrop-blur',
          isFullscreen
            ? 'flex h-[100dvh] w-screen flex-col rounded-none border-0 bg-black'
            : 'mb-8 rounded-2xl sm:mb-10 sm:rounded-3xl',
        )}
      >
        <div className={cn('flex items-center justify-between gap-2 border-b border-border/70 px-3 sm:px-6', isFullscreen ? 'py-1.5' : 'py-2.5 sm:py-3')}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                {activeGame.category}
              </span>
              <h2 className="truncate font-display text-sm font-bold sm:text-lg">{activeGame.title}</h2>
            </div>
            {!isFullscreen && <p className="mt-0.5 truncate text-[11px] text-muted sm:text-xs">{activeGame.controls}</p>}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {selected !== 'project-shadow' && (
              <button
                type="button"
                onClick={() => setQuality((q) => (q === 'ultra' ? 'balanced' : 'ultra'))}
                className="rounded-full border border-border bg-background/60 px-2.5 py-1 text-[11px] font-semibold text-foreground/90 transition hover:border-accent sm:px-3 sm:py-1.5 sm:text-xs"
                title="Toggle shadow and resolution quality"
              >
                {quality === 'ultra' ? 'High' : 'Low'}
              </button>
            )}
            {selected !== 'project-shadow' && (
              <button
                type="button"
                onClick={() => setSound((s) => !s)}
                aria-label={sound ? 'Mute sound' : 'Unmute sound'}
                className="grid size-8 place-items-center rounded-full border border-border bg-background/60 text-foreground/80 transition hover:border-accent hover:text-foreground"
              >
                {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="grid size-8 place-items-center rounded-full border border-border bg-background/60 text-foreground/80 transition hover:border-accent hover:text-foreground"
            >
              {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
          </div>
        </div>

        <div onContextMenu={(e) => e.preventDefault()} style={{ userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' }} className={cn('w-full bg-black', isFullscreen ? 'min-h-0 flex-1' : 'h-[56dvh] min-h-[340px] max-h-[640px] sm:h-auto sm:aspect-[16/10]')}>
          <GameBoundary key={`${selected}-${quality}`}>
            {selected === 'neon-hyperdrive' && <NeonHyperdriveGame key={`nh-${quality}`} quality={quality} sound={sound} />}
            {selected === 'sky-flap-3d' && <SkyFlap3DGame key={`sf-${quality}`} quality={quality} sound={sound} />}
            {selected === 'project-shadow' && (
              <iframe
                src="/games/project-shadow.html"
                title="Project Shadow"
                allow="fullscreen; pointer-lock; autoplay"
                allowFullScreen
                className="h-full w-full border-0"
              />
            )}
          </GameBoundary>
        </div>
      </section>

      {/* Game Selector Grid */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold tracking-tight">Choose a Game</h2>
          <span className="text-xs text-muted">{GAMES.length} playable 3D titles</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GAMES.map((g) => {
            const active = g.id === selected
            const bestScore = getBestScore(g.id)
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelected(g.id)}
                className={cn(
                  'group relative overflow-hidden rounded-2xl border p-5 text-left transition-all active:scale-[0.99]',
                  active
                    ? 'border-accent bg-card shadow-lg shadow-accent/10 ring-1 ring-accent/40'
                    : 'border-border bg-card/50 hover:border-foreground/25 hover:bg-card/80',
                )}
              >
                <div className={cn('pointer-events-none absolute inset-0 bg-gradient-to-br opacity-80', g.accent)} />
                <div className="relative z-10 flex h-full flex-col justify-between gap-4">
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground/80">
                        {g.category}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-mono text-muted">
                        <Trophy className="size-3.5 text-amber-400" /> {bestScore}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-extrabold">{g.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">{g.tagline}</p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {g.specs.map((sp) => (
                      <span
                        key={sp}
                        className="rounded-md border border-border/80 bg-background/50 px-2 py-0.5 text-[10px] font-medium text-foreground/75"
                      >
                        {sp}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <GameLeaderboard activeGame={selected} />
    </main>
  )
}
