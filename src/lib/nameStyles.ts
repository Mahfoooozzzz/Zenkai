import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { calculateLevelFromXp } from './ascension/types'

export interface NameStyle {
  effect: string
  font: string
  color: string | null
  level?: number | null
  displayName?: string | null
  username?: string | null
  avatarUrl?: string | null
  frame?: string | null
  isVerified?: boolean | null
}

const TTL = 60_000
const cache = new Map<string, { at: number; s: NameStyle | null }>()
const listeners = new Set<() => void>()
let fontColumn = true
const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id)

async function fetchStyles(ids: string[]): Promise<Record<string, NameStyle>> {
  const out: Record<string, NameStyle> = {}
  const base = 'id, username, display_name, avatar_url, frame, equipped_frame, level, total_xp, is_verified, name_color, equipped_text_effect'
  const q = (cols: string) => supabase.from('profiles').select(cols as any).in('id', ids) as unknown as PromiseLike<{ data: any[] | null; error: unknown }>
  let res = await q(fontColumn ? `${base}, equipped_font_style` : base)
  if (res.error && fontColumn && /equipped_font_style|42703/.test(JSON.stringify(res.error))) {
    fontColumn = false // only when the column is really missing; a network blip must not turn fonts off for the session
    res = await q(base)
  }
  if (res.error) throw res.error
  for (const r of res.data || []) {
    const liveLevel = typeof r.total_xp === 'number' && r.total_xp > 0
      ? calculateLevelFromXp(r.total_xp)
      : (typeof r.level === 'number' && r.level > 0 ? r.level : 1)
    out[r.id] = {
      effect: r.equipped_text_effect || 'none',
      font: r.equipped_font_style || 'default',
      color: r.name_color && r.name_color !== 'default' ? r.name_color : null,
      level: liveLevel,
      displayName: r.display_name || null,
      username: r.username || null,
      avatarUrl: r.avatar_url || null,
      frame: r.equipped_frame || r.frame || null,
      isVerified: Boolean(r.is_verified),
    }
  }
  return out
}

/** Equipped name effect / font / colour for each user id (guest ids are skipped). Fetched once per TTL, new ids in one batch. */
export function useNameStyles(userIds: (string | undefined)[]): Record<string, NameStyle> {
  const [, bump] = useState(0)
  useEffect(() => {
    const f = () => bump((n) => n + 1)
    listeners.add(f)
    return () => { listeners.delete(f) }
  }, [])
  const key = [...new Set(userIds.filter((x): x is string => !!x && isUuid(x)))].sort().join(',')
  useEffect(() => {
    const now = Date.now()
    const ids = key.split(',').filter((id) => id && (!cache.get(id) || now - cache.get(id)!.at > TTL))
    if (!ids.length) return
    ids.forEach((id) => cache.set(id, { at: now, s: cache.get(id)?.s ?? null }))
    void fetchStyles(ids)
      .then((got) => {
        ids.forEach((id) => cache.set(id, { at: Date.now(), s: got[id] ?? cache.get(id)?.s ?? null }))
        listeners.forEach((f) => f())
      })
      .catch(() => ids.forEach((id) => cache.delete(id)))
  }, [key])
  const map: Record<string, NameStyle> = {}
  cache.forEach((c, id) => { if (c.s) map[id] = c.s })
  return map
}
