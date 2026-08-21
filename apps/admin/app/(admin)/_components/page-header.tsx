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

      {/*
        `gap-5` no mobile e `gap-4` do `sm` para cima: empilhado, a faixa de ações
        encosta na linha de metadados (slug · CNPJ · desde) e as duas leem como um
        bloco só. Lado a lado, 16px já separam o que a coluna separa sozinha.
      */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {media ? <div className="shrink-0 pt-0.5">{media}</div> : null}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {/* ⚠️ `min-w-0` (B330a): sem ele o `<h1>` carrega uma largura
                  mínima automática de item flex e se recusa a ceder, então
                  `break-words` nunca chega a agir e quem transborda é a linha
                  inteira. É a metade do conserto que mora AQUI; a outra está no
                  slot de ações, logo abaixo. */}
              <h1 className="min-w-0 text-h1 break-words text-text">{title}</h1>
              {count ? (
                <p className="text-small tabular-nums text-muted">{count}</p>
              ) : null}
              {/* `items-baseline` no pai deixaria o badge flutuando alto: ele é
                  caixa, não texto. O wrapper devolve o alinhamento vertical. */}
              {badge ? <span className="flex items-center self-center">{badge}</span> : null}
            </div>
            {/* `text-xs` no mobile: metadados são apoio, não conteúdo — em 375px
                eles competiam com o título e empurravam as ações para fora da
                dobra. Do `sm` para cima voltam ao tamanho normal. */}
            {meta ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted sm:text-small">
                {meta}
              </div>
            ) : null}
            {description ? (
              <p className="text-small text-muted">{description}</p>
            ) : null}
          </div>
        </div>

        {/* `w-full` no mobile deixa o call-site distribuir as ações na linha
            inteira (ex.: duas em grade de 2 colunas no detalhe do cliente); do
            `sm` para cima a faixa volta a ter a largura do conteúdo.

            ☠️ O `shrink-0` SAIU DAQUI (B330a), e é a causa que o B200 tratou
            pelo sintoma. Com ele, a faixa de ações se recusava a ceder um pixel:
            a partir da terceira ação ela empurrava o título, que — sem
            `min-w-0`, ver o `<h1>` acima — também não cedia, e o cabeçalho
            transbordava em vez de quebrar. Sem `shrink-0` o `flex-wrap` que já
            está aqui faz o que sempre deveria: as ações descem de linha.

            ⚠️ Isto mexe em SEIS telas do painel. A trava que existe é a de
            CONTAGEM de ações (B330b) mais a de classe em `page-header-*.test`;
            nenhuma das duas mede layout, porque jsdom não calcula geometria.
            Conferência visual das seis é auditoria de navegador, e continua
            pendente — está dito na linha do B330. */}
        {actions ? (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
