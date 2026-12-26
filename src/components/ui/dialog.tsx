import { forwardRef, type ComponentPropsWithoutRef, type ElementRef, type HTMLAttributes } from 'react'
import * as D from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'

export const Dialog = D.Root
export const DialogTrigger = D.Trigger
export const DialogClose = D.Close
export const DialogTitle = forwardRef<ElementRef<typeof D.Title>, ComponentPropsWithoutRef<typeof D.Title>>(({ className, ...p }, ref) => (
  <D.Title ref={ref} className={cn('font-display text-base font-bold tracking-tight', className)} {...p} />
))
DialogTitle.displayName = 'DialogTitle'
export const DialogDescription = forwardRef<ElementRef<typeof D.Description>, ComponentPropsWithoutRef<typeof D.Description>>(({ className, ...p }, ref) => (
  <D.Description ref={ref} className={cn('text-[13px] text-muted', className)} {...p} />
))
DialogDescription.displayName = 'DialogDescription'

/** Bottom sheet on phones, centred panel from sm up. */
export const DialogContent = forwardRef<ElementRef<typeof D.Content>, ComponentPropsWithoutRef<typeof D.Content> & { hideClose?: boolean }>(
  ({ className, children, hideClose, ...p }, ref) => (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-[2px] data-[state=open]:animate-[zk-fade_0.15s_ease-out]" />
      <D.Content
        ref={ref}
        className={cn(
          'm3-dialog',
          'fixed z-[91] flex max-h-[92dvh] w-full flex-col bg-background text-foreground outline-none',
          'inset-x-0 bottom-0 rounded-t-3xl border-t border-border data-[state=open]:animate-[zk-sheet_0.22s_cubic-bezier(0.22,1,0.36,1)]',
          'sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:data-[state=open]:animate-[zk-dialog_0.18s_ease-out]',
          className,
        )}
        {...p}
      >
        {children}
        {!hideClose && (
          <D.Close aria-label="Close" className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-foreground/[0.07] hover:text-foreground">
            <X className="size-4" />
          </D.Close>
        )}
      </D.Content>
    </D.Portal>
  ),
)
DialogContent.displayName = 'DialogContent'

export const DialogHeader = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => <div className={cn('px-5 pb-2 pt-5', className)} {...p} />
