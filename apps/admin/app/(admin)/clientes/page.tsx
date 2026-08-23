import Link from "next/link";
import { CircleAlert, SearchX, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { SUBSCRIPTION_STATUS_LABEL } from "@repo/contracts";
import { listClients } from "@/lib/actions/clients";
import { getStripeMode } from "@/lib/stripe-admin";
import { PageHeader } from "../_components/page-header";
import { ClientsPagination } from "./_components/clients-pagination";
import { ClientsTable } from "./_components/clients-table";
import { RetryButton } from "./_components/retry-button";
import { SearchInput } from "./_components/search-input";
import { SortSelect } from "./_components/sort-select";
import { SuspensoesOrfas } from "./_components/suspensoes-orfas";
import { StatusFilter } from "./_components/status-filter";
import {
  buildClientsHref,
  parseClientsState,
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

const NUM_FMT = new Intl.NumberFormat("pt-BR");

export default async function ClientesPage({
  searchParams,
}: {
  // Assinatura aberta de propósito: o parser é quem conhece as chaves, e
  // tipar cinco nomes aqui só duplicaria essa lista num segundo lugar.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  // O MESMO parser que os controles do cliente usam. Ter dois lugares lendo a
  // URL com regras próprias é como o filtro e a busca começam a discordar.
  const state: ClientsListState = parseClientsState((chave) => params[chave]);

  const result = await listClients({
    page: state.page,
    statusFilter: state.status ? [state.status] : undefined,
    search: state.search,
    sortBy: state.sortBy,
    sortDir: state.sortDir,
  });

  // `page > 1` conta como recorte: sem isso, `?p=99` numa base populada cai no
  // vazio de "nenhum cliente cadastrado ainda" — que afirma o oposto do que é
  // verdade — e sem link de volta, porque a paginação só existe no ramo com
  // itens. Beco sem saída que mente.
  const temRecorte = Boolean(state.status) || state.search.length > 0 || state.page > 1;

  return (
    <div className="flex flex-col gap-6">
      {/*
        A contagem no cabeçalho, e não só na paginação.

        A `<Pagination>` se esconde quando há uma página só, e com 50 por página
        isso era o caso normal desta base — o total não aparecia em lugar nenhum
        para quem enxerga: existia apenas na região viva do campo de busca, que é
        `sr-only`. Com 10 por página (sprint 7) a paginação passa a aparecer, mas
        o cabeçalho continua sendo o lugar certo do número: ele é o total do
        RECORTE, não o da página, e é isso que responde "quantos clientes eu
        tenho com esse filtro".
      */}
      <PageHeader
        title="Clientes"
        count={
          result.ok
            ? `${NUM_FMT.format(result.data.total)} ${
                result.data.total === 1 ? "cliente" : "clientes"
              }${temRecorte ? " no recorte atual" : ""}`
            : undefined
        }
        description="Clínicas-cliente da Zyma: plano, status de assinatura e sinal de inadimplência."
      />

      {/*
        ⚠️ FORA da fronteira de suspense e SEM `key` de recorte, de propósito
        (B83). Ele varre a conta do Stripe, e se estivesse dentro do bloco que
        remonta a cada filtro, cada clique de "Próxima" e cada troca de status
        custariam uma varredura NOVA — a mesma cota de rate limit que o checkout
        dos clientes pagantes usa. É a lição que o bloco de cupons órfãos já
        pagou uma vez, em `planos/page.tsx`.
      */}
      <SuspensoesOrfas modo={getStripeMode()} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <SearchInput totalResultados={result.ok ? result.data.total : null} />
        <StatusFilter />
        {/* Abaixo de 1280px: é a faixa em que falta cabeçalho para clicar —
            ver o docblock do `SortSelect`. */}
        <SortSelect />
      </div>

      {!result.ok ? (
        <ErrorState message={result.error} />
      ) : result.data.items.length === 0 ? (
        <EmptyState state={state} temRecorte={temRecorte} />
      ) : (
        <div className="flex flex-col gap-4">
          <ClientsTable
            items={result.data.items}
            state={state}
            suspensos={new Set(result.data.suspensos)}
            franquia={result.data.franquia}
          />
          <ClientsPagination
            state={state}
            totalPages={Math.max(1, Math.ceil(result.data.total / result.data.pageSize))}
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

  // Página fora da faixa é um caso próprio: os filtros podem estar certos e só
  // a página é que não existe. Mandar "limpar filtros" aqui jogaria fora um
  // recorte que estava bom.
  const soPaginaForaDaFaixa = !detalhe;

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
      <SearchX aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
      <p className="text-small font-medium text-text-2">
        {soPaginaForaDaFaixa
          ? `A página ${state.page} não existe nesta lista.`
          : `Nenhum cliente encontrado com ${detalhe}.`}
      </p>
      <Link
        href={
          soPaginaForaDaFaixa
            ? buildClientsHref({ ...state, page: 1 })
            : buildClientsHref({ sortBy: state.sortBy, sortDir: state.sortDir })
        }
        // `h-11`, não `h-10`: é a única ação deste estado e, no celular, o alvo
        // de toque principal da tela. 24px é piso de PONTEIRO (SC 2.5.8); o
        // piso de TOQUE é 44px e não cede à densidade. Alinha com o mesmo
        // estado em `/avisos` e `/suporte`, que já estavam em 44.
        className="inline-flex h-11 items-center rounded-sm border border-border bg-surface px-4 text-small font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        {soPaginaForaDaFaixa ? "Voltar à primeira página" : "Limpar filtros"}
      </Link>
    </div>
  );
}

/** Estado de erro com opção de tentar de novo — nunca quebra a página. */
function ErrorState({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertTitle as="h2">Não foi possível carregar os clientes</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <div className="mt-3">
        <RetryButton />
      </div>
    </Alert>
  );
}
