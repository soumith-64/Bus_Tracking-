'use client';

import React, { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import clsx from 'clsx';

export interface TurnSignalToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function TurnSignalToggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className,
}: TurnSignalToggleProps) {
  const prefersReduced = useReducedMotion();
  const labelId = useId();
  const descId = useId();

  return (
    <div
      className={clsx(
        'flex items-center justify-between gap-4 rounded-control border border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt px-4 py-3',
        disabled && 'opacity-60',
        className,
      )}
    >
      <div className="min-w-0">
        <span
          id={labelId}
          className="block text-sm font-semibold text-charcoal dark:text-road-white"
        >
          {label}
        </span>
        {description && (
          <span
            id={descId}
            className="mt-0.5 block text-xs text-ink-muted dark:text-[#A6ADB6]"
          >
            {description}
          </span>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 p-0.5 transition-colors',
          checked
            ? 'border-charcoal bg-amber-bus'
            : 'border-border-warm dark:border-[#3A3F47] bg-warm-grey dark:bg-asphalt-deep',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        {/* Turn signal chevron indicator */}
        <motion.span
          aria-hidden="true"
          animate={
            checked && !prefersReduced
              ? { opacity: [1, 0.25, 1, 0.25, 1] }
              : { opacity: checked ? 1 : 0 }
          }
          transition={{ duration: 0.7, ease: 'easeInOut' }}
          className="pointer-events-none absolute left-1.5 flex items-center text-charcoal"
        >
          <ChevronRight className="h-3.5 w-3.5 stroke-[3]" />
        </motion.span>

        {/* Sliding charcoal thumb */}
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ x: checked ? 24 : 0 }}
          transition={
            prefersReduced
              ? { duration: 0.01 }
              : { type: 'spring', stiffness: 420, damping: 30 }
          }
          className={clsx(
            'h-6 w-6 rounded-full',
            checked ? 'bg-charcoal' : 'bg-ink-muted dark:bg-[#A6ADB6]',
          )}
        />
      </button>
    </div>
  );
}
