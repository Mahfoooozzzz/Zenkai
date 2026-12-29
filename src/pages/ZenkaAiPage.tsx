import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Send, Settings, Sparkles, Trash2 } from 'lucide-react'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/profile'
import { useList } from '../lib/library'
import { cn } from '../lib/utils'

const WORKER_BASE = (
  (import.meta.env.VITE_CHAT_WS_URL as string | undefined) ||
  'https://zenkai-chat-worker.alammahfooz9276.workers.dev'
)
  .replace(/\/+$/, '')
  .replace(/^wss:/, 'https:')
  .replace(/^ws:/, 'http:')

const CACHE_KEY = 'zk_ai_chat_v1'
const SETTINGS_CACHE_KEY = 'zk_ai_settings_v1'

export interface WebAiSettings {
  aiName: string
  gender: 'male' | 'female' | 'neutral'
  personalityPreset: string
  purpose: string
  replyStyle: string
  charm: number
  attraction: number
  affection: number
  humor: number
  sarcasm: number
  independence: number
  emotionalIntelligence: number
  initiative: number
  roleplayIntensity: number
  roleplayActions: boolean
  customPrompt: string
  memories?: string[]
  avatarUrl?: string | null
  bannerUrl?: string | null
}

export const DEFAULT_AI_SETTINGS: WebAiSettings = {
  aiName: 'Haru',
  gender: 'male',
  personalityPreset: 'calm_companion',
  purpose: 'Anime & chill companion',
  replyStyle: 'casual_natural',
  charm: 70,
  attraction: 40,
  affection: 65,
  humor: 65,
  sarcasm: 35,
  independence: 70,
  emotionalIntelligence: 75,
  initiative: 60,
  roleplayIntensity: 30,
  roleplayActions: true,
  customPrompt: '',
  memories: [],
  avatarUrl: null,
  bannerUrl: null,
}

interface AiAnimeCard {
  id: number
  title: string
  cover?: string | null
  episodes?: number | null
  latestEpisode?: number | null
  score?: number | null
  format?: string | null
  status?: string | null
  year?: number | null
  genres?: string[]
  source: string
}

interface AiImageResult {
  url: string
  caption?: string | null
  source?: string | null
}

interface AiVideoResult {
  videoId?: string
  title: string
  url: string
  thumbnailUrl?: string | null
  thumbnail?: string | null
  duration?: string | null
  source?: string | null
  isShort?: boolean
}

interface AiEntityCard {
  kind: 'character' | 'cast' | 'episode' | 'anime'
  title: string
  subtitle?: string | null
  image?: string | null
  description?: string | null
  source?: string | null
  url?: string | null
}

interface AiVsComparison {
  nameA?: string
  imageA?: string | null
  nameB?: string
  imageB?: string | null
  winProbA?: number
  winnerName?: string
  statsA?: Record<string, number>
  statsB?: Record<string, number>
  summary?: string | null
  fighterA?: { name: string; image?: string | null; probability: number }
  fighterB?: { name: string; image?: string | null; probability: number }
  verdict?: string | null
}

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string
  animeCards?: AiAnimeCard[]
  images?: AiImageResult[]
  videos?: AiVideoResult[]
  entityCards?: AiEntityCard[]
  vsComparison?: AiVsComparison | null
}

function formatInlineMarkdown(text: string) {
  const cleaned = text.replace(/\|\|([^|]+)\|\|/g, '$1')
  const parts = cleaned.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="rounded bg-card-2 px-1.5 py-0.5 font-mono text-[13px] text-foreground">
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="text-muted italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <span key={idx}>{part}</span>
  })
}

function formatChaiText(text: string) {
  const lines = text.split('\n')
  const nodes: ReactNode[] = []
  lines.forEach((rawLine, i) => {
    const line = rawLine.trimEnd()
    const trimmed = line.trim()
    if (!trimmed) {
      nodes.push(<div key={`sp_${i}`} className="h-1.5" />)
      return
    }
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (hMatch) {
      const level = hMatch[1].length
      nodes.push(
        <div
          key={`h_${i}`}
          className={cn(
            'font-bold tracking-tight text-foreground',
            level <= 2 ? 'mt-2 text-[17px]' : 'mt-1.5 text-[15.5px]',
          )}
        >
          {formatInlineMarkdown(hMatch[2])}
        </div>,
      )
      return
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      nodes.push(<hr key={`hr_${i}`} className="my-2 border-border/50" />)
      return
    }
    const bulletMatch = trimmed.match(/^(?:[-*•]|(\d+)\.)\s+(.+)$/)
    if (bulletMatch) {
      nodes.push(
        <div key={`li_${i}`} className="flex items-start gap-2.5 pl-1 text-[15px] leading-relaxed text-foreground">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-rose-400" />
          <span className="min-w-0 flex-1">{formatInlineMarkdown(bulletMatch[2])}</span>
        </div>,
      )
      return
    }
    nodes.push(
      <p key={`p_${i}`} className="text-[15px] leading-relaxed text-foreground">
        {formatInlineMarkdown(trimmed)}
      </p>,
    )
  })
  return <div className="space-y-1">{nodes}</div>
}

