import { PosterCard } from './PosterCard'
import { memo } from 'react'
import type { CardItem } from '../types/anime'
import { cn, formatLabel, toScore10 } from '../lib/utils'
import { ListButton } from './ListButton'

/**
 * Poster card. Cheap by design: plain CSS animation/hover, a pointer-driven 3D tilt that only runs for a mouse
 * (no React state, no springs) and responsive `srcSet` so phones decode small images.
 */
export const AnimeCard = memo(function AnimeCard({
  item,
  rank,
  fluid = false,
}: {
  item: CardItem
  index?: number
  rank?: number
  /** Fill the parent width instead of using fixed row widths (for grids). */
  fluid?: boolean
}) {
  const fmt = formatLabel(item.format)
  const meta = [fmt !== '—' ? fmt : null, item.year, item.episodes ? `${item.episodes} ep` : null].filter(Boolean).join(' · ')

  return (
    <div className={cn('relative shrink-0 snap-start', fluid ? 'w-full' : 'w-[148px] sm:w-[178px] lg:w-[196px]')}>
      <ListButton item={item} variant="icon" />
      <PosterCard href={item.href} title={item.title} image={item.image} meta={meta} score={item.score ? String(toScore10(item.score)) : null} rank={rank} />
    </div>
  )
})
