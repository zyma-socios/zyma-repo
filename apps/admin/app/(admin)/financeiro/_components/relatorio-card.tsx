import { CircleAlert, Info } from "lucide-react";
import { LEDGER_CATEGORY_LABEL, type LedgerCategory, type Relatorio } from "@repo/contracts";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";

/**
 * Um dos dois relatórios do mês (Sprint 9, feature 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O TÍTULO É UMA PERGUNTA, E ISSO NÃO É ESTILO DE TEXTO
 *
 * "DRE" e "DFC" são siglas que só quem já sabe entende — e quem já sabe também
 * entende a pergunta. Quem NÃO sabe olha "DRE" e não tem como descobrir sozinho
 * por que existem dois quadros com números diferentes para o mesmo mês.
 *
 * A régua de dashboards do pacote diz que todo gráfico responde uma pergunta
 * nomeável; aqui vale igual para um quadro de números. O DFC responde "sobrou
 * dinheiro?" e o DRE responde "o negócio dá lucro?" — e é a diferença entre as
 * duas perguntas que explica, sozinha, por que os totais divergem.
 */

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (cents: number) => BRL.format(cents / 100);

export function RelatorioCard({
  titulo,
  pergunta,
  explicacao,
  relatorio,
}: {
  titulo: string;
  pergunta: string;
  explicacao: string;
  relatorio: Relatorio;
}) {
  const { entradasCents, saidasCents, resultadoCents, porCategoria } = relatorio;
  const sobrou = resultadoCents >= 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-h3">
          {titulo}
        </CardTitle>
        <p className="text-small text-text-2">{pergunta}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-caption text-muted">{explicacao}</p>

        <dl className="flex flex-col gap-2">
          <Linha rotulo="Entrou" valor={money(entradasCents)} />
          <Linha rotulo="Saiu" valor={money(saidasCents)} />
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-2">
            <dt className="min-w-0 text-small font-semibold text-text">Resultado</dt>
            {/*
              ⚠️ O SINAL VEM NO TEXTO, não só na cor. Quem não distingue verde de
              vermelho precisa ler "sobrou"/"faltou" — e num relatório financeiro
              essa é a única informação que importa de longe (WCAG 1.4.1).

              ⚠️ `ml-auto text-right` COMO NAS OUTRAS DUAS LINHAS. O conserto do
              B152 tirou o `justify-between` daqui e não pôs nada no lugar: o
              total — o número mais importante do card — era o ÚNICO valor fora
              da coluna de dinheiro, encostado no rótulo enquanto "Entrou" e
              "Saiu" ficavam à direita (medido em 375px: borda direita em 292px
              contra 334px das outras duas). Regressão do próprio conserto.
            */}
            <dd
              className={`ml-auto text-right text-h3 tabular-nums ${sobrou ? "text-primary" : "text-danger"}`}
            >
              {money(Math.abs(resultadoCents))}{" "}
              <span className="text-small font-normal">{sobrou ? "sobrou" : "faltou"}</span>
            </dd>
          </div>
        </dl>

        {porCategoria.length > 0 ? (
          <div className="flex flex-col gap-1">
            <h3 className="text-overline text-muted">Por categoria</h3>
            <dl className="flex flex-col divide-y divide-border">
              {porCategoria.map((l) => (
                <div
                  /*
                    A `key` casa com a CHAVE DO MAPA (`kind:category`), e não só
                    com a categoria: o conserto do B131 passou a chavear por
                    natureza justamente para a mesma categoria poder aparecer
                    nos dois lados. Com `key={l.category}` as duas linhas
                    dividiriam a chave, e o React reusaria a errada.
                  */
                  key={`${l.kind}:${l.category}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
                >
                  <dt className="min-w-0 break-words text-small text-text-2">
                    {LEDGER_CATEGORY_LABEL[l.category as LedgerCategory]}
                  </dt>
                  {/*
                    ⚠️ O SINAL É O CONSERTO DO B131. Sem ele, receita e custo
                    apareciam na mesma lista ordenada por tamanho, e a maior
                    RECEITA liderava um quadro que o olho lê como despesas. O
                    `+`/`−` é o canal textual; a cor apenas acompanha.
                  */}
                  <dd
                    className={`ml-auto text-right text-small tabular-nums ${l.kind === "RECEITA" ? "text-primary" : "text-text"}`}
                  >
                    {l.kind === "RECEITA" ? "+" : "−"} {money(l.totalCents)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <p className="text-small text-text-2">Nenhum lançamento neste mês.</p>
        )}

        {/*
          ⚠️ AS DUAS RESSALVAS EXISTEM PARA O TOTAL NÃO MENTIR POR OMISSÃO.

          Estorno: sem esta linha, o total muda entre duas aberturas da tela sem
          explicação — é a diferença entre um número que caiu e um número que
          caiu POR UM MOTIVO.

          Moeda: somar moedas diferentes é a mentira mais silenciosa que um
          relatório financeiro conta, porque o número sai plausível. Se algo
          ficou de fora, quem lê precisa saber ANTES de usar o total.
        */}
        {relatorio.estornadosIgnorados > 0 ? (
          <Ressalva
            icone={Info}
            texto={`${relatorio.estornadosIgnorados} lançamento(s) estornado(s) neste período não entram no total.`}
          />
        ) : null}
        {relatorio.ignoradosPorMoeda > 0 ? (
          <Ressalva
            grave
            icone={CircleAlert}
            texto={`${relatorio.ignoradosPorMoeda} lançamento(s) em outra moeda ficaram de FORA — o total está incompleto.`}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <dt className="min-w-0 text-small text-text-2">{rotulo}</dt>
      <dd className="ml-auto text-right text-small tabular-nums text-text">{valor}</dd>
    </div>
  );
}

function Ressalva({
  icone: Icone,
  texto,
  grave = false,
}: {
  icone: typeof Info;
  texto: string;
  grave?: boolean;
}) {
  return (
    <p
      className={`flex items-start gap-2 text-caption ${grave ? "text-warning-strong" : "text-muted"}`}
    >
      <Icone aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
      <span className="break-words">{texto}</span>
    </p>
  );
}

/** Formata centavos como moeda — exportado para as outras peças da aba. */
export { money };
