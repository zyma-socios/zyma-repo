import { Badge } from "@repo/ui/badge";
import { money, nomeDoMes } from "./formato";

/**
 * O HISTÓRICO DE REGRAS DE CUSTO (Sprint 12, D70).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ISTO É UM COMPONENTE, E NÃO UM BLOCO DENTRO DA PÁGINA
 *
 * Enquanto esta lista morava dentro do server component `async` da página, ela
 * era **intestável**: nenhum teste consegue renderizar uma página que exige
 * sessão de admin. A trava que existia renderizava uma RÉPLICA do `<li>` — e a
 * réplica incluía a linha onde o defeito estava, então reverter o conserto na
 * página não acendia teste nenhum (**B292**).
 *
 * O defeito que motivou tudo isto o dono viu no navegador: depois de corrigir a
 * regra de agosto, DUAS linhas apareciam com o selo "vigente". Agora a mesma
 * função que a página renderiza é a que o teste renderiza, e a mutação (voltar
 * a comparar `validFrom`) reprova a suíte.
 *
 * Não é `"use client"` de propósito: não há estado nem evento aqui. Server
 * component puro renderiza no servidor e ainda assim é renderizável pelo
 * Testing Library — mesmo arranjo do `RelatorioCard` do Financeiro.
 */

export interface RegraNoHistorico {
  id: string;
  validFrom: string;
  /** `null` = regra original; preenchido = corrige a regra deste id (D70). */
  corrigeId: string | null;
  note: string | null;
  faixas: { minQty: number; maxQty: number | null; unitCents: number }[];
}

export function HistoricoDeRegras({
  regras,
  vigente,
  periodo,
}: {
  /** Todas as regras da chave, mais nova primeiro. */
  regras: RegraNoHistorico[];
  /**
   * A regra que vale no período exibido — resolvida por `regraVigenteEm`, a
   * função de produção que percorre a cadeia de correções.
   *
   * ⚠️ Recebe o OBJETO, e não só o id, porque quem chama já o tem e porque a
   * comparação precisa ficar visível aqui dentro: é ela que o teste exerce.
   */
  vigente: { id: string } | null;
  /**
   * O mês aberto na tela (AAAA-MM).
   *
   * ⚠️ B274/B316 — SEM ELE, "SEM SELO" QUERIA DIZER DUAS COISAS OPOSTAS.
   *
   * `readRegrasDeCusto` devolve TODAS as regras da chave, e o diálogo convida
   * explicitamente a programar uma regra para o futuro. Uma regra com
   * `validFrom` maior que o mês aberto caía sem selo nenhum, exatamente como as
   * regras VELHAS — num bloco intitulado "Histórico". A lista dizia que algo
   * passado é o que ainda vai valer.
   */
  periodo: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-overline uppercase text-text-2">Histórico</h3>
      <ul className="flex flex-col divide-y divide-border">
        {regras.map((r) => {
          /*
           * ⚠️ O SELO É POR `id`, NUNCA POR `validFrom`.
           *
           * A comparação por mês marcava DUAS linhas como vigentes assim que
           * existisse uma correção — a errada e a que a corrigiu dividem o
           * mesmo mês por construção da D70. A tela dizia que dois preços
           * diferentes valiam ao mesmo tempo, que é exatamente a ambiguidade
           * que o modelo existe para não ter.
           */
          const eVigente = r.id === vigente?.id;
          /*
           * Programada: começa DEPOIS do mês aberto. Comparação de string serve
           * porque `AAAA-MM` ordena lexicograficamente — é a mesma régua que o
           * resto do painel usa para período.
           */
          const eProgramada = r.validFrom > periodo;
          /* Alguém no histórico aponta para esta: ela foi corrigida. */
          const foiCorrigida = regras.some((o) => o.corrigeId === r.id);

          return (
            <li
              key={r.id}
              data-testid={`linha-${r.id}`}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2"
            >
              <span className="min-w-0 text-small text-text-2">
                {r.corrigeId ? "correção de" : "desde"} {nomeDoMes(r.validFrom)}
              </span>
              {/*
                ⚠️ B313 — A ÚNICA LINHA COM COR ERA A QUE NÃO VALE.

                O `badge.tsx` escreve o mapa de papéis do design system:
                `success` = Pronto, `warning` = Em revisão, `info` = Processando,
                `neutral` = Rascunho. Esta lista escolhia `neutral` para
                **vigente** e `warning` para **corrigida** — ou seja, a regra que
                está valendo levava o papel de rascunho, e o âmbar ficava na
                revogada.

                Os dois passam a AA (7,31:1 e 5,06:1 no claro), então nunca foi
                achado de WCAG: é HIERARQUIA. As luminâncias dos dois fundos são
                quase iguais (1,28 × 1,17 no claro), então quem separa as linhas
                é a MATIZ — e numa lista cuja pergunta é *"qual está valendo?"*,
                o olho ia para a resposta errada.
              */}
              {eVigente ? <Badge variant="success">vigente</Badge> : null}
              {/*
                B274/B316 — o selo que faltava. `info` é o papel de
                "Processando" no mapa do design system, e é o mais próximo do que
                isto é: algo em trânsito, que ainda não produz efeito. Nem
                `success` (não está valendo) nem `warning` (não há o que fazer).
              */}
              {eProgramada ? (
                <Badge variant="info">a partir de {nomeDoMes(r.validFrom)}</Badge>
              ) : null}
              {/*
                A corrigida continua na lista, e o selo diz por que ela não vale
                mais. Sumir com ela apagaria o engano — e é o engano que explica,
                meses depois, por que um relatório antigo dizia outra coisa (D70).
              */}
              {/*
                A corrigida vira `neutral`: ela é registro histórico, não um
                estado que pede atenção. O âmbar existe para "olhe isto agora", e
                aqui não há nada a fazer — o que ela precisa é ficar legível e
                fora do caminho. A linha riscada e o "correção de" já dizem o
                resto.
              */}
              {foiCorrigida ? <Badge variant="neutral">corrigida</Badge> : null}
              <span
                className={`ml-auto text-right text-small tabular-nums ${
                  foiCorrigida ? "text-muted line-through" : "text-text"
                }`}
              >
                {r.faixas.length === 1 ? money(r.faixas[0]!.unitCents) : `${r.faixas.length} faixas`}
              </span>
              {r.note ? (
                <span className="w-full break-words text-caption text-muted">{r.note}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
