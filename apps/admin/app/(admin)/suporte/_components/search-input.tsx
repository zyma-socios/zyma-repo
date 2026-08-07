"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@repo/ui/input";
import { SUPPORT_SEARCH_MAX } from "@repo/contracts";
import {
  estadoAtualDaLista,
  limparNavegacaoPendente,
  parseSupportListState,
  proximoHref,
} from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Busca pelo ASSUNTO do chamado.
 *
 * ⚠️ ASSUNTO, NUNCA O CORPO — e isso é regra de produto, não escopo de tela. O
 * corpo das mensagens pode conter dado de paciente digitado apesar do aviso, e
 * varrê-lo com `contains` espalharia esse conteúdo por plano de query e log
 * lento do banco. Quem precisa achar pelo que foi escrito abre o chamado e lê,
 * com trilha própria (`support.ticket_viewed`).
 *
 * A comparação no servidor é contra `SupportTicket.searchKey`, a coluna
 * derivada: buscar "manutenção" e "manutencao" devolve o MESMO conjunto. Sem
 * ela o B48 voltaria inteiro nesta tela — o sprint 7 resolveu o acento para o
 * nome da CLÍNICA, e só para ele.
 *
 * Espelha o campo das outras duas listas, inclusive nas razões:
 *
 * - debounce de 350ms porque cada leitura é AUDITADA no servidor
 *   (`support.queue_listed` grava o termo) — sem ele, digitar "manutenção"
 *   escreveria dez linhas na trilha para uma intenção só;
 * - `router.replace`, não `push`: buscar não é navegar, e com `push` voltar de
 *   uma busca de oito letras exigiria oito toques no botão de voltar;
 * - o destino sai de `proximoHref`, nunca de `window.location` nem do prop do
 *   servidor: os dois ficam para trás durante o round-trip;
 * - o `blur` despacha na hora, porque sair do campo é o gesto de quem vai mexer
 *   em outro controle — e esperar o timer aí é o que criava a disputa.
 */
const NUM_FMT = new Intl.NumberFormat("pt-BR");

/** Texto do anúncio. `null` = leitura falhou; o banner de erro já fala. */
function anuncioDoResultado(total: number | null): string {
  if (total === null) return "";
  if (total === 0) return "Nenhum chamado encontrado.";
  return total === 1
    ? "1 chamado encontrado."
    : `${NUM_FMT.format(total)} chamados encontrados.`;
}

export function SearchInput({ totalResultados }: { totalResultados: number | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = useId();
  const termoNaUrl = parseSupportListState((k) => searchParams.get(k)).q;
  const [valor, setValor] = useState(termoNaUrl);
  const [isPending, startTransition] = useTransition();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useSincronizaListaUrl();

  /*
   * Zerar ao MONTAR é responsabilidade deste componente porque ele nasce junto
   * com a tela: uma visita nova à fila não pode herdar o que ficou pendurado da
   * visita anterior. Nos outros controles isso seria errado — a paginação, por
   * exemplo, aparece e some conforme o número de páginas, e limpar no mount dela
   * mataria uma intenção legítima em voo.
   */
  useEffect(() => {
    limparNavegacaoPendente();
  }, []);

  // Sincroniza quando a URL muda por fora (voltar/avançar, limpar filtros).
  useEffect(() => {
    setValor(termoNaUrl);
  }, [termoNaUrl]);

  function navegar(termo: string) {
    // `estadoAtualDaLista` inclui a navegação EM VOO: entre a tecla e o disparo
    // cabe outro controle ter navegado, e a URL do navegador só reflete isso
    // depois do round-trip.
    if (termo === estadoAtualDaLista().q) return;
    startTransition(() => {
      router.replace(proximoHref({ q: termo, page: 1 }));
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

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-medium text-text-2">
        Buscar chamado
      </label>
      <div className="relative w-full sm:w-72">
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
          onBlur={despachaAgora}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              despachaAgora();
            }
          }}
          placeholder="Assunto do chamado"
          className="pl-9 pr-9"
          maxLength={SUPPORT_SEARCH_MAX}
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
        Região viva do RESULTADO (WCAG 4.1.3). Mora aqui, e não na paginação,
        porque a `<Pagination>` some do DOM quando há uma página só e o vazio nem
        chega a renderizá-la: quem usa leitor de tela ouviria silêncio exatamente
        nos dois desfechos mais comuns de uma busca.
      */}
      <span aria-live="polite" className="sr-only">
        {isPending ? "Buscando chamados…" : anuncioDoResultado(totalResultados)}
      </span>
    </div>
  );
}
