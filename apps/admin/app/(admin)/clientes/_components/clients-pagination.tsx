"use client";

import { useRouter } from "next/navigation";
import { Pagination } from "@repo/ui/pagination";
import { buildClientsHref, proximoHref, type ClientsListState } from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Paginação da lista de clientes.
 *
 * Mesmo problema do cabeçalho ordenável: os `href` da `<Pagination>` são
 * montados no servidor e ficam parados no DOM. Buscar e paginar em seguida
 * descartava o termo, porque o link da página 2 ainda apontava para o recorte
 * anterior.
 *
 * Aqui a interceptação é por delegação, no container: recuperar o número da
 * página do próprio href e remontar o destino é bem mais barato — e menos
 * invasivo — do que dar ao componente compartilhado uma noção de "estado em
 * voo" que só esta tela tem.
 */
export function ClientsPagination({
  state,
  totalPages,
  total,
}: {
  state: ClientsListState;
  totalPages: number;
  total: number;
}) {
  const router = useRouter();
  useSincronizaListaUrl();

  return (
    <div
      onClickCapture={(e) => {
        const alvo = (e.target as HTMLElement).closest("a");
        if (!alvo) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

        const destino = new URL(alvo.getAttribute("href") ?? "", window.location.origin);
        const p = Number.parseInt(destino.searchParams.get("p") ?? "1", 10);
        if (!Number.isFinite(p) || p < 1) return;

        e.preventDefault();
        router.push(proximoHref({ page: p }));
      }}
    >
      <Pagination
        page={state.page}
        totalPages={totalPages}
        hrefFor={(p) => buildClientsHref({ ...state, page: p })}
        label="clientes"
        total={total}
        // `page > 1` NÃO conta como recorte aqui — folhear páginas não é
        // filtrar. É a mesma régua que .../clientes/page.tsx usa para o
        // vazio, menos a página (B58).
        filtered={Boolean(state.status) || state.search.length > 0}
        // O anúncio vive no campo de busca, que existe nos desfechos em que
        // ESTE componente não existe. Duas regiões vivas fariam o leitor de
        // tela repetir a contagem em frases diferentes.
        announce={false}
      />
    </div>
  );
}
