import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

/** shadcn/ui-style button. Default look is `ghost`: transparent, no border, so controls sit on the page instead of floating on it. */
export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:pointer-events-none disabled:opacity-40 active:scale-[0.97] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        ghost: 'bg-transparent text-muted hover:bg-foreground/[0.07] hover:text-foreground',
        solid: 'bg-foreground text-background hover:bg-foreground/85',
        accent: 'bg-accent text-accent-fg hover:brightness-110',
        danger: 'bg-transparent text-rose-400 hover:bg-rose-500/10',
        link: 'rounded-none bg-transparent p-0 text-accent hover:underline',
      },
      size: {
        sm: 'h-8 px-3 text-xs [&_svg]:size-4',
        md: 'h-9 px-4 text-[13px] [&_svg]:size-[18px]',
        lg: 'h-11 px-6 text-sm [&_svg]:size-5',
        icon: 'size-9 [&_svg]:size-[18px]',
        'icon-sm': 'size-8 [&_svg]:size-4',
      },
    },
    defaultVariants: { variant: 'ghost', size: 'md' },
  },
)

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, type, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button'
  return <Comp ref={ref} type={asChild ? undefined : (type ?? 'button')} className={cn(buttonVariants({ variant, size }), className)} {...props} />
})
Button.displayName = 'Button'
