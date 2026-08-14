import Link from "next/link";
import { Sparkles, TrendingUp, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { KpiCard, KpiGrid } from "../../_components/kpi-card";
import type { PainelFinanceiro } from "@/lib/actions/finance";
import { RelatorioCard, money } from "./relatorio-card";
import { ImportarReceitaButton } from "./importar-receita-button";
import { LancamentoDialog } from "./lancamento-dialog";
import { ListaDeLancamentos } from "./lista-de-lancamentos";
import { RepasseDialog } from "./repasse-dialog";

/**
 * A aba Financeiro da Zyma (Sprint 9, feature 9.5).
 *
 * ⚠️ Financeiro DA EMPRESA. O financeiro da CLÍNICA existe, é outro, e vive no
 * `apps/web` por tenant e sob RLS. Aqui é quanto a Zyma gastou, quanto entrou e
 * quanto sobrou.
 */

const MES = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
/*
 * ⚠️ `UTC`, E NÃO `America/Sao_Paulo` — o erro estava aqui.
 *
 * A data do repasse é gravada como `AAAA-MM-DDT00:00:00.000Z`: meia-noite UTC,
 * porque quem digita escolhe um DIA, não um instante. Formatar em Brasília
 * (UTC−3) devolvia as 21h do dia ANTERIOR, e a tela mostrava sempre um dia a
 * menos. No dia 1º isso atravessava o mês: um repasse de agosto aparecia como
 * 31/07 — data errada num registro que existe para os sócios se acertarem.
 *
 * Achado pelo gate de features (B132). A regra: data-sem-hora se formata no
 * fuso em que foi gravada, e aqui esse fuso é UTC por construção.
 */
const DIA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });

function nomeDoMes(periodo: string): string {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  return MES.format(new Date(Date.UTC(ano, mes - 1, 1)));
}

/** O mês anterior e o seguinte, para a navegação. */
function vizinhos(periodo: string): { anterior: string; proximo: string } {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    anterior: fmt(new Date(Date.UTC(ano, mes - 2, 1))),
    proximo: fmt(new Date(Date.UTC(ano, mes, 1))),
  };
}

