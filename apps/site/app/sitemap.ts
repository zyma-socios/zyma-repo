import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/app-url";

/**
 * Sitemap GERADO a partir do sistema de arquivos (Épico 26, Bloco 5).
 *
 * Antes era uma lista escrita à mão com seis entradas. O problema não é o
 * trabalho de manter: é que uma página nova simplesmente **não entra**, e
 * ninguém percebe — não há erro, não há teste que falhe, a página só nunca
 * aparece na busca. Mesma classe da tabela de planos escrita à mão que o
 * Épico 21 removeu.
 *
 * A varredura acha todo `page.tsx` dentro de `app/`, ignorando:
 *   - grupos de rota `(...)` — não viram URL, mas o conteúdo dentro sim;
 *   - segmentos dinâmicos `[...]` — não dá para enumerar sem dados;
 *   - `_privadas` e `api/`.
 *
 * Roda no build (Node), então custo zero em runtime.
 */

/** Prioridade e frequência por rota; rota nova sem entrada usa o padrão. */
const PESOS: Record<
  string,
  { priority: number; changeFrequency: "weekly" | "monthly" }
> = {
  "/": { priority: 1, changeFrequency: "weekly" },
  "/planos": { priority: 0.9, changeFrequency: "weekly" },
  "/sobre": { priority: 0.6, changeFrequency: "monthly" },
  "/contato": { priority: 0.5, changeFrequency: "monthly" },
  "/privacidade": { priority: 0.3, changeFrequency: "monthly" },
  "/termos": { priority: 0.3, changeFrequency: "monthly" },
};
const PADRAO = { priority: 0.5, changeFrequency: "monthly" as const };

function rotasPublicas(dir: string, prefixo = ""): string[] {
  const achadas: string[] = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (entrada.isFile()) {
      if (entrada.name === "page.tsx") achadas.push(prefixo || "/");
      continue;
    }
    if (!entrada.isDirectory()) continue;
    const nome = entrada.name;
    if (nome.startsWith("[") || nome.startsWith("_") || nome === "api") continue;
    const ehGrupo = nome.startsWith("(") && nome.endsWith(")");
    achadas.push(
      ...rotasPublicas(join(dir, nome), ehGrupo ? prefixo : `${prefixo}/${nome}`),
    );
  }
  return achadas;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const rotas = [...new Set(rotasPublicas(join(process.cwd(), "app")))].sort((a, b) =>
    a === "/" ? -1 : b === "/" ? 1 : a.localeCompare(b),
  );
  return rotas.map((rota) => ({
    url: `${SITE_URL}${rota}`,
    lastModified: now,
    ...(PESOS[rota] ?? PADRAO),
  }));
}
