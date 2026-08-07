"use client";

import { useId, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_QUEUE_PRIORITY,
  SUPPORT_STATUS_LABEL,
  type AdminSupportSort,
  type SupportCategory,
  type SupportStatus,
} from "@repo/contracts";
import { parseSupportListState, proximoHref } from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Os três seletores da toolbar: status, categoria e ordenação.
 *
 * Todos navegam por `proximoHref` (nunca por `<Link>` montado no servidor nem
 * por `URLSearchParams` do zero) — é o mecanismo do sprint 1, e é o que faz um
 * controle enxergar a escolha do outro antes de o servidor responder. Escrever
 * `router.push('/suporte?status=' + v)` aqui apagaria a busca e a categoria em
 * silêncio, que foi exatamente o bug da lista de clientes.
 *
 * `todos` é um valor real (Radix não aceita `value=""`) que mapeia para "sem
 * filtro" — remove o parâmetro da URL.
 *
 * Mudar qualquer filtro reseta a paginação para 1: manter `?p=7` ao trocar de
 * status cairia numa página que talvez não exista no novo recorte.
 */
const ALL = "todos";

/**
 * A ordem dos status no seletor é a MESMA da fila (`SUPPORT_QUEUE_PRIORITY`):
 * o que exige ação primeiro. Listar em ordem alfabética poria "Fechado" no topo
 * de um filtro que existe para achar o que ainda não foi resolvido.
 */
const STATUS_ORDER: readonly SupportStatus[] = SUPPORT_QUEUE_PRIORITY;

/** PROBLEMA primeiro: é a categoria que mais dói e a mais procurada. */
const CATEGORY_ORDER: SupportCategory[] = ["PROBLEMA", "COBRANCA", "DUVIDA", "SUGESTAO"];

const ORD_LABEL: Record<AdminSupportSort, string> = {
  fila: "Fila (mais antigo sem resposta)",
  recentes: "Mensagem mais recente",
  antigos: "Mensagem mais antiga",
};

/**
 * Classes do gatilho em estado pendente.
 *
 * A opacidade cai no CONTEÚDO (`[&>span]`, `[&>svg]`), NUNCA na caixa. Herança
 * do sprint 1: `opacity` na caixa compõe com a borda, e a borda do campo está no
 * mínimo exato da WCAG 1.4.11 (3,06:1 no claro) — sem folga. A 70% ela cai para
 * 2,11:1 e reprova.
 *
 * E sem `disabled={isPending}`: desabilitar o gatilho enquanto o menu do Radix
 * fecha derruba o foco no `<body>`.
 */
const GATILHO_PENDENTE = "aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70";

export function SupportFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = parseSupportListState((k) => searchParams.get(k));
  const statusId = useId();
  const categoriaId = useId();
  const ordId = useId();
  useSincronizaListaUrl();
  const [isPending, startTransition] = useTransition();

  function navegar(patch: Parameters<typeof proximoHref>[0]) {
    startTransition(() => {
      router.push(proximoHref({ ...patch, page: 1 }));
    });
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label id={statusId} className="text-small font-medium text-text-2">
          Filtrar por status
        </label>
        <Select
          value={state.status ?? ALL}
          onValueChange={(v) =>
            navegar({ status: v === ALL ? null : (v as SupportStatus) })
          }
        >
          <SelectTrigger
            aria-labelledby={statusId}
            aria-busy={isPending}
            className={`w-full sm:w-52 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os status</SelectItem>
            {STATUS_ORDER.map((s) => (
              <SelectItem key={s} value={s}>
                {SUPPORT_STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label id={categoriaId} className="text-small font-medium text-text-2">
          Filtrar por categoria
        </label>
        <Select
          value={state.category ?? ALL}
          onValueChange={(v) =>
            navegar({ category: v === ALL ? null : (v as SupportCategory) })
          }
        >
          <SelectTrigger
            aria-labelledby={categoriaId}
            aria-busy={isPending}
            className={`w-full sm:w-52 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as categorias</SelectItem>
            {CATEGORY_ORDER.map((c) => (
              <SelectItem key={c} value={c}>
                {SUPPORT_CATEGORY_LABEL[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label id={ordId} className="text-small font-medium text-text-2">
          Ordenar por
        </label>
        <Select
          value={state.ord}
          onValueChange={(v) => navegar({ ord: v as AdminSupportSort })}
        >
          <SelectTrigger
            aria-labelledby={ordId}
            aria-busy={isPending}
            className={`w-full sm:w-64 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(ORD_LABEL) as AdminSupportSort[]).map((o) => (
              <SelectItem key={o} value={o}>
                {ORD_LABEL[o]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}
