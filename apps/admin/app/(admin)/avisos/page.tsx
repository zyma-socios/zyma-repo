import Link from "next/link";
import { CircleAlert, Megaphone, SearchX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import {
  ANNOUNCEMENT_KIND_LABEL,
  ANNOUNCEMENT_STATE_LABEL,
} from "@repo/contracts";
import { listAnnouncements } from "@/lib/actions/announcements";
import { AnnouncementFilters } from "./_components/announcement-filters";
import { AnnouncementsPagination } from "./_components/announcements-pagination";
import { AnnouncementsTable } from "./_components/announcements-table";
import { NovoAvisoButton } from "./_components/announcement-editor";
import { RetryButton } from "./_components/retry-button";
import { SearchInput } from "./_components/search-input";
import {
  buildAnnouncementsHref,
  parseAnnouncementsState,
  type AnnouncementsListState,
} from "./_components/list-url";

/**
 * Lista de avisos de plataforma (Sprint 2, Feature 2.2).
 *
 * Server component, no mesmo molde de `clientes/page.tsx`: chama a Server Action
 * `listAnnouncements` e renderiza os quatro estados que a SPEC separa — dado,
 * vazio, erro (com "tentar de novo") e carregando (skeleton, em `loading.tsx`).
 * TODO o estado da lista mora na URL (`?estado=`, `?tipo=`, `?q=`, `?ord=`,
 * `?p=`), não em React.
 *
 * A action já barra sessão ausente via `requireAdminContext` (redirect /login), e
 * a leitura auditada (`announcements.listed`) acontece dentro dela.
 *
 * Todo parâmetro vindo da URL é parseado com `safeParse` e cai no padrão quando
 * inválido: link velho com um `?ord=` que não existe mais reordena a lista, nunca
 * derruba a página.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Avisos" };

const NUM_FMT = new Intl.NumberFormat("pt-BR");

export default async function AvisosPage({
  searchParams,
}: {
  // Assinatura aberta de propósito: o parser é quem conhece as chaves, e tipar
  // cinco nomes aqui só duplicaria essa lista num segundo lugar.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  // O MESMO parser que os controles do cliente usam. Ter dois lugares lendo a
  // URL com regras próprias é como o filtro e a busca começam a discordar.
  const state: AnnouncementsListState = parseAnnouncementsState((chave) => params[chave]);

  const result = await listAnnouncements({
    q: state.q,
    state: state.state,
    kind: state.kind,
    ord: state.ord,
    page: state.page,
  });

  // `page > 1` conta como recorte: sem isso, `?p=99` numa lista populada cairia
  // no vazio de "nenhum aviso criado ainda" — que afirma o oposto do que é
  // verdade — e sem link de volta, porque a paginação só existe no ramo com
  // itens. (A action já corrige a página fora da faixa, mas o rótulo do vazio
  // precisa saber que havia recorte.)
  const temRecorte =
    Boolean(state.state) || Boolean(state.kind) || state.q.length > 0 || state.page > 1;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-h1 text-text">Avisos</h1>
            {/* A contagem no cabeçalho, e não só na paginação: a `<Pagination>`
                se esconde quando há uma página só, e o total sumiria junto. */}
            {result.ok ? (
              <p className="text-small tabular-nums text-muted">
                {NUM_FMT.format(result.data.total)}{" "}
                {result.data.total === 1 ? "aviso" : "avisos"}
                {temRecorte ? " no recorte atual" : ""}
              </p>
            ) : null}
          </div>
          <NovoAvisoButton />
        </div>
        <p className="text-small text-muted">
          Comunicados da Zyma para as clínicas-cliente: aparecem no sino de quem
          está no segmento, na janela definida.
        </p>
      </header>

      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        <SearchInput totalResultados={result.ok ? result.data.total : null} />
        <AnnouncementFilters />
      </div>

      {!result.ok ? (
        <ErrorState message={result.error} />
      ) : result.data.rows.length === 0 ? (
        <EmptyState state={state} temRecorte={temRecorte} />
      ) : (
        <div className="flex flex-col gap-4">
          <AnnouncementsTable rows={result.data.rows} />
          <AnnouncementsPagination
            state={state}
            totalPages={result.data.totalPages}
            total={result.data.total}
          />
        </div>
      )}
    </div>
  );
}

/**
 * São DOIS vazios diferentes, e confundi-los é o que faz alguém achar que perdeu
 * dado: "não há nada criado" pede um caminho para criar; "o seu recorte não achou
 * nada" pede um caminho para desfazer o recorte.
 */
function EmptyState({
  state,
  temRecorte,
}: {
  state: AnnouncementsListState;
  temRecorte: boolean;
}) {
  if (!temRecorte) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <Megaphone aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
        <p className="text-small font-medium text-text-2">Nenhum aviso criado ainda.</p>
        <p className="max-w-sm text-small text-muted">
          Um aviso aparece no sino das clínicas do segmento durante a janela que
          você definir. Ele nasce como rascunho — publicar é um passo à parte.
        </p>
        <NovoAvisoButton />
      </div>
    );
  }

  const detalhe = [
    state.q ? `a busca por "${state.q}"` : null,
    state.state ? `o estado "${ANNOUNCEMENT_STATE_LABEL[state.state]}"` : null,
    state.kind ? `o tipo "${ANNOUNCEMENT_KIND_LABEL[state.kind]}"` : null,
  ]
    .filter(Boolean)
    .join(" e ");

  // Página fora da faixa é um caso próprio: os filtros podem estar certos e só a
  // página é que não existe. Mandar "limpar filtros" aqui jogaria fora um
  // recorte que estava bom.
  const soPaginaForaDaFaixa = !detalhe;

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
      <SearchX aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
      <p className="text-small font-medium text-text-2">
        {soPaginaForaDaFaixa
          ? `A página ${state.page} não existe nesta lista.`
          : `Nenhum aviso encontrado com ${detalhe}.`}
      </p>
      <Link
        href={
          soPaginaForaDaFaixa
            ? buildAnnouncementsHref({ ...state, page: 1 })
            : buildAnnouncementsHref({ ord: state.ord })
        }
        // `h-11`, não `h-10`: é a única ação deste estado, e no celular ela é o
        // alvo de toque principal da tela (DS §4.1, regra 4 — piso de 44px).
        // O molde veio de `clientes/page.tsx:168`, que ainda está em 40.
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
      <AlertTitle>Não foi possível carregar os avisos</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <div className="mt-3">
        <RetryButton />
      </div>
    </Alert>
  );
}
