'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';
import { AnimatedEtaNumber } from './AnimatedEtaNumber';
import type { BusStatus } from '../types';

export { AnimatedEtaNumber };

export interface StatusRoadProgressProps {
  /** Progress between 0 and 1. If omitted, derived from completedStops / totalStops. */
  progress?: number;
  completedStops?: number;
  totalStops?: number;
  etaMinutes?: number | null;
  currentStopName?: string;
  nextStopName?: string;
  destinationName?: string;
  status?: BusStatus;
  className?: string;
}

export function StatusRoadProgress({
  progress,
  completedStops = 0,
  totalStops = 5,
  etaMinutes,
  currentStopName,
  nextStopName,
  destinationName,
  status = 'on_time',
  className,
}: StatusRoadProgressProps) {
  const prefersReduced = useReducedMotion();

  const rawProgress =
    typeof progress === 'number'
      ? progress
      : totalStops > 1
        ? completedStops / (totalStops - 1)
        : 0;
  const clamped = Math.min(1, Math.max(0, rawProgress));
  const stopTicks = Math.max(2, Math.min(10, totalStops));

  const fillColorClass =
    status === 'alert' || status === 'breakdown'
      ? 'bg-status-alert'
      : status === 'delayed'
        ? 'bg-status-delayed'
        : 'bg-amber-bus';

  return (
    <div
      className={clsx('w-full space-y-3', className)}
      role="region"
      aria-label="Bus trip progress"
    >
      {/* Top ETA & Next Stop Header */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {nextStopName ? (
            <>
              <p className="text-xs font-medium uppercase tracking-wider text-ink-muted dark:text-[#A6ADB6]">
                Next stop
              </p>
              <p className="truncate font-display text-lg font-bold text-charcoal dark:text-road-white">
                {nextStopName}
              </p>
            </>
          ) : currentStopName ? (
            <>
              <p className="text-xs font-medium uppercase tracking-wider text-ink-muted dark:text-[#A6ADB6]">
                Current stop
              </p>
              <p className="truncate font-display text-lg font-bold text-charcoal dark:text-road-white">
                {currentStopName}
              </p>
            </>
          ) : null}
        </div>

        {etaMinutes !== undefined && (
          <div className="text-right shrink-0">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted dark:text-[#A6ADB6]">
              ETA
            </p>
            <AnimatedEtaNumber minutes={etaMinutes} size="md" />
          </div>
        )}
      </div>

      {/* Road track + Amber fill + Moving mini bus marker */}
      <div
        className="relative pt-7 pb-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        aria-label={`Route progress ${Math.round(clamped * 100)} percent`}
      >
        {/* Mini bus marker positioned along track */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 h-7"
          aria-hidden="true"
        >
          <motion.div
            className="absolute top-0 left-0 w-full"
            initial={false}
            animate={{ x: `${clamped * 100}%` }}
            transition={
              prefersReduced
                ? { duration: 0.01 }
                : { type: 'spring', stiffness: 160, damping: 24 }
            }
          >
            <div className="-translate-x-1/2 inline-flex items-center justify-center">
              <svg width="34" height="22" viewBox="0 0 42 26" fill="none">
                <rect
                  x="2"
                  y="3"
                  width="36"
                  height="16"
                  rx="4"
                  fill="#F2B01E"
                  stroke="#1F2328"
                  strokeWidth="2"
                />
                <rect x="7" y="6.5" width="7" height="5.5" rx="1" fill="#1F2328" />
                <rect x="16.5" y="6.5" width="7" height="5.5" rx="1" fill="#1F2328" />
                <rect x="26" y="6.5" width="8" height="5.5" rx="1" fill="#1F2328" />
                <circle cx="11" cy="20" r="3.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1" />
                <circle cx="29" cy="20" r="3.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1" />
              </svg>
            </div>
          </motion.div>
        </div>

        {/* Charcoal road bed */}
        <div className="relative h-3.5 w-full overflow-hidden rounded-full bg-asphalt border border-[#3A3F47]/60">
          {/* Center white road dashes */}
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-around px-2"
            aria-hidden="true"
          >
            {Array.from({ length: 12 }).map((_, i) => (
              <span
                key={i}
                className="h-[2px] w-2.5 rounded-full bg-road-white/40"
              />
            ))}
          </div>

          {/* Covered amber road overlay via GPU scaleX */}
          <motion.div
            className={clsx(
              'absolute inset-0 origin-left rounded-full',
              fillColorClass,
            )}
            initial={false}
            animate={{ scaleX: clamped }}
            transition={
              prefersReduced
                ? { duration: 0.01 }
                : { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
            }
          />

          {/* Stop milestone dots */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-1.5">
            {Array.from({ length: stopTicks }).map((_, index) => {
              const tickPos = index / (stopTicks - 1);
              const reached = tickPos <= clamped + 0.001;
              return (
                <span
                  key={index}
                  className={clsx(
                    'h-2 w-2 rounded-full border transition-colors',
                    reached
                      ? 'bg-charcoal border-road-white'
                      : 'bg-road-white/75 border-asphalt',
                  )}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer origin/destination strip */}
      <div className="flex items-center justify-between text-xs text-ink-muted dark:text-[#A6ADB6]">
        <span className="truncate font-medium">
          {completedStops} of {totalStops} stops
        </span>
        {destinationName && (
          <span className="truncate font-medium text-charcoal dark:text-road-white">
            To {destinationName}
          </span>
        )}
      </div>
    </div>
  );
}
