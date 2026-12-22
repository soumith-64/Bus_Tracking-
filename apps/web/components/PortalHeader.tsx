'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronDown,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { Brand, InstallAppButton } from '@bus-track/ui';

export type PortalKey = 'student' | 'parent' | 'driver' | 'admin' | 'management';

const PORTAL_NAV_ITEMS: Array<{ key: PortalKey; href: string; label: string }> = [
  { key: 'student', href: '/student', label: 'Student' },
  { key: 'parent', href: '/parent', label: 'Parent' },
  { key: 'driver', href: '/driver', label: 'Driver' },
  { key: 'admin', href: '/admin', label: 'Admin' },
  { key: 'management', href: '/management', label: 'Management' },
];

export interface PortalHeaderProps {
  activePortal: PortalKey;
  statusPill?: {
    label: string;
    live?: boolean;
    title?: string;
  };
  onSignOut: () => void;
}

/**
 * Unified zero-overlap responsive header shared across Admin, Driver, and Management portals.
 * Uses strict shrink-0 zones + compact portal switcher below xl so the Brand lockup
 * and navigation links NEVER collide at any viewport width (360px to 4K).
 */
export function PortalHeader({
  activePortal,
  statusPill,
  onSignOut,
}: PortalHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const currentPortalLabel =
    PORTAL_NAV_ITEMS.find((p) => p.key === activePortal)?.label ?? 'Portal';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/92 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Back + Brand (strict shrink-0 so nothing ever overlaps it) */}
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/"
            aria-label="Back to home"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-800 transition-colors hover:bg-slate-200"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>

          <Link href="/" className="shrink-0">
            <span className="flex items-center gap-2 sm:hidden">
              <Brand compact />
              <span className="text-sm font-extrabold tracking-[-0.03em] text-[#6c1d45]">
                PSGiTech
              </span>
            </span>
            <span className="hidden sm:inline-flex">
              <Brand />
            </span>
          </Link>
        </div>

        {/* Center: Clean Segmented Portal Switcher on XL+ screens (guaranteed zero collision) */}
        <nav
          aria-label="Portal navigation"
          className="hidden shrink-0 items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1 xl:flex"
        >
          {PORTAL_NAV_ITEMS.map((item) => {
            const isActive = item.key === activePortal;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  isActive
                    ? 'whitespace-nowrap rounded-xl bg-[#6c1d45] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm'
                    : 'whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:bg-white hover:text-slate-950'
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Status Pill + Switcher (below XL) + Install App + Sign Out */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Compact Portal Switcher Dropdown for Mobile / Tablet / 1024-1279px Laptops */}
          <div className="relative xl:hidden">
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-label="Switch portal"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-100"
            >
              <Menu className="h-4 w-4 text-[#6c1d45] sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">{currentPortalLabel}</span>
              <ChevronDown
                className={`hidden h-3.5 w-3.5 text-slate-500 transition-transform sm:inline ${
                  menuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                />
                <div
                  role="menu"
                  aria-label="Switch portal menu"
                  className="absolute right-0 top-12 z-50 w-52 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                >
                  <div className="mb-1 flex items-center justify-between px-2.5 py-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                      Switch Portal
                    </span>
                    <button
                      type="button"
                      aria-label="Close menu"
                      onClick={() => setMenuOpen(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {PORTAL_NAV_ITEMS.map((item) => {
                      const isActive = item.key === activePortal;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          role="menuitem"
                          onClick={() => setMenuOpen(false)}
                          className={
                            isActive
                              ? 'flex items-center justify-between rounded-xl bg-[#6c1d45] px-3 py-2 text-xs font-bold text-white'
                              : 'flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                          }
                        >
                          <span>{item.label}</span>
                          {isActive && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#f2c966]" />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {statusPill && (
            <span
              title={statusPill.title}
              className={
                statusPill.live
                  ? 'inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-50 px-3 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200'
                  : 'inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 ring-1 ring-slate-200'
              }
            >
              <span
                className={
                  statusPill.live
                    ? 'live-dot h-2 w-2 rounded-full bg-emerald-500'
                    : 'h-2 w-2 rounded-full bg-slate-400'
                }
                aria-hidden="true"
              />
              <span>{statusPill.label}</span>
            </span>
          )}

          <InstallAppButton compact className="hidden h-10 md:inline-flex" />

          <button
            type="button"
            onClick={onSignOut}
            data-testid="logout-btn"
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 transition-colors hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
