"use client";

import { useCallback, useRef, useState } from "react";
import {
  AssistantStreamEventSchema,
  type AssistantStreamErrorCode,
  type PedidoDeContexto,
} from "@repo/contracts";
import type { MensagemNaTela } from "./message-list";

/**
 * O cliente do stream (Sprint 4, feature 4.3).
 *
 * ⚠️ O NOME COMEÇA COM `use` E O RESTO É PORTUGUÊS, e a mistura é obrigatória:
 * o `react-hooks/rules-of-hooks` identifica hook pelo PREFIXO. Um
 * `usarConversa` não é reconhecido como hook, e o ESLint deixa de verificar as
 * regras de hooks no arquivo inteiro — some a trava, não o aviso. Mesmo padrão
 * do `useRestoreFocusOnClose` do `packages/ui`.
 *
 * PAPEL: fala com `POST /api/assistant/stream`, lê os eventos e mantém o estado
 * da conversa. Fica separado do FAB porque o que ele faz — protocolo, erro,
 * cancelamento — não tem nada a ver com desenho, e misturar os dois faria o
 * componente de tela precisar de rede para ser testado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ TODO EVENTO PASSA PELO ZOD ANTES DE VIRAR ESTADO
 *
 * O stream vem do nosso servidor, então a tentação é confiar. Mas o que chega
 * aqui atravessa proxy, service worker e o que mais estiver no caminho, e um
 * evento malformado que vire estado quebra a tela no meio de uma conversa —
 * quando a pessoa já leu metade da resposta. Evento que não valida é IGNORADO,
 * não derruba o turno.
 */

export interface EstadoDaConversa {
  readonly threadId: string | null;
  readonly mensagens: readonly MensagemNaTela[];
  /** Texto chegando agora. `null` = nenhum turno em andamento. */
  readonly parcial: string | null;
  readonly ferramentaEmCurso: string | null;
  readonly enviando: boolean;
  readonly recusa: AssistantStreamErrorCode | null;
}

const INICIAL: EstadoDaConversa = {
  threadId: null,
  mensagens: [],
  parcial: null,
  ferramentaEmCurso: null,
  enviando: false,
  recusa: null,
};

export function useConversa() {
  const [estado, setEstado] = useState<EstadoDaConversa>(INICIAL);
  const abortRef = useRef<AbortController | null>(null);

  const limpar = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setEstado(INICIAL);
  }, []);

  /**
   * ⚠️ A SUPERFÍCIE É POR TURNO, NÃO POR CONVERSA (D108).
   *
   * Ela chega como argumento de cada envio em vez de ficar guardada no hook, e
   * isso é escolha, não simplificação. Guardá-la faria TODA mensagem seguinte
   * re-resolver a superfície: uma query a mais por turno e, pior, os números da
   * clínica voltando ao provedor em cada pergunta de uma conversa que já mudou
   * de assunto. É a mesma lição do resumo persistido do sprint 5 — uma menção
   * vira N. Quem clicou no cartão pergunta COM contexto; quem digita depois
   * pergunta sem, e a resposta anterior já está no histórico.
   */
  const enviar = useCallback(async (texto: string, superficie?: PedidoDeContexto | null) => {
    const pergunta = texto.trim();
    if (!pergunta) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let threadAtual: string | null = null;
    setEstado((e) => {
      threadAtual = e.threadId;
      return {
        ...e,
        recusa: null,
        enviando: true,
        parcial: "",
        ferramentaEmCurso: null,
        mensagens: [
          ...e.mensagens,
          { id: `local-${e.mensagens.length}`, role: "user", content: pergunta },
        ],
      };
    });

    try {
      const res = await fetch("/api/assistant/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        /*
         * ☠️ O CORPO LEVA A SUPERFÍCIE COMO `{id, params}` E NADA MAIS (D108,
         * AC-6.1.2). Nenhum número que a tela mostra entra aqui: o servidor
         * rebusca sob o RBAC de quem clicou, e é isso que impede o cliente de
         * mandar o número de outra clínica e receber uma explicação sobre ele.
         * Há teste que INSPECIONA este payload.
         */
        body: JSON.stringify({
          threadId: threadAtual,
          mensagem: pergunta,
          superficie: superficie ?? null,
        }),
        signal: controller.signal,
      });

      /*
       * ☠️ RECUSA CHEGA COMO JSON, NÃO COMO STREAM — as duas formas existem de
       * propósito na rota: o que é decidido ANTES de a conversa começar volta
       * como `{ error: codigo }` com o status certo, e só o turno de verdade
       * abre `text/event-stream`. Ler o corpo sem olhar o status faria toda
       * recusa virar "conversa vazia".
       */
      if (!res.ok || !res.body) {
        const corpo = (await res.json().catch(() => null)) as { error?: string } | null;
        setEstado((e) => ({
          ...e,
          enviando: false,
          parcial: null,
          recusa: (corpo?.error as AssistantStreamErrorCode) ?? "internal",
        }));
        return;
      }

      await lerStream(res.body, controller.signal, setEstado);
    } catch (erro) {
      /*
       * Cancelamento não é erro: quem fechou o painel não precisa ver aviso de
       * falha do que ele mesmo interrompeu.
       */
      if (controller.signal.aborted) return;
      void erro;
      setEstado((e) => ({ ...e, enviando: false, parcial: null, recusa: "internal" }));
    }
  }, []);

  return { estado, enviar, limpar };
}

