import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react'
import * as T from '@radix-ui/react-tabs'
import { cn } from '../../lib/utils'

export const Tabs = T.Root
export const TabsContent = T.Content

/** Underline tabs: no pill, no border box, just a hairline under the active label. */
export const TabsList = forwardRef<ElementRef<typeof T.List>, ComponentPropsWithoutRef<typeof T.List>>(({ className, ...p }, ref) => (
  <T.List ref={ref} className={cn('no-scrollbar flex items-center gap-1 overflow-x-auto', className)} {...p} />
))
TabsList.displayName = 'TabsList'

export const TabsTrigger = forwardRef<ElementRef<typeof T.Trigger>, ComponentPropsWithoutRef<typeof T.Trigger>>(({ className, ...p }, ref) => (
  <T.Trigger
    ref={ref}
    className={cn(
      'relative inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold text-muted outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent/60 data-[state=active]:text-foreground',
      'after:absolute after:inset-x-3.5 after:bottom-0 after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:bg-accent after:transition-transform data-[state=active]:after:scale-x-100',
      '[&_svg]:size-4',
      className,
    )}
    {...p}
  />
))
TabsTrigger.displayName = 'TabsTrigger'
