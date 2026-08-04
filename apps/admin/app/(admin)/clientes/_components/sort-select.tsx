"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import type { ClientSortBy, SortDirection } from "@repo/contracts";
import { buildClientsHref, type ClientsListState } from "./list-url";

/**
 * Ordenação no CELULAR.
 *
 * Abaixo de 640px a tabela vira cards e o `<thead>` sai do DOM — junto com ele
 * saem os dois links de ordenação, que vivem nos cabeçalhos. Sem este seletor,
 * a ordenação que este sprint acabou de entregar simplesmente não existiria no
 * formato de tela em que o painel mais é aberto. Por isso ele é `sm:hidden`: no
 * desktop seria um segundo controle para a mesma coisa, e dois controles
 * discordando é como estado de UI começa a mentir.
 *
 * As quatro combinações viram quatro opções nomeadas. Um par "campo" +
 * "direção" seria mais elegante e pior de usar: ninguém pensa "cadastro,
 * descendente", pensa "mais recentes primeiro".
 */
type Opcao = {
  valor: string;
  rotulo: string;
  sortBy: ClientSortBy;
  sortDir: SortDirection;
};

const OPCOES: Opcao[] = [
  { valor: "createdAt-desc", rotulo: "Mais recentes", sortBy: "createdAt", sortDir: "desc" },
  { valor: "createdAt-asc", rotulo: "Mais antigos", sortBy: "createdAt", sortDir: "asc" },
  { valor: "name-asc", rotulo: "Nome (A–Z)", sortBy: "name", sortDir: "asc" },
  { valor: "name-desc", rotulo: "Nome (Z–A)", sortBy: "name", sortDir: "desc" },
];

export function SortSelect({ state }: { state: ClientsListState }) {
  const router = useRouter();
  const labelId = useId();
  const [isPending, startTransition] = useTransition();

  function onChange(valor: string) {
    const opcao = OPCOES.find((o) => o.valor === valor);
    if (!opcao) return;
    startTransition(() => {
      // Reordenar volta para a página 1, igual ao clique no cabeçalho.
      router.push(
        buildClientsHref({
          ...state,
          sortBy: opcao.sortBy,
          sortDir: opcao.sortDir,
          page: 1,
        }),
      );
    });
  }

  return (
    <div className="flex flex-col gap-1.5 sm:hidden">
      <label id={labelId} className="text-small font-medium text-text-2">
        Ordenar por
      </label>
      <Select
        value={`${state.sortBy}-${state.sortDir}`}
        onValueChange={onChange}
        disabled={isPending}
      >
        <SelectTrigger aria-labelledby={labelId} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {OPCOES.map((o) => (
            <SelectItem key={o.valor} value={o.valor}>
              {o.rotulo}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
