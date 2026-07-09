"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@repo/ui/cn";
import { Input } from "@repo/ui/input";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

const GREETING: ChatMessage = {
  role: "assistant",
  text: "Oi! Sou a IA da Zyma. Em breve vou resumir históricos, buscar pacientes e responder dúvidas por aqui. Pode deixar sua pergunta que já estou aprendendo com ela.",
};

/**
 * Atalho flutuante da IA (canto inferior direito): mini chat stub — a UI já
 * existe; o cérebro chega com o scribe. Acima da tab bar no mobile.
 */
export function AssistantFab() {
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, open]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setMessages((m) => [
      ...m,
      { role: "user", text },
      {
        role: "assistant",
        text: "Anotado! O assistente entra no ar junto com o fluxo de consulta — sua pergunta ajuda a priorizar o que ele precisa saber.",
      },
    ]);
  }

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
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
                <p className="text-xs text-text-2">Copiloto da clínica · em breve</p>
              </div>
              <button
                type="button"
                aria-label="Fechar assistente"
                onClick={() => setOpen(false)}
                className="ml-auto inline-flex size-9 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <X aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </header>

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
              {messages.map((m, i) => (
                <p
                  key={i}
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed",
                    m.role === "assistant"
                      ? "bg-surface-2 text-text"
                      : "ml-auto bg-primary text-on-primary",
                  )}
                >
                  {m.text}
                </p>
              ))}
            </div>

            <form onSubmit={send} className="flex items-center gap-2 border-t border-border p-3">
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Mensagem para a Zyma IA"
                placeholder="Pergunte algo…"
                className="h-10"
              />
              <button
                type="submit"
                aria-label="Enviar mensagem"
                disabled={!draft.trim()}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary text-on-primary transition-[background-color,transform] hover:bg-primary-hover active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Send aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        aria-label={open ? "Fechar assistente Zyma IA" : "Abrir assistente Zyma IA"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        whileHover={reduceMotion ? undefined : { scale: 1.06 }}
        whileTap={reduceMotion ? undefined : { scale: 0.94 }}
        className="fixed bottom-20 right-4 z-40 inline-flex size-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg shadow-primary/25 transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:bottom-6 lg:right-6"
      >
        {open ? (
          <X aria-hidden className="size-6" strokeWidth={1.5} />
        ) : (
          <Sparkles aria-hidden className="size-6" strokeWidth={1.5} />
        )}
      </motion.button>
    </>
  );
}
