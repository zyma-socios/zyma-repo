import type { MetadataRoute } from "next";

/**
 * Web app manifest do dashboard (Épico 26, Bloco 4).
 *
 * Serve para instalação na tela inicial e para o celular mostrar ícone e cor
 * certos — o público abre isto entre consultas, e um atalho genérico com
 * quadrado branco não parece software clínico.
 *
 * ⚠️ As cores são os hexes dos tokens, escritos à mão. É a mesma exceção já
 * documentada da imagem OG: o manifest é lido pelo SISTEMA OPERACIONAL, que
 * não interpreta CSS var. Se `--bg` ou `--primary` mudarem no
 * `packages/ui/src/styles/theme.css`, estes dois valores mudam junto — não há
 * como derivar.
 *
 * `display: "standalone"` e não `fullscreen`: esconder a barra de status num
 * app clínico tira a hora do médico, que é informação de trabalho.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Zyma — prontuário assistido",
    short_name: "Zyma",
    description:
      "Prontuário assistido por IA para clínicas. A autoria é sempre do profissional.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "pt-BR",
    /* --bg e --primary do tema claro (theme.css). */
    background_color: "#f7faf5",
    theme_color: "#006948",
    icons: [
      { src: "/brand/zyma-app-icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/brand/zyma-app-icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/brand/zyma-app-icon-1024.png",
        sizes: "1024x1024",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
