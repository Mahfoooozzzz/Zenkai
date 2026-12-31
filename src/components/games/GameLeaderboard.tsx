import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Crown, Trophy } from 'lucide-react'
import { Avatar } from '../Avatar'
import { TextEffectRenderer } from '../ascension/TextEffectRenderer'
import { ascensionCell, getAscensionState } from '../../lib/ascension/ascensionStore'
import { useAuth } from '../../context/AuthContext'
import { fetchGameLeaderboard, onGameScoreUpdated, type GameLeaderboardData, type GameLeaderboardRow } from '../../lib/games/gameLeaderboard'
import { useNameStyles, type NameStyle } from '../../lib/nameStyles'
import { cn } from '../../lib/utils'

function useOwnStyle(active: boolean): NameStyle | undefined {
  const [s, setS] = useState(getAscensionState())
  useEffect(() => (active ? ascensionCell.subscribe(() => setS(getAscensionState())) : undefined), [active])
  return active ? { effect: s.equippedTextEffect, font: s.equippedFontStyle, color: s.equippedNameColor === 'default' ? null : s.equippedNameColor } : undefined
}

function ScoreRow({ r, rank, st, me, big }: { r: GameLeaderboardRow; rank: number; st?: NameStyle; me: boolean; big: boolean }) {
  const own = useOwnStyle(me)
  const s = own ?? st
  return (
    <Link
      to={`/u/${r.username}`}
      className={cn('relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-foreground/5', me && 'bg-foreground/5')}
    >
      {me && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent" />}
      <span className={cn('flex min-w-8 shrink-0 items-center justify-center font-display text-sm font-black tabular-nums', rank <= 3 ? 'text-amber-400' : 'text-muted')}>
        {rank === 1 ? <Crown className="size-4 text-amber-400" /> : rank}
      </span>
      <Avatar name={r.name} src={r.avatar} frame={r.frame} size={big ? 46 : 40} />
      <span className="min-w-0 flex-1">
        <span className="block py-0.5 text-sm font-semibold">
          <TextEffectRenderer
            text={r.name}
            effectId={s?.effect ?? 'none'}
            fontId={s?.font ?? 'default'}
            colorId={s?.color ?? 'default'}
            fallbackClass="text-foreground"
          />
        </span>
      </span>
      <span className="shrink-0 text-right font-mono text-base font-black tabular-nums text-foreground">
        {r.highScore.toLocaleString()}
      </span>
    </Link>
  )
}

const BOARD_GAMES = [
  { id: 'neon-hyperdrive-ny27', label: 'NY27 Event' },
  { id: 'neon-hyperdrive', label: 'Neon Hyperdrive' },
  { id: 'sky-flap-3d', label: 'Sky Flap 3D' },
] as const

export function GameLeaderboard({ activeGame }: { activeGame: string }) {
  const { user } = useAuth()
  const [boardGame, setBoardGame] = useState(activeGame === 'neon-hyperdrive' ? 'neon-hyperdrive-ny27' : activeGame)
  const [data, setData] = useState<GameLeaderboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setBoardGame(activeGame === 'neon-hyperdrive' ? 'neon-hyperdrive-ny27' : activeGame)
  }, [activeGame])

  useEffect(() => {
    let live = true
    const load = () => {
      setLoading((prev) => (data ? prev : true))
      setFailed(false)
      fetchGameLeaderboard(boardGame, user?.id)
        .then((res) => { if (live) { setData(res); setLoading(false) } })
        .catch(() => { if (live) { setFailed(true); setLoading(false) } })
    }
    load()
    const off = onGameScoreUpdated((gid) => { if (gid === boardGame) load() })
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') load() }, 6000)
    return () => { live = false; off(); window.clearInterval(poll) }
  }, [boardGame, user?.id])

  const ids = [
    ...(data?.rows.map((r) => r.userId) ?? []),
    ...(data?.myEntry ? [data.myEntry.row.userId] : []),
  ]
  const styles = useNameStyles(ids)

  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-0.5 inline-flex items-center gap-1.5 eyebrow text-amber-400">
            <Trophy className="size-3.5" /> Top Scores
          </p>
          <h2 className="font-display text-xl font-bold tracking-tight">Game Leaderboard</h2>
        </div>

        <div className="flex items-center gap-2">
          {BOARD_GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setBoardGame(g.id)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-95',
                boardGame === g.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-card/70 text-muted hover:text-foreground',
              )}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-border bg-card/50 py-8 text-center text-sm text-muted">
          Loading top scores…
        </div>
      ) : failed || !data ? (
        <div className="rounded-2xl border border-border bg-card/50 py-8 text-center text-sm text-muted">
          Couldn't load scores right now.
        </div>
      ) : (
        <div className="space-y-3">
          {data.myEntry && (
            <div className="overflow-hidden rounded-2xl border border-accent/35 bg-card">
              <div className="border-b border-border/60 px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                Your Highest Score
              </div>
              <ScoreRow
                r={data.myEntry.row}
                rank={data.myEntry.rank}
                st={styles[data.myEntry.row.userId]}
                me
                big={false}
              />
            </div>
          )}

          {data.rows.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card/50 py-8 text-center text-sm text-muted">
              No scores recorded yet for this game. Play a round to claim #1!
            </div>
          ) : (
            <ol className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {data.rows.map((r, i) => (
                <li key={r.userId}>
                  <ScoreRow
                    r={r}
                    rank={i + 1}
                    st={styles[r.userId]}
                    me={user?.id === r.userId}
                    big={i < 3}
                  />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
