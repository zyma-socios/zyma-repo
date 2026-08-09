"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  COUPON_ESTADO_LABEL,
  COUPON_ORD_LABEL,
  COUPON_VALIDADE_LABEL,
  parseCouponsListState,
} from "./coupons-list-url";

/**
 * A região viva da seção de cupons — e ela mora FORA da fronteira de
 * `<Suspense>`, o que é a única coisa que a faz funcionar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELA NÃO PODE MORAR DENTRO DA SEÇÃO
 *
 * A seção está sob `<Suspense key={recorte}>` em `planos/page.tsx`: trocar de
 * filtro ou de página DESMONTA a árvore inteira e monta outra. Uma região viva
 * só anuncia o que muda DEPOIS de ela existir no DOM — se ela nasce junto com o
 * próprio texto, no mesmo commit, o leitor de tela não fala nada.
 *
 * Foi exatamente o que aconteceu com a primeira versão: o `role="status"` do
 * skeleton e o `aria-live` do rodapé da paginação estavam os dois dentro da
 * fronteira, e a sequência inteira (carregando → "Página 2, 12 cupons") passava
 * em silêncio. Quem usa leitor de tela trocava o filtro e não sabia se alguma
 * coisa tinha acontecido — o `aria-busy` dos gatilhos é ESTADO, não anúncio.
 *
 * Montada aqui, ela sobrevive às trocas e é a mesma caixa a vida inteira: só o
 * texto dentro dela muda, que é a condição para o anúncio sair.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O TEXTO VEM DA URL, NÃO DOS CONTROLES
 *
 * Nenhum controle "empurra" mensagem para cá. Todo o estado da seção mora na
 * querystring, então derivar dela dá o mesmo resultado sem inventar um canal de
 * comunicação entre componentes que não se conhecem — e funciona igual para o
 * filtro, para a ordenação, para a paginação e para um link colado de fora.
 *
 * O primeiro render é PULADO de propósito: anunciar o recorte na carga da
 * página competiria com a leitura normal do documento, e nada mudou ainda.
 */
export function CouponsAnuncio() {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const [mensagem, setMensagem] = useState("");
  const primeiroRender = useRef(true);

  useEffect(() => {
    if (primeiroRender.current) {
      primeiroRender.current = false;
      return;
    }

    const state = parseCouponsListState((k) => new URLSearchParams(urlKey).get(k));
    const partes = [
      `página ${state.trilha.length + 1}`,
      COUPON_ESTADO_LABEL[state.estado].toLowerCase(),
      COUPON_VALIDADE_LABEL[state.validade].toLowerCase(),
      `ordenado por ${COUPON_ORD_LABEL[state.ord].toLowerCase()}`,
    ];
    setMensagem(`Carregando cupons: ${partes.join(", ")}.`);
  }, [urlKey]);

  return (
    <p role="status" aria-live="polite" className="sr-only">
      {mensagem}
    </p>
  );
}
