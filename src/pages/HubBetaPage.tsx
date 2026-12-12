import { ArrowRight, MessageSquare } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function HubBetaPage() {
  return (
    <main className="mx-auto flex min-h-[70dvh] w-full max-w-3xl items-center px-4 pb-28 pt-24 sm:px-6">
      <div className="relative w-full overflow-hidden rounded-3xl border border-border bg-card p-6 sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-rose-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 size-72 rounded-full bg-accent/10 blur-3xl" />

        <div className="relative space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-400">
            <span className="size-2 rounded-full bg-rose-400" />
            Beta Release · v1.7.8-beta.4
          </div>

          <h1 className="font-display text-3xl font-black tracking-tight text-foreground sm:text-5xl">
            Introducing Zenkai Hub
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-muted sm:text-base">
            A better way to explore the app. Check it out now!
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/hub"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-bold text-background transition hover:opacity-90"
            >
              Open Zenkai Hub
              <ArrowRight className="size-4" />
            </Link>
            <Link
              to="/hub?tab=community"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card-2 px-5 py-2.5 text-sm font-semibold text-foreground transition hover:border-foreground/30"
            >
              <MessageSquare className="size-4" />
              Community Lounge
            </Link>
            <Link
              to="/app"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-semibold text-muted transition hover:text-foreground"
            >
              Get Android Beta
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
