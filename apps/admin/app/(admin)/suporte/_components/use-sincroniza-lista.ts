"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { sincronizarNavegacaoPendente } from "./list-url";

/**
 * Mantém a intenção de navegação honesta a cada mudança de URL.
 *
 * TODO componente client da fila chama isto — e o "todo" é o ponto. Na lista de
 * clientes, uma primeira versão sincronizava só no campo de busca, e o consumo
 * da intenção no commit passava a depender de ele estar montado: uma tela sem
 * busca (ou um teste que renderizasse só o cabeçalho) deixava a intenção viva
 * depois do commit, pronta para ressuscitar quando a URL de origem fosse
 * revisitada.
 *
 * Cópia por LISTA, e não um hook compartilhado: o `criarNavegacaoEmVoo` de cada
 * tela tem estado próprio (a intenção da fila não pode contaminar a de avisos),
 * então o hook precisa fechar sobre o `list-url` da SUA pasta. O mecanismo em
 * si — que é a parte difícil — está compartilhado em `lib/navegacao-em-voo.ts`.
 *
 * A chave do efeito é a querystring em TEXTO, não o objeto do
 * `useSearchParams`: cada chamada devolve uma instância nova, e depender dela
 * rodaria o efeito a cada render.
 */
export function useSincronizaListaUrl(): void {
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();

  useEffect(() => {
    sincronizarNavegacaoPendente();
  }, [urlKey]);
}