async function fetchClientAnimeContext(
  prompt: string,
  watchlist: any[],
  priorMessages: ChatMsg[],
  onStatus: (s: string) => void,
): Promise<{ cards: AiAnimeCard[]; summary: unknown }> {
  const isGreeting = /^(hi+|hie+|hey+|hello+|yo+|sup+|hola|ok+|okay+|hm+|\?+|bruh+)$/i.test(prompt.trim())
  const isFollowUp = /^(why|how come|really|which|explain|tell me more|what do you mean|are you sure|good for me|why do you)\b/i.test(
    prompt.trim(),
  )
  if (isGreeting || isFollowUp || /\b(streak|coin|coins|zc|xp|level|balance|wallet)\b/i.test(prompt)) {
    return { cards: [], summary: null }
  }

  const isRec = /\b(suggest\w*|rec+om+end\w*|what should i watch|bored|random|pick|anything to watch|anything else|what else|more picks|another|else)\b/i.test(
    prompt,
  )
  const priorCardIds = priorMessages.flatMap((m) => (m.animeCards || []).map((c) => Number(c.id)))
  const watchedIds = new Set<number>(
    [...watchlist.map((w) => Number(w?.id)), ...priorCardIds].filter((n) => Number.isFinite(n) && n > 0),
  )

  const mapAniListMedia = (m: any): AiAnimeCard => ({
    id: Number(m.id),
    title: m.title?.english || m.title?.romaji || m.title?.native || 'Unknown',
    cover: m.coverImage?.large ?? null,
    episodes: m.episodes ?? null,
    latestEpisode: m.nextAiringEpisode?.episode ? Number(m.nextAiringEpisode.episode) - 1 : null,
    score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
    format: m.format ?? null,
    status: m.status ?? null,
    year: m.seasonYear ?? null,
    genres: Array.isArray(m.genres) ? m.genres.slice(0, 3) : [],
    source: 'anilist',
  })

  if (isRec) {
    const genreMatch = prompt.match(
      /\b(Action|Adventure|Comedy|Drama|Fantasy|Horror|Mystery|Psychological|Romance|Sci-Fi|Slice of Life|Sports|Supernatural|Thriller)\b/i,
    )
    let topGenre: string | null = genreMatch ? genreMatch[1] : null
    if (!topGenre && watchlist.length > 0) {
      const counts = new Map<string, number>()
      for (const item of watchlist) {
        for (const g of item?.genres || []) counts.set(g, (counts.get(g) || 0) + 1)
      }
      topGenre = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    }
    onStatus(topGenre ? `Searching ${topGenre} on AniList...` : 'Searching AniList...')
    try {
      const gql = topGenre
        ? `query ($genre: String) { Page(page: 1, perPage: 10) { media(type: ANIME, genre_in: [$genre], sort: SCORE_DESC, isAdult: false) { id title { english romaji native } coverImage { large } episodes averageScore format status seasonYear genres nextAiringEpisode { episode airingAt } } } }`
        : `query { Page(page: 1, perPage: 10) { media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) { id title { english romaji native } coverImage { large } episodes averageScore format status seasonYear genres nextAiringEpisode { episode airingAt } } } }`
      const init: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables: topGenre ? { genre: topGenre } : {} }),
      }
      const res = await fetch('/api/anilist', init).catch(() => fetch('https://graphql.anilist.co', init))
      if (res.ok) {
        const json = await res.json()
        const picks = (json?.data?.Page?.media || []).filter((m: any) => !watchedIds.has(Number(m.id))).slice(0, 3)
        const cards = picks.map(mapAniListMedia)
        if (cards.length > 0) {
          return { cards, summary: { mode: 'recommendations', topGenre, items: cards } }
        }
      }
    } catch {}
    return { cards: [], summary: null }
  }

  const looksLikeShowLookup =
    /\b(ep|eps|episode|episodes|latest|last|newest|airing|schedule|release|released|anime|manga|show|series|movie|info|details|about|anilist|mal|jikan|web|search|check|exist|exists|reached)\b/i.test(
      prompt,
    )
  if (!looksLikeShowLookup) return { cards: [], summary: null }
  const cleanShow = prompt
    .replace(
      /\b(whats|what's|what is|whtas|tell me|the|latest|last|newest|current|ep|eps|episode|episodes|of|on|for|about|when|does|is|airing|release|date|info|details|please|dude|bro|man|yo|show|get|some|web|search|check|anilist|or|mal|jikan|it|exists|exist|better|to)\b/gi,
      ' ',
    )
    .replace(/[?!.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleanShow.length >= 2 && cleanShow.split(' ').length <= 6) {
    onStatus('Searching AniList...')
    try {
      const gql = `query ($search: String) { Page(page: 1, perPage: 4) { media(search: $search, type: ANIME, sort: POPULARITY_DESC, isAdult: false) { id idMal title { english romaji native } coverImage { large } episodes averageScore format status seasonYear genres nextAiringEpisode { episode airingAt } } } }`
      const init: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables: { search: cleanShow } }),
      }
      const res = await fetch('/api/anilist', init).catch(() => fetch('https://graphql.anilist.co', init))
      if (res.ok) {
        const json = await res.json()
        const raw = json?.data?.Page?.media || []
        const cards: AiAnimeCard[] = raw.slice(0, 2).map(mapAniListMedia)
        const items = raw.slice(0, 2).map((m: any) => ({
          title: m.title?.english || m.title?.romaji || m.title?.native,
          episodes: m.episodes ?? null,
          latestAiredEpisode: m.nextAiringEpisode?.episode ? Number(m.nextAiringEpisode.episode) - 1 : null,
          nextAiringEpisode: m.nextAiringEpisode
            ? { episode: m.nextAiringEpisode.episode, airingAtIso: new Date(m.nextAiringEpisode.airingAt * 1000).toISOString() }
            : null,
          status: m.status,
          score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
        }))
        if (cards.length > 0) return { cards, summary: { mode: 'lookup', query: cleanShow, items } }
      }
    } catch {}
  }

  // Direct Wikipedia JSON web search fallback when AniList didn't match or user asked for web info
  if (/\b(web|search|check|info)\b/i.test(prompt)) {
    onStatus('Searching the web...')
    try {
      const wRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanShow || prompt)}&format=json&origin=*&srlimit=3`,
      )
      if (wRes.ok) {
        const wJson = await wRes.json()
        const hits = await Promise.all(
          (wJson?.query?.search || []).slice(0, 2).map(async (s: any) => {
            let extract = String(s.snippet || '').replace(/<[^>]+>/g, '')
            try {
              const exRes = await fetch(
                `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exchars=1200&titles=${encodeURIComponent(s.title)}&format=json&origin=*`,
              )
              if (exRes.ok) {
                const exJson = await exRes.json()
                const pages = exJson?.query?.pages || {}
                const firstPage = Object.values(pages)[0] as any
                if (firstPage?.extract) extract = String(firstPage.extract).trim()
              }
            } catch {}
            return {
              title: s.title,
              snippet: extract,
              url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(s.title || '').replace(/ /g, '_'))}`,
            }
          }),
        )
        if (hits.length > 0) return { cards: [], summary: { mode: 'web', query: cleanShow || prompt, hits } }
      }
    } catch {}
  }
  return { cards: [], summary: null }
}

