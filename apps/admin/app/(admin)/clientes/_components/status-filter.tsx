"use client";

import { useId, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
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

export function StatusFilter({ value }: { value: SubscriptionStatus | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const labelId = useId();
  const [isPending, startTransition] = useTransition();

  function onChange(next: string) {
    const params = new URLSearchParams();
    if (next !== ALL) params.set("status", next);
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname);
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label id={labelId} className="text-small font-medium text-text-2">
        Filtrar por status
      </label>
      <Select value={value ?? ALL} onValueChange={onChange} disabled={isPending}>
        <SelectTrigger aria-labelledby={labelId} className="w-full sm:w-64">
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
