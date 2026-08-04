"use client";

import { useState } from "react";
import Link from "next/link";
import { LifeBuoy, MessageSquarePlus, SearchX } from "lucide-react";
import type { SupportCategory, SupportScope, SupportStatus } from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Pagination } from "@repo/ui/pagination";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { NewTicketDialog } from "./new-ticket-dialog";
import { SupportToolbar } from "./support-toolbar";
import {
  supportHref,
  supportHrefCom,
  temFiltroAtivo,
  SUPPORT_FILTERS_VAZIO,
  type SupportFilters,
} from "./support-filters";
import {
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
  descricaoDoEscopo,
  tituloDoEscopo,
} from "./support-labels";

/**
 * LISTAGEM DE /suporte (SPEC 4.2, `tipo_ui=listagem`).
 *
 * Recebe as linhas JÁ CONSULTADAS e JÁ FORMATADAS pela página (RSC). Duas
 * consequências de propósito:
 *
 * • **Nada de `.filter()` aqui.** A visibilidade da D45 é o `where` da query, no
 *   servidor. Se ela fosse aplicada neste componente, os chamados dos outros
 *   ATRAVESSARIAM a rede e ficariam legíveis no payload do RSC — escondidos na
 *   tela e presentes no navegador. O `escopo` chega pronto só para ROTULAR.
 * • **Datas já vêm em string.** A formatação acontece na página, por
 *   `lib/date-format` (B9). Formatar no cliente traria o fuso do navegador de
 *   volta pela porta dos fundos e ainda daria erro de hidratação, porque
 *   servidor e cliente calculariam "há 2 min" em instantes diferentes.
 *
 * O CTA do estado vazio ABRE O FORMULÁRIO (é um `<button>` que muda estado), e
 * não um `<Link>` para a própria rota. Isso é a lição do B12 literalmente: um
 * botão de estado vazio que apontava para a página onde já se estava, e portanto
 * não fazia nada. O teste de componente cobre exatamente este clique.
 */

/** Uma linha da lista, pronta para render — sem `Date` e sem regra de papel. */
export interface SupportTicketCard {
  id: string;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  mensagens: number;
  abertoPorVoce: boolean;
  /** Nome de quem abriu — só no escopo `clinica` (D45). */
  abertoPor: string | null;
  /** "há 5 min" — formatado no servidor, no fuso da clínica. */
  ultimaMensagemRelativa: string;
  /** "23 de julho · 21:30" — o absoluto, no `title` e no leitor de tela. */
  ultimaMensagemAbsoluta: string;
}

