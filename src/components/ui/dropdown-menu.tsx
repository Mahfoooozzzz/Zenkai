import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react'
import * as M from '@radix-ui/react-dropdown-menu'
import { cn } from '../../lib/utils'

export const DropdownMenu = M.Root
export const DropdownMenuTrigger = M.Trigger

export const DropdownMenuContent = forwardRef<ElementRef<typeof M.Content>, ComponentPropsWithoutRef<typeof M.Content>>(
  ({ className, sideOffset = 6, align = 'end', ...p }, ref) => (
    <M.Portal>
      <M.Content
        ref={ref}
        sideOffset={sideOffset}
        align={align}
        className={cn('z-[95] min-w-44 rounded-2xl border border-border bg-card p-1 text-foreground shadow-2xl outline-none data-[state=open]:animate-[zk-menu_0.14s_ease-out]', className)}
        {...p}
      />
    </M.Portal>
  ),
)
DropdownMenuContent.displayName = 'DropdownMenuContent'

export const DropdownMenuItem = forwardRef<ElementRef<typeof M.Item>, ComponentPropsWithoutRef<typeof M.Item> & { danger?: boolean }>(
  ({ className, danger, ...p }, ref) => (
    <M.Item
      ref={ref}
      className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium outline-none transition-colors data-[highlighted]:bg-foreground/[0.07] [&_svg]:size-4 [&_svg]:text-muted',
        danger && 'text-rose-400 [&_svg]:text-rose-400 data-[highlighted]:bg-rose-500/10',
        className,
      )}
      {...p}
    />
  ),
)
DropdownMenuItem.displayName = 'DropdownMenuItem'