function buildClientFallbackReply(summary: any, cards: AiAnimeCard[]): string | null {
  if (!summary) return null
  if (summary.mode === 'recommendations' && cards.length > 0) {
    const genreNote = summary.topGenre ? ` based on **${summary.topGenre}**` : ''
    const list = cards
      .map((c, i) => `${i + 1}. **${c.title}** (${[c.format, c.episodes ? `${c.episodes} ep` : null, c.score ? `★ ${c.score}` : null].filter(Boolean).join(' · ')})`)
      .join('\n')
    return `Here are top picks${genreNote}:\n\n${list}`
  }
  if (summary.mode === 'lookup' && Array.isArray(summary.items) && summary.items[0]) {
    const t = summary.items[0]
    const ep = t.latestAiredEpisode != null ? `Latest aired: **Episode ${t.latestAiredEpisode}**` : t.episodes ? `Total: **${t.episodes} episodes**` : 'Ongoing'
    const next = t.nextAiringEpisode ? ` · Next: Ep ${t.nextAiringEpisode.episode} (${String(t.nextAiringEpisode.airingAtIso).slice(0, 10)})` : ''
    return `**${t.title}** (${[t.status, t.score ? `★ ${t.score}` : null].filter(Boolean).join(' · ')})\n${ep}${next}`
  }
  if (summary.mode === 'web' && Array.isArray(summary.hits) && summary.hits[0]) {
    const h = summary.hits[0]
    return `**${h.title}**\n${h.snippet}\n${h.url}`
  }
  return null
}

type BgAiSnapshot = {
  sending: boolean
  status: string
  streamingReply: string
  messages: ChatMsg[]
}

