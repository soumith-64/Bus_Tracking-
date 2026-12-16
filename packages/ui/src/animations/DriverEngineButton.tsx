'use client';

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Play, Square } from 'lucide-react';
import clsx from 'clsx';

export interface DriverEngineButtonProps {
  isRunning: boolean;
  isLoading?: boolean;
  disabled?: boolean;
  onToggle: () => void;
  startLabel?: string;
  stopLabel?: string;
  subtitle?: string;
  className?: string;
}

export function DriverEngineButton({
  isRunning,
  isLoading = false,
  disabled = false,
  onToggle,
  startLabel = 'Start Trip',
  stopLabel = 'End Trip',
  subtitle,
  className,
}: DriverEngineButtonProps) {
  const prefersReduced = useReducedMotion();
  const [shakeCount, setShakeCount] = useState(0);

  const handleClick = () => {
    if (disabled || isLoading) return;
    if (!isRunning && !prefersReduced) {
      setShakeCount((c) => c + 1);
    }
    onToggle();
  };

  return (
    <motion.button
      key={shakeCount}
      type="button"
      disabled={disabled || isLoading}
      aria-pressed={isRunning}
      onClick={handleClick}
      whileTap={prefersReduced || disabled ? undefined : { scale: 0.97 }}
      animate={
        shakeCount > 0 && !prefersReduced
          ? { x: [0, -3, 3, -2, 2, 0] }
          : undefined
      }
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={clsx(
        'relative flex w-full min-h-[76px] flex-col items-center justify-center overflow-hidden rounded-card border-2 px-6 py-4 text-center transition-colors select-none',
        isRunning
          ? 'border-charcoal bg-charcoal text-road-white hover:bg-asphalt dark:border-amber-bus dark:bg-asphalt-deep'
          : 'border-charcoal bg-amber-bus text-charcoal hover:bg-amber-bus-hover',
        (disabled || isLoading) && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <div className="flex items-center justify-center gap-3">
        <span
          className={clsx(
            'flex h-10 w-10 items-center justify-center rounded-full',
            isRunning
              ? 'bg-status-alert text-road-white'
              : 'bg-charcoal text-amber-bus',
          )}
          aria-hidden="true"
        >
          {isRunning ? (
            <Square className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-5 w-5 fill-current translate-x-0.5" />
          )}
        </span>

        <div className="text-left">
          <span className="block font-display text-xl font-bold leading-tight tracking-tight">
            {isLoading
              ? isRunning
                ? 'Ending trip...'
                : 'Starting trip...'
              : isRunning
                ? stopLabel
                : startLabel}
          </span>
          <span
            className={clsx(
              'block text-xs font-medium',
              isRunning
                ? 'text-road-white/80'
                : 'text-charcoal/80',
            )}
          >
            {subtitle ??
              (isRunning
                ? 'Live GPS sharing active — tap to park and stop'
                : 'Tap once to begin live GPS broadcast')}
          </span>
        </div>
      </div>

      {/* Moving road dash strip while trip is active */}
      {isRunning && (
        <div
          aria-hidden="true"
          className="mt-3 h-2 w-full max-w-[260px] overflow-hidden rounded-full bg-asphalt border border-[#3A3F47]"
        >
          <motion.div
            className="flex items-center gap-3 h-full px-1"
            animate={prefersReduced ? undefined : { x: [0, -28] }}
            transition={
              prefersReduced
                ? undefined
                : { duration: 0.65, ease: 'linear', repeat: Infinity }
            }
          >
            {Array.from({ length: 14 }).map((_, i) => (
              <span
                key={i}
                className="block h-[2px] w-4 shrink-0 rounded-full bg-amber-bus"
              />
            ))}
          </motion.div>
        </div>
      )}
    </motion.button>
  );
}
