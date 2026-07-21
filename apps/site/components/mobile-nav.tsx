"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
}

/**
 * Navegação mobile do site (Épico 19, Bloco 4).
 *
 * Até aqui o header no celular tinha logo, tema e "Testar grátis" e NENHUM
 * caminho para Planos, Sobre ou Contato: quem entrava pelo telefone só
 * chegava lá pelo rodapé.
 *
 * Decisões:
 * - Painel `absolute` ancorado no <header> (que é sticky, logo é um ancestral
 *   posicionado). Não é `fixed` de propósito: o header tem `backdrop-blur`, e
 *   backdrop-filter cria bloco de contenção — `fixed` ali dentro deixaria de
 *   ser relativo à viewport e o resultado dependeria do suporte do navegador.
 * - Overlay e painel são `inset-x-0`: nunca mais largos que a viewport, então
 *   não existe scroll horizontal com o menu aberto.
 * - Nada de acordeão que empurra o conteúdo. Empurrar layout no celular
 *   reflui a página e joga o dedo do usuário em outro lugar.
 * - Foco preso enquanto aberto, `Esc` fecha, o foco volta para o gatilho.
 * - Movimento pelos tokens (`--dur-base`, `--ease-out`) e só em
 *   `opacity`/`transform`. Com `prefers-reduced-motion` o painel só aparece.
 */
export function MobileNav({
  items,
  loginUrl,
}: {
  items: NavItem[];
  loginUrl: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const focusables = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    // O primeiro foco vai para dentro do painel: sem isso o Tab continuaria
    // no header, atrás do overlay.
    focusables()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key !== "Tab") return;

      // Armadilha de foco: Tab no último volta ao primeiro e vice-versa.
      const list = focusables();
      const first = list[0];
      const last = list[list.length - 1];
      if (!first || !last) return;

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    // Trava o scroll do fundo enquanto o painel está aberto.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  /** Fechar sempre devolve o foco a quem abriu (WCAG 2.4.3). */
  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Fechar o menu" : "Abrir o menu"}
        className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:hidden"
      >
        {open ? (
          <X aria-hidden className="size-5" strokeWidth={1.75} />
        ) : (
          <Menu aria-hidden className="size-5" strokeWidth={1.75} />
        )}
      </button>

      {/* Overlay: fecha ao toque fora. Sempre montado, senão não há transição. */}
      <div
        aria-hidden
        onClick={close}
        data-open={open}
        className="absolute inset-x-0 top-full z-40 h-[calc(100dvh-4rem)] bg-text/25 opacity-0 transition-opacity duration-(--dur-base) ease-out data-[open=false]:pointer-events-none data-[open=true]:opacity-100 motion-reduce:transition-none md:hidden"
      />

      <div
        ref={panelRef}
        id={panelId}
        data-open={open}
        // `hidden` mataria a transição; `inert` tira do foco e da leitura sem
        // desmontar. Fechado ainda fica invisível e sem pointer-events.
        inert={!open}
        className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-border bg-bg shadow-soft transition-[opacity,transform] duration-(--dur-base) ease-out data-[open=false]:pointer-events-none data-[open=false]:-translate-y-2 data-[open=false]:opacity-0 motion-reduce:transition-none motion-reduce:data-[open=false]:translate-y-0 md:hidden"
      >
        {/* Rótulo diferente do <nav> do desktop de propósito: os dois ficam no
            DOM (a troca é por media query) e dois "Principal" confundem o
            leitor de tela. */}
        <nav aria-label="Menu" className="px-4 py-2 sm:px-6">
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  // Fecha ao navegar: âncora na mesma página não desmonta o
                  // componente, então o clique é o único sinal confiável.
                  onClick={close}
                  className="flex min-h-11 items-center rounded-sm px-2 text-body font-semibold text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="mt-1 border-t border-border pt-1">
              <a
                href={loginUrl}
                onClick={close}
                className="flex min-h-11 items-center rounded-sm px-2 text-body font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Entrar
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </>
  );
}
