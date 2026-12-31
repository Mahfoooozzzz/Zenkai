import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'framer-motion'
import { ArrowDown, BadgeCheck, Bug, Clapperboard, Crown, EyeOff, Flame, Headphones, Heart, Lightbulb, Loader2, Maximize2, MessageSquare, Mic, MicOff, Minimize2, MoreHorizontal, Pin, Play, Plus, Reply, Search, Send, Smile, Shuffle, Sparkles, Trophy, Tv, Users, Volume2, X } from 'lucide-react'
import { DiscordIcon, GithubIcon, TelegramIcon } from '../components/BrandIcons'
import { DISCORD_URL, REPO_URL, TELEGRAM_URL } from '../lib/app'
import { useAniList } from '../lib/anilist'
import { useProfile } from '../lib/profile'
import { useAuth } from '../context/AuthContext'
import { Avatar as RichAvatar } from '../components/Avatar'
import { toast } from '../lib/toast'
import { searchAnime } from '../services/anilist'
import type { AniMedia } from '../types/anime'
import { cn, pickTitle } from '../lib/utils'
import { awardMessageXp } from '../lib/ascension/ascensionStore'
import { Leaderboard } from '../components/Leaderboard'
import { type CommunityPost } from '../lib/supabase'
import { useGroupVoice } from '../hooks/useGroupVoice'
import { useRoom, type RoomUser } from '../hooks/useRoom'
import { MediaBlock, parseContent, previewOf } from '../components/ChatMedia'
import { ChatInput, type ChatInputHandle } from '../components/ChatInput'
import { EmojiImg } from '../components/EmojiImg'
import { EmojiPicker } from '../components/EmojiPicker'
import { MentionSuggest, applyMentionPick } from '../components/MentionSuggest'
import { Emoji, MsgMenu, REACTIONS, holdProps } from '../components/ChatMenu'
import { TextEffectRenderer } from '../components/ascension/TextEffectRenderer'
import { ascensionCell, getAscensionState } from '../lib/ascension/ascensionStore'

/* ------------------------------------------------------------------ data */

const CHANNELS = [
  {
    id: 'General',
    label: 'general',
    icon: MessageSquare,
    desc: 'Anything anime, anytime',
    tint: '#a1a1aa',
    starters: ['What are you watching right now?', 'Which anime made you cry the hardest?', 'Best opening of all time, go.', 'What anime did you drop and why?'],
  },
  {
    id: 'Episode Talk',
    label: 'episode-talk',
    icon: Tv,
    desc: 'React to the latest episodes',
    tint: '#a1a1aa',
    starters: ['That episode… I have no words.', 'Rate this week’s episode out of 10.', 'Animation of the season so far?', 'Who stole the show this week?'],
  },
  {
    id: 'Recommendations',
    label: 'recommendations',
    icon: Flame,
    desc: 'Hidden gems and sure bets',
    tint: '#a1a1aa',
    starters: ['Recommend me something short and great.', 'A hidden gem nobody talks about:', 'Best anime to start with for a newbie?', 'Something that feels like Frieren?'],
  },
  {
    id: 'Theories',
    label: 'theories',
    icon: Sparkles,
    desc: 'Lore, predictions, spoilers',
    tint: '#a1a1aa',
    starters: ['My wildest prediction is…', 'Is the villain actually right?', 'A detail everyone missed:', 'How do you think it ends?'],
  },
  {
    id: 'Suggestions',
    label: 'suggestions',
    icon: Lightbulb,
    desc: 'Ideas, servers, features',
    tint: '#a1a1aa',
    starters: ['Feature request:', 'Please add this server:', 'Something that would make Zenkai better:', 'Extension or server request:'],
  },
  {
    id: 'Bugs',
    label: 'bugs',
    icon: Bug,
    desc: 'Something broken? Tell us',
    tint: '#a1a1aa',
    starters: ['Bug: what happened, on which page?', 'Video won’t play on:', 'Device and browser:', 'Steps to reproduce:'],
  },
] as const

type ChannelId = (typeof CHANNELS)[number]['id']

const NAMES = ['Goku_SSJ', 'Luffy_StrawHat', 'Tanjiro_Hashira', 'Gojo_Limitless', 'Zoro_Lost', 'Levi_Captain', 'Frieren_Mage', 'Killua_Lightning', 'Sasuke_Uchiha', 'Naruto_Hokage', 'Mikasa_Scout', 'Deku_OneForAll', 'Sukuna_King', 'Rengoku_Flame', 'Eren_Titan', 'Ichigo_Bankai']
const randomName = () => NAMES[Math.floor(Math.random() * NAMES.length)]
const EMOJIS = ['🔥', '❤️', '✨', '🍿', '😂', '😭', '💯', '👑', '🫡']
const MAX_LEN = 600

const LINKS = [
  { name: 'Discord', note: 'Voice chats and events', href: DISCORD_URL, brand: '#5865F2', icon: <DiscordIcon className="size-5" /> },
  { name: 'Telegram', note: 'Updates and requests', href: TELEGRAM_URL, brand: '#27A7E9', icon: <TelegramIcon className="size-5" /> },
  { name: 'GitHub', note: 'Report bugs, send ideas', href: REPO_URL, brand: '#8b949e', icon: <GithubIcon className="size-5" /> },
]

/* --------------------------------------------------------------- helpers */

function hue(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360
  return h
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function dayLabel(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const yest = new Date()
  yest.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yest.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

const isTemp = (id: string) => id.startsWith('temp-')

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the chat still works */
  }
}

type Row = { kind: 'day'; key: string; label: string } | { kind: 'msg'; key: string; msg: CommunityPost; first: boolean; last: boolean }

/** Same author, same day, within five minutes: bubbles stack under one name and avatar. */
function joins(a: CommunityPost | undefined, b: CommunityPost | undefined) {
  if (!a || !b || a.username !== b.username) return false
  const ta = new Date(a.created_at)
  const tb = new Date(b.created_at)
  return ta.toDateString() === tb.toDateString() && Math.abs(tb.getTime() - ta.getTime()) < 5 * 60e3
}

function buildRows(messages: CommunityPost[]): Row[] {
  const rows: Row[] = []
  messages.forEach((msg, i) => {
    const prev = messages[i - 1]
    const next = messages[i + 1]
    if (!prev || new Date(prev.created_at).toDateString() !== new Date(msg.created_at).toDateString()) {
      rows.push({ kind: 'day', key: `day-${msg.id}`, label: dayLabel(msg.created_at) })
    }
    rows.push({ kind: 'msg', key: msg.id, msg, first: !joins(prev, msg), last: !joins(msg, next) })
  })
  return rows
}

/** Messages are stored as "Name (@handle)": the chat shows the name only; the handle is just for the profile link. */
function splitAuthor(raw: string): { name: string; handle?: string } {
  const m = raw.match(/^(.*?)\s*\(@([a-zA-Z0-9_-]+)\)\s*$/)
  if (m) return { name: m[1].trim() || m[2], handle: m[2] }
  if (raw.startsWith('@')) return { name: raw.slice(1), handle: raw.slice(1) }
  return { name: raw }
}

type ChatProfile = { name: string; handle?: string; avatar: string | null; frame: string | null; effect: string; font: string; color: string | null; level: number; verified: boolean }

/** A member's name in their equipped effect, font and colour. */
function FancyName({ name, effect, font, color, className }: { name: string; effect?: string | null; font?: string | null; color?: string | null; className?: string }) {
  return <TextEffectRenderer text={name} effectId={effect || 'none'} fontId={font || 'default'} colorId={color || 'default'} fallbackClass="text-foreground" className={cn('max-w-full truncate align-bottom text-[0.8rem] font-bold leading-tight', className)} />
}

/* ------------------------------------------------------------ small bits */

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  )
}

function Avatar({ name, src, frame, size = 36, animateFrame }: { name: string; src?: string | null; frame?: string | null; size?: number; animateFrame?: boolean }) {
  if (src || frame) {
    return <RichAvatar size={size} src={src} frame={frame} name={name} animateFrame={animateFrame} />
  }
  const h = hue(name)
  const style: CSSProperties = { width: size, height: size, fontSize: size * 0.4 }
  return (
    <span
      aria-hidden
      style={{ ...style, background: `hsl(${h} 6% ${28 + (h % 5) * 3}%)` }}
      className="grid shrink-0 place-items-center rounded-full font-display font-black text-white ring-1 ring-white/10"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

/** ||spoiler|| text stays blurred until tapped. */
function Spoiler({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        setOpen((o) => !o)
      }}
      aria-label={open ? 'Hide spoiler' : 'Reveal spoiler'}
      className={cn('mx-0.5 inline rounded-md px-1.5 py-px align-baseline transition duration-200', open ? 'bg-black/20' : 'cursor-pointer select-none bg-black/30 blur-[5px] hover:blur-[4px]')}
    >
      {children}
    </button>
  )
}

const ANY_EMOJI = /:(noto|7tv)-([0-9A-Za-z_]+):|\[EMOJI\|(https?:\/\/[^|\]\s]+)\|([^\]]*)\]/gi

