import type { MetadataRoute } from "next";

/**
 * Web app manifest do site institucional (Épico 26, Bloco 4).
 *
 * Aqui ele não existe para instalação — ninguém instala uma landing page — e
 * sim para o preview no celular: ao compartilhar o link, o sistema usa nome,
 * ícone e cor daqui.
 *
 * Cores em hex à mão pelo mesmo motivo do app: manifest é lido pelo sistema
 * operacional, que não interpreta CSS var. Espelham `--bg` e `--primary` do
 * tema claro em `packages/ui/src/styles/theme.css`.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Zyma — você atende, a Zyma escreve",
    short_name: "Zyma",
    description:
      "Prontuário assistido por IA para clínicas e consultórios. A autoria é sempre do profissional de saúde.",
    start_url: "/",
    display: "browser",
    lang: "pt-BR",
    background_color: "#f7faf5",
    theme_color: "#006948",
    icons: [
      { src: "/brand/zyma-favicon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/brand/zyma-favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
  };
}
