'use client';

import React, { useCallback, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import clsx from 'clsx';

export interface PullToRefreshBusProps {
  onRefresh: () => Promise<void> | void;
  children: React.ReactNode;
  threshold?: number;
  disabled?: boolean;
  refreshingLabel?: string;
  pullLabel?: string;
  releaseLabel?: string;
  className?: string;
}

const MAX_PULL = 112;

export function PullToRefreshBus({
  onRefresh,
  children,
  threshold = 72,
  disabled = false,
  refreshingLabel = 'Updating bus location...',
  pullLabel = 'Pull down to refresh',
  releaseLabel = 'Release to refresh',
  className,
}: PullToRefreshBusProps) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const startYRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullState, setPullState] = useState<'idle' | 'pulling' | 'ready'>('idle');

  const pullY = useMotionValue(0);
  // Bus reverses gently leftwards as the user pulls down
  const busReverseX = useTransform(pullY, [0, threshold, MAX_PULL], [0, -24, -32]);
  const indicatorOpacity = useTransform(pullY, [0, 18, threshold], [0, 0.7, 1]);
  const wheelRotate = useTransform(pullY, [0, MAX_PULL], [0, -240]);

  const isAtTop = useCallback(() => {
    const el = containerRef.current;
    const containerTop = el ? el.scrollTop <= 0 : true;
    const windowTop = typeof window !== 'undefined' ? window.scrollY <= 0 : true;
    return containerTop && windowTop;
  }, []);

  const resetPull = useCallback(() => {
    setPullState('idle');
    animate(pullY, 0, {
      duration: prefersReduced ? 0.01 : 0.24,
      ease: [0.22, 1, 0.36, 1],
    });
  }, [prefersReduced, pullY]);

  const triggerRefresh = useCallback(async () => {
    setIsRefreshing(true);
    setPullState('idle');
    animate(pullY, 64, {
      duration: prefersReduced ? 0.01 : 0.2,
      ease: [0.22, 1, 0.36, 1],
    });
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
      animate(pullY, 0, {
        duration: prefersReduced ? 0.01 : 0.28,
        ease: [0.22, 1, 0.36, 1],
      });
    }
  }, [onRefresh, prefersReduced, pullY]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || isRefreshing || !isAtTop()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startYRef.current = e.clientY;
    activePointerIdRef.current = e.pointerId;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      disabled ||
      isRefreshing ||
      startYRef.current === null ||
      activePointerIdRef.current !== e.pointerId
    ) {
      return;
    }

    const delta = e.clientY - startYRef.current;
    if (delta <= 0) {
      pullY.set(0);
      setPullState('idle');
      return;
    }

    if (!isAtTop()) {
      startYRef.current = null;
      resetPull();
      return;
    }

    // Damped resistance pull
    const damped = Math.min(MAX_PULL, delta * 0.55);
    pullY.set(damped);
    setPullState(damped >= threshold ? 'ready' : 'pulling');
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    startYRef.current = null;
    activePointerIdRef.current = null;

    if (isRefreshing) return;
    if (pullY.get() >= threshold) {
      void triggerRefresh();
    } else {
      resetPull();
    }
  };

  const statusText = isRefreshing
    ? refreshingLabel
    : pullState === 'ready'
      ? releaseLabel
      : pullLabel;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className={clsx('relative touch-pan-y', className)}
    >
      {/* Pull indicator tray */}
      <motion.div
        style={{ opacity: isRefreshing ? 1 : indicatorOpacity }}
        aria-live="polite"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-center justify-center pt-2"
      >
        <div className="w-44 overflow-hidden rounded-control bg-asphalt px-3 py-2 border border-[#3A3F47]">
          <div className="relative flex items-center justify-center h-8">
            <motion.svg
              width="58"
              height="28"
              viewBox="0 0 80 38"
              fill="none"
              aria-hidden="true"
              style={
                isRefreshing || prefersReduced ? undefined : { x: busReverseX }
              }
              animate={
                isRefreshing && !prefersReduced
                  ? { x: [-28, 36] }
                  : undefined
              }
              transition={
                isRefreshing && !prefersReduced
                  ? { duration: 0.9, ease: 'linear', repeat: Infinity }
                  : undefined
              }
            >
              <rect
                x="6"
                y="6"
                width="62"
                height="22"
                rx="5"
                fill="#F2B01E"
                stroke="#1F2328"
                strokeWidth="2"
              />
              <rect x="12" y="10" width="12" height="8" rx="1.5" fill="#1F2328" />
              <rect x="27" y="10" width="12" height="8" rx="1.5" fill="#1F2328" />
              <rect x="42" y="10" width="12" height="8" rx="1.5" fill="#1F2328" />
              <rect x="57" y="10" width="8" height="8" rx="1.5" fill="#1F2328" />
              <rect x="65" y="21" width="3" height="3.5" rx="0.8" fill="#FFFFFF" />
              <g transform="translate(21, 29)">
                <motion.g
                  style={isRefreshing || prefersReduced ? undefined : { rotate: wheelRotate }}
                  animate={isRefreshing && !prefersReduced ? { rotate: 360 } : undefined}
                  transition={
                    isRefreshing && !prefersReduced
                      ? { duration: 0.45, ease: 'linear', repeat: Infinity }
                      : undefined
                  }
                >
                  <circle cx="0" cy="0" r="5.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1" />
                  <circle cx="0" cy="0" r="2.2" fill="#F2B01E" />
                </motion.g>
              </g>
              <g transform="translate(55, 29)">
                <motion.g
                  style={isRefreshing || prefersReduced ? undefined : { rotate: wheelRotate }}
                  animate={isRefreshing && !prefersReduced ? { rotate: 360 } : undefined}
                  transition={
                    isRefreshing && !prefersReduced
                      ? { duration: 0.45, ease: 'linear', repeat: Infinity }
                      : undefined
                  }
                >
                  <circle cx="0" cy="0" r="5.5" fill="#1F2328" stroke="#FFFFFF" strokeWidth="1" />
                  <circle cx="0" cy="0" r="2.2" fill="#F2B01E" />
                </motion.g>
              </g>
            </motion.svg>
          </div>
          {/* Dashed road line */}
          <div className="mt-0.5 flex items-center justify-between gap-2 overflow-hidden">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className="block h-[2px] w-4 rounded-full bg-road-white/75"
              />
            ))}
          </div>
        </div>
        <span className="mt-1 text-xs font-medium text-ink-muted dark:text-[#A6ADB6]">
          {statusText}
        </span>
      </motion.div>

      {/* Content shifted downward cleanly via GPU transform */}
      <motion.div style={{ y: prefersReduced ? 0 : pullY }}>
        {children}
      </motion.div>
    </div>
  );
}
