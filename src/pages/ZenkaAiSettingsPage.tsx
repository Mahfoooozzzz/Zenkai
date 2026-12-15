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
          purpose: r.purpose || 'Anime & chill companion',
          replyStyle: r.reply_style || 'casual_natural',
          charm: Number(r.charm ?? 70),
          attraction: Number(r.attraction ?? 40),
          affection: Number(r.affection ?? 65),
          humor: Number(r.humor ?? 65),
          sarcasm: Number(r.sarcasm ?? 35),
          independence: Number(r.independence ?? 70),
          emotionalIntelligence: Number(r.emotional_intelligence ?? 75),
          initiative: Number(r.initiative ?? 60),
          roleplayIntensity: Number(r.roleplay_intensity ?? 30),
          roleplayActions: r.roleplay_actions !== false,
          customPrompt: r.custom_prompt || '',
          memories: Array.isArray(r.memories) ? r.memories : [],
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
          purpose: settings.purpose.trim() || 'Anime & chill companion',
          reply_style: settings.replyStyle,
          charm: settings.charm,
          attraction: settings.attraction,
          affection: settings.affection,
          humor: settings.humor,
          sarcasm: settings.sarcasm,
          independence: settings.independence,
          emotional_intelligence: settings.emotionalIntelligence,
          initiative: settings.initiative,
          roleplay_intensity: settings.roleplayIntensity,
          roleplay_actions: settings.roleplayIntensity >= 25,
          custom_prompt: settings.customPrompt.trim(),
          memories: settings.memories || [],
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

      {/* Quick Companion Templates */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-foreground">Companion Character</label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSettings({ ...DEFAULT_AI_SETTINGS, avatarUrl: settings.avatarUrl, bannerUrl: settings.bannerUrl })}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
              settings.aiName === 'Haru' ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground',
            )}
          >
            Haru (Calm Buddy)
          </button>
          <button
            type="button"
            onClick={() =>
              setSettings({
                ...settings,
                aiName: 'Mira',
                gender: 'female',
                personalityPreset: 'playful_tease',
                purpose: 'Anime, tech, games & midnight talks',
                replyStyle: 'witty_banter',
                charm: 75,
                attraction: 35,
                affection: 70,
                humor: 80,
                sarcasm: 65,
                independence: 85,
                emotionalIntelligence: 85,
                initiative: 75,
                roleplayIntensity: 45,
                customPrompt:
                  'A witty, emotionally intelligent anime-loving companion. Playfully teases the user, remembers meaningful conversations, has her own opinions instead of blindly agreeing, and knows when to be serious.',
              })
            }
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
              settings.aiName === 'Mira' ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground',
            )}
          >
            Mira (Witty & Independent)
          </button>
          <button
            type="button"
            onClick={() =>
              setSettings({
                ...settings,
                aiName: '',
                purpose: '',
                customPrompt: '',
              })
            }
            className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground hover:border-foreground/40"
          >
            + Custom Friend
          </button>
        </div>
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

      {/* What do you want them for */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-foreground">What do you want them for?</label>
        <div className="flex flex-wrap gap-1.5">
          {[
            'Anime & chill companion',
            'Midnight talks & deep convos',
            'Witty banter & roasts',
            'Gaming, tech & anime buddy',
            'Comfort & emotional support',
          ].map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setSettings({ ...settings, purpose: opt })}
              className={cn(
                'rounded-full border px-3 py-1 text-[11px] font-medium transition',
                settings.purpose === opt ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-muted',
              )}
            >
              {opt}
            </button>
          ))}
        </div>
        <input
          value={settings.purpose}
          onChange={(e) => setSettings({ ...settings, purpose: e.target.value.slice(0, 120) })}
          placeholder="Or write your own (e.g. Study & anime buddy)"
          className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-foreground/50 focus:outline-none"
        />
      </div>

      {/* How should they reply */}
      <div className="space-y-2">
        <label className="text-xs font-bold text-foreground">How should they reply?</label>
        <div className="flex flex-wrap gap-2">
          {[
            ['casual_natural', 'Casual & Natural'],
            ['witty_banter', 'Witty & Teasing'],
            ['warm_caring', 'Warm & Supportive'],
            ['immersive_rp', 'Immersive Roleplay'],
            ['direct_real', 'Direct & Real'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSettings({ ...settings, replyStyle: key })}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
                settings.replyStyle === key ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground',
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
          ['Humor', 'humor'],
          ['Sarcasm', 'sarcasm'],
          ['Independence (Has own opinions)', 'independence'],
          ['Emotional Intelligence', 'emotionalIntelligence'],
          ['Initiative', 'initiative'],
          ['Roleplay Intensity', 'roleplayIntensity'],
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

      {/* Custom Prompt */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-foreground">Custom Backstory / Behavior</label>
        <textarea
          rows={3}
          value={settings.customPrompt}
          onChange={(e) => setSettings({ ...settings, customPrompt: e.target.value.slice(0, 500) })}
          placeholder="e.g. Childhood friend who loves late-night anime marathons..."
          className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-foreground/50 focus:outline-none"
        />
      </div>

      {/* Persistent Memories */}
      {(settings.memories?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <label className="text-xs font-bold text-foreground">Remembered About You</label>
          <div className="space-y-1.5">
            {settings.memories!.map((mem, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground">
                <span className="min-w-0 flex-1">{mem}</span>
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      memories: (settings.memories || []).filter((_, i) => i !== idx),
                    })
                  }
                  className="shrink-0 text-[11px] text-muted hover:text-foreground"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  )
}
