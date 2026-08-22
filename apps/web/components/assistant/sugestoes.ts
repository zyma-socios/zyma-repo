/**
 * As TRÊS sugestões do painel vazio, por cargo (Sprint 4, feature 4.3 —
 * D126/AC-4.3.7).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ELAS SÃO POR CARGO, E POR QUE ISSO NÃO É ENFEITE
 *
 * A D126 pôs a SECRETARIA no assistente desde o dia 1 — ela tem a melhor razão
 * valor/risco do produto: a rotina mais repetitiva e o menor catálogo de
 * ferramentas. E a consequência escrita na própria decisão é esta lista: *"uma
 * secretária não vê 'como foi meu mês?'"*.
 *
 * O motivo é concreto e não é delicadeza. Sugerir uma pergunta que o papel não
 * pode responder produz uma RECUSA no primeiro contato da pessoa com a
 * ferramenta — o painel convida, ela clica, e leva um "não posso te mostrar
 * isso". O gate duplo da D102 recusaria certo; o problema é a interface ter
 * convidado.
 *
 * ⚠️ E o inverso também é desenho: cada lista fala da rotina DAQUELE cargo, e é
 * isso que faz a primeira pergunta ser útil em vez de demonstrativa.
 */

/** Um cargo, no vocabulário do `member.role` (CSV, ex. "ADMIN,MEDICO"). */
export type CargoDoPainel = "gestao" | "medico" | "gestao_e_medico" | "recepcao";

/**
 * Deriva o cargo do `member.role` CRU.
 *
 * ⚠️ ESPELHA `registroDoCargo` do `@repo/core` DE PROPÓSITO, e os dois precisam
 * concordar: aquele escolhe o registro de VOZ que vai no envelope de contexto,
 * este escolhe o que a tela SUGERE. Sugerir a rotina de gestão para quem vai
 * receber a voz da recepção é um produto falando duas línguas na mesma tela.
 *
 * Não é importado de lá porque aquele devolve o RÓTULO em português que o
 * prompt casa (`"Gestão e atendimento na mesma pessoa"`), e casar rótulo de
 * prompt para escolher lista de UI amarraria a tela à redação do prefixo
 * congelado — que muda por razões de voz, não de interface.
 */
export function cargoDoPainel(memberRole: string): CargoDoPainel {
  const papeis = memberRole.split(",").map((p) => p.trim().toUpperCase());
  const admin = papeis.includes("ADMIN");
  const medico = papeis.includes("MEDICO");
  if (admin && medico) return "gestao_e_medico";
  if (admin) return "gestao";
  if (medico) return "medico";
  return "recepcao";
}

/**
 * ⚠️ TRÊS por cargo, e o número é da SPEC (AC-4.3.1: "vazio com 3 sugestões por
 * papel"). Mais que isso vira menu — e menu num painel vazio é a interface
 * pedindo para a pessoa escolher em vez de perguntar.
 */
export const SUGESTOES: Record<CargoDoPainel, readonly string[]> = {
  gestao: [
    "Como foi meu mês?",
    "Quais contas vencem esta semana?",
    "Quantas consultas aconteceram ontem?",
  ],
  medico: [
    "Como está minha agenda amanhã?",
    "Tenho rascunho de prontuário esperando revisão?",
    "Quantos pacientes atendi esta semana?",
  ],
  gestao_e_medico: [
    "Como está minha agenda amanhã?",
    "Como foi meu mês?",
    "Tenho rascunho de prontuário esperando revisão?",
  ],
  /*
   * ⛔ NADA DE FATURAMENTO AQUI. A recepção lança recebimento (decisão de
   * 20/07), mas não vê agregado financeiro — e "como foi meu mês?" é agregado.
   * É literalmente o exemplo que a D126 escreveu.
   */
  recepcao: [
    "Quem tem consulta hoje?",
    "Como faço para remarcar uma consulta?",
    "Tem horário livre na quinta de manhã?",
  ],
};

/** As três sugestões que este `member.role` vê. */
export function sugestoesDoPapel(memberRole: string): readonly string[] {
  return SUGESTOES[cargoDoPainel(memberRole)];
}
