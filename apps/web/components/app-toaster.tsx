"use client";

import { useTheme } from "next-themes";
import { Toaster } from "sonner";

/**
 * Toaster global (sonner) sincronizado com o tema ativo.
 *
 * ⚠️ A DURAÇÃO É DECISÃO DE ACESSIBILIDADE (Épico 25, WCAG 2.2.1).
 *
 * O padrão do sonner é 4 segundos, e em vários fluxos o toast é o ÚNICO canal
 * de erro: o paciente que não mudou de coluna, a transação que não salvou, a
 * exportação que falhou. Quatro segundos, no topo da tela — acima de onde o
 * polegar e os olhos estão no celular — é tempo demais curto para quem tem
 * baixa visão e está com 200% de zoom, onde o toast pode nem entrar no campo
 * de visão.
 *
 * O resultado prático era o pior possível: a ação falha, a tela volta ao que
 * era, e a explicação já sumiu. A pessoa conclui que o app está quebrado.
 *
 * `closeButton` porque, esticando a duração, é preciso dar como dispensar.
 * `richColors` porque hoje sucesso e erro são visualmente idênticos (mesmo
 * --surface, mesma --border): só a palavra distingue, o que reprova a WCAG
 * 1.4.1 (cor não pode ser o único meio — aqui não havia nem cor).
 */
const DURACAO_MS = 8000;

export function AppToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="top-center"
      richColors
      closeButton
      duration={DURACAO_MS}
      // O sonner rotula a própria região viva em inglês, dentro de um
      // documento lang="pt-BR".
      containerAriaLabel="Notificações"
      toastOptions={{
        /*
         * ⚠️ MESMA RAZÃO DA LINHA ACIMA, e o gate `acessibilidade` (3ª rodada
         * do sprint 3 da SPEC-ICP-CERTILLION) mediu que ela tinha ficado pela
         * metade: com `closeButton`, o sonner renderiza
         * `aria-label="Close toast"` — medido no DOM vivo, no toast do painel
         * de documentos, dentro de um documento `lang="pt-BR"`.
         *
         * Quem usa leitor de tela em português ouve "Close toast" lido com a
         * fonética errada, no ÚNICO controle que dispensa um toast de 8s.
         */
        closeButtonAriaLabel: "Fechar notificação",
        style: {
          background: "var(--surface)",
          color: "var(--text)",
          border: "1px solid var(--border)",
        },
      }}
    />
  );
}
