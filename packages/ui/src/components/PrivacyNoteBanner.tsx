'use client';

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import clsx from 'clsx';

export interface PrivacyNoteBannerProps {
  variant?: 'compact' | 'detailed';
  privacyHref?: string;
  className?: string;
}

export function PrivacyNoteBanner({
  variant = 'compact',
  privacyHref,
  className,
}: PrivacyNoteBannerProps) {
  return (
    <section
      aria-label="Location privacy notice"
      className={clsx(
        'rounded-card border border-border-warm dark:border-[#3A3F47] bg-warm-grey dark:bg-[#20242B] px-4 py-3.5',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-amber-bus-soft text-charcoal dark:text-amber-bus"
        >
          <ShieldCheck className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1 space-y-1 text-xs sm:text-sm text-charcoal dark:text-road-white">
          <p className="font-display font-bold text-charcoal dark:text-road-white">
            Trip-only location privacy
          </p>
          {variant === 'compact' ? (
            <p className="leading-relaxed text-ink-muted dark:text-[#A6ADB6]">
              Bus GPS coordinates are recorded only while a trip is active and stop the moment the driver ends the trip. Trip location records are automatically deleted after 7 days.
            </p>
          ) : (
            <ul className="list-disc space-y-1 pl-4 text-ink-muted dark:text-[#A6ADB6]">
              <li>
                <strong className="text-charcoal dark:text-road-white">What is tracked:</strong>{' '}
                Only the college bus GPS position, speed, and heading. Student and parent phone locations are never collected.
              </li>
              <li>
                <strong className="text-charcoal dark:text-road-white">When it runs:</strong>{' '}
                Only during an active trip started by the assigned driver, with a live sharing indicator visible at all times.
              </li>
              <li>
                <strong className="text-charcoal dark:text-road-white">Retention:</strong>{' '}
                GPS history is automatically purged after 7 days. No ads and no third-party data resale.
              </li>
            </ul>
          )}

          {privacyHref && (
            <a
              href={privacyHref}
              className="inline-block pt-1 text-xs font-semibold underline underline-offset-2 text-charcoal dark:text-amber-bus hover:opacity-80"
            >
              Read Privacy Note
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
