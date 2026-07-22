import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { AppToaster } from "@/components/app-toaster";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "Zyma | Menos tela, mais paciente",
    template: "%s | Zyma",
  },
  description:
    "Prontuário assistido por IA para clínicas. A autoria é sempre do profissional.",
  /*
   * ⚠️ NOINDEX EM TODO O APP (Épico 26).
   *
   * Este é o dashboard autenticado: atrás dele há prontuário, nome de
   * paciente e documento clínico. Uma rota de paciente no Google seria o pior
   * incidente de privacidade que este produto pode ter — e não precisa de
   * falha de autenticação para acontecer: basta um crawler descobrir a URL por
   * um link externo.
   *
   * O `robots.txt` (app/robots.ts) é a primeira camada, mas ele é só uma
   * convenção: não impede indexação de URL descoberta por link. Este meta é a
   * segunda, e é a que o buscador obedece de verdade.
   *
   * `nocache`, `noimageindex` e `max-snippet: -1`… não: aqui é tudo negado.
   * `noarchive` para não ficar cópia em cache, e `nosnippet` para nem trecho
   * aparecer se algo escapar.
   */
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  icons: {
    icon: [
      { url: "/brand/zyma-favicon.svg", type: "image/svg+xml" },
      { url: "/brand/zyma-favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: "/brand/zyma-icon.svg",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Zyma", statusBarStyle: "default" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans`}>
        <ThemeProvider>
          {children}
          <AppToaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
