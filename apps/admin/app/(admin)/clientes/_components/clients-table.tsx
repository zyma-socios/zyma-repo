import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge } from "@repo/ui/badge";
import { PLANS } from "@repo/contracts";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  tableRowTrigger,
} from "@repo/ui/table";
import type { OrganizationListItem } from "@/lib/actions/clients";
import { StatusBadge } from "./status-badge";
import { buildSortHref, sortDirectionOf, type ClientsListState } from "./list-url";
import { SortHeaderLink } from "./sort-header-link";

/**
 * Tabela de clientes (US2). Migrada da `<table>` escrita à mão para o
 * `Table` do design system (D52) — o comentário que antes documentava a
 * ausência do componente virou esta linha.
 *
 * O que a migração preserva de propósito: o nome de cada linha continua sendo
 * o link para o detalhe, com o `::after` transparente estendendo o alvo à
 * linha inteira (`tableRowTrigger`) — a célula continua sendo a âncora, o
 * teclado continua funcionando e Ctrl+clique continua abrindo em outra aba.
 *
 * O que muda: abaixo de 640px a tabela vira cards empilhados em vez de rolar
 * na horizontal (o padrão mobile do componente), e as linhas pares ganham a
 * zebra do token. Sem cabeçalho fixo aqui: são 50 linhas por página, e o
 * container rolável próprio criaria scroll aninhado sem resolver problema
 * nenhum — `stickyHeader` existe no componente para as listas longas de
 * verdade.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SPRINT 5 — QUAL COLUNA CAI, E POR QUE ESSA (B49)
 *
 * Sete colunas davam 927px de largura intrínseca e 243px de rolagem horizontal
 * num notebook de 1024px — "scroll horizontal como padrão no MacBook Air", que
 * é o que a `design-dashboards` manda evitar e o que o `conserta-design-ruim`
 * trata como 🔴 de entrega. O sprint 1 mediu e não corrigiu de propósito:
 * escolher QUAL coluna cai é decisão de densidade do painel inteiro.
 *
 * A decisão do dono: abaixo de `xl` (1280px) somem MEMBROS e CADASTRO. Ficam
 * Cliente · Plano · Status · Próxima cobrança — as quatro que respondem a
 * pergunta desta tela, que é "quem está pagando e está tudo certo". Cadastro já
 * não aparecia no card e serve de segundo eixo de ordenação; Membros é uma
 * contagem que vive no detalhe do cliente.
 *
 * Consequência que não é óbvia, e por isso está escrita: com Cadastro fora da
 * tabela abaixo de 1280px, o LINK de ordenar por data sai do DOM junto. Por isso
 * o `SortSelect` passou de `sm:hidden` para `xl:hidden` — ele existe exatamente
 * onde não há cabeçalho para clicar, e antes cobria só o modo card. Sem esse
 * ajuste, ordenar por cadastro ficaria impossível entre 640 e 1280px.
 *
 * A ordenação é por LINK, não por botão: o estado mora na URL (`?sort=&dir=`),
 * então o recorte ordenado é compartilhável e o back do navegador desfaz. O
 * `TableHead` cuida do `aria-sort`; o ícone vai DENTRO do link, senão ele fica
 * fora do alvo de clique.
 */
