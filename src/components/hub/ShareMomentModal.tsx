import { useEffect, useState } from 'react'
import { Film, Loader2, ShieldAlert } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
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

export function ShareMomentModal({
  open,
  onOpenChange,
  animeId,
  animeTitle,
  animeCover,
  episode,
  serverId,
  audio,
  currentTimeSec,
  durationSec,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  animeId: string
  animeTitle: string
  animeCover?: string | null
  episode: number
  serverId: string
  audio: 'sub' | 'dub'
  currentTimeSec: number
  durationSec: number
}) {
  const { user, signInWithGoogle } = useAuth()
  const adult = isUserAdult(user)
  const maxDur = Math.max(60, Math.floor(durationSec || 1440))

  const [startSec, setStartSec] = useState(0)
  const [endSec, setEndSec] = useState(15)
  const [caption, setCaption] = useState('')
  const [isNsfw, setIsNsfw] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    const cur = Math.max(0, Math.floor(currentTimeSec || 0))
    const s = Math.max(0, cur - 10)
    const e = Math.min(maxDur, Math.max(s + 15, cur + 10))
    setStartSec(s)
    setEndSec(Math.min(s + 60, e))
    setCaption('')
    setIsNsfw(false)
  }, [open, currentTimeSec, maxDur])

  const clipLen = endSec - startSec
  const validRange = clipLen >= 5 && clipLen <= 60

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
      onOpenChange(false)
    } catch (err: any) {
      toast(err?.message || 'Failed to share moment', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle className="flex items-center gap-2 px-5 pt-5 text-base font-bold">
          <Film className="size-4 text-accent" />
          Share Anime Moment
        </DialogTitle>
        <form onSubmit={(e) => void submit(e)} className="space-y-4 px-5 pb-5 pt-3">
          <div className="rounded-xl border border-border/60 bg-background/60 px-3.5 py-2.5 text-xs">
            <p className="font-bold text-foreground">{animeTitle}</p>
            <p className="mt-0.5 text-muted">
              Episode {episode} · {serverId} · {audio.toUpperCase()}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-muted">Clip range (5s–60s)</span>
              <span className={validRange ? 'text-foreground' : 'text-rose-400'}>
                {fmtTime(startSec)} – {fmtTime(endSec)} ({clipLen}s)
              </span>
            </div>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[11px] text-muted">
                <span className="w-10">Start</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, maxDur - 5)}
                  value={startSec}
                  onChange={(e) => {
                    const s = Number(e.target.value)
                    setStartSec(s)
                    if (endSec < s + 5) setEndSec(Math.min(maxDur, s + 5))
                    else if (endSec > s + 60) setEndSec(s + 60)
                  }}
                  className="flex-1 accent-accent"
                />
              </label>
              <label className="flex items-center gap-2 text-[11px] text-muted">
                <span className="w-10">End</span>
                <input
                  type="range"
                  min={Math.min(maxDur, startSec + 5)}
                  max={Math.min(maxDur, startSec + 60)}
                  value={endSec}
                  onChange={(e) => setEndSec(Number(e.target.value))}
                  className="flex-1 accent-accent"
                />
              </label>
            </div>
          </div>

          <textarea
            rows={2}
            value={caption}
            onChange={(e) => setCaption(e.target.value.slice(0, 300))}
            placeholder="Add a caption for this moment…"
            className="w-full resize-none rounded-xl border border-border/60 bg-background/60 px-3.5 py-2.5 text-sm outline-none focus:border-accent"
          />

          <div className="flex items-center justify-between">
            {adult ? (
              <button
                type="button"
                onClick={() => setIsNsfw((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                  isNsfw ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40' : 'border border-border text-muted hover:text-foreground'
                }`}
              >
                <ShieldAlert className="size-3.5" />
                18+ NSFW
              </button>
            ) : (
              <span className="text-[11px] text-muted">Clip must be 5s–60s</span>
            )}

            <button
              type="submit"
              disabled={!validRange || busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              {busy ? 'Sharing…' : 'Share Moment'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
