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
import type { ClientSortBy, SortDirection } from "@repo/contracts";
import { parseClientsState, proximoHref } from "./list-url";
import { useSincronizaListaUrl } from "./use-sincroniza-lista";

/**
 * Ordenação onde NÃO HÁ CABEÇALHO PARA CLICAR.
 *
 * Abaixo de 640px a tabela vira cards e o `<thead>` sai do DOM — junto com ele
 * saem os dois links de ordenação, que vivem nos cabeçalhos. Sem este seletor,
 * a ordenação simplesmente não existiria no formato de tela em que o painel
 * mais é aberto.
 *
 * ⚠️ SPRINT 5: o corte virou `xl:hidden` (era `sm:hidden`). A densidade do B49
 * tirou a coluna "Cadastro" da tabela abaixo de 1280px, e o link de ordenar por
 * data mora no cabeçalho dela — entre 640 e 1280px a ordenação por cadastro
 * ficaria inalcançável. O critério do componente não mudou, só ficou explícito:
 * ele existe exatamente na faixa em que falta cabeçalho. Acima de 1280px
 * continua escondido, porque dois controles para a mesma coisa é como estado de
 * UI começa a mentir.
 *
 * As quatro combinações viram quatro opções nomeadas. Um par "campo" +
 * "direção" seria mais elegante e pior de usar: ninguém pensa "cadastro,
 * descendente", pensa "mais recentes primeiro".
 */
export type Opcao = {
  valor: string;
  rotulo: string;
  sortBy: ClientSortBy;
  sortDir: SortDirection;
};

export const SORT_OPTIONS: Opcao[] = [
  { valor: "createdAt-desc", rotulo: "Mais recentes", sortBy: "createdAt", sortDir: "desc" },
  { valor: "createdAt-asc", rotulo: "Mais antigos", sortBy: "createdAt", sortDir: "asc" },
  { valor: "name-asc", rotulo: "Nome (A–Z)", sortBy: "name", sortDir: "asc" },
  { valor: "name-desc", rotulo: "Nome (Z–A)", sortBy: "name", sortDir: "desc" },
  /*
   * ☠️ SPRINT 7 — SEM ESTAS DUAS, A COLUNA NOVA REABRE O B49.
   *
   * "IA (mês)" só existe na tabela a partir de `xl`, e o link de ordenar por ela
   * mora no cabeçalho DELA. Entre 640 e 1280px o cabeçalho não está no DOM:
   * ordenar por consumo ficaria inalcançável em toda a faixa de tablet e
   * notebook pequeno — exatamente o buraco que este componente foi promovido de
   * `sm:hidden` para `xl:hidden` para fechar, uma vez.
   *
   * ⛔ Coluna nova a partir de `xl` entra AQUI no mesmo commit. É a metade que
   * some do checklist porque a tela de quem desenvolve tem 1440px.
   */
  { valor: "ia-desc", rotulo: "Mais consumo de IA", sortBy: "ia", sortDir: "desc" },
  { valor: "ia-asc", rotulo: "Menos consumo de IA", sortBy: "ia", sortDir: "asc" },
];

export function SortSelect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = parseClientsState((k) => searchParams.get(k));
  const labelId = useId();
  useSincronizaListaUrl();
  const [isPending, startTransition] = useTransition();

  function onChange(valor: string) {
    const opcao = SORT_OPTIONS.find((o) => o.valor === valor);
    if (!opcao) return;
    startTransition(() => {
      // Reordenar volta para a página 1, igual ao clique no cabeçalho. O
      // `proximoHref` parte da última intenção registrada — um termo digitado
      // há 200ms conta, mesmo que o servidor ainda não tenha respondido.
      router.push(
        proximoHref({ sortBy: opcao.sortBy, sortDir: opcao.sortDir, page: 1 }),
      );
    });
  }

  return (
    <div className="flex flex-col gap-1.5 xl:hidden">
      <label id={labelId} className="text-small font-medium text-text-2">
        Ordenar por
      </label>
      {/*
        SEM `disabled={isPending}`, e isto não é descuido.

        O Radix repassa a prop ao `disabled` nativo do gatilho, e ao fechar o
        menu ele tenta devolver o foco para lá (`trigger?.focus()`). Num
        elemento já desabilitado o `focus()` é no-op — o foco cai no `<body>`
        (medido). Quem usa teclado escolhe a ordenação, perde a posição de
        leitura, não ouve nada (a contagem não mudou) e precisa varrer o
        documento do começo. WCAG 2.4.3, no único controle de ordenação que o
        celular tem. `aria-busy` sinaliza a pendência sem tirar o foco.
      */}
      <Select value={`${state.sortBy}-${state.sortDir}`} onValueChange={onChange}>
        {/*
          A opacidade cai no CONTEÚDO, não na caixa. `opacity` no elemento
          inteiro compõe também a BORDA, e a borda do campo está calibrada em
          3,49:1 (claro) / 3,31:1 (escuro) sobre `--surface` — recalibrada no
          sprint 5 pelo B66, mas ainda longe de sobreviver a uma composição de
          70%, que derruba qualquer um dos dois abaixo de 3:1. No claro o fundo do
          campo é branco sobre um `--bg` quase branco, então a borda é a ÚNICA
          coisa que identifica o campo — a mesma razão registrada no theme.css.
          E a isenção de "componente inativo" da 1.4.11 não vale aqui: manter o
          gatilho ATIVO durante a pendência é justamente o ponto do `aria-busy`.
        */}
        <SelectTrigger
          aria-labelledby={labelId}
          aria-busy={isPending}
          className="w-full aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORT_OPTIONS.map((o) => (
            <SelectItem key={o.valor} value={o.valor}>
              {o.rotulo}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
