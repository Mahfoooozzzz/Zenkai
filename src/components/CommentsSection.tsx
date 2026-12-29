import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, Check, ChevronDown, Heart, MessageSquare, Pencil, Reply, Search, Send, Smile, Trash2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useAuth } from '../context/AuthContext'
import { awardCommentXp } from '../lib/ascension/ascensionStore'
import { loadMemes, searchMemes, type MemeEmote } from '../lib/emojis'
import { Avatar } from './Avatar'
import { UserName } from './UserName'
import { useNameStyles } from '../lib/nameStyles'
import { MediaBlock, parseContent } from './ChatMedia'
import { EmojiImg } from './EmojiImg'
import { EmojiPicker } from './EmojiPicker'
import { MentionSuggest, applyMentionPick } from './MentionSuggest'
import {
  deleteComment,
  editComment,
  fetchComments,
  postComment,
  reactToComment,
  toggleCommentLike,
  type CommentItem,
  type CommentReaction,
} from '../lib/comments'
import { toast } from '../lib/toast'
import { cn } from '../lib/utils'

const COMMENT_EMOJI = /:(noto|7tv)-([0-9A-Za-z_]+):|\[EMOJI\|(https?:\/\/[^|\]\s]+)\|([^\]]*)\]/gi
const QUICK_REACTIONS = ['❤️', '😂', '🔥', '👍', '😮', '😭']

const MENTION_SPAN_RE = /(@[A-Za-z0-9_]{2,32})/g

function renderWithMentions(chunk: string, keyPrefix: string | number): ReactNode {
  if (!chunk.includes('@')) return chunk
  return chunk.split(MENTION_SPAN_RE).map((part, i) =>
    part.startsWith('@') && part.length >= 3 ? (
      <Link
        key={`${keyPrefix}_m_${i}`}
        to={`/u/${encodeURIComponent(part.slice(1))}`}
        className="font-semibold text-accent hover:underline"
      >
        {part}
      </Link>
    ) : (
      part
    ),
  )
}

export function CommentRichText({ text, compact = false }: { text: string; compact?: boolean }) {
  const cleaned = compact ? text.replace(/\[(GIF|IMG|MEDIA)\|[^\]]+\]/gi, '[$1]') : text
  const iconSize = compact ? 16 : 22
  const out: ReactNode[] = []
  let last = 0
  for (const m of cleaned.matchAll(COMMENT_EMOJI)) {
    const at = m.index ?? 0
    if (at > last) out.push(renderWithMentions(cleaned.slice(last, at), at))
    if (m[3]) {
      out.push(
        <img
          key={at}
          src={m[3]}
          alt={m[4] || 'emoji'}
          loading="lazy"
          referrerPolicy="no-referrer"
          width={iconSize}
          height={iconSize}
          style={{ width: iconSize, height: iconSize }}
          className="inline-block shrink-0 align-text-bottom object-contain"
        />,
      )
    } else {
      out.push(<EmojiImg key={at} kind={m[1]} id={m[2]} size={iconSize} />)
    }
    last = at + m[0].length
  }
  if (last < cleaned.length) out.push(renderWithMentions(cleaned.slice(last), 'end'))
  return (
    <p className={cn('break-words leading-snug', compact ? 'line-clamp-2 text-xs text-foreground/85' : 'whitespace-pre-wrap text-sm text-foreground/90')}>
      {out}
    </p>
  )
}

