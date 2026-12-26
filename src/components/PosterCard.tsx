import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import { Img } from './Img'

/** The one media card: tonal container, poster, title, meta. No hover overlay, so touch and mouse look the same. */
export function PosterCard({ href, title, image, meta, score, badge, rank }: { href: string; title: string; image: string; meta?: string | null; score?: string | null; badge?: string | null; rank?: number }) {
  return (
    <Link to={href} className="group block h-full rounded-3xl bg-card p-1.5 transition-colors hover:bg-card-2">
      <div className="relative aspect-[2/3] overflow-hidden rounded-[1.125rem] bg-card-2">
        {image && <Img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
        {badge && <span className="absolute right-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white">{badge}</span>}
        {rank !== undefined && <span className="absolute bottom-2 left-2 grid h-8 min-w-8 place-items-center rounded-full bg-white px-2 text-sm font-extrabold text-black">{rank}</span>}
      </div>
      <div className="px-1.5 pb-1 pt-2">
        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5">{title}</h3>
        <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">{meta}</span>
          {score && <span className="inline-flex shrink-0 items-center gap-1 text-foreground"><Star className="size-3 fill-current" aria-hidden />{score}</span>}
        </p>
      </div>
    </Link>
  )
}
