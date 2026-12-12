import { useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { toast } from '../lib/toast'
import { setNsfwPref } from '../lib/ageGate'

const CURRENT_YEAR = new Date().getFullYear()

export function AgeGateModal() {
  const { user } = useAuth()
  const [year, setYear] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  if (!user || user.user_metadata?.birth_year || done) return null

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const y = Number(year.trim())
    if (!Number.isInteger(y) || y < 1920 || y > CURRENT_YEAR - 5) {
      toast('Please enter a valid birth year', 'error')
      return
    }
    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({
        data: { birth_year: y },
      })
      if (error) throw error
      if (CURRENT_YEAR - y < 18) {
        setNsfwPref(false)
      }
      setDone(true)
      toast('Age preference saved')
    } catch (err: any) {
      toast(err?.message || 'Could not save birth year', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/80 p-4 backdrop-blur-md">
      <form
        onSubmit={(e) => void save(e)}
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-2xl"
      >
        <div className="flex items-center gap-2.5 text-accent">
          <ShieldAlert className="size-5" />
          <h2 className="font-display text-lg font-bold text-foreground">Confirm your birth year</h2>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Zenkai uses your birth year to keep 18+ content and NSFW extensions locked for younger users.
        </p>
        <input
          type="number"
          min={1920}
          max={CURRENT_YEAR - 5}
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder="e.g. 2004"
          required
          className="mt-4 h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm font-semibold text-foreground outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={saving}
          className="mt-4 h-11 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Continue'}
        </button>
      </form>
    </div>
  )
}
