"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { SortIndicator } from "@repo/ui/table";
import type { ClientSortBy, SortDirection } from "@repo/contracts";
import { estadoAtualDaLista, proximoHref } from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Cabeçalho de coluna ordenável.
 *
 * É client component por um motivo específico: o `href` de um `<Link>`
 * renderizado no servidor fica ASSADO no DOM até o próximo round-trip. Quem
 * digitasse na busca e clicasse aqui em seguida perderia o termo — não por
 * corrida, mas porque o link ainda apontava para um destino montado antes de
 * o termo existir. Os ~100ms entre `mousedown` e `click` cabem inteiros dentro
 * do round-trip da tela, então isso acontecia SEMPRE, não às vezes.
 *
 * O destino real é montado no clique, a partir do estado em voo. O `href`
 * continua no elemento — é o que mantém Ctrl+clique, "abrir em nova aba" e o
 * menu de contexto funcionando; só o clique simples é interceptado.
 */
export function SortHeaderLink({
  coluna,
  hrefInicial,
  direcao,
  children,
}: {
  coluna: ClientSortBy;
  /** Href do render do servidor: serve a nova aba e ao teclado sem JS. */
  hrefInicial: string;
  direcao: SortDirection | "none";
  children: React.ReactNode;
}) {
  const router = useRouter();
  useSincronizaListaUrl();

  function proximaDirecao(): SortDirection {
    const atual = estadoAtualDaLista();
    if (atual.sortBy !== coluna) {
      // Coluna nova começa pela direção mais útil dela: nome em A→Z, data pela
      // mais recente.
      return coluna === "name" ? "asc" : "desc";
    }
    return atual.sortDir === "asc" ? "desc" : "asc";
  }

  return (
    <Link
      href={hrefInicial}
      onClick={(e) => {
        // Deixa o navegador cuidar de nova aba, nova janela e download.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        router.push(proximoHref({ sortBy: coluna, sortDir: proximaDirecao(), page: 1 }));
      }}
      className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 hover:text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      {children}
      <SortIndicator direction={direcao} />
    </Link>
  );
}
