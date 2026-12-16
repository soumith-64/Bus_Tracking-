'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';

export interface ArrivedDoorAnimationProps {
  arrived: boolean;
  stopName?: string;
  busNumber?: string;
  className?: string;
}

export function ArrivedDoorAnimation({
  arrived,
  stopName,
  busNumber,
  className,
}: ArrivedDoorAnimationProps) {
  const prefersReduced = useReducedMotion();
  const isOpen = arrived;

  return (
    <div
      role="status"
      aria-live="polite"
      className={clsx(
        'flex flex-col items-center justify-center rounded-card border border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt p-5 text-center',
        className,
      )}
    >
      <svg
        width="176"
        height="92"
        viewBox="0 0 176 92"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Asphalt curb */}
        <rect x="8" y="78" width="160" height="8" rx="4" fill="#2A2E35" />

        {/* Bus side wall */}
        <rect
          x="18"
          y="10"
          width="140"
          height="68"
          rx="10"
          fill="#F2B01E"
          stroke="#1F2328"
          strokeWidth="2.4"
        />

        {/* Roof line */}
        <rect x="28" y="6" width="120" height="4" rx="2" fill="#1F2328" />

        {/* Side windows flanking door */}
        <rect x="26" y="20" width="32" height="24" rx="4" fill="#1F2328" />
        <rect x="118" y="20" width="32" height="24" rx="4" fill="#1F2328" />
        <path d="M30 24H44" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
        <path d="M122 24H136" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />

        {/* Door frame opening (warm illuminated step well inside) */}
        <rect
          x="66"
          y="18"
          width="44"
          height="58"
          rx="4"
          fill="#2A2E35"
          stroke="#1F2328"
          strokeWidth="2"
        />

        {/* Interior boarding steps visible when doors open */}
        <rect x="70" y="54" width="36" height="6" rx="1" fill="#FEF6E1" opacity="0.9" />
        <rect x="70" y="63" width="36" height="6" rx="1" fill="#F2B01E" opacity="0.85" />
        <rect x="70" y="71" width="36" height="4" rx="1" fill="#D99B12" />

        {/* Boarding indicator light above door */}
        <motion.circle
          cx="88"
          cy="14"
          r="2.6"
          fill={isOpen ? '#2E7D4F' : '#57606A'}
          animate={
            isOpen && !prefersReduced ? { opacity: [1, 0.45, 1] } : { opacity: 1 }
          }
          transition={
            isOpen && !prefersReduced
              ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
              : undefined
          }
        />

        {/* Clip area for sliding bi-fold door panels */}
        <defs>
          <clipPath id="bus-door-clip">
            <rect x="67" y="19" width="42" height="56" rx="3" />
          </clipPath>
        </defs>

        <g clipPath="url(#bus-door-clip)">
          {/* Left door leaf */}
          <motion.g
            initial={false}
            animate={{ x: isOpen ? -17 : 0 }}
            transition={
              prefersReduced
                ? { duration: 0.01 }
                : { duration: 0.48, ease: [0.22, 1, 0.36, 1] }
            }
          >
            <rect
              x="67"
              y="19"
              width="21"
              height="56"
              fill="#F2B01E"
              stroke="#1F2328"
              strokeWidth="1.8"
            />
            <rect x="70.5" y="24" width="14" height="22" rx="2" fill="#1F2328" />
            <line x1="85.5" y1="22" x2="85.5" y2="72" stroke="#1F2328" strokeWidth="1.5" />
          </motion.g>

          {/* Right door leaf */}
          <motion.g
            initial={false}
            animate={{ x: isOpen ? 17 : 0 }}
            transition={
              prefersReduced
                ? { duration: 0.01 }
                : { duration: 0.48, ease: [0.22, 1, 0.36, 1] }
            }
          >
            <rect
              x="88"
              y="19"
              width="21"
              height="56"
              fill="#F2B01E"
              stroke="#1F2328"
              strokeWidth="1.8"
            />
            <rect x="91.5" y="24" width="14" height="22" rx="2" fill="#1F2328" />
            <line x1="90.5" y1="22" x2="90.5" y2="72" stroke="#1F2328" strokeWidth="1.5" />
          </motion.g>
        </g>

        {/* Beltline accents on outer body */}
        <rect x="20" y="51" width="44" height="3.5" fill="#1F2328" />
        <rect x="112" y="51" width="44" height="3.5" fill="#1F2328" />
      </svg>

      <div className="mt-3 space-y-0.5">
        <p className="font-display text-lg font-bold text-status-ontime dark:text-[#6EE7B7]">
          {isOpen ? 'Bus has arrived — ready to board' : 'Approaching stop'}
        </p>
        {(stopName || busNumber) && (
          <p className="text-sm text-ink-muted dark:text-[#A6ADB6]">
            {[busNumber, stopName].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}
