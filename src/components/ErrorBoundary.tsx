import { Component, type ReactNode } from 'react'
import { classify, ErrorScreen } from './ErrorScreen'

const isChunk = (msg: string) => msg.includes('dynamically imported module') || msg.includes('ChunkLoadError') || msg.includes('Importing a module script failed')

/**
 * Catches render crashes and failed lazy chunks so no page ever goes blank.
 * A page that crashes while switching routes is remounted once, silently, before any error screen is shown
 * (this is what a manual refresh was fixing). Resets when `resetKey` (the route) changes.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null; attempt: number }> {
  state = { error: null as Error | null, attempt: 0 }
  private retried = ''
  private pending = false
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    const msg = error?.message || ''
    if (isChunk(msg)) {
      try {
        const last = Number(sessionStorage.getItem('zk_chunk_reload') || 0)
        if (Date.now() - last > 10_000) {
          sessionStorage.setItem('zk_chunk_reload', String(Date.now()))
          window.location.reload()
          return
        }
      } catch {
        window.location.reload()
        return
      }
    }
    // First crash on this route: remount the page once instead of showing an error.
    const key = this.props.resetKey ?? ''
    if (this.retried !== key) {
      this.retried = key
      this.pending = true
      window.setTimeout(() => {
        this.pending = false
        this.setState((s) => ({ error: null, attempt: s.attempt + 1 }))
      }, 60)
    }
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey) {
      this.retried = ''
      this.pending = false
      if (this.state.error) this.setState({ error: null })
    }
  }
  render() {
    const e = this.state.error
    if (!e) return <div key={this.state.attempt} className="contents">{this.props.children}</div>
    // while the silent retry is pending, show nothing instead of flashing the error screen
    if (this.pending && !isChunk(e.message || '')) return null
    const kind = classify(e.message)
    return <ErrorScreen kind={kind === 'server' ? 'crash' : kind} message={import.meta.env.DEV ? e.message : undefined} onRetry={() => location.reload()} />
  }
}
