import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";

/*
 * Pagination — DS §2.x. Padrão ÚNICO de paginação do app (Épico 20, Bloco 3):
 * um componente aqui, e não um por página, senão cada lista reinventa o
 * teclado e o aria (foi exatamente o que aconteceu com os cards de métrica).
 *
 * Server-safe de propósito: recebe HREFS prontos, não callbacks. O estado da
 * paginação mora na URL (searchParams), então "anterior" e "próxima" são
 * links de verdade — o botão voltar do navegador funciona, o link é
 * compartilhável e o RSC revalida sozinho. Um <button onClick> aqui obrigaria
 * "use client" em toda lista e quebraria as três coisas.
 *
 * Sem página → renderiza `null`. Controle de navegação que não navega para
 * lugar nenhum é ruído (mesma regra do menu sem ação, Bloco 1).
 */

export interface PaginationProps {
  /** Página atual, 1-based. */
  page: number;
  /** Total de páginas. `1` (ou menos) esconde o componente. */
  totalPages: number;
  /**
   * Constrói o href de uma página. Quem chama preserva os filtros da URL —
   * paginação que perde o filtro é pior do que não paginar.
   *
   * Opcional SÓ quando `onPageChange` é passado no lugar. Um dos dois precisa
   * existir: paginação sem destino nenhum é ruído.
   */
  hrefFor?: (page: number) => string;
  /**
   * ⚠️ MODO CALLBACK — a exceção, e ela precisa ser justificada no call-site.
   *
   * O padrão desta casa é href, pelos três motivos do topo do arquivo, e ele
   * continua sendo o certo para lista servida pelo servidor. Este modo existe
   * para o caso oposto: quando os itens JÁ ESTÃO no cliente e navegar por URL
   * significaria uma ida ao servidor para reordenar um array que está na mão.
   *
   * No Financeiro isso não é só desperdício. A página é `force-dynamic` e cada
   * abertura grava uma linha de `finance.viewed` numa tabela append-only que
   * ninguém pode limpar — paginar por href encheria a trilha de auditoria de
   * ruído a cada clique (é a mesma preocupação que fez o B143 existir).
   *
   * A régua para escolher: se o servidor precisa BUSCAR outra coisa, use href.
   * Se ele só devolveria o mesmo dado numa ordem diferente, use isto.
   */
  onPageChange?: (page: number) => void;
  /**
   * Rótulo do conjunto, para leitor de tela e para a linha de contagem.
   * Ex.: "consultas", "documentos".
   */
  label: string;
  /** Total de itens no filtro inteiro (não na página). */
  total?: number;
  /**
   * Se `total` é do RECORTE (busca/filtro ativos) ou da BASE inteira.
   *
   * Default `true` — o comportamento anterior, para não mudar o texto de
   * quem já chama este componente sem essa noção. Passe `false`
   * explicitamente quando o chamador SABE que não há filtro nenhum: sem
   * isso o rodapé afirma "22 clientes no filtro" com a base inteira listada
   * e sem busca, o que contradiz o cabeçalho da mesma tela (B58, achado
   * quando o sprint 7 do admin baixou o tamanho de página e a paginação
   * passou a aparecer também no caso sem recorte).
   */
  filtered?: boolean;
  /**
   * Anunciar a contagem numa região viva. Ligado por padrão, porque na maioria
   * das listas esta é a ÚNICA região viva da tela.
   *
   * Desligue quando o call-site já tiver a sua — duas regiões dizendo a mesma
   * coisa em frases diferentes fazem o leitor de tela repetir a contagem a cada
   * busca. É o caso da lista de clientes do admin, onde o anúncio mora no campo
   * de busca justamente para sobreviver aos desfechos em que ESTE componente
   * não existe (uma página só, ou zero resultados).
   */
  announce?: boolean;
  className?: string;
}

/** Janela de páginas ao redor da atual, com reticências nas pontas. */
function pageWindow(page: number, totalPages: number): (number | "…")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const out: (number | "…")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) out.push("…");
  for (let p = start; p <= end; p++) out.push(p);
  if (end < totalPages - 1) out.push("…");
  out.push(totalPages);
  return out;
}

const linkClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-sm px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

