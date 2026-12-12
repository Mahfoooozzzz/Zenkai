import type { ReactNode } from 'react'
import * as A from '@radix-ui/react-alert-dialog'
import { buttonVariants } from './button'
import { cn } from '../../lib/utils'

/** Confirm dialog: <ConfirmDialog open title description confirmLabel onConfirm onOpenChange /> */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  description?: ReactNode
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
}) {
  return (
    <A.Root open={open} onOpenChange={onOpenChange}>
      <A.Portal>
        <A.Overlay className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-[2px] data-[state=open]:animate-[zk-fade_0.15s_ease-out]" />
        <A.Content className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-background p-5 outline-none data-[state=open]:animate-[zk-dialog_0.18s_ease-out]">
          <A.Title className="font-display text-base font-bold">{title}</A.Title>
          {description && <A.Description className="mt-1.5 text-[13px] leading-relaxed text-muted">{description}</A.Description>}
          <div className="mt-5 flex justify-end gap-1">
            <A.Cancel className={buttonVariants({ variant: 'ghost' })}>Cancel</A.Cancel>
            <A.Action onClick={onConfirm} className={cn(buttonVariants({ variant: danger ? 'danger' : 'solid' }), danger && 'text-rose-400')}>
              {confirmLabel}
            </A.Action>
          </div>
        </A.Content>
      </A.Portal>
    </A.Root>
  )
}
