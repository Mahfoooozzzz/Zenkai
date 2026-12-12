import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Hls from 'hls.js'
import {
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Film,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Play,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Avatar } from '../Avatar'
import { CommentsSection } from '../CommentsSection'
import { Button } from '../ui/button'
import { ConfirmDialog } from '../ui/alert-dialog'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import {
  deleteHubMoment,
  fetchHubMoments,
  recordMomentViews,
  reportHubTarget,
  voteHubMoment,
  type HubMoment,
} from '../../lib/hub'
import { fetchStream } from '../../services/api'
import { companionHas, isCompanionActive } from '../../lib/useCompanion'
import { canViewNsfw } from '../../lib/ageGate'
import { useAuth } from '../../context/AuthContext'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/utils'
import { ago } from './PostCard'

type WebServerStatus =
  | { mode: 'web'; serverId: 'megaplay' | 'vidstream' | 'flixcloud' | 'acdn' }
  | { mode: 'needs-extension' }
  | { mode: 'apk-only' }

function resolveWebMomentServer(rawId: string): WebServerStatus {
  const norm = (rawId || '').toLowerCase().trim()
  if (norm.includes('flixcloud') || norm === 'hd-1') return { mode: 'web', serverId: 'flixcloud' }
  if (norm.includes('vidstream') || norm === 'hd-3') return { mode: 'web', serverId: 'vidstream' }
  if (norm.includes('megaplay') || norm === 'hd-2') return { mode: 'web', serverId: 'megaplay' }
  if (norm.includes('acdn')) {
    return isCompanionActive() && companionHas('acdn-client')
      ? { mode: 'web', serverId: 'acdn' }
      : { mode: 'needs-extension' }
  }
  return { mode: 'apk-only' }
}

