import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://zymamed.com.br"),
  title: "Zyma | Prontuário com IA que devolve seu tempo",
  description:
    "A Zyma escuta a consulta, escreve o prontuário e emite receitas e atestados prontos para assinar. Você revisa e aprova: menos tela, mais paciente. LGPD by design.",
  icons: { icon: "/brand/zyma-favicon.svg" },
  openGraph: {
    title: "Zyma | Menos tela, mais paciente",
    description:
      "Prontuário eletrônico com IA: a consulta vira prontuário estruturado, receitas e atestados. A autoria é sempre do profissional.",
    locale: "pt_BR",
    type: "website",
  },
};

/**
 * Landing (apps/site): estática, sem auth/DB. Tema segue o sistema
 * (prefers-color-scheme) SEM toggle — o script inline aplica a classe `dark`
 * antes do paint (zero flash, zero dependência). CTAs apontam para o app.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script
          // Tema do sistema antes do 1º paint (sem flash) — único JS global.
          dangerouslySetInnerHTML={{
            __html:
              "try{if(matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
        <link rel="preconnect" href={APP_URL} />
      </head>
      <body className={`${inter.variable} font-sans`}>{children}</body>
    </html>
  );
}
