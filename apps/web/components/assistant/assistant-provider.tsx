"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { PedidoDeContexto } from "@repo/contracts";
import { useConversa, type EstadoDaConversa } from "./use-conversa";

/**
 * A PONTE ENTRE O CARTÃO E O PAINEL (Sprint 6, D146).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O PROBLEMA QUE ISTO RESOLVE, E POR QUE ELE NÃO EXISTIA ANTES
 *
 * Até o sprint 5 o assistente tinha UMA porta de entrada: o próprio botão
 * flutuante, que guardava `aberto` num `useState` privado e era montado uma vez
 * no `app/(app)/layout.tsx`. Funcionava porque ninguém de fora precisava abrir.
 *
 * O sprint 6 põe um botão "pedir ajuda com isto" no cabeçalho de cartões que
 * vivem em OUTRAS telas, e o entregável exige que ele abra o painel JÁ COM A
 * PERGUNTA. Não havia caminho de fora para dentro.
 *
 * ⚠️ POR QUE CONTEXTO E NÃO EVENTO NO `window` OU PARÂMETRO DE URL: o contrato
 * de `abrirCom` é TIPADO, e o `check-types` reprova quem mandar campo errado.
 * Um `CustomEvent` transformaria o contrato em string e escaparia do type-check;
 * um `?assistente=...` sujaria o roteamento de quatro telas para carregar um
 * estado que morre em trinta segundos.
 *
 * ⛔ E POR QUE NÃO UM SEGUNDO PAINEL POR TELA: dois painéis vivos são duas
 * conversas simultâneas e dois botões flutuantes disputando a mesma
 * `safe-area` — que é exatamente a geometria que o `AC-4.3.6` mede.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A CONVERSA MORA AQUI, E NÃO NO FAB — E ISSO É UMA TRAVA CONTRA CORRIDA
 *
 * A versão óbvia seria o provider guardar só `aberto` e deixar um "pedido
 * pendente" para o FAB consumir num efeito. Isso reintroduz a corrida que a
 * D146 nomeia: abrir foca o campo (`useEffect` do FAB) e enviar mexe no mesmo
 * estado, e a ordem entre os dois efeitos não é garantida.
 *
 * Com o `useConversa` aqui em cima, `abrirCom` faz as três coisas na MESMA
 * função, em ordem escrita: guarda a origem do foco, abre, envia. Não há efeito
 * intermediário para correr.
 */

export interface AberturaComPergunta {
  /** A superfície de onde a pessoa perguntou. Só `{id, params}`, nunca o dado. */
  readonly superficie: PedidoDeContexto;
  /** A pergunta pronta que o cartão faz por ela. */
  readonly pergunta: string;
  /**
   * O elemento que pediu a abertura, para o foco VOLTAR para ele ao fechar.
   *
   * ☠️ SEM ISTO O SPRINT 6 CRIARIA UMA REGRESSÃO DE FOCO. O `AC-4.3.3` (B36)
   * diz que o foco volta "para o botão que abriu", e até agora o único que abria
   * era o FAB. Com cartões abrindo o painel, devolver o foco ao FAB jogaria
   * quem navega por teclado para o canto inferior da tela, longe do cartão que
   * ele estava lendo (WCAG 2.4.3).
   */
  readonly origem: HTMLElement | null;
}

export interface ValorDoAssistente {
  readonly memberRole: string;
  readonly aberto: boolean;
  readonly estado: EstadoDaConversa;
  enviar(texto: string, superficie?: PedidoDeContexto | null): Promise<void>;
  abrir(): void;
  /** Fecha e devolve o foco: para a origem da abertura, ou para o `fallback`. */
  fechar(fallback?: HTMLElement | null): void;
  abrirCom(pedido: AberturaComPergunta): void;
}

