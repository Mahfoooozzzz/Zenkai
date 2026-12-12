import { supabase } from './supabase'

const DEFAULT_API = 'https://zenkai-chat-worker.alammahfooz9276.workers.dev'

function apiBase(): string {
  const raw = (import.meta.env.VITE_CHAT_API as string | undefined) || DEFAULT_API
  return raw.replace(/\/$/, '')
}

export interface WebNotification {
  id: string
  title: string
  message: string
  type: 'broadcast' | 'reply' | 'mention' | 'system'
  avatar?: string | null
  actionLabel?: string | null
  actionUrl?: string | null
  createdAt: string
  isRead: boolean
}

const READ_KEY = 'zk_notif_read_v1'
const DISMISSED_KEY = 'zk_notif_dismissed_v1'

function loadIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    const arr = raw ? (JSON.parse(raw) as unknown[]) : []
    return new Set(arr.map(String))
  } catch {
    return new Set()
  }
}

function saveIdSet(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...set].slice(-200)))
  } catch {
    // ignore storage quota errors
  }
}

export function markNotificationRead(id: string) {
  const s = loadIdSet(READ_KEY)
  s.add(id)
  saveIdSet(READ_KEY, s)
}

export function markAllNotificationsRead(ids: string[]) {
  const s = loadIdSet(READ_KEY)
  for (const id of ids) s.add(id)
  saveIdSet(READ_KEY, s)
}

export function dismissNotification(id: string) {
  const s = loadIdSet(DISMISSED_KEY)
  s.add(id)
  saveIdSet(DISMISSED_KEY, s)
}

export function resolveNotificationRoute(actionUrl?: string | null): string | null {
  if (!actionUrl) return null
  const u = actionUrl.trim()
  if (!u) return null
  if (u.startsWith('/')) return u
  if (u.startsWith('https://zenkai.cfd/') || u.startsWith('http://zenkai.cfd/')) {
    return u.replace(/^https?:\/\/zenkai\.cfd/, '')
  }
  if (u.startsWith('zenkai://')) {
    const body = u.slice('zenkai://'.length)
    const [host, ...rest] = body.split('/')
    const path = rest.join('/')
    if (host === 'hub_beta' || host === 'hub-beta') return '/hub-beta'
    if (host === 'hub') return path ? `/hub?post=${encodeURIComponent(path)}` : '/hub'
    if (host === 'community') return '/hub?tab=community'
    if (host === 'anime' || host === 'detail') return path ? `/watch/${path}` : '/home'
    if (host === 'movie' || host === 'tv') return path ? `/movies/${host}/${path}` : '/movies'
    if (host === 'profile') return '/profile'
    if (host === 'u') return path ? `/u/${encodeURIComponent(path)}` : '/profile'
  }
  return u
}

