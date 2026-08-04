"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@repo/ui/input";
import { buildClientsHref, type ClientsListState } from "./list-url";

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
export function SearchInput({ state }: { state: ClientsListState }) {
  const router = useRouter();
  const id = useId();
  const [valor, setValor] = useState(state.search);
  const [isPending, startTransition] = useTransition();
  const primeiroRender = useRef(true);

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
    if (valor === state.search) return;

    const timer = setTimeout(() => {
      startTransition(() => {
        // Buscar reseta a página: `?p=4` de outro recorte não sobrevive.
        router.replace(buildClientsHref({ ...state, search: valor, page: 1 }));
      });
    }, 350);
    return () => clearTimeout(timer);
    // `state` inteiro na dependência re-agendaria a cada render do pai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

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
      {/* A contagem já é anunciada pela paginação; aqui só o estado de espera,
          para quem não vê o spinner saber que a lista está sendo refeita. */}
      <span aria-live="polite" className="sr-only">
        {isPending ? "Buscando clientes…" : ""}
      </span>
    </div>
  );
}
