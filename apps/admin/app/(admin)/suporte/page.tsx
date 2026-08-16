import Link from "next/link";
import { CircleAlert, PartyPopper, SearchX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL } from "@repo/contracts";
import { listSupportTickets } from "@/lib/actions/support";
import { PageHeader } from "../_components/page-header";
import { PlaybookSheet } from "./_components/playbook-sheet";
import { RetryButton } from "./_components/retry-button";
import { SearchInput } from "./_components/search-input";
import { SupportFilters } from "./_components/support-filters";
import { SupportPagination } from "./_components/support-pagination";
import { SupportTable } from "./_components/support-table";
import {
  buildSupportHref,
  parseSupportListState,
  type SupportListState,
} from "./_components/list-url";

/**
 * Fila de chamados de suporte (Sprint 3, Feature 3.2).
 *
 * É a tela que fecha o laço aberto no sprint 4 do web: até aqui a clínica abria
 * chamado e não havia ninguém do outro lado para responder.
 *
 * Server component, no mesmo molde de `clientes/page.tsx` e `avisos/page.tsx`:
 * chama a Server Action `listSupportTickets` e renderiza os quatro estados que a
 * SPEC separa — dado, vazio, erro (com "tentar de novo") e carregando (skeleton,
 * em `loading.tsx`). TODO o estado da fila mora na URL (`?status=`, `?cat=`,
 * `?q=`, `?ord=`, `?p=`), não em React.
 *
 * A action já barra sessão ausente via `requireAdminContext` (redirect /login), e
 * a leitura auditada (`support.queue_listed`) acontece dentro dela, ANTES da
 * query — sem auditoria, sem dado.
 *
 * Todo parâmetro vindo da URL é parseado com `safeParse` e cai no padrão quando
 * inválido: link velho com um `?status=` que não existe mais reordena a fila,
 * nunca derruba a página.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Suporte" };

const NUM_FMT = new Intl.NumberFormat("pt-BR");

export default async function SuportePage({
  searchParams,
}: {
  // Assinatura aberta de propósito: o parser é quem conhece as chaves, e tipar
  // cinco nomes aqui só duplicaria essa lista num segundo lugar.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  // O MESMO parser que os controles do cliente usam. Ter dois lugares lendo a
  // URL com regras próprias é como o filtro e a busca começam a discordar.
  const state: SupportListState = parseSupportListState((chave) => params[chave]);

  const result = await listSupportTickets({
    q: state.q,
    status: state.status,
    category: state.category,
    ord: state.ord,
    page: state.page,
  });

  /*
   * UM instante congelado para a página inteira.
   *
   * O destaque de SLA e a coluna "Espera" comparam contra o relógio; chamar
   * `Date.now()` dentro da tabela daria a duas linhas do MESMO render relógios
   * diferentes, e deixaria o componente impossível de testar sem esperar o tempo
   * passar. `agora` desce como prop.
   */
  const agora = new Date();

  // `page > 1` conta como recorte: sem isso, `?p=99` numa fila populada cairia
  // no vazio de "está tudo respondido" — que afirma o oposto do que é verdade —
  // e sem link de volta, porque a paginação só existe no ramo com itens. (A
  // action já corrige a página fora da faixa, mas o rótulo do vazio precisa
  // saber que havia recorte.)
  const temRecorte =
    Boolean(state.status) || Boolean(state.category) || state.q.length > 0 || state.page > 1;

  return (
    <div className="flex flex-col gap-6">
      {/*
        DOIS números, e o primeiro é o que importa: "aguardando" é o que ainda
        está com a Zyma, e é a única pergunta agregada que esta tela precisa
        responder no alto. O total do recorte vem depois, porque responde
        "quantos existem com esse filtro" — outra pergunta.

        No cabeçalho, e não só na paginação: a `<Pagination>` se esconde quando
        há uma página só, e o total sumiria junto.
      */}
      <PageHeader
        title="Suporte"
        count={
          result.ok ? (
            <>
              <span className="font-medium text-text-2">
                {NUM_FMT.format(result.data.aguardando)} aguardando
              </span>
              {" · "}
              {NUM_FMT.format(result.data.total)}{" "}
              {result.data.total === 1 ? "chamado" : "chamados"}
              {temRecorte ? " no recorte atual" : ""}
            </>
          ) : undefined
        }
        description="Chamados abertos pelas clínicas. A fila abre pelo mais antigo sem resposta — o que dói é o chamado esquecido."
        /*
         * ⚠️ SPRINT 15 — O ROTEIRO PRECISA SER ACHADO NA HORA.
         *
         * A primeira entrega deste sprint foi um `.md`, e o dono devolveu com a
         * frase que decide: "isso não fica acessível para quem acessa o admin".
         * Esta é a tela onde a pessoa começa o turno, e o slot de ações do
         * cabeçalho estava vazio — a ação primária desta fila é consultar o
         * roteiro, não criar nada.
         */
        actions={<PlaybookSheet />}
      />

      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        <SearchInput totalResultados={result.ok ? result.data.total : null} />
        <SupportFilters />
      </div>

      {!result.ok ? (
        <ErrorState message={result.error} />
      ) : result.data.rows.length === 0 ? (
        <EmptyState state={state} temRecorte={temRecorte} />
      ) : (
        <div className="flex flex-col gap-4">
          <SupportTable rows={result.data.rows} agora={agora} />
          <SupportPagination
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
 * dado: "não há nada na fila" é uma BOA notícia e merece ser dita como tal; "o
 * seu recorte não achou nada" pede um caminho para desfazer o recorte.
 *
 * O primeiro é literalmente um acceptance criterion do sprint: "está tudo
 * respondido", não uma tabela vazia. Uma fila de suporte vazia é o desfecho
 * desejado do trabalho, e a tela que não diz isso trata a vitória como erro.
 */
function EmptyState({
  state,
  temRecorte,
}: {
  state: SupportListState;
  temRecorte: boolean;
}) {
  if (!temRecorte) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-16 text-center">
        <PartyPopper aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
        <p className="text-small font-medium text-text-2">Está tudo respondido.</p>
        <p className="max-w-sm text-small text-muted">
          Nenhum chamado na fila. Quando uma clínica abrir um, ele aparece aqui —
          e um aviso vai para a caixa do suporte.
        </p>
      </div>
    );
  }

  const detalhe = [
    state.q ? `a busca por "${state.q}"` : null,
    state.status ? `o status "${SUPPORT_STATUS_LABEL[state.status]}"` : null,
    state.category ? `a categoria "${SUPPORT_CATEGORY_LABEL[state.category]}"` : null,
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
          ? `A página ${state.page} não existe nesta fila.`
          : `Nenhum chamado encontrado com ${detalhe}.`}
      </p>
      <Link
        href={
          soPaginaForaDaFaixa
            ? buildSupportHref({ ...state, page: 1 })
            : buildSupportHref({ ord: state.ord })
        }
        // `h-11`, não `h-10`: é a única ação deste estado, e no celular ela é o
        // alvo de toque principal da tela (DS §4.1, regra 4 — piso de 44px).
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
      <AlertTitle as="h2">Não foi possível carregar a fila de chamados</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <div className="mt-3">
        <RetryButton />
      </div>
    </Alert>
  );
}
