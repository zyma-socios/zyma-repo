"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@repo/ui/input";
import {
  MAX_SEARCH,
  estadoAtualDaLista,
  limparNavegacaoPendente,
  parseClientsState,
  proximoHref,
  sincronizarNavegacaoPendente,
} from "./list-url";

/**
 * Busca textual por nome, slug e CNPJ (A3 do DESIGN-ADMIN).
 *
 * Debounce de 350ms — acima do piso de 300ms do baseline. Cada leitura é
 * AUDITADA no servidor (`organizations.listed` grava o termo), então digitar
 * "Aurora" sem debounce escreveria seis linhas na trilha para uma intenção só.
 *
 * `router.replace`, não `push`: buscar não é navegar. Com `push`, voltar de uma
 * busca de oito letras exigiria oito toques no botão de voltar.
 *
 * ## Por que o destino sai de `proximoHref`, e não da URL
 *
 * Nem do prop do servidor, nem de `window.location`: os dois ficam para trás
 * durante o round-trip (piso de ~255ms nesta tela). O `proximoHref` monta a
 * partir da última intenção registrada, tenha ela commitado ou não — é o que
 * faz este campo enxergar uma ordenação escolhida há 100ms e o cabeçalho
 * enxergar um termo digitado há 100ms.
 *
 * O `blur` complementa: sair do campo despacha na hora em vez de esperar o
 * timer, então o gesto de ir mexer noutro controle não deixa nada pendurado.
 */

const NUM_FMT = new Intl.NumberFormat("pt-BR");

/** Texto do anúncio. `null` = leitura falhou; o banner de erro já fala. */
function anuncioDoResultado(total: number | null): string {
  if (total === null) return "";
  if (total === 0) return "Nenhum cliente encontrado.";
  return total === 1
    ? "1 cliente encontrado."
    : `${NUM_FMT.format(total)} clientes encontrados.`;
}

export function SearchInput({
  totalResultados,
}: {
  /**
   * Quantos clientes o recorte atual devolveu. `null` = a leitura falhou (o
   * banner de erro fala por si).
   */
  totalResultados: number | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = useId();
  const termoNaUrl = parseClientsState((k) => searchParams.get(k)).search;
  const [valor, setValor] = useState(termoNaUrl);
  const [isPending, startTransition] = useTransition();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /*
   * Este componente está sempre montado na lista, então é dele o trabalho de
   * manter a intenção de navegação honesta:
   *
   * - ao MONTAR, zera. Uma visita nova à tela (voltar do detalhe, clicar
   *   "Clientes" no menu) não pode herdar o que ficou pendurado da anterior —
   *   era assim que uma ordenação abandonada voltava sozinha.
   * - a cada mudança de URL, reavalia. É o que CONSOME a intenção no commit,
   *   em vez de deixá-la esperando o próximo controle tropeçar nela.
   */
  useEffect(() => {
    limparNavegacaoPendente();
  }, []);

  /*
   * A chave é a querystring em TEXTO, não o objeto do `useSearchParams`.
   * Depender do objeto rodaria o efeito a cada render (cada chamada devolve
   * uma instância nova), e o `setValor` abaixo apagaria o que a pessoa está
   * digitando, letra a letra.
   */
  const urlKey = searchParams.toString();

  useEffect(() => {
    sincronizarNavegacaoPendente();
  }, [urlKey]);

  // Sincroniza quando a URL muda por fora (voltar/avançar, limpar filtros).
  useEffect(() => {
    setValor(termoNaUrl);
  }, [termoNaUrl]);

  function navegar(termo: string) {
    // `estadoAtualDaLista` inclui a navegação EM VOO: entre a tecla e o
    // disparo cabe outro controle ter navegado, e a URL do navegador só reflete
    // isso depois do round-trip.
    if (termo === estadoAtualDaLista().search) return;
    startTransition(() => {
      // Buscar reseta a página: `?p=4` de outro recorte não sobrevive.
      router.replace(proximoHref({ search: termo, page: 1 }));
    });
  }

  function agendar(termo: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => navegar(termo), 350);
  }

  function despachaAgora() {
    if (timerRef.current) clearTimeout(timerRef.current);
    navegar(valor);
  }

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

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
          onChange={(e) => {
            setValor(e.target.value);
            agendar(e.target.value);
          }}
          // Sair do campo despacha na hora: é o gesto de quem vai mexer em
          // outro controle, e esperar o timer aqui é o que criava a disputa.
          onBlur={despachaAgora}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              despachaAgora();
            }
          }}
          placeholder="Nome, identificador ou CNPJ"
          className="pl-9 pr-9"
          maxLength={MAX_SEARCH}
        />
        {valor ? (
          <button
            type="button"
            onClick={() => {
              setValor("");
              if (timerRef.current) clearTimeout(timerRef.current);
              navegar("");
            }}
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
