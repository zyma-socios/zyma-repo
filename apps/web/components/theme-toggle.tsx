"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

/**
 * Alterna claro/escuro. Renderiza um placeholder estável até montar para não
 * divergir do SSR (o tema só é conhecido no cliente).
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={`inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:border-primary ${className}`}
    >
      {mounted ? (
        isDark ? (
          <Sun aria-hidden className="size-5" strokeWidth={1.5} />
        ) : (
          <Moon aria-hidden className="size-5" strokeWidth={1.5} />
        )
      ) : (
        <span aria-hidden className="size-5" />
      )}
    </button>
  );
}
