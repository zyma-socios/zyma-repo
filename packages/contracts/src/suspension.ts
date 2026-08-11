import { z } from "zod";

/**
 * Suspensão de clínica — vocabulário e contratos (Sprint 8, D61–D66).
 *
 * Suspender é a ação mais destrutiva do painel: corta o acesso de uma clínica
 * inteira ao próprio app E pausa a cobrança dela no Stripe (D61). Este arquivo
 * é o vocabulário compartilhado entre o `apps/admin` (quem age), o `apps/web`
 * (quem é gateado) e o e-mail (quem avisa).
 */

/* ── Motivo: código fechado, nunca prosa (D62) ────────────────────────── */

/**
 * Espelha o enum `SuspensionReason` do Prisma. A lista sai da §11.1 dos Termos
 * de Uso, que é a cláusula que autoriza a suspensão.
 *
 * ⚠️ POR QUE ENUM E NÃO STRING: a `AdminAuditLog` é append-only por construção.
 * Texto livre gravado ali não pode ser corrigido nem apagado — e prosa escrita
 * no calor de uma suspensão vira registro permanente. Fechar o vocabulário
 * também elimina de graça o risco de um admin digitar nome de paciente aqui.
 */
export const SuspensionReasonSchema = z.enum([
  "VIOLACAO_DOS_TERMOS",
  "USO_ILICITO_OU_FRAUDE",
  "INADIMPLENCIA",
  "ORDEM_DE_AUTORIDADE",
  "PEDIDO_DA_CLINICA",
  "CONTA_DE_TESTE",
]);
export type SuspensionReason = z.infer<typeof SuspensionReasonSchema>;

/**
 * O que o ADMIN vê no seletor. Direto, porque quem escolhe precisa saber
 * exatamente o que está registrando na trilha.
 */
export const SUSPENSION_REASON_LABEL: Record<SuspensionReason, string> = {
  VIOLACAO_DOS_TERMOS: "Violação dos Termos de Uso",
  USO_ILICITO_OU_FRAUDE: "Uso ilícito ou fraude",
  INADIMPLENCIA: "Inadimplência",
  ORDEM_DE_AUTORIDADE: "Ordem de autoridade competente",
  PEDIDO_DA_CLINICA: "Pedido da própria clínica",
  CONTA_DE_TESTE: "Conta de teste (interna)",
};

/**
 * O que a CLÍNICA lê no e-mail. Deliberadamente mais neutro que o rótulo do
 * admin, e a diferença não é estética.
 *
 * A D62 manda informar o motivo; ela NÃO manda acusar. "Uso ilícito ou fraude"
 * é a classificação interna de uma suspeita — mandá-la nesse tom para uma
 * clínica que depois se prove inocente é o parágrafo que reaparece numa ação
 * judicial. O rótulo neutro diz a mesma coisa sem afirmar culpa, e mantém a
 * porta do chamado aberta, que é como ela contesta.
 */
export const SUSPENSION_REASON_EMAIL_LABEL: Record<SuspensionReason, string> = {
  VIOLACAO_DOS_TERMOS: "descumprimento dos Termos de Uso",
  USO_ILICITO_OU_FRAUDE: "suspeita de uso irregular da plataforma",
  INADIMPLENCIA: "pendência financeira",
  ORDEM_DE_AUTORIDADE: "determinação de autoridade competente",
  PEDIDO_DA_CLINICA: "solicitação da própria clínica",
  // Nunca chega a ser usado — ver `SUSPENSION_REASON_NOTIFICA_CLINICA`.
  CONTA_DE_TESTE: "manutenção interna",
};

/**
 * Quais motivos disparam e-mail para a clínica.
 *
 * A D62 diz "sempre"; `CONTA_DE_TESTE` é a exceção, e ela mora AQUI, no dado, e
 * não num `if` dentro da action nem na cabeça de quem clica. Conta interna não
 * tem cliente do outro lado para avisar, e mandar "sua clínica foi suspensa"
 * para um e-mail de teste do próprio time é ruído que treina todo mundo a
 * ignorar o aviso de verdade.
 *
 * ⚠️ O e-mail para os DEMAIS ADMINS (D64) não passa por este mapa: ele vale para
 * os seis motivos, sem exceção. Ele existe para ninguém agir sozinho no escuro.
 */
export const SUSPENSION_REASON_NOTIFICA_CLINICA: Record<SuspensionReason, boolean> = {
  VIOLACAO_DOS_TERMOS: true,
  USO_ILICITO_OU_FRAUDE: true,
  INADIMPLENCIA: true,
  ORDEM_DE_AUTORIDADE: true,
  PEDIDO_DA_CLINICA: true,
  CONTA_DE_TESTE: false,
};

/* ── Contratos das duas ações ─────────────────────────────────────────── */

/**
 * Referência do caso que motivou a suspensão (nº de chamado, ofício, protocolo).
 *
 * É o único campo de texto livre do fluxo, e por isso tem teto curto e formato
 * restrito: serve para APONTAR para onde a prosa está, nunca para conter a
 * prosa. O que não couber aqui mora no chamado ou no documento — lugares de onde
 * se pode apagar, ao contrário da trilha.
 */
export const SUSPENSION_CASE_REF_MAX = 64;

