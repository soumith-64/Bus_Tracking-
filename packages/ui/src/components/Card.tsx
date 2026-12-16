'use client';

import React from 'react';
import clsx from 'clsx';

export type CardVariant = 'default' | 'muted' | 'interactive';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'bg-surface dark:bg-asphalt border-border-warm dark:border-[#3A3F47]',
  muted: 'bg-warm-grey dark:bg-[#20242B] border-border-warm dark:border-[#3A3F47]',
  interactive:
    'bg-surface dark:bg-asphalt border-border-warm dark:border-[#3A3F47] transition-colors hover:border-charcoal/40 dark:hover:border-amber-bus/60',
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({
  variant = 'default',
  padding = 'md',
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={clsx(
        'rounded-card border',
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx('flex items-start justify-between gap-3 mb-4', className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={clsx(
        'font-display text-lg font-bold tracking-tight text-charcoal dark:text-road-white',
        className,
      )}
      {...rest}
    >
      {children}
    </h2>
  );
}

export function CardContent({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx('text-sm text-charcoal dark:text-road-white', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardFooter({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx(
        'mt-4 pt-4 border-t border-border-warm dark:border-[#3A3F47] flex items-center justify-between gap-3',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
