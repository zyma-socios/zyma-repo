/**
 * Rótulos do suporte para a UI do web.
 *
 * Os três de ENUM (`SUPPORT_CATEGORY_LABEL`, `SUPPORT_STATUS_LABEL`,
 * `SUPPORT_STATUS_BADGE`) mudaram de casa no sprint 3 do painel admin: moram em
 * `@repo/contracts/support`, junto do resto do vocabulário de suporte. O motivo
 * está lá — são DUAS interfaces lendo os mesmos enums agora, e o `apps/admin`
 * não pode importar de `apps/web`. Continuam reexportados daqui para os pontos
 * de chamada do web não trocarem de caminho por uma mudança que não é deles.
 *
 * O que fica AQUI é o que é só do web: o rótulo do ESCOPO (D45), que existe
 * porque a listagem da clínica muda de título conforme o papel de quem olha. O
 * painel não tem esse eixo — o admin vê todos os chamados de todas as clínicas.
 */
export {
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_STATUS_BADGE,
  SUPPORT_STATUS_LABEL,
  type SupportBadgeVariant,
} from "@repo/contracts";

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