/** Plain text with ":noto-…:", ":7tv-…:" and "[EMOJI|url|name]" tokens turned into inline animated emojis (bigger when the message is only emojis). */
function Emojified({ text, big }: { text: string; big?: boolean }) {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(ANY_EMOJI)) {
    const at = m.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    if (m[3]) {
      const sz = big ? 44 : 24
      out.push(
        <img
          key={at}
          src={m[3]}
          alt={m[4] || 'emoji'}
          loading="lazy"
          referrerPolicy="no-referrer"
          width={sz}
          height={sz}
          style={{ width: sz, height: sz }}
          className="inline-block shrink-0 align-text-bottom object-contain"
        />,
      )
    } else {
      out.push(<EmojiImg key={at} kind={m[1]} id={m[2]} size={big ? 44 : 24} />)
    }
    last = at + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return <>{out}</>
}

function CodeSnippetBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const [playOpen, setPlayOpen] = useState(false)
  const isHtml =
    /^(html|htm)$/i.test(lang.trim()) ||
    /<!doctype\s+html|<html[\s>]|<body[\s>]|<script[\s>]|<style[\s>]/i.test(code)

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-white/15 bg-[#0B0B0F]">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px]">
        <span className="font-mono font-semibold uppercase tracking-wider text-white/60">
          {lang.trim() || 'code'}
        </span>
        <div className="flex items-center gap-2">
          {isHtml && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setPlayOpen(true)
              }}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 font-medium text-emerald-300 hover:bg-emerald-500/30"
            >
              ▶ Play
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              navigator.clipboard?.writeText(code)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
            className="rounded-md bg-white/10 px-2 py-0.5 font-medium text-white/80 hover:bg-white/20"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <pre className="max-h-80 overflow-x-auto p-3 text-xs leading-relaxed text-zinc-100">
        <code>{code}</code>
      </pre>
      {playOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 backdrop-blur-sm"
          onClick={() => setPlayOpen(false)}
        >
          <div
            className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0D0D12]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
              <span className="text-xs font-semibold text-white">HTML Preview</span>
              <button
                type="button"
                onClick={() => setPlayOpen(false)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white hover:bg-white/20"
              >
                Close
              </button>
            </div>
            <iframe
              title="HTML Preview"
              sandbox="allow-scripts"
              srcDoc={code}
              className="h-full w-full flex-1 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  )
}

