import { supabase } from './supabase'

const DEFAULT_API_BASE = 'https://zenkai-chat-worker.alammahfooz9276.workers.dev'

function apiBase(): string {
  const raw = (import.meta.env.VITE_CHAT_WS_URL as string | undefined) || DEFAULT_API_BASE
  return raw.replace(/\/+$/, '').replace(/^wss:/, 'https:').replace(/^ws:/, 'http:')
}

export interface CommentReaction {
  emoji: string
  count: number
  mine: boolean
}

export interface CommentItem {
  id: number
  target_id: string
  target_type?: string | null
  target_title?: string | null
  target_poster?: string | null
  parent_id?: number | null
  uid: string
  uname?: string | null
  dname?: string | null
  avatar?: string | null
  frame?: string | null
  lvl?: number | null
  verified?: number | boolean | null
  body: string
  likes: number
  ts: number
}

const cache = new Map<string, { at: number; comments: CommentItem[]; likedIds: Set<number>; reactions: Record<string, CommentReaction[]> }>()
const TOP_CACHE_TTL = 45_000

async function authHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (token) return { Authorization: `Bearer ${token}` }
  } catch {
    // ignore
  }
  return {}
}

export async function fetchComments(
  targetId: string,
  sort: 'top' | 'latest' = 'top',
  force = false,
): Promise<{ comments: CommentItem[]; likedIds: Set<number>; reactions: Record<string, CommentReaction[]> }> {
  const key = `${targetId}:${sort}`
  const hit = cache.get(key)
  if (!force && hit && Date.now() - hit.at < TOP_CACHE_TTL) {
    return { comments: hit.comments, likedIds: hit.likedIds, reactions: hit.reactions }
  }
  const headers = await authHeaders()
  const r = await fetch(
    `${apiBase()}/api/comments?target=${encodeURIComponent(targetId)}&sort=${sort}&limit=100`,
    { headers },
  )
  if (!r.ok) return hit ? { comments: hit.comments, likedIds: hit.likedIds, reactions: hit.reactions } : { comments: [], likedIds: new Set(), reactions: {} }
  const j = (await r.json()) as { comments?: CommentItem[]; liked_ids?: number[]; reactions?: Record<string, CommentReaction[]> }
  const comments = Array.isArray(j.comments) ? j.comments : []
  const likedIds = new Set<number>(Array.isArray(j.liked_ids) ? j.liked_ids : [])
  const reactions = j.reactions ?? {}
  cache.set(key, { at: Date.now(), comments, likedIds, reactions })
  return { comments, likedIds, reactions }
}

export async function fetchTopFeedComments(sort: 'top' | 'latest' = 'top', limit = 15, force = false): Promise<CommentItem[]> {
  const key = `__feed__:${sort}:${limit}`
  const hit = cache.get(key)
  if (!force && hit && Date.now() - hit.at < TOP_CACHE_TTL) {
    return hit.comments
  }
  const r = await fetch(`${apiBase()}/api/comments/top?sort=${sort}&limit=${limit}`)
  if (!r.ok) return hit?.comments ?? []
  const j = (await r.json()) as { comments?: CommentItem[] }
  const comments = Array.isArray(j.comments) ? j.comments : []
  cache.set(key, { at: Date.now(), comments, likedIds: new Set(), reactions: {} })
  return comments
}

export async function fetchUserComments(uidOrUname: { uid?: string | null; uname?: string | null }, limit = 30): Promise<CommentItem[]> {
  const qs = uidOrUname.uid
    ? `uid=${encodeURIComponent(uidOrUname.uid)}`
    : uidOrUname.uname
      ? `uname=${encodeURIComponent(uidOrUname.uname)}`
      : ''
  if (!qs) return []
  const r = await fetch(`${apiBase()}/api/comments/user?${qs}&limit=${limit}`)
  if (!r.ok) return []
  const j = (await r.json()) as { comments?: CommentItem[] }
  return Array.isArray(j.comments) ? j.comments : []
}

export async function postComment(payload: {
  target_id: string
  target_type?: 'anime' | 'movie' | 'tv' | 'hub'
  target_title?: string
  target_poster?: string
  parent_id?: number | null
  body: string
}): Promise<CommentItem | null> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/comments`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  if (!r.ok) return null
  const j = (await r.json()) as { comment?: CommentItem }
  cache.clear()
  return j.comment ?? null
}

export async function toggleCommentLike(commentId: number): Promise<boolean | null> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/comments/${commentId}/like`, { method: 'POST', headers })
  if (!r.ok) return null
  const j = (await r.json()) as { liked?: boolean }
  cache.clear()
  return Boolean(j.liked)
}

export async function reactToComment(commentId: number, emoji: string): Promise<boolean | null> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/comments/${commentId}/react`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ emoji }),
  })
  if (!r.ok) return null
  const j = (await r.json()) as { reacted?: boolean }
  cache.clear()
  return Boolean(j.reacted)
}

export async function deleteComment(commentId: number): Promise<boolean> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/comments/${commentId}`, { method: 'DELETE', headers })
  if (r.ok) cache.clear()
  return r.ok
}

export async function editComment(commentId: number, body: string): Promise<boolean> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/comments/${commentId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ body }),
  })
  if (r.ok) cache.clear()
  return r.ok
}

/** Where a comment lives. Every list of comments (profile, home buzz) links through this so the target page is always right. */
export function commentHref(c: { target_id: string; target_type?: string | null }): string {
  const id = c.target_id
  if (c.target_type === 'hub') return `/hub?post=${encodeURIComponent(id.replace(/^hub:/, ''))}`
  if (c.target_type === 'movie' || c.target_type === 'tv') return `/movies/${c.target_type}/${encodeURIComponent(id.replace(/^(movie|tv):/, ''))}`
  return `/anime/${encodeURIComponent(id)}`
}
