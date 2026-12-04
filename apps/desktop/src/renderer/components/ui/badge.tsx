import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-amber-400/30 bg-amber-400/15 text-amber-200',
        secondary: 'border-white/10 bg-secondary text-secondary-foreground',
        outline: 'border-white/15 text-foreground',
        success: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
        danger: 'border-rose-400/30 bg-rose-500/15 text-rose-300',
        warning: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
