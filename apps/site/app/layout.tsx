import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@repo/ui/theme";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://zymaclinic.com.br"),
  /*
   * `template` para a próxima página não precisar lembrar do sufixo — e para
   * não haver duas convenções convivendo. Cada página passa só o próprio
   * nome; o "| Zyma" vem daqui.
   */
  title: {
    default: "Zyma | Você atende, a Zyma escreve",
    template: "%s | Zyma",
  },
  /*
   * 133 caracteres. A anterior tinha 175 e truncava no resultado de busca
   * justamente na parte que mais convence — "o áudio é descartado" é a
   * objeção nº 1 de quem grava consulta, e ela sumia atrás das reticências.
   */
  description:
    "A consulta vira prontuário, receita e atestado. Você revisa e aprova — a autoria é sua. O áudio é descartado depois do processamento.",
  icons: {
    icon: [
      { url: "/brand/zyma-favicon.svg", type: "image/svg+xml" },
      { url: "/brand/zyma-favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: "/brand/zyma-icon.svg",
  },
  openGraph: {
    title: "Zyma | Você atende, a Zyma escreve",
    description:
      "Prontuário com IA para consultório: a consulta vira registro estruturado, receita e atestado. Você é sempre o autor, e o áudio é descartado.",
    locale: "pt_BR",
    type: "website",
    siteName: "Zyma",
  },
  /*
   * Card do X/Twitter coerente com o OG. `summary_large_image` porque existe
   * `opengraph-image.tsx` em 1200×630 — sem isto o link sai com miniatura
   * quadrada e o texto some.
   */
  twitter: {
    card: "summary_large_image",
    title: "Zyma | Você atende, a Zyma escreve",
    description:
      "Prontuário com IA para consultório: a consulta vira registro estruturado, receita e atestado. Você é sempre o autor, e o áudio é descartado.",
  },
};

/**
 * Landing (apps/site): estática, sem auth/DB. CTAs apontam para o app.
 *
 * Tema (Épico 17): antes o site só SEGUIA o sistema, por um script inline, sem
 * deixar a pessoa escolher. Agora usa o ThemeProvider de @repo/ui (o mesmo do
 * app, promovido para não duplicar), que persiste a escolha e continua sem
 * flash no primeiro paint.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href={APP_URL} />
      </head>
      <body className={`${inter.variable} font-sans`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