export function SupportPageClient({
  rows,
  total,
  page,
  totalPages,
  escopo,
  filtros,
  podeAbrir,
}: {
  rows: readonly SupportTicketCard[];
  total: number;
  page: number;
  totalPages: number;
  escopo: SupportScope;
  filtros: SupportFilters;
  /** `can(role, "support", "create")`, decidido no servidor. */
  podeAbrir: boolean;
}) {
  const [formAberto, setFormAberto] = useState(false);
  const comFiltro = temFiltroAtivo(filtros);

  /*
   * Abrir "Novo chamado". O RETORNO DO FOCO ao gatilho ao fechar (WCAG 2.4.3)
   * é responsabilidade do próprio `DialogContent` do design system desde o
   * B36 — ele captura quem estava focado na abertura e devolve no fechamento,
   * cobrindo tanto o botão do cabeçalho quanto o do estado vazio. O workaround
   * que vivia aqui (guardar `currentTarget` + `setTimeout(focus)`) virou
   * redundante e foi removido.
   */
  function abrirForm() {
    setFormAberto(true);
  }

  return (
    <>
      <Reveal>
        <PageHeader
          title="Suporte"
          description={
            total === 0
              ? descricaoDoEscopo(escopo)
              : `${tituloDoEscopo(escopo)} · ${total} chamado${total !== 1 ? "s" : ""}${
                  comFiltro ? " neste filtro" : ""
                }`
          }
          actions={
            podeAbrir ? (
              <Button size="lg" variant="tonal" onClick={abrirForm}>
                <MessageSquarePlus aria-hidden className="size-4" strokeWidth={1.5} />
                Novo chamado
              </Button>
            ) : undefined
          }
        />
      </Reveal>

      <Reveal index={1}>
        <SupportToolbar filtros={filtros} />
      </Reveal>

      {/*
       * RESULTADO DA BUSCA/FILTRO ANUNCIADO (WCAG 4.1.3).
       *
       * Buscar e filtrar aqui trocam a lista sem mover o foco: quem enxerga vê
       * os cards mudarem, quem não enxerga digita "agenda" e não recebe sinal
       * nenhum de que alguma coisa aconteceu. A contagem visível vive na
       * descrição do cabeçalho e na paginação — e a paginação some quando há
       * uma página só, que é justamente o caso de uma busca que filtrou bem.
       *
       * `polite` (nunca `assertive`): a pessoa está digitando, e interromper a
       * própria digitação a cada resultado é pior do que o silêncio.
       */}
      <p role="status" aria-live="polite" className="sr-only">
        {rows.length === 0
          ? comFiltro
            ? "Nenhum resultado para os filtros escolhidos."
            : "Lista vazia."
          : `${total} chamado${total !== 1 ? "s" : ""} no resultado. Exibindo ${rows.length} nesta página.`}
      </p>

      <Reveal index={2}>
        {rows.length === 0 ? (
          comFiltro ? (
            <EmptyState
              icon={<SearchX strokeWidth={1.5} />}
              title="Nenhum chamado com esses filtros"
              description="Tente outro termo, outro status ou volte a ver todos."
              action={
                <Button asChild variant="secondary" size="md">
                  <Link href={supportHref(SUPPORT_FILTERS_VAZIO)}>Limpar filtros</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<LifeBuoy strokeWidth={1.5} />}
              title="Nenhum chamado por aqui"
              description="Travou, sumiu, ficou estranho ou você teve uma ideia? Abra um chamado e a nossa equipe responde por aqui mesmo."
              action={
                podeAbrir ? (
                  <Button size="md" onClick={abrirForm}>
                    <MessageSquarePlus aria-hidden className="size-4" strokeWidth={1.5} />
                    Abrir o primeiro chamado
                  </Button>
                ) : undefined
              }
            />
          )
        ) : (
          <ol aria-label="Chamados" className="flex flex-col gap-2">
            {rows.map((t) => (
              <li key={t.id}>
                {/*
                 * O CARD INTEIRO é o link. Numa lista de conversas o alvo real é
                 * "esta conversa", não um botão no canto — e em 375px um alvo de
                 * card inteiro é a diferença entre acertar e errar o toque.
                 */}
                <Link
                  href={`/suporte/${t.id}`}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 transition-[transform,box-shadow,border-color] duration-150 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:hover:translate-y-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-sm font-semibold text-text">
                      {t.subject}
                    </p>
                    <Badge variant={SUPPORT_STATUS_BADGE[t.status]}>
                      {SUPPORT_STATUS_LABEL[t.status]}
                    </Badge>
                  </div>

                  <p className="text-xs text-text-2">
                    <span>{SUPPORT_CATEGORY_LABEL[t.category]}</span>
                    <span aria-hidden> · </span>
                    <span className="tabular-nums">
                      {t.mensagens} mensage{t.mensagens === 1 ? "m" : "ns"}
                    </span>
                    <span aria-hidden> · </span>
                    {/* O relativo é o que se lê; o absoluto fica no title para
                        quem precisa da data exata sem abrir o chamado. */}
                    <span title={t.ultimaMensagemAbsoluta}>
                      última mensagem {t.ultimaMensagemRelativa}
                    </span>
                    {/* Só no escopo da clínica: no escopo próprio, "aberto por
                        você" em toda linha é ruído. */}
                    {escopo === "clinica" ? (
                      <>
                        <span aria-hidden> · </span>
                        <span>
                          aberto por {t.abertoPorVoce ? "você" : (t.abertoPor ?? "alguém da equipe")}
                        </span>
                      </>
                    ) : null}
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Reveal>

      {totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={(alvo) => supportHrefCom(filtros, { page: alvo })}
          label="chamados"
          total={total}
        />
      )}

      {podeAbrir && (
        <NewTicketDialog open={formAberto} onOpenChange={setFormAberto} />
      )}
    </>
  );
}
