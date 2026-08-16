import { CalendarClock, Landmark, TriangleAlert } from "lucide-react";
import { SALDO_VELHO_DIAS, type CapitalDeGiro } from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";

/**
 * O CAPITAL DE GIRO (Sprint 13) — as três leituras num card só.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE CARD NÃO PERTENCE AO MÊS QUE ESTÁ NA TELA
 *
 * É o único bloco desta página assim, e por isso ele fica ACIMA da navegação
 * de mês, com a data da observação em toda leitura derivada. "Quanto tem no
 * banco" é pergunta de HOJE: navegar para julho não faz o saldo voltar a
 * julho, e um card idêntico logo abaixo do seletor de mês seria lido como se
 * fizesse.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ AS TRÊS LEITURAS JUNTAS FOI ESCOLHA DO DONO (Opção C, 14/08/2026)
 *
 * Foram oferecidas três formas: só "aguenta N meses" (A), só "quanto deixar
 * parado" (B), e as duas lado a lado com o saldo (C). As duas primeiras foram
 * descartadas — cada uma sozinha responde metade da pergunta, e a metade que
 * falta é justamente a que muda a decisão.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ NENHUMA AUSÊNCIA VIRA ZERO, E ESSA É A REGRA DURA DA TELA
 *
 * "R$ 0,00 em caixa" diz que a empresa quebrou. "0 meses de folga" diz que ela
 * fecha amanhã. As duas são afirmações graves, e nenhuma delas é o que
 * aconteceu quando o que houve foi ninguém ter digitado o saldo. Toda ausência
 * aqui mostra um traço e A FRASE que diz o que fazer.
 */

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (c: number) => BRL.format(c / 100);

const DIA = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

/**
 * "8,4 meses" — uma casa decimal, e ela não é enfeite.
 *
 * Arredondar para inteiro transformaria 8,9 e 8,1 no mesmo "8", e a diferença
 * entre eles é quase um mês de folga. Duas casas seriam precisão fingida sobre
 * um divisor que é média de poucos meses.
 */
function meses(n: number): string {
  return `${n.toFixed(1).replace(".", ",")} ${n >= 2 ? "meses" : "mês"}`;
}