const CaseRefTexto = z
  .string()
  .trim()
  .max(SUSPENSION_CASE_REF_MAX)
  // Sem espaço em branco no meio e sem pontuação de frase: um protocolo cabe,
  // uma narrativa não. É a trava que impede o campo de virar "motivo livre".
  //
  // `+` e não `*`: com `*` a string vazia passava pelo formato e chegava ao banco
  // como `""` — indistinguível de "havia referência e alguém apagou".
  .regex(
    /^[A-Za-z0-9._/#-]+$/,
    "use só letras, números e . _ / # - (é uma referência, não uma descrição)",
  )
  /*
   * ⚠️ E PRECISA TER NÚMERO.
   *
   * O formato acima recusa espaço, mas ponto é caractere legítimo de protocolo —
   * e com ele a prosa entra separada por pontos: `paciente.joao.hiv.positivo`
   * passava inteiro. Num campo que grava em tabela APPEND-ONLY, isso é dado
   * clínico impossível de apagar, chegando pela porta que a trava de espaço
   * parecia ter fechado.
   *
   * Exigir dígito é o que separa referência de frase: chamado, protocolo, ofício
   * e processo têm número — sempre. Frase montada com pontos, não.
   */
  .regex(/[0-9]/, "uma referência tem número (nº do chamado, protocolo ou ofício)");

/**
 * Campo vazio é AUSÊNCIA, não string vazia.
 *
 * A tela já manda `undefined` quando o admin não digita nada, mas a action é
 * chamável direto; `""` ou `"   "` vindo de fora não pode reprovar uma suspensão
 * legítima por causa de um campo opcional. Normaliza antes de validar.
 */
const CaseRefSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim().length === 0 ? undefined : v),
  CaseRefTexto.optional(),
);

/**
 * Carimbo do instante em que a confirmação foi montada, em ISO. É o material da
 * `idempotencyKey` da chamada ao Stripe, e a semântica é a MESMA que o sprint 4
 * estabeleceu para cupom (D60):
 *
 *   • RETRY do mesmo submit reenvia o carimbo IDÊNTICO → mesma chave → o Stripe
 *     devolve o resultado da primeira chamada em vez de pausar de novo;
 *   • VOLTAR na etapa 1 e reconfirmar é uma confirmação NOVA → carimbo novo.
 *
 * Sem ele, a chave teria de ser derivada só do `tenantId` — e aí uma segunda
 * suspensão legítima (depois de uma reativação) reusaria a chave da primeira e
 * seria engolida pelo Stripe como duplicata.
 */
/**
 * Janela em que o carimbo é aceito (B78, segunda metade).
 *
 * A verificação de estado no Stripe (`retrieve` depois do `update`) é o conserto
 * principal: com ela, a action para de AFIRMAR uma pausa que não aconteceu. Esta
 * janela é a segunda camada, e fecha a porta antes: carimbo de horas atrás só
 * chega aqui por replay de payload ou aba parada na etapa 2 desde ontem — nos
 * dois casos, a decisão é velha e quem confirma precisa reconfirmar.
 *
 * Dez minutos é folgado para ler os três efeitos e clicar, e curto o bastante
 * para não alcançar a janela de 24h em que o Stripe repete resposta por chave.
 */
export const SUSPENSION_CARIMBO_VALIDO_MS = 10 * 60_000;

const CarimboSchema = z
  .string()
  .datetime()
  .refine(
    (iso) => {
      const t = Date.parse(iso);
      if (Number.isNaN(t)) return false;
      const idade = Date.now() - t;
      // Aceita relógio do cliente ADIANTADO em até um minuto: negar por isso
      // faria a tela recusar a confirmação de quem tem o horário mal ajustado,
      // que é problema dele e não nosso — e o `retrieve` cobre o resto.
      return idade <= SUSPENSION_CARIMBO_VALIDO_MS && idade >= -60_000;
    },
    "confirmação expirada — reabra o diálogo e confirme de novo",
  );

export const SuspendTenantSchema = z.object({
  tenantId: z.string().min(1),
  reason: SuspensionReasonSchema,
  /** Opcional: nem toda suspensão nasce de um caso formal. */
  // `.optional()` de novo, por fora do `preprocess`: sem ele a CHAVE viraria
  // obrigatória no tipo (o `optional` de dentro só permite o valor `undefined`).
  caseRef: CaseRefSchema.optional(),
  criadoEm: CarimboSchema,
});
export type SuspendTenantInput = z.infer<typeof SuspendTenantSchema>;

export const ReactivateTenantSchema = z.object({
  tenantId: z.string().min(1),
  criadoEm: CarimboSchema,
});
export type ReactivateTenantInput = z.infer<typeof ReactivateTenantSchema>;

/**
 * A chave de idempotência das duas operações. Determinística e composta no
 * SERVIDOR — o cliente manda o carimbo, nunca a chave, senão ele escolheria a
 * identidade da operação.
 */
export function suspensionIdempotencyKey(
  operacao: "pausar" | "retomar",
  tenantId: string,
  criadoEm: string,
): string {
  return `tenant-${operacao}-${tenantId}-${criadoEm}`;
}

/* ── O estado, como as duas pontas o leem ─────────────────────────────── */

/**
 * A suspensão ABERTA de uma clínica, ou `null`. É o que o gate do `apps/web`
 * consulta e o que o painel exibe.
 */
export interface TenantSuspensionView {
  id: string;
  tenantId: string;
  reason: SuspensionReason;
  suspendedAtISO: string;
  /** `null` quando não havia assinatura para pausar (onboarding/INCOMPLETE). */
  stripeSubId: string | null;
}
