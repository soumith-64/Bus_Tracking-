'use client';

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import clsx from 'clsx';

export type ThemeMode = 'light' | 'dark';

export interface ThemeToggleProps {
  theme?: ThemeMode;
  onToggle?: (next: ThemeMode) => void;
  storageKey?: string;
  showLabel?: boolean;
  className?: string;
}

export function ThemeToggle({
  theme: controlledTheme,
  onToggle,
  storageKey = 'bus-track-theme',
  showLabel = false,
  className,
}: ThemeToggleProps) {
  const prefersReduced = useReducedMotion();
  const [internalTheme, setInternalTheme] = useState<ThemeMode>('light');

  const isControlled = controlledTheme !== undefined;
  const currentTheme = isControlled ? controlledTheme : internalTheme;

  useEffect(() => {
    if (isControlled || typeof window === 'undefined') return;
    const saved = window.localStorage.getItem(storageKey);
    const hasDarkClass = document.documentElement.classList.contains('dark');
    const resolved: ThemeMode =
      saved === 'dark' || saved === 'light'
        ? saved
        : hasDarkClass
          ? 'dark'
          : 'light';
    setInternalTheme(resolved);
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }, [isControlled, storageKey]);

  const handleToggle = () => {
    const next: ThemeMode = currentTheme === 'dark' ? 'light' : 'dark';
    if (!isControlled) {
      setInternalTheme(next);
      if (typeof window !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
        window.localStorage.setItem(storageKey, next);
      }
    }
    onToggle?.(next);
  };

  const isDark = currentTheme === 'dark';

  return (
    <motion.button
      type="button"
      onClick={handleToggle}
      whileTap={prefersReduced ? undefined : { scale: 0.95 }}
      aria-label={isDark ? 'Switch to light road theme' : 'Switch to dark asphalt theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark asphalt theme'}
      className={clsx(
        'inline-flex h-10 items-center justify-center gap-2 rounded-control border border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt px-3 text-charcoal dark:text-amber-bus transition-colors hover:bg-warm-grey dark:hover:bg-[#323740]',
        !showLabel && 'w-10 px-0',
        className,
      )}
    >
      <motion.span
        key={currentTheme}
        initial={prefersReduced ? false : { rotate: -30, opacity: 0 }}
        animate={{ rotate: 0, opacity: 1 }}
        transition={{ duration: prefersReduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="inline-flex"
        aria-hidden="true"
      >
        {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </motion.span>
      {showLabel && (
        <span className="text-xs font-semibold text-charcoal dark:text-road-white">
          {isDark ? 'Light mode' : 'Asphalt dark'}
        </span>
      )}
    </motion.button>
  );
}
