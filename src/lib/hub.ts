import { supabase } from './supabase'

const DEFAULT_API_BASE = 'https://zenkai-chat-worker.alammahfooz9276.workers.dev'

function apiBase(): string {
  const raw = (import.meta.env.VITE_CHAT_WS_URL as string | undefined) || DEFAULT_API_BASE
  return raw.replace(/\/+$/, '').replace(/^wss:/, 'https:').replace(/^ws:/, 'http:')
}

export interface HubPost {
  id: number
  uid: string
  uname?: string | null
  dname?: string | null
  avatar?: string | null
  frame?: string | null
  lvl?: number | null
  verified?: number | boolean | null
  tag: string
  title: string
  body?: string | null
  media_json?: string | null
  anime_id?: string | null
  anime_type?: string | null
  anime_title?: string | null
  anime_episode?: number | null
  is_nsfw?: number | boolean | null
  score: number
  comments_count: number
  views: number
  is_pinned?: number | boolean | null
  decoration_id?: string | null
  ts: number
}

export interface HubAuthorStats {
  posts_count: number
  total_likes: number
  total_views: number
}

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

export function parseMediaList(mediaJson?: string | null): string[] {
  if (!mediaJson) return []
  try {
    const arr = JSON.parse(mediaJson)
    return Array.isArray(arr) ? arr.filter((u): u is string => typeof u === 'string' && u.startsWith('http')) : []
  } catch {
    return []
  }
}

export async function fetchHubFeed(params: {
  sort?: 'hot' | 'latest' | 'top' | 'following'
  tag?: string
  q?: string
  uid?: string
  offset?: number
  limit?: number
  nsfw?: boolean
}): Promise<{ posts: HubPost[]; myVotes: Record<string, number>; myBookmarks: Set<number>; followingUids: Set<string> }> {
  const qs = new URLSearchParams()
  if (params.sort) qs.set('sort', params.sort)
  if (params.tag && params.tag !== 'All') qs.set('tag', params.tag)
  if (params.q) qs.set('q', params.q)
  if (params.uid) qs.set('uid', params.uid)
  if (params.offset) qs.set('offset', String(params.offset))
  if (params.limit) qs.set('limit', String(params.limit))
  if (params.nsfw) qs.set('nsfw', '1')
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/feed?${qs.toString()}`, { headers })
  if (!r.ok) return { posts: [], myVotes: {}, myBookmarks: new Set(), followingUids: new Set() }
  const j = (await r.json()) as {
    posts?: HubPost[]
    my_votes?: Record<string, number>
    my_bookmarks?: number[]
    following_uids?: string[]
  }
  return {
    posts: Array.isArray(j.posts) ? j.posts : [],
    myVotes: j.my_votes ?? {},
    myBookmarks: new Set(Array.isArray(j.my_bookmarks) ? j.my_bookmarks : []),
    followingUids: new Set(Array.isArray(j.following_uids) ? j.following_uids : []),
  }
}

/** Compresses non-GIF images client-side to WebP/JPEG <= 1.8 MB before uploading to private R2 via Worker. */
async function compressImageForHub(file: File): Promise<{ blob: Blob; contentType: string }> {
  if (file.type === 'image/gif') {
    if (file.size > 2.4 * 1024 * 1024) throw new Error('GIF must be under 2.4 MB')
    return { blob: file, contentType: 'image/gif' }
  }
  const bmp = await createImageBitmap(file)
  const maxDim = 1440
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image compression failed'))),
      'image/webp',
      0.86,
    )
  })
  return { blob, contentType: blob.type || 'image/webp' }
}

export async function uploadHubImage(file: File): Promise<string> {
  const { blob, contentType } = await compressImageForHub(file)
  if (blob.size > 2.4 * 1024 * 1024) throw new Error('Image exceeds 2.4 MB limit')
  const headers = { 'Content-Type': contentType, ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/upload`, {
    method: 'POST',
    headers,
    body: blob,
  })
  const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
  if (!r.ok || !j.url) throw new Error(j.error || 'Upload failed')
  return j.url
}

