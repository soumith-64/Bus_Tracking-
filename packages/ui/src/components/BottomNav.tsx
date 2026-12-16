'use client';

import React, { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import clsx from 'clsx';

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  badgeCount?: number;
}

export interface BottomNavProps {
  items: NavItem[];
  activeId: string;
  onNavigate?: (item: NavItem) => void;
  renderLink?: (
    item: NavItem,
    children: React.ReactNode,
    className: string,
    isActive: boolean,
  ) => React.ReactNode;
  variant?: 'responsive' | 'bottom-only' | 'sidebar';
  headerSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

export function BottomNav({
  items,
  activeId,
  onNavigate,
  renderLink,
  variant = 'responsive',
  headerSlot,
  footerSlot,
  ariaLabel = 'Primary navigation',
  className,
}: BottomNavProps) {
  const prefersReduced = useReducedMotion();
  const mobilePillId = useId();
  const desktopPillId = useId();

  const showMobileBar = variant === 'responsive' || variant === 'bottom-only';
  const showDesktopSidebar = variant === 'responsive' || variant === 'sidebar';

  const wrapItem = (
    item: NavItem,
    content: React.ReactNode,
    itemClassName: string,
    isActive: boolean,
  ) => {
    if (renderLink) {
      return renderLink(item, content, itemClassName, isActive);
    }

    if (onNavigate) {
      return (
        <button
          type="button"
          onClick={() => onNavigate(item)}
          aria-current={isActive ? 'page' : undefined}
          className={itemClassName}
        >
          {content}
        </button>
      );
    }

    return (
      <a
        href={item.href}
        aria-current={isActive ? 'page' : undefined}
        className={itemClassName}
      >
        {content}
      </a>
    );
  };

  return (
    <>
      {/* One-handed mobile bottom navigation bar (solid surface, zero glassmorphism) */}
      {showMobileBar && (
        <nav
          aria-label={ariaLabel}
          className={clsx(
            'fixed inset-x-0 bottom-0 z-40 border-t border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt-deep px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5',
            variant === 'responsive' && 'md:hidden',
            className,
          )}
        >
          <ul className="mx-auto flex max-w-lg items-center justify-around gap-1">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeId;
              const content = (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={prefersReduced ? undefined : mobilePillId}
                      aria-hidden="true"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-x-2 top-0 h-0.5 rounded-full bg-amber-bus"
                    />
                  )}
                  <span className="relative inline-flex">
                    <Icon
                      className={clsx(
                        'h-5 w-5',
                        isActive
                          ? 'text-charcoal dark:text-amber-bus'
                          : 'text-ink-muted dark:text-[#A6ADB6]',
                      )}
                    />
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-alert px-1 text-[10px] font-bold text-road-white tabular-eta">
                        {item.badgeCount > 9 ? '9+' : item.badgeCount}
                      </span>
                    )}
                  </span>
                  <span
                    className={clsx(
                      'text-[11px] font-medium leading-none',
                      isActive
                        ? 'font-semibold text-charcoal dark:text-road-white'
                        : 'text-ink-muted dark:text-[#A6ADB6]',
                    )}
                  >
                    {item.label}
                  </span>
                </>
              );

              return (
                <li key={item.id} className="flex-1">
                  {wrapItem(
                    item,
                    content,
                    'relative flex min-h-[52px] w-full flex-col items-center justify-center gap-1 rounded-control px-1 py-1.5 transition-colors hover:bg-warm-grey dark:hover:bg-asphalt',
                    isActive,
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {/* Desktop sidebar */}
      {showDesktopSidebar && (
        <aside
          aria-label={ariaLabel}
          className={clsx(
            'hidden w-64 shrink-0 flex-col border-r border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt-deep',
            variant === 'responsive' ? 'md:flex' : 'flex',
          )}
        >
          {headerSlot && (
            <div className="border-b border-border-warm dark:border-[#3A3F47] px-5 py-4">
              {headerSlot}
            </div>
          )}

          <ul className="flex-1 space-y-1 p-3">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeId;
              const content = (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={prefersReduced ? undefined : desktopPillId}
                      aria-hidden="true"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-control bg-amber-bus-soft dark:bg-[#332A14]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-3">
                    <Icon
                      className={clsx(
                        'h-5 w-5 shrink-0',
                        isActive
                          ? 'text-charcoal dark:text-amber-bus'
                          : 'text-ink-muted dark:text-[#A6ADB6]',
                      )}
                    />
                    <span
                      className={clsx(
                        'text-sm',
                        isActive
                          ? 'font-semibold text-charcoal dark:text-road-white'
                          : 'font-medium text-ink-muted dark:text-[#A6ADB6]',
                      )}
                    >
                      {item.label}
                    </span>
                  </span>
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                    <span className="relative z-10 ml-auto flex h-5 min-w-[20px] items-center justify-center rounded-full bg-status-alert px-1.5 text-[11px] font-bold text-road-white tabular-eta">
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </span>
                  )}
                </>
              );

              return (
                <li key={item.id}>
                  {wrapItem(
                    item,
                    content,
                    'relative flex w-full items-center gap-3 rounded-control px-3.5 py-2.5 text-left transition-colors hover:bg-warm-grey dark:hover:bg-asphalt',
                    isActive,
                  )}
                </li>
              );
            })}
          </ul>

          {footerSlot && (
            <div className="border-t border-border-warm dark:border-[#3A3F47] p-4">
              {footerSlot}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
