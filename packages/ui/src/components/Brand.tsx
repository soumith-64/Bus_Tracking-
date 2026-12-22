'use client';

import React from 'react';
import { BusFront } from 'lucide-react';

export interface BrandProps {
  compact?: boolean;
  dark?: boolean;
}

export function Brand({ compact = false, dark = false }: BrandProps) {
  return (
    <div
      className="flex shrink-0 items-center gap-2.5 whitespace-nowrap"
      aria-label="PSGiTech BusTracking home"
    >
      <span className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[12px] bg-[#6c1d45] text-white shadow-lg shadow-[#6c1d45]/20">
        <span className="absolute inset-x-0 top-0 h-1 bg-[#e7b343]" />
        <BusFront size={21} strokeWidth={2.4} aria-hidden="true" />
      </span>
      {!compact && (
        <div className="shrink-0 leading-none">
          <div className="flex items-baseline whitespace-nowrap">
            <span
              className={
                dark
                  ? 'text-[18px] font-extrabold tracking-[-0.04em] text-[#f2c966]'
                  : 'text-[18px] font-extrabold tracking-[-0.04em] text-[#6c1d45]'
              }
            >
              PSGiTech
            </span>
            <span
              className={
                dark
                  ? 'ml-1 text-[18px] font-extrabold tracking-[-0.04em] text-white'
                  : 'ml-1 text-[18px] font-extrabold tracking-[-0.04em] text-slate-950 dark:text-white'
              }
            >
              BusTracking
            </span>
          </div>
          <span
            className={
              dark
                ? 'mt-1 block text-[8px] font-bold uppercase tracking-[0.18em] text-slate-400'
                : 'mt-1 block text-[8px] font-bold uppercase tracking-[0.18em] text-slate-400'
            }
          >
            Live campus transport
          </span>
        </div>
      )}
    </div>
  );
}
