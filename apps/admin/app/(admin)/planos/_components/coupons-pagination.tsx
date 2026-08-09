"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  buildCouponsHref,
  proximoHref,
  type CouponsListState,
} from "./coupons-list-url";
import { useSincronizaCuponsUrl } from "./use-sincroniza-cupons-url";

/**
 * Avançar e voltar na paginação POR CURSOR dos cupons.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE NÃO É A `<Pagination>` DE `packages/ui`
 *
 * A regra da casa é reusar o componente que existe, e o `packages/ui/pagination`
 * existe. Ele não serve aqui, e a razão é de CONTRATO, não de estilo: a API dele
 * é `{ page, totalPages, hrefFor(page) }` — ou seja, ele pressupõe que se sabe
 * quantas páginas há e que qualquer uma delas tem endereço. Numa paginação por
 * cursor as duas coisas são falsas: o Stripe responde `has_more` (um booleano),
 * nunca uma contagem, e "a página 3" só existe depois de percorrer a 1 e a 2.
 *
 * Usá-lo assim mesmo exigiria inventar um `totalPages` — e um `hrefFor(7)` que
 * leva a lugar nenhum é pior que não ter o botão: a `<Pagination>` desenharia
 * sete números clicáveis que o backend não sabe atender. Preferi o controle que
 * o cursor de fato comporta (anterior/próxima) a forçar um componente a mentir.
 *
 * O que foi reusado do original, deliberadamente: alvo de 44px (`min-h-11
 * min-w-11`), os rótulos escondidos em `sm:` no celular, o anel de foco por
 * token, e a regra de que um alvo sem destino vira `<span aria-disabled>` — link
 * focável que não navega é pior do que não existir.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * LINK DE VERDADE, MAS INTERCEPTADO
 *
 * O `href` é real (abrir em nova aba funciona, a trilha inteira vai na URL), mas
 * o clique comum passa por `proximoHref` para registrar a intenção em voo —
 * senão, clicar em "Próxima" logo depois de trocar um filtro montaria o destino
 * a partir da URL ANTIGA e mandaria o cursor de um recorte que já não vale.
 */
export function CouponsPagination({
  state,
  hasMore,
  nextCursor,
  mostrando,
}: {
  state: CouponsListState;
  hasMore: boolean;
  nextCursor: string | null;
  /** Quantos cupons a página corrente está mostrando (depois do filtro). */
  mostrando: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  useSincronizaCuponsUrl();

  const temAnterior = state.trilha.length > 0;
  const temProxima = hasMore && nextCursor !== null;

  // Nada para navegar: uma página só, do começo ao fim. Controle que não navega
  // para lugar nenhum é ruído — mesma regra da `<Pagination>` compartilhada.
  if (!temAnterior && !temProxima) return null;

  const trilhaAnterior = state.trilha.slice(0, -1);
  const trilhaProxima = nextCursor ? [...state.trilha, nextCursor] : state.trilha;
  const pagina = state.trilha.length + 1;

  function navegar(trilha: string[]) {
    startTransition(() => {
      // `scroll: false`: a seção fica no pé de `/planos`. Rolar ao topo a cada
      // clique tiraria da tela justamente o controle que acabou de ser usado.
      router.push(proximoHref({ trilha }), { scroll: false });
    });
  }

  return (
    <nav
      aria-label="Paginação de cupons"
      aria-busy={isPending}
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-small text-text-2">
        Página {pagina} · {mostrando} {mostrando === 1 ? "cupom" : "cupons"} nesta
        página
      </p>

      <ul className="flex flex-wrap items-center gap-1">
        <li>
          <Alvo
            href={temAnterior ? buildCouponsHref({ ...state, trilha: trilhaAnterior }) : null}
            onNavigate={() => navegar(trilhaAnterior)}
            aria-label="Página anterior de cupons"
          >
            <ChevronLeft aria-hidden className="size-4" strokeWidth={1.5} />
            <span className="hidden sm:inline">Anterior</span>
          </Alvo>
        </li>
        <li>
          <Alvo
            href={temProxima ? buildCouponsHref({ ...state, trilha: trilhaProxima }) : null}
            onNavigate={() => navegar(trilhaProxima)}
            aria-label="Próxima página de cupons"
          >
            <span className="hidden sm:inline">Próxima</span>
            <ChevronRight aria-hidden className="size-4" strokeWidth={1.5} />
          </Alvo>
        </li>
      </ul>
    </nav>
  );
}

const alvoClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-sm px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

/**
 * Um alvo da paginação. Sem `href` vira `<span aria-disabled>`: âncora sem
 * destino é focável e clicável sem fazer nada, que é pior do que não existir.
 */
function Alvo({
  href,
  onNavigate,
  children,
  ...props
}: {
  href: string | null;
  onNavigate: () => void;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  if (!href) {
    return (
      // `role="link"` explícito. Um `<span>` sem papel mapeia para `generic`, e
      // `generic` PROÍBE `aria-label` e não suporta `aria-disabled` (o axe
      // reprova com `aria-prohibited-attr`). Como abaixo de `sm:` o rótulo
      // "Anterior" está em `hidden sm:inline` e o ícone é `aria-hidden`, sem o
      // papel este alvo é um botão cinza para quem enxerga e NADA para o leitor
      // de tela. (O `packages/ui/pagination.tsx` tem o mesmo detalhe — está
      // reportado; corrigir lá toca as três listas de outros sprints.)
      <span
        role="link"
        aria-disabled="true"
        className={`${alvoClass} cursor-not-allowed text-muted opacity-50`}
        {...props}
      >
        {children}
      </span>
    );
  }

  return (
    <a
      href={href}
      className={`${alvoClass} text-text-2 hover:bg-surface-2 hover:text-text`}
      onClick={(e) => {
        // Nova aba, nova janela e download continuam sendo do navegador.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate();
      }}
      {...props}
    >
      {children}
    </a>
  );
}
