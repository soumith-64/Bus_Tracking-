'use client';

import React from 'react';
import clsx from 'clsx';

export interface AppFooterProps {
  collegeName?: string;
  privacyHref?: string;
  onPrivacyClick?: () => void;
  transportContact?: string;
  className?: string;
}

export function AppFooter({
  collegeName = 'College Transport Department',
  privacyHref = '/privacy',
  onPrivacyClick,
  transportContact = 'Transport Office: +91 44 2745 0000',
  className,
}: AppFooterProps) {
  return (
    <footer
      className={clsx(
        'w-full border-t border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt-deep px-4 py-5 text-xs text-ink-muted dark:text-[#A6ADB6]',
        className,
      )}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <p className="font-semibold text-charcoal dark:text-road-white">
            Smart College Bus Tracking — Team Winter Warriors
          </p>
          <p>{collegeName}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {onPrivacyClick ? (
            <button
              type="button"
              onClick={onPrivacyClick}
              className="underline underline-offset-2 text-charcoal dark:text-amber-bus hover:opacity-80"
            >
              Privacy Note
            </button>
          ) : (
            <a
              href={privacyHref}
              className="underline underline-offset-2 text-charcoal dark:text-amber-bus hover:opacity-80"
            >
              Privacy Note
            </a>
          )}
          <span className="tabular-eta">{transportContact}</span>
        </div>
      </div>
    </footer>
  );
}
