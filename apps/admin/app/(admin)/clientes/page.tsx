import Link from "next/link";
import { CircleAlert, SearchX, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Pagination } from "@repo/ui/pagination";
import {
  ClientSortBySchema,
  SUBSCRIPTION_STATUS_LABEL,
  SortDirectionSchema,
  SubscriptionStatusSchema,
  type SubscriptionStatus,
} from "@repo/contracts";
import { listClients } from "@/lib/actions/clients";
import { ClientsTable } from "./_components/clients-table";
import { RetryButton } from "./_components/retry-button";
import { SearchInput } from "./_components/search-input";
import { StatusFilter } from "./_components/status-filter";
import {
  DEFAULT_SORT_BY,
  DEFAULT_SORT_DIR,
  buildClientsHref,
  type ClientsListState,
} from "./_components/list-url";

/**
 * Lista de clientes (US2, Feature 4.2).
 *
 * Server component: chama a Server Action `listClients` e renderiza os quatro
 * estados que a SPEC separa — dado, vazio, erro (com "tentar de novo") e
 * carregando (skeleton, em `loading.tsx`). TODO o estado da lista mora na URL
 * (`?status=`, `?q=`, `?sort=`, `?dir=`, `?p=`), não em React.
 *
 * A ação já barra sessão ausente via `requireAdminContext` (redirect /login), e
 * a leitura auditada (US4, `organizations.listed`) acontece dentro dela.
 *
 * Todo parâmetro vindo da URL é parseado com `safeParse` e cai no padrão quando
 * inválido: URL digitada à mão (ou link velho com um `sort` que não existe
 * mais) reordena a lista, nunca derruba a página.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Clientes" };

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    q?: string;
    sort?: string;
    dir?: string;
    p?: string;
  }>;
}) {
  const params = await searchParams;

  const statusParsed = SubscriptionStatusSchema.safeParse(params.status);
  const status: SubscriptionStatus | null = statusParsed.success ? statusParsed.data : null;

  const sortParsed = ClientSortBySchema.safeParse(params.sort);
  const dirParsed = SortDirectionSchema.safeParse(params.dir);

  const parsedPage = Number.parseInt(params.p ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const state: ClientsListState = {
    status,
    search: (params.q ?? "").slice(0, 100),
    sortBy: sortParsed.success ? sortParsed.data : DEFAULT_SORT_BY,
    sortDir: dirParsed.success ? dirParsed.data : DEFAULT_SORT_DIR,
    page,
  };

  const result = await listClients({
    page,
    statusFilter: status ? [status] : undefined,
    search: state.search,
    sortBy: state.sortBy,
    sortDir: state.sortDir,
  });

  const temRecorte = Boolean(state.status) || state.search.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 text-text">Clientes</h1>
        <p className="text-small text-muted">
          Clínicas-cliente da Zyma: plano, status de assinatura e sinal de
          inadimplência.
        </p>
      </header>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <SearchInput state={state} />
        <StatusFilter state={state} />
      </div>

      {!result.ok ? (
        <ErrorState message={result.error} />
      ) : result.data.items.length === 0 ? (
        <EmptyState state={state} temRecorte={temRecorte} />
      ) : (
        <div className="flex flex-col gap-4">
          <ClientsTable items={result.data.items} state={state} />
          <Pagination
            page={result.data.page}
            totalPages={Math.max(1, Math.ceil(result.data.total / result.data.pageSize))}
            hrefFor={(p) => buildClientsHref({ ...state, page: p })}
            label="clientes"
            total={result.data.total}
          />
        </div>
      )}
    </div>
  );
}

/**
 * São DOIS vazios diferentes, e confundi-los é o que faz alguém achar que
 * perdeu dado: "não há nada cadastrado" pede um caminho para criar; "o seu
 * recorte não achou nada" pede um caminho para desfazer o recorte.
 */
function EmptyState({
  state,
  temRecorte,
}: {
  state: ClientsListState;
  temRecorte: boolean;
}) {
  if (!temRecorte) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <Users aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
        <p className="text-small font-medium text-text-2">
          Nenhum cliente cadastrado ainda.
        </p>
      </div>
    );
  }

  const detalhe = [
    state.search ? `a busca por "${state.search}"` : null,
    state.status ? `o status "${SUBSCRIPTION_STATUS_LABEL[state.status]}"` : null,
  ]
    .filter(Boolean)
    .join(" e ");

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
      <SearchX aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
      <p className="text-small font-medium text-text-2">
        Nenhum cliente encontrado com {detalhe}.
      </p>
      <Link
        href={buildClientsHref({ sortBy: state.sortBy, sortDir: state.sortDir })}
        className="inline-flex h-10 items-center rounded-sm border border-border bg-surface px-4 text-small font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        Limpar filtros
      </Link>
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