export async function createHubPost(payload: {
  tag: string
  title: string
  body?: string
  media?: string[]
  anime_id?: string | null
  anime_type?: string | null
  anime_title?: string | null
  anime_episode?: number | null
  is_nsfw?: boolean
}): Promise<HubPost | null> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/posts`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  const j = (await r.json().catch(() => ({}))) as { post?: HubPost; error?: string }
  if (!r.ok) {
    if (j.error) throw new Error(j.error)
    return null
  }
  return j.post ?? null
}

export async function voteHubPost(postId: number, val: -1 | 0 | 1): Promise<boolean> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}/vote`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ val }),
  })
  return r.ok
}

export async function toggleHubBookmark(postId: number): Promise<boolean | null> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}/bookmark`, { method: 'POST', headers })
  if (!r.ok) return null
  const j = (await r.json()) as { saved?: boolean }
  return Boolean(j.saved)
}

export async function deleteHubPost(postId: number): Promise<boolean> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}`, { method: 'DELETE', headers })
  return r.ok
}

export async function updateHubPost(postId: number, title: string, body: string): Promise<HubPost | null> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ title, body }),
  })
  if (!r.ok) return null
  const j = (await r.json()) as { post?: HubPost }
  return j.post ?? null
}

export async function toggleHubPostPin(postId: number): Promise<boolean | null> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}/pin`, { method: 'POST', headers })
  if (!r.ok) return null
  const j = (await r.json()) as { is_pinned?: boolean }
  return Boolean(j.is_pinned)
}

const viewedInSession = new Set<number>()
export async function recordHubViews(ids: number[]): Promise<void> {
  const fresh = ids.filter((id) => id > 0 && !viewedInSession.has(id)).slice(0, 25)
  if (fresh.length === 0) return
  fresh.forEach((id) => viewedInSession.add(id))
  await fetch(`${apiBase()}/api/hub/posts/views`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: fresh }),
  }).catch(() => {})
}

export async function fetchHubAuthorStats(uid: string): Promise<HubAuthorStats> {
  const r = await fetch(`${apiBase()}/api/hub/stats?uid=${encodeURIComponent(uid)}`)
  if (!r.ok) return { posts_count: 0, total_likes: 0, total_views: 0 }
  return (await r.json()) as HubAuthorStats
}

export async function fetchHubFollowStatus(uid: string): Promise<{ followers_count: number; following_count: number; following: boolean }> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/follow/${encodeURIComponent(uid)}`, { headers })
  if (!r.ok) return { followers_count: 0, following_count: 0, following: false }
  return (await r.json()) as { followers_count: number; following_count: number; following: boolean }
}

export async function toggleHubFollow(uid: string): Promise<{ following: boolean; followers_count: number } | null> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/follow/${encodeURIComponent(uid)}`, { method: 'POST', headers })
  if (!r.ok) return null
  return (await r.json()) as { following: boolean; followers_count: number }
}

export async function fetchHubPost(postId: number): Promise<{ post: HubPost; myVote: number; saved: boolean; following: boolean } | null> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}`, { headers })
  if (!r.ok) return null
  const j = (await r.json()) as { post?: HubPost; my_vote?: number; saved?: boolean; following?: boolean }
  if (!j.post) return null
  return {
    post: j.post,
    myVote: Number(j.my_vote) || 0,
    saved: Boolean(j.saved),
    following: Boolean(j.following),
  }
}

export interface HubPostLiker {
  uid: string
  uname: string | null
  dname: string
  avatar: string | null
  lvl: number
  verified: boolean
  ts: number
}

export async function fetchHubPostLikes(postId: number): Promise<HubPostLiker[]> {
  const r = await fetch(`${apiBase()}/api/hub/posts/${postId}/likes`)
  if (!r.ok) return []
  const j = (await r.json()) as { likes?: HubPostLiker[] }
  return Array.isArray(j.likes) ? j.likes : []
}

export async function fetchHubFollowList(uid: string, type: 'followers' | 'following'): Promise<HubPostLiker[]> {
  const r = await fetch(`${apiBase()}/api/hub/follow/${encodeURIComponent(uid)}/list?type=${type}`)
  if (!r.ok) return []
  const j = (await r.json()) as { users?: HubPostLiker[] }
  return Array.isArray(j.users) ? j.users : []
}

export type HubUserLikeEntry = HubPostLiker & { post_id: number; post_title: string }