function MomentCard({
  moment,
  liked,
  mine,
  active,
  muted,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onToggleMute,
  onLike,
  onDelete,
  onReport,
  observe,
}: {
  moment: HubMoment
  liked: boolean
  mine: boolean
  active: boolean
  muted: boolean
  hasPrev: boolean
  hasNext: boolean
  onPrev: () => void
  onNext: () => void
  onToggleMute: () => void
  onLike: (m: HubMoment) => void
  onDelete: (id: number) => void
  onReport: (id: number, reason: string) => void
  observe: (el: HTMLElement | null, id: number) => void
}) {
  const [audio, setAudio] = useState<'sub' | 'dub'>(moment.audio === 'dub' ? 'dub' : 'sub')
  const [streamUrl, setStreamUrl] = useState<string | null>(null)
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [buffering, setBuffering] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(0)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const hideTimerRef = useRef<number | null>(null)

  const serverStatus = resolveWebMomentServer(moment.server_id)
  const startSec = moment.start_ms / 1000
  const endSec = moment.end_ms / 1000
  const clipLen = Math.max(1, endSec - startSec)
  const author = moment.dname || moment.uname || 'Otaku'

  const bumpControls = useCallback(() => {
    setControlsVisible(true)
    if (hideTimerRef.current != null) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => {
      if (!paused) setControlsVisible(false)
    }, 3000)
  }, [paused])

  useEffect(() => {
    bumpControls()
    return () => {
      if (hideTimerRef.current != null) window.clearTimeout(hideTimerRef.current)
    }
  }, [bumpControls, active])

  useEffect(() => {
    if (!active || serverStatus.mode !== 'web') return
    let alive = true
    setLoading(true)
    setBuffering(true)
    setErr(null)
    setStreamUrl(null)
    setFallbackUrl(null)
    void fetchStream({
      id: Number(moment.anime_id),
      ep: moment.episode,
      server: serverStatus.serverId,
      audio,
      title: moment.anime_title,
    })
      .then((res) => {
        if (!alive) return
        setStreamUrl(res.fallbackStreamUrl || res.streamUrl)
        setFallbackUrl(res.streamUrl !== res.fallbackStreamUrl ? res.streamUrl : null)
      })
      .catch((e) => {
        if (!alive) return
        setErr(e instanceof Error ? e.message : 'Stream unavailable')
        setBuffering(false)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [active, moment.anime_id, moment.episode, moment.anime_title, audio, serverStatus.mode, serverStatus.mode === 'web' ? serverStatus.serverId : ''])

  useEffect(() => {
    const v = videoRef.current
    if (!v || !streamUrl || !active) return

    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }

    const startPlayback = () => {
      v.currentTime = startSec
      v.muted = muted
      if (!paused) {
        void v.play().catch(() => {
          // Autoplay with audio may be blocked by browser before user gesture; fallback to muted play
          v.muted = true
          void v.play().catch(() => {})
        })
      }
    }

    if (!streamUrl.includes('.mp4') && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true })
      hlsRef.current = hls
      hls.loadSource(streamUrl)
      hls.attachMedia(v)
      hls.on(Hls.Events.MANIFEST_PARSED, startPlayback)
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          if (fallbackUrl && fallbackUrl !== streamUrl) {
            setStreamUrl(fallbackUrl)
            setFallbackUrl(null)
          } else {
            setErr('Stream failed to load on this server')
            setBuffering(false)
          }
        }
      })
    } else {
      v.src = streamUrl
      v.addEventListener('loadedmetadata', startPlayback, { once: true })
    }

    return () => {
      hlsRef.current?.destroy()
      hlsRef.current = null
      v.pause()
    }
  }, [streamUrl, active, startSec])

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted
  }, [muted])

  useEffect(() => {
    const v = videoRef.current
    if (!v || !active || !streamUrl) return
    if (paused) v.pause()
    else void v.play().catch(() => {})
  }, [paused, active, streamUrl])

  const showOverlay = controlsVisible || paused || loading || buffering || Boolean(err)

  return (
    <article
      ref={(el) => observe(el, moment.id)}
      data-moment-id={moment.id}
      onMouseMove={bumpControls}
      onTouchStart={bumpControls}
      className="relative mx-auto flex w-full max-w-md snap-center items-center justify-center"
    >
      <div className="relative aspect-[9/14] w-full overflow-hidden rounded-3xl border border-border/60 bg-black shadow-2xl">
        {/* Background cover poster while loading/buffering */}
        {moment.anime_cover && (loading || buffering || !streamUrl) && serverStatus.mode === 'web' && (
          <img
            src={moment.anime_cover}
            alt={moment.anime_title}
            className="pointer-events-none absolute inset-0 size-full object-cover opacity-35 blur-md scale-105"
          />
        )}

        {serverStatus.mode === 'web' ? (
          <>
            <video
              ref={videoRef}
              playsInline
              onClick={() => {
                if (!controlsVisible) {
                  bumpControls()
                } else {
                  setPaused((p) => !p)
                  bumpControls()
                }
              }}
              onWaiting={() => setBuffering(true)}
              onCanPlay={() => setBuffering(false)}
              onPlaying={() => setBuffering(false)}
              onError={() => {
                setErr('Video playback error')
                setBuffering(false)
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget
                if (v.currentTime >= endSec) {
                  v.currentTime = startSec
                } else if (v.currentTime < startSec - 0.5) {
                  v.currentTime = startSec
                }
                setProgress(Math.min(1, Math.max(0, (v.currentTime - startSec) / clipLen)))
              }}
              className="size-full cursor-pointer object-cover"
            />
            {(loading || buffering) && !err && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/40">
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="size-9 animate-spin text-white" />
                  <span className="text-[11px] font-semibold text-white/80">
                    {loading ? 'Resolving stream…' : 'Buffering…'}
                  </span>
                </div>
              </div>
            )}
            {paused && !loading && !buffering && !err && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <span className="grid size-14 place-items-center rounded-full bg-black/60 text-white backdrop-blur">
                  <Play className="size-7 fill-current" />
                </span>
              </div>
            )}
            {err && !loading && (
              <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center">
                <div>
                  <p className="text-sm font-semibold text-white">{err}</p>
                  <Link
                    to={`/watch/${moment.anime_id}?ep=${moment.episode}`}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-bold text-white"
                  >
                    <Play className="size-3.5 fill-current" /> Watch Episode
                  </Link>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="relative flex size-full flex-col items-center justify-center p-6 text-center">
            {moment.anime_cover && (
              <img
                src={moment.anime_cover}
                alt={moment.anime_title}
                className="absolute inset-0 size-full object-cover opacity-30 blur-sm"
              />
            )}
            <div className="relative z-10 max-w-xs space-y-3 rounded-2xl border border-white/15 bg-black/70 p-5 backdrop-blur-md">
              <Film className="mx-auto size-8 text-accent" />
              <p className="text-sm font-bold text-white">
                {serverStatus.mode === 'needs-extension'
                  ? 'Download extension to play'
                  : 'Available in Zenkai APK'}
              </p>
              <p className="text-xs text-white/70">
                {serverStatus.mode === 'needs-extension'
                  ? 'This moment uses an extension-based anime server. Install the Zenkai extension to stream it here.'
                  : `Recorded on ${moment.server_id}. Watch in the Zenkai Android app or open the episode on Web.`}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {serverStatus.mode === 'needs-extension' ? (
                  <Link
                    to="/extension"
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-bold text-white"
                  >
                    <Download className="size-3.5" /> Get Extension
                  </Link>
                ) : (
                  <Link
                    to="/app"
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/25"
                  >
                    <Download className="size-3.5" /> Get APK
                  </Link>
                )}
                <Link
                  to={`/watch/${moment.anime_id}?ep=${moment.episode}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  <Play className="size-3.5 fill-current" /> Watch Now
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Top controls (auto-hide after 3s) */}
        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent p-3.5 transition-opacity duration-300',
            showOverlay ? 'opacity-100' : 'opacity-0',
          )}
        >
          <div className="pointer-events-auto flex items-center gap-2">
            {Boolean(moment.is_nsfw) && (
              <span className="rounded-full bg-rose-500/85 px-2 py-0.5 text-[10px] font-bold text-white">
                18+ NSFW
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setAudio((a) => (a === 'sub' ? 'dub' : 'sub'))
                bumpControls()
              }}
              className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold uppercase text-white backdrop-blur hover:bg-black/80"
            >
              {audio}
            </button>
            <span className="rounded-full bg-black/50 px-2 py-1 text-[10px] font-semibold text-white/75 backdrop-blur">
              {moment.server_id}
            </span>
          </div>
          {serverStatus.mode === 'web' && (
            <button
              type="button"
              onClick={() => {
                onToggleMute()
                bumpControls()
              }}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="pointer-events-auto grid size-8 place-items-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/80"
            >
              {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
          )}
        </div>

        {/* Bottom overlay: Media Card + Author + Actions + Seek Bar (auto-hide after 3s) */}
        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent p-4 pt-12 transition-opacity duration-300',
            showOverlay ? 'opacity-100' : 'opacity-0',
          )}
        >
          <div className="flex items-end justify-between gap-3">
            <div className={cn('min-w-0 flex-1 space-y-2 text-white', showOverlay ? 'pointer-events-auto' : 'pointer-events-none')}>
              <Link
                to={`/u/${encodeURIComponent(moment.uname || moment.uid)}`}
                className="inline-flex items-center gap-2"
              >
                <Avatar src={moment.avatar} frame={moment.frame} name={author} size={28} />
                <span className="flex items-center gap-1 text-xs font-bold">
                  <span className="truncate">{author}</span>
                  {Boolean(moment.verified) && <BadgeCheck className="size-3.5 text-sky-400" />}
                </span>
                <span className="text-[11px] text-white/60">· {ago(moment.ts)}</span>
              </Link>
              {moment.caption && <p className="text-sm leading-snug text-white/95">{moment.caption}</p>}

              {/* Media Card */}
              <Link
                to={`/watch/${moment.anime_id}?ep=${moment.episode}`}
                className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-black/65 p-2 backdrop-blur-md transition hover:border-accent"
              >
                {moment.anime_cover ? (
                  <img
                    src={moment.anime_cover}
                    alt={moment.anime_title}
                    className="h-11 w-8 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="grid h-11 w-8 shrink-0 place-items-center rounded-lg bg-white/10">
                    <Film className="size-4 text-white/70" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">{moment.anime_title}</p>
                  <p className="mt-0.5 text-[10.5px] font-medium text-white/70">
                    Episode {moment.episode} · {audio.toUpperCase()} · {moment.server_id}
                  </p>
                </div>
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-white">
                  <Play className="size-3.5 fill-current" />
                </span>
              </Link>
            </div>

            <div className={cn('flex flex-col items-center gap-3 text-white', showOverlay ? 'pointer-events-auto' : 'pointer-events-none')}>
              <button
                type="button"
                onClick={() => onLike(moment)}
                className="flex flex-col items-center gap-0.5 text-xs font-semibold"
              >
                <Heart className={cn('size-6', liked && 'fill-rose-500 text-rose-500')} />
                <span className="tabular-nums">{moment.score}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCommentsOpen(true)
                  bumpControls()
                }}
                aria-label="Comments"
                className="flex flex-col items-center gap-0.5 text-xs font-semibold"
              >
                <MessageCircle className="size-6" />
                <span className="text-[10px]">Chat</span>
              </button>
              <div className="flex flex-col items-center gap-0.5 text-[11px] text-white/75">
                <Eye className="size-5" />
                <span className="tabular-nums">{moment.views}</span>
              </div>
              {mine ? (
                <button
                  type="button"
                  onClick={() => onDelete(moment.id)}
                  aria-label="Delete moment"
                  className="text-white/75 hover:text-rose-400"
                >
                  <Trash2 className="size-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  aria-label="Report moment"
                  className="text-white/75 hover:text-rose-400"
                >
                  <Flag className="size-5" />
                </button>
              )}
            </div>
          </div>

          {serverStatus.mode === 'web' && (
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={progress}
              onChange={(e) => {
                const frac = Number(e.target.value)
                setProgress(frac)
                if (videoRef.current) videoRef.current.currentTime = startSec + frac * clipLen
                bumpControls()
              }}
              className={cn(
                'mt-3 h-1 w-full cursor-pointer accent-accent',
                showOverlay ? 'pointer-events-auto' : 'pointer-events-none',
              )}
            />
          )}
        </div>
      </div>

      {/* Reels-style Up / Down arrows on desktop */}
      <div
        className={cn(
          'ml-3 hidden flex-col gap-2 transition-opacity duration-300 sm:flex',
          showOverlay ? 'opacity-100' : 'opacity-40 hover:opacity-100',
        )}
      >
        <button
          type="button"
          disabled={!hasPrev}
          onClick={onPrev}
          aria-label="Previous moment"
          className="grid size-10 place-items-center rounded-full border border-border/60 bg-card text-foreground shadow transition hover:border-accent disabled:opacity-30"
        >
          <ChevronUp className="size-5" />
        </button>
        <button
          type="button"
          disabled={!hasNext}
          onClick={onNext}
          aria-label="Next moment"
          className="grid size-10 place-items-center rounded-full border border-border/60 bg-card text-foreground shadow transition hover:border-accent disabled:opacity-30"
        >
          <ChevronDown className="size-5" />
        </button>
      </div>

      <Dialog open={commentsOpen} onOpenChange={setCommentsOpen}>
        <DialogContent className="max-h-[82dvh] overflow-y-auto sm:max-w-lg">
          <DialogTitle className="px-5 pt-5 text-base font-bold">
            Moment Comments · {moment.anime_title}
          </DialogTitle>
          <div className="px-5 pb-5 pt-2">
            <CommentsSection
              targetId={`moment:${moment.id}`}
              targetType="hub"
              targetTitle={moment.anime_title}
              inlineExpandable
              alwaysOpen
              borderless
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogTitle className="px-5 pt-5 text-base font-bold">Report moment</DialogTitle>
          <div className="space-y-2 px-5 pb-5 pt-3">
            {['Unmarked NSFW', 'Spam', 'Broken Stream'].map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => {
                  setReportOpen(false)
                  onReport(moment.id, reason)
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
  )
}

let cachedMoments: { moments: HubMoment[]; myVotes: Record<string, number>; uid: string | null } | null = null

export function MomentsFeed({ onNeedAuth }: { onNeedAuth: () => void }) {
  const { user } = useAuth()
  const uid = user?.id ?? null
  const [moments, setMoments] = useState<HubMoment[]>(() => (cachedMoments?.uid === uid ? cachedMoments.moments : []))
  const [myVotes, setMyVotes] = useState<Record<string, number>>(() => (cachedMoments?.uid === uid ? cachedMoments.myVotes : {}))
  const [loading, setLoading] = useState(() => !(cachedMoments && cachedMoments.uid === uid && cachedMoments.moments.length > 0))
  const [activeId, setActiveId] = useState<number | null>(() => (cachedMoments?.uid === uid ? cachedMoments.moments[0]?.id ?? null : null))
  const [muted, setMuted] = useState(false)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const viewedRef = useRef<Set<number>>(new Set())
  const cardElsRef = useRef<Map<number, HTMLElement>>(new Map())

  const load = useCallback(async (force = false) => {
    if (!force && cachedMoments && cachedMoments.uid === uid && cachedMoments.moments.length > 0) {
      setMoments(cachedMoments.moments)
      setMyVotes(cachedMoments.myVotes)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await fetchHubMoments({ sort: 'hot', limit: 20, nsfw: canViewNsfw(user) })
      cachedMoments = { moments: res.moments, myVotes: res.myVotes, uid }
      setMoments(res.moments)
      setMyVotes(res.myVotes)
      if (res.moments[0]) setActiveId(res.moments[0].id)
    } finally {
      setLoading(false)
    }
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void load(false)
    const onNsfw = () => void load(true)
    window.addEventListener('zk:nsfw_changed', onNsfw)
    return () => window.removeEventListener('zk:nsfw_changed', onNsfw)
  }, [load])

  const scrollToIndex = useCallback((idx: number) => {
    const target = moments[idx]
    if (!target) return
    const el = cardElsRef.current.get(target.id)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [moments])

  // Keyboard ArrowUp / ArrowDown Reels navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const curIdx = moments.findIndex((m) => m.id === activeId)
      if (curIdx < 0) return
      if (e.key === 'ArrowDown' && curIdx < moments.length - 1) {
        e.preventDefault()
        scrollToIndex(curIdx + 1)
      } else if (e.key === 'ArrowUp' && curIdx > 0) {
        e.preventDefault()
        scrollToIndex(curIdx - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moments, activeId, scrollToIndex])

  const observe = useCallback((el: HTMLElement | null, id: number) => {
    if (!el) {
      cardElsRef.current.delete(id)
      return
    }
    cardElsRef.current.set(id, el)
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        setActiveId(id)
        if (!viewedRef.current.has(id)) {
          viewedRef.current.add(id)
          void recordMomentViews([id])
        }
      },
      { threshold: 0.65 },
    )
    io.observe(el)
  }, [])

  const onLike = async (m: HubMoment) => {
    if (!user) return void onNeedAuth()
    const key = String(m.id)
    const next: 0 | 1 = (myVotes[key] ?? 0) === 1 ? 0 : 1
    setMyVotes((v) => ({ ...v, [key]: next }))
    setMoments((list) => list.map((x) => (x.id === m.id ? { ...x, score: Math.max(0, x.score + (next === 1 ? 1 : -1)) } : x)))
    const score = await voteHubMoment(m.id, next)
    if (score !== null) {
      setMoments((list) => list.map((x) => (x.id === m.id ? { ...x, score } : x)))
    }
  }

  const onDelete = async (id: number) => {
    if (await deleteHubMoment(id)) {
      setMoments((l) => l.filter((m) => m.id !== id))
      toast('Moment deleted')
    }
  }

  const onReport = async (id: number, reason: string) => {
    if (!user) return void onNeedAuth()
    if (await reportHubTarget('moment', id, reason)) {
      setMoments((l) => l.filter((m) => m.id !== id))
      toast('Report submitted')
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="size-7 animate-spin text-muted" />
      </div>
    )
  }

  if (!moments.length) {
    return (
      <div className="px-6 py-20 text-center">
        <Film className="mx-auto size-10 text-muted" />
        <p className="mt-3 font-display text-lg font-bold">No anime moments yet</p>
        <p className="mx-auto mt-1 max-w-xs text-xs text-muted">
          Share 5–60s anime clips directly from the Zenkai player to feature them here.
        </p>
        <Button variant="ghost" size="sm" className="mt-4" onClick={() => void load(true)}>
          Refresh
        </Button>
      </div>
    )
  }

  return (
    <>
    <div className="snap-y snap-mandatory space-y-6 px-3 py-5">
      {moments.map((m, i) => (
        <MomentCard
          key={m.id}
          moment={m}
          liked={(myVotes[String(m.id)] ?? 0) === 1}
          mine={user?.id === m.uid}
          active={activeId === m.id}
          muted={muted}
          hasPrev={i > 0}
          hasNext={i < moments.length - 1}
          onPrev={() => scrollToIndex(i - 1)}
          onNext={() => scrollToIndex(i + 1)}
          onToggleMute={() => setMuted((v) => !v)}
          onLike={onLike}
          onDelete={(id) => setDeleteId(id)}
          onReport={onReport}
          observe={observe}
        />
      ))}
    </div>
    <ConfirmDialog
      open={deleteId !== null}
      onOpenChange={(v) => { if (!v) setDeleteId(null) }}
      title="Delete moment?"
      description="This removes your anime moment from Zenkai Hub permanently."
      confirmLabel="Delete"
      danger
      onConfirm={() => {
        if (deleteId !== null) void onDelete(deleteId)
      }}
    />
    </>
  )
}