const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export function ClientsTable({
  items,
  state,
  suspensos,
}: {
  items: OrganizationListItem[];
  state: ClientsListState;
  /**
   * Os `tenantId` suspensos AGORA (Sprint 8). Conjunto, e não campo na linha:
   * `OrganizationListItem` é a forma da leitura compartilhada e não deve
   * carregar noção de suspensão — o cruzamento é de apresentação.
   */
  suspensos: Set<string>;
}) {
  return (
    <Table label="Lista de clientes" zebra>
      <TableCaption>
        Clientes da Zyma com plano, status de assinatura e próxima cobrança; em
        telas largas, também número de membros e data de cadastro. As colunas
        Cliente e Cadastro são ordenáveis. Selecione um cliente para ver o
        detalhe.
      </TableCaption>
      <TableHeader>
        <TableRow>
          {/* Só nome e cadastro são ordenáveis, e a razão está no
              `ClientSortBySchema`: as duas vivem em `organization`, então o
              banco ordena junto com skip/take. Plano, status e próxima
              cobrança moram em `Subscription`, que não tem relação Prisma com
              a organização — ordenar por elas obrigaria a carregar a base
              inteira a cada página. */}
          <TableHead sortDirection={sortDirectionOf(state, "name")}>
            <SortHeaderLink
              coluna="name"
              hrefInicial={buildSortHref(state, "name")}
              direcao={sortDirectionOf(state, "name")}
            >
              Cliente
            </SortHeaderLink>
          </TableHead>
          <TableHead>Plano</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Próxima cobrança</TableHead>
          <TableHead numeric from="xl">
            Membros
          </TableHead>
          <TableHead from="xl" sortDirection={sortDirectionOf(state, "createdAt")}>
            <SortHeaderLink
              coluna="createdAt"
              hrefInicial={buildSortHref(state, "createdAt")}
              direcao={sortDirectionOf(state, "createdAt")}
            >
              Cadastro
            </SortHeaderLink>
          </TableHead>
          <TableHead srOnly>Abrir detalhe</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.tenantId} interactive>
            {/* Truncar é SÓ do desktop (`sm:`), e o prefixo importa: nome de
                clínica é campo livre e passa de 60 caracteres. Na tabela ele
                precisa caber numa linha, senão a linha cresce de 64px para
                106px e a varredura vertical — o ponto de ter uma tabela — se
                perde. No card, `nowrap` sem breakpoint empurrava o conteúdo
                para 548px dentro de um container de 325px: a PÁGINA não
                estourava (o `overflow-x` do container escondia), mas o valor
                da coluna Plano ia parar fora da tela. Card tem espaço
                vertical de sobra; deixe o nome quebrar. */}
            <TableCell mobile="primary" truncate title={item.name}>
              <Link
                href={`/clientes/${item.tenantId}`}
                className={`block font-medium text-text sm:truncate ${tableRowTrigger}`}
              >
                {item.name}
              </Link>
              {/*
                O selo de suspensão mora na célula PRIMÁRIA, junto do nome, e não
                numa coluna própria. Duas razões: coluna nova custa largura na
                tela que o B49 acabou de estreitar, e — mais importante — a
                suspensão é atributo da IDENTIDADE aqui, não uma métrica a
                comparar entre linhas. No card do mobile ela vem junto do título
                pelo mesmo motivo, sem gastar uma das linhas eleitas.
              */}
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-normal text-muted sm:truncate">
                  {item.slug}
                </span>
                {suspensos.has(item.tenantId) ? (
                  <Badge variant="danger">Suspensa</Badge>
                ) : null}
              </span>
            </TableCell>
            <TableCell label="Plano">
              {item.plan ? (
                PLANS[item.plan].name
              ) : (
                <span className="text-muted">—</span>
              )}
            </TableCell>
            <TableCell label="Status">
              <StatusBadge status={item.status} />
            </TableCell>
            <TableCell label="Próxima cobrança">
              {item.currentPeriodEnd ? (
                DATE_FMT.format(item.currentPeriodEnd)
              ) : (
                <span className="text-muted">—</span>
              )}
            </TableCell>
            {/* Fora do card E fora da tabela abaixo de 1280px (B49): é
                contagem, e a contagem de assentos que decide alguma coisa está
                no detalhe do cliente, ao lado dos assentos COBRADOS. */}
            <TableCell numeric mobile="hidden" from="xl" label="Membros">
              {item.memberCount}
            </TableCell>
            {/* Fora do card: no celular ninguém varre uma lista procurando data
                de cadastro, e a linha custava +29px por card (+13%) — sobre 50
                clientes, ~1.450px de rolagem a mais. E fora da tabela abaixo de
                1280px (B49): é o segundo eixo de ordenação, que só faz sentido
                na tela larga onde a varredura por data acontece. */}
            <TableCell mobile="hidden" from="xl" label="Cadastro">
              {DATE_FMT.format(item.createdAt)}
            </TableCell>
            {/* A seta é afordância de linha clicável: no card ela não tem
                função, porque o card inteiro já é o alvo. */}
            <TableCell mobile="hidden" className="sm:w-10">
              <ChevronRight
                aria-hidden
                className="size-4 text-muted transition-transform group-hover:translate-x-0.5"
                strokeWidth={1.5}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