export async function fetchHubUserLikes(uid: string): Promise<HubUserLikeEntry[]> {
  const r = await fetch(`${apiBase()}/api/hub/user/${encodeURIComponent(uid)}/likes`)
  if (!r.ok) return []
  const j = (await r.json()) as { likes?: HubUserLikeEntry[] }
  return Array.isArray(j.likes) ? j.likes : []
}

export async function fetchHubBookmarks(): Promise<HubPost[]> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/bookmarks`, { headers })
  if (!r.ok) return []
  const j = (await r.json()) as { posts?: HubPost[] }
  return Array.isArray(j.posts) ? j.posts : []
}

export interface HubUserSearchResult {
  id: string
  username: string
  display_name?: string | null
  avatar_url?: string | null
  frame?: string | null
  level?: number | null
  is_verified?: boolean | null
}

export async function searchHubUsers(query: string): Promise<HubUserSearchResult[]> {
  const clean = query.trim().replace(/^@/, '')
  if (clean.length < 2) return []
  const safe = clean.replace(/[%,()]/g, '')
  if (!safe) return []
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url, frame, level, is_verified')
    .not('username', 'is', null)
    .or(`username.ilike.%${safe}%,display_name.ilike.%${safe}%`)
    .limit(8)
  if (error || !Array.isArray(data)) return []
  return (data as HubUserSearchResult[]).filter((u) => Boolean(u && u.username))
}

export interface HubMoment {
  id: number
  uid: string
  uname?: string | null
  dname?: string | null
  avatar?: string | null
  frame?: string | null
  lvl?: number | null
  verified?: number | boolean | null
  anime_id: string
  anime_title: string
  anime_cover?: string | null
  episode: number
  server_id: string
  audio: 'sub' | 'dub'
  start_ms: number
  end_ms: number
  caption?: string | null
  is_nsfw?: number | boolean | null
  score: number
  views: number
  ts: number
}

export async function fetchHubMoments(params: {
  sort?: 'hot' | 'latest' | 'top'
  limit?: number
  offset?: number
  nsfw?: boolean
} = {}): Promise<{ moments: HubMoment[]; myVotes: Record<string, number> }> {
  const qs = new URLSearchParams()
  if (params.sort) qs.set('sort', params.sort)
  if (params.limit) qs.set('limit', String(params.limit))
  if (params.offset) qs.set('offset', String(params.offset))
  if (params.nsfw) qs.set('nsfw', '1')
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/moments?${qs.toString()}`, { headers })
  if (!r.ok) return { moments: [], myVotes: {} }
  const j = (await r.json()) as { moments?: HubMoment[]; my_votes?: Record<string, number> }
  return {
    moments: Array.isArray(j.moments) ? j.moments : [],
    myVotes: j.my_votes ?? {},
  }
}

export async function voteHubMoment(momentId: number, val: 0 | 1): Promise<number | null> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/moments/${momentId}/vote`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ val }),
  })
  if (!r.ok) return null
  const j = (await r.json()) as { score?: number }
  return typeof j.score === 'number' ? j.score : null
}

export async function recordMomentViews(ids: number[]): Promise<void> {
  if (!ids.length) return
  await fetch(`${apiBase()}/api/hub/moments/views`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  }).catch(() => {})
}

export async function deleteHubMoment(momentId: number): Promise<boolean> {
  const headers = await authHeaders()
  const r = await fetch(`${apiBase()}/api/hub/moments/${momentId}`, { method: 'DELETE', headers })
  return r.ok
}

export async function reportHubTarget(
  targetType: 'post' | 'moment',
  targetId: number,
  reason: string,
): Promise<boolean> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/report`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ target_type: targetType, target_id: targetId, reason }),
  })
  return r.ok
}

export async function createHubMoment(payload: {
  anime_id: string
  anime_title: string
  anime_cover?: string | null
  episode: number
  server_id: string
  audio: 'sub' | 'dub'
  start_ms: number
  end_ms: number
  caption: string
  is_nsfw?: boolean
}): Promise<HubMoment> {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const r = await fetch(`${apiBase()}/api/hub/moments`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  const j = (await r.json().catch(() => ({}))) as { moment?: HubMoment; error?: string }
  if (!r.ok || !j.moment) {
    throw new Error(j.error || 'Could not share moment')
  }
  return j.moment
}
