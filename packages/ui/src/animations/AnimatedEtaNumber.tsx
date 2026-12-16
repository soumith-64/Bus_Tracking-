'use client';

import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';

export type EtaNumberSize = 'sm' | 'md' | 'lg' | 'hero';

export interface AnimatedEtaNumberProps {
  minutes: number | null | undefined;
  unit?: string;
  arrivingLabel?: string;
  unavailableLabel?: string;
  size?: EtaNumberSize;
  className?: string;
}

const SIZE_CLASSES: Record<EtaNumberSize, { number: string; unit: string }> = {
  sm: { number: 'text-xl leading-none', unit: 'text-xs' },
  md: { number: 'text-3xl leading-none', unit: 'text-sm' },
  lg: { number: 'text-5xl leading-none', unit: 'text-base' },
  hero: { number: 'text-6xl sm:text-7xl leading-none', unit: 'text-lg' },
};

export function AnimatedEtaNumber({
  minutes,
  unit = 'min',
  arrivingLabel = 'Arriving',
  unavailableLabel = '--',
  size = 'lg',
  className,
}: AnimatedEtaNumberProps) {
  const prefersReduced = useReducedMotion();
  const styles = SIZE_CLASSES[size];

  const isUnavailable = minutes === null || minutes === undefined || Number.isNaN(minutes);
  const rounded = isUnavailable ? null : Math.max(0, Math.round(minutes));
  const isArriving = rounded === 0;
  const displayValue = isUnavailable
    ? unavailableLabel
    : isArriving
      ? arrivingLabel
      : String(rounded);

  return (
    <span
      className={clsx(
        'inline-flex items-baseline gap-1.5 font-display font-bold tracking-tight tabular-eta text-charcoal dark:text-road-white',
        className,
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="relative inline-flex overflow-hidden py-0.5">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={displayValue}
            initial={prefersReduced ? { opacity: 1 } : { y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={prefersReduced ? { opacity: 1 } : { y: -12, opacity: 0 }}
            transition={{
              duration: prefersReduced ? 0.01 : 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={clsx('inline-block', styles.number)}
          >
            {displayValue}
          </motion.span>
        </AnimatePresence>
      </span>
      {!isUnavailable && !isArriving && (
        <span
          className={clsx(
            'font-sans font-semibold text-ink-muted dark:text-[#A6ADB6]',
            styles.unit,
          )}
        >
          {unit}
        </span>
      )}
    </span>
  );
}
