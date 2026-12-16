'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';

export type BusRoadLoaderSize = 'sm' | 'md' | 'lg' | 'fullscreen';

export interface BusRoadLoaderProps {
  size?: BusRoadLoaderSize;
  label?: string;
  showLabel?: boolean;
  className?: string;
}

const SIZE_CONFIG: Record<
  BusRoadLoaderSize,
  { width: number; height: number; textClass: string }
> = {
  sm: { width: 120, height: 48, textClass: 'text-xs' },
  md: { width: 184, height: 74, textClass: 'text-sm' },
  lg: { width: 248, height: 100, textClass: 'text-base' },
  fullscreen: { width: 264, height: 108, textClass: 'text-base' },
};

export function BusRoadLoader({
  size = 'md',
  label = 'Loading live bus status...',
  showLabel = true,
  className,
}: BusRoadLoaderProps) {
  const prefersReduced = useReducedMotion();
  const dims = SIZE_CONFIG[size];

  const content = (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={clsx(
        'inline-flex flex-col items-center justify-center gap-3 select-none',
        size === 'fullscreen' && 'w-full min-h-[60vh] p-6',
        className,
      )}
    >
      <svg
        width={dims.width}
        height={dims.height}
        viewBox="0 0 220 88"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="overflow-visible"
      >
        <defs>
          <clipPath id="bus-loader-road-clip">
            <rect x="8" y="68" width="204" height="14" rx="7" />
          </clipPath>
        </defs>

        {/* Charcoal asphalt road strip */}
        <rect x="8" y="68" width="204" height="14" rx="7" fill="#2A2E35" />

        {/* Moving white road lane dashes */}
        <g clipPath="url(#bus-loader-road-clip)">
          <motion.g
            animate={prefersReduced ? undefined : { x: [0, -32] }}
            transition={
              prefersReduced
                ? undefined
                : { duration: 0.65, ease: 'linear', repeat: Infinity }
            }
          >
            {[16, 48, 80, 112, 144, 176, 208, 240].map((dashX) => (
              <rect
                key={dashX}
                x={dashX}
                y="74"
                width="16"
                height="2.5"
                rx="1.25"
                fill="#FFFFFF"
                opacity="0.92"
              />
            ))}
          </motion.g>
        </g>

        {/* Subtle exhaust puffs behind the bus */}
        {!prefersReduced && (
          <g>
            <motion.circle
              cx="42"
              cy="59"
              r="3.2"
              fill="#A6ADB6"
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.6 }}
              animate={{
                opacity: [0, 0.55, 0],
                x: [0, -18, -30],
                y: [0, -4, -9],
                scale: [0.6, 1.15, 1.5],
              }}
              transition={{ duration: 1.1, ease: 'easeOut', repeat: Infinity }}
            />
            <motion.circle
              cx="38"
              cy="61"
              r="2.4"
              fill="#A6ADB6"
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.5 }}
              animate={{
                opacity: [0, 0.45, 0],
                x: [0, -14, -24],
                y: [0, -3, -7],
                scale: [0.5, 1.05, 1.35],
              }}
              transition={{
                duration: 1.1,
                delay: 0.45,
                ease: 'easeOut',
                repeat: Infinity,
              }}
            />
          </g>
        )}

        {/* Bus ground shadow */}
        <ellipse cx="114" cy="68" rx="64" ry="3.5" fill="#1F2328" opacity="0.22" />

        {/* Yellow college bus body with gentle road suspension bounce */}
        <motion.g
          animate={prefersReduced ? undefined : { y: [0, -1.6, 0, -0.8, 0] }}
          transition={
            prefersReduced
              ? undefined
              : { duration: 0.55, ease: 'easeInOut', repeat: Infinity }
          }
        >
          {/* Main body */}
          <path
            d="M48 24C48 19.5817 51.5817 16 56 16H158C164.627 16 170 21.3726 170 28V35L176 41C177.8 42.8 178.8 45.2 178.8 47.8V58C178.8 60.2091 177.009 62 174.8 62H52C49.7909 62 48 60.2091 48 58V24Z"
            fill="#F2B01E"
            stroke="#1F2328"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />

          {/* Roof trim */}
          <rect x="64" y="13" width="84" height="3.5" rx="1.75" fill="#1F2328" />

          {/* Beltline charcoal stripe */}
          <rect x="49.5" y="42.5" width="127" height="3.5" fill="#1F2328" />

          {/* Lower warm-amber trim */}
          <rect x="52" y="48.5" width="116" height="3" rx="1.5" fill="#D99B12" />

          {/* Passenger windows */}
          <rect x="56" y="23" width="21" height="15" rx="3" fill="#1F2328" />
          <rect x="81" y="23" width="21" height="15" rx="3" fill="#1F2328" />
          <rect x="106" y="23" width="21" height="15" rx="3" fill="#1F2328" />
          <rect x="131" y="23" width="19" height="15" rx="3" fill="#1F2328" />

          {/* Crisp window light glint */}
          <path d="M59 26H68" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
          <path d="M84 26H93" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
          <path d="M109 26H118" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />

          {/* Front windshield */}
          <path
            d="M154 23H163.5C165.8 23 167.8 24.6 168.3 26.8L170.5 38H154V23Z"
            fill="#1F2328"
          />
          <path
            d="M157 26H164.5"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.55"
          />

          {/* Headlight & taillight */}
          <rect x="174" y="48" width="4.5" height="6" rx="1.5" fill="#FFFFFF" stroke="#1F2328" strokeWidth="1.2" />
          <rect x="47.5" y="48" width="3.5" height="6" rx="1" fill="#C2410C" />

          {/* Rear wheel well cutout */}
          <circle cx="77" cy="61" r="12" fill="#2A2E35" />
          {/* Front wheel well cutout */}
          <circle cx="151" cy="61" r="12" fill="#2A2E35" />
        </motion.g>

        {/* Spinning rear wheel */}
        <g transform="translate(77, 61)">
          <motion.g
            animate={prefersReduced ? undefined : { rotate: 360 }}
            transition={
              prefersReduced
                ? undefined
                : { duration: 0.65, ease: 'linear', repeat: Infinity }
            }
          >
            <circle cx="0" cy="0" r="9.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1.2" />
            <circle cx="0" cy="0" r="4.5" fill="#F2B01E" />
            <line x1="-4.5" y1="0" x2="4.5" y2="0" stroke="#1F2328" strokeWidth="1.4" />
            <line x1="0" y1="-4.5" x2="0" y2="4.5" stroke="#1F2328" strokeWidth="1.4" />
          </motion.g>
        </g>

        {/* Spinning front wheel */}
        <g transform="translate(151, 61)">
          <motion.g
            animate={prefersReduced ? undefined : { rotate: 360 }}
            transition={
              prefersReduced
                ? undefined
                : { duration: 0.65, ease: 'linear', repeat: Infinity }
            }
          >
            <circle cx="0" cy="0" r="9.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1.2" />
            <circle cx="0" cy="0" r="4.5" fill="#F2B01E" />
            <line x1="-4.5" y1="0" x2="4.5" y2="0" stroke="#1F2328" strokeWidth="1.4" />
            <line x1="0" y1="-4.5" x2="0" y2="4.5" stroke="#1F2328" strokeWidth="1.4" />
          </motion.g>
        </g>
      </svg>

      {showLabel && (
        <span
          className={clsx(
            'font-medium text-ink-muted dark:text-[#A6ADB6] tracking-tight',
            dims.textClass,
          )}
        >
          {label}
        </span>
      )}
    </div>
  );

  if (size === 'fullscreen') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-warm-grey dark:bg-asphalt-deep">
        {content}
      </div>
    );
  }

  return content;
}
