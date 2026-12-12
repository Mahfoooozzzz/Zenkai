import { useEffect, useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { searchHubUsers, type HubUserSearchResult } from '../lib/hub'
import { Avatar } from './Avatar'

const MENTION_QUERY_RE = /(?:^|\s)@([A-Za-z0-9_]{3,})$/

export function applyMentionPick(currentText: string, username: string): string {
  const m = currentText.match(MENTION_QUERY_RE)
  if (!m) return `${currentText}${currentText && !currentText.endsWith(' ') ? ' ' : ''}@${username} `
  const token = `@${m[1]}`
  const idx = currentText.lastIndexOf(token)
  if (idx < 0) return `${currentText} @${username} `
  return `${currentText.slice(0, idx)}@${username} `
}

export function MentionSuggest({
  text,
  onPick,
}: {
  text: string
  onPick: (username: string) => void
}) {
  const match = text.match(MENTION_QUERY_RE)
  const query = match ? match[1] : ''
  const [results, setResults] = useState<HubUserSearchResult[]>([])

  useEffect(() => {
    if (query.length < 3) {
      setResults([])
      return
    }
    let alive = true
    const t = window.setTimeout(() => {
      void searchHubUsers(query).then((res) => {
        if (alive) setResults(res)
      })
    }, 180)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [query])

  if (query.length < 3 || results.length === 0) return null

  return (
    <div className="mb-2 max-h-48 overflow-y-auto rounded-2xl border border-border bg-[#0D0E13] p-1.5 shadow-xl">
      {results.map((u) => {
        const name = u.display_name || u.username
        return (
          <button
            key={u.id}
            type="button"
            onClick={() => {
              setResults([])
              onPick(u.username)
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-foreground/[0.07]"
          >
            <Avatar src={u.avatar_url ?? null} name={name} size={26} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span className="truncate text-xs font-bold text-foreground">{name}</span>
                {u.is_verified && <BadgeCheck className="size-3 shrink-0 text-sky-400" />}
              </div>
              <p className="truncate text-[10.5px] text-muted">@{u.username}</p>
            </div>
          </button>
        )
      })}
    </div>
  )
}
