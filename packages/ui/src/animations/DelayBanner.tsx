'use client';

import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, OctagonAlert, X } from 'lucide-react';
import clsx from 'clsx';

export type DelayBannerSeverity = 'delayed' | 'alert';

export interface DelayBannerProps {
  visible: boolean;
  severity?: DelayBannerSeverity;
  title: string;
  message: string;
  delayMinutes?: number;
  updatedAt?: string;
  onDismiss?: () => void;
  className?: string;
}

export function DelayBanner({
  visible,
  severity = 'delayed',
  title,
  message,
  delayMinutes,
  updatedAt,
  onDismiss,
  className,
}: DelayBannerProps) {
  const prefersReduced = useReducedMotion();
  const isAlert = severity === 'alert';
  const Icon = isAlert ? OctagonAlert : AlertTriangle;

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="delay-banner"
          role="alert"
          aria-live="assertive"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
          transition={{
            duration: prefersReduced ? 0.01 : 0.24,
            ease: [0.22, 1, 0.36, 1],
          }}
          className={clsx(
            'w-full rounded-card border px-4 py-3.5',
            isAlert
              ? 'border-status-alert bg-[#FCECEB] text-charcoal dark:bg-[#351918] dark:text-road-white'
              : 'border-status-delayed bg-[#FDF0EA] text-charcoal dark:bg-[#362016] dark:text-road-white',
            className,
          )}
        >
          <div className="flex items-start gap-3">
            {/* Hazard light blink icon (opacity-only, status colors only) */}
            <div className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface dark:bg-asphalt-deep border border-border-warm dark:border-[#3A3F47]">
              <motion.span
                aria-hidden="true"
                animate={prefersReduced ? undefined : { opacity: [1, 0.3, 1] }}
                transition={
                  prefersReduced
                    ? undefined
                    : { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }
                }
                className={clsx(
                  'inline-flex',
                  isAlert ? 'text-status-alert' : 'text-status-delayed',
                )}
              >
                <Icon className="h-5 w-5" />
              </motion.span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p
                  className={clsx(
                    'font-display text-sm font-bold tracking-tight',
                    isAlert
                      ? 'text-status-alert dark:text-[#FCA5A5]'
                      : 'text-status-delayed dark:text-[#FDBA74]',
                  )}
                >
                  {title}
                </p>
                {typeof delayMinutes === 'number' && delayMinutes > 0 && (
                  <span
                    className={clsx(
                      'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-eta text-road-white',
                      isAlert ? 'bg-status-alert' : 'bg-status-delayed',
                    )}
                  >
                    +{Math.round(delayMinutes)} min
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm leading-snug text-charcoal dark:text-road-white/90">
                {message}
              </p>
              {updatedAt && (
                <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                  Updated {updatedAt}
                </p>
              )}
            </div>

            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notice"
                className="shrink-0 rounded-control p-1.5 text-charcoal/70 hover:bg-charcoal/10 hover:text-charcoal dark:text-road-white/75 dark:hover:bg-road-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
