import { Activity, CircleAlert, Gauge, TriangleAlert, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import {
  estadoDoCusto,
  estadoDoTeto,
  fracaoDoTeto,
  tetoMensalEmCentavos,
  formatBRL,
} from "@repo/contracts";
import { getPainelDeIa } from "@/lib/actions/ai";
import {
  currentPeriodSaoPaulo,
  formatPeriodLabel,
  normalizaPeriodo,
  periodosDisponiveis,
} from "@/lib/period";
import { KpiCard, KpiGrid } from "../../_components/kpi-card";
import { PageHeader } from "../../_components/page-header";
import { PeriodSelect } from "../../_components/period-select";
import { RetryButton } from "../../clientes/_components/retry-button";
import { numero, percentual, reaisDeMicros, rotuloDoKind } from "./_components/formato";
import { PrecoDialog } from "./_components/preco-dialog";
import { QuebraTabela } from "./_components/quebra-tabela";
import { TabelaDePrecos } from "./_components/tabela-de-precos";

/**
 * O custo de IA da Zyma (SPEC-ASSISTENTE-IA, sprint 7, features 7.1 e D116).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTA TELA E `/financeiro/custos` MOSTRAM DOIS NÚMEROS CHAMADOS "MEDIDO",
 * COM ARITMÉTICAS DIFERENTES, E OS DOIS ESTÃO CERTOS.
 *
 *   · lá  — recarga de IA do período ÷ consultas do período. É a conferência
 *     contra a FATURA: o que a Zyma efetivamente pagou ao provedor.
 *   · aqui — soma de `AiCallUsage.costMicros`, tokens × preço vigente, por
 *     chamada. É a ATRIBUIÇÃO: quem consumiu o quê.
 *
 * ⛔ Por isso o rótulo desta tela é "medido POR CHAMADA", nunca "medido" solto.
 * Dois números que discordam com o mesmo nome é como nasce o bug de número
 * errado que não tem número errado — ninguém consegue nem formular o defeito.
 *
 * ⚠️ E há uma TERCEIRA razão para eles não baterem, que precisa estar na tela e
 * está: `AiCallUsage` cobre só o **LLM**. O Deepgram (a transcrição do scribe)
 * segue sem medição nenhuma, então esta soma é **PISO, não total**. Uma tela que
 * chamasse isto de "o custo de IA da Zyma" estaria mentindo por omissão.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * SUB-ROTA DO FINANCEIRO, e não um item novo na navegação — mesma decisão da
 * `/financeiro/custos`, pela mesma razão: o menu principal já tem seis itens que
 * se usam toda semana, e o dono já apontou densidade demais na aba de cima.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Custo de IA" };

/**
 * A frase do KPI de teto (AC-8.2.3).
 *
 * ☠️ SÃO QUATRO ESTADOS E DOIS TEMPOS VERBAIS, e o sprint 7 tinha uma frase só.
 * A 103% a tela dizia *"103% consumido — o assistente para em 100%"*: futuro
 * sobre um fato do passado, na hora em que alguém abre o painel justamente para
 * saber se o produto está no ar.
 *
 * ⚠️ O TEMPO VERBAL DEPENDE DO PERÍODO EXIBIDO, e é por isso que ele entra aqui
 * em vez de morar no `estadoDoTeto`. O seletor mostra seis meses: "o assistente
 * está parado" é verdade sobre o mês CORRENTE e mentira sobre julho, onde o
 * mesmo cruzamento é história. Consertar o futuro-sobre-o-passado introduzindo
 * um presente-sobre-o-passado seria trocar de defeito, não sair dele.
 *
 * ⚠️ Texto de PRODUTO, não de erro (D113): teto atingido é estado, com a frase
 * "volta no dia 1º" — nunca um 500, nunca silêncio.
 */
function ditoDoTeto(
  tetoCentavos: number | null,
  consumido: number | null,
  ehPeriodoCorrente: boolean,
): string {
  if (tetoCentavos === null) {
    return "ASSISTANT_MONTHLY_BUDGET_CENTS não está configurada: o assistente não tem freio global.";
  }
  if (consumido === null) return "Teto configurado.";

  const quanto = `${percentual(consumido)} consumido`;
  switch (estadoDoTeto(consumido)) {
    case "cruzado":
      return ehPeriodoCorrente
        ? `${quanto} — teto cruzado: o assistente está parado e volta no dia 1º.`
        : `${quanto} — o teto foi cruzado neste período.`;
    case "aviso":
      return `${quanto} — o assistente para em 100%.`;
    default:
      return `${quanto}.`;
  }
}

export default async function IaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const periodo = normalizaPeriodo(params.periodo);
  const opcoesDePeriodo = periodosDisponiveis().map((valor) => ({
    valor,
    rotulo: formatPeriodLabel(valor),
  }));

  const resultado = await getPainelDeIa(periodo);
  const seletor = (
    <PeriodSelect periodo={periodo} opcoes={opcoesDePeriodo} base="/financeiro/ia" />
  );

  const cabecalho = (
    <PageHeader
      breadcrumb={[{ label: "Financeiro", href: "/financeiro" }, { label: "Custo de IA" }]}
      title="Custo de IA"
      description="Quanto a Zyma gastou com modelos de linguagem no período, por tipo de chamada e por modelo — e o preço que produziu esses números."
      actions={seletor}
    />
  );

  if (!resultado.ok) {
    return (
      <div className="flex flex-col gap-6">
        {cabecalho}
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle as="h2">Não foi possível carregar o consumo de IA</AlertTitle>
          <AlertDescription>{resultado.error}</AlertDescription>
          <div className="mt-3">
            <RetryButton />
          </div>
        </Alert>
      </div>
    );
  }

  const { painel, precos } = resultado.data;
  const total = painel.total;
  const estado = estadoDoCusto(total);
  const periodLabel = formatPeriodLabel(painel.periodo);

  /*
   * ⚠️ O TETO VEM DA MESMA FUNÇÃO QUE O APLICA. `tetoMensalEmCentavos` mora em
   * `@repo/contracts` desde este sprint justamente para isto: um segundo
   * `Number(process.env…)` escrito aqui teria a mesma cara e não a mesma regra,
   * e o painel afirmaria "62% do teto" sobre um teto diferente do que decide
   * derrubar o assistente — sem nada acender.
   */
  const teto = tetoMensalEmCentavos(process.env.ASSISTANT_MONTHLY_BUDGET_CENTS);
  const consumido = fracaoDoTeto(total.custoMicros, teto);
  const ehPeriodoCorrente = painel.periodo === currentPeriodSaoPaulo();
  const tetoCruzado = estadoDoTeto(consumido) === "cruzado";

  /*
   * A última cotação gravada, para o modo manual do formulário ter referência.
   * `precos` já vem ordenado por (provider, model, effectiveFrom desc), o que
   * NÃO é ordem de cadastro — por isso a busca é pelo maior `usdToBrlDate`, que
   * é a pergunta que a referência responde ("qual é a cotação mais recente que
   * esta base conhece"), e não "qual foi a última linha inserida".
   */
  const ultimaCotacao = precos
    .filter((p) => p.usdToBrl !== null && p.usdToBrlDate !== null)
    .sort((a, b) => (b.usdToBrlDate?.getTime() ?? 0) - (a.usdToBrlDate?.getTime() ?? 0))[0];

  return (
    <div className="flex flex-col gap-6">
      {cabecalho}

      {/*
        ☠️ O CRUZAMENTO DO TETO VEM ANTES DE TUDO, INCLUSIVE DO AVISO DO DEEPGRAM
        (AC-8.2.3).

        A ordem é a severidade: "este número é um piso" é uma ressalva sobre a
        leitura; "o assistente está fora do ar para todas as clínicas" é um fato
        sobre o PRODUTO. Quem abre esta tela com o teto cruzado precisa ler isso
        primeiro — o percentual no KPI diz a mesma coisa, mas diz em terceiro
        lugar e em letra de rodapé.

        ⚠️ SÓ NO PERÍODO CORRENTE. Num mês passado o cruzamento é história, e um
        banner vermelho afirmando que o produto está parado seria a mesma classe
        de defeito que este bloco existe para consertar — só que com o tempo
        verbal invertido. Lá o fato aparece na frase do KPI, no passado.

        `role="note"` e não `role="alert"` (B268): vem do servidor e está
        presente desde o load; região viva anuncia MUDANÇA, e não haverá uma.
      */}
      {tetoCruzado && ehPeriodoCorrente && (
        <Alert variant="destructive" role="note">
          <CircleAlert aria-hidden />
          <AlertTitle as="h2">O assistente está parado</AlertTitle>
          <AlertDescription>
            O teto de gasto de IA do mês foi cruzado
            {teto !== null ? ` (${formatBRL(teto)})` : ""} e o assistente está indisponível para{" "}
            <strong className="font-medium">todas as clínicas</strong>. Ele volta sozinho no dia
            1º. Para religar antes, aumente <code>ASSISTANT_MONTHLY_BUDGET_CENTS</code>.
          </AlertDescription>
        </Alert>
      )}

      {/*
        ⚠️ O AVISO DO DEEPGRAM VEM ANTES DOS NÚMEROS, e não no rodapé.

        Quem lê "R$ 412,00" e desce para o próximo bloco já formou a conta. A
        informação de que este número é PISO precisa chegar junto com ele, senão
        chega tarde — é a mesma razão de os alertas do `api-cost-block.tsx`
        ficarem acima das colunas, e a mesma lição do B244.

        `role="note"`, não `role="alert"` (B268): vem do servidor, está presente
        desde o load, e região viva anuncia MUDANÇA.
      */}
      <Alert variant="warning" role="note">
        <TriangleAlert aria-hidden />
        <AlertDescription>
          Este é o custo dos <strong className="font-medium">modelos de linguagem</strong>, medido
          por chamada. A transcrição de áudio (Deepgram) ainda não é medida, então o número é um{" "}
          <strong className="font-medium">piso</strong> — não o custo total de IA. Para a
          conferência contra a fatura, veja{" "}
          <a href="/financeiro/custos" className="underline underline-offset-2">
            Financeiro › Custos variáveis
          </a>
          , que mede pela recarga.
        </AlertDescription>
      </Alert>

      <section aria-label={`Indicadores de ${periodLabel}`}>
        <KpiGrid columns={3}>
          <KpiCard
            label="Gasto no período"
            icon={Wallet}
            /*
             * ⚠️ TRÊS RESPOSTAS, e só uma é um número — a mesma régua da quebra.
             * "Indisponível" quando houve chamada e nenhuma tinha preço: somar
             * zeros e imprimir R$ 0,00 diria que a IA foi de graça no mês em que
             * ninguém cadastrou preço.
             */
            value={
              estado === "indisponivel"
                ? "Indisponível"
                : reaisDeMicros(total.custoMicros)
            }
            valueMuted={estado === "indisponivel"}
            hint={
              estado === "sem_consumo"
                ? "Sem consumo no período."
                : estado === "indisponivel"
                  ? "Há chamadas medidas, mas nenhuma tinha preço cadastrado."
                  : estado === "parcial"
                    ? `Piso — ${numero(total.chamadasSemPreco)} de ${numero(total.chamadas)} chamadas sem preço.`
                    : "Medido por chamada — tokens × preço vigente."
            }
            semComparacao="Sem comparação com o período anterior nesta tela."
          />

          <KpiCard
            label="Teto do mês"
            icon={Gauge}
            value={teto === null ? "Sem teto" : formatBRL(teto)}
            valueMuted={teto === null}
            /*
             * ⚠️ "Sem teto" NÃO é um defeito a marcar em vermelho. A D113 diz que
             * a env ausente significa que não há teto e não há erro — a franquia
             * por clínica (D112) continua sendo a rede. O que a tela precisa
             * dizer é o que isso implica, não que alguém errou.
             */
            hint={ditoDoTeto(teto, consumido, ehPeriodoCorrente)}
            semComparacao="O teto é configuração, não medição do período."
          />

          <KpiCard
            label="Chamadas no período"
            icon={Activity}
            value={numero(total.chamadas)}
            /*
             * ⚠️ POR CHAMADA, não por turno — e a diferença é grande o bastante
             * para enganar quem compara este número com o de mensagens do
             * assistente. O laço de ferramenta faz várias chamadas para responder
             * UMA pergunta, e é justamente esse laço que a tabela existe para
             * deixar visível.
             */
            hint="Uma linha por chamada ao provedor — o laço de ferramenta conta várias por pergunta."
            semComparacao="Sem comparação com o período anterior nesta tela."
          />
        </KpiGrid>
      </section>

      <QuebraTabela
        titulo="Por tipo de chamada"
        descricao="De onde vem o gasto: consulta com IA, importação de prontuário, assistente."
        rotuloDaChave="Tipo"
        linhas={painel.porKind}
        rotuloDaLinha={(l) => rotuloDoKind(l.chave)}
        vazio={`Nenhuma chamada de IA registrada em ${periodLabel}.`}
      />

      <QuebraTabela
        titulo="Por modelo"
        descricao="Qual modelo consome o quê — a comparação que decide trocar de provedor."
        rotuloDaChave="Modelo"
        linhas={painel.porModelo}
        vazio={`Nenhuma chamada de IA registrada em ${periodLabel}.`}
      />

      <section aria-label="Preços por modelo" className="flex flex-col gap-3">
        <div className="flex items-center justify-end">
          <PrecoDialog
            ultimaCotacao={
              ultimaCotacao?.usdToBrl != null && ultimaCotacao.usdToBrlDate != null
                ? {
                    valor: ultimaCotacao.usdToBrl,
                    dia: new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(
                      ultimaCotacao.usdToBrlDate,
                    ),
                  }
                : null
            }
          />
        </div>
        <TabelaDePrecos precos={precos} />
      </section>
    </div>
  );
}
