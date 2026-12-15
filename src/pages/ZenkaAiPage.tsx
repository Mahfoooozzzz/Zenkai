import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Send, Settings, Sparkles, Trash2 } from 'lucide-react'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/profile'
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
  charm: number
  attraction: number
  affection: number
  roleplayActions: boolean
  customPrompt: string
  avatarUrl?: string | null
  bannerUrl?: string | null
}

export const DEFAULT_AI_SETTINGS: WebAiSettings = {
  aiName: 'Haru',
  gender: 'male',
  personalityPreset: 'calm_companion',
  charm: 70,
  attraction: 40,
  affection: 65,
  roleplayActions: true,
  customPrompt: '',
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

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string
  animeCards?: AiAnimeCard[]
}

function formatChaiText(text: string) {
  const parts = text.split(/(\*[^*]+\*)/g)
  return parts.map((part, idx) =>
    part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
      <em key={idx} className="text-muted italic">
        {part.slice(1, -1)}
      </em>
    ) : (
      <span key={idx}>{part}</span>
    ),
  )
}

export default function ZenkaAiPage() {
  const { user, loading: authLoading } = useAuth()
  const me = useProfile()
  const bottomRef = useRef<HTMLDivElement>(null)

  const [settings, setSettings] = useState<WebAiSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_CACHE_KEY)
      return raw ? { ...DEFAULT_AI_SETTINGS, ...JSON.parse(raw) } : DEFAULT_AI_SETTINGS
    } catch {
      return DEFAULT_AI_SETTINGS
    }
  })

  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })

  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [thinkingStatus, setThinkingStatus] = useState('Thinking...')
  const [streamingReply, setStreamingReply] = useState('')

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
          charm: Number(row.charm ?? 70),
          attraction: Number(row.attraction ?? 40),
          affection: Number(row.affection ?? 65),
          roleplayActions: row.roleplay_actions !== false,
          customPrompt: row.custom_prompt || '',
          avatarUrl: row.avatar_url ?? null,
          bannerUrl: row.banner_url ?? null,
        }
        setSettings(next)
        try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(next)) } catch {}
      })
  }, [user?.id])

  useEffect(() => {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(messages.slice(-40))) } catch {}
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendPrompt = async (text: string) => {
    const clean = text.trim()
    if (!clean || sending) return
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
    const prior = messages
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setSending(true)
    setThinkingStatus('Reading your vibe & chat...')
    setStreamingReply('')

    const ac = new AbortController()
    const timer = window.setTimeout(() => ac.abort(), 45_000)

    try {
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
                setThinkingStatus(ev.label)
              } else if (ev.type === 'delta' && typeof ev.chunk === 'string') {
                setThinkingStatus('Typing...')
                setStreamingReply((prev) => prev + ev.chunk)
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
      }
      setMessages((prev) => [...prev, aiMsg])
    } catch (e: any) {
      const msg = e?.name === 'AbortError' ? 'Zenka AI timed out. Please try again.' : e?.message || 'Zenka AI unavailable'
      toast(msg, 'error')
    } finally {
      window.clearTimeout(timer)
      setSending(false)
      setThinkingStatus('Thinking...')
      setStreamingReply('')
    }
  }

  const aiName = settings.aiName || 'Haru'

  return (
    <main className="mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-3xl flex-col bg-background md:h-dvh">
      {/* Header with optional custom banner */}
      <header className="relative overflow-hidden border-b border-border px-4 py-3 sm:px-6">
        {settings.bannerUrl && (
          <>
            <img src={settings.bannerUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 to-background" />
          </>
        )}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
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
                {sending ? thinkingStatus : 'READY'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([])
                  try { localStorage.removeItem(CACHE_KEY) } catch {}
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
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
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
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-card-2 px-4 py-2.5 text-sm leading-relaxed text-foreground">
                    {m.content}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="space-y-3">
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
                    {formatChaiText(m.content)}
                  </p>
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
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
                    {formatChaiText(streamingReply)}
                    <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground/70 align-middle" />
                  </p>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Sparkles className="size-3.5 animate-spin" />
                    <span>{thinkingStatus}</span>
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
        className="border-t border-border px-4 py-3 sm:px-6"
      >
        <div className="flex items-center gap-2 rounded-3xl border border-border bg-card px-4 py-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, 1000))}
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
