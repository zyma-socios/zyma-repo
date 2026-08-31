"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Textarea } from "@repo/ui/textarea";
import { AVISO_DE_RETENCAO, TEXTO_DA_RECUSA } from "@/components/assistant/estados";
import { MessageList } from "@/components/assistant/message-list";
import { sugestoesDoPapel } from "@/components/assistant/sugestoes";
import { useAssistenteObrigatorio } from "@/components/assistant/assistant-provider";

/**
 * O ASSISTENTE (Sprint 4, feature 4.3 — D122). Reescrito sobre o backend.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE FOI PRESERVADO DA MAQUETE, E POR QUÊ
 *
 * A D122 diz que a maquete "já resolveu meia dúzia de coisas que valem manter",
 * e a SPEC repete: **preserva posição, ARIA e reduced-motion; troca o miolo**.
 * Continuam idênticos o `aria-expanded`, o `role="dialog"` e o respeito a
 * `prefers-reduced-motion`.
 *
 * ☠️ **A POSIÇÃO NÃO CONTINUOU IDÊNTICA, e este parágrafo já esteve errado.**
 *
 * Ele dizia "`bottom-20` do botão e `bottom-36` do painel, contra a barra de
 * `h-14`" — e essa conta ignorava que a `MobileTabBar` do `app-shell.tsx` soma
 * `pb-[env(safe-area-inset-bottom)]` ao `h-14`. Em aparelho com home indicator
 * a barra ocupa 90px, não 56, e o botão em 80px ficava POR CIMA dela. Os dois
 * agora somam a MESMA safe area (`calc(Nrem+env(safe-area-inset-bottom))`), e é
 * isso que os mantém acima da barra em qualquer aparelho.
 *
 * ⚠️ Mexer nesses números é mexer no `AC-4.3.6` — a 375px o painel aberto não
 * pode cobrir a tab bar, e há teste que LÊ as classes deste arquivo e refaz a
 * conta. Não é conferência de olho. **A trava foi corrigida junto**: ela
 * comparava contra 56 e por isso aprovava a geometria errada.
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
export function AssistantFab() {
  const reduceMotion = useReducedMotion();
  /*
   * ☠️ O `aberto` E A CONVERSA MORAM NO PROVIDER DESDE O SPRINT 6 (D146), e
   * este componente deixou de ser dono dos dois. A razão está inteira no
   * `assistant-provider.tsx`: os botões dos cartões vivem em OUTRAS telas e
   * precisam abrir este painel já com a pergunta, e `useState` privado não tem
   * porta de entrada.
   *
   * ⚠️ O `memberRole` vem de lá pelo mesmo motivo: ele já precisava atravessar
   * até os botões dos cartões, e duas fontes do mesmo papel é uma a mais.
   */
  const { memberRole, aberto, estado, enviar, abrir, fechar: fecharNoContexto } =
    useAssistenteObrigatorio();
  const [rascunho, setRascunho] = useState("");

  const botaoRef = useRef<HTMLButtonElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const rolagemRef = useRef<HTMLDivElement>(null);

  /**
   * ☠️ A DEVOLUÇÃO DO FOCO (B36) MUDOU DE CASA, NÃO DE REGRA.
   *
   * O `requestAnimationFrame` e o porquê dele estão no provider agora, porque
   * quem sabe para ONDE o foco volta é quem sabe QUEM abriu: desde o sprint 6 o
   * painel também abre a partir de um botão de cartão, e devolver o foco ao FAB
   * naquele caso jogaria quem navega por teclado para o canto da tela, longe do
   * cartão que ele estava lendo.
   *
   * ⚠️ O FAB continua passando a si mesmo como FALLBACK: quando foi ele quem
   * abriu, não há origem guardada, e o alvo certo é este botão — que é
   * exatamente o que o `AC-4.3.3` mede.
   */
  /*
   * ⚠️ `useCallback` E NA LISTA DE DEPENDÊNCIAS DO ESCAPE, e a mudança é do
   * sprint 6. Antes `fechar` só tocava `setAberto` e um ref, os dois estáveis;
   * agora ela fecha sobre o `fechar` do contexto, que é um valor de fora. Uma
   * função nova a cada render dentro daquele efeito reassinaria o listener do
   * `document` a cada tecla digitada no campo, e o `react-hooks/exhaustive-deps`
   * reprova com razão.
   */
  const fechar = useCallback(() => {
    fecharNoContexto(botaoRef.current);
  }, [fecharNoContexto]);

  /* Rolagem para o fim a cada novidade — inclusive durante o streaming. */
  useEffect(() => {
    const el = rolagemRef.current?.querySelector("[data-testid='conversa']");
    el?.scrollTo({ top: el.scrollHeight });
  }, [estado.mensagens, estado.parcial, aberto]);

  /**
   * ☠️ ESCAPE FECHA — B405. O painel declara `role="dialog"`, e quem anuncia um
   * papel assume o contrato dele. Sem isto o único caminho por teclado era
   * tabular até "Fechar".
   *
   * ⚠️ No `document` e não no painel: o foco pode estar em qualquer lugar da
   * página (o painel é NÃO-modal de propósito — o resto continua operável).
   * Ouvir só no painel deixaria o Escape morto justamente para quem abriu e
   * saiu dele.
   */
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto, fechar]);

  /**
   * ☠️ ABRIR LEVA O FOCO PARA DENTRO — B405, a outra metade.
   *
   * O painel é renderizado ANTES do botão no DOM, então quem abria ficava com o
   * foco no gatilho e **Tab saía do painel**: alcançar o campo exigia
   * Shift+Tab, andando para trás. Quem usa leitor de tela ouvia
   * `aria-expanded="true"` e não encontrava o conteúdo adiante.
   *
   * ⚠️ **A contrapartida foi escolhida, não ignorada**: focar o CAMPO faz o
   * leitor começar pelo rótulo dele ("Mensagem para a Zyma IA") em vez do nome
   * do diálogo. A alternativa era focar o container com `tabIndex={-1}`, que
   * anuncia o diálogo e obriga um Tab a mais para escrever. Num painel que
   * existe para ser rápido, digitar é o que a pessoa veio fazer.
   */
  useEffect(() => {
    if (aberto) campoRef.current?.focus();
  }, [aberto]);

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
            /*
             * ☠️ O `env(safe-area-inset-bottom)` NÃO É ENFEITE — ver o botão lá
             * embaixo, que é onde o defeito estava. Aqui ele entra para os dois
             * subirem JUNTOS: sem isso, num aparelho com home indicator o painel
             * ficaria 34px mais perto do botão do que no simulador, e a folga de
             * 8px entre eles viraria sobreposição.
             */
            className="fixed bottom-[calc(9rem+env(safe-area-inset-bottom))] right-4 z-40 flex max-h-[60dvh] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-lg lg:bottom-24 lg:right-6"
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
                /* `size-11` = 44px, o mesmo do `Close` do `packages/ui/dialog.tsx`
                   e do "Fechar busca" do `app-shell.tsx`. Estas classes vieram
                   de lá e tinham só o tamanho trocado, para 36px. */
                className="ml-auto inline-flex size-11 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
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

            {/*
              * ☠️ A REGIÃO VIVA É SEMPRE MONTADA — B406, e é a linha inteira do
              * conserto.
              *
              * Antes o `<div role="status">` era condicional (`{recusa && …}`):
              * a região nascia no MESMO instante do conteúdo dela. Vários
              * leitores de tela só anunciam mutação de região que **já
              * existia** — é o bug clássico de toast. Quem usa leitor podia
              * mandar a pergunta e não receber notícia nenhuma de que ela foi
              * RECUSADA: a resposta simplesmente nunca chegava.
              *
              * ⚠️ Agora só o CONTEÚDO alterna. Sem recusa o nó continua no DOM,
              * vazio, sem caixa nem espaçamento — as classes de moldura também
              * são condicionais, senão sobraria uma borda vazia no painel.
              */}
            <div
              role="status"
              className={recusa ? "mx-4 mb-3 rounded-sm border border-border bg-surface-2 px-3 py-2" : undefined}
              data-testid={recusa ? `recusa-${estado.recusa}` : "recusa-vazia"}
            >
              {recusa && (
                <>
                  <p className="text-sm font-semibold">{recusa.titulo}</p>
                  <p className="mt-0.5 text-xs text-text-2">{recusa.corpo}</p>
                </>
              )}
            </div>

            <form
              onSubmit={submeter}
              className="flex items-end gap-2 border-t border-border p-3"
            >
              <Textarea
                ref={campoRef}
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
                /* `size-11` = 44px, o mesmo que o `size: icon` do `Button` do
                   design system define. Era 40px. */
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm bg-primary text-on-primary transition-[background-color,transform] hover:bg-primary-hover active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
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
        onClick={() => (aberto ? fechar() : abrir())}
        whileHover={reduceMotion ? undefined : { scale: 1.06 }}
        whileTap={reduceMotion ? undefined : { scale: 0.94 }}
        /*
         * ☠️ O `env(safe-area-inset-bottom)` É O CONSERTO, e o defeito era este:
         * a tab bar do `app-shell.tsx` é `h-14` (56px) MAIS
         * `pb-[env(safe-area-inset-bottom)]`. Num iPhone com home indicator esse
         * inset é 34px, então a barra ocupa 90px — e `bottom-20` põe o botão em
         * 80px. Ele ficava POR CIMA da barra, bem no canto do 5º item da grade.
         *
         * ⚠️ Não some no simulador de 375px sem inset, onde 80 > 56 e tudo
         * parece certo. Só aparece no aparelho — e o gate `conserta-design-ruim`
         * de 22/08/2026 pegou pela conta, não pela tela.
         */
        className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex size-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg shadow-primary/25 transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:bottom-6 lg:right-6"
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
