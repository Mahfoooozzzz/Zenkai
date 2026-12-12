import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Hls from 'hls.js'
import {
  BadgeCheck,
  Download,
  Eye,
  Film,
  Flag,
  Heart,
  Loader2,
  Play,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Avatar } from '../Avatar'
import { Button } from '../ui/button'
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
  onToggleMute: () => void
  onLike: (m: HubMoment) => void
  onDelete: (id: number) => void
  onReport: (id: number, reason: string) => void
  observe: (el: HTMLElement | null, id: number) => void
}) {
  const [audio, setAudio] = useState<'sub' | 'dub'>(moment.audio === 'dub' ? 'dub' : 'sub')
  const [streamUrl, setStreamUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(0)
  const [reportOpen, setReportOpen] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)

  const serverStatus = resolveWebMomentServer(moment.server_id)
  const startSec = moment.start_ms / 1000
  const endSec = moment.end_ms / 1000
  const clipLen = Math.max(1, endSec - startSec)
  const author = moment.dname || moment.uname || 'Otaku'

  useEffect(() => {
    if (!active || serverStatus.mode !== 'web') return
    let alive = true
    setLoading(true)
    setErr(null)
    void fetchStream({
      id: Number(moment.anime_id),
      ep: moment.episode,
      server: serverStatus.serverId,
      audio,
      title: moment.anime_title,
    })
      .then((res) => {
        if (!alive) return
        setStreamUrl(res.streamUrl)
      })
      .catch((e) => {
        if (!alive) return
        setErr(e instanceof Error ? e.message : 'Stream unavailable')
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
      if (!paused) void v.play().catch(() => {})
    }

    if (streamUrl.includes('.m3u8') && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true })
      hlsRef.current = hls
      hls.loadSource(streamUrl)
      hls.attachMedia(v)
      hls.on(Hls.Events.MANIFEST_PARSED, startPlayback)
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
    if (!v || !active) return
    if (paused) v.pause()
    else void v.play().catch(() => {})
  }, [paused, active])

  return (
    <article
      ref={(el) => observe(el, moment.id)}
      data-moment-id={moment.id}
      className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-border/60 bg-black shadow-2xl"
    >
      <div className="relative aspect-[9/14] w-full bg-black">
        {serverStatus.mode === 'web' ? (
          <>
            <video
              ref={videoRef}
              playsInline
              onClick={() => setPaused((p) => !p)}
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
            {loading && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/50">
                <Loader2 className="size-8 animate-spin text-white" />
              </div>
            )}
            {paused && !loading && (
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

        {/* Top controls */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent p-3.5">
          <div className="pointer-events-auto flex items-center gap-2">
            {Boolean(moment.is_nsfw) && (
              <span className="rounded-full bg-rose-500/85 px-2 py-0.5 text-[10px] font-bold text-white">
                18+ NSFW
              </span>
            )}
            <button
              type="button"
              onClick={() => setAudio((a) => (a === 'sub' ? 'dub' : 'sub'))}
              className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold uppercase text-white backdrop-blur hover:bg-black/80"
            >
              {audio}
            </button>
          </div>
          {serverStatus.mode === 'web' && (
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="pointer-events-auto grid size-8 place-items-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/80"
            >
              {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
          )}
        </div>

        {/* Bottom overlay info + actions */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4 pt-12">
          <div className="flex items-end justify-between gap-3">
            <div className="pointer-events-auto min-w-0 flex-1 space-y-1.5 text-white">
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
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Link
                  to={`/watch/${moment.anime_id}?ep=${moment.episode}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-bold text-white hover:opacity-90"
                >
                  <Play className="size-3 fill-current" />
                  Watch {moment.anime_title} · Ep {moment.episode}
                </Link>
              </div>
            </div>

            <div className="pointer-events-auto flex flex-col items-center gap-3 text-white">
              <button
                type="button"
                onClick={() => onLike(moment)}
                className="flex flex-col items-center gap-0.5 text-xs font-semibold"
              >
                <Heart className={cn('size-6', liked && 'fill-rose-500 text-rose-500')} />
                <span className="tabular-nums">{moment.score}</span>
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
              }}
              className="pointer-events-auto mt-3 h-1 w-full cursor-pointer accent-accent"
            />
          )}
        </div>
      </div>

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

export function MomentsFeed({ onNeedAuth }: { onNeedAuth: () => void }) {
  const { user } = useAuth()
  const [moments, setMoments] = useState<HubMoment[]>([])
  const [myVotes, setMyVotes] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [muted, setMuted] = useState(false)
  const viewedRef = useRef<Set<number>>(new Set())

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchHubMoments({ sort: 'hot', limit: 20, nsfw: canViewNsfw(user) })
      setMoments(res.moments)
      setMyVotes(res.myVotes)
      if (res.moments[0]) setActiveId(res.moments[0].id)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void load()
    const onNsfw = () => void load()
    window.addEventListener('zk:nsfw_changed', onNsfw)
    return () => window.removeEventListener('zk:nsfw_changed', onNsfw)
  }, [load])

  const observe = useCallback((el: HTMLElement | null, id: number) => {
    if (!el) return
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
          Share 5–60s anime clips directly from the Zenkai APK player to feature them here.
        </p>
        <Button variant="ghost" size="sm" className="mt-4" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6 px-3 py-5">
      {moments.map((m) => (
        <MomentCard
          key={m.id}
          moment={m}
          liked={(myVotes[String(m.id)] ?? 0) === 1}
          mine={user?.id === m.uid}
          active={activeId === m.id}
          muted={muted}
          onToggleMute={() => setMuted((v) => !v)}
          onLike={onLike}
          onDelete={onDelete}
          onReport={onReport}
          observe={observe}
        />
      ))}
    </div>
  )
}
