'use client';

import React from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import clsx from 'clsx';

export type ButtonVariant = 'primary' | 'secondary' | 'charcoal' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'driver';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  children?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-amber-bus text-charcoal border-charcoal/15 hover:bg-amber-bus-hover font-semibold',
  secondary:
    'bg-surface dark:bg-asphalt text-charcoal dark:text-road-white border-border-warm dark:border-[#3A3F47] hover:bg-warm-grey dark:hover:bg-[#323740] font-medium',
  charcoal:
    'bg-charcoal text-road-white border-charcoal hover:bg-asphalt dark:bg-road-white dark:text-charcoal dark:hover:bg-warm-grey font-semibold',
  danger:
    'bg-status-alert text-road-white border-status-alert hover:opacity-90 font-semibold',
  ghost:
    'bg-transparent text-charcoal dark:text-road-white border-transparent hover:bg-warm-grey dark:hover:bg-asphalt font-medium',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-xs gap-1.5 rounded-control',
  md: 'h-11 px-4 text-sm gap-2 rounded-control',
  lg: 'h-12 px-5 text-base gap-2.5 rounded-control',
  driver: 'min-h-[68px] px-6 py-4 text-lg gap-3 rounded-card font-display font-bold',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const prefersReduced = useReducedMotion();
  const isDisabled = Boolean(disabled || loading);

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      whileTap={prefersReduced || isDisabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      className={clsx(
        'inline-flex items-center justify-center border transition-colors select-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        isDisabled && 'cursor-not-allowed opacity-60',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="inline-flex h-2 w-8 overflow-hidden rounded-full bg-charcoal/25 dark:bg-road-white/25"
        >
          <span className="bus-road-dash-track flex items-center gap-1.5 px-0.5">
            <span className="h-1 w-2 shrink-0 rounded-full bg-current" />
            <span className="h-1 w-2 shrink-0 rounded-full bg-current" />
            <span className="h-1 w-2 shrink-0 rounded-full bg-current" />
            <span className="h-1 w-2 shrink-0 rounded-full bg-current" />
          </span>
        </span>
      ) : (
        leftIcon && <span className="shrink-0 inline-flex">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!loading && rightIcon && (
        <span className="shrink-0 inline-flex">{rightIcon}</span>
      )}
    </motion.button>
  );
}
