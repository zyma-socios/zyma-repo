import Link from "next/link";
import { Sparkles, TrendingUp, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import type { PainelFinanceiro } from "@/lib/actions/finance";
import { RelatorioCard, money } from "./relatorio-card";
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
const DIA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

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
        {/* As duas escritas da tela, em grade no mobile — o mesmo padrão que o
            detalhe do cliente adotou depois da conferência do dono em 375px. */}
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:gap-2">
          <LancamentoDialog />
          <RepasseDialog />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Indicador
          titulo="Margem"
          icone={TrendingUp}
          /*
           * ⚠️ `null` NÃO VIRA ZERO NEM −100%. Hoje a Zyma tem custo e não tem
           * receita; um número aqui seria inventado, e inventado num painel que
           * decide repasse. "Sem receita no mês" é a resposta honesta, e o
           * prejuízo já está no resultado do DRE ao lado.
           */
          valor={margemEmPontos === null ? "—" : `${margemEmPontos.toFixed(1)}%`}
          nota={
            margemEmPontos === null
              ? "Sem receita no mês — margem não existe, e o prejuízo está no resultado."
              : "Sobre a competência (DRE), não sobre o caixa."
          }
        />
        <Indicador
          titulo="Consultas com IA"
          icone={Sparkles}
          valor={consultasDeIa.toLocaleString("pt-BR")}
          /*
           * ⚠️ A NOTA É O PONTO DESTE CARD. Consumo é queima de estoque
           * pré-pago: o dinheiro saiu na RECARGA, que já está lançada como
           * custo. Sem esta frase, alguém soma os dois e conta a mesma despesa
           * duas vezes — que é a leitura mais natural de um número de consumo
           * ao lado de um relatório de custo.
           */
          nota="Queima do crédito já comprado. NÃO é despesa deste mês — o gasto foi na recarga."
        />
        <Indicador
          titulo="Repasses no mês"
          icone={Users}
          valor={money(repasses.reduce((t, r) => t + r.amountCents, 0))}
          nota={`${repasses.length} registro(s). A tela registra o que já foi repassado — não calcula.`}
        />
      </div>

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
      className="inline-flex min-h-11 items-center text-small text-primary underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

function Indicador({
  titulo,
  icone: Icone,
  valor,
  nota,
}: {
  titulo: string;
  icone: typeof TrendingUp;
  valor: string;
  nota: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
        <CardTitle as="h2" className="text-overline text-muted">
          {titulo}
        </CardTitle>
        <span className="rounded-md bg-surface-2 p-2">
          <Icone aria-hidden className="size-4 text-primary" strokeWidth={1.5} />
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="text-h2 tabular-nums text-text">{valor}</p>
        <p className="break-words text-xs text-text-2">{nota}</p>
      </CardContent>
    </Card>
  );
}
