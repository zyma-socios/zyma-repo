import { Fragment } from "react";
import Link from "next/link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@repo/ui/breadcrumb";

/**
 * O cabeçalho das sete telas do painel (sprint 5).
 *
 * Antes disto cada tela escrevia o próprio `<header>` à mão, e duas delas
 * (`/clientes/[tenantId]` e `/suporte/[ticketId]`) repetiam o link "Voltar" com
 * `ArrowLeft` e as classes copiadas em DOIS arquivos cada — a diferença (7) da
 * crítica do dono, e o tipo de duplicação que faz uma tela ficar para trás quando
 * a outra muda.
 *
 * Server-safe de propósito (sem `"use client"`): todas as sete telas são server
 * components, e um cabeçalho que forçasse cliente arrastaria a página inteira
 * junto.
 *
 * ## As três decisões que este componente carrega
 *
 * 1. **A contagem fica ao lado do título**, e não só na paginação. A
 *    `<Pagination>` se esconde com uma página só (comportamento correto, que não
 *    se mexe), e foi assim que o dono leu "sem paginação" numa lista de 27
 *    clínicas em 06/08. O total do RECORTE responde "quantos existem com esse
 *    filtro" — pergunta diferente da que a paginação responde.
 * 2. **Uma ação primária por tela** (`padroes-ui`), com as demais em tonal ou no
 *    overflow. No mobile as ações descem para uma linha própria de largura
 *    total: título órfão à esquerda com controle flutuando à direita é o visual
 *    quebrado clássico de media query preguiçosa
 *    (`design-dashboards/mobile.md`).
 * 3. **Breadcrumb só em tela de fato profunda.** Com sidebar presente ele é
 *    redundante na listagem — entra em `/clientes/[tenantId]` e
 *    `/suporte/[ticketId]`, onde substitui o "Voltar" desenhado à mão e traz
 *    `aria-current` de graça.
 */

export type Crumb = {
  label: string;
  /** Sem `href` = página atual (vira `BreadcrumbPage`, com `aria-current`). */
  href?: string;
};

export function PageHeader({
  breadcrumb,
  media,
  title,
  badge,
  count,
  meta,
  description,
  actions,
}: {
  breadcrumb?: Crumb[];
  /** Avatar/ícone de identidade à esquerda do título (telas de detalhe). */
  media?: React.ReactNode;
  title: string;
  /** Selo de estado ao lado do título (status da assinatura, do chamado…). */
  badge?: React.ReactNode;
  /** Contagem do recorte, já formatada e pluralizada pelo call-site. */
  count?: React.ReactNode;
  /** Linha de metadados da identidade (slug · CNPJ · data). */
  meta?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3">
      {breadcrumb && breadcrumb.length > 0 ? (
        <Breadcrumb>
          <BreadcrumbList>
            {/*
              O separador é IRMÃO do item, nunca filho.

              `BreadcrumbItem` e `BreadcrumbSeparator` são os dois `<li>`, e
              aninhá-los produz `<li>` dentro de `<li>` — HTML inválido que o
              React reporta como erro de hidratação. O molde correto já existia
              em `apps/web/components/dashboard/page-header.tsx:53`; foi ele que
              esta versão deveria ter espelhado desde o começo.
            */}
            {breadcrumb.map((crumb, i) => (
              <Fragment key={`${crumb.label}-${i}`}>
                {i > 0 ? <BreadcrumbSeparator /> : null}
                <BreadcrumbItem>
                  {crumb.href ? (
                    <BreadcrumbLink asChild>
                      <Link href={crumb.href}>{crumb.label}</Link>
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {media ? <div className="shrink-0 pt-0.5">{media}</div> : null}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-h1 break-words text-text">{title}</h1>
              {count ? (
                <p className="text-small tabular-nums text-muted">{count}</p>
              ) : null}
              {/* `items-baseline` no pai deixaria o badge flutuando alto: ele é
                  caixa, não texto. O wrapper devolve o alinhamento vertical. */}
              {badge ? <span className="flex items-center self-center">{badge}</span> : null}
            </div>
            {meta ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-muted">
                {meta}
              </div>
            ) : null}
            {description ? (
              <p className="text-small text-muted">{description}</p>
            ) : null}
          </div>
        </div>

        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </header>
  );
}
