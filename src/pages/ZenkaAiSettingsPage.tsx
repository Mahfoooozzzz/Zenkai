import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Camera, Image as ImageIcon, Sparkles } from 'lucide-react'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { DEFAULT_AI_SETTINGS, type WebAiSettings } from './ZenkaAiPage'
import { cn } from '../lib/utils'

const WORKER_BASE = (
  (import.meta.env.VITE_CHAT_WS_URL as string | undefined) ||
  'https://zenkai-chat-worker.alammahfooz9276.workers.dev'
)
  .replace(/\/+$/, '')
  .replace(/^wss:/, 'https:')
  .replace(/^ws:/, 'http:')

const SETTINGS_CACHE_KEY = 'zk_ai_settings_v1'

export default function ZenkaAiSettingsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [settings, setSettings] = useState<WebAiSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_CACHE_KEY)
      return raw ? { ...DEFAULT_AI_SETTINGS, ...JSON.parse(raw) } : DEFAULT_AI_SETTINGS
    } catch {
      return DEFAULT_AI_SETTINGS
    }
  })
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<'avatar' | 'banner' | null>(null)

  useEffect(() => {
    if (!user) return
    void supabase
      .from('user_ai_settings')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }: { data: any }) => {
        if (!data) return
        const r = data as any
        setSettings({
          aiName: r.ai_name || 'Haru',
          gender: r.gender || 'male',
          personalityPreset: r.personality_preset || 'calm_companion',
          charm: Number(r.charm ?? 70),
          attraction: Number(r.attraction ?? 40),
          affection: Number(r.affection ?? 65),
          roleplayActions: r.roleplay_actions !== false,
          customPrompt: r.custom_prompt || '',
          avatarUrl: r.avatar_url ?? null,
          bannerUrl: r.banner_url ?? null,
        })
      })
  }, [user?.id])

  const uploadFile = async (file: File, kind: 'avatar' | 'banner') => {
    if (!user) {
      toast('Sign in to upload AI images', 'error')
      return
    }
    const { data: sess } = await supabase.auth.getSession()
    const token = sess.session?.access_token
    if (!token) {
      toast('Session expired', 'error')
      return
    }
    setUploading(kind)
    try {
      const res = await fetch(`${WORKER_BASE}/api/hub/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'image/jpeg',
        },
        body: file,
      })
      const data = (await res.json().catch(() => ({}))) as any
      if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed')
      setSettings((prev) => (kind === 'banner' ? { ...prev, bannerUrl: data.url } : { ...prev, avatarUrl: data.url }))
      toast(kind === 'banner' ? 'Banner uploaded' : 'Avatar uploaded')
    } catch (e: any) {
      toast(e?.message || 'Upload failed', 'error')
    } finally {
      setUploading(null)
    }
  }

  const handleSave = async () => {
    try { localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings)) } catch {}
    if (!user) {
      toast('Saved locally')
      navigate(-1)
      return
    }
    setSaving(true)
    try {
      const { error } = await supabase.from('user_ai_settings').upsert(
        {
          user_id: user.id,
          ai_name: settings.aiName.trim() || 'Haru',
          gender: settings.gender,
          personality_preset: settings.personalityPreset,
          charm: settings.charm,
          attraction: settings.attraction,
          affection: settings.affection,
          roleplay_actions: settings.roleplayActions,
          custom_prompt: settings.customPrompt.trim(),
          avatar_url: settings.avatarUrl || null,
          banner_url: settings.bannerUrl || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      if (error) throw new Error(error.message)
      toast('AI companion saved')
      navigate(-1)
    } catch (e: any) {
      toast(e?.message || 'Failed to save AI settings', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 pb-28 pt-6 sm:px-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="grid size-9 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-card-2"
          >
            <ArrowLeft className="size-4" />
          </button>
          <h1 className="text-lg font-bold text-foreground">AI Companion Settings</h1>
        </div>
        <button
          type="button"
          disabled={saving || uploading !== null}
          onClick={() => void handleSave()}
          className="rounded-full bg-foreground px-5 py-2 text-xs font-bold text-background disabled:opacity-50"
        >
          {saving ? '...' : 'Save'}
        </button>
      </div>

      {/* Live Banner + Avatar Preview */}
      <div className="relative h-40 overflow-hidden rounded-2xl border border-border bg-card">
        {settings.bannerUrl && (
          <img src={settings.bannerUrl} alt="Banner" className="h-full w-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black/85" />
        <div className="absolute bottom-3.5 left-4 flex items-center gap-3">
          <div className="grid size-14 place-items-center overflow-hidden rounded-full border border-white/60 bg-zinc-900">
            {settings.avatarUrl ? (
              <img src={settings.avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
            ) : (
              <Sparkles className="size-6 text-white" />
            )}
          </div>
          <div>
            <p className="text-base font-bold text-white">{settings.aiName || 'Haru'}</p>
            <p className="text-xs text-zinc-300 capitalize">
              {settings.gender} · {settings.personalityPreset.replace(/_/g, ' ')}
            </p>
          </div>
        </div>
      </div>

      {/* Upload Avatar & Banner */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card py-2.5 text-xs font-semibold text-foreground hover:bg-card-2">
          <Camera className="size-4" />
          <span>{uploading === 'avatar' ? 'Uploading...' : 'Upload Avatar'}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploading !== null}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void uploadFile(f, 'avatar')
            }}
          />
        </label>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card py-2.5 text-xs font-semibold text-foreground hover:bg-card-2">
          <ImageIcon className="size-4" />
          <span>{uploading === 'banner' ? 'Uploading...' : 'Upload Banner'}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploading !== null}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void uploadFile(f, 'banner')
            }}
          />
        </label>
      </div>

      {/* Name */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-foreground">Companion Name</label>
        <input
          type="text"
          value={settings.aiName}
          onChange={(e) => setSettings({ ...settings, aiName: e.target.value.slice(0, 40) })}
          className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-foreground/50 focus:outline-none"
        />
      </div>

      {/* Gender */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-foreground">Gender</label>
        <div className="flex gap-2">
          {(['male', 'female', 'neutral'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setSettings({ ...settings, gender: g })}
              className={cn(
                'rounded-full border px-4 py-1.5 text-xs font-bold capitalize transition',
                settings.gender === g
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-card text-foreground',
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Personality */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-foreground">Personality Style</label>
        <div className="flex flex-wrap gap-2">
          {[
            ['calm_companion', 'Calm Companion'],
            ['sweet_caring', 'Sweet & Caring'],
            ['playful_tease', 'Playful Tease'],
            ['tsundere', 'Tsundere'],
            ['wise_mentor', 'Wise Mentor'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSettings({ ...settings, personalityPreset: key })}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
                settings.personalityPreset === key
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-card text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Sliders */}
      {(
        [
          ['Charm', 'charm'],
          ['Attraction', 'attraction'],
          ['Affection', 'affection'],
        ] as const
      ).map(([label, key]) => (
        <div key={key} className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="font-bold text-foreground">{label}</span>
            <span className="font-semibold text-muted">{settings[key]}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings[key]}
            onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) })}
            className="w-full accent-foreground"
          />
        </div>
      ))}

      {/* Roleplay toggle */}
      <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-border bg-card px-4 py-3">
        <div>
          <p className="text-sm font-bold text-foreground">Chai-Style *Actions* & Roleplay</p>
          <p className="text-xs text-muted">Blend expressive *actions* with dialogue like Chai bots</p>
        </div>
        <input
          type="checkbox"
          checked={settings.roleplayActions}
          onChange={(e) => setSettings({ ...settings, roleplayActions: e.target.checked })}
          className="size-4 accent-foreground"
        />
      </label>

      {/* Custom Prompt */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-foreground">Custom Backstory / Notes</label>
        <textarea
          rows={3}
          value={settings.customPrompt}
          onChange={(e) => setSettings({ ...settings, customPrompt: e.target.value.slice(0, 500) })}
          placeholder="e.g. Childhood friend who loves late-night anime marathons..."
          className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-foreground/50 focus:outline-none"
        />
      </div>
    </main>
  )
}
