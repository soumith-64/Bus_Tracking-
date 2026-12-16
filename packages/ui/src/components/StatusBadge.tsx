'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';
import type { BusStatus } from '../types';

export interface StatusBadgeProps {
  status: BusStatus;
  label?: string;
  pulse?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const STATUS_META: Record<
  BusStatus,
  { defaultLabel: string; container: string; dot: string }
> = {
  on_time: {
    defaultLabel: 'On time',
    container:
      'bg-[#E9F4EE] text-status-ontime border-status-ontime/25 dark:bg-[#1B3025] dark:text-[#6EE7B7]',
    dot: 'bg-status-ontime dark:bg-[#6EE7B7]',
  },
  arrived: {
    defaultLabel: 'Arrived',
    container:
      'bg-[#E9F4EE] text-status-ontime border-status-ontime/25 dark:bg-[#1B3025] dark:text-[#6EE7B7]',
    dot: 'bg-status-ontime dark:bg-[#6EE7B7]',
  },
  delayed: {
    defaultLabel: 'Delayed',
    container:
      'bg-[#FDF0EA] text-status-delayed border-status-delayed/25 dark:bg-[#362016] dark:text-[#FDBA74]',
    dot: 'bg-status-delayed dark:bg-[#FDBA74]',
  },
  alert: {
    defaultLabel: 'Alert',
    container:
      'bg-[#FCECEB] text-status-alert border-status-alert/25 dark:bg-[#351918] dark:text-[#FCA5A5]',
    dot: 'bg-status-alert dark:bg-[#FCA5A5]',
  },
  breakdown: {
    defaultLabel: 'Breakdown',
    container:
      'bg-[#FCECEB] text-status-alert border-status-alert/25 dark:bg-[#351918] dark:text-[#FCA5A5]',
    dot: 'bg-status-alert dark:bg-[#FCA5A5]',
  },
  idle: {
    defaultLabel: 'Not started',
    container:
      'bg-warm-grey text-ink-muted border-border-warm dark:bg-[#20242B] dark:text-[#A6ADB6] dark:border-[#3A3F47]',
    dot: 'bg-ink-muted dark:bg-[#A6ADB6]',
  },
  ended: {
    defaultLabel: 'Trip ended',
    container:
      'bg-warm-grey text-ink-muted border-border-warm dark:bg-[#20242B] dark:text-[#A6ADB6] dark:border-[#3A3F47]',
    dot: 'bg-ink-muted dark:bg-[#A6ADB6]',
  },
};

export function StatusBadge({
  status,
  label,
  pulse = false,
  size = 'md',
  className,
}: StatusBadgeProps) {
  const prefersReduced = useReducedMotion();
  const meta = STATUS_META[status];
  const shouldPulse =
    pulse && !prefersReduced && status !== 'idle' && status !== 'ended';

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap',
        size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-xs sm:text-sm',
        meta.container,
        className,
      )}
    >
      <motion.span
        aria-hidden="true"
        animate={shouldPulse ? { opacity: [1, 0.35, 1] } : undefined}
        transition={
          shouldPulse
            ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
            : undefined
        }
        className={clsx('h-2 w-2 shrink-0 rounded-full', meta.dot)}
      />
      <span>{label ?? meta.defaultLabel}</span>
    </span>
  );
}
