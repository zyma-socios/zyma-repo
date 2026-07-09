"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * Reveal de seção (handoff §10): fade + translate-y 8px com stagger por índice.
 * Com prefers-reduced-motion vira só fade.
 */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: React.ReactNode;
  index?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut", delay: index * 0.06 }}
    >
      {children}
    </motion.div>
  );
}
