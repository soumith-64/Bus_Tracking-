'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';

export interface EmptyGateStateProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyGateState({
  title = 'No trip running right now',
  description = 'Your bus is parked at the college gate. Live tracking starts automatically when the driver begins the trip.',
  action,
  className,
}: EmptyGateStateProps) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center rounded-card border border-border-warm dark:border-[#3A3F47] bg-surface dark:bg-asphalt px-6 py-10 text-center',
        className,
      )}
    >
      <svg
        width="236"
        height="116"
        viewBox="0 0 236 116"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Road surface */}
        <rect x="8" y="96" width="220" height="12" rx="6" fill="#2A2E35" />
        <rect x="26" y="101" width="18" height="2" rx="1" fill="#FFFFFF" opacity="0.65" />
        <rect x="64" y="101" width="18" height="2" rx="1" fill="#FFFFFF" opacity="0.65" />
        <rect x="102" y="101" width="18" height="2" rx="1" fill="#FFFFFF" opacity="0.65" />
        <rect x="140" y="101" width="18" height="2" rx="1" fill="#FFFFFF" opacity="0.65" />
        <rect x="178" y="101" width="18" height="2" rx="1" fill="#FFFFFF" opacity="0.65" />

        {/* College Campus Gate Arch (Charcoal pillars + crossbar) */}
        <rect x="24" y="24" width="14" height="72" rx="2" fill="#2A2E35" />
        <rect x="198" y="24" width="14" height="72" rx="2" fill="#2A2E35" />
        <rect x="20" y="18" width="22" height="6" rx="2" fill="#1F2328" />
        <rect x="194" y="18" width="22" height="6" rx="2" fill="#1F2328" />
        {/* Arch lintel */}
        <rect x="24" y="24" width="188" height="14" rx="2" fill="#1F2328" />
        {/* Amber college gate nameplate */}
        <rect x="84" y="27.5" width="68" height="7" rx="3.5" fill="#F2B01E" />

        {/* Gate side fence rails */}
        <line x1="38" y1="54" x2="54" y2="54" stroke="#57606A" strokeWidth="2" />
        <line x1="38" y1="70" x2="54" y2="70" stroke="#57606A" strokeWidth="2" />
        <line x1="182" y1="54" x2="198" y2="54" stroke="#57606A" strokeWidth="2" />
        <line x1="182" y1="70" x2="198" y2="70" stroke="#57606A" strokeWidth="2" />

        {/* Parked idle yellow college bus */}
        <g>
          <path
            d="M64 58C64 53.5817 67.5817 50 72 50H156C161.523 50 166 54.4772 166 60V66L171 71C172.3 72.3 173 74 173 75.8V86C173 88.2091 171.209 90 169 90H68C65.7909 90 64 88.2091 64 86V58Z"
            fill="#F2B01E"
            stroke="#1F2328"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <rect x="78" y="47" width="68" height="3" rx="1.5" fill="#1F2328" />
          <rect x="65.5" y="73" width="106" height="3" fill="#1F2328" />

          {/* Windows */}
          <rect x="71" y="56" width="18" height="13" rx="2.5" fill="#1F2328" />
          <rect x="93" y="56" width="18" height="13" rx="2.5" fill="#1F2328" />
          <rect x="115" y="56" width="18" height="13" rx="2.5" fill="#1F2328" />
          <rect x="137" y="56" width="16" height="13" rx="2.5" fill="#1F2328" />
          <path d="M156 56H162.5L165 69H156V56Z" fill="#1F2328" />

          {/* Subtle idle amber parking light */}
          <motion.rect
            x="169"
            y="78"
            width="4"
            height="5"
            rx="1"
            fill="#FEF6E1"
            stroke="#1F2328"
            strokeWidth="1"
            animate={prefersReduced ? undefined : { opacity: [0.5, 1, 0.5] }}
            transition={
              prefersReduced
                ? undefined
                : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }
            }
          />

          {/* Parked stationary wheels */}
          <circle cx="88" cy="90" r="8.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1.2" />
          <circle cx="88" cy="90" r="3.6" fill="#F2B01E" />
          <circle cx="149" cy="90" r="8.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1.2" />
          <circle cx="149" cy="90" r="3.6" fill="#F2B01E" />
        </g>
      </svg>

      <h3 className="mt-4 font-display text-lg font-bold text-charcoal dark:text-road-white">
        {title}
      </h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-muted dark:text-[#A6ADB6]">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
