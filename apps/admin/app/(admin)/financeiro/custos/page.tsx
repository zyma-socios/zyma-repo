import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import {
  COMPANY_COST_LABEL,
  COMPANY_COST_UNIDADE,
  PeriodoSchema,
  type CompanyCostKey,
} from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { getPainelDeCustos, type CustoNaTela } from "@/lib/actions/costs";
import { currentPeriodSaoPaulo } from "@/lib/period";
import { PageHeader } from "../../_components/page-header";
import { RetryButton } from "../../clientes/_components/retry-button";
import { CustoDialog } from "./_components/custo-dialog";
import { money, nomeDoMes } from "./_components/formato";
import { HistoricoDeRegras } from "./_components/historico-de-regras";

/**
 * Os custos variáveis da Zyma (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ SUB-ROTA DO FINANCEIRO, E NÃO MAIS UM ITEM NA NAVEGAÇÃO
 *
 * Isto se mexe uma vez por trimestre, quando muito. Um sétimo item no menu
 * principal competiria todo dia com seis coisas que se usam toda semana — e o
 * dono já apontou densidade demais na aba de cima. Como sub-rota, ela mora
 * exatamente onde a pergunta nasce ("de onde vem esse 0,85?") e não cobra
 * atenção quando ninguém está perguntando.
 *
 * A entrada TAMBÉM não foi para a faixa de ações do Financeiro: aquela faixa já
 * bateu no limite de largura uma vez (o título era desenhado por cima do
 * primeiro botão entre 640 e 668px), e um quarto controle a reabriria.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Custos variáveis" };

export default async function CustosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const qs = await searchParams;
  const daUrl = typeof qs.periodo === "string" ? qs.periodo : null;
  const periodo =
    daUrl !== null && PeriodoSchema.safeParse(daUrl).success ? daUrl : currentPeriodSaoPaulo();

  const resultado = await getPainelDeCustos(periodo);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[{ label: "Financeiro", href: "/financeiro" }, { label: "Custos variáveis" }]}
        title="Custos variáveis"
        description="Quanto custa uma consulta com IA e uma assinatura digital — e o que o livro-caixa prova."
      />

      {/*
        ☠️ B277 — O LINK DE VOLTAR SAIU, e o achado é que ele era o MESMO defeito
        que o dono já tinha apontado, na direção contrária.
        O commit `fe4cca2` existe porque ele reclamou que a ENTRADA dos custos
        era "link solto ocupando uma faixa inteira — espaço vertical demais". A
        tela de destino abria com a mesma construção: um `<Link>` sozinho numa
        linha, com `min-h-11`, a menos de 60px de um `PageHeader` cujo breadcrumb
        JÁ liga "Financeiro" a `/financeiro`. Dois links para o mesmo destino, e
        o de baixo custando uma faixa inteira numa página que o mesmo dono chamou
        de densa. O breadcrumb é o padrão das outras sub-rotas.
      */}

      {resultado.ok ? (
        <>
          {/*
            ⚠️ O ESTIMADO E O MEDIDO LADO A LADO, E SEPARADOS.

            Fundir os dois num número só apagaria a informação que este sprint
            existe para dar: a DIFERENÇA entre eles é que diz se a estimativa
            ainda serve. Foi a pergunta do dono em 14/08/2026 — "0,85 de onde?"
            — e a resposta honesta só existe com os dois à vista.
          */}
          <Card>
            <CardHeader className="pb-3">
              {/*
                ⚠️ B267 — ERA "Consulta com IA em agosto de 2026", quase homônimo
                do `<h2>` do card de baixo ("Consulta com IA"), e eles são coisas
                DIFERENTES: este compara estimado × medido no mês; aquele é a
                régua de preço. Quem navega por cabeçalhos ouvia dois títulos
                parecidos e não tinha como distingui-los.
              */}
              <CardTitle as="h2" className="text-h3" id="estimado-medido-titulo">
                Estimado × medido em {nomeDoMes(periodo)}
              </CardTitle>
              <p className="text-small text-text-2">
                O que achamos que custa, e o que o livro-caixa prova.
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <dl className="grid gap-4 sm:grid-cols-3">
                <Numero
                  rotulo="Estimado"
                  valor={
                    resultado.data.custoEstimadoDeIaCents === null
                      ? null
                      : money(resultado.data.custoEstimadoDeIaCents)
                  }
                  vazio="Nenhuma regra configurada."
                />
                <Numero
                  rotulo="Medido"
                  valor={
                    resultado.data.custoMedidoDeIaCents === null
                      ? null
                      : money(resultado.data.custoMedidoDeIaCents)
                  }
                  /*
                   * ⚠️ SÃO TRÊS AUSÊNCIAS, NÃO DUAS — e a terceira era a que
                   * faltava. Com gasto zero E consumo zero, a tela dizia "o
                   * crédito usado foi comprado antes" num mês em que crédito
                   * nenhum foi usado, com o rodapé imprimindo "R$ 0,00 de
                   * recarga" logo abaixo, contradizendo a frase (B220).
                   *
                   * Cada causa tem consequência diferente para quem lê: mês
                   * parado não precisa de ação, mês que consumiu sem recarregar
                   * queimou estoque, e mês que recarregou sem consumir comprou
                   * estoque. Uma frase só para as três apagaria justamente a
                   * diferença.
                   */
                  vazio={
                    resultado.data.gastoDeIaCents === 0 && resultado.data.consultasDeIa === 0
                      ? "Mês sem recarga e sem consulta — nada a medir."
                      : resultado.data.gastoDeIaCents === 0
                        ? "Sem recarga neste mês — o crédito usado foi comprado antes."
                        : "Sem consulta neste mês — a recarga virou estoque."
                  }
                />
                {/*
                  ⚠️ O SINAL SOZINHO NÃO DIZ O QUE SIGNIFICA. "+18%" pode ser
                  lido como "gastamos 18% a mais que o previsto" ou como "a
                  estimativa está 18% acima" — e as duas leituras levam a ações
                  opostas. O painel irmão resolveu o mesmo problema com
                  "sobrou"/"faltou"; aqui a palavra é "acima"/"abaixo do
                  estimado", em TEXTO, porque cor e sinal não bastam (B273).
                */}
                <Numero
                  rotulo="Diferença"
                  valor={
                    resultado.data.desvioEmPontos === null
                      ? null
                      : `${Math.abs(resultado.data.desvioEmPontos).toFixed(0)}%`
                  }
                  sufixo={
                    resultado.data.desvioEmPontos === null
                      ? undefined
                      : resultado.data.desvioEmPontos >= 0
                        ? "acima do estimado"
                        : "abaixo do estimado"
                  }
                  vazio="Precisa dos dois lados."
                />
              </dl>

              <p className="flex items-start gap-2 text-caption text-muted">
                <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
                <span>
                  O medido é a recarga do mês dividida pelas consultas do mês, por
                  competência — {resultado.data.consultasDeIa.toLocaleString("pt-BR")} consulta(s) e{" "}
                  {money(resultado.data.gastoDeIaCents)} de recarga.
                </span>
              </p>
            </CardContent>
          </Card>

          {/*
            ⚠️ B267 — AS REGIÕES GANHARAM NOME. A árvore de cabeçalhos já estava
            certa e sem salto, mas nenhuma faixa da página era região nomeada,
            enquanto o Início envolve faixas equivalentes em `<section
            aria-label=…>`. `aria-labelledby` apontando para o `<h2>` que já
            existe, e não um `aria-label` novo: dois textos para a mesma coisa
            divergem no primeiro que alguém reescrever.
          */}
          <section
            aria-label="Réguas de preço"
            className="flex flex-col gap-6"
          >
            {resultado.data.custos.map((c) => (
              <CustoCard key={c.key} custo={c} periodo={periodo} />
            ))}
          </section>
        </>
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle as="h2">Não foi possível ler os custos</AlertTitle>
          <AlertDescription>{resultado.error}</AlertDescription>
          <div className="mt-3">
            <RetryButton />
          </div>
        </Alert>
      )}
    </div>
  );
}

