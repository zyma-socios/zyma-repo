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

/**
 * Seletor de período do Início (sprint 5).
 *
 * O baseline `tipo_ui=dashboard` pede um filtro global de período afetando os
 * widgets. Aqui ele afeta os que PODEM ser afetados, e a tela diz quais são:
 * consultas/custo e novos clientes têm período de verdade no banco; MRR e
 * assinaturas ativas descrevem o AGORA e não mudam com a escolha — a linha
 * "instantâneo" no card é o que impede alguém de ler um número de julho achando
 * que é de junho.
 *
 * Estado na URL (`?periodo=`), como todo recorte deste painel: link
 * compartilhável, botão voltar funcionando e o server component relendo sozinho.
 *
 * SEM `disabled={isPending}`, e não é descuido — é o mesmo achado do
 * `sort-select.tsx`: o Radix devolve o foco ao gatilho ao fechar, e num elemento
 * já desabilitado o `focus()` é no-op, jogando o foco no `<body>` (WCAG 2.4.3).
 * `aria-busy` sinaliza a pendência sem tirar o foco de ninguém.
 */
export function PeriodSelect({
  periodo,
  opcoes,
  base = "/",
}: {
  periodo: string;
  /** `{ valor: "2026-08", rotulo: "agosto de 2026" }`, do mais recente ao antigo. */
  opcoes: { valor: string; rotulo: string }[];
  /**
   * A rota que recebe o `?periodo=` — o Início por padrão.
   *
   * ⚠️ Ganhou a prop no sprint 7, quando `/financeiro/ia` passou a precisar do
   * MESMO seletor. A alternativa era copiar o componente, e a cópia levaria
   * junto as duas lições que estão nos comentários abaixo (a opacidade que não
   * pode cair na borda e o `disabled` que rouba o foco) — que é exatamente como
   * elas envelhecem em silêncio numa das cópias. Ver o `formato.ts` dos custos,
   * que existe pelo mesmo motivo.
   */
  base?: string;
}) {
  const router = useRouter();
  const labelId = useId();
  const [isPending, startTransition] = useTransition();

  function onChange(valor: string) {
    startTransition(() => {
      // O mês corrente é o padrão: não suja a URL com o que já é o default.
      const href = valor === opcoes[0]?.valor ? base : `${base}?periodo=${valor}`;
      router.push(href);
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label id={labelId} className="text-small font-medium text-text-2">
        Período
      </label>
      <Select value={periodo} onValueChange={onChange}>
        {/* A opacidade cai no CONTEÚDO, não na caixa: `opacity` no elemento
            inteiro compõe também a BORDA, que está no mínimo exato da 1.4.11 e
            não tem folga para perder. Mesma razão registrada no theme.css. */}
        <SelectTrigger
          aria-labelledby={labelId}
          aria-busy={isPending}
          className="w-full sm:w-56 aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opcoes.map((o) => (
            <SelectItem key={o.valor} value={o.valor}>
              {o.rotulo}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
