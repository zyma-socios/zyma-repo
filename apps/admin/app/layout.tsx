import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@repo/ui/theme";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  // Ferramenta interna: sem SEO, sem OG. `robots` explícito para que, mesmo se
  // um dia isto for exposto num domínio, buscadores não indexem o Admin.
  title: {
    default: "Zyma Admin",
    template: "%s | Zyma Admin",
  },
  description: "Painel administrativo interno da Zyma.",
  robots: { index: false, follow: false },
};

/**
 * Layout raiz do apps/admin.
 *
 * Ferramenta interna: reusa os tokens do design system (@repo/ui) e o
 * ThemeProvider (mesmo do web/site) para não flashar tema no primeiro paint.
 * pt-BR, como o resto do produto. Auth e o shell real do painel chegam nos
 * sprints seguintes — aqui fica só a casca.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