function Numero({
  rotulo,
  valor,
  vazio,
  sufixo,
}: {
  rotulo: string;
  valor: string | null;
  vazio: string;
  /** A leitura em palavras — "acima do estimado". Cor e sinal não bastam. */
  sufixo?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      {/*
        ⚠️ `uppercase` E `text-text-2` PARA IGUALAR AO `KpiCard` (B276).
        `text-overline` traz `letter-spacing: 0.08em` — tracking desenhado para
        caixa alta. Sem o `uppercase` junto, o rótulo saía em caixa normal com
        espaçamento de caixa alta, e a mesma palavra tinha duas gramáticas a um
        clique de distância da faixa de KPIs.
      */}
      <dt className="text-overline uppercase text-text-2">{rotulo}</dt>
      <dd className={`text-h3 tabular-nums ${valor === null ? "text-muted" : "text-text"}`}>
        {valor ?? "—"}
        {sufixo ? (
          <span className="ml-1 text-small font-normal text-text-2">{sufixo}</span>
        ) : null}
      </dd>
      {valor === null ? <p className="text-caption text-muted">{vazio}</p> : null}
    </div>
  );
}

function CustoCard({ custo, periodo }: { custo: CustoNaTela; periodo: string }) {
  const chave = custo.key as CompanyCostKey;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle as="h2" className="text-h3">
              {COMPANY_COST_LABEL[chave]}
            </CardTitle>
            <p className="text-small text-text-2">
              Preço {COMPANY_COST_UNIDADE[chave]}.
            </p>
          </div>
          <CustoDialog
            chave={chave}
            faixasAtuais={custo.vigente?.faixas ?? []}
            /* O histórico inteiro da chave: é sobre ele que o aviso da D70 é
               calculado — quais meses mudam de valor se esta regra entrar. */
            regras={custo.historico.map((r) => ({
              id: r.id,
              validFrom: r.validFrom,
              corrigeId: r.corrigeId,
              faixas: r.faixas,
            }))}
          />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {/*
          ⚠️ A TELA É OBRIGADA A DIZER QUANDO O NÚMERO VEM DA VARIÁVEL DE
          AMBIENTE. Durante a transição o valor antigo continua servindo, e um
          número sem origem visível é indistinguível de um número configurado —
          a pessoa acharia que já mexeu quando não mexeu.
        */}
        {custo.vemDaEnv ? (
          /*
            B275 — `variant="warning"`, porque o docblock acima é categórico e o
            tratamento não acompanhava: `default` é `bg-surface-2` + borda neutra,
            ou seja, o aviso que a tela é OBRIGADA a dar tinha a mesma pintura de
            um bloco informativo qualquer. A variante existe desde o B61.

            B268 — `role="note"`, e não o `role="alert"` que o primitivo trazia.
            Isto é renderizado no SERVIDOR e está presente desde o load: região
            viva anuncia MUDANÇA, e conteúdo que já estava lá ou passa em silêncio
            (o caso comum) ou interrompe a leitura da página sem motivo. O
            `role="alert"` fica reservado ao erro do formulário, onde já está
            certo.
          */
          <Alert variant="warning" role="note">
            <TriangleAlert aria-hidden />
            <AlertDescription>
              Este número ainda vem da configuração do servidor, não daqui. Definir
              uma regra abaixo passa a mandar — e aí a variável de ambiente pode
              sair do `.env`.
            </AlertDescription>
          </Alert>
        ) : null}

        {custo.vigente ? (
          <div className="flex flex-col gap-2">
            <p className="text-small text-text-2">
              Vigente em {nomeDoMes(periodo)}, valendo desde{" "}
              <strong>{nomeDoMes(custo.vigente.validFrom)}</strong>.
            </p>
            <dl className="flex flex-col divide-y divide-border">
              {custo.vigente.faixas.map((f) => (
                <div
                  key={f.minQty}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2"
                >
                  <dt className="min-w-0 text-small text-text-2">
                    {f.maxQty === null
                      ? `a partir de ${f.minQty.toLocaleString("pt-BR")}`
                      : `${f.minQty.toLocaleString("pt-BR")} a ${f.maxQty.toLocaleString("pt-BR")}`}
                  </dt>
                  <dd className="ml-auto text-right text-small tabular-nums text-text">
                    {money(f.unitCents)}
                  </dd>
                </div>
              ))}
            </dl>
            {custo.vigente.note ? (
              <p className="break-words text-caption text-muted">{custo.vigente.note}</p>
            ) : null}
          </div>
        ) : custo.vemDaEnv ? null : (
          <p className="text-small text-text-2">
            Nenhuma regra configurada — o custo estimado fica indisponível, em vez
            de um número inventado.
          </p>
        )}

        {/*
          O HISTÓRICO É METADE DO VALOR DA TELA. Sem ele, "o custo mudou" é uma
          afirmação sem prova, e ninguém consegue responder desde quando.
        */}
        {custo.historico.length > 1 ? (
          <HistoricoDeRegras
            regras={custo.historico}
            vigente={custo.vigente}
            periodo={periodo}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