export function CapitalDeGiroCard({
  dados,
  acao,
}: {
  dados: CapitalDeGiro;
  /** O botão que abre o diálogo de informar saldo — injetado por ser cliente. */
  acao: React.ReactNode;
}) {
  const {
    saldoCents,
    observadoEm,
    diasDesdeAObservacao,
    metaMeses,
    custoMedioMensalCents,
    mesesNaMedia,
    mesesDeFolga,
    faltaParaMetaCents,
  } = dados;

  const velho = diasDesdeAObservacao !== null && diasDesdeAObservacao >= SALDO_VELHO_DIAS;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle as="h2" className="text-h3">
              Capital de giro
            </CardTitle>
            {/*
              ⚠️ A DATA DA OBSERVAÇÃO É PARTE DO NÚMERO, não um detalhe de
              rodapé. Sem ela, em três meses alguém decide um repasse com o
              saldo de agosto — e o card não teria dito nada de errado.
            */}
            <p className="text-small text-text-2">
              {observadoEm === null ? (
                "Quanto tem no banco hoje — o único número desta tela que não é medido."
              ) : (
                <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <CalendarClock aria-hidden className="size-3.5 shrink-0" strokeWidth={1.5} />
                  Saldo observado em {DIA.format(observadoEm)}
                  {velho ? <Badge variant="warning">desatualizado</Badge> : null}
                </span>
              )}
            </p>
          </div>
          {acao}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {/*
          ⚠️ O AVISO DE SALDO VELHO É UM ALERTA, e não um texto apagado.

          Passados 45 dias, o número continua sendo exibido — sumir com ele
          seria pior, porque a pessoa perderia a única referência que tem. O que
          muda é o card parar de apresentá-lo como fato corrente.
        */}
        {velho ? (
          <Alert>
            <TriangleAlert aria-hidden />
            <AlertDescription>
              Este saldo tem {diasDesdeAObservacao} dias. As três leituras abaixo
              valem para aquele dia, não para hoje — confira o extrato antes de
              decidir repasse.
            </AlertDescription>
          </Alert>
        ) : null}

        <dl className="grid gap-4 sm:grid-cols-3">
          <Leitura
            rotulo="Em caixa"
            valor={saldoCents === null ? null : money(saldoCents)}
            vazio="Informe o saldo para calcular."
            icone={Landmark}
          />
          <Leitura
            rotulo="Folga"
            valor={mesesDeFolga === null ? null : meses(mesesDeFolga)}
            /*
             * ⚠️ AS DUAS AUSÊNCIAS TÊM CAUSAS DIFERENTES, e a tela precisa
             * dizer QUAL — cada uma pede uma ação diferente de quem lê. Sem
             * saldo, digite o saldo; sem custo, lance as despesas. Uma frase
             * só para as duas mandaria metade das pessoas para o lugar errado.
             */
            vazio={
              saldoCents === null
                ? "Precisa do saldo."
                : "Nenhum mês fechado com custo lançado — sem divisor não há folga."
            }
            sufixo={
              mesesDeFolga === null
                ? undefined
                : `no ritmo dos últimos ${mesesNaMedia === 1 ? "1 mês" : `${mesesNaMedia} meses`}`
            }
          />
          <Leitura
            rotulo={`Meta de ${metaMeses} ${metaMeses === 1 ? "mês" : "meses"}`}
            valor={faltaParaMetaCents === null ? null : money(Math.abs(faltaParaMetaCents))}
            vazio="Precisa dos dois lados."
            /*
             * ⚠️ "FALTAM" E "SOBRAM" EM TEXTO, porque sinal e cor não bastam.
             * "−R$ 10.000" pode ser lido como "estou 10 mil no vermelho" ou
             * como "tenho 10 mil a mais que a meta", e as duas leituras levam a
             * ações opostas. É a lição do B273, na tela irmã.
             */
            sufixo={
              faltaParaMetaCents === null
                ? undefined
                : faltaParaMetaCents > 0
                  ? "faltam para a meta"
                  : faltaParaMetaCents < 0
                    ? "sobram além da meta"
                    : "exatamente na meta"
            }
          />
        </dl>

        {/*
          ⚠️ A BASE DA MÉDIA É OBRIGATÓRIA, e é uma `restricoes_inegociaveis` do
          sprint. Com crédito de IA pré-pago, um mês de recarga grande dobra o
          custo daquele mês sem nada ter piorado — e a folga despenca por causa
          de uma compra que era estoque. Não dá para consertar isso na
          aritmética sem inventar um rateio que o contador não deu; dá para ser
          honesto sobre a base. "Média de 2 meses" é informação; "média mensal"
          sozinho seria pretensão.
        */}
        {custoMedioMensalCents === null ? (
          <p className="text-caption text-muted">
            O divisor sai do livro-caixa: assim que houver um mês fechado com
            custo lançado, a folga passa a ser calculada.
          </p>
        ) : (
          <p className="text-caption text-muted">
            Divisor: {money(custoMedioMensalCents)} por mês, média de{" "}
            {mesesNaMedia === 1 ? "1 mês fechado" : `${mesesNaMedia} meses fechados`}. Meses sem
            custo lançado ficam de fora — incluí-los inflaria a folga. Recarga de
            IA entra como saída de caixa no mês em que foi paga.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Leitura({
  rotulo,
  valor,
  vazio,
  sufixo,
  icone: Icone,
}: {
  rotulo: string;
  valor: string | null;
  vazio: string;
  sufixo?: string;
  icone?: typeof Landmark;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex items-center gap-1.5 text-overline uppercase text-text-2">
        {Icone ? <Icone aria-hidden className="size-3.5 shrink-0" strokeWidth={1.5} /> : null}
        {rotulo}
      </dt>
      <dd className={`text-h3 tabular-nums ${valor === null ? "text-muted" : "text-text"}`}>
        {valor ?? "—"}
      </dd>
      {valor === null ? (
        <p className="text-caption text-muted">{vazio}</p>
      ) : sufixo ? (
        <p className="text-caption text-text-2">{sufixo}</p>
      ) : null}
    </div>
  );
}
