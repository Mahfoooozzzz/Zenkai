import { memo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, Bookmark, Eye, Film, Flag, Heart, MessageCircle, MoreHorizontal, Pencil, Pin, Share2, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { Avatar } from '../Avatar'
import { UserName } from '../UserName'
import { useNameStyles } from '../../lib/nameStyles'
import { ThreadFrameBox } from './ThreadFrameBox'
import { CommentsSection } from '../CommentsSection'
import { EmojiImg } from '../EmojiImg'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { parseMediaList, type HubPost } from '../../lib/hub'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/utils'

const STICKER_RE = /:(noto|7tv)-([0-9A-Za-z_]+):|\[EMOJI\|(https?:\/\/[^|\]\s]+)\|([^\]]*)\]/gi

export function ago(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.floor(h / 24)
  return d < 7 ? `${d}d` : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function BodyText({ text }: { text: string }) {
  const [shown, setShown] = useState<Record<number, boolean>>({})
  const stickers = (chunk: string) => {
    const out: ReactNode[] = []
    let last = 0
    for (const m of chunk.matchAll(STICKER_RE)) {
      const at = m.index ?? 0
      if (at > last) out.push(chunk.slice(last, at))
      out.push(
        m[3] ? (
          <img key={at} src={m[3]} alt={m[4] || 'sticker'} loading="lazy" referrerPolicy="no-referrer" width={24} height={24} className="inline-block size-6 align-text-bottom object-contain" />
        ) : (
          <EmojiImg key={at} kind={m[1]} id={m[2]} size={24} />
        ),
      )
      last = at + m[0].length
    }
    if (last < chunk.length) out.push(chunk.slice(last))
    return out
  }
  return (
    <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground/90">
      {text.split(/(\|\|[^|]+?\|\|)/g).map((part, i) =>
        part.length > 4 && part.startsWith('||') && part.endsWith('||') ? (
          <button
            key={i}
            type="button"
            onClick={() => setShown((s) => ({ ...s, [i]: !s[i] }))}
            className={cn('rounded px-1 transition', shown[i] ? 'bg-foreground/10' : 'select-none bg-foreground/25 text-transparent')}
          >
            {stickers(part.slice(2, -2))}
          </button>
        ) : (
          <span key={i}>{stickers(part)}</span>
        ),
      )}
    </p>
  )
}

function MediaGrid({ urls, title }: { urls: string[]; title: string }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!urls.length) return null
  const cols = urls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
  return (
    <>
      <div className={cn('mt-3 grid gap-1 overflow-hidden rounded-2xl', cols)}>
        {urls.map((u, i) => (
          <button key={i} type="button" onClick={() => setOpen(u)} className={cn('group relative block overflow-hidden bg-card-2', urls.length === 3 && i === 0 && 'row-span-2')}>
            <img src={u} alt={title} loading="lazy" className={cn('w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]', urls.length === 1 ? 'max-h-[520px]' : 'aspect-square h-full')} />
          </button>
        ))}
      </div>
      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent hideClose className="max-h-[94dvh] bg-black/0 p-0 sm:max-w-3xl sm:border-0">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          {open && <img src={open} alt={title} className="max-h-[90dvh] w-full rounded-2xl object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  )
}

export interface PostCardProps {
  post: HubPost
  myVote: number
  saved: boolean
  following: boolean
  mine: boolean
  canPin?: boolean
  focused: boolean
  commentsOpen: boolean
  onVote: (p: HubPost, dir: 1 | -1) => void
  onSave: (p: HubPost) => void
  onFollow: (uid: string) => void
  onPin?: (id: number) => void
  onDelete: (id: number) => void
  onToggleComments: (id: number) => void
  onShowLikes: (id: number) => void
  onReport?: (id: number, reason: string) => void
  onEdit?: (id: number, title: string, body: string) => Promise<boolean>
  observe: (el: HTMLElement | null, id: number) => void
}

export const PostCard = memo(function PostCard(p: PostCardProps) {
  const { post } = p
  const live = useNameStyles([post.uid])[post.uid]
  const author = live?.displayName || live?.username || post.dname || post.uname || 'Otaku'
  const uname = live?.username || post.uname
  const avatar = live?.avatarUrl || post.avatar
  const frame = live?.frame || post.frame
  const verified = live?.isVerified ?? Boolean(post.verified)
  const lvl = live?.level ?? post.lvl ?? 1
  const profile = `/u/${encodeURIComponent(uname || post.uid)}`
  const media = parseMediaList(post.media_json)
  const liked = p.myVote === 1
  const [burst, setBurst] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editTitle, setEditTitle] = useState(post.title)
  const [editBody, setEditBody] = useState(post.body ?? '')
  const [editBusy, setEditBusy] = useState(false)

  const share = () => {
    const url = `${location.origin}/hub?post=${post.id}`
    if (navigator.share) void navigator.share({ title: post.title, url }).catch(() => {})
    else void navigator.clipboard?.writeText(url).then(() => toast('Post link copied'))
  }

  return (
    <ThreadFrameBox decorationId={post.decoration_id} className={post.decoration_id ? 'mx-3 my-2 sm:mx-4' : undefined}>
    <article
      id={`post-${post.id}`}
      ref={(el) => p.observe(el, post.id)}
      onDoubleClick={() => {
        if (!liked) p.onVote(post, 1)
        setBurst(true)
        window.setTimeout(() => setBurst(false), 600)
      }}
      className={cn(
        'relative flex gap-3 px-4 py-4 sm:px-5',
        !post.decoration_id && 'border-b border-border/60',
        p.focused && 'bg-accent/[0.05]',
      )}
    >
      {burst && (
        <span className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <Heart className="size-20 animate-[zk-pop_0.5s_ease-out] fill-rose-500 text-rose-500 drop-shadow-lg" />
        </span>
      )}
      <Link to={profile} className="shrink-0 self-start">
        <Avatar src={avatar} name={author} frame={frame} size={40} />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 text-[13px] leading-tight">
            <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
              <Link to={profile} className="text-[15px] font-bold text-foreground hover:underline"><UserName id={post.uid} name={author} /></Link>
              {verified && <BadgeCheck className="size-4 shrink-0 text-sky-400" aria-label="Verified" />}
              <span className="text-muted">Lv {lvl}</span>
              {!p.mine && (
                <>
                  <span className="text-muted/50">·</span>
                  <button type="button" onClick={() => p.onFollow(post.uid)} className={cn('font-semibold transition-colors hover:underline', p.following ? 'text-muted' : 'text-accent')}>
                    {p.following ? 'Following' : 'Follow'}
                  </button>
                </>
              )}
            </div>
            <div className="mt-0.5 text-muted">
              {uname ? `@${uname} · ` : ''}
              {ago(post.ts)}
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Post options" className="-mr-2 -mt-1">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => p.onSave(post)}>
                <Bookmark className={cn(p.saved && 'fill-current')} />
                {p.saved ? 'Remove from saved' : 'Save post'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={share}>
                <Share2 />
                Copy link
              </DropdownMenuItem>
              {!p.mine && (
                <DropdownMenuItem onSelect={() => p.onFollow(post.uid)}>
                  {p.following ? <UserMinus /> : <UserPlus />}
                  {p.following ? 'Unfollow' : `Follow ${author}`}
                </DropdownMenuItem>
              )}
              {p.canPin && p.onPin && (
                <DropdownMenuItem onSelect={() => p.onPin!(post.id)}>
                  <Pin className={cn(Boolean(post.is_pinned) && 'fill-current')} />
                  {Boolean(post.is_pinned) ? 'Unpin post' : 'Pin post'}
                </DropdownMenuItem>
              )}
              {p.mine ? (
                <>
                  {p.onEdit && (
                    <DropdownMenuItem onSelect={() => {
                      setEditTitle(post.title)
                      setEditBody(post.body ?? '')
                      setEditOpen(true)
                    }}>
                      <Pencil />
                      Edit post
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem danger onSelect={() => p.onDelete(post.id)}>
                    <Trash2 />
                    Delete post
                  </DropdownMenuItem>
                </>
              ) : p.onReport ? (
                <DropdownMenuItem danger onSelect={() => setReportOpen(true)}>
                  <Flag />
                  Report post
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {Boolean(post.is_pinned) && (
          <div className="mt-1.5 mr-1.5 inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
            <Pin className="size-3 fill-current" />
            Pinned
          </div>
        )}
        {Boolean(post.is_nsfw) && (
          <div className="mt-1.5 mr-1.5 inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-400">
            18+ NSFW
          </div>
        )}
        {p.focused && (
          <a href={`zenkai://hub/${post.id}`} className="mt-1 inline-block text-xs font-semibold text-accent hover:underline">Open in Zenkai app</a>
        )}

        <h2 className="mt-2 text-[17px] font-bold leading-snug tracking-tight text-foreground">{post.title}</h2>
        {post.body && <div className="mt-1"><BodyText text={post.body} /></div>}
        {post.anime_title && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent">
            <Film className="size-4" />
            {post.anime_title}
            {post.anime_episode ? ` · Ep ${post.anime_episode}` : ''}
          </p>
        )}
        <MediaGrid urls={media} title={post.title} />

        <div className="-ml-2 mt-2 flex items-center gap-1">
          <Button variant="ghost" size="sm" aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} onClick={() => p.onVote(post, 1)} className={cn('px-2', liked && 'text-rose-500 hover:text-rose-500')}>
            <Heart className={cn(liked && 'fill-current')} />
          </Button>
          <button type="button" onClick={() => (post.score > 0 ? p.onShowLikes(post.id) : p.onVote(post, 1))} className="-ml-1.5 mr-1 min-w-4 text-[13px] font-semibold tabular-nums text-muted hover:text-foreground">
            {post.score}
          </button>
          <Button variant="ghost" size="sm" aria-label="Comments" aria-expanded={p.commentsOpen} onClick={() => p.onToggleComments(post.id)} className={cn('px-2', p.commentsOpen && 'text-foreground')}>
            <MessageCircle />
            <span className="tabular-nums">{post.comments_count}</span>
          </Button>
          <Button variant="ghost" size="sm" aria-label="Share" onClick={share} className="px-2">
            <Share2 />
          </Button>
          <Button variant="ghost" size="sm" aria-label={p.saved ? 'Unsave' : 'Save'} aria-pressed={p.saved} onClick={() => p.onSave(post)} className={cn('px-2', p.saved && 'text-amber-400 hover:text-amber-400')}>
            <Bookmark className={cn(p.saved && 'fill-current')} />
          </Button>
          <span className="ml-auto inline-flex items-center gap-1 pr-1 text-xs text-muted">
            <Eye className="size-3.5" />
            {post.views}
          </span>
        </div>

        {p.commentsOpen && (
          <div className="mt-2 border-t border-border/60 pt-2">
            <CommentsSection targetId={`hub:${post.id}`} targetType="hub" targetTitle={post.title} inlineExpandable alwaysOpen borderless />
          </div>
        )}
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle className="px-5 pt-5 text-base font-bold">Edit post</DialogTitle>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!p.onEdit || !editTitle.trim() || editBusy) return
              setEditBusy(true)
              void p.onEdit(post.id, editTitle.trim(), editBody.trim()).then((ok) => {
                setEditBusy(false)
                if (ok) setEditOpen(false)
              })
            }}
            className="space-y-3 px-5 pb-5 pt-3"
          >
            <input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value.slice(0, 140))}
              placeholder="Post title"
              required
              className="w-full rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-sm font-semibold outline-none focus:border-accent"
            />
            <textarea
              rows={4}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value.slice(0, 2000))}
              placeholder="Write your post…"
              className="w-full resize-none rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>Cancel</Button>
              <Button type="submit" variant="accent" disabled={!editTitle.trim() || editBusy}>
                {editBusy ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogTitle className="px-5 pt-5 text-base font-bold">Report post</DialogTitle>
          <div className="space-y-2 px-5 pb-5 pt-3">
            {['Unmarked NSFW', 'Spam', 'Broken Stream'].map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => {
                  setReportOpen(false)
                  p.onReport?.(post.id, reason)
                }}
                className="flex w-full items-center justify-between rounded-xl border border-border/60 bg-background/60 px-3.5 py-2.5 text-left text-sm font-medium text-foreground transition hover:bg-foreground/[0.06]"
              >
                <span>{reason}</span>
                <Flag className="size-3.5 text-muted" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </article>
    </ThreadFrameBox>
  )
})
