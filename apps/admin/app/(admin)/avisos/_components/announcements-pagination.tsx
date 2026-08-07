"use client";

import { useRouter } from "next/navigation";
import { Pagination } from "@repo/ui/pagination";
import {
  buildAnnouncementsHref,
  proximoHref,
  type AnnouncementsListState,
} from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Paginação da lista de avisos.
 *
 * Mesma armadilha da lista de clientes: os `href` da `<Pagination>` são montados
 * no servidor e ficam parados no DOM. Buscar e paginar em seguida descartaria o
 * termo, porque o link da página 2 ainda aponta para o recorte anterior.
 *
 * A interceptação é por delegação, no container: recuperar o número da página do
 * próprio href e remontar o destino é mais barato — e menos invasivo — do que
 * dar ao componente compartilhado uma noção de "estado em voo" que só as listas
 * do painel têm.
 */
export function AnnouncementsPagination({
  state,
  totalPages,
  total,
}: {
  state: AnnouncementsListState;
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
        // Deixa o navegador cuidar de nova aba, nova janela e download.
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
        hrefFor={(p) => buildAnnouncementsHref({ ...state, page: p })}
        label="avisos"
        total={total}
        // Mesma régua de .../clientes/_components/clients-pagination.tsx —
        // `page` sozinho não é filtro (B58).
        filtered={Boolean(state.state) || Boolean(state.kind) || state.q.length > 0}
        // O anúncio vive no campo de busca, que existe nos desfechos em que ESTE
        // componente não existe. Duas regiões vivas fariam o leitor de tela
        // repetir a contagem em frases diferentes.
        announce={false}
      />
    </div>
  );
}
