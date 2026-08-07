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
  ANNOUNCEMENT_KIND_LABEL,
  ANNOUNCEMENT_STATE_LABEL,
  type AnnouncementKind,
  type AnnouncementSort,
  type AnnouncementState,
} from "@repo/contracts";
import { parseAnnouncementsState, proximoHref } from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Os três seletores da toolbar: estado, tipo e ordenação.
 *
 * Todos navegam por `proximoHref` (nunca por `<Link>` montado no servidor nem
 * por `URLSearchParams` do zero) — é o mecanismo do sprint 1, e é o que faz um
 * controle enxergar a escolha do outro antes de o servidor responder. Escrever
 * `router.push('/avisos?estado=' + v)` aqui apagaria a busca e o tipo em
 * silêncio, que foi exatamente o bug da lista de clientes.
 *
 * `todos` é um valor real (Radix não aceita `value=""`) que mapeia para "sem
 * filtro" — remove o parâmetro da URL.
 *
 * Mudar qualquer filtro reseta a paginação para 1: manter `?p=7` ao trocar de
 * estado cairia numa página que talvez não exista no novo recorte.
 */
const ALL = "todos";

/** PUBLICADO primeiro: é o estado que a operação mais procura. */
const STATE_ORDER: AnnouncementState[] = ["PUBLICADO", "RASCUNHO", "ARQUIVADO"];
const KIND_ORDER: AnnouncementKind[] = ["MANUTENCAO", "NOVIDADE", "AVISO"];

const ORD_LABEL: Record<AnnouncementSort, string> = {
  recentes: "Criados recentemente",
  antigos: "Criados há mais tempo",
  inicio: "Por início da janela",
};

/**
 * Classes do gatilho em estado pendente.
 *
 * A opacidade cai no CONTEÚDO (`[&>span]`, `[&>svg]`), NUNCA na caixa. Herança
 * do sprint 1: `opacity` na caixa compõe com a borda, e a borda do campo está
 * no mínimo exato da WCAG 1.4.11 (3,06:1 no claro) — sem folga. A 70% ela cai
 * para 2,11:1 e reprova.
 *
 * E sem `disabled={isPending}`: desabilitar o gatilho enquanto o menu do Radix
 * fecha derruba o foco no `<body>`.
 */
const GATILHO_PENDENTE = "aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70";

export function AnnouncementFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = parseAnnouncementsState((k) => searchParams.get(k));
  const estadoId = useId();
  const tipoId = useId();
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
        <label id={estadoId} className="text-small font-medium text-text-2">
          Filtrar por estado
        </label>
        <Select
          value={state.state ?? ALL}
          onValueChange={(v) =>
            navegar({ state: v === ALL ? null : (v as AnnouncementState) })
          }
        >
          <SelectTrigger
            aria-labelledby={estadoId}
            aria-busy={isPending}
            className={`w-full sm:w-52 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os estados</SelectItem>
            {STATE_ORDER.map((s) => (
              <SelectItem key={s} value={s}>
                {ANNOUNCEMENT_STATE_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label id={tipoId} className="text-small font-medium text-text-2">
          Filtrar por tipo
        </label>
        <Select
          value={state.kind ?? ALL}
          onValueChange={(v) => navegar({ kind: v === ALL ? null : (v as AnnouncementKind) })}
        >
          <SelectTrigger
            aria-labelledby={tipoId}
            aria-busy={isPending}
            className={`w-full sm:w-52 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os tipos</SelectItem>
            {KIND_ORDER.map((k) => (
              <SelectItem key={k} value={k}>
                {ANNOUNCEMENT_KIND_LABEL[k]}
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
          onValueChange={(v) => navegar({ ord: v as AnnouncementSort })}
        >
          <SelectTrigger
            aria-labelledby={ordId}
            aria-busy={isPending}
            className={`w-full sm:w-56 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(ORD_LABEL) as AnnouncementSort[]).map((o) => (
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
