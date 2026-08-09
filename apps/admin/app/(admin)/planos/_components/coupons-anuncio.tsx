"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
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
 * DUAS METADES, E A SEGUNDA FALTAVA
 *
 * A versão anterior só anunciava o COMEÇO ("Carregando cupons: página 2,
 * ativos…") e nunca o desfecho: nem contagem, nem "nenhum resultado". Quem usa
 * leitor de tela trocava o filtro, ouvia "carregando" e caía no silêncio — sem
 * saber se vieram doze cupons, se veio zero, ou se a chamada falhou. A
 * `<Pagination>` compartilhada de `packages/ui` fecha a frase
 * (`pagination.tsx:101`); a nossa, que é por cursor e não pôde reusá-la, tinha
 * herdado só a metade do carregamento.
 *
 * O desfecho não pode ser derivado da URL como o começo é: ele depende de
 * quantas linhas o Stripe devolveu, e isso só existe DENTRO da fronteira. Daí a
 * divisão:
 *
 *   - o COMEÇO nasce aqui, de `useSearchParams` — funciona igual para filtro,
 *     ordenação, paginação e link colado de fora, sem inventar um canal entre
 *     componentes que não se conhecem;
 *   - o DESFECHO é publicado por `<CouponsResultado>`, que a seção renderiza
 *     com a frase já montada no servidor, e chega até aqui por contexto. O
 *     contexto atravessa a fronteira de suspense porque o provedor está FORA
 *     dela — é a mesma razão de a região viva estar aqui.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A CARGA DA PÁGINA NÃO ANUNCIA NADA
 *
 * Nem o começo nem o desfecho. Anunciar o recorte na primeira renderização
 * competiria com a leitura normal do documento, e nada mudou ainda — a pessoa
 * acabou de chegar. As duas metades têm guarda PRÓPRIA (e não uma compartilhada)
 * porque a ordem em que elas rodam no primeiro commit é detalhe do React: efeito
 * de filho roda antes de efeito de pai, e uma guarda só faria a segunda metade
 * consumir o crédito da primeira.
 */

/** Publica o desfecho na região viva. `null` fora do provedor — ver `useAnuncio`. */
const AnuncioContext = createContext<((texto: string) => void) | null>(null);

export function CouponsAnuncio({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const [mensagem, setMensagem] = useState("");

  const primeiroRecorte = useRef(true);
  const primeiroResultado = useRef(true);

  useEffect(() => {
    if (primeiroRecorte.current) {
      primeiroRecorte.current = false;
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

  const publicar = useCallback((texto: string) => {
    if (primeiroResultado.current) {
      primeiroResultado.current = false;
      return;
    }
    setMensagem(texto);
  }, []);

  return (
    <AnuncioContext.Provider value={publicar}>
      <p role="status" aria-live="polite" className="sr-only">
        {mensagem}
      </p>
      {children}
    </AnuncioContext.Provider>
  );
}

/**
 * O desfecho, publicado por quem sabe qual foi — a seção, no servidor.
 *
 * Não desenha nada: existe só para atravessar a fronteira de suspense com uma
 * string. A frase chega pronta (ver `anuncioDoResultado` em
 * `coupons-section.tsx`) porque quem conhece a ressalva do recorte — filtro e
 * ordenação valem para a PÁGINA carregada, não para a conta — é o arquivo que
 * calcula o recorte, não este.
 *
 * A dependência é a própria `mensagem`: cada recorte novo remonta a seção e
 * publica de novo, e um recorte que devolvesse o MESMO texto não precisa de um
 * segundo anúncio idêntico.
 */
export function CouponsResultado({ mensagem }: { mensagem: string }) {
  const publicar = useContext(AnuncioContext);

  useEffect(() => {
    publicar?.(mensagem);
  }, [mensagem, publicar]);

  return null;
}
