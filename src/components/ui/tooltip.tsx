import type { ReactNode } from 'react'
import * as T from '@radix-ui/react-tooltip'

export const TooltipProvider = T.Provider

export function Tip({ label, children, side = 'top' }: { label: string; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <T.Root delayDuration={350}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[120] rounded-lg bg-foreground px-2 py-1 text-[11px] font-semibold text-background">
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