export async function fetchWebNotifications(userId?: string | null, username?: string | null): Promise<WebNotification[]> {
  const readSet = loadIdSet(READ_KEY)
  const dismissedSet = loadIdSet(DISMISSED_KEY)
  const items: WebNotification[] = []

  // 1. Supabase broadcasts & user notifications
  try {
    const q = supabase
      .from('notifications')
      .select('id, user_id, title, message, type, sender_avatar, action_label, action_url, created_at')
      .order('created_at', { ascending: false })
      .limit(20)
    const { data } = userId ? await q.or(`user_id.is.null,user_id.eq.${userId}`) : await q.is('user_id', null)
    if (Array.isArray(data)) {
      for (const row of data as Array<Record<string, unknown>>) {
        const id = String(row.id || '')
        if (!id || dismissedSet.has(id)) continue
        items.push({
          id,
          title: String(row.title || 'Notification'),
          message: String(row.message || ''),
          type: (String(row.type || 'broadcast') as WebNotification['type']),
          avatar: row.sender_avatar ? String(row.sender_avatar) : null,
          actionLabel: row.action_label ? String(row.action_label) : null,
          actionUrl: row.action_url ? String(row.action_url) : null,
          createdAt: String(row.created_at || new Date().toISOString()),
          isRead: readSet.has(id),
        })
      }
    }
  } catch {
    // ignore
  }

  // 2. Comment replies
  if (userId) {
    try {
      const r = await fetch(`${apiBase()}/api/comments/replies?uid=${encodeURIComponent(userId)}&limit=20`)
      if (r.ok) {
        const j = (await r.json()) as { replies?: Array<Record<string, unknown>> }
        for (const rep of j.replies ?? []) {
          const id = `reply_${rep.id}`
          if (dismissedSet.has(id)) continue
          const targetType = String(rep.target_type || 'anime')
          const rawId = String(rep.target_id || '').split(':').pop() || ''
          const url =
            targetType === 'hub'
              ? `/hub?post=${encodeURIComponent(rawId)}`
              : targetType === 'movie' || targetType === 'tv'
                ? `/movies/${targetType}/${rawId}`
                : `/watch/${rawId}`
          const author = String(rep.dname || rep.uname || 'Otaku')
          items.push({
            id,
            title: `${author} replied to your comment`,
            message: String(rep.body || ''),
            type: 'reply',
            avatar: rep.avatar ? String(rep.avatar) : null,
            actionLabel: rep.target_title ? String(rep.target_title) : 'View',
            actionUrl: url,
            createdAt: new Date(Number(rep.ts) || Date.now()).toISOString(),
            isRead: readSet.has(id),
          })
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. @mentions in comments
  const cleanUname = (username || '').trim().replace(/^@/, '')
  if (cleanUname.length >= 2) {
    try {
      const r = await fetch(`${apiBase()}/api/comments/mentions?username=${encodeURIComponent(cleanUname)}`)
      if (r.ok) {
        const j = (await r.json()) as { mentions?: Array<Record<string, unknown>> }
        for (const m of j.mentions ?? []) {
          const id = `mention_${m.id}`
          if (dismissedSet.has(id)) continue
          const targetType = String(m.target_type || 'anime')
          const rawId = String(m.target_id || '').split(':').pop() || ''
          const url =
            targetType === 'hub'
              ? `/hub?post=${encodeURIComponent(rawId)}`
              : targetType === 'movie' || targetType === 'tv'
                ? `/movies/${targetType}/${rawId}`
                : `/watch/${rawId}`
          const author = String(m.dname || m.uname || 'Otaku')
          items.push({
            id,
            title: `${author} mentioned you`,
            message: String(m.body || ''),
            type: 'mention',
            avatar: m.avatar ? String(m.avatar) : null,
            actionLabel: m.target_title ? String(m.target_title) : 'View',
            actionUrl: url,
            createdAt: new Date(Number(m.ts) || Date.now()).toISOString(),
            isRead: readSet.has(id),
          })
        }
      }
    } catch {
      // ignore
    }
  }

  // 4. New followers
  if (userId) {
    try {
      const r = await fetch(`${apiBase()}/api/hub/follow/notifications?uid=${encodeURIComponent(userId)}`)
      if (r.ok) {
        const j = (await r.json()) as { followers?: Array<Record<string, unknown>> }
        for (const f of j.followers ?? []) {
          const uid = String(f.uid || '')
          if (!uid) continue
          const id = `follow_${uid}_${Number(f.ts) || 0}`
          if (dismissedSet.has(id)) continue
          const author = String(f.dname || f.uname || 'Otaku')
          const handle = f.uname ? String(f.uname) : uid
          items.push({
            id,
            title: `${author} started following you`,
            message: 'Got a new follower · Tap to view profile',
            type: 'system',
            avatar: f.avatar ? String(f.avatar) : null,
            actionLabel: 'View Profile',
            actionUrl: `/u/${encodeURIComponent(handle)}`,
            createdAt: new Date(Number(f.ts) || Date.now()).toISOString(),
            isRead: readSet.has(id),
          })
        }
      }
    } catch {
      // ignore
    }
  }

  return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}
