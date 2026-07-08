"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Tema por classe `.dark`; respeita prefers-color-scheme e persiste a escolha. */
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
