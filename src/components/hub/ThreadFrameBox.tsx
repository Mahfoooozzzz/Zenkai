import { useEffect, useState, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

const MEDIA_BASE = 'https://zenkai-chat-worker.alammahfooz9276.workers.dev/media/thread-themes'

interface RemoteThemeSpec {
  id: string
  background?: string
  overlay?: string
  accent?: string
}

let cachedThemes: Record<string, RemoteThemeSpec> | null = null
let themesPromise: Promise<Record<string, RemoteThemeSpec>> | null = null

async function loadThemes(): Promise<Record<string, RemoteThemeSpec>> {
  if (cachedThemes) return cachedThemes
  if (!themesPromise) {
    themesPromise = fetch(`${MEDIA_BASE}/themes.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const map: Record<string, RemoteThemeSpec> = {}
        const arr = Array.isArray(data) ? data : Array.isArray(data?.themes) ? data.themes : []
        for (const t of arr) {
          if (t?.id) map[String(t.id)] = t
        }
        cachedThemes = map
        return map
      })
      .catch(() => ({}))
  }
  return themesPromise
}

const FALLBACK_STYLES: Record<string, { border: string; glow: string }> = {
  'tf_obsidian_edge': { border: 'border-zinc-700', glow: 'from-zinc-900/60 to-transparent' },
  'tf_silver_edge': { border: 'border-zinc-400/60', glow: 'from-zinc-400/10 to-transparent' },
  'tf_crimson_sigil': { border: 'border-rose-500/50', glow: 'from-rose-950/35 to-transparent' },
  'tf_sakura_petal': { border: 'border-pink-400/50', glow: 'from-pink-950/30 to-transparent' },
  'tf_sovereign_gilt': { border: 'border-amber-400/60', glow: 'from-amber-950/35 to-transparent' },
  'tf_celestial_halo': { border: 'border-sky-400/55', glow: 'from-sky-950/35 to-transparent' },
  'tf_void_monolith': { border: 'border-violet-500/50', glow: 'from-violet-950/35 to-transparent' },
  'royal-sovereign': { border: 'border-amber-500/60', glow: 'from-amber-950/40 to-transparent' },
  'sakura-moon': { border: 'border-pink-400/55', glow: 'from-pink-950/35 to-transparent' },
  'winter-frost': { border: 'border-sky-300/55', glow: 'from-sky-950/35 to-transparent' },
  'crimson-christmas': { border: 'border-red-500/60', glow: 'from-red-950/40 to-transparent' },
  'blood-moon': { border: 'border-red-600/60', glow: 'from-red-950/45 to-transparent' },
  'violet-nebula': { border: 'border-purple-400/55', glow: 'from-purple-950/35 to-transparent' },
  'deep-tide': { border: 'border-cyan-400/55', glow: 'from-cyan-950/35 to-transparent' },
  'firefly-grove': { border: 'border-emerald-400/55', glow: 'from-emerald-950/35 to-transparent' },
  'golden-dragon': { border: 'border-amber-400/65', glow: 'from-amber-950/45 to-transparent' },
  'celestial-astra': { border: 'border-indigo-400/60', glow: 'from-indigo-950/40 to-transparent' },
  'zenkai-cyber': { border: 'border-cyan-400/60', glow: 'from-cyan-950/40 to-transparent' },
}

export function ThreadFrameBox({
  decorationId,
  className,
  children,
}: {
  decorationId?: string | null
  className?: string
  children: ReactNode
}) {
  const cleanId = decorationId && decorationId !== 'none' && decorationId !== 'default' ? decorationId : null
  const [themes, setThemes] = useState<Record<string, RemoteThemeSpec> | null>(cachedThemes)

  useEffect(() => {
    if (!cleanId || themes) return
    void loadThemes().then(setThemes)
  }, [cleanId, themes])

  if (!cleanId) {
    return <div className={className}>{children}</div>
  }

  const remote = themes?.[cleanId]
  const bgUrl = remote?.background ? `${MEDIA_BASE}/${remote.background}` : `${MEDIA_BASE}/${cleanId}-bg.webp`
  const overlayUrl = remote?.overlay ? `${MEDIA_BASE}/${remote.overlay}` : `${MEDIA_BASE}/${cleanId}-overlay.webp`
  const fallback = FALLBACK_STYLES[cleanId] ?? { border: 'border-white/25', glow: 'from-white/[0.06] to-transparent' }

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border bg-[#0c0c10]',
        fallback.border,
        className,
      )}
    >
      <div className={cn('pointer-events-none absolute inset-0 bg-gradient-to-br', fallback.glow)} />
      {!cleanId.startsWith('tf_') && (
        <>
          <img
            src={bgUrl}
            alt=""
            aria-hidden="true"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <img
            src={overlayUrl}
            alt=""
            aria-hidden="true"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-75"
          />
        </>
      )}
      <div className="pointer-events-none absolute inset-0 bg-black/35" />
      <div className="relative z-10">{children}</div>
    </div>
  )
}
