"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Textarea } from "@repo/ui/textarea";
import { AVISO_DE_RETENCAO, TEXTO_DA_RECUSA } from "@/components/assistant/estados";
import { MessageList } from "@/components/assistant/message-list";
import { sugestoesDoPapel } from "@/components/assistant/sugestoes";
import { useConversa } from "@/components/assistant/use-conversa";

/**
 * O ASSISTENTE (Sprint 4, feature 4.3 — D122). Reescrito sobre o backend.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE FOI PRESERVADO DA MAQUETE, E POR QUÊ
 *
 * A D122 diz que a maquete "já resolveu meia dúzia de coisas que valem manter",
 * e a SPEC repete: **preserva posição, ARIA e reduced-motion; troca o miolo**.
 * Então continuam idênticos: a posição acima da tab bar no mobile
 * (`bottom-20` do botão e `bottom-36` do painel, contra a barra de `h-14`), o
 * `aria-expanded`, o `role="dialog"` e o respeito a `prefers-reduced-motion`.
 *
 * ⚠️ Mexer nesses números é mexer no `AC-4.3.6` — a 375px o painel aberto não
 * pode cobrir a tab bar, e há teste que LÊ as classes deste arquivo e refaz a
 * conta. Não é conferência de olho.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O FOCO VOLTA PARA O BOTÃO QUE ABRIU (AC-4.3.3 — B36)
 *
 * O B36 é SISTÊMICO nesta base: 26+ telas tinham o mesmo defeito, e a correção
 * mora no primitivo de diálogo do `packages/ui`. Este painel **não** é um
 * `Dialog` do Radix — é um overlay próprio — então o primitivo não o cobre, e o
 * defeito nasceria de novo num componente novo, que é exatamente o que o
 * critério proíbe.
 *
 * Aqui é direto: o botão é o gatilho, está sempre no DOM, e fechar devolve o
 * foco a ele. Sem isso, quem navega por teclado volta ao topo do documento
 * (WCAG 2.4.3) depois de cada conversa.
 */
export function AssistantFab({ memberRole }: { memberRole: string }) {
  const reduceMotion = useReducedMotion();
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const { estado, enviar } = useConversa();

  const botaoRef = useRef<HTMLButtonElement>(null);
  const rolagemRef = useRef<HTMLDivElement>(null);

  /* Rolagem para o fim a cada novidade — inclusive durante o streaming. */
  useEffect(() => {
    const el = rolagemRef.current?.querySelector("[data-testid='conversa']");
    el?.scrollTo({ top: el.scrollHeight });
  }, [estado.mensagens, estado.parcial, aberto]);

  function fechar() {
    setAberto(false);
    /*
     * ☠️ A DEVOLUÇÃO DO FOCO (B36). `requestAnimationFrame` porque o painel sai
     * por animação de saída (`AnimatePresence`): focar no mesmo tick disputaria
     * com o elemento que ainda está saindo, e o foco cairia no `<body>` — o
     * mesmo desfecho que o defeito original produzia.
     */
    requestAnimationFrame(() => botaoRef.current?.focus());
  }

  function submeter(e: React.FormEvent) {
    e.preventDefault();
    const texto = rascunho.trim();
    if (!texto || estado.enviando) return;
    setRascunho("");
    void enviar(texto);
  }

  const recusa = estado.recusa ? TEXTO_DA_RECUSA[estado.recusa] : null;
  const vazio = estado.mensagens.length === 0 && !estado.enviando && !recusa;

  return (
    <>
      <AnimatePresence>
        {aberto && (
          <motion.div
            ref={rolagemRef}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            role="dialog"
            aria-label="Assistente Zyma IA"
            className="fixed bottom-36 right-4 z-40 flex max-h-[60dvh] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-lg lg:bottom-24 lg:right-6"
          >
            <header className="flex items-center gap-2 border-b border-border bg-sec-container/40 px-4 py-3">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-on-primary">
                <Sparkles aria-hidden className="size-4" strokeWidth={1.5} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">Zyma IA</p>
                {/* A identidade da D125, sem travessão e sem promessa futura. */}
                <p className="text-xs text-text-2">Sua copiloto aqui na clínica</p>
              </div>
              <button
                type="button"
                aria-label="Fechar assistente"
                onClick={fechar}
                className="ml-auto inline-flex size-9 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <X aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </header>

            <MessageList
              mensagens={estado.mensagens}
              parcial={estado.enviando ? (estado.parcial ?? "") : null}
              ferramentaEmCurso={estado.ferramentaEmCurso}
            />

            {vazio && (
              <div className="space-y-2 px-4 pb-3" data-testid="estado-vazio">
                <p className="text-xs text-text-2">Posso começar por aqui:</p>
                <ul className="space-y-1.5">
                  {sugestoesDoPapel(memberRole).map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => void enviar(s)}
                        className="w-full rounded-sm border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="pt-1 text-[0.6875rem] text-text-2" data-testid="aviso-retencao">
                  {AVISO_DE_RETENCAO}
                </p>
              </div>
            )}

            {recusa && (
              <div
                className="mx-4 mb-3 rounded-sm border border-border bg-surface-2 px-3 py-2"
                data-testid={`recusa-${estado.recusa}`}
                role="status"
              >
                <p className="text-sm font-semibold">{recusa.titulo}</p>
                <p className="mt-0.5 text-xs text-text-2">{recusa.corpo}</p>
              </div>
            )}

            <form
              onSubmit={submeter}
              className="flex items-end gap-2 border-t border-border p-3"
            >
              <Textarea
                value={rascunho}
                onChange={(e) => setRascunho(e.target.value)}
                onKeyDown={(e) => {
                  /*
                   * Enter envia, Shift+Enter quebra linha. É a convenção de
                   * chat, e sem ela a pessoa precisa buscar o botão a cada
                   * pergunta — num painel que existe para ser rápido.
                   */
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submeter(e);
                  }
                }}
                aria-label="Mensagem para a Zyma IA"
                placeholder="Pergunte alguma coisa…"
                rows={1}
                disabled={estado.enviando}
                className="max-h-24 min-h-10 resize-none"
              />
              <button
                type="submit"
                aria-label="Enviar mensagem"
                disabled={!rascunho.trim() || estado.enviando}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary text-on-primary transition-[background-color,transform] hover:bg-primary-hover active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Send aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        ref={botaoRef}
        type="button"
        aria-label={aberto ? "Fechar assistente Zyma IA" : "Abrir assistente Zyma IA"}
        aria-expanded={aberto}
        onClick={() => (aberto ? fechar() : setAberto(true))}
        whileHover={reduceMotion ? undefined : { scale: 1.06 }}
        whileTap={reduceMotion ? undefined : { scale: 0.94 }}
        className="fixed bottom-20 right-4 z-40 inline-flex size-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg shadow-primary/25 transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:bottom-6 lg:right-6"
      >
        {aberto ? (
          <X aria-hidden className="size-6" strokeWidth={1.5} />
        ) : (
          <Sparkles aria-hidden className="size-6" strokeWidth={1.5} />
        )}
      </motion.button>
    </>
  );
}
