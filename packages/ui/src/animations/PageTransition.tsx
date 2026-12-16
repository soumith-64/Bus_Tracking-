'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';

export interface PageTransitionProps {
  children: React.ReactNode;
  transitionKey?: string;
  className?: string;
}

export function PageTransition({
  children,
  transitionKey,
  className,
}: PageTransitionProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      key={transitionKey}
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
      transition={{
        duration: prefersReduced ? 0.01 : 0.24,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={clsx('w-full', className)}
    >
      {children}
    </motion.div>
  );
}
