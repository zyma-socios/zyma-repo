"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@repo/ui/input";
import { buildClientsHref, type ClientsListState } from "./list-url";

const NUM_FMT = new Intl.NumberFormat("pt-BR");

/** Texto do anúncio. `null` = leitura falhou; o banner de erro já fala. */
function anuncioDoResultado(total: number | null): string {
  if (total === null) return "";
  if (total === 0) return "Nenhum cliente encontrado.";
  return total === 1
    ? "1 cliente encontrado."
    : `${NUM_FMT.format(total)} clientes encontrados.`;
}

/**
 * Busca textual por nome, slug e CNPJ (A3 do DESIGN-ADMIN).
 *
 * Debounce de 350ms — acima do piso de 300ms do baseline de listagem. Cada
 * tecla dispara uma leitura AUDITADA no servidor (`organizations.listed`
 * grava o termo), então digitar "Aurora" sem debounce escreveria seis linhas
 * na trilha de auditoria para uma única intenção.
 *
 * `router.replace`, não `push`: buscar não é navegar. Com `push`, voltar de
 * uma busca de oito letras exigiria oito toques no botão de voltar.
 */
export function SearchInput({
  state,
  totalResultados,
}: {
  state: ClientsListState;
  /**
   * Quantos clientes o recorte atual devolveu. `null` = a leitura falhou (o
   * banner de erro fala por si).
   */
  totalResultados: number | null;
}) {
  const router = useRouter();
  const id = useId();
  const [valor, setValor] = useState(state.search);
  const [isPending, startTransition] = useTransition();
  const primeiroRender = useRef(true);

  /*
   * O timer precisa ler o estado ATUAL da lista, não o do render em que a
   * tecla foi digitada.
   *
   * Sem este ref, o callback fechava sobre o `state` antigo: quem digitasse e
   * clicasse em ordenar (ou trocasse o status) dentro dos 350ms via a escolha
   * ser desfeita quando o timer disparasse com a URL velha. É o mesmo bug que
   * o `buildClientsHref` veio matar no filtro de status, reentrando pela porta
   * do closure. Manter `state` nas dependências não serve: re-agendaria o
   * debounce a cada render do pai, e o efeito nunca dispararia.
   */
  const stateRef = useRef(state);
  stateRef.current = state;

  // Sincroniza quando a URL muda por fora (voltar/avançar, limpar filtros).
  useEffect(() => {
    setValor(state.search);
  }, [state.search]);

  useEffect(() => {
    // Não dispara navegação no primeiro render: a página já veio do servidor
    // com este termo, e re-navegar recarregaria a lista à toa.
    if (primeiroRender.current) {
      primeiroRender.current = false;
      return;
    }
    if (valor === stateRef.current.search) return;

    const timer = setTimeout(() => {
      startTransition(() => {
        // Buscar reseta a página: `?p=4` de outro recorte não sobrevive.
        router.replace(buildClientsHref({ ...stateRef.current, search: valor, page: 1 }));
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [valor, router]);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-medium text-text-2">
        Buscar cliente
      </label>
      <div className="relative w-full sm:w-80">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          strokeWidth={1.75}
        />
        <Input
          id={id}
          type="search"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="Nome, identificador ou CNPJ"
          className="pl-9 pr-9"
          maxLength={100}
        />
        {valor ? (
          <button
            type="button"
            onClick={() => setValor("")}
            className="toque-44 absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-muted hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <X aria-hidden className="size-4" strokeWidth={2} />
            <span className="sr-only">Limpar busca</span>
          </button>
        ) : null}
      </div>
      {/*
        Região viva do RESULTADO (WCAG 2.1 4.1.3).

        Ela mora aqui, e não na paginação, porque a `<Pagination>` some do DOM
        quando há uma página só (`totalPages <= 1`) e o vazio nem chega a
        renderizá-la: quem usa leitor de tela ouvia "Buscando clientes…" e
        depois silêncio exatamente nos dois desfechos mais comuns de uma busca
        — zero resultados e um punhado deles. Este `<span>` é client component
        e sobrevive à navegação entre recortes, que é o que faz o leitor de
        tela perceber a MUDANÇA de texto e anunciá-la.
      */}
      <span aria-live="polite" className="sr-only">
        {isPending ? "Buscando clientes…" : anuncioDoResultado(totalResultados)}
      </span>
    </div>
  );
}
