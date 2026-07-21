"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Reveal no scroll sem dependência de animação (Épico 17).
 *
 * Contrato de robustez: o conteúdo nasce VISÍVEL. O JS é quem "arma" a
 * animação (classe .reveal-armed) e só então observa a interseção; se o JS
 * falhar, não carregar ou o usuário pedir menos movimento, o bloco fica no
 * estado final. A classe só ANIMA, nunca esconde permanentemente.
 */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  /**
   * Posição do item entre os irmãos. O atraso sai do token `--stagger` do
   * sistema de motion, não de um número escolhido no olho por chamada.
   */
  index?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Só a partir daqui o conteúdo é escondido: se qualquer condição acima
    // falhar (ou o JS nem rodar), o bloco fica visível como veio do servidor.
    el.classList.add("reveal-armed");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("revealed");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -60px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      style={index ? { transitionDelay: `calc(var(--stagger) * ${index})` } : undefined}
    >
      {children}
    </div>
  );
}
