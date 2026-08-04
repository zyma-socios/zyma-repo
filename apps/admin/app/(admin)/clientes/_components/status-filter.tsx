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
  SUBSCRIPTION_STATUS_LABEL,
  type SubscriptionStatus,
} from "@repo/contracts";
import { buildClientsHref, estadoDaUrlAgora, parseClientsState } from "./list-url";

/**
 * Filtro por status de assinatura (US2). O estado mora na URL (`?status=`), não
 * em React: assim o back do navegador funciona, o link é compartilhável e a
 * lista (server component) revalida sozinha. `todos` é um valor real (Radix não
 * aceita `value=""`) que mapeia para "sem filtro" — remove o param.
 *
 * Mudar o filtro reseta a paginação para a página 1: manter `?p=7` ao trocar de
 * status cairia numa página que talvez não exista no novo recorte.
 */
const ALL = "todos";

/** Ordem do dropdown: "todos" primeiro, PAST_DUE cedo (é o filtro que mais importa). */
const STATUS_ORDER: SubscriptionStatus[] = [
  "ACTIVE",
  "PAST_DUE",
  "TRIALING",
  "INCOMPLETE",
  "CANCELED",
];

export function StatusFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = parseClientsState((k) => searchParams.get(k));
  const labelId = useId();
  const [isPending, startTransition] = useTransition();

  function onChange(next: string) {
    // Preserva busca e ordenação. Antes daqui saía uma URLSearchParams vazia,
    // que apagava os dois em silêncio ao trocar o status.
    const status = next === ALL ? null : (next as SubscriptionStatus);
    startTransition(() => {
      router.push(
        buildClientsHref({
          ...estadoDaUrlAgora(),
          status,
          page: 1,
        }),
      );
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label id={labelId} className="text-small font-medium text-text-2">
        Filtrar por status
      </label>
      {/* Sem `disabled={isPending}`: ver a nota no sort-select — desabilitar o
          gatilho enquanto o menu fecha derruba o foco no `<body>`. */}
      <Select value={state.status ?? ALL} onValueChange={onChange}>
        {/* A opacidade cai no CONTEÚDO, não na caixa: ver a nota no
            sort-select — `opacity` na caixa compõe a borda, que está no mínimo
            exato da WCAG 1.4.11 e não tem folga. */}
        <SelectTrigger
          aria-labelledby={labelId}
          aria-busy={isPending}
          className="w-full sm:w-64 aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos os clientes</SelectItem>
          {STATUS_ORDER.map((status) => (
            <SelectItem key={status} value={status}>
              {SUBSCRIPTION_STATUS_LABEL[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
