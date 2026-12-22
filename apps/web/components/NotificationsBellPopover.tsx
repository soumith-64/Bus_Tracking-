'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, Check, Settings, ShieldAlert } from 'lucide-react';
import type { Notice, NotificationLogEntry } from '@bus-track/shared';

export interface ActiveDelayAlert {
  title: string;
  message: string;
  severity: 'info' | 'delayed' | 'alert';
}

export interface NotificationsBellPopoverProps {
  notices: Notice[];
  notifications?: NotificationLogEntry[];
  activeDelay?: ActiveDelayAlert | null;
  onOpenSettings?: () => void;
}

function formatTimeAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/**
 * Clean Bell icon button that houses all notices, delay alerts, and trip updates
 * inside a compact popover dropdown — keeping the map header minimal and clutter-free.
 */
export function NotificationsBellPopover({
  notices,
  notifications = [],
  activeDelay,
  onOpenSettings,
}: NotificationsBellPopoverProps) {
  const [open, setOpen] = useState(false);
  const [seenCount, setSeenCount] = useState(0);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const totalItems =
    (activeDelay ? 1 : 0) + notices.length + notifications.length;
  const unreadCount = Math.max(0, totalItems - seenCount);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setSeenCount(totalItems);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        data-testid="notifications-bell-btn"
        onClick={handleToggle}
        aria-expanded={open}
        aria-label="Notifications"
        title="Notifications"
        className="relative grid h-9 w-9 place-items-center rounded-xl bg-white/95 text-slate-900 shadow-md shadow-slate-900/10 backdrop-blur-xl transition-colors hover:bg-white"
      >
        <Bell size={17} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#6c1d45] px-1 text-[9px] font-extrabold text-[#f2c966] ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Bus notifications"
          className="absolute right-0 top-11 z-50 w-[min(320px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-slate-900">
                Notifications
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                {totalItems}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {totalItems > 0 && (
                <button
                  type="button"
                  onClick={() => setSeenCount(totalItems)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50"
                >
                  <Check size={12} aria-hidden="true" />
                  Read
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenSettings();
                  }}
                  aria-label="Alert preferences"
                  title="Alert preferences"
                  className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <Settings size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
            {activeDelay && (
              <div className="bg-amber-50/80 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    size={15}
                    className="mt-0.5 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-amber-950">
                      {activeDelay.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900">
                      {activeDelay.message}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {notices.map((notice) => (
              <div key={notice.id} className="px-4 py-3">
                <div className="flex items-start gap-2.5">
                  {notice.severity === 'alert' ? (
                    <ShieldAlert
                      size={15}
                      className="mt-0.5 shrink-0 text-rose-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <Bell
                      size={14}
                      className="mt-0.5 shrink-0 text-[#6c1d45]"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {notice.title}
                      </p>
                      <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                        {formatTimeAgo(notice.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                      {notice.message}
                    </p>
                  </div>
                </div>
              </div>
            ))}

            {notifications.map((entry) => (
              <div key={entry.id} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {entry.title}
                  </p>
                  <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                    {formatTimeAgo(entry.sentAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  {entry.body}
                </p>
              </div>
            ))}

            {totalItems === 0 && (
              <div className="px-4 py-8 text-center text-xs font-semibold text-slate-400">
                No new notifications right now.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