function readCachedMessages(): ChatMsg[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function writeCachedMessages(msgs: ChatMsg[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(msgs.slice(-40)))
  } catch {}
}

const bgAi: BgAiSnapshot = {
  sending: false,
  status: 'Typing...',
  streamingReply: '',
  messages: readCachedMessages(),
}
const bgListeners = new Set<() => void>()
const notifyBgAi = () => bgListeners.forEach((fn) => fn())

export default function ZenkaAiPage() {
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const me = useProfile()
  const myList = useList()
  const bottomRef = useRef<HTMLDivElement>(null)

  const [settings, setSettings] = useState<WebAiSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_CACHE_KEY)
      return raw ? { ...DEFAULT_AI_SETTINGS, ...JSON.parse(raw) } : DEFAULT_AI_SETTINGS
    } catch {
      return DEFAULT_AI_SETTINGS
    }
  })

  const [messages, setMessages] = useState<ChatMsg[]>(() => bgAi.messages)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(() => bgAi.sending)
  const [thinkingStatus, setThinkingStatus] = useState(() => bgAi.status)
  const [streamingReply, setStreamingReply] = useState(() => bgAi.streamingReply)

  useEffect(() => {
    const sync = () => {
      setMessages([...bgAi.messages])
      setSending(bgAi.sending)
      setThinkingStatus(bgAi.status)
      setStreamingReply(bgAi.streamingReply)
    }
    bgListeners.add(sync)
    sync()
    return () => {
      bgListeners.delete(sync)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    void supabase
      .from('user_ai_settings')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }: { data: any }) => {
        if (!data) return
        const row = data as any
        const next: WebAiSettings = {
          aiName: row.ai_name || 'Haru',
          gender: row.gender || 'male',
          personalityPreset: row.personality_preset || 'calm_companion',
          purpose: row.purpose || 'Anime & chill companion',
          replyStyle: row.reply_style || 'casual_natural',
          charm: Number(row.charm ?? 70),
          attraction: Number(row.attraction ?? 40),
          affection: Number(row.affection ?? 65),
          humor: Number(row.humor ?? 65),
          sarcasm: Number(row.sarcasm ?? 35),
          independence: Number(row.independence ?? 70),
          emotionalIntelligence: Number(row.emotional_intelligence ?? 75),
          initiative: Number(row.initiative ?? 60),
          roleplayIntensity: Number(row.roleplay_intensity ?? 30),
          roleplayActions: row.roleplay_actions !== false,
          customPrompt: row.custom_prompt || '',
          memories: Array.isArray(row.memories) ? row.memories : [],
          avatarUrl: row.avatar_url ?? null,
          bannerUrl: row.banner_url ?? null,
        }
        setSettings(next)
        try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(next)) } catch {}
      })
  }, [user?.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, streamingReply])

  const sendPrompt = async (text: string) => {
    const clean = text.trim()
    if (!clean || bgAi.sending) return
    if (!user) {
      toast('Sign in to chat with Zenka AI', 'error')
      return
    }
    const { data: sess } = await supabase.auth.getSession()
    const token = sess.session?.access_token
    if (!token) {
      toast('Session expired. Please sign in again.', 'error')
      return
    }

    const userMsg: ChatMsg = { id: `${Date.now()}_u`, role: 'user', content: clean }
    const prior = bgAi.messages
    bgAi.messages = [...prior, userMsg].slice(-40)
    writeCachedMessages(bgAi.messages)
    bgAi.sending = true
    bgAi.status = 'Typing...'
    bgAi.streamingReply = ''
    setInput('')
    notifyBgAi()

    const ac = new AbortController()
    const timer = window.setTimeout(() => ac.abort(), 45_000)

    try {
      const watchingTitles = myList
        .filter((w: any) => String(w?.status || '').toLowerCase() === 'watching' || String(w?.status || '').toLowerCase() === 'current')
        .map((w: any) => w?.title)
        .filter(Boolean)
        .slice(0, 8)
      const completedTitles = myList
        .filter((w: any) => String(w?.status || '').toLowerCase() === 'completed' || String(w?.status || '').toLowerCase() === 'finished')
        .map((w: any) => w?.title)
        .filter(Boolean)
        .slice(0, 8)
      const res = await fetch(`${WORKER_BASE}/api/ai/chat`, {
        method: 'POST',
        signal: ac.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: clean,
          history: prior.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          aiSettings: settings,
          localContext: {
            displayName: me.name,
            bio: me.bio,
            watchingTitles,
            completedTitles,
          },
          stream: true,
        }),
      })
      const ct = (res.headers.get('content-type') || '').toLowerCase()
      let data: any = null
      if (ct.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buf = ''
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop() ?? ''
          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed.startsWith('data:')) continue
            const rawJson = trimmed.slice(5).trim()
            if (!rawJson) continue
            try {
              const ev = JSON.parse(rawJson) as any
              if (ev.type === 'status' && typeof ev.label === 'string') {
                bgAi.status = ev.label
                notifyBgAi()
              } else if (ev.type === 'delta' && typeof ev.chunk === 'string') {
                bgAi.status = 'Typing...'
                bgAi.streamingReply += ev.chunk
                notifyBgAi()
              } else if (ev.type === 'done') {
                data = ev.result
              } else if (ev.type === 'error') {
                throw new Error(ev.error || 'AI request failed')
              }
            } catch (parseErr: any) {
              if (parseErr?.message && !String(parseErr.message).includes('JSON')) throw parseErr
            }
          }
        }
      } else {
        data = (await res.json().catch(() => ({}))) as any
        if (!res.ok) throw new Error(data.error || `AI error (${res.status})`)
      }
      if (!data) throw new Error('No response from Zenka AI')
      const aiMsg: ChatMsg = {
        id: `${Date.now()}_a`,
        role: 'assistant',
        content: String(data.reply || ''),
        animeCards: Array.isArray(data.animeCards) ? data.animeCards : [],
        images: Array.isArray(data.images) ? data.images : [],
        videos: Array.isArray(data.videos) ? data.videos : [],
        entityCards: Array.isArray(data.entityCards) ? data.entityCards : [],
        vsComparison: data.vsComparison ?? null,
      }
      bgAi.messages = [...bgAi.messages, aiMsg].slice(-40)
      writeCachedMessages(bgAi.messages)
    } catch (e: any) {
      const fallbackCtx = await fetchClientAnimeContext(clean, myList, prior, (s) => {
        bgAi.status = s
        notifyBgAi()
      }).catch(() => ({ cards: [], summary: null }))
      const directReply = buildClientFallbackReply(fallbackCtx.summary, fallbackCtx.cards)
      if (directReply) {
        const aiMsg: ChatMsg = {
          id: `${Date.now()}_a`,
          role: 'assistant',
          content: directReply,
          animeCards: fallbackCtx.cards,
        }
        bgAi.messages = [...bgAi.messages, aiMsg].slice(-40)
        writeCachedMessages(bgAi.messages)
      } else {
        const msg = e?.name === 'AbortError' ? 'Zenka AI timed out. Please try again.' : e?.message || 'Zenka AI unavailable'
        toast(msg, 'error')
      }
    } finally {
      window.clearTimeout(timer)
      bgAi.sending = false
      bgAi.status = 'Typing...'
      bgAi.streamingReply = ''
      notifyBgAi()
    }
  }

  const aiName = settings.aiName || 'Haru'

  return (
    <main className="mx-auto flex h-dvh w-full max-w-4xl flex-col overflow-hidden bg-background">
      {/* Header with optional custom banner */}
      <header className="relative overflow-hidden border-b border-border px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        {settings.bannerUrl && (
          <>
            <img src={settings.bannerUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 to-background" />
          </>
        )}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/home'))}
              className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-foreground"
              title="Back"
            >
              <ArrowLeft className="size-4" />
            </button>
            {settings.avatarUrl ? (
              <img src={settings.avatarUrl} alt={aiName} className="size-9 rounded-full border border-border object-cover" />
            ) : (
              <span className="grid size-9 place-items-center rounded-full border border-border bg-card">
                <Sparkles className={cn('size-4 text-foreground', sending && 'animate-spin')} />
              </span>
            )}
            <div>
              <h1 className="text-base font-semibold text-foreground">{aiName}</h1>
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                {sending ? 'TYPING...' : 'READY'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  bgAi.messages = []
                  bgAi.streamingReply = ''
                  try { localStorage.removeItem(CACHE_KEY) } catch {}
                  notifyBgAi()
                }}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-foreground"
                title="Clear chat"
              >
                <Trash2 className="size-4" />
              </button>
            )}
            <Link
              to="/ai/settings"
              className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-foreground"
              title="AI Companion Settings"
            >
              <Settings className="size-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Body */}
      <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5">
        {!authLoading && !user ? (
          <div className="mx-auto mt-16 max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
            <Sparkles className="mx-auto size-8 text-muted" />
            <h2 className="mt-3 text-base font-bold text-foreground">Sign in to talk to {aiName}</h2>
            <p className="mt-1 text-xs text-muted">Your AI companion syncs with your watchlist, ZC wallet, and custom settings.</p>
            <Link to="/login" className="mt-4 inline-block rounded-full bg-foreground px-5 py-2 text-xs font-bold text-background">
              Sign In
            </Link>
          </div>
        ) : messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-lg flex-col justify-center">
            {settings.avatarUrl ? (
              <img src={settings.avatarUrl} alt={aiName} className="size-14 rounded-full border border-border object-cover" />
            ) : (
              <span className="grid size-13 place-items-center rounded-full border border-border bg-card">
                <Sparkles className="size-6 text-foreground" />
              </span>
            )}
            <h2 className="mt-4 text-2xl font-semibold text-foreground">Talk to {aiName}</h2>
            <p className="mt-1 text-sm text-muted">
              Anime companion · AniList, MAL, Kitsu, Web & your Zenkai data.
            </p>
            <div className="mt-6 divide-y divide-border border-y border-border">
              {[
                'What should I watch next?',
                'Dark psychological anime under 24 episodes',
                'Check my ZC & streak',
                "What's airing today?",
              ].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void sendPrompt(s)}
                  className="flex w-full items-center justify-between py-3.5 text-left text-sm text-foreground transition hover:text-muted"
                >
                  <span>{s}</span>
                  <ArrowRight className="size-4 text-muted" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="border-b border-border/40 pb-3 pt-1">
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted">You</p>
                  <p className="text-[15px] font-medium leading-relaxed text-foreground">
                    {m.content}
                  </p>
                </div>
              ) : (
                <div key={m.id} className="space-y-3">
                  {m.entityCards && m.entityCards.length > 0 && (
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {m.entityCards.map((ent, eIdx) => (
                        <div
                          key={`ent_${eIdx}`}
                          className="flex min-w-[260px] max-w-sm shrink-0 items-center gap-3 overflow-hidden rounded-xl border border-border bg-card p-2.5"
                        >
                          {ent.image && (
                            <img
                              src={ent.image.replace(/^http:\/\//i, 'https://')}
                              alt={ent.title}
                              className="h-16 w-12 shrink-0 rounded-lg object-cover object-top"
                              referrerPolicy="no-referrer"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                              {ent.kind} {ent.source ? `• ${ent.source}` : ''}
                            </p>
                            <p className="truncate text-sm font-bold text-foreground">{ent.title}</p>
                            {ent.subtitle && <p className="truncate text-xs text-muted">{ent.subtitle}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const imgs = m.images || []
                    const vids = m.videos || []
                    const usedImgIdx = new Set<number>()
                    const usedVidIdx = new Set<number>()
                    let renderedVsInline = false

                    const renderInlineImg = (img: AiImageResult, key: string) => (
                      <a
                        key={key}
                        href={img.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group block max-w-sm overflow-hidden rounded-xl border border-border bg-card transition hover:border-foreground/40"
                      >
                        {(img.caption || img.source) && (
                          <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-card-2/60 px-3 py-1.5">
                            {img.caption && (
                              <p className="truncate text-[11.5px] font-semibold text-foreground">{img.caption}</p>
                            )}
                            {img.source && (
                              <span className="shrink-0 rounded bg-card px-1.5 py-0.5 text-[10px] text-muted">
                                {img.source}
                              </span>
                            )}
                          </div>
                        )}
                        <img
                          src={img.url.replace(/^http:\/\//i, 'https://')}
                          alt={img.caption || 'Anime image'}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                        />
                      </a>
                    )

                    const renderVideoCard = (v: AiVideoResult, key: string) => {
                      const ytMatch = v.url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/)
                      const embedUrl = ytMatch ? `https://www.youtube.com/embed/${ytMatch[1]}?rel=0` : null
                      const thumb = (v.thumbnailUrl || v.thumbnail || '').replace(/^http:\/\//i, 'https://')
                      const isPortrait = Boolean(v.isShort || v.url.includes('/shorts/') || v.url.includes('instagram.com/reel'))
                      return (
                        <div key={key} className={cn('shrink-0 overflow-hidden rounded-xl border border-border bg-card', isPortrait ? 'w-52' : 'w-72')}>
                          {embedUrl ? (
                            <iframe
                              src={embedUrl}
                              title={v.title}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              className={cn('w-full border-0', isPortrait ? 'aspect-[9/16]' : 'aspect-video')}
                            />
                          ) : (
                            <a href={v.url} target="_blank" rel="noreferrer" className="block">
                              {thumb && <img src={thumb} alt={v.title} className={cn('w-full object-cover', isPortrait ? 'aspect-[9/16]' : 'h-40')} referrerPolicy="no-referrer" />}
                            </a>
                          )}
                          <div className="border-t border-border/60 bg-card-2/60 px-2.5 py-1.5">
                            <p className="truncate text-[11.5px] font-semibold text-foreground">{v.title}</p>
                            {v.source && (
                              <p className="truncate text-[10px] text-muted">
                                {v.source}{v.duration ? ` • ${v.duration}` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    }

                    const renderVsCard = (vs: AiVsComparison, key: string) => {
                      const nameA = vs.nameA || vs.fighterA?.name || 'Fighter A'
                      const nameB = vs.nameB || vs.fighterB?.name || 'Fighter B'
                      const imgA = (vs.imageA || vs.fighterA?.image || '').replace(/^http:\/\//i, 'https://')
                      const imgB = (vs.imageB || vs.fighterB?.image || '').replace(/^http:\/\//i, 'https://')
                      const probA = Math.max(5, Math.min(95, Math.round(vs.winProbA ?? vs.fighterA?.probability ?? 50)))
                      const probB = 100 - probA
                      const verdictText = vs.summary || vs.verdict || ''
                      const statKeys = vs.statsA ? Object.keys(vs.statsA) : []
                      return (
                        <div key={key} className="max-w-lg overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              {imgA && (
                                <img src={imgA} alt={nameA} className="size-14 shrink-0 rounded-xl object-cover object-top" referrerPolicy="no-referrer" />
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-foreground">{nameA}</p>
                                <p className="text-xs font-bold text-rose-400">{probA}%</p>
                              </div>
                            </div>
                            <span className="shrink-0 rounded-lg bg-rose-500/20 px-2.5 py-1 text-xs font-black tracking-wider text-rose-400">VS</span>
                            <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5 text-right">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-foreground">{nameB}</p>
                                <p className="text-xs font-bold text-sky-400">{probB}%</p>
                              </div>
                              {imgB && (
                                <img src={imgB} alt={nameB} className="size-14 shrink-0 rounded-xl object-cover object-top" referrerPolicy="no-referrer" />
                              )}
                            </div>
                          </div>
                          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-card-2">
                            <div className="bg-rose-500 transition-all duration-700" style={{ width: `${probA}%` }} />
                            <div className="bg-sky-500 transition-all duration-700" style={{ width: `${probB}%` }} />
                          </div>
                          {statKeys.length > 0 && vs.statsA && vs.statsB && (
                            <div className="mt-3.5 space-y-2 border-t border-border/50 pt-3">
                              {statKeys.map((sk) => {
                                const aVal = Math.max(0, Math.min(100, Number(vs.statsA?.[sk] ?? 50)))
                                const bVal = Math.max(0, Math.min(100, Number(vs.statsB?.[sk] ?? 50)))
                                return (
                                  <div key={sk} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[11px]">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <span className="font-mono font-semibold text-rose-400">{aVal}</span>
                                      <div className="h-1.5 w-full max-w-[110px] overflow-hidden rounded-full bg-card-2">
                                        <div className="ml-auto h-full bg-rose-500 transition-all duration-700" style={{ width: `${aVal}%` }} />
                                      </div>
                                    </div>
                                    <span className="w-9 text-center font-bold uppercase tracking-wider text-muted">{sk}</span>
                                    <div className="flex items-center gap-1.5">
                                      <div className="h-1.5 w-full max-w-[110px] overflow-hidden rounded-full bg-card-2">
                                        <div className="h-full bg-sky-500 transition-all duration-700" style={{ width: `${bVal}%` }} />
                                      </div>
                                      <span className="font-mono font-semibold text-sky-400">{bVal}</span>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                          {(vs.winnerName || verdictText) && (
                            <div className="mt-3 border-t border-border/50 pt-2.5">
                              {vs.winnerName && (
                                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                                  Winner: {vs.winnerName}
                                </p>
                              )}
                              {verdictText && <p className="text-xs leading-relaxed text-muted">{verdictText}</p>}
                            </div>
                          )}
                        </div>
                      )
                    }

                    const hasMarkers = /\[\[(?:IMG|VIDEO):\d+\]\]|\[\[VS_CARD\]\]/.test(m.content)
                    const contentNodes = (() => {
                      if (hasMarkers) {
                        const parts = m.content.split(/(\[\[(?:IMG|VIDEO):\d+\]\]|\[\[VS_CARD\]\])/g)
                        return parts.map((part, idx) => {
                          const imgMatch = part.match(/^\[\[IMG:(\d+)\]\]$/)
                          if (imgMatch) {
                            const i = Number(imgMatch[1])
                            if (imgs[i] && !usedImgIdx.has(i)) {
                              usedImgIdx.add(i)
                              return renderInlineImg(imgs[i], `img_${idx}_${i}`)
                            }
                            return null
                          }
                          const vidMatch = part.match(/^\[\[VIDEO:(\d+)\]\]$/)
                          if (vidMatch) {
                            const vi = Number(vidMatch[1])
                            if (vids[vi] && !usedVidIdx.has(vi)) {
                              usedVidIdx.add(vi)
                              return (
                                <div key={`vid_inline_${idx}_${vi}`} className="flex gap-3 overflow-x-auto pb-1">
                                  {renderVideoCard(vids[vi], `vid_${idx}_${vi}`)}
                                </div>
                              )
                            }
                            return null
                          }
                          if (part === '[[VS_CARD]]' && m.vsComparison && !renderedVsInline) {
                            renderedVsInline = true
                            return renderVsCard(m.vsComparison, `vs_inline_${idx}`)
                          }
                          const txt = part.trim()
                          if (!txt) return null
                          return <div key={`txt_${idx}`}>{formatChaiText(txt)}</div>
                        })
                      }
                      const blocks = m.content.split(/\n{2,}/)
                      return blocks.map((para, pIdx) => (
                        <div key={`p_${pIdx}`} className="space-y-3">
                          {formatChaiText(para)}
                          {imgs[pIdx] && (() => {
                            usedImgIdx.add(pIdx)
                            return renderInlineImg(imgs[pIdx], `auto_img_${pIdx}`)
                          })()}
                        </div>
                      ))
                    })()

                    const remainingImgs = imgs.filter((_, i) => !usedImgIdx.has(i))
                    const remainingVids = vids.filter((_, i) => !usedVidIdx.has(i))
                    return (
                      <>
                        {contentNodes}
                        {remainingImgs.length > 0 && (
                          <div className="flex gap-3 overflow-x-auto pb-1">
                            {remainingImgs.map((img, i) => renderInlineImg(img, `rem_img_${i}`))}
                          </div>
                        )}
                        {m.vsComparison && !renderedVsInline && renderVsCard(m.vsComparison, 'vs_tail')}
                        {remainingVids.length > 0 && (
                          <div className="flex gap-3 overflow-x-auto pb-1">
                            {remainingVids.map((v, vIdx) => renderVideoCard(v, `rem_vid_${vIdx}`))}
                          </div>
                        )}
                      </>
                    )
                  })()}
                  {m.animeCards && m.animeCards.length > 0 && (
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {m.animeCards.map((c) => {
                        const epLabel = c.episodes
                          ? `${c.episodes} ep`
                          : c.latestEpisode
                            ? `Ep ${c.latestEpisode} latest`
                            : null
                        const meta = [c.format, c.year, epLabel, c.score ? `★ ${c.score}` : null]
                          .filter(Boolean)
                          .join(' · ')
                        const href =
                          c.source === 'anilist' && c.id > 0
                            ? `/anime/${c.id}`
                            : `/browse?q=${encodeURIComponent(c.title)}`
                        return (
                          <Link
                            key={`${c.source}_${c.id}`}
                            to={href}
                            className="group flex w-72 shrink-0 items-center gap-3 rounded-xl border border-border bg-card p-3 transition hover:border-foreground/40 hover:bg-card-2"
                          >
                            {c.cover && (
                              <img
                                src={c.cover}
                                alt={c.title}
                                className="h-20 w-14 shrink-0 rounded-lg border border-border/60 object-cover"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-1.5">
                                <p className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">
                                  {c.title}
                                </p>
                                <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-foreground" />
                              </div>
                              {meta && (
                                <p className="truncate text-[11px] text-muted">{meta}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {c.status && (
                                  <span className="rounded bg-card-2 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                                    {c.status.replace(/_/g, ' ')}
                                  </span>
                                )}
                                {(c.genres || []).slice(0, 2).map((g) => (
                                  <span
                                    key={g}
                                    className="rounded border border-border/80 px-1.5 py-0.5 text-[10px] text-muted"
                                  >
                                    {g}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              ),
            )}
            {sending && (
              <div className="space-y-2">
                {streamingReply ? (
                  <div className="space-y-2 text-[15px] leading-relaxed text-foreground">
                    {formatChaiText(streamingReply.replace(/\[\[(?:IMG|VIDEO):?\d*\]?\]?|\[\[VS_CARD\]?\]?/g, ''))}
                    <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground/70 align-middle" />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span className="inline-flex items-center gap-1" aria-label="Typing">
                      <span className="size-1.5 animate-bounce rounded-full bg-muted [animation-delay:0ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-muted [animation-delay:150ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-muted [animation-delay:300ms]" />
                    </span>
                    {thinkingStatus && thinkingStatus !== 'Typing...' && <span>{thinkingStatus}</span>}
                  </div>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void sendPrompt(input)
        }}
        className="border-t border-border px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-6 sm:py-3"
      >
        <div className="flex items-center gap-2 rounded-3xl border border-border bg-card px-4 py-1.5">
          <input
            type="text"
            value={input}
            maxLength={500}
            onChange={(e) => setInput(e.target.value.slice(0, 500))}
            placeholder={`Message ${aiName}...`}
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-foreground placeholder:text-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground text-background transition disabled:opacity-30"
          >
            <Send className="size-4" />
          </button>
        </div>
      </form>
    </main>
  )
}