/** Lê o SSE linha a linha e vai empurrando para o estado. */
async function lerStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  setEstado: React.Dispatch<React.SetStateAction<EstadoDaConversa>>,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    /*
     * ⚠️ O SEPARADOR É A LINHA EM BRANCO, e o buffer guarda o resto. Um pedaço
     * da rede pode cortar um evento no meio — processar por chunk em vez de por
     * evento produziria JSON quebrado exatamente nas respostas longas, que são
     * as que mais dependem disso funcionar.
     */
    const partes = buffer.split("\n\n");
    buffer = partes.pop() ?? "";

    for (const parte of partes) {
      const linha = parte.trim();
      if (!linha.startsWith("data:")) continue;
      let cru: unknown;
      try {
        cru = JSON.parse(linha.slice(5).trim());
      } catch {
        continue; // evento ilegível: ignora, não derruba o turno
      }
      const evento = AssistantStreamEventSchema.safeParse(cru);
      if (!evento.success) continue;
      aplicar(evento.data, setEstado);
    }
  }
}

function aplicar(
  evento: ReturnType<typeof AssistantStreamEventSchema.parse>,
  setEstado: React.Dispatch<React.SetStateAction<EstadoDaConversa>>,
): void {
  switch (evento.t) {
    case "inicio":
      setEstado((e) => ({ ...e, threadId: evento.threadId }));
      return;
    case "passo":
      setEstado((e) => ({ ...e, ferramentaEmCurso: evento.ferramenta }));
      return;
    case "texto":
      setEstado((e) => ({
        ...e,
        /* A ferramenta sai de cena quando o texto começa a chegar. */
        ferramentaEmCurso: null,
        parcial: (e.parcial ?? "") + evento.texto,
      }));
      return;
    case "erro":
      setEstado((e) => ({ ...e, recusa: evento.codigo }));
      return;
    case "fim":
      /*
       * ☠️ AQUI A RESPOSTA ENTRA NA LISTA — e é ESTA inserção que o leitor de
       * tela anuncia, uma vez, com o texto inteiro (AC-4.3.4). O `parcial` some
       * no mesmo passo: deixá-lo faria a resposta aparecer duas vezes na tela.
       */
      setEstado((e) => ({
        ...e,
        enviando: false,
        ferramentaEmCurso: null,
        parcial: null,
        mensagens:
          e.parcial === null || e.parcial === ""
            ? e.mensagens
            : [
                ...e.mensagens,
                {
                  id: evento.messageId,
                  role: "assistant" as const,
                  content: e.parcial,
                  incompleta: evento.incompleta,
                  /* B404: o banco caiu ao gravar o que ela acabou de ler. */
                  ...(evento.guardada === false ? { naoGuardada: true } : {}),
                  /* B409: horário citado que não estava no dado lido. */
                  /* Os cartões de proposta do turno (Sprint 5, D104). */
                  ...(evento.propostas?.length ? { propostas: evento.propostas } : {}),
                  ...(evento.horariosSuspeitos?.length
                    ? { horariosSuspeitos: evento.horariosSuspeitos }
                    : {}),
                },
              ],
      }));
      return;
  }
}