/**
 * ⚠️ `null` É UM ESTADO LEGÍTIMO, não um esquecimento.
 *
 * O provider só é montado quando o assistente está LIGADO para a clínica
 * (`deveMostrarAssistente`, D122/D113). Sem ele, `useAssistente()` devolve
 * `null` e o `<AskAboutButton>` não renderiza — ou seja, o mesmo interruptor
 * que esconde o painel esconde os botões dos cartões, sem que nenhuma tela
 * precise conhecer a env. Um `throw` aqui obrigaria toda tela com cartão a
 * saber se o assistente está no ar.
 */
const ContextoDoAssistente = createContext<ValorDoAssistente | null>(null);

export function useAssistente(): ValorDoAssistente | null {
  return useContext(ContextoDoAssistente);
}

/**
 * Para quem NÃO pode existir fora do provider: o painel.
 *
 * ⚠️ O `<AskAboutButton>` usa a versão que aceita `null` (ausência é o
 * interruptor); o `<AssistantFab>` usa esta, porque um painel montado fora do
 * provider não é uma clínica com o assistente desligado, é um erro de árvore —
 * e ele apareceria como um botão que abre e não conversa.
 *
 * ⚠️ O `throw` mora DENTRO do hook de propósito: assim o componente chama seus
 * hooks sempre na mesma ordem, e o `react-hooks/rules-of-hooks` não perde a
 * trava do arquivo por causa de um `if` antes de um `useRef`.
 */
export function useAssistenteObrigatorio(): ValorDoAssistente {
  const valor = useContext(ContextoDoAssistente);
  if (!valor) {
    throw new Error("<AssistantFab> precisa estar dentro de <AssistantProvider> (D146).");
  }
  return valor;
}

export function AssistantProvider({
  memberRole,
  children,
}: {
  memberRole: string;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const { estado, enviar } = useConversa();
  /* Ref e não state: mudar a origem do foco não pode redesenhar o painel. */
  const origemRef = useRef<HTMLElement | null>(null);

  const abrir = useCallback(() => {
    origemRef.current = null;
    setAberto(true);
  }, []);

  const fechar = useCallback((fallback?: HTMLElement | null) => {
    setAberto(false);
    /*
     * ☠️ `requestAnimationFrame` PORQUE O PAINEL SAI POR ANIMAÇÃO
     * (`AnimatePresence`). Focar no mesmo tick disputa com o elemento que ainda
     * está saindo, e o foco cai no `<body>` — o mesmo desfecho que o B36
     * produzia. A razão longa está no `assistant-fab.tsx`, de onde esta linha
     * veio.
     */
    /*
     * ☠️ `isConnected` — SEM ISTO O SPRINT 6 REABRIRIA O B36 POR UMA PORTA NOVA.
     *
     * O painel é NÃO-MODAL de propósito: o resto da tela continua operável com
     * ele aberto, e a pessoa pode navegar. Se ela abriu pelo botão de um cartão,
     * trocou de tela e só então fechou, o `origemRef` guarda um nó **desanexado**
     * — e `focus()` num nó fora do documento não faz nada. O foco cai no
     * `<body>`, que é exatamente o desfecho que o B36 descreve: quem navega por
     * teclado volta ao topo do documento depois de cada conversa (WCAG 2.4.3).
     *
     * ⚠️ O `fallback` (o próprio FAB) está SEMPRE montado, então ele é o alvo
     * seguro. Preferir a origem quando ela existe, cair no FAB quando não.
     */
    const origem = origemRef.current;
    const alvo = origem?.isConnected ? origem : (fallback ?? null);
    origemRef.current = null;
    requestAnimationFrame(() => alvo?.focus());
  }, []);

  const abrirCom = useCallback(
    ({ superficie, pergunta, origem }: AberturaComPergunta) => {
      origemRef.current = origem;
      setAberto(true);
      void enviar(pergunta, superficie);
    },
    [enviar],
  );

  const valor = useMemo<ValorDoAssistente>(
    () => ({ memberRole, aberto, estado, enviar, abrir, fechar, abrirCom }),
    [memberRole, aberto, estado, enviar, abrir, fechar, abrirCom],
  );

  return <ContextoDoAssistente.Provider value={valor}>{children}</ContextoDoAssistente.Provider>;
}
