import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PLANS } from "@repo/contracts";
import {
  SortIndicator,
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
 * A ordenação é por LINK, não por botão: o estado mora na URL (`?sort=&dir=`),
 * então o recorte ordenado é compartilhável e o back do navegador desfaz. O
 * `TableHead` cuida do `aria-sort`; o ícone vai DENTRO do link, senão ele fica
 * fora do alvo de clique.
 */
const sortLinkClasses =
  "-mx-1 inline-flex items-center gap-1 rounded-sm px-1 hover:text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring";
const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export function ClientsTable({
  items,
  state,
}: {
  items: OrganizationListItem[];
  state: ClientsListState;
}) {
  return (
    <Table label="Lista de clientes" zebra>
      <TableCaption>
        Clientes da Zyma com plano, status de assinatura, próxima cobrança,
        número de membros e data de cadastro. As colunas Cliente e Cadastro são
        ordenáveis. Selecione um cliente para ver o detalhe.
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
            <Link href={buildSortHref(state, "name")} className={sortLinkClasses}>
              Cliente
              <SortIndicator direction={sortDirectionOf(state, "name")} />
            </Link>
          </TableHead>
          <TableHead>Plano</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Próxima cobrança</TableHead>
          <TableHead numeric>Membros</TableHead>
          <TableHead sortDirection={sortDirectionOf(state, "createdAt")}>
            <Link href={buildSortHref(state, "createdAt")} className={sortLinkClasses}>
              Cadastro
              <SortIndicator direction={sortDirectionOf(state, "createdAt")} />
            </Link>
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
              <span className="mt-0.5 block text-xs font-normal text-muted sm:truncate">
                {item.slug}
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
            <TableCell numeric label="Membros">
              {item.memberCount}
            </TableCell>
            {/* Fora do card: no celular ninguém varre uma lista procurando data
                de cadastro, e a linha custava +29px por card (+13%) — sobre 50
                clientes, ~1.450px de rolagem a mais. No desktop ela fica, que é
                onde serve de segundo eixo de ordenação. */}
            <TableCell mobile="hidden" label="Cadastro">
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
