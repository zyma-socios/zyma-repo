import Link from "next/link";
import { ChevronRight } from "lucide-react";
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
 */
const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export function ClientsTable({ items }: { items: OrganizationListItem[] }) {
  return (
    <Table label="Lista de clientes" zebra>
      <TableCaption>
        Clientes da Zyma com plano, status de assinatura, próxima cobrança e
        número de membros. Selecione um cliente para ver o detalhe.
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Cliente</TableHead>
          <TableHead>Plano</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Próxima cobrança</TableHead>
          <TableHead numeric>Membros</TableHead>
          <TableHead srOnly>Abrir detalhe</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.tenantId} interactive>
            {/* `truncate` + `title`: nome de clínica é campo livre e chega a
                passar de 60 caracteres. Sem isto ele quebra em três linhas e a
                linha da tabela cresce de 64px para 106px, desalinhando a
                varredura vertical que é o ponto de ter uma tabela. */}
            <TableCell mobile="primary" truncate title={item.name}>
              <Link
                href={`/clientes/${item.tenantId}`}
                className={`block truncate font-medium text-text ${tableRowTrigger}`}
              >
                {item.name}
              </Link>
              <span className="mt-0.5 block text-xs font-normal text-muted">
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
