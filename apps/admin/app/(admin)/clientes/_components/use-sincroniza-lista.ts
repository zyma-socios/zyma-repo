"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { sincronizarNavegacaoPendente } from "./list-url";

/**
 * Mantém a intenção de navegação honesta a cada mudança de URL.
 *
 * TODO componente client da lista chama isto — e o "todo" é o ponto. Numa
 * primeira versão só o campo de busca sincronizava, e o consumo da intenção
 * no commit passava a depender de ele estar montado: uma tela sem busca (ou um
 * teste que renderizasse só o cabeçalho) deixava a intenção viva depois do
 * commit, pronta para ressuscitar quando a URL de origem fosse revisitada.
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
