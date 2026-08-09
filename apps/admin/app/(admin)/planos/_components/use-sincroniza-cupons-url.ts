"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { sincronizarNavegacaoPendente } from "./coupons-list-url";

/**
 * Mantém a intenção de navegação da seção de cupons honesta a cada mudança de
 * URL. TODO componente client da seção chama isto.
 *
 * Cópia por LISTA, e não um hook compartilhado — mesma razão de
 * `suporte/_components/use-sincroniza-lista.ts`: cada `criarNavegacaoEmVoo` tem
 * estado próprio, então o hook precisa fechar sobre o `coupons-list-url` DESTA
 * pasta. A intenção da fila de suporte não pode consumir a da seção de cupons, e
 * vice-versa. O mecanismo em si — a parte difícil — está compartilhado em
 * `lib/navegacao-em-voo.ts`.
 *
 * A chave do efeito é a querystring em TEXTO: `useSearchParams()` devolve uma
 * instância nova a cada chamada, e depender dela rodaria o efeito a cada render.
 */
export function useSincronizaCuponsUrl(): void {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();

  useEffect(() => {
    sincronizarNavegacaoPendente();
  }, [urlKey]);
}
