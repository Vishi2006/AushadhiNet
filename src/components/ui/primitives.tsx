'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border border-slate-200 bg-white text-slate-900',
        className
      )}
    >
      {children}
    </div>
  );
}

export function StatusBadge({
  variant,
  children,
  className,
}: {
  variant: 'critical' | 'warning' | 'healthy' | 'neutral' | 'dark' | 'clinical';
  children: React.ReactNode;
  className?: string;
}) {
  const styles: Record<typeof variant, string> = {
    critical: 'border-red-200 bg-red-50 text-red-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    healthy: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    neutral: 'border-slate-200 bg-slate-50 text-slate-700',
    dark: 'border-slate-900 bg-slate-900 text-white',
    clinical: 'border-teal-200 bg-teal-50 text-teal-800',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium tracking-tight',
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-teal-700 text-white hover:bg-teal-800 border border-teal-700 disabled:bg-slate-300 disabled:border-slate-300',
    secondary:
      'bg-slate-100 text-slate-900 hover:bg-slate-200 border border-slate-200 disabled:opacity-50',
    outline:
      'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 disabled:opacity-50',
    ghost:
      'bg-transparent text-slate-600 hover:bg-slate-100 border border-transparent disabled:opacity-50',
    danger:
      'bg-red-600 text-white hover:bg-red-700 border border-red-600 disabled:opacity-50',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-3.5 text-sm',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