function RichText({ text }: { text: string }) {
  const codeChunks = text.split(/(```[^\n]*\n[\s\S]*?(?:```|$))/g)
  if (codeChunks.length > 1) {
    return (
      <div className="space-y-1.5">
        {codeChunks.map((chunk, idx) => {
          if (chunk.startsWith('```')) {
            const nl = chunk.indexOf('\n')
            const lang = nl > 3 ? chunk.slice(3, nl).trim() : ''
            const body = (nl >= 0 ? chunk.slice(nl + 1) : chunk.slice(3)).replace(/```$/, '').trimEnd()
            return <CodeSnippetBlock key={idx} lang={lang} code={body} />
          }
          return chunk.trim() ? <RichText key={idx} text={chunk} /> : null
        })}
      </div>
    )
  }
  const parts = text.split(/(\|\|[^|]+?\|\|)/g)
  const stripped = text.replace(ANY_EMOJI, '').trim()
  const count = text.match(ANY_EMOJI)?.length ?? 0
  const big = stripped === '' && count > 0 && count <= 5
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((p, i) => (p.length > 4 && p.startsWith('||') && p.endsWith('||') ? <Spoiler key={i}><Emojified text={p.slice(2, -2)} /></Spoiler> : <span key={i}><Emojified text={p} big={big} /></span>))}
    </p>
  )
}

/** Text, spoilers, links, GIFs, images, videos and AI embed cards in one message. */
function MessageBody({ text, onMedia }: { text: string; onMedia?: () => void }) {
  const [playingVideo, setPlayingVideo] = useState<string | null>(null)
  const cardRe = /\[ZENKA_CARD\|([^|]*)\|([^|]*)\|([^|]*)\|([^\]]*)\]/g
  const videoRe = /\[ZENKA_VIDEO\|([^|]*)\|([^|]*)\|([^|]*)\|([^\]]*)\]/g
  const vsRe = /\[ZENKA_VS\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^\]]*)\]/g
  const cards: Array<{ title: string; subtitle: string; image: string; link: string }> = []
  const videos: Array<{ title: string; source: string; thumbnail: string; url: string }> = []
  const vsCards: Array<{ nameA: string; imgA: string; nameB: string; imgB: string; probA: number; probB: number; verdict: string }> = []

  const safePinImg = (u: string) =>
    u ? u.trim().replace(/^http:\/\//i, 'https://').replace(/i\.pinimg\.com\/originals\//i, 'i.pinimg.com/736x/') : u
  const normalizedRaw = text
    .replace(/\[(ZENKA_(?:CARD|VIDEO|VS)\|[^\]]*)\]/g, (_m, inner) => `[${inner.replace(/\s*\r?\n\s*/g, '')}]`)
    .replace(/\[(ZENKA_(?:CARD|VIDEO|VS)\|[^\]]*)$/, (_m, inner) => `[${inner.replace(/\s*\r?\n\s*/g, '')}]`)

  const cleanedText = normalizedRaw
    .replace(cardRe, (_m, title, subtitle, image, link) => {
      const safeImg = safePinImg(image)
      const safeLnk = safePinImg(link || safeImg)
      if (safeImg) cards.push({ title: title.trim(), subtitle: subtitle.trim(), image: safeImg, link: safeLnk })
      return ''
    })
    .replace(videoRe, (_m, title, source, thumbnail, url) => {
      if (url) videos.push({ title, source, thumbnail, url })
      return ''
    })
    .replace(vsRe, (_m, nameA, imgA, nameB, imgB, probA, probB, verdict) => {
      if (nameA && nameB) {
        vsCards.push({
          nameA,
          imgA: safePinImg(imgA),
          nameB,
          imgB: safePinImg(imgB),
          probA: Math.max(5, Math.min(95, Number(probA) || 50)),
          probB: Math.max(5, Math.min(95, Number(probB) || 50)),
          verdict,
        })
      }
      return ''
    })
    .trim()

  const toEmbedUrl = (rawUrl: string) => {
    const ytMatch = rawUrl.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/)
    if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0`
    const igMatch = rawUrl.match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/)
    if (igMatch) return `https://www.instagram.com/reel/${igMatch[1]}/embed/`
    return null
  }

  return (
    <div className="space-y-2">
      {cleanedText &&
        parseContent(cleanedText).map((s, i) =>
          s.t === 'text' ? <RichText key={i} text={s.v} /> : s.t === 'media' ? <MediaBlock key={i} m={s} onLoad={onMedia} /> : (
            <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="block break-all underline underline-offset-2 opacity-90">{s.url}</a>
          ),
        )}
      {cards.map((c, idx) => (
        <a
          key={`c_${idx}`}
          href={c.link || c.image}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="group block max-w-xs overflow-hidden rounded-xl border border-border/80 bg-card transition hover:border-foreground/40"
        >
          <div className="border-b border-border/60 bg-card-2/60 px-3 py-1.5">
            <p className="truncate text-xs font-semibold text-foreground">{c.title}</p>
            {c.subtitle && <p className="truncate text-[10.5px] text-muted">{c.subtitle}</p>}
          </div>
          <img
            src={c.image.replace(/^http:\/\//i, 'https://')}
            alt={c.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={onMedia}
            className="h-36 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        </a>
      ))}
      {videos.map((v, idx) => {
        const embed = toEmbedUrl(v.url)
        const isPlaying = playingVideo === v.url
        const isShort = v.url.includes('/shorts/') || v.url.includes('instagram.com/reel/')
        return (
          <div key={`v_${idx}`} className="max-w-xs overflow-hidden rounded-xl border border-border/80 bg-card" onClick={(e) => e.stopPropagation()}>
            {isPlaying && embed ? (
              <iframe
                src={embed}
                title={v.title}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                className={cn('w-full border-0', isShort ? 'aspect-[9/16] max-h-96' : 'aspect-video')}
              />
            ) : (
              <button
                type="button"
                onClick={() => (embed ? setPlayingVideo(v.url) : window.open(v.url, '_blank', 'noopener,noreferrer'))}
                className="group relative block w-full text-left"
              >
                {v.thumbnail ? (
                  <img src={v.thumbnail.replace(/^http:\/\//i, 'https://')} alt={v.title} loading="lazy" referrerPolicy="no-referrer" onLoad={onMedia} className="h-44 w-full object-cover" />
                ) : (
                  <div className="flex h-36 w-full items-center justify-center bg-card-2 text-xs text-muted">Play {v.source}</div>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 transition group-hover:bg-black/45">
                  <span className="flex size-11 items-center justify-center rounded-full bg-white/90 text-black shadow-lg">▶</span>
                </div>
                <span className="absolute right-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {isShort ? 'Short' : v.source || 'Video'}
                </span>
              </button>
            )}
            <div className="border-t border-border/60 bg-card-2/60 px-3 py-1.5">
              <p className="truncate text-xs font-semibold text-foreground">{v.title || 'Watch Video'}</p>
              {v.source && <p className="truncate text-[10.5px] text-muted">{v.source}</p>}
            </div>
          </div>
        )
      })}
      {vsCards.map((vs, idx) => (
        <div key={`vs_${idx}`} className="max-w-sm overflow-hidden rounded-xl border border-border/80 bg-card p-3" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {vs.imgA && <img src={vs.imgA} alt={vs.nameA} className="size-11 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" />}
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-foreground">{vs.nameA}</p>
                <p className="text-[11px] font-semibold text-rose-400">{vs.probA}%</p>
              </div>
            </div>
            <span className="shrink-0 rounded-md bg-rose-500/20 px-2 py-0.5 text-[11px] font-black text-rose-400">VS</span>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-foreground">{vs.nameB}</p>
                <p className="text-[11px] font-semibold text-sky-400">{vs.probB}%</p>
              </div>
              {vs.imgB && <img src={vs.imgB} alt={vs.nameB} className="size-11 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" />}
            </div>
          </div>
          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-card-2">
            <div className="bg-rose-500" style={{ width: `${vs.probA}%` }} />
            <div className="bg-sky-500" style={{ width: `${vs.probB}%` }} />
          </div>
          {vs.verdict && <p className="mt-2 text-[11.5px] leading-snug text-muted">{vs.verdict}</p>}
        </div>
      ))}
    </div>
  )
}

/** Small quoted block above a reply; tap jumps to the original. */
function ReplyQuote({ name, text, mine, onJump }: { name: string; text: string; mine: boolean; onJump?: () => void }) {
  return (
    <button type="button" onClick={onJump} disabled={!onJump} className={cn('mb-1.5 flex w-full max-w-[15rem] items-stretch gap-2 rounded-lg px-2 py-1 text-left text-xs', mine ? 'bg-background/10' : 'bg-foreground/5')}>
      <span className={cn('w-0.5 shrink-0 rounded-full', mine ? 'bg-background/50' : 'bg-accent')} />
      <span className="min-w-0">
        <span className="block truncate font-bold">{name}</span>
        <span className="block truncate opacity-75">{text || 'Message'}</span>
      </span>
    </button>
  )
}

function HeartBurst() {
  const bits = [-18, -9, 0, 9, 18]
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 size-0">
      {bits.map((x, i) => (
        <motion.span
          key={x}
          initial={{ opacity: 1, y: 0, x: 0, scale: 0.4 }}
          animate={{ opacity: 0, y: -26 - (i % 3) * 8, x, scale: 1 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="absolute text-xs text-rose-400"
        >
          ♥
        </motion.span>
      ))}
    </span>
  )
}

/** The tagged show attached to a message. */
function ShowCard({ msg }: { msg: CommunityPost }) {
  const inner = (
    <>
      {msg.anime_image ? <img src={msg.anime_image} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-lg object-cover" /> : <span className="grid h-14 w-10 shrink-0 place-items-center rounded-lg bg-white/10"><Clapperboard className="size-5" /></span>}
      <span className="min-w-0">
        <span className="block text-xs opacity-75">{msg.category === 'Recommendations' ? 'Recommended' : 'Talking about'}</span>
        <span className="block truncate text-sm font-bold">{msg.anime_title}</span>
        {msg.anime_id && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold opacity-90">
            <Play className="size-2.5 fill-current" />
            Watch on Zenkai
          </span>
        )}
      </span>
    </>
  )
  const cls = 'mb-2 flex items-center gap-2.5 rounded-xl bg-black/25 p-2 transition hover:bg-black/35'
  return msg.anime_id ? <Link to={`/anime/${msg.anime_id}`} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>
}

/** Bottom sheet on phones, centred dialog on larger screens. */
function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div key="sheet" role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/70" />
          <motion.div
            initial={{ opacity: 0, y: 56 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 56 }}
            transition={{ type: 'spring', damping: 30, stiffness: 380 }}
            className="relative flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-[1.75rem] border border-border bg-card shadow-2xl sm:max-w-md sm:rounded-[1.75rem]"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-foreground/15 sm:hidden" />
            <div className="flex items-center justify-between px-5 pb-2 pt-3">
              <h3 className="font-display text-base font-bold">{title}</h3>
              <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-foreground/10 hover:text-foreground active:scale-90">
                <X className="size-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-5 pb-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/* --------------------------------------------------- the "pulse" sidebar */

function Pulse({ messages, channelLabel }: { messages: CommunityPost[]; channelLabel: string }) {
  const stats = useMemo(() => {
    const real = messages.filter((m) => !isTemp(m.id))
    const dayAgo = Date.now() - 24 * 3600e3
    const recent = real.filter((m) => new Date(m.created_at).getTime() > dayAgo)
    const voices = new Set((recent.length ? recent : real).map((m) => m.username)).size
    const shows = new Map<string, { id: string; title: string; image: string | null; n: number }>()
    real.forEach((m) => {
      if (!m.anime_id || !m.anime_title) return
      const cur = shows.get(m.anime_id)
      if (cur) cur.n += 1
      else shows.set(m.anime_id, { id: m.anime_id, title: m.anime_title, image: m.anime_image ?? null, n: 1 })
    })
    const loved = real.reduce<CommunityPost | null>((best, m) => (m.likes > 0 && (!best || m.likes > best.likes) ? m : best), null)
    return { today: recent.length, voices, shows: [...shows.values()].sort((a, b) => b.n - a.n).slice(0, 4), loved }
  }, [messages])

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-border bg-card-2/60 p-3.5">
          <p className="font-display text-2xl font-black leading-none">{stats.today}</p>
          <p className="mt-1.5 text-xs text-muted">messages today</p>
        </div>
        <div className="rounded-2xl border border-border bg-card-2/60 p-3.5">
          <p className="font-display text-2xl font-black leading-none">{stats.voices}</p>
          <p className="mt-1.5 text-xs text-muted">{stats.voices === 1 ? 'voice' : 'voices'} in #{channelLabel}</p>
        </div>
      </div>

      <section>
        <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
          <Crown className="size-4 text-amber-400" />
          Most loved
        </h4>
        {stats.loved ? (
          <figure className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] p-3.5">
            <blockquote className="line-clamp-4 break-words text-sm leading-relaxed">{stats.loved.content.replace(/\|\|/g, '▒')}</blockquote>
            <figcaption className="mt-2 flex items-center justify-between text-xs text-muted">
              <span className="truncate font-semibold text-foreground/80">{splitAuthor(stats.loved.username).name}</span>
              <span className="flex items-center gap-1 text-rose-400">
                <Heart className="size-3 fill-current" />
                {stats.loved.likes}
              </span>
            </figcaption>
          </figure>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-3.5 text-xs leading-relaxed text-muted">Nothing here yet. Give a message a heart and it shows up here.</p>
        )}
      </section>

      <section>
        <h4 className="mb-2 text-sm font-bold">Being talked about</h4>
        {stats.shows.length ? (
          <ul className="space-y-1.5">
            {stats.shows.map((s) => (
              <li key={s.id}>
                <Link to={`/anime/${s.id}`} className="group flex items-center gap-3 rounded-2xl border border-border bg-card-2/40 p-2 transition hover:border-accent/50 hover:bg-card-2">
                  {s.image ? <img src={s.image} alt="" loading="lazy" className="h-12 w-9 shrink-0 rounded-lg object-cover" /> : <span className="grid h-12 w-9 shrink-0 place-items-center rounded-lg bg-foreground/10 text-accent"><Clapperboard className="size-4" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold group-hover:text-accent">{s.title}</span>
                    <span className="text-xs text-muted">{s.n} {s.n === 1 ? 'mention' : 'mentions'}</span>
                  </span>
                  <Play className="mr-1 size-3.5 shrink-0 text-muted transition group-hover:text-accent" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-3.5 text-xs leading-relaxed text-muted">Tag a show in your message and it lands here for everyone to find.</p>
        )}
      </section>

      <section>
        <h4 className="mb-2 text-sm font-bold">Find us elsewhere</h4>
        <ul className="space-y-1.5">
          {LINKS.map((l) => (
            <li key={l.name}>
              <a
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                style={{ '--brand': l.brand } as CSSProperties}
                className="group flex items-center gap-3 rounded-2xl border border-border bg-card-2/40 p-2.5 transition hover:-translate-y-0.5 hover:border-[var(--brand)] active:scale-[0.98]"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground/[0.07] text-muted transition group-hover:bg-[var(--brand)] group-hover:text-white">{l.icon}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{l.name}</span>
                  <span className="block truncate text-xs text-muted">{l.note}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------ page */

export default function CommunityPage({ topBar, embedded = false }: { topBar?: ReactNode; embedded?: boolean } = {}) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const anilist = useAniList()
  const profile = useProfile()
  const { user, username: authUsername, signInWithGoogle } = useAuth()

  const defaultName = useMemo(() => {
    if (profile?.name) return profile.name
    if (authUsername) return authUsername
    if (user?.user_metadata?.full_name) return user.user_metadata.full_name
    if (anilist?.user?.name) return anilist.user.name
    try {
      let stored = localStorage.getItem('zk_anon_username') || ''
      if (!stored) {
        stored = randomName()
        localStorage.setItem('zk_anon_username', stored)
      }
      return stored
    } catch {
      return randomName()
    }
  }, [anilist, profile, user, authUsername])

  const [name, setName] = useState(defaultName)
  const [draftName, setDraftName] = useState(defaultName)
  useEffect(() => {
    setName(defaultName)
    setDraftName(defaultName)
  }, [defaultName])

  const authorName =
    profile?.name ||
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    authUsername ||
    anilist?.user?.name ||
    name ||
    'Otaku'

  const authorHandle =
    authUsername ||
    (user?.email ? user.email.split('@')[0] : null) ||
    (anilist?.user?.name ? anilist.user.name.toLowerCase().replace(/[^a-z0-9_-]/g, '') : null) ||
    (name ? name.toLowerCase().replace(/[^a-z0-9_-]/g, '') : null)

  const myAvatar = profile?.avatar || anilist?.user?.avatar || null
  const myFrame = profile?.frame || null

  const [asc, setAsc] = useState(getAscensionState())
  useEffect(() => ascensionCell.subscribe(() => setAsc(getAscensionState())), [])
  const myEffect = asc.equippedTextEffect
  const myFont = asc.equippedFontStyle
  const myColor = profile?.nameColor || asc.equippedNameColor

  const [channelId, setChannelId] = useState<ChannelId>('General')
  const channel = CHANNELS.find((c) => c.id === channelId) ?? CHANNELS[0]
  const {
    messages,
    pins,
    reacts,
    online,
    voiceRooms,
    typers,
    roomProfiles,
    loading,
    connected,
    sendMessage,
    editMessage,
    deleteMessage,
    toggleReaction,
    pinMessage,
    onType,
    stopTyping,
    sendVoiceState,
    createVoiceRoom,
    sendVoiceAdmin,
    setVoiceAdminHandler,
    sendRtcSignal,
    setRtcHandler,
  } = useRoom(channel.label, channelId, user?.id ?? null)
  const voice = useGroupVoice({
    myUid: user?.id,
    online,
    sendVoiceState,
    sendRtcSignal,
    setRtcHandler,
    setVoiceAdminHandler,
  })
  const [voiceView, setVoiceView] = useState(false)
  const [newVoiceName, setNewVoiceName] = useState('')
  const [creatingVoice, setCreatingVoice] = useState(false)
  const [voiceAdminMenuFor, setVoiceAdminMenuFor] = useState<string | null>(null)

  useEffect(() => {
    setVoiceView(Boolean(voice.activeRoom))
  }, [voice.activeRoom])
  const [pinIndex, setPinIndex] = useState(0)
  const isMeVerified = Boolean((user?.id && roomProfiles[user.id]?.isVerified) || (profile as { is_verified?: boolean } | null)?.is_verified)

  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

  const mySentIds = useMemo(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem('zk_my_sent_msgs') || '[]'))
    } catch {
      return new Set<string>()
    }
  }, [])

  const [liked, setLiked] = useState<Record<string, true>>(() => readJson('zk_liked_msgs', {}))
  const [burst, setBurst] = useState<string | null>(null)

  const [editId, setEditId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<CommunityPost | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  const [tagOpen, setTagOpen] = useState(false)
  const [tagQuery, setTagQuery] = useState('')
  const [tagResults, setTagResults] = useState<AniMedia[]>([])
  const [tagLoading, setTagLoading] = useState(false)
  const [tagged, setTagged] = useState<{ id: number; title: string; image: string } | null>(null)

  const [pulseOpen, setPulseOpen] = useState(false)
  const [rankOpen, setRankOpen] = useState(false)
  const [nameOpen, setNameOpen] = useState(false)
  const [unseen, setUnseen] = useState(0)
  const [atBottom, setAtBottom] = useState(true)
  const [isScrolling, setIsScrolling] = useState(false)
  const scrollIdleRef = useRef<number | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<ChatInputHandle>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const stick = useRef(true)
  const fresh = useRef<Set<string>>(new Set())
  const prevLenRef = useRef(0)
  const timers = useRef<number[]>([])

  const chatProfiles = useMemo(() => {
    const out: Record<string, ChatProfile> = {}
    for (const [uid, p] of Object.entries(roomProfiles)) {
      out[uid] = {
        name: p.name,
        handle: p.handle,
        avatar: p.avatar ?? null,
        frame: p.frame ?? null,
        effect: p.textEffect ?? 'none',
        font: 'default',
        color: p.nameColor ?? null,
        level: p.level ?? 1,
        verified: Boolean(p.isVerified),
      }
    }
    return out
  }, [roomProfiles])
  const nameOf = (m: CommunityPost) => (m.user_id && chatProfiles[m.user_id]?.name) || splitAuthor(m.username || 'Otaku').name
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])


  useEffect(() => {
    const t = timers.current
    return () => t.forEach((id) => window.clearTimeout(id))
  }, [])

  const toBottom = useCallback((smooth = false) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    stick.current = true
    setUnseen(0)
  }, [])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    if (!isScrolling) setIsScrolling(true)
    if (scrollIdleRef.current != null) window.clearTimeout(scrollIdleRef.current)
    scrollIdleRef.current = window.setTimeout(() => setIsScrolling(false), 160)
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    stick.current = near
    setAtBottom(near)
    if (near) setUnseen(0)
  }

  /* reset scroll/unseen on channel switch */
  useEffect(() => {
    document.title = 'Community — Zenkai'
    fresh.current = new Set()
    prevLenRef.current = 0
    stick.current = true
    setReplyTo(null)
    setUnseen(0)
    timers.current.push(window.setTimeout(() => toBottom(), 40))
  }, [channelId, toBottom])

  useEffect(() => {
    const added = messages.length - prevLenRef.current
    if (prevLenRef.current > 0 && added > 0) {
      messages.slice(-added).forEach((m) => fresh.current.add(m.id))
      if (!stick.current) setUnseen((u) => u + added)
    }
    prevLenRef.current = messages.length
    if (stick.current) toBottom()
  }, [messages, toBottom])

  /* debounced AniList search for tagging */
  useEffect(() => {
    const q = tagQuery.trim()
    if (!q) {
      setTagResults([])
      setTagLoading(false)
      return
    }
    setTagLoading(true)
    const t = window.setTimeout(async () => {
      try {
        setTagResults((await searchAnime(q)) || [])
      } catch {
        setTagResults([])
      } finally {
        setTagLoading(false)
      }
    }, 280)
    return () => window.clearTimeout(t)
  }, [tagQuery])

  async function send() {
    const content = text.trim()
    if (!content || sending) return
    if (!user) return void signInWithGoogle()
    setSending(true)
    const replying = replyTo
    const ok = sendMessage({
      text: content,
      reply_to: replying?.id ?? null,
      reply_user: replying ? nameOf(replying) : null,
      reply_text: replying ? previewOf(replying.content) : null,
      anime_title: tagged?.title ?? null,
      anime_id: tagged ? String(tagged.id) : null,
      anime_image: tagged?.image ?? null,
    })
    if (!ok) {
      toast('Reconnecting to chat… try again in a second', 'error')
      setSending(false)
      return
    }
    stick.current = true
    setText('')
    setTagged(null)
    setReplyTo(null)
    setSending(false)
    if (user) void awardMessageXp(`ws-${Date.now()}`, content)
  }

  /** Wraps the selection (or the whole message) as a ||spoiler||. */
  function spoilerize() {
    const sel = inputRef.current?.selected() ?? ''
    const inner = sel && text.includes(sel) ? sel : text
    const next = inner ? (inner === text ? `||${text}||` : text.replace(inner, `||${inner}||`)) : '||spoiler||'
    setText(next.slice(0, MAX_LEN))
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }

  function spin() {
    const pool = (channel.starters as readonly string[]).filter((s) => s !== text)
    setText(pool[Math.floor(Math.random() * pool.length)])
    inputRef.current?.focus()
  }

  /* message actions */
  const like = useCallback(
    async (m: CommunityPost) => {
      if (!user) return void signInWithGoogle()
      if (isTemp(m.id)) return
      setLiked((prev) => {
        const next = { ...prev, [m.id]: true as const }
        writeJson('zk_liked_msgs', next)
        return next
      })
      setBurst(m.id)
      timers.current.push(window.setTimeout(() => setBurst((b) => (b === m.id ? null : b)), 750))
      toggleReaction(m.id, '❤️')
    },
    [user, signInWithGoogle, toggleReaction],
  )

  async function saveEdit(id: string) {
    const v = editText.trim()
    if (!v || savingEdit) return
    setSavingEdit(true)
    const ok = editMessage(id, v)
    setSavingEdit(false)
    if (!ok) return toast('Could not save your edit', 'error')
    setEditId(null)
  }

  async function remove(id: string) {
    const ok = deleteMessage(id)
    if (!ok) return toast('Could not delete that message', 'error')
  }

  async function react(m: CommunityPost, emoji: string) {
    if (!user) return void signInWithGoogle()
    if (isTemp(m.id)) return
    const ok = toggleReaction(m.id, emoji)
    if (!ok) toast('Could not react', 'error')
  }

  function jump(id: string) {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setFlash(id)
    timers.current.push(window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400))
  }

  function startReply(m: CommunityPost) {
    if (!user) return void signInWithGoogle()
    setReplyTo(m)
    inputRef.current?.focus()
  }

  const onMedia = useCallback(() => { if (stick.current) toBottom() }, [toBottom])

  function saveName(e: React.FormEvent) {
    e.preventDefault()
    const v = draftName.trim()
    if (!v) return
    setName(v)
    try {
      localStorage.setItem('zk_anon_username', v)
    } catch {
      /* ignore */
    }
    toast(`You’re now @${v}`, 'info')
    setNameOpen(false)
  }

  const isMine = (m: CommunityPost) =>
    isTemp(m.id) || Boolean((user?.id && m.user_id && m.user_id === user.id) || (authorHandle && m.username.includes(`@${authorHandle}`)) || mySentIds.has(m.id))
  const menuMsg = menuId ? byId.get(menuId) : undefined

  const rows = useMemo(() => buildRows(messages), [messages])
  const activeVoices = useMemo(() => {
    const dayAgo = Date.now() - 24 * 3600e3
    const recent = messages.filter((m) => !isTemp(m.id) && new Date(m.created_at).getTime() > dayAgo)
    return new Set(recent.map((m) => m.user_id || splitAuthor(m.username).name)).size || (user ? 1 : 0)
  }, [messages, user])
  const ChannelIcon = channel.icon

  /* -------------------------------------------------------------- render */

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(
          'flex flex-col overflow-hidden bg-background text-foreground',
          isFullscreen
            ? 'fixed inset-0 z-[70]'
            : embedded
              ? 'h-full min-h-0 w-full'
              : 'fixed inset-x-0 bottom-0 top-14 z-30 md:top-[4.75rem]',
        )}
        style={{ '--ch': channel.tint } as CSSProperties}
      >
        {topBar}
        <div className="relative grid min-h-0 flex-1 w-full lg:grid-cols-[15.5rem_minmax(0,1fr)] xl:grid-cols-[15.5rem_minmax(0,1fr)_20rem]">
          <LayoutGroup>
            {/* ------------------------------------------------ left rail (lg+) */}
            <aside className="hidden min-h-0 flex-col border-r border-border/60 lg:flex">
              <div className="px-4 pb-1 pt-4">
                <h2 className="font-display text-[15px] font-black tracking-tight">Zenkai lounge</h2>
              </div>
              <nav aria-label="Channels" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                <p className="px-2 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-muted">Channels</p>
                {CHANNELS.map((c) => {
                  const Icon = c.icon
                  const active = c.id === channelId
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setChannelId(c.id)}
                      aria-current={active}
                      className={cn('flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] transition-colors', active ? 'bg-foreground/[0.09] font-semibold text-foreground' : 'text-muted hover:bg-foreground/[0.05] hover:text-foreground')}
                    >
                      <Icon className="size-[18px] shrink-0" />
                      <span className="truncate">{c.label}</span>
                    </button>
                  )
                })}

                <div className="flex items-center justify-between px-2 pb-1 pt-5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Voice</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) return void signInWithGoogle()
                      setCreatingVoice((v) => !v)
                    }}
                    className="grid size-6 place-items-center rounded-md text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground"
                    title="Create voice room"
                    aria-label="Create voice room"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
                {creatingVoice && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      const clean = newVoiceName.trim()
                      if (!clean) return
                      createVoiceRoom(clean)
                      setNewVoiceName('')
                      setCreatingVoice(false)
                    }}
                    className="mx-1 mb-1.5 flex items-center gap-1 rounded-lg bg-foreground/[0.06] pl-2.5 pr-1"
                  >
                    <input
                      value={newVoiceName}
                      onChange={(e) => setNewVoiceName(e.target.value.slice(0, 28))}
                      placeholder="Room name"
                      autoFocus
                      className="h-8 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted"
                    />
                    <button type="submit" className="h-6 rounded-md px-2 text-xs font-bold text-accent hover:bg-foreground/[0.07]">Add</button>
                  </form>
                )}
                {voiceRooms.map((vr) => {
                  const count = online.filter((u) => u.voice_room === vr.id).length
                  const joined = voice.activeRoom === vr.id
                  return (
                    <button
                      key={vr.id}
                      type="button"
                      onClick={() => {
                        if (!user) return void signInWithGoogle()
                        if (joined) setVoiceView(true)
                        else void voice.join(vr.id)
                      }}
                      className={cn('flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] transition-colors', joined ? 'font-semibold text-accent' : 'text-muted hover:bg-foreground/[0.05] hover:text-foreground')}
                    >
                      {joined ? <Volume2 className="size-[18px] shrink-0" /> : <Headphones className="size-[18px] shrink-0" />}
                      <span className="min-w-0 flex-1 truncate">{vr.name}</span>
                      {count > 0 && <span className="text-xs font-semibold tabular-nums text-muted">{count}</span>}
                    </button>
                  )
                })}
              </nav>
              <div className="border-t border-border/60 p-2">
                {user ? (
                  <Link to="/profile" className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-foreground/[0.05]">
                    <Avatar name={authorName} src={myAvatar} frame={myFrame} size={34} animateFrame />
                    <span className="min-w-0 flex-1 leading-tight">
                      <FancyName name={authorName} effect={myEffect} font={myFont} color={myColor} className="block text-[13px]" />
                      <span className="block truncate text-xs text-muted">{asc.equippedTitle || 'Otaku'} · Lv {asc.level}</span>
                    </span>
                  </Link>
                ) : (
                  <button type="button" onClick={() => void signInWithGoogle()} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-foreground text-[13px] font-bold text-background transition-opacity hover:opacity-90">
                    <GoogleIcon className="size-4" />
                    <span>Log in to message</span>
                  </button>
                )}
              </div>
            </aside>

            {/* ------------------------------------------------------ chat or voice stage */}
            {voice.activeRoom && voiceView ? (
              (() => {
                const activeVoiceRoom = voiceRooms.find((r) => r.id === voice.activeRoom)
                const roomName = activeVoiceRoom?.name ?? voice.activeRoom
                const isRoomAdmin = Boolean(user?.id && (activeVoiceRoom?.owner_uid === user.id || isMeVerified))
                const roomMembers = online.filter((u) => u.voice_room === voice.activeRoom)
                const speakers = roomMembers.filter((u) => (u.voice_role ?? 'speaker') === 'speaker')
                const listeners = roomMembers.filter((u) => u.voice_role === 'listener')
                return (
                  <main className="relative flex min-h-0 min-w-0 flex-col">
                    <header className="flex items-center justify-between border-b border-border/60 px-4 py-3 sm:px-6">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center text-muted">
                          <Headphones className="size-5" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-base font-bold text-foreground">{roomName}</h2>
                          <p className="truncate text-xs text-muted">
                            {roomMembers.length} in voice · {isRoomAdmin ? 'You are Room Admin' : 'Open voice room'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVoiceView(false)}
                          className="h-8 rounded-full px-3 text-xs font-semibold text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground"
                        >
                          Chat
                        </button>
                        <button
                          type="button"
                          onClick={voice.leave}
                          className="h-8 rounded-full px-3.5 text-xs font-bold text-rose-400 transition-colors hover:bg-rose-500/10"
                        >
                          Leave
                        </button>
                      </div>
                    </header>

                    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
                      <div className="mb-3 flex items-center gap-2 text-xs font-bold text-rose-400">
                        <Mic className="size-3.5" />
                        <span>Speakers — {speakers.length}</span>
                      </div>
                      <div className="flex flex-wrap gap-6">
                        {speakers.map((u) => {
                          const isOwner = activeVoiceRoom?.owner_uid === u.id
                          const name = u.display_name || u.username || 'Otaku'
                          const menuOpen = voiceAdminMenuFor === u.id
                          return (
                            <div key={u.id} className="relative flex w-24 flex-col items-center text-center">
                              {isOwner && <Crown className="mb-1 size-4 text-amber-400" />}
                              <button
                                type="button"
                                onClick={() => {
                                  if (isRoomAdmin && u.id !== user?.id) {
                                    setVoiceAdminMenuFor((cur) => (cur === u.id ? null : u.id))
                                  }
                                }}
                                className={cn(
                                  'relative rounded-full p-1 transition',
                                  !u.voice_muted ? 'ring-2 ring-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.35)]' : 'ring-1 ring-border',
                                )}
                              >
                                <RichAvatar name={name} src={u.avatar_url ?? null} frame={u.frame ?? null} size={72} />
                                <span
                                  className={cn(
                                    'absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-[#08080c]',
                                    u.voice_muted ? 'bg-zinc-700 text-zinc-200' : 'bg-rose-500 text-white',
                                  )}
                                >
                                  {u.voice_muted ? <MicOff className="size-3" /> : <Mic className="size-3" />}
                                </span>
                              </button>
                              <span className="mt-2 w-full truncate text-xs font-bold text-foreground">{name}</span>
                              <span className="text-[10px] text-muted">Lv {u.level ?? 1}</span>
                              {menuOpen && isRoomAdmin && u.id !== user?.id && (
                                <div className="absolute top-full z-20 mt-1 w-36 rounded-xl border border-border bg-card p-1 shadow-xl">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      sendVoiceAdmin(voice.activeRoom!, u.id, u.voice_muted ? 'unmute' : 'mute')
                                      setVoiceAdminMenuFor(null)
                                    }}
                                    className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-foreground/10"
                                  >
                                    {u.voice_muted ? 'Unmute User' : 'Mute User'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      sendVoiceAdmin(voice.activeRoom!, u.id, 'demote')
                                      setVoiceAdminMenuFor(null)
                                    }}
                                    className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-foreground/10"
                                  >
                                    Move to Listener
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      sendVoiceAdmin(voice.activeRoom!, u.id, 'kick')
                                      setVoiceAdminMenuFor(null)
                                    }}
                                    className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-rose-400 hover:bg-rose-500/10"
                                  >
                                    Kick from Voice
                                  </button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>

                      {listeners.length > 0 && (
                        <>
                          <div className="mb-3 mt-8 flex items-center gap-2 text-xs font-bold text-muted">
                            <Users className="size-3.5" />
                            <span>Listeners — {listeners.length}</span>
                          </div>
                          <div className="flex flex-wrap gap-4">
                            {listeners.map((u) => {
                              const name = u.display_name || u.username || 'Otaku'
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    if (isRoomAdmin) sendVoiceAdmin(voice.activeRoom!, u.id, 'promote')
                                  }}
                                  title={isRoomAdmin ? 'Click to invite to speak' : name}
                                  className="flex w-16 flex-col items-center text-center"
                                >
                                  <div className="relative">
                                    <RichAvatar name={name} src={u.avatar_url ?? null} frame={u.frame ?? null} size={46} />
                                    {u.voice_hand && (
                                      <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-black">
                                        ✋
                                      </span>
                                    )}
                                  </div>
                                  <span className="mt-1 w-full truncate text-[11px] font-semibold text-foreground">{name}</span>
                                  <span className="text-[10px] text-muted">Lv {u.level ?? 1}</span>
                                </button>
                              )
                            })}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-border/60 px-5 py-3">
                      <span className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                        <span className="size-2 rounded-full bg-emerald-400" />
                        {roomMembers.length} Connected
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={voice.toggleMute}
                          className={cn(
                            'grid size-10 place-items-center rounded-full transition',
                            voice.muted ? 'bg-rose-500 text-white' : 'text-foreground hover:bg-foreground/[0.08]',
                          )}
                          title={voice.muted ? 'Unmute' : 'Mute'}
                        >
                          {voice.muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={voice.toggleDeafen}
                          className={cn(
                            'grid size-10 place-items-center rounded-full transition',
                            voice.deafened ? 'bg-amber-500 text-black' : 'text-foreground hover:bg-foreground/[0.08]',
                          )}
                          title={voice.deafened ? 'Undeafen' : 'Deafen'}
                        >
                          <Headphones className="size-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={voice.toggleHand}
                        className={cn(
                          'h-8 rounded-full px-3.5 text-xs font-semibold transition-colors',
                          voice.hand ? 'bg-amber-400/15 text-amber-300' : 'text-muted hover:bg-foreground/[0.07] hover:text-foreground',
                        )}
                      >
                        {voice.hand ? 'Hand Raised' : 'Raise Hand'}
                      </button>
                    </div>
                  </main>
                )
              })()
            ) : (
            <main className="relative flex min-h-0 min-w-0 flex-col">
              <header className="shrink-0 border-b border-border/60">
                <div className="flex h-12 items-center gap-2.5 px-3 sm:px-4">
                  <ChannelIcon className="size-5 shrink-0 text-muted" />
                  <h2 className="min-w-0 truncate text-[15px] font-bold">{channel.label}</h2>
                  <span className="hidden min-w-0 truncate text-[13px] text-muted sm:inline">{channel.desc}</span>
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <span className="mr-1 flex items-center gap-1.5 text-xs text-muted">
                      <span className={cn('inline-block size-1.5 rounded-full', connected ? 'bg-emerald-400' : 'animate-pulse bg-amber-400')} />
                      {online.length > 0 ? (
                        <>
                          <span className="-space-x-1.5 hidden sm:flex">
                            {online.slice(0, 3).map((u: RoomUser) => (
                              <span key={u.id} className="inline-block rounded-full ring-2 ring-background">
                                <Avatar name={u.display_name || u.username || 'User'} src={u.avatar_url ?? null} size={18} />
                              </span>
                            ))}
                          </span>
                          <span className="font-medium text-foreground/80">{online.length} online</span>
                        </>
                      ) : (
                        <span>{activeVoices} chatting</span>
                      )}
                    </span>
                    <button type="button" onClick={() => setRankOpen(true)} aria-label="Top hunters" className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground xl:hidden">
                      <Trophy className="size-[18px]" />
                    </button>
                    <button type="button" onClick={() => setPulseOpen(true)} aria-label="Room pulse" className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground xl:hidden">
                      <Users className="size-[18px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsFullscreen((v) => !v)}
                      aria-label={isFullscreen ? 'Minimize chat' : 'Fullscreen chat'}
                      className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground"
                    >
                      {isFullscreen ? <Minimize2 className="size-[18px]" /> : <Maximize2 className="size-[18px]" />}
                    </button>
                  </div>
                </div>

                {/* channel tabs (below lg) */}
                <div role="tablist" aria-label="Channels" className="no-scrollbar flex gap-1 overflow-x-auto px-2 pb-2 lg:hidden">
                  {CHANNELS.map((c) => {
                    const active = c.id === channelId
                    const Icon = c.icon
                    return (
                      <button key={c.id} role="tab" aria-selected={active} type="button" onClick={() => setChannelId(c.id)} className={cn('flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors', active ? 'bg-foreground/[0.1] text-foreground' : 'text-muted hover:text-foreground')}>
                        <Icon className="size-4" />
                        {c.label}
                      </button>
                    )
                  })}
                </div>
              </header>

              {/* Telegram-style multi-pin bar */}
              {pins.length > 0 && (() => {
                const idx = pinIndex % pins.length
                const activePin = pins[idx]
                return (
                  <div className="flex items-center gap-2.5 border-b border-border/60 bg-foreground/[0.03] px-3.5 py-2 sm:px-4">
                    <div className="flex h-7 w-1 shrink-0 flex-col gap-0.5">
                      {pins.slice(0, 4).map((_, i) => (
                        <span key={i} className={cn('flex-1 rounded-full transition-colors', i === idx ? 'bg-accent' : 'bg-border')} />
                      ))}
                    </div>
                    <Pin className="size-4 shrink-0 text-accent" />
                    <button
                      type="button"
                      onClick={() => {
                        jump(activePin.id)
                        if (pins.length > 1) setPinIndex((i) => (i + 1) % pins.length)
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="block text-[11px] font-bold text-accent">
                        Pinned Message{pins.length > 1 ? ` · ${idx + 1}/${pins.length}` : ''} · {activePin.author}
                      </span>
                      <span className="block truncate text-xs text-foreground/85">{previewOf(activePin.text) || activePin.text}</span>
                    </button>
                    {isMeVerified && (
                      <button
                        type="button"
                        onClick={() => void pinMessage(activePin.id, false)}
                        aria-label="Unpin message"
                        className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                )
              })()}

              {/* messages */}
              <div className="relative min-h-0 flex-1">
                <div
                  ref={scrollRef}
                  onScroll={onScroll}
                  data-scrolling={isScrolling ? 'true' : 'false'}
                  className={cn(
                    'absolute inset-0 overflow-y-auto overscroll-contain px-2 py-3 sm:px-3',
                    isScrolling && '[&_*]:!animate-none [&_*]:!transition-none',
                  )}
                  style={{ overflowAnchor: 'auto' }}
                >
                  {loading ? (
                    <div className="space-y-4" aria-label="Loading messages">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className={cn('flex items-end gap-2.5', i % 2 === 1 && 'flex-row-reverse')}>
                          <div className="skeleton size-9 shrink-0 rounded-full" />
                          <div className="skeleton h-12 rounded-2xl" style={{ width: `${48 + ((i * 17) % 32)}%` }} />
                        </div>
                      ))}
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center py-6 text-center">
                      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid size-16 place-items-center rounded-full bg-foreground/[0.06] text-muted">
                        <ChannelIcon className="size-8" />
                      </motion.div>
                      <h3 className="mt-4 font-display text-lg font-bold">#{channel.label} is waiting for you</h3>
                      <p className="mt-1 text-sm text-muted">Start the conversation. Tap a starter or write your own.</p>
                      <div className="mt-5 flex flex-wrap justify-center gap-2">
                        {(channel.starters as readonly string[]).map((s) => (
                          <button key={s} type="button" onClick={() => { setText(s); inputRef.current?.focus() }} className="rounded-full bg-foreground/[0.06] px-3.5 py-2 text-left text-xs font-medium transition-colors hover:bg-foreground/[0.1] active:scale-95">
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      {rows.map((row) => {
                        if (row.kind === 'day') {
                          return (
                            <div key={row.key} className="my-4 flex items-center gap-3 text-xs font-medium text-muted">
                              <span className="h-px flex-1 bg-border" />
                              {row.label}
                              <span className="h-px flex-1 bg-border" />
                            </div>
                          )
                        }
                        const { msg, first } = row
                        const pending = isTemp(msg.id)
                        const isMe = isMine(msg)
                        const isLiked = !!liked[msg.id]
                        const editing = editId === msg.id
                        const showLike = msg.likes > 0 || isLiked
                        const quoted = msg.reply_to ? byId.get(msg.reply_to) : undefined
                        const quote = msg.reply_to ? { name: quoted ? nameOf(quoted) : msg.reply_snap?.name || 'Message', text: quoted ? previewOf(quoted.content) : msg.reply_snap?.text || 'Original message' } : null
                        const rlist = [...(reacts[msg.id] ?? [])].sort((a, b) => b.n - a.n || REACTIONS.findIndex((r) => r.e === a.emoji) - REACTIONS.findIndex((r) => r.e === b.emoji))
                        const matchHandle = msg.username.match(/@([a-zA-Z0-9_-]+)/)
                        const authorHandleFromMsg = matchHandle ? matchHandle[1] : (msg.username.startsWith('@') ? msg.username.slice(1) : undefined)
                        const prof = !isMe && msg.user_id ? chatProfiles[msg.user_id] : undefined
                        const profileLink = isMe ? (authorHandle ? `/u/${authorHandle}` : '/profile') : (prof?.handle || authorHandleFromMsg ? `/u/${prof?.handle || authorHandleFromMsg}` : undefined)

                        const parsed = splitAuthor(msg.username || 'Otaku')
                        const msgAvatar = isMe ? myAvatar : (prof?.avatar || msg.avatar_url || null)
                        const msgFrame = isMe ? myFrame : (prof?.frame ?? msg.frame ?? null)
                        const msgName = isMe ? authorName : (prof?.name || parsed.name)
                        const nameEffect = isMe ? myEffect : prof?.effect
                        const nameFont = isMe ? myFont : prof?.font
                        const nameColor = isMe ? myColor : prof?.color
                        const level = isMe ? asc.level : prof?.level

                        return (
                          <motion.div
                            key={row.key}
                            initial={fresh.current.has(msg.id) ? { opacity: 0, y: 8 } : false}
                            animate={{ opacity: pending ? 0.55 : 1, y: 0 }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            className={cn('group/msg relative flex gap-3 rounded-lg px-2 py-[3px] transition-colors hover:bg-foreground/[0.04]', first && 'mt-3', flash === msg.id && 'bg-accent/10')}
                          >
                            <div className="w-10 shrink-0 pt-0.5">
                              {first ? (
                                profileLink ? (
                                  <Link to={profileLink} title="View public profile" className="block transition-opacity hover:opacity-80">
                                    <Avatar name={msgName} src={msgAvatar} frame={msgFrame} size={40} animateFrame={Boolean(msgFrame)} />
                                  </Link>
                                ) : (
                                  <Avatar name={msgName} src={msgAvatar} frame={msgFrame} size={40} animateFrame={Boolean(msgFrame)} />
                                )
                              ) : (
                                <span className="hidden pt-1 text-center text-[10px] tabular-nums text-muted group-hover/msg:block">{timeOf(msg.created_at)}</span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              {first && (
                                <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                                  {profileLink ? (
                                    <Link to={profileLink} className="min-w-0 truncate text-[15px] font-bold hover:underline">
                                      <FancyName name={msgName} effect={nameEffect} font={nameFont} color={nameColor} />
                                    </Link>
                                  ) : (
                                    <span className="min-w-0 truncate text-[15px] font-bold"><FancyName name={msgName} effect={nameEffect} font={nameFont} color={nameColor} /></span>
                                  )}
                                  {(msg.user_id ? chatProfiles[msg.user_id]?.verified : false) && <BadgeCheck aria-label="Verified" className="size-4 shrink-0 text-sky-400" />}
                                  {level ? <span className="shrink-0 tabular-nums">Lv {level}</span> : null}
                                  <span className="shrink-0">{timeOf(msg.created_at)}</span>
                                  {msg.edited && <span className="shrink-0 italic">edited</span>}
                                </div>
                              )}

                              <div
                                id={`msg-${msg.id}`}
                                {...(pending || editing ? {} : holdProps(() => setMenuId(msg.id)))}
                                onDoubleClick={() => void like(msg)}
                                style={{ WebkitTouchCallout: 'none' }}
                                className="relative w-fit min-w-0 max-w-full text-[15px] leading-relaxed pointer-coarse:select-none"
                              >
                                {quote && <ReplyQuote name={quote.name} text={quote.text} mine={false} onJump={quoted ? () => jump(quoted.id) : undefined} />}
                                {msg.anime_title && <ShowCard msg={msg} />}

                                {editing ? (
                                  <div className="w-[min(28rem,80vw)] space-y-2 py-0.5">
                                    <textarea value={editText} onChange={(e) => setEditText(e.target.value)} rows={3} maxLength={MAX_LEN} autoFocus className="w-full resize-none rounded-xl bg-foreground/[0.07] p-2.5 text-sm outline-none" />
                                    <div className="flex items-center gap-1">
                                      <button type="button" disabled={savingEdit || !editText.trim()} onClick={() => void saveEdit(msg.id)} className="h-8 rounded-full px-3 text-xs font-bold text-accent hover:bg-foreground/[0.07] disabled:opacity-40">{savingEdit ? 'Saving…' : 'Save'}</button>
                                      <button type="button" onClick={() => setEditId(null)} className="h-8 rounded-full px-3 text-xs font-semibold text-muted hover:bg-foreground/[0.07] hover:text-foreground">Cancel</button>
                                    </div>
                                  </div>
                                ) : (
                                  <MessageBody text={msg.content} onMedia={onMedia} />
                                )}
                              </div>

                              {!editing && !pending && (showLike || rlist.length > 0) && (
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  <span className="relative">
                                    {burst === msg.id && <HeartBurst />}
                                    {showLike && (
                                      <button
                                        type="button"
                                        onClick={() => void like(msg)}
                                        aria-label={isLiked ? 'You liked this' : 'Like this message'}
                                        aria-pressed={isLiked}
                                        className={cn('flex h-6 items-center gap-1 rounded-full px-2 text-xs transition-colors', isLiked ? 'bg-rose-500/15 text-rose-400' : 'bg-foreground/[0.06] text-muted hover:text-rose-400')}
                                      >
                                        <Heart className={cn('size-3', isLiked && 'fill-current')} />
                                        {msg.likes > 0 && <span className="font-semibold tabular-nums">{msg.likes}</span>}
                                      </button>
                                    )}
                                  </span>
                                  {rlist.map((r) => (
                                    <button key={r.emoji} type="button" onClick={() => void react(msg, r.emoji)} aria-pressed={r.mine} aria-label={`${r.emoji} ${r.n}`} className={cn('flex h-6 items-center gap-1 rounded-full px-2 text-xs transition-colors', r.mine ? 'bg-accent/15 text-foreground' : 'bg-foreground/[0.06] text-muted hover:text-foreground')}>
                                      <Emoji e={r.emoji} size={14} />
                                      <span className="font-semibold tabular-nums">{r.n}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {!pending && !editing && (
                              <div className="absolute -top-3.5 right-2 hidden items-center rounded-lg bg-background p-0.5 shadow-lg shadow-black/30 ring-1 ring-border/70 group-hover/msg:flex">
                                <button type="button" onClick={() => void like(msg)} aria-label="Like" className={cn('grid size-7 place-items-center rounded-md transition-colors hover:bg-foreground/[0.07]', isLiked ? 'text-rose-400' : 'text-muted hover:text-foreground')}>
                                  <Heart className={cn('size-4', isLiked && 'fill-current')} />
                                </button>
                                <button type="button" onClick={() => startReply(msg)} aria-label="Reply" className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground">
                                  <Reply className="size-4" />
                                </button>
                                <button type="button" onClick={() => setMenuId(msg.id)} aria-label="More" className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground">
                                  <MoreHorizontal className="size-4" />
                                </button>
                              </div>
                            )}
                          </motion.div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* jump to latest */}
                <AnimatePresence>
                  {!atBottom && !loading && (
                    <motion.button
                      key="latest"
                      type="button"
                      initial={{ opacity: 0, y: 12, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 12, scale: 0.9 }}
                      onClick={() => toBottom(true)}
                      className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground px-3.5 py-1.5 text-xs font-bold text-background shadow-xl transition-transform active:scale-95"
                    >
                      <ArrowDown className="size-3.5" />
                      {unseen > 0 ? `${unseen} new ${unseen === 1 ? 'message' : 'messages'}` : 'Latest'}
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* composer */}
              <div className="shrink-0 px-2.5 pt-1 sm:px-4" style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}>
                <AnimatePresence initial={false}>
                  {typers.length > 0 && (
                    <motion.div
                      key="typing"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      className="mb-2 flex items-center gap-2 px-1"
                    >
                      <div className="flex -space-x-2 shrink-0">
                        {typers.slice(0, 3).map((u: RoomUser) => (
                          <span key={u.id} className="inline-block rounded-full ring-2 ring-background">
                            <Avatar name={u.display_name || u.username || 'User'} src={u.avatar_url ?? null} size={22} />
                          </span>
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1 px-1 py-1">
                        <span className="size-1.5 rounded-full bg-muted animate-bounce [animation-delay:-0.3s]" />
                        <span className="size-1.5 rounded-full bg-muted animate-bounce [animation-delay:-0.15s]" />
                        <span className="size-1.5 rounded-full bg-muted animate-bounce" />
                      </span>
                      <span className="truncate text-xs text-muted">
                        {typers.length <= 3
                          ? `${typers.map((u) => u.display_name || u.username || 'Someone').join(', ')} ${typers.length === 1 ? 'is' : 'are'} typing…`
                          : 'Several people are typing…'}
                      </span>
                    </motion.div>
                  )}
                  {replyTo && (
                    <motion.div key="reply" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <div className="mb-2 flex items-center gap-2 rounded-xl bg-foreground/[0.05] py-1.5 pl-3 pr-1.5">
                        <Reply className="size-3.5 shrink-0 text-accent" />
                        <span className="min-w-0 flex-1 text-xs">
                          <span className="block truncate font-bold">Replying to {nameOf(replyTo)}</span>
                          <span className="block truncate text-muted">{previewOf(replyTo.content)}</span>
                        </span>
                        <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="grid size-7 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"><X className="size-3.5" /></button>
                      </div>
                    </motion.div>
                  )}
                  {tagged && (
                    <motion.div key="tag" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-foreground/[0.05] p-1.5 pr-2.5">
                        <img src={tagged.image} alt="" className="h-10 w-7 rounded-md object-cover" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-muted">{channelId === 'Recommendations' ? 'Recommending' : 'Talking about'}</span>
                          <span className="block truncate text-sm font-bold">{tagged.title}</span>
                        </span>
                        <button type="button" onClick={() => setTagged(null)} aria-label="Remove tagged show" className="grid size-7 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"><X className="size-3.5" /></button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {!user ? (
                  <button type="button" onClick={() => void signInWithGoogle()} className="mb-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground text-sm font-bold text-background transition-opacity hover:opacity-90">
                    <GoogleIcon className="size-4" />
                    <span>Log in to message</span>
                  </button>
                ) : (<>
                <div className="no-scrollbar mb-2 flex items-center gap-1.5 overflow-x-auto">
                  <button type="button" onClick={() => { setTagQuery(''); setTagOpen(true) }} className={cn('flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors hover:bg-foreground/[0.07]', tagged ? 'text-accent' : 'text-muted hover:text-foreground')}>
                    <Clapperboard className="size-3.5" />
                    <span>{tagged ? 'Change show' : 'Tag a show'}</span>
                  </button>
                  <button type="button" onClick={spoilerize} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground" title="Hide the selection (or your whole message) behind a spoiler blur" aria-label="Spoiler">
                    <EyeOff className="size-3.5" />
                    <span className="hidden min-[400px]:inline">Spoiler</span>
                  </button>
                  <button type="button" onClick={spin} className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground" title="Need a conversation starter?" aria-label="Spin a topic">
                    <Shuffle className="size-3.5" />
                    <span className="hidden min-[400px]:inline">Spin a topic</span>
                  </button>
                  <div className="ml-1 flex shrink-0 items-center gap-0.5">
                    {EMOJIS.map((em) => (
                      <button key={em} type="button" onClick={() => { setText((t) => (t + em).slice(0, MAX_LEN)); inputRef.current?.focus() }} className="shrink-0 rounded-full px-1.5 py-0.5 text-base transition hover:scale-125 hover:bg-foreground/10 active:scale-90" aria-label={`Add ${em}`}>
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                <MentionSuggest
                  text={text}
                  onPick={(uname) => {
                    setText((prev) => applyMentionPick(prev, uname).slice(0, MAX_LEN))
                    inputRef.current?.focus()
                  }}
                />
                <div className="relative flex items-end gap-1 rounded-3xl bg-foreground/[0.06] p-1.5 pl-2 transition-colors focus-within:bg-foreground/[0.09]">
                  {pickerOpen && <EmojiPicker onPick={(t) => { inputRef.current?.insert(t) }} onClose={() => setPickerOpen(false)} />}
                  <button type="button" onClick={() => setPickerOpen((o) => !o)} aria-label="Emojis" aria-expanded={pickerOpen} className={cn('grid size-9 shrink-0 place-items-center rounded-full transition-colors active:scale-90', pickerOpen ? 'text-accent' : 'text-muted hover:text-foreground')}>
                    <Smile className="size-5" />
                  </button>
                  <ChatInput ref={inputRef} value={text} onChange={(v) => { setText(v); if (v.trim()) onType(); else stopTyping() }} onEnter={() => void send()} max={MAX_LEN} placeholder={`Message #${channel.label}`} label={`Message #${channel.label}`} />
                  {text.length > MAX_LEN - 120 && <span className={cn('self-center pr-1 text-xs tabular-nums', text.length >= MAX_LEN ? 'text-red-400' : 'text-muted')}>{MAX_LEN - text.length}</span>}
                  <button type="button" onClick={() => void send()} disabled={!text.trim() || sending} aria-label="Send message" className="grid size-10 shrink-0 place-items-center rounded-full text-accent transition-colors enabled:hover:bg-accent/10 enabled:active:scale-90 disabled:text-muted disabled:opacity-40">
                    {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="ml-0.5 size-4" />}
                  </button>
                </div>
                <p className="mt-1 hidden px-2 text-[11px] text-muted/80 sm:block">Enter to send · Shift+Enter for a new line · ||spoiler|| hides text</p>
                </>)}
              </div>
            </main>
            )}

            {/* ------------------------------------------------ pulse (xl+) */}
            <aside className="hidden min-h-0 overflow-y-auto border-l border-border/60 p-4 xl:block">
              <h2 className="mb-4 font-display text-base font-bold">Room pulse</h2>
              <Pulse messages={messages} channelLabel={channel.label} />
              <h2 className="mb-3 mt-6 font-display text-base font-bold">Top hunters</h2>
              <Leaderboard limit={10} />
              <Link to="/ranking" className="mt-2 block rounded-xl py-2 text-center text-xs font-semibold text-muted hover:text-foreground">See full ranking</Link>
            </aside>
          </LayoutGroup>
        </div>
      </div>

      <MsgMenu
        open={!!menuMsg}
        preview={menuMsg ? previewOf(menuMsg.content) : ''}
        mine={!!menuMsg && isMine(menuMsg) && !isTemp(menuMsg.id)}
        canPin={isMeVerified && !!menuMsg && !isTemp(menuMsg.id)}
        pinned={!!menuMsg && pins.some((p) => p.id === menuMsg.id)}
        mineReacts={menuMsg ? (reacts[menuMsg.id] ?? []).filter((r) => r.mine).map((r) => r.emoji) : []}
        onClose={() => setMenuId(null)}
        onReact={(e) => menuMsg && void react(menuMsg, e)}
        onReply={() => menuMsg && startReply(menuMsg)}
        onCopy={() => menuMsg && void navigator.clipboard?.writeText(menuMsg.content).then(() => toast('Copied', 'info'), () => toast('Could not copy', 'error'))}
        onEdit={() => { if (menuMsg) { setEditId(menuMsg.id); setEditText(menuMsg.content) } }}
        onPin={() => {
          if (menuMsg) {
            const currentlyPinned = pins.some((p) => p.id === menuMsg.id)
            void pinMessage(menuMsg.id, !currentlyPinned)
          }
        }}
        onUnsend={() => menuMsg && void remove(menuMsg.id)}
      />

      {/* ----------------------------------------------------------- sheets */}
      <Sheet open={pulseOpen} onClose={() => setPulseOpen(false)} title="Room pulse">
        <Pulse messages={messages} channelLabel={channel.label} />
        <h3 className="mb-3 mt-6 font-display text-base font-bold">Top hunters</h3>
        <Leaderboard limit={10} />
      </Sheet>

      <Sheet open={rankOpen} onClose={() => setRankOpen(false)} title="Top hunters">
        <Leaderboard limit={25} />
        <Link to="/ranking" className="mt-2 block rounded-xl py-2 text-center text-xs font-semibold text-muted hover:text-foreground">See full ranking</Link>
      </Sheet>

      <Sheet open={tagOpen} onClose={() => setTagOpen(false)} title="Tag a show">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={tagQuery}
            onChange={(e) => setTagQuery(e.target.value)}
            placeholder="Search AniList: Frieren, Dandadan…"
            autoFocus
            className="h-11 w-full rounded-2xl border border-border bg-card-2/70 pl-10 pr-10 text-sm outline-none placeholder:text-muted focus:border-accent/60 focus:ring-2 focus:ring-accent/20"
          />
          {tagLoading && <Loader2 className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
        </div>
        <ul className="mt-3 max-h-[46dvh] space-y-1 overflow-y-auto">
          {tagResults.map((m) => {
            const title = pickTitle(m.title)
            const image = m.coverImage.large || m.coverImage.extraLarge || ''
            return (
              <li key={m.id}>
                <button type="button" onClick={() => { setTagged({ id: m.id, title, image }); setTagOpen(false); inputRef.current?.focus() }} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-foreground/5 active:scale-[0.98]">
                  <img src={image} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-lg object-cover" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{title}</span>
                    <span className="block truncate text-xs text-muted">{[m.format, m.seasonYear, m.genres?.[0]].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {!tagResults.length && (
          <p className="py-6 text-center text-sm text-muted">{tagQuery.trim() && !tagLoading ? 'No shows found. Try another spelling.' : 'Type a title and tap it to attach a card to your message.'}</p>
        )}
      </Sheet>

      <Sheet open={nameOpen} onClose={() => setNameOpen(false)} title="Your chat name">
        <form onSubmit={saveName} className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar name={draftName || name} src={myAvatar} size={52} />
            <div className="relative flex-1">
              <input value={draftName} onChange={(e) => setDraftName(e.target.value.slice(0, 24))} placeholder="e.g. Deku_OneForAll" required autoFocus className="h-11 w-full rounded-2xl border border-border bg-card-2/70 pl-4 pr-12 text-sm font-semibold outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20" />
              <button type="button" onClick={() => setDraftName(randomName())} aria-label="Pick a random name" title="Random name" className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-xl text-muted transition hover:bg-foreground/10 hover:text-foreground active:scale-90">
                <Shuffle className="size-4" />
              </button>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted">No account needed to chat. Your nickname and messages are remembered on this device. Connect AniList in your profile or sign in with Google for a verified profile badge.</p>
          {!user && (
            <div className="rounded-2xl border border-border/80 bg-foreground/5 p-3">
              <button
                type="button"
                onClick={() => {
                  setNameOpen(false)
                  void signInWithGoogle()
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-3 py-2 text-xs font-bold text-background transition hover:opacity-90 active:scale-95"
              >
                <GoogleIcon className="size-4" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNameOpen(false)} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-muted hover:text-foreground">Cancel</button>
            <button type="submit" className="rounded-xl bg-accent px-5 py-2 text-sm font-bold text-accent-fg hover:brightness-110 active:scale-95">Save</button>
          </div>
        </form>
      </Sheet>
    </MotionConfig>
  )
}
