"use client";

import { motion, useReducedMotion } from "motion/react";
import { Card } from "@repo/ui/card";

/**
 * Card das telas de auth com entrada fade + translate-y 8px / 250ms ease-out
 * (handoff §motion). Com prefers-reduced-motion, só o fade.
 */
export function AuthCard({ children }: { children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
    >
      <Card className="shadow-none lg:shadow-lg lg:shadow-primary/5">
        {children}
      </Card>
    </motion.div>
  );
}
