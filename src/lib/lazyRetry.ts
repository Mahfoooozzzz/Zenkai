import { lazy, type ComponentType } from 'react'

const isChunkError = (e: unknown) => /dynamically imported|Importing a module script failed|ChunkLoadError|loading module|Failed to fetch/i.test(String((e as Error)?.message ?? e))

/** React.lazy that retries a failed chunk import (flaky network, stale deploy) before giving up, so a page switch never lands on an error screen for a one-off miss. */
export function lazyRetry<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    let lastErr: unknown
    for (let i = 0; i < 3; i++) {
      try {
        return await load()
      } catch (e) {
        lastErr = e
        if (!isChunkError(e)) throw e
        await new Promise((r) => setTimeout(r, 250 * (i + 1)))
      }
    }
    throw lastErr
  })
}
