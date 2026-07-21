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
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://zymamed.com.br"),
  title: "Zyma | Você atende, a Zyma escreve",
  description:
    "A consulta é gravada, transcrita e vira prontuário estruturado, com receita e atestado prontos. Você revisa, edita e aprova. O áudio é descartado depois do processamento.",
  icons: { icon: "/brand/zyma-favicon.svg" },
  openGraph: {
    title: "Zyma | Você atende, a Zyma escreve",
    description:
      "Prontuário com IA para consultório: a consulta vira registro estruturado, receita e atestado. Você é sempre o autor, e o áudio é descartado.",
    locale: "pt_BR",
    type: "website",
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
