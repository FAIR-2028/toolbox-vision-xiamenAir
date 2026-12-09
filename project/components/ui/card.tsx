import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card" className={cn('min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-950 shadow-xs', className)} {...props} />;
}
