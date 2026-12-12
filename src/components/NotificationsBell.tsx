import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, RefreshCw, Trash2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useAuth } from '../context/AuthContext'
import {
  dismissNotification,
  fetchWebNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  resolveNotificationRoute,
  type WebNotification,
} from '../lib/notifications'
import { Avatar } from './Avatar'
import { cn } from '../lib/utils'

function timeAgo(iso: string): string {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

export function NotificationsBell({ className }: { className?: string }) {
  const { user, username } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<WebNotification[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    const list = await fetchWebNotifications(user?.id ?? null, username ?? null)
    setItems(list)
    setLoading(false)
  }, [user?.id, username])

  useEffect(() => {
    void load()
    const iv = window.setInterval(() => {
      if (!document.hidden) void load()
    }, 120_000)
    return () => window.clearInterval(iv)
  }, [load])

  const unreadCount = items.filter((n) => !n.isRead).length

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          void load()
        }}
        aria-label="Notifications"
        title="Notifications"
        className={cn(
          'relative grid place-items-center text-muted transition-colors hover:bg-foreground/[0.08] hover:text-foreground active:scale-95',
          className ?? 'size-9 rounded-xl',
        )}
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-black text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[100] flex items-start justify-end bg-black/70 p-3 pt-16 backdrop-blur-sm sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-border bg-[#0D0E13] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <Bell className="size-4 text-accent" />
                  <h3 className="font-display text-sm font-bold text-foreground">Notifications</h3>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void load()}
                    aria-label="Refresh notifications"
                    className="grid size-8 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
                  >
                    <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
                  </button>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        markAllNotificationsRead(items.map((x) => x.id))
                        setItems((prev) => prev.map((x) => ({ ...x, isRead: true })))
                      }}
                      aria-label="Mark all read"
                      title="Mark all read"
                      className="grid size-8 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
                    >
                      <CheckCheck className="size-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close notifications"
                    className="grid size-8 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 divide-y divide-border/40 overflow-y-auto">
                {items.length === 0 ? (
                  <p className="py-12 text-center text-xs text-muted">
                    {loading ? 'Loading notifications…' : 'No notifications yet.'}
                  </p>
                ) : (
                  items.map((n) => {
                    const route = resolveNotificationRoute(n.actionUrl)
                    return (
                      <div
                        key={n.id}
                        className={cn(
                          'flex items-start gap-3 px-4 py-3 transition hover:bg-foreground/[0.04]',
                          !n.isRead && 'bg-accent/[0.05]',
                        )}
                      >
                        {n.avatar ? (
                          <Avatar src={n.avatar} name={n.title} size={34} />
                        ) : (
                          <div className="grid size-8.5 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
                            <Bell className="size-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id)
                            setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)))
                            if (route) {
                              setOpen(false)
                              if (route.startsWith('http')) window.open(route, '_blank', 'noopener,noreferrer')
                              else navigate(route)
                            }
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={cn('truncate text-xs font-bold', n.isRead ? 'text-foreground/85' : 'text-foreground')}>
                              {n.title}
                            </span>
                            <span className="shrink-0 text-[10px] text-muted">{timeAgo(n.createdAt)}</span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted">{n.message}</p>
                          {n.actionLabel && (
                            <span className="mt-1.5 inline-block rounded-full bg-foreground/10 px-2.5 py-0.5 text-[10px] font-semibold text-foreground">
                              {n.actionLabel}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            dismissNotification(n.id)
                            setItems((prev) => prev.filter((x) => x.id !== n.id))
                          }}
                          aria-label="Dismiss notification"
                          className="mt-0.5 shrink-0 text-muted/60 hover:text-red-400"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
