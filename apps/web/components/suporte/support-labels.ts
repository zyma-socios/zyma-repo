import type { SupportCategory, SupportStatus } from "@repo/contracts";

/**
 * Rótulos em pt-BR dos enums do suporte (AGENTS: identificador em inglês, copy
 * em português). Um lugar só — a lista, a thread e o estado vazio leem daqui,
 * senão "Em andamento" vira "Em atendimento" em uma das três telas.
 */

export const SUPPORT_CATEGORY_LABEL: Record<SupportCategory, string> = {
  PROBLEMA: "Problema",
  SUGESTAO: "Sugestão",
  DUVIDA: "Dúvida",
  COBRANCA: "Cobrança",
};

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  ABERTO: "Aberto",
  EM_ANDAMENTO: "Em andamento",
  RESPONDIDO: "Respondido",
  FECHADO: "Fechado",
};

/**
 * Variante do Badge por status. `RESPONDIDO` é `success` de propósito: do ponto
 * de vista de quem abriu, a boa notícia é ter resposta para ler — a bola está
 * com a clínica, e é isso que o verde chama. `FECHADO` é neutro: encerrado não é
 * erro nem conquista.
 */
export const SUPPORT_STATUS_BADGE: Record<
  SupportStatus,
  "neutral" | "primary" | "success" | "warning" | "info" | "danger"
> = {
  ABERTO: "info",
  EM_ANDAMENTO: "warning",
  RESPONDIDO: "success",
  FECHADO: "neutral",
};

/**
 * Rótulo do que a listagem está mostrando (D45).
 *
 * Recebe o `escopo` que o SERVIDOR calculou. A UI não pergunta "esta pessoa é
 * ADMIN?" para escolher a frase: recalcular a regra de papel no cliente é como
 * as duas verdades passam a divergir — e a que diverge é a que vaza.
 */
export function tituloDoEscopo(escopo: "proprio" | "clinica"): string {
  return escopo === "clinica" ? "Chamados da clínica" : "Seus chamados";
}

export function descricaoDoEscopo(escopo: "proprio" | "clinica"): string {
  return escopo === "clinica"
    ? "Você administra a clínica, então enxerga os chamados abertos por toda a equipe."
    : "Você enxerga os chamados que abriu.";
}