export function Pagination({
  page,
  totalPages,
  hrefFor,
  onPageChange,
  label,
  total,
  filtered = true,
  announce = true,
  className,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const prev = page > 1 ? page - 1 : null;
  const next = page < totalPages ? page + 1 : null;

  /*
   * Um destino por página, no modo que o call-site escolheu. `null` significa
   * "não vai a lugar nenhum" (página atual, ou ponta da lista) e o `PageLink`
   * o transforma num `<span aria-disabled>` — âncora sem destino é focável e
   * clicável sem fazer nada, o que é pior que não existir.
   */
  const destino = (p: number | null) =>
    p === null
      ? {}
      : onPageChange
        ? { onSelect: () => onPageChange(p) }
        : { href: hrefFor ? hrefFor(p) : null };

  return (
    <nav
      aria-label={`Paginação de ${label}`}
      className={cn("flex flex-wrap items-center justify-between gap-3", className)}
    >
      <p className="text-sm text-text-2" aria-live={announce ? "polite" : undefined}>
        Página {page} de {totalPages}
        {typeof total === "number"
          ? ` · ${total} ${label}${filtered ? " no filtro" : ""}`
          : null}
      </p>

      <ul className="flex flex-wrap items-center gap-1">
        <li>
          <PageLink {...destino(prev)} aria-label={`Página anterior de ${label}`}>
            <ChevronLeft aria-hidden className="size-4" strokeWidth={1.5} />
            <span className="hidden sm:inline">Anterior</span>
          </PageLink>
        </li>

        {/* Os números somem no celular: 7 alvos de 44px não cabem em 320px e
            "anterior/próxima" resolve 95% da navegação real no telefone. */}
        {pageWindow(page, totalPages).map((p, i) =>
          p === "…" ? (
            <li key={`gap-${i}`} aria-hidden className="hidden px-1 text-muted sm:block">
              …
            </li>
          ) : (
            <li key={p} className="hidden sm:block">
              <PageLink
                {...destino(p === page ? null : p)}
                current={p === page}
                aria-label={`Página ${p}`}
              >
                {p}
              </PageLink>
            </li>
          ),
        )}

        <li>
          <PageLink {...destino(next)} aria-label={`Próxima página de ${label}`}>
            <span className="hidden sm:inline">Próxima</span>
            <ChevronRight aria-hidden className="size-4" strokeWidth={1.5} />
          </PageLink>
        </li>
      </ul>
    </nav>
  );
}

/**
 * Um alvo da paginação. Sem `href` vira `<span aria-disabled>`: âncora sem
 * destino é focável e clicável sem fazer nada, que é pior do que não existir.
 */
function PageLink({
  href,
  onSelect,
  current = false,
  children,
  ...props
}: {
  href?: string | null;
  onSelect?: () => void;
  current?: boolean;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  if (!href && !onSelect) {
    return (
      <span
        aria-disabled={!current || undefined}
        aria-current={current ? "page" : undefined}
        className={cn(
          linkClass,
          current
            ? "bg-sec-container font-semibold text-on-sec-container"
            : "cursor-not-allowed text-muted opacity-50",
        )}
        {...props}
      >
        {children}
      </span>
    );
  }

  const aparencia = cn(linkClass, "text-text-2 hover:bg-surface-2 hover:text-text");

  /*
   * ⚠️ `<button>` no modo callback, e NUNCA uma âncora com `onClick`. Âncora
   * sem `href` some da navegação por teclado e da lista de links do leitor de
   * tela; âncora com `href="#"` polui o histórico e pula o topo da página. O
   * elemento certo para "faz algo aqui mesmo" é botão, e o custo disso é só o
   * `type="button"` que impede envio acidental dentro de formulário.
   */
  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} className={aparencia} {...props}>
        {children}
      </button>
    );
  }

  return (
    <a href={href!} className={aparencia} {...props}>
      {children}
    </a>
  );
}

/**
 * Helper de servidor: normaliza `?p=` e devolve o que a query precisa.
 * Página inválida (0, negativa, texto, além do fim) cai em 1 — URL montada
 * na mão nunca deve dar 500 nem lista vazia sem explicação.
 */
export function resolvePage(
  raw: string | undefined,
  total: number,
  perPage: number,
): { page: number; skip: number; take: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const parsed = Number.parseInt(raw ?? "1", 10);
  const page =
    Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, totalPages) : 1;
  return { page, skip: (page - 1) * perPage, take: perPage, totalPages };
}
