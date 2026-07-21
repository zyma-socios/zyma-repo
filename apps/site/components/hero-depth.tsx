"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Profundidade do hero (skill 3d-wow, degrau 2 da escada: SVG em parallax).
 *
 * Por que NÃO é WebGL: a escada manda subir só o degrau necessário, e metade
 * dos pedidos de "3D" é melhor servida por camadas vetoriais. Aqui o efeito é
 * paralaxe de ponteiro sobre as camadas que já existem (rede molecular, enzima,
 * véu e o mock do produto), o que custa ~0 kB contra ~300 kB de uma cena
 * Three.js, num site que abre no celular entre consultas.
 *
 * Os três níveis obrigatórios:
 *   completo → ponteiro fino (mouse/trackpad) no desktop: paralaxe amortecida;
 *   leve     → toque/celular: nada de paralaxe (nem sensor, nem jitter);
 *   estático → sem JS, ou `prefers-reduced-motion`: exatamente o que o
 *              servidor mandou. O conteúdo nunca depende disto rodar.
 *
 * Escreve só duas CSS vars (--mx, --my) no container; quem se move são as
 * camadas, por `transform`. Nada de reflow.
 */
export function HeroDepth({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // O wrapper é `display: contents` (não altera layout), então ele não tem
    // caixa: quem mede e observa é o pai, que é a própria seção do hero.
    const el = ref.current?.parentElement;
    if (!el) return;

    // Nível estático: respeita a preferência antes de qualquer coisa.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Nível leve: sem ponteiro fino (dedo), não há paralaxe que faça sentido.
    if (!window.matchMedia("(pointer: fine)").matches) return;

    let raf = 0;
    let visible = true;
    // Alvo (para onde o ponteiro aponta) e atual (o que é pintado): a
    // diferença entre os dois, suavizada, é o amortecimento. Posição crua
    // é o que faz paralaxe parecer amadora.
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const onPointerMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      // Normaliza para -0.5..0.5 a partir do centro do hero.
      targetX = (e.clientX - r.left) / r.width - 0.5;
      targetY = (e.clientY - r.top) / r.height - 0.5;
    };

    const tick = () => {
      // Lerp: 8% do caminho por frame. Independente de FPS o suficiente para
      // um efeito ambiente, e sem dependência de delta time.
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      el.style.setProperty("--mx", currentX.toFixed(4));
      el.style.setProperty("--my", currentY.toFixed(4));
      raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (raf) return;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    // Pausa fora da viewport e com a aba escondida (exigência da skill:
    // rAF rodando atrás de aba oculta é bateria jogada fora).
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (visible && !document.hidden) start();
        else stop();
      },
      { threshold: 0 },
    );
    io.observe(el);

    const onVisibility = () => {
      if (document.hidden) stop();
      else if (visible) start();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      io.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      el.style.removeProperty("--mx");
      el.style.removeProperty("--my");
    };
  }, []);

  return (
    <div ref={ref} className="contents">
      {children}
    </div>
  );
}
