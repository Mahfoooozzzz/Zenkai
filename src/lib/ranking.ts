import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { calculateLevelFromXp } from './ascension/types'

export interface RankedUser {
  id: string
  username: string
  name: string
  avatar: string | null
  frame: string | null
  level: number
  totalXp: number
}

// ponytail: in-memory cache with TTL, shared by every leaderboard on screen; upgrade to a DB view/RPC if the table gets huge
const TTL = 5 * 60_000
let cache: { at: number; rows: RankedUser[] } | null = null
let inflight: Promise<RankedUser[]> | null = null

export function fetchLeaderboard(): Promise<RankedUser[]> {
  if (cache && Date.now() - cache.at < TTL) return Promise.resolve(cache.rows)
  inflight ??= Promise.resolve(
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, frame, level, total_xp')
      .not('username', 'is', null)
      .gt('total_xp', 0)
      .order('total_xp', { ascending: false })
      .limit(50),
  )
    .then(({ data, error }) => {
      if (error) throw error
      const rows = (data || []).map((r: any) => {
        const totalXp = Number(r.total_xp) || 0
        return {
          id: r.id,
          username: r.username,
          name: r.display_name || r.username,
          avatar: r.avatar_url || null,
          frame: r.frame || null,
          level: totalXp > 0 ? calculateLevelFromXp(totalXp) : (Number(r.level) || 1),
          totalXp,
        }
      })
      cache = { at: Date.now(), rows }
      return rows
    })
    .finally(() => { inflight = null })
  return inflight
}

export async function fetchMyRank(userId: string): Promise<{ user: RankedUser; rank: number } | null> {
  if (!userId) return null
  const { data: prof, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url, frame, level, total_xp')
    .eq('id', userId)
    .maybeSingle()
  if (error || !prof || !prof.username) return null
  const totalXp = Number((prof as any).total_xp) || 0
  const rankedUser: RankedUser = {
    id: prof.id,
    username: prof.username,
    name: (prof as any).display_name || prof.username,
    avatar: (prof as any).avatar_url || null,
    frame: (prof as any).frame || null,
    level: totalXp > 0 ? calculateLevelFromXp(totalXp) : (Number((prof as any).level) || 1),
    totalXp,
  }
  const { count } = await supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .not('username', 'is', null)
    .gt('total_xp', totalXp)
  return { user: rankedUser, rank: (count ?? 0) + 1 }
}

export function useLeaderboard(userId?: string) {
  const [rows, setRows] = useState<RankedUser[] | null>(cache?.rows ?? null)
  const [failed, setFailed] = useState(false)
  const [myRank, setMyRank] = useState<{ user: RankedUser; rank: number } | null>(null)
  useEffect(() => {
    let live = true
    fetchLeaderboard().then((r) => live && setRows(r)).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [])
  useEffect(() => {
    if (!userId) { setMyRank(null); return }
    let live = true
    const idx = rows?.findIndex((r) => r.id === userId) ?? -1
    if (rows && idx >= 0) {
      setMyRank({ user: rows[idx], rank: idx + 1 })
      return
    }
    void fetchMyRank(userId).then((res) => { if (live) setMyRank(res) }).catch(() => {})
    return () => { live = false }
  }, [userId, rows])
  return { rows, loading: !rows && !failed, failed, myRank }
}
