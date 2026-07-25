import { CircleAlert, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Pagination } from "@repo/ui/pagination";
import {
  SUBSCRIPTION_STATUS_LABEL,
  SubscriptionStatusSchema,
  type SubscriptionStatus,
} from "@repo/contracts";
import { listClients } from "@/lib/actions/clients";
import { ClientsTable } from "./_components/clients-table";
import { RetryButton } from "./_components/retry-button";
import { StatusFilter } from "./_components/status-filter";

/**
 * Lista de clientes (US2, Feature 4.2).
 *
 * Server component: chama a Server Action `listClients` e renderiza os quatro
 * estados que a SPEC separa — dado, vazio (mensagem por filtro), erro (com
 * "tentar de novo") e carregando (skeleton, em `loading.tsx`). O estado do
 * filtro e da página mora na URL (`?status=`, `?p=`), não em React.
 *
 * A ação já barra sessão ausente via `requireAdminContext` (redirect /login), e
 * a leitura auditada (US4, `organizations.listed`) acontece dentro dela.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Clientes" };

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; p?: string }>;
}) {
  const params = await searchParams;

  // Status inválido na URL (digitado à mão) cai em "todos" — nunca derruba a
  // página. O parse fornece tanto o valor do filtro quanto o argumento da ação.
  const statusParsed = SubscriptionStatusSchema.safeParse(params.status);
  const status: SubscriptionStatus | null = statusParsed.success
    ? statusParsed.data
    : null;

  const parsedPage = Number.parseInt(params.p ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const result = await listClients({
    page,
    statusFilter: status ? [status] : undefined,
  });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-text">Clientes</h1>
        <p className="text-sm text-muted">
          Clínicas-cliente da Zyma: plano, status de assinatura e sinal de
          inadimplência.
        </p>
      </header>

      <StatusFilter value={status} />

      {!result.ok ? (
        <ErrorState message={result.error} />
      ) : result.data.items.length === 0 ? (
        <EmptyState status={status} />
      ) : (
        <div className="flex flex-col gap-4">
          <ClientsTable items={result.data.items} />
          <Pagination
            page={result.data.page}
            totalPages={Math.max(
              1,
              Math.ceil(result.data.total / result.data.pageSize),
            )}
            hrefFor={(p) => hrefForPage(status, p)}
            label="clientes"
            total={result.data.total}
          />
        </div>
      )}
    </div>
  );
}

/** Href de uma página preservando o filtro de status atual. */
function hrefForPage(status: SubscriptionStatus | null, page: number): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (page > 1) params.set("p", String(page));
  const query = params.toString();
  return query ? `/clientes?${query}` : "/clientes";
}

/**
 * Estado vazio explícito — a mensagem fala do filtro ativo, não uma tela em
 * branco ambígua. PAST_DUE ganha a frase da US2 ("nenhum cliente em atraso").
 */
function EmptyState({ status }: { status: SubscriptionStatus | null }) {
  const message =
    status === "PAST_DUE"
      ? "Nenhum cliente em atraso agora."
      : status
        ? `Nenhum cliente com status "${SUBSCRIPTION_STATUS_LABEL[status]}" no momento.`
        : "Nenhum cliente cadastrado ainda.";

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
      <Users aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
      <p className="text-sm font-medium text-text-2">{message}</p>
    </div>
  );
}

/** Estado de erro com opção de tentar de novo — nunca quebra a página. */
function ErrorState({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertTitle>Não foi possível carregar os clientes</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <div className="mt-3">
        <RetryButton />
      </div>
    </Alert>
  );
}
