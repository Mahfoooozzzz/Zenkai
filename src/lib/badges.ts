export interface ZenkaiBadge {
  id: string
  name: string
  description: string
  category: string
  rarity: string
  icon_key: string
  color_hex: string
  is_selectable?: boolean
  is_staff_only?: boolean
  first_month_only?: boolean
  owned?: boolean
  eligible?: boolean
  is_equipped?: boolean
  equip_order?: number
  unlocked_at?: string | null
}

export interface ZenkaiAchievement {
  id: string
  title: string
  description: string
  how_to_unlock: string
  category: string
  rarity: string
  icon_key: string
  color_hex: string
  target_value: number
  unit_label: string
  reward_badge_id: string
  status: 'locked' | 'claimable' | 'claimed'
  progress_value: number
  completed_at?: string | null
  claimed_at?: string | null
}

export interface PublicProfileBadges {
  official_badges: ZenkaiBadge[]
  equipped_badges: ZenkaiBadge[]
}

export interface BadgeCollectionResult {
  badges: ZenkaiBadge[]
  achievements: ZenkaiAchievement[]
  public_badges: PublicProfileBadges
}

export const MAX_EQUIPPED_BADGES = 5

const SB_URL = import.meta.env.VITE_SUPABASE_URL || 'https://wcvazatblggnbnrguopj.supabase.co'
const SB_ANON =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndjdmF6YXRibGdnbmJucmd1b3BqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1MDIwNDYsImV4cCI6MjEwODA3ODA0Nn0.RaySQctuclhida6PinKXXCDSFeRwN_N7PzkbyGwugqk'
const WORKER_BASE = 'https://zenkai-chat-worker.alammahfooz9276.workers.dev'

export async function fetchPublicBadges(userId: string, forceRefresh = false): Promise<PublicProfileBadges> {
  if (!userId) return { official_badges: [], equipped_badges: [] }
  try {
    const res = await fetch(`${WORKER_BASE}/api/badges/public?uid=${encodeURIComponent(userId)}${forceRefresh ? '&refresh=1' : ''}`)
    if (res.ok) return (await res.json()) as PublicProfileBadges
  } catch {
    // fallback to Supabase RPC
  }
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/get_public_profile_badges`, {
      method: 'POST',
      headers: {
        apikey: SB_ANON,
        Authorization: `Bearer ${SB_ANON}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_user_id: userId }),
    })
    if (res.ok) return (await res.json()) as PublicProfileBadges
  } catch {
    // ignore
  }
  return { official_badges: [], equipped_badges: [] }
}

export async function fetchBadgeStats(badgeId: string): Promise<{ holders_count: number; equipped_count: number } | null> {
  if (!badgeId) return null
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/get_badge_stats`, {
      method: 'POST',
      headers: {
        apikey: SB_ANON,
        Authorization: `Bearer ${SB_ANON}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_badge_id: badgeId }),
    })
    if (res.ok) return (await res.json()) as { holders_count: number; equipped_count: number }
  } catch {
    // ignore
  }
  return null
}

export async function fetchCollectionAndAchievements(token: string, userId: string): Promise<BadgeCollectionResult | null> {
  if (!token || !userId) return null
  try {
    const res = await fetch(`${WORKER_BASE}/api/badges/collection`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.ok) return (await res.json()) as BadgeCollectionResult
  } catch {
    // fallback to Supabase RPC
  }
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/sync_and_evaluate_achievements`, {
      method: 'POST',
      headers: {
        apikey: SB_ANON,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_user_id: userId }),
    })
    if (res.ok) return (await res.json()) as BadgeCollectionResult
  } catch {
    // ignore
  }
  return null
}

export async function equipBadge(token: string, badgeId: string, equip: boolean): Promise<PublicProfileBadges> {
  try {
    const res = await fetch(`${WORKER_BASE}/api/badges/equip`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ badge_id: badgeId, equip }),
    })
    if (res.ok) return (await res.json()) as PublicProfileBadges
  } catch {
    // fallback
  }
  const sbRes = await fetch(`${SB_URL}/rest/v1/rpc/equip_user_badge`, {
    method: 'POST',
    headers: {
      apikey: SB_ANON,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_badge_id: badgeId, p_equip: equip }),
  })
  const text = await sbRes.text()
  if (!sbRes.ok) {
    let msg = `Failed to update badge (${sbRes.status})`
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string }
      if (parsed.message || parsed.error) msg = parsed.message || parsed.error || msg
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  return JSON.parse(text) as PublicProfileBadges
}

export async function claimAchievement(token: string, achievementId: string): Promise<string> {
  try {
    const res = await fetch(`${WORKER_BASE}/api/achievements/claim`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ achievement_id: achievementId }),
    })
    if (res.ok) {
      const d = (await res.json()) as { reward_badge_id?: string }
      return d.reward_badge_id || ''
    }
  } catch {
    // fallback
  }
  const sbRes = await fetch(`${SB_URL}/rest/v1/rpc/claim_achievement`, {
    method: 'POST',
    headers: {
      apikey: SB_ANON,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_achievement_id: achievementId }),
  })
  const text = await sbRes.text()
  if (!sbRes.ok) {
    let msg = `Cannot claim achievement (${sbRes.status})`
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string }
      if (parsed.message || parsed.error) msg = parsed.message || parsed.error || msg
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  const parsed = JSON.parse(text) as { reward_badge_id?: string }
  return parsed.reward_badge_id || ''
}