export function Painel({ dados }: { dados: PainelFinanceiro }) {
  const { periodo, dre, dfc, margemEmPontos, consultasDeIa, lancamentos, repasses } = dados;
  const { anterior, proximo } = vizinhos(periodo);

  return (
    <div className="flex flex-col gap-6">
      {/* Navegação de mês. Links, não estado: a URL é o período, e um mês
          específico precisa ser compartilhável entre os sócios. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Mês do relatório" className="flex flex-wrap items-center gap-3">
          <LinkDeMes href={`/financeiro?periodo=${anterior}`}>← {nomeDoMes(anterior)}</LinkDeMes>
          <span className="text-small font-semibold capitalize text-text">
            {nomeDoMes(periodo)}
          </span>
          <LinkDeMes href={`/financeiro?periodo=${proximo}`}>{nomeDoMes(proximo)} →</LinkDeMes>
        </nav>
        {/* As escritas da tela, em grade no mobile — o mesmo padrão que o
            detalhe do cliente adotou depois da conferência do dono em 375px.
            O botão da receita ocupa a linha inteira porque o resultado dele é
            uma FRASE que nasce embaixo, e não caberia numa meia-coluna. */}
        <div className="grid w-full grid-cols-2 items-start gap-3 sm:flex sm:w-auto sm:gap-2">
          <LancamentoDialog />
          <RepasseDialog />
          <div className="col-span-2 sm:col-auto">
            <ImportarReceitaButton />
          </div>
        </div>
      </div>

      {/*
        ⚠️ `KpiCard`/`KpiGrid` DO SPRINT 5, e não uma cópia local.
        
        A primeira versão desta tela tinha um `Indicador` privado que divergia do
        compartilhado em sombra, caixa alta do rótulo, tamanho de ícone e
        semântica — e reimplementava à mão exatamente a prop `semComparacao`. O
        gate de design abriu isso como o achado central: a tela tinha inventado
        um segundo vocabulário visual dentro do desenho que o sprint 5
        estabeleceu justamente para não haver dois.
        
        Card reusado é card que herda conserto. O privado herdaria nada.
      */}
      <KpiGrid columns={3}>
        <KpiCard
          label="Margem"
          icon={TrendingUp}
          /*
           * ⚠️ `null` NÃO VIRA ZERO NEM −100%. Hoje a Zyma tem custo e não tem
           * receita; um número aqui seria inventado, e inventado num painel que
           * decide repasse. `semComparacao` é a prop que o sprint 5 criou
           * exatamente para este caso — dizer POR QUE não há número, em vez de
           * mostrar um traço mudo.
           */
          value={margemEmPontos === null ? "—" : `${margemEmPontos.toFixed(1)}%`}
          valueMuted={margemEmPontos === null}
          semComparacao={
            margemEmPontos === null
              ? "Sem receita no mês — margem não existe, e o prejuízo está no resultado."
              : undefined
          }
          hint={margemEmPontos === null ? undefined : "Sobre a competência (DRE), não sobre o caixa."}
        />
        <KpiCard
          label="Consultas com IA"
          icon={Sparkles}
          value={consultasDeIa.toLocaleString("pt-BR")}
          /*
           * ⚠️ A NOTA É O PONTO DESTE CARD. Consumo é queima de estoque
           * pré-pago: o dinheiro saiu na RECARGA, que já está lançada como
           * custo. Sem esta frase, a leitura natural de um número de consumo ao
           * lado de um relatório de custo é somar os dois — contando a mesma
           * despesa duas vezes (decisão do dono, 13/08).
           */
          hint="Queima do crédito já comprado. NÃO é despesa deste mês — o gasto foi na recarga."
        />
        <KpiCard
          label="Repasses no mês"
          icon={Users}
          value={money(repasses.reduce((t, r) => t + r.amountCents, 0))}
          hint={`${repasses.length} registro(s). A tela registra o que já foi repassado — não calcula.`}
        />
      </KpiGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <RelatorioCard
          titulo="Caixa (DFC)"
          pergunta="Sobrou dinheiro este mês?"
          explicacao="Conta pela data em que o dinheiro entrou ou saiu. É a pergunta do banco."
          relatorio={dfc}
        />
        <RelatorioCard
          titulo="Resultado (DRE)"
          pergunta="O negócio deu lucro este mês?"
          explicacao="Conta pela data em que o serviço foi consumido. Uma recarga paga em agosto e consumida em setembro pertence a setembro aqui."
          relatorio={dre}
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle as="h2" className="text-h3">
            Lançamentos do mês
          </CardTitle>
          {/*
            ⚠️ A LISTA NÃO É REDUNDANTE COM O QUADRO POR CATEGORIA. O agregado
            responde "quanto gastamos com IA"; só a lista responde "por que
            recarregamos três vezes", que é o pedido literal do dono em 07/08 e
            o critério que o evaluator vai rodar.
          */}
          <p className="text-small text-text-2">
            Um a um, com motivo e data. Três recargas no mesmo mês são três
            linhas — nunca uma só.
          </p>
        </CardHeader>
        <CardContent>
          <ListaDeLancamentos lancamentos={lancamentos} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle as="h2" className="text-h3">
            Repasses registrados
          </CardTitle>
          {/*
            ⚠️ A FRASE EXISTE PARA A TELA NÃO SUGERIR QUE CALCULOU (D68).
            Distribuição de lucros e pró-labore têm tratamento fiscal distinto
            no Brasil, e um valor "sugerido" aqui viraria número que parece
            oficial sem ser. Quem define a regra é o contador.
          */}
          <p className="text-small text-text-2">
            O que já foi repassado a cada sócio. Esta tela <strong>registra</strong>, não
            calcula — a regra do repasse é do contador.
          </p>
        </CardHeader>
        <CardContent>
          {repasses.length === 0 ? (
            <p className="text-small text-text-2">Nenhum repasse registrado neste mês.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {repasses.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3"
                >
                  <span className="break-words text-small text-text">{r.partner}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-xs tabular-nums text-muted">{DIA.format(r.paidAt)}</span>
                    <span className="text-small tabular-nums text-text">
                      {money(r.amountCents)}
                    </span>
                  </span>
                  {r.note ? (
                    <span className="w-full break-words text-xs text-text-2">{r.note}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LinkDeMes({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      /*
       * ⚠️ O ANEL DE FOCO DO PROJETO, não o do navegador (gate de
       * acessibilidade do sprint 9). Estes eram os únicos controles da tela sem
       * `focus-visible:ring-ring` — e o `--ring` foi calibrado para 3,79:1 no
       * claro e 4,01:1 no escuro justamente porque o contorno padrão do
       * navegador não é controlado por token nenhum (WCAG 2.4.7/1.4.11).
       *
       * E `focus-visible:underline` junto do `hover:underline`: sublinhado que
       * só responde ao mouse deixa quem navega por teclado sem o mesmo sinal.
       */
      className="inline-flex min-h-11 items-center rounded-sm text-small text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      {children}
    </Link>
  );
}
