import { useEffect, useRef, useState } from 'react'

const seen = (k: string, s: Storage = localStorage) => { try { return !!s.getItem(k) } catch { return false } }
const mark = (k: string, s: Storage = localStorage) => { try { s.setItem(k, '1') } catch {} }
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Black & white Zenkai logo splash on session start, then a one-time "no more ads" popup. */
export function Intro() {
  const [stage, setStage] = useState<'video' | 'splash' | 'popup' | 'done'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/games')) return 'done'
    if (!reduced() && !seen('zk_intro_seen')) return 'video'
    if (!reduced() && !seen('zk_splash', sessionStorage)) return 'splash'
    return seen('zk_noads_seen') ? 'done' : 'popup'
  })
  const video = useRef<HTMLVideoElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  const finish = () => {
    mark('zk_intro_seen')
    mark('zk_splash', sessionStorage)
    setStage(seen('zk_noads_seen') ? 'done' : 'popup')
  }

  useEffect(() => {
    if (stage === 'popup') {
      try {
        if (dialog.current && !dialog.current.open) dialog.current.showModal()
      } catch {}
    }
    const v = video.current
    v?.play().catch(() => { v.muted = true; v.play().catch(finish) })
    if (stage === 'done' || stage === 'popup') return
    const t = setTimeout(finish, stage === 'video' ? 11000 : 2200)
    return () => clearTimeout(t)
  }, [stage])

  if (stage === 'done') return null
  if (stage === 'popup') {
    return (
      <dialog ref={dialog} className="zk-pop" aria-labelledby="zk-pop-title" onClose={() => { mark('zk_noads_seen'); setStage('done') }}>
        <h2 id="zk-pop-title" className="text-2xl font-extrabold">No more ads</h2>
        <p className="mt-2 text-muted">Zenkai on the web no longer shows ads.</p>
        <form method="dialog"><button className="mt-5 h-12 w-full rounded-full bg-foreground font-bold text-background">Yay!</button></form>
      </dialog>
    )
  }
  return (
    <div className="zk-intro">
      {stage === 'video' ? (
        <video ref={video} src="/intro.mp4" playsInline preload="auto" onEnded={finish} onError={finish} className="h-full w-full object-contain" />
      ) : (
        <svg viewBox="180 320 660 390" className="w-3/5 max-w-sm" aria-label="Zenkai">
          <path pathLength={1} fill="#f0f0f0" d="M411 340H716L336 637H638L747 565L636 684H205L590 387H410L315 450Z" />
          <path pathLength={1} fill="#a3a3a3" d="M753 340H820L450 620H387Z" />
        </svg>
      )}
      <button type="button" onClick={finish} className="absolute bottom-6 right-4 rounded-full bg-white/15 px-5 py-2.5 text-sm font-semibold text-white">Skip</button>
    </div>
  )
}
