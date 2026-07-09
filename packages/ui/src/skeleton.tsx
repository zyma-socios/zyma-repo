import * as React from "react";
import { cn } from "./cn";

/* Skeleton — DS §2.9: pulso sutil em surface-2; estático com reduced-motion. */
export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-pulse rounded-md bg-surface-2 motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}
