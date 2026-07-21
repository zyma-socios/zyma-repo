"use client";

import { useEffect, useState } from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "./cn";

/**
 * Tema claro/escuro compartilhado entre apps/web e apps/site (Épico 17).
 *
 * Antes isto vivia só no apps/web e o site nem tinha alternância: ele seguia
 * `prefers-color-scheme` por um script inline, sem deixar a pessoa escolher.
 * Promovido para cá em vez de duplicado, para não existir um segundo sistema
 * de tema no monorepo.
 *
 * Sem flash no primeiro paint: o next-themes injeta um script que aplica a
 * classe `dark` no <html> ANTES do primeiro paint, lendo localStorage e caindo
 * em prefers-color-scheme. Os tokens de theme.css são todos por classe, então
 * a troca é instantânea.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}

/**
 * Alterna claro/escuro. Renderiza um placeholder estável até montar, para não
 * divergir do SSR (o tema resolvido só é conhecido no cliente).
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
        className,
      )}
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
