'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, MapPin } from 'lucide-react';
import clsx from 'clsx';
import type { TimelineStopItem } from '../types';

export interface StopTimelineProps {
  stops: TimelineStopItem[];
  orientation?: 'vertical' | 'horizontal';
  onSelectStop?: (stopId: string) => void;
  className?: string;
}

export function StopTimeline({
  stops,
  orientation = 'vertical',
  onSelectStop,
  className,
}: StopTimelineProps) {
  const prefersReduced = useReducedMotion();

  if (orientation === 'horizontal') {
    return (
      <ol
        aria-label="Route stops"
        className={clsx(
          'flex items-start gap-2 overflow-x-auto pb-2 pt-3',
          className,
        )}
      >
        {stops.map((stop, idx) => {
          const isLast = idx === stops.length - 1;
          const isPassed = stop.status === 'passed';
          const isCurrent = stop.status === 'current';
          const interactive = Boolean(onSelectStop);

          return (
            <motion.li
              key={stop.id}
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: prefersReduced ? 0.01 : 0.24,
                delay: prefersReduced ? 0 : idx * 0.05,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="relative flex min-w-[128px] flex-1 flex-col items-center text-center"
            >
              {/* Connecting road bar */}
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={clsx(
                    'absolute left-[calc(50%+12px)] right-[calc(-50%+12px)] top-3 h-1 rounded-full',
                    isPassed
                      ? 'bg-amber-bus'
                      : 'bg-border-warm dark:bg-[#3A3F47]',
                  )}
                />
              )}

              {/* Stop Node */}
              <button
                type="button"
                disabled={!interactive}
                onClick={() => onSelectStop?.(stop.id)}
                className={clsx(
                  'relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors',
                  isPassed && 'bg-amber-bus border-charcoal text-charcoal',
                  isCurrent && 'bg-charcoal border-amber-bus text-amber-bus',
                  stop.status === 'upcoming' &&
                    'bg-surface dark:bg-asphalt border-border-warm dark:border-[#3A3F47] text-ink-muted',
                  interactive && 'cursor-pointer hover:border-amber-bus',
                  !interactive && 'cursor-default',
                )}
                aria-label={`${stop.name}${stop.isUserStop ? ' (Your stop)' : ''}`}
              >
                {isPassed ? (
                  <Check className="h-3.5 w-3.5 stroke-[2.6]" />
                ) : stop.isUserStop ? (
                  <motion.span
                    animate={prefersReduced ? undefined : { y: [0, -3, 0] }}
                    transition={
                      prefersReduced
                        ? undefined
                        : { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                    }
                    className="inline-flex"
                  >
                    <MapPin className="h-3.5 w-3.5 text-amber-bus" />
                  </motion.span>
                ) : (
                  <span
                    className={clsx(
                      'h-2 w-2 rounded-full',
                      isCurrent ? 'bg-amber-bus' : 'bg-ink-muted/50',
                    )}
                  />
                )}
              </button>

              <div className="mt-2 px-1">
                <p
                  className={clsx(
                    'text-xs font-semibold leading-snug',
                    isCurrent || stop.isUserStop
                      ? 'text-charcoal dark:text-road-white'
                      : 'text-ink-muted dark:text-[#A6ADB6]',
                  )}
                >
                  {stop.name}
                </p>
                {stop.isUserStop && (
                  <span className="mt-1 inline-block rounded-full bg-amber-bus-soft px-2 py-0.5 text-[10px] font-semibold text-charcoal dark:text-amber-bus">
                    Your stop
                  </span>
                )}
                {typeof stop.etaMinutes === 'number' && !isPassed && (
                  <p className="mt-0.5 text-xs font-display font-bold tabular-eta text-charcoal dark:text-road-white">
                    {stop.etaMinutes <= 0 ? 'Arriving' : `${Math.round(stop.etaMinutes)} min`}
                  </p>
                )}
              </div>
            </motion.li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol aria-label="Route stops" className={clsx('relative space-y-0', className)}>
      {stops.map((stop, idx) => {
        const isLast = idx === stops.length - 1;
        const isPassed = stop.status === 'passed';
        const isCurrent = stop.status === 'current';
        const interactive = Boolean(onSelectStop);

        return (
          <motion.li
            key={stop.id}
            initial={prefersReduced ? false : { opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              duration: prefersReduced ? 0.01 : 0.24,
              delay: prefersReduced ? 0 : idx * 0.045,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative flex items-stretch gap-3.5"
          >
            {/* Vertical road rail & node */}
            <div className="flex flex-col items-center">
              <div
                className={clsx(
                  'relative z-10 mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                  isPassed && 'bg-amber-bus border-charcoal text-charcoal',
                  isCurrent && 'bg-charcoal border-amber-bus text-amber-bus',
                  stop.status === 'upcoming' &&
                    (stop.isUserStop
                      ? 'bg-amber-bus-soft border-amber-bus text-charcoal dark:text-amber-bus'
                      : 'bg-surface dark:bg-asphalt border-border-warm dark:border-[#3A3F47] text-ink-muted'),
                )}
              >
                {isPassed ? (
                  <Check className="h-3.5 w-3.5 stroke-[2.6]" aria-hidden="true" />
                ) : stop.isUserStop ? (
                  <motion.span
                    animate={prefersReduced ? undefined : { y: [0, -3.5, 0] }}
                    transition={
                      prefersReduced
                        ? undefined
                        : { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
                    }
                    className="inline-flex"
                  >
                    <MapPin className="h-4 w-4 text-amber-bus" aria-hidden="true" />
                  </motion.span>
                ) : (
                  <span
                    className={clsx(
                      'h-2.5 w-2.5 rounded-full',
                      isCurrent ? 'bg-amber-bus' : 'bg-ink-muted/40',
                    )}
                  />
                )}
              </div>

              {!isLast && (
                <div
                  aria-hidden="true"
                  className={clsx(
                    'my-1 w-1 flex-1 min-h-[28px] rounded-full',
                    isPassed
                      ? 'bg-amber-bus'
                      : 'bg-border-warm dark:bg-[#3A3F47]',
                  )}
                />
              )}
            </div>

            {/* Stop details */}
            <div
              className={clsx(
                'flex flex-1 items-start justify-between gap-3 pb-5 pt-0.5',
                isLast && 'pb-1',
              )}
            >
              <button
                type="button"
                disabled={!interactive}
                onClick={() => onSelectStop?.(stop.id)}
                className={clsx(
                  'min-w-0 text-left',
                  interactive ? 'cursor-pointer hover:opacity-80' : 'cursor-default',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={clsx(
                      'font-medium text-sm sm:text-base leading-snug',
                      isCurrent || stop.isUserStop
                        ? 'font-semibold text-charcoal dark:text-road-white'
                        : isPassed
                          ? 'text-ink-muted dark:text-[#A6ADB6]'
                          : 'text-charcoal dark:text-road-white',
                    )}
                  >
                    {stop.name}
                  </span>
                  {stop.isUserStop && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-bus px-2 py-0.5 text-[11px] font-semibold text-charcoal">
                      Your stop
                    </span>
                  )}
                  {isCurrent && (
                    <span className="inline-flex items-center rounded-full bg-charcoal px-2 py-0.5 text-[11px] font-semibold text-amber-bus dark:bg-road-white dark:text-charcoal">
                      Bus here
                    </span>
                  )}
                </div>
                {(stop.landmark || stop.distanceText) && (
                  <p className="mt-0.5 text-xs text-ink-muted dark:text-[#A6ADB6]">
                    {[stop.landmark, stop.distanceText].filter(Boolean).join(' · ')}
                  </p>
                )}
              </button>

              <div className="shrink-0 text-right">
                {isPassed ? (
                  <span className="text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
                    Passed
                  </span>
                ) : typeof stop.etaMinutes === 'number' ? (
                  <span
                    className={clsx(
                      'font-display text-sm font-bold tabular-eta',
                      stop.isUserStop
                        ? 'text-charcoal dark:text-amber-bus'
                        : 'text-charcoal dark:text-road-white',
                    )}
                  >
                    {stop.etaMinutes <= 0
                      ? 'Arriving'
                      : `${Math.round(stop.etaMinutes)} min`}
                  </span>
                ) : stop.scheduledTime ? (
                  <span className="text-xs font-medium tabular-eta text-ink-muted dark:text-[#A6ADB6]">
                    {stop.scheduledTime}
                  </span>
                ) : null}
              </div>
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
