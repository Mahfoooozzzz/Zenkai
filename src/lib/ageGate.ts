import type { User } from '@supabase/supabase-js'

const NSFW_KEY = 'zk:nsfw_enabled'

export function isUserAdult(user: User | null | undefined): boolean {
  const raw = user?.user_metadata?.birth_year
  const y = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(y) || y < 1900) return false
  return new Date().getFullYear() - y >= 18
}

export function getNsfwPref(): boolean {
  try {
    return localStorage.getItem(NSFW_KEY) === '1'
  } catch {
    return false
  }
}

export function setNsfwPref(enabled: boolean): void {
  try {
    localStorage.setItem(NSFW_KEY, enabled ? '1' : '0')
    window.dispatchEvent(new CustomEvent('zk:nsfw_changed', { detail: enabled }))
  } catch {}
}

export function canViewNsfw(user: User | null | undefined): boolean {
  return isUserAdult(user) && getNsfwPref()
}
