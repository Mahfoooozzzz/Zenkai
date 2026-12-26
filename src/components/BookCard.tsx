import { memo } from 'react'
import { cn } from '../lib/utils'
import { PosterCard } from './PosterCard'

export interface BookCardItem {
  key: string
  href: string
  title: string
  image: string
  score?: number | string | null
  badge?: string | null
  caption?: string | null
  genres?: string[]
  /** hover label; defaults to the reading one */
  cta?: string
}

export const BookCard = memo(function BookCard({ item, rank, fluid = false }: { item: BookCardItem; index?: number; rank?: number; fluid?: boolean }) {
  return (
    <div className={cn('relative shrink-0 snap-start', fluid ? 'w-full' : 'w-[148px] sm:w-[178px] lg:w-[196px]')}>
      <PosterCard href={item.href} title={item.title} image={item.image} meta={item.caption} score={item.score != null && item.score !== '' ? String(item.score) : null} badge={item.badge} rank={rank} />
    </div>
  )
})
