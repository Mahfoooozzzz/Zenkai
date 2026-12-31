import { supabase } from '../supabase'

export interface GameLeaderboardRow {
  userId: string
  username: string
  name: string
  avatar: string | null
  frame: string | null
  highScore: number
}

export interface GameLeaderboardData {
  rows: GameLeaderboardRow[]
  myEntry: { row: GameLeaderboardRow; rank: number } | null
}

const SCORE_EVENT = 'zk:game-score-updated'

export function notifyGameScoreUpdated(gameId: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SCORE_EVENT, { detail: { gameId } }))
  }
}

export function onGameScoreUpdated(cb: (gameId: string) => void) {
  const handler = (e: Event) => cb((e as CustomEvent<{ gameId: string }>).detail?.gameId || '')
  window.addEventListener(SCORE_EVENT, handler)
  return () => window.removeEventListener(SCORE_EVENT, handler)
}

/** Sync the signed-in user's highest score for a game to Supabase `game_scores`. */
export async function syncGameHighScore(gameId: string, score: number): Promise<void> {
  const clean = Math.max(0, Math.floor(score))
  if (!clean) return
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return

    const { data: existing } = await supabase
      .from('game_scores')
      .select('high_score')
      .eq('user_id', uid)
      .eq('game_id', gameId)
      .maybeSingle()

    const prev = Number(existing?.high_score) || 0
    if (clean <= prev) return

    const { error } = await supabase
      .from('game_scores')
      .upsert(
        { user_id: uid, game_id: gameId, high_score: clean, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,game_id' },
      )
    if (!error) notifyGameScoreUpdated(gameId)
  } catch {}
}

/** Fetch top scores for a game + the signed-in user's rank and best score. */
export async function fetchGameLeaderboard(gameId: string, userId?: string): Promise<GameLeaderboardData> {
  const { data, error } = await supabase
    .from('game_scores')
    .select('user_id, high_score, profiles!inner(id, username, display_name, avatar_url, frame)')
    .eq('game_id', gameId)
    .gt('high_score', 0)
    .order('high_score', { ascending: false })
    .order('updated_at', { ascending: true })
    .limit(25)

  if (error) throw error

  const rows: GameLeaderboardRow[] = (data || []).map((r: any) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
    const username = p?.username || 'player'
    return {
      userId: r.user_id,
      username,
      name: p?.display_name || username,
      avatar: p?.avatar_url || null,
      frame: p?.frame || null,
      highScore: Number(r.high_score) || 0,
    }
  })

  if (!userId) return { rows, myEntry: null }

  const topIdx = rows.findIndex((r) => r.userId === userId)
  if (topIdx >= 0) {
    return { rows, myEntry: { row: rows[topIdx], rank: topIdx + 1 } }
  }

  const [{ data: mine }, { data: myProf }] = await Promise.all([
    supabase.from('game_scores').select('high_score').eq('user_id', userId).eq('game_id', gameId).maybeSingle(),
    supabase.from('profiles').select('id, username, display_name, avatar_url, frame').eq('id', userId).maybeSingle(),
  ])

  if (!mine || !myProf || !(Number(mine.high_score) > 0)) {
    return { rows, myEntry: null }
  }

  const myScore = Number(mine.high_score) || 0
  const { count } = await supabase
    .from('game_scores')
    .select('user_id', { count: 'exact', head: true })
    .eq('game_id', gameId)
    .gt('high_score', myScore)

  const username = myProf.username || 'player'
  return {
    rows,
    myEntry: {
      row: {
        userId,
        username,
        name: (myProf as any).display_name || username,
        avatar: (myProf as any).avatar_url || null,
        frame: (myProf as any).frame || null,
        highScore: myScore,
      },
      rank: (count ?? 0) + 1,
    },
  }
}

/** Add a run's score to the signed-in user's cumulative score for an event game. */
export async function addCumulativeGameScore(gameId: string, delta: number): Promise<number | null> {
  const clean = Math.max(0, Math.floor(delta))
  if (!clean) return null
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return null

    const { data: existing } = await supabase
      .from('game_scores')
      .select('high_score')
      .eq('user_id', uid)
      .eq('game_id', gameId)
      .maybeSingle()

    const next = (Number(existing?.high_score) || 0) + clean
    const { error } = await supabase
      .from('game_scores')
      .upsert(
        { user_id: uid, game_id: gameId, high_score: next, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,game_id' },
      )
    if (!error) {
      notifyGameScoreUpdated(gameId)
      return next
    }
  } catch {}
  return null
}

export interface NyGauntletEventConfig {
  status: 'waiting' | 'active' | 'ended'
  game_id: string
  starts_at: string | null
  ends_at: string | null
  prizes: number[]
  excluded_user_ids?: string[]
}

export async function fetchNyGauntletEvent(): Promise<NyGauntletEventConfig | null> {
  try {
    const { data } = await supabase
      .from('app_config')
      .select('value')
      .eq('key', 'ny27_gauntlet_event')
      .maybeSingle()
    if (!data?.value) return null
    const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value
    if (parsed && parsed.game_id) return parsed as NyGauntletEventConfig
  } catch {}
  return null
}
