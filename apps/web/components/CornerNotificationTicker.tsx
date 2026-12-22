'use client';

import React from 'react';
import { AlertTriangle, Bell, ShieldAlert, X } from 'lucide-react';

export interface CornerNotificationTickerProps {
  title: string;
  message?: string;
  severity?: 'info' | 'delay' | 'alert';
  testId?: string;
  role?: 'status' | 'alert';
  onDismiss?: () => void;
  className?: string;
}

/**
 * Compact top-corner flashing & horizontally scrolling marquee notification pill.
 * Occupies minimal screen height (~36px) in the top corner so notices and alerts
 * never push down cards or cover the live map.
 */
export function CornerNotificationTicker({
  title,
  message,
  severity = 'info',
  testId,
  role = 'status',
  onDismiss,
  className = '',
}: CornerNotificationTickerProps) {
  const fullText = message ? `${title} — ${message}` : title;

  const tone =
    severity === 'alert'
      ? {
          shell: 'border-[#B42318] bg-slate-950/95 text-white ring-1 ring-[#B42318]/50',
          beacon: 'bg-[#B42318]',
          tag: 'bg-[#B42318] text-white',
          Icon: ShieldAlert,
        }
      : severity === 'delay'
        ? {
            shell: 'border-[#F2B01E] bg-slate-950/95 text-white ring-1 ring-[#F2B01E]/50',
            beacon: 'bg-[#F2B01E]',
            tag: 'bg-[#F2B01E] text-slate-950',
            Icon: AlertTriangle,
          }
        : {
            shell: 'border-emerald-500/70 bg-slate-950/95 text-white ring-1 ring-emerald-500/30',
            beacon: 'bg-emerald-400',
            tag: 'bg-[#6c1d45] text-[#f2c966]',
            Icon: Bell,
          };

  const Icon = tone.Icon;

  return (
    <div
      role={role}
      data-testid={testId}
      className={`pointer-events-auto flex h-9 w-[min(320px,calc(100vw-1.5rem))] items-center gap-2 overflow-hidden rounded-full border px-2.5 shadow-xl shadow-slate-950/25 backdrop-blur-md ${tone.shell} ${className}`}
    >
      {/* Flashing live beacon + compact icon badge */}
      <span
        className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-[10px] font-extrabold uppercase tracking-wider ${tone.tag}`}
      >
        <span
          aria-hidden="true"
          className={`beacon-flash h-1.5 w-1.5 rounded-full bg-current`}
        />
        <Icon className="h-3 w-3" aria-hidden="true" />
      </span>

      {/* Moving marquee viewport */}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <div className="ticker-track items-center text-xs font-bold">
          <span className="pr-8 whitespace-nowrap">{fullText}</span>
          <span aria-hidden="true" className="pr-8 whitespace-nowrap text-slate-300">
            {fullText}
          </span>
        </div>
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-slate-400 transition-colors hover:bg-white/15 hover:text-white"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