function CommentBody({ text }: { text: string }) {
  const [playingVideo, setPlayingVideo] = useState<string | null>(null)
  const cardRe = /\[ZENKA_CARD\|([^|]*)\|([^|]*)\|([^|]*)\|([^\]]*)\]/g
  const videoRe = /\[ZENKA_VIDEO\|([^|]*)\|([^|]*)\|([^|]*)\|([^\]]*)\]/g
  const vsRe = /\[ZENKA_VS\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^\]]*)\]/g
  const cards: Array<{ title: string; subtitle: string; image: string; link: string }> = []
  const videos: Array<{ title: string; source: string; thumbnail: string; url: string }> = []
  const vsCards: Array<{ nameA: string; imgA: string; nameB: string; imgB: string; probA: number; probB: number; verdict: string }> = []
  const cleanedText = text
    .replace(cardRe, (_m, title, subtitle, image, link) => {
      if (image) cards.push({ title, subtitle, image, link })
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
          imgA,
          nameB,
          imgB,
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
    <div className="mt-1 space-y-2">
      {cleanedText &&
        parseContent(cleanedText).map((s, i) =>
          s.t === 'text' ? (
            <CommentRichText key={i} text={s.v} />
          ) : s.t === 'media' ? (
            <MediaBlock key={i} m={s} />
          ) : (
            <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="block break-all text-xs underline opacity-90">
              {s.url}
            </a>
          ),
        )}
      {cards.map((c, idx) => (
        <a
          key={`c_${idx}`}
          href={c.link || c.image}
          target="_blank"
          rel="noopener noreferrer"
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
            className="h-36 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        </a>
      ))}
      {videos.map((v, idx) => {
        const embed = toEmbedUrl(v.url)
        const isPlaying = playingVideo === v.url
        const isShort = v.url.includes('/shorts/') || v.url.includes('instagram.com/reel/')
        return (
          <div key={`v_${idx}`} className="max-w-xs overflow-hidden rounded-xl border border-border/80 bg-card">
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
                  <img src={v.thumbnail.replace(/^http:\/\//i, 'https://')} alt={v.title} loading="lazy" referrerPolicy="no-referrer" className="h-44 w-full object-cover" />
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
        <div key={`vs_${idx}`} className="max-w-sm overflow-hidden rounded-xl border border-border/80 bg-card p-3">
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

interface Props {
  targetId: string
  targetType?: 'anime' | 'movie' | 'tv' | 'hub'
  targetTitle?: string
  targetPoster?: string | null
  inlineExpandable?: boolean
  alwaysOpen?: boolean
  borderless?: boolean
}

function ago(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

export function CommentsSection({ targetId, targetType = 'anime', targetTitle, targetPoster, inlineExpandable = false, alwaysOpen = false, borderless = false }: Props) {
  const { user, signInWithGoogle } = useAuth()
  const [open, setOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingText, setEditingText] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [sort, setSort] = useState<'top' | 'latest'>('top')
  const [items, setItems] = useState<CommentItem[]>([])
  const [likedIds, setLikedIds] = useState<Set<number>>(new Set())
  const [reactions, setReactions] = useState<Record<string, CommentReaction[]>>({})
  const [reactMenuFor, setReactMenuFor] = useState<number | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [gifPromptOpen, setGifPromptOpen] = useState(false)
  const [gifUrlInput, setGifUrlInput] = useState('')
  const [gifSearch, setGifSearch] = useState('')
  const [gifItems, setGifItems] = useState<MemeEmote[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!gifPromptOpen) return
    let alive = true
    const term = gifSearch.trim()
    const run = async () => {
      try {
        const res = term ? await searchMemes(term, 24) : await loadMemes()
        if (alive) setGifItems(res.slice(0, 24))
      } catch {
        if (alive) setGifItems([])
      }
    }
    const t = window.setTimeout(() => void run(), term ? 250 : 0)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [gifPromptOpen, gifSearch])
  const [text, setText] = useState('')
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null)
  const [expanded, setExpanded] = useState<Record<number, boolean>>({})
  const [submitting, setSubmitting] = useState(false)
  const [zenkaTyping, setZenkaTyping] = useState(false)

  const load = useCallback(
    async (force = false) => {
      const res = await fetchComments(targetId, sort, force)
      setItems(res.comments)
      setLikedIds(res.likedIds)
      setReactions(res.reactions)
      setLoading(false)
    },
    [targetId, sort],
  )

  useEffect(() => {
    setLoading(true)
    void load(false)
  }, [load])

  useEffect(() => {
    const iv = window.setInterval(() => {
      if (!document.hidden) void load(true)
    }, 45_000)
    return () => window.clearInterval(iv)
  }, [load])

  const roots = useMemo(() => items.filter((c) => !c.parent_id), [items])
  const repliesByParent = useMemo(() => {
    const map = new Map<number, CommentItem[]>()
    for (const c of items) {
      if (!c.parent_id) continue
      const list = map.get(c.parent_id) ?? []
      list.push(c)
      map.set(c.parent_id, list)
    }
    return map
  }, [items])

  const topPreview = roots[0] ?? null

  async function submit() {
    const body = text.trim()
    if (!body || submitting) return
    if (!user) return void signInWithGoogle()
    setSubmitting(true)
    const created = await postComment({
      target_id: targetId,
      target_type: targetType,
      target_title: targetTitle,
      target_poster: targetPoster ?? undefined,
      parent_id: replyTo ? (replyTo.parent_id ?? replyTo.id) : null,
      body,
    })
    setSubmitting(false)
    if (!created) {
      toast('Could not post comment', 'error')
      return
    }
    setText('')
    const isZenkaTrigger = /(^|\s)@zenka\b/i.test(body) || replyTo?.uid === 'zenka-ai'
    const parentTarget = replyTo ? (replyTo.parent_id ?? replyTo.id) : created.id
    if (replyTo) setExpanded((p) => ({ ...p, [replyTo.parent_id ?? replyTo.id]: true }))
    setReplyTo(null)
    void awardCommentXp(created.id, body)
    await load(true)
    if (isZenkaTrigger) {
      setZenkaTyping(true)
      const startedAt = created.ts || Date.now()
      let tries = 0
      const poll = window.setInterval(async () => {
        tries += 1
        const latest = await fetchComments(targetId, sort, true)
        setItems(latest.comments)
        setLikedIds(latest.likedIds)
        setReactions(latest.reactions)
        const gotAiReply = latest.comments.some(
          (c) => c.uid === 'zenka-ai' && c.ts >= startedAt - 1000 && (c.parent_id === parentTarget || c.id > created.id),
        )
        if (gotAiReply || tries >= 10) {
          window.clearInterval(poll)
          setZenkaTyping(false)
          if (gotAiReply) setExpanded((p) => ({ ...p, [parentTarget]: true }))
        }
      }, 1800)
    }
  }

  async function onLike(c: CommentItem) {
    if (!user) return void signInWithGoogle()
    const wasLiked = likedIds.has(c.id)
    setLikedIds((prev) => {
      const next = new Set(prev)
      if (wasLiked) next.delete(c.id)
      else next.add(c.id)
      return next
    })
    setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, likes: Math.max(0, x.likes + (wasLiked ? -1 : 1)) } : x)))
    const res = await toggleCommentLike(c.id)
    if (res === null) await load(true)
  }

  async function onDelete(id: number) {
    const ok = await deleteComment(id)
    if (ok) setItems((prev) => prev.filter((x) => x.id !== id && x.parent_id !== id))
  }

  async function onReact(commentId: number, emoji: string) {
    if (!user) return void signInWithGoogle()
    setReactMenuFor(null)
    const key = String(commentId)
    setReactions((prev) => {
      const cur = prev[key] ?? []
      const existing = cur.find((r) => r.emoji === emoji)
      const next = existing
        ? cur
            .map((r) => (r.emoji === emoji ? { ...r, count: r.count + (r.mine ? -1 : 1), mine: !r.mine } : r))
            .filter((r) => r.count > 0)
        : [...cur, { emoji, count: 1, mine: true }]
      return { ...prev, [key]: next }
    })
    const res = await reactToComment(commentId, emoji)
    if (res === null) await load(true)
  }

  const liveProfiles = useNameStyles(items.map((c) => c.uid))

  const renderComment = (c: CommentItem, isReply = false) => {
    const live = liveProfiles[c.uid]
    const author = live?.displayName || live?.username || c.dname || c.uname || 'Otaku'
    const avatar = live?.avatarUrl || c.avatar
    const verified = live?.isVerified ?? Boolean(c.verified)
    const lvl = live?.level ?? c.lvl ?? 1
    const isLiked = likedIds.has(c.id)
    const rxList = reactions[String(c.id)] ?? []
    const replies = isReply ? [] : repliesByParent.get(c.id) ?? []
    const isExp = !!expanded[c.id]

    const profileHandle = live?.username || c.uname || c.uid
    return (
      <div key={c.id} className={cn('py-2.5', isReply && 'pl-9')}>
        <div className="flex items-start gap-2.5">
          <Link to={`/u/${encodeURIComponent(profileHandle)}`} onClick={() => setOpen(false)} className="shrink-0">
            <Avatar src={avatar} name={author} size={isReply ? 26 : 32} />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs">
              <Link to={`/u/${encodeURIComponent(profileHandle)}`} onClick={() => setOpen(false)} className="font-bold text-foreground hover:underline">
                <UserName id={c.uid} name={author} />
              </Link>
              {verified && <BadgeCheck className="size-3.5 shrink-0 text-sky-400" />}
              <span className="text-[11px] font-medium text-muted">Lv {lvl}</span>
              <span className="text-[11px] text-muted">{ago(c.ts)}</span>
            </div>
            {editingId === c.id ? (
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  value={editingText}
                  onChange={(e) => setEditingText(e.target.value.slice(0, 2000))}
                  className="min-w-0 flex-1 rounded-lg border border-border/70 bg-background/80 px-2.5 py-1 text-xs text-foreground outline-none focus:border-accent"
                />
                <button
                  type="button"
                  disabled={savingEdit || !editingText.trim()}
                  onClick={() => {
                    const next = editingText.trim()
                    if (!next) return
                    setSavingEdit(true)
                    void editComment(c.id, next).then((ok) => {
                      setSavingEdit(false)
                      if (ok) {
                        setItems((list) => list.map((x) => (x.id === c.id ? { ...x, body: next } : x)))
                        setEditingId(null)
                        toast('Comment updated')
                      } else {
                        toast('Failed to update comment', 'error')
                      }
                    })
                  }}
                  className="grid size-7 place-items-center rounded-lg bg-accent text-white disabled:opacity-50"
                >
                  <Check className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="grid size-7 place-items-center rounded-lg border border-border text-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : (
              <CommentBody text={c.body} />
            )}
            {rxList.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {rxList.map((r) => (
                  <button
                    key={r.emoji}
                    type="button"
                    onClick={() => void onReact(c.id, r.emoji)}
                    className={cn(
                      'inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] transition-colors',
                      r.mine ? 'bg-accent/15 text-foreground' : 'bg-foreground/[0.06] text-muted hover:text-foreground',
                    )}
                  >
                    <span>{r.emoji}</span>
                    <span className="font-semibold">{r.count}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-muted">
              <button type="button" onClick={() => void onLike(c)} className={cn('flex items-center gap-1 transition hover:text-foreground', isLiked && 'text-rose-400')}>
                <Heart className={cn('size-3.5', isLiked && 'fill-current')} />
                {c.likes > 0 && <span>{c.likes}</span>}
              </button>
              <div className="relative">
                <button type="button" onClick={() => setReactMenuFor((cur) => (cur === c.id ? null : c.id))} className="flex items-center gap-1 transition hover:text-foreground">
                  <Smile className="size-3.5" />
                  <span>React</span>
                </button>
                {reactMenuFor === c.id && (
                  <div className="absolute bottom-6 left-0 z-20 flex items-center gap-1 rounded-full bg-card px-2 py-1 shadow-xl ring-1 ring-border/70">
                    {QUICK_REACTIONS.map((em) => (
                      <button key={em} type="button" onClick={() => void onReact(c.id, em)} className="rounded-full p-1 text-sm hover:bg-foreground/10 active:scale-90">
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setReplyTo(c)
                  if (isReply && c.uname) {
                    const mention = `@${c.uname} `
                    setText((prev) => (prev.startsWith(mention) ? prev : mention + prev))
                  }
                }}
                className="flex items-center gap-1 transition hover:text-foreground"
              >
                <Reply className="size-3.5" />
                <span>Reply</span>
              </button>
              {user?.id === c.uid && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.id)
                      setEditingText(c.body)
                    }}
                    className="flex items-center gap-1 text-muted transition hover:text-foreground"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button type="button" onClick={() => setConfirmDeleteId(c.id)} className="flex items-center gap-1 text-red-400/80 transition hover:text-red-400">
                    <Trash2 className="size-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        {replies.length > 0 && (
          <div className="mt-1">
            <button
              type="button"
              onClick={() => setExpanded((p) => ({ ...p, [c.id]: !isExp }))}
              className="ml-10 text-xs font-semibold text-accent hover:underline"
            >
              {isExp ? 'Hide replies' : `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}
            </button>
            {isExp && replies.map((r) => renderComment(r, true))}
          </div>
        )}
      </div>
    )
  }

  const panelContent = (
    <>
      <div className={cn('flex items-center justify-between py-2.5', borderless ? 'px-0' : 'border-b border-border px-4')}>
        {!inlineExpandable || alwaysOpen ? (
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-bold sm:text-base">Comments</h3>
            <span className="text-xs text-muted">{items.length}</span>
          </div>
        ) : (
          <span className="text-xs font-semibold text-muted">Sort</span>
        )}
        <div className="flex items-center gap-1.5">
          {(['top', 'latest'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSort(s)}
              className={cn(
                'h-7 rounded-full px-3 text-xs font-semibold capitalize transition-colors',
                sort === s ? 'bg-foreground/[0.1] text-foreground' : 'text-muted hover:text-foreground',
              )}
            >
              {s}
            </button>
          ))}
          {!alwaysOpen && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close comments"
              className="ml-1 grid size-8 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div
        className={cn(
          'divide-y divide-border/40 py-2',
          borderless ? 'px-0' : 'px-4',
          alwaysOpen ? '' : inlineExpandable ? 'max-h-[400px] overflow-y-auto' : 'min-h-0 flex-1 overflow-y-auto',
        )}
      >
        {roots.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No comments yet. Start the discussion!</p>
        ) : (
          roots.map((c) => renderComment(c, false))
        )}
        {zenkaTyping && (
          <div className="flex items-center gap-2 py-2.5 text-xs text-muted">
            <span className="inline-block size-2 animate-pulse rounded-full bg-accent" />
            <span>Zenka AI is typing…</span>
          </div>
        )}
      </div>

      <div className={cn('relative', borderless ? 'bg-transparent px-0 py-3' : 'border-t border-border/60 p-3')}>
        {pickerOpen && (
          <EmojiPicker
            inline
            onPick={(tok) => setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${tok} `.slice(0, 1000))}
            onClose={() => setPickerOpen(false)}
          />
        )}
        {gifPromptOpen && (
          <div className="mb-2 space-y-2 rounded-2xl bg-card p-2.5 shadow-xl ring-1 ring-border/70">
            <div className="flex items-center gap-2 rounded-xl bg-foreground/[0.06] px-2.5 py-1.5">
              <Search className="size-3.5 shrink-0 text-muted" />
              <input
                value={gifSearch}
                onChange={(e) => setGifSearch(e.target.value)}
                placeholder="Search animated GIFs (anime, pepe, gojo, cat)…"
                className="h-6 min-w-0 flex-1 bg-transparent text-xs outline-none"
              />
            </div>
            {gifItems.length > 0 && (
              <div className="grid max-h-40 grid-cols-4 gap-1.5 overflow-y-auto">
                {gifItems.map((g) => {
                  const gifUrl = `https://cdn.7tv.app/emote/${g.id}/4x.webp`
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setText((prev) => `${prev}${prev ? ' ' : ''}[GIF|${gifUrl}|${g.name}]`.slice(0, 1000))
                        setGifPromptOpen(false)
                      }}
                      className="grid aspect-square place-items-center overflow-hidden rounded-xl bg-card-2 p-1 transition hover:bg-foreground/10"
                      title={g.name}
                    >
                      <img src={gifUrl} alt={g.name} loading="lazy" className="max-h-full max-w-full object-contain" />
                    </button>
                  )
                })}
              </div>
            )}
            <div className="flex items-center gap-2 rounded-xl bg-foreground/[0.06] p-1.5">
              <input
                value={gifUrlInput}
                onChange={(e) => setGifUrlInput(e.target.value)}
                placeholder="Or paste GIF URL (Tenor, Giphy, .gif)…"
                className="h-7 min-w-0 flex-1 bg-transparent px-1.5 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = gifUrlInput.trim()
                  if (clean.startsWith('http')) {
                    setText((prev) => `${prev}${prev ? ' ' : ''}[GIF|${clean}|GIF]`.slice(0, 1000))
                    setGifUrlInput('')
                    setGifPromptOpen(false)
                  }
                }}
                className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-accent-fg"
              >
                Add
              </button>
            </div>
          </div>
        )}
        {replyTo && (
          <div className="mb-2 flex items-center justify-between rounded-xl bg-foreground/[0.06] px-3 py-1.5 text-xs">
            <span className="truncate text-muted">
              Replying to <strong className="text-foreground">{replyTo.dname || replyTo.uname || 'Otaku'}</strong>
            </span>
            <button type="button" onClick={() => setReplyTo(null)} className="text-muted hover:text-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <MentionSuggest text={text} onPick={(uname) => setText((prev) => applyMentionPick(prev, uname).slice(0, 1000))} />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setGifPromptOpen(false)
              setPickerOpen((v) => !v)
            }}
            aria-label="Emoji picker"
            className={cn('grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground', pickerOpen && 'text-accent')}
          >
            <Smile className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPickerOpen(false)
              setGifPromptOpen((v) => !v)
            }}
            className={cn('h-9 shrink-0 rounded-full px-2.5 text-[11px] font-bold text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground', gifPromptOpen && 'text-accent')}
          >
            GIF
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 1000))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void submit()
              }
            }}
            placeholder={user ? (replyTo ? 'Write a reply…' : 'Add a comment…') : 'Sign in to comment…'}
            className="h-10 min-w-0 flex-1 rounded-full bg-foreground/[0.06] px-4 text-sm outline-none transition-colors placeholder:text-muted focus:bg-foreground/[0.09]"
          />
          <button
            type="button"
            disabled={!text.trim() || submitting}
            onClick={() => void submit()}
            className="grid size-10 shrink-0 place-items-center rounded-full text-accent transition-colors enabled:hover:bg-accent/10 disabled:text-muted disabled:opacity-40"
          >
            <Send className="size-4" />
          </button>
        </div>
      </div>
    </>
  )

  const deleteConfirmModal =
    confirmDeleteId !== null
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setConfirmDeleteId(null)}
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-border bg-[#0D0E13] p-5 shadow-2xl"
            >
              <h4 className="text-base font-bold text-foreground">Delete comment?</h4>
              <p className="mt-1.5 text-xs text-muted">This will permanently remove your comment.</p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded-full bg-card-2 px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-foreground/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = confirmDeleteId
                    setConfirmDeleteId(null)
                    void onDelete(id)
                  }}
                  className="rounded-full bg-rose-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-600"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null

  if (alwaysOpen) {
    return (
      <>
        <div className={cn(borderless ? 'bg-transparent' : 'rounded-2xl bg-foreground/[0.03]')}>
          {panelContent}
        </div>
        {deleteConfirmModal}
      </>
    )
  }

  return (
    <>
      {/* Compact Comments box (no "Top comment" label; shows top comment preview) */}
      <button
        type="button"
        onClick={() => setOpen((v) => (inlineExpandable ? !v : true))}
        className="w-full rounded-2xl bg-foreground/[0.05] p-3.5 text-left transition-colors hover:bg-foreground/[0.08]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-foreground">Comments</span>
            <span className="text-xs font-semibold text-muted">{items.length}</span>
          </div>
          {inlineExpandable ? (
            <ChevronDown className={cn('size-4 text-muted transition-transform', open && 'rotate-180')} />
          ) : (
            <MessageSquare className="size-4 text-muted" />
          )}
        </div>
        <div className="mt-2.5 flex items-center gap-2.5">
          {topPreview ? (
            <>
              <Avatar src={topPreview.avatar} name={topPreview.dname || topPreview.uname || 'Otaku'} size={24} />
              <div className="min-w-0 flex-1">
                <CommentRichText text={topPreview.body} compact />
              </div>
            </>
          ) : (
            <p className="text-xs text-muted">{loading ? 'Loading comments…' : 'Be the first to share a comment…'}</p>
          )}
        </div>
      </button>

      {open &&
        (inlineExpandable ? (
          <div className="mt-2.5 rounded-2xl border border-border bg-background/95">
            {panelContent}
          </div>
        ) : (
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex h-[82dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-border bg-background shadow-2xl sm:rounded-3xl"
              >
                {panelContent}
              </div>
            </div>,
            document.body,
          )
        ))}
      {deleteConfirmModal}
    </>
  )
}
