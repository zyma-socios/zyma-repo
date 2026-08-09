"use client";

import { useId, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  COUPON_ESTADO_LABEL,
  COUPON_ORD_LABEL,
  COUPON_VALIDADE_LABEL,
  hrefDoRecorte,
  parseCouponsListState,
  type CouponEstadoFiltro,
  type CouponValidadeFiltro,
  type CouponsOrd,
} from "./coupons-list-url";
import { useSincronizaCuponsUrl } from "./use-sincroniza-cupons-url";

/**
 * Os três seletores da seção de cupons: estado, validade e ordenação — o
 * baseline de `tipo_ui: listagem` que a 4.2 cobra.
 *
 * Todos navegam por `hrefDoRecorte` (que passa por `proximoHref` e zera a
 * trilha), nunca por `URLSearchParams` montado do zero: é o mecanismo do sprint
 * 1, e é o que faz um seletor enxergar a escolha do outro antes de o servidor
 * responder. Aqui isso pesa mais que nas outras listas, porque o round-trip
 * carrega uma chamada ao Stripe — a janela em que `window.location` ainda é a
 * URL antiga é de segundos, não de milissegundos.
 *
 * `scroll: false` no push: a seção de cupons vive no PÉ de `/planos`, abaixo dos
 * três cards de plano. Sem isso, cada troca de filtro jogaria a pessoa de volta
 * ao topo da página, longe do controle que ela acabou de mexer.
 */

/** Classes do gatilho em estado pendente — herdadas de `support-filters.tsx`.
 *
 *  A opacidade cai no CONTEÚDO (`[&>span]`, `[&>svg]`), NUNCA na caixa: a borda
 *  do campo está no mínimo exato da WCAG 1.4.11 (3,06:1 no claro) e a 70% ela
 *  cai para 2,11:1 e reprova. E sem `disabled` — desabilitar o gatilho enquanto
 *  o menu do Radix fecha derruba o foco no `<body>`. */
const GATILHO_PENDENTE = "aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70";

const ESTADOS: CouponEstadoFiltro[] = ["todos", "ativos", "inativos"];
const VALIDADES: CouponValidadeFiltro[] = ["todas", "vigentes", "expirados", "sem-prazo"];
const ORDS: CouponsOrd[] = ["recentes", "codigo", "resgates", "validade"];

export function CouponFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const state = parseCouponsListState((k) => searchParams.get(k));
  const estadoId = useId();
  const validadeId = useId();
  const ordId = useId();
  useSincronizaCuponsUrl();
  const [isPending, startTransition] = useTransition();

  function navegar(patch: Parameters<typeof hrefDoRecorte>[0]) {
    startTransition(() => {
      router.push(hrefDoRecorte(patch), { scroll: false });
    });
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        {/*
          `htmlFor` ALÉM do `aria-labelledby` — os dois, e cada um resolve metade.

          O `aria-labelledby` já dava o nome ao gatilho: quem usa leitor de tela
          ouvia "Estado, caixa de combinação". Mas sem `htmlFor` o rótulo era só
          texto na tela — clicar em "Estado" não fazia nada, e a palavra parece um
          alvo. Quem usa mouse ou toque errava o clique em silêncio, justamente no
          controle mais estreito da seção.

          O `<button>` que o `SelectTrigger` renderiza é elemento ROTULÁVEL (a
          lista do HTML inclui `button`), então a associação nativa vale e o clique
          no rótulo é encaminhado ao gatilho. O `id` do `<label>` passou a ser
          `-label` para o gatilho poder ficar com o `id` limpo — os dois atributos
          apontam para textos idênticos, e `aria-labelledby` vence a precedência
          do nome acessível, então não há nome duplicado.
        */}
        <label
          id={`${estadoId}-label`}
          htmlFor={estadoId}
          className="text-small font-medium text-text-2"
        >
          Estado
        </label>
        <Select
          value={state.estado}
          onValueChange={(v) => navegar({ estado: v as CouponEstadoFiltro })}
        >
          <SelectTrigger
            id={estadoId}
            aria-labelledby={`${estadoId}-label`}
            aria-busy={isPending}
            className={`w-full sm:w-48 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ESTADOS.map((e) => (
              <SelectItem key={e} value={e}>
                {COUPON_ESTADO_LABEL[e]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        {/* `htmlFor` pelo mesmo motivo do rótulo de "Estado". */}
        <label
          id={`${validadeId}-label`}
          htmlFor={validadeId}
          className="text-small font-medium text-text-2"
        >
          Validade
        </label>
        <Select
          value={state.validade}
          onValueChange={(v) => navegar({ validade: v as CouponValidadeFiltro })}
        >
          <SelectTrigger
            id={validadeId}
            aria-labelledby={`${validadeId}-label`}
            aria-busy={isPending}
            className={`w-full sm:w-48 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VALIDADES.map((v) => (
              <SelectItem key={v} value={v}>
                {COUPON_VALIDADE_LABEL[v]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        {/* `htmlFor` pelo mesmo motivo do rótulo de "Estado". */}
        <label
          id={`${ordId}-label`}
          htmlFor={ordId}
          className="text-small font-medium text-text-2"
        >
          Ordenar por
        </label>
        <Select value={state.ord} onValueChange={(v) => navegar({ ord: v as CouponsOrd })}>
          <SelectTrigger
            id={ordId}
            aria-labelledby={`${ordId}-label`}
            aria-busy={isPending}
            className={`w-full sm:w-60 ${GATILHO_PENDENTE}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ORDS.map((o) => (
              <SelectItem key={o} value={o}>
                {COUPON_ORD_LABEL[o]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}
