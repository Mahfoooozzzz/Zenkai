import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BadgeCheck, Heart, MessageSquare } from 'lucide-react'
import { commentHref, fetchTopFeedComments, type CommentItem } from '../lib/comments'
import { CommentRichText } from './CommentsSection'
import { Avatar } from './Avatar'
import { cn } from '../lib/utils'

export function TopCommentsRow() {
  const navigate = useNavigate()
  const [sort, setSort] = useState<'top' | 'latest'>('top')
  const [items, setItems] = useState<CommentItem[]>([])

  useEffect(() => {
    let alive = true
    const load = async (force = false) => {
      const list = await fetchTopFeedComments(sort, 14, force)
      if (alive) setItems(list)
    }
    void load(false)
    const iv = window.setInterval(() => {
      if (!document.hidden) void load(true)
    }, 60_000)
    return () => {
      alive = false
      window.clearInterval(iv)
    }
  }, [sort])

  if (items.length === 0) return null

  return (
    <section className="mx-auto max-w-[1400px] px-4 py-4 sm:px-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-4 text-accent" />
          <h2 className="font-display text-lg font-bold tracking-tight sm:text-xl">Community Buzz</h2>
        </div>
        <div className="flex items-center gap-1.5">
          {(['top', 'latest'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSort(s)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold capitalize transition',
                sort === s ? 'bg-accent text-accent-fg' : 'border border-border text-muted hover:text-foreground',
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
        {items.map((c) => {
          const author = c.dname || c.uname || 'Otaku'
          const href = commentHref(c)
          return (
            <Link
              key={c.id}
              to={href}
              className="flex w-72 shrink-0 gap-3 rounded-2xl border border-border/80 bg-card-2/60 p-3 transition hover:border-accent/50"
            >
              {c.target_poster && (
                <img src={c.target_poster} alt="" loading="lazy" className="h-20 w-14 shrink-0 rounded-xl object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-accent">{c.target_title}</p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    navigate(`/u/${encodeURIComponent(c.uname || c.uid)}`)
                  }}
                  className="mt-1 flex items-center gap-1.5 text-left hover:underline"
                >
                  <Avatar src={c.avatar} name={author} size={18} />
                  <span className="truncate text-[11px] font-semibold text-foreground">{author}</span>
                  {Boolean(c.verified) && <BadgeCheck className="size-3 shrink-0 text-sky-400" />}
                </button>
                <div className="mt-1.5 line-clamp-2 text-xs leading-snug text-foreground/85">
                  <CommentRichText text={c.body} compact />
                </div>
                <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted">
                  <Heart className="size-3 text-rose-400" />
                  <span>{c.likes}</span>
                </div>
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
