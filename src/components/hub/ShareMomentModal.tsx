import { useEffect, useRef, useState } from 'react'
import { Film, Loader2, Pause, Play, ShieldAlert, X } from 'lucide-react'
import { createHubMoment } from '../../lib/hub'
import { isUserAdult } from '../../lib/ageGate'
import { useAuth } from '../../context/AuthContext'
import { toast } from '../../lib/toast'

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${String(rem).padStart(2, '0')}`
}

export function ShareMomentBar({
  open,
  onClose,
  animeId,
  animeTitle,
  animeCover,
  episode,
  serverId,
  audio,
  videoEl,
}: {
  open: boolean
  onClose: () => void
  animeId: string
  animeTitle: string
  animeCover?: string | null
  episode: number
  serverId: string
  audio: 'sub' | 'dub'
  videoEl: HTMLVideoElement | null
}) {
  const { user, signInWithGoogle } = useAuth()
  const adult = isUserAdult(user)
  const rawDur = videoEl?.duration && Number.isFinite(videoEl.duration) ? videoEl.duration : 1440
  const maxDur = Math.max(60, Math.floor(rawDur))

  const [startSec, setStartSec] = useState(0)
  const [endSec, setEndSec] = useState(15)
  const [caption, setCaption] = useState('')
  const [isNsfw, setIsNsfw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [playheadSec, setPlayheadSec] = useState(0)
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef<'start' | 'end' | null>(null)

  useEffect(() => {
    if (!open) {
      setPreviewing(false)
      return
    }
    const cur = Math.max(0, Math.floor(videoEl?.currentTime || 0))
    const s = Math.max(0, cur - 10)
    const e = Math.min(maxDur, Math.max(s + 15, cur + 10))
    setStartSec(s)
    setEndSec(Math.min(s + 60, e))
    setPlayheadSec(s)
    setCaption('')
    setIsNsfw(false)
    setPreviewing(false)
  }, [open, maxDur, videoEl])

  // Loop CinePlayer between [startSec, endSec] when previewing
  useEffect(() => {
    if (!open || !videoEl) return
    const onTime = () => {
      setPlayheadSec(videoEl.currentTime)
      if (previewing && (videoEl.currentTime >= endSec || videoEl.currentTime < startSec - 0.5)) {
        videoEl.currentTime = startSec
        void videoEl.play().catch(() => {})
      }
    }
    videoEl.addEventListener('timeupdate', onTime)
    return () => videoEl.removeEventListener('timeupdate', onTime)
  }, [open, videoEl, previewing, startSec, endSec])

  if (!open) return null

  const clipLen = Math.round(endSec - startSec)
  const validRange = clipLen >= 5 && clipLen <= 60

  const secFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return 0
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    return Math.round(frac * maxDur)
  }

  const updateDrag = (clientX: number) => {
    const target = secFromClientX(clientX)
    if (draggingRef.current === 'start') {
      const nextS = Math.min(target, maxDur - 5)
      setStartSec(nextS)
      if (endSec < nextS + 5) setEndSec(Math.min(maxDur, nextS + 5))
      else if (endSec > nextS + 60) setEndSec(nextS + 60)
      if (videoEl) videoEl.currentTime = nextS
      setPlayheadSec(nextS)
    } else if (draggingRef.current === 'end') {
      const nextE = Math.max(startSec + 5, Math.min(target, Math.min(maxDur, startSec + 60)))
      setEndSec(nextE)
      if (videoEl) videoEl.currentTime = nextE
      setPlayheadSec(nextE)
    }
  }

  const togglePreview = () => {
    if (!videoEl) return
    if (previewing) {
      videoEl.pause()
      setPreviewing(false)
    } else {
      videoEl.currentTime = startSec
      void videoEl.play().catch(() => {})
      setPreviewing(true)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) {
      void signInWithGoogle()
      return
    }
    if (!validRange || busy) return
    setBusy(true)
    try {
      await createHubMoment({
        anime_id: animeId,
        anime_title: animeTitle,
        anime_cover: animeCover || null,
        episode,
        server_id: serverId,
        audio,
        start_ms: Math.floor(startSec * 1000),
        end_ms: Math.floor(endSec * 1000),
        caption: caption.trim(),
        is_nsfw: adult && isNsfw,
      })
      toast('Moment shared to Zenkai Hub!')
      onClose()
    } catch (err: any) {
      toast(err?.message || 'Failed to share moment', 'error')
    } finally {
      setBusy(false)
    }
  }

  const startPct = (startSec / maxDur) * 100
  const widthPct = Math.max(1.5, ((endSec - startSec) / maxDur) * 100)
  const playPct = Math.min(100, Math.max(0, (playheadSec / maxDur) * 100))

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="mt-3 rounded-2xl border border-border/80 bg-card/95 p-3.5 shadow-xl backdrop-blur-md space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground">
          <Film className="size-4 text-accent" />
          <span>Clip Moment · Ep {episode}</span>
          <span className={validRange ? 'text-accent' : 'text-rose-400'}>
            {fmtTime(startSec)} – {fmtTime(endSec)} ({clipLen}s)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePreview}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-foreground/10 px-3 text-[11px] font-bold text-foreground hover:bg-foreground/20"
          >
            {previewing ? <Pause className="size-3 fill-current" /> : <Play className="size-3 fill-current" />}
            {previewing ? 'Stop' : 'Preview Clip'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clip trimmer"
            className="grid size-7 place-items-center rounded-full text-muted hover:bg-foreground/10 hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Draggable CinePlayer Timeline Trimmer */}
      <div
        ref={trackRef}
        onPointerMove={(e) => { if (draggingRef.current) updateDrag(e.clientX) }}
        onPointerUp={() => { draggingRef.current = null }}
        onPointerCancel={() => { draggingRef.current = null }}
        className="relative h-10 select-none touch-none rounded-xl bg-background/80 border border-border/60 overflow-hidden"
      >
        {/* Selected range highlight */}
        <div
          style={{ left: `${startPct}%`, width: `${widthPct}%` }}
          className="absolute inset-y-0 bg-accent/25 border-y-2 border-accent"
        />
        {/* Live playhead */}
        <div
          style={{ left: `${playPct}%` }}
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90"
        />
        {/* Draggable Start handle */}
        <div
          role="slider"
          aria-label="Clip start"
          aria-valuenow={startSec}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            draggingRef.current = 'start'
            setPreviewing(false)
          }}
          style={{ left: `calc(${startPct}% - 8px)` }}
          className="absolute inset-y-0 z-10 flex w-4 cursor-ew-resize items-center justify-center rounded-l-md bg-accent text-white shadow"
        >
          <span className="h-4 w-0.5 rounded-full bg-white" />
        </div>
        {/* Draggable End handle */}
        <div
          role="slider"
          aria-label="Clip end"
          aria-valuenow={endSec}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            draggingRef.current = 'end'
            setPreviewing(false)
          }}
          style={{ left: `calc(${startPct + widthPct}% - 8px)` }}
          className="absolute inset-y-0 z-10 flex w-4 cursor-ew-resize items-center justify-center rounded-r-md bg-accent text-white shadow"
        >
          <span className="h-4 w-0.5 rounded-full bg-white" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value.slice(0, 300))}
          placeholder="Add a caption for this moment…"
          className="min-w-[180px] flex-1 rounded-xl border border-border/60 bg-background/70 px-3 py-2 text-xs text-foreground outline-none focus:border-accent"
        />
        {adult && (
          <button
            type="button"
            onClick={() => setIsNsfw((v) => !v)}
            className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition ${
              isNsfw ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40' : 'border border-border text-muted hover:text-foreground'
            }`}
          >
            <ShieldAlert className="size-3.5" />
            18+
          </button>
        )}
        <button
          type="submit"
          disabled={!validRange || busy}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          {busy ? 'Sharing…' : 'Share'}
        </button>
      </div>
    </form>
  )
}
