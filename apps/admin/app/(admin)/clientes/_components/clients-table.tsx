import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PLANS } from "@repo/contracts";
import type { OrganizationListItem } from "@/lib/actions/clients";
import { StatusBadge } from "./status-badge";

/**
 * Tabela de clientes (US2). `@repo/ui` não tem `table.tsx`, então esta é uma
 * `<table>` nativa — os papéis de tabela vêm de graça do HTML semântico, mais
 * robusto do que reconstruir `role="table"/row/cell` à mão. Vai dentro de uma
 * região rolável rotulada (`aria-label` + `tabindex`) para o overflow no celular
 * ser navegável por teclado sem quebrar o layout da página.
 *
 * O nome de cada linha é o link para o detalhe; a `::after` transparente
 * estende o alvo de clique para a linha inteira sem tirar o link do fluxo
 * semântico (a célula continua sendo a âncora).
 */
const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

const th = "px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-4 py-3 text-sm text-text align-middle";

export function ClientsTable({ items }: { items: OrganizationListItem[] }) {
  return (
    <div
      role="region"
      aria-label="Lista de clientes"
      tabIndex={0}
      className="overflow-x-auto rounded-lg border border-border focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <table className="w-full min-w-[44rem] border-collapse">
        <caption className="sr-only">
          Clientes da Zyma com plano, status de assinatura, próxima cobrança e
          número de membros. Selecione um cliente para ver o detalhe.
        </caption>
        <thead>
          <tr className="border-b border-border bg-surface-2">
            <th scope="col" className={th}>
              Cliente
            </th>
            <th scope="col" className={th}>
              Plano
            </th>
            <th scope="col" className={th}>
              Status
            </th>
            <th scope="col" className={th}>
              Próxima cobrança
            </th>
            <th scope="col" className={`${th} text-right`}>
              Membros
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">Abrir detalhe</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.tenantId}
              className="group relative border-b border-border last:border-b-0 hover:bg-surface-2"
            >
              <td className={td}>
                <Link
                  href={`/clientes/${item.tenantId}`}
                  className="font-medium text-text after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring rounded-sm"
                >
                  {item.name}
                </Link>
                <span className="mt-0.5 block text-xs text-muted">{item.slug}</span>
              </td>
              <td className={td}>
                {item.plan ? PLANS[item.plan].name : <span className="text-muted">—</span>}
              </td>
              <td className={td}>
                <StatusBadge status={item.status} />
              </td>
              <td className={td}>
                {item.currentPeriodEnd ? (
                  DATE_FMT.format(item.currentPeriodEnd)
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
              <td className={`${td} text-right tabular-nums`}>{item.memberCount}</td>
              <td className={`${td} w-10`}>
                <ChevronRight
                  aria-hidden
                  className="size-4 text-muted transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
