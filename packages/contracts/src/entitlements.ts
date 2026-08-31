import { z } from "zod";
import { PLANS, PLAN_IDS, type PlanId } from "./billing";

/**
 * Catálogo de capacidades (Épico 21, Bloco 2).
 *
 * A ideia que organiza tudo: até aqui o que o site PROMETIA e o que o servidor
 * APLICAVA eram duas listas independentes, mantidas à mão, e já divergiram nas
 * duas direções (a tabela vendia "API e multiunidade", que não existem; e
 * vendia "multiagenda e papéis" como exclusivo de Clínica, que o código
 * entregava para todo mundo). Daqui pra frente as duas saem DAQUI.
 *
 * A separação, que é o ponto:
 *
 * - **Quais capacidades existem** e o tipo de cada uma: EM CÓDIGO, neste
 *   arquivo. O compilador cobra, e ninguém inventa capacidade nova por engano
 *   escrevendo uma linha no banco.
 * - **Quanto cada plano concede**: NO BANCO (`PlanEntitlement`). O admin que
 *   vem a seguir edita sem deploy.
 * - **Exceção por cliente**: NO BANCO (`TenantEntitlementOverride`). Necessário
 *   na primeira negociação comercial — cliente que pede 500 consultas, design
 *   partner com franquia estendida, alguém grandfathered.
 *
 * ⚠️ Este arquivo é o CATÁLOGO, não os valores. Os valores de hoje vivem em
 * `PLANS` e viram o seed (`PLAN_ENTITLEMENT_SEED` abaixo), para que nada mude
 * de comportamento no dia 1. A migração é estrutural, não comercial.
 */

/* ── As chaves ───────────────────────────────────────────────────────────── */

/**
 * Toda capacidade do produto. Acrescentar aqui é a ÚNICA forma de existir uma
 * capacidade nova — a tabela do site também é gerada desta lista, então
 * capacidade que não está aqui não aparece para o cliente e não pode ser
 * prometida.
 */
export const ENTITLEMENT_KEYS = [
  "included_doctors",
  "max_doctors",
  "extra_doctor_cents",
  "free_secretaries",
  "ai_consults_per_month",
  "ai_imports_per_month",
  "ai_assistant_messages_per_month",
  "max_signatures_per_month",
] as const;
export type EntitlementKey = (typeof ENTITLEMENT_KEYS)[number];

/**
 * Valor de uma capacidade.
 *
 * - `number` — teto ou quantidade concreta.
 * - `"unlimited"` — sem teto. É valor EXPLÍCITO de propósito: `null` querendo
 *   dizer "ilimitado" foi o que produziu os dois caminhos que hoje liberam
 *   tudo por omissão (`lib/billing.ts`). Aqui, ausência nunca vira ilimitado.
 * - `null` — a capacidade não se aplica a este plano (ex.: o Solo não vende
 *   profissional adicional, então `extra_doctor_cents` é `null`).
 */
export const EntitlementValueSchema = z.union([
  z.number().int().min(0),
  z.literal("unlimited"),
  z.null(),
]);
export type EntitlementValue = z.infer<typeof EntitlementValueSchema>;

export interface EntitlementDef {
  key: EntitlementKey;
  /** Rótulo na tabela do site. */
  label: string;
  /** Como o valor vira texto para o cliente. */
  format: (value: EntitlementValue) => string;
  /**
   * `true` quando a capacidade é detalhe comercial que não vira linha da
   * tabela comparativa (o preço do extra já aparece no card do plano).
   */
  hiddenInComparison?: boolean;
  /** Explicação curta, para tooltip/ajuda. */
  description: string;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * O catálogo. Cada entrada carrega o rótulo e a formatação porque a tabela do
 * site é GERADA daqui — se a formatação morasse no site, a divergência entre
 * promessa e aplicação voltaria pela porta dos fundos.
 */
export const ENTITLEMENTS: Record<EntitlementKey, EntitlementDef> = {
  included_doctors: {
    key: "included_doctors",
    label: "Profissionais de saúde inclusos",
    description:
      "Quantos profissionais de saúde já entram no preço do plano, sem custo adicional.",
    format: (v) =>
      v === "unlimited"
        ? "Sem limite"
        : v === null
          ? "—"
          : plural(v, "profissional", "profissionais"),
  },
  max_doctors: {
    key: "max_doctors",
    label: "Teto de profissionais de saúde",
    description:
      "Até quantos profissionais o plano comporta, somando os inclusos e os adicionais.",
    format: (v) =>
      v === "unlimited"
        ? "Sem limite"
        : v === null
          ? "Sem limite"
          : plural(v, "profissional", "profissionais"),
  },
  extra_doctor_cents: {
    key: "extra_doctor_cents",
    label: "Profissional adicional",
    description:
      "Valor mensal de cada profissional de saúde além dos inclusos. Alguns planos não aceitam adicional.",
    // O preço do extra já aparece no card do plano; repetir na comparação é ruído.
    hiddenInComparison: true,
    format: (v) =>
      v === "unlimited" || v === null
        ? "Não disponível"
        : `${(v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: v % 100 === 0 ? 0 : 2 })}/mês`,
  },
  free_secretaries: {
    key: "free_secretaries",
    label: "Pessoas na recepção",
    description:
      "Quantas pessoas de recepção entram sem custo. Recepção nunca conta como profissional de saúde.",
    format: (v) =>
      v === "unlimited"
        ? "Ilimitadas, sem custo"
        : v === null
          ? "—"
          : `${plural(v, "pessoa", "pessoas")}, sem custo`,
  },
  ai_consults_per_month: {
    key: "ai_consults_per_month",
    label: "Consultas com IA por mês",
    description:
      "Franquia mensal de consultas documentadas pela IA, compartilhada pela clínica. O registro manual nunca trava.",
    format: (v) =>
      v === "unlimited"
        ? "Ilimitadas (uso justo)"
        : v === null
          ? "—"
          : String(v),
  },
  ai_imports_per_month: {
    key: "ai_imports_per_month",
    label: "Importações de prontuário por IA por mês",
    description:
      "Franquia mensal de extrações por IA de prontuário físico importado (foto/PDF). O anexo do arquivo nunca trava; só a extração conta.",
    /*
     * FORA da tabela comparativa do site (Sprint 2): a franquia numérica por
     * plano ainda é decisão de produto pendente e o valor nasce `unlimited`. Uma
     * linha na comparação, ao lado de preço, viraria promessa contratual (CDC
     * art. 30) antes de a política existir. A capacidade existe no catálogo (o
     * servidor lê dela para o gate); só não é vendida ainda.
     */
    hiddenInComparison: true,
    format: (v) =>
      v === "unlimited"
        ? "Ilimitadas (uso justo)"
        : v === null
          ? "—"
          : String(v),
  },
  ai_assistant_messages_per_month: {
    key: "ai_assistant_messages_per_month",
    label: "Mensagens ao assistente por mês",
    description:
      "Franquia mensal de mensagens ao assistente de IA, compartilhada pela clínica. Esgotada a franquia, o resto do sistema continua funcionando normalmente — só a conversa para.",
    /*
     * FORA da tabela comparativa do site enquanto o assistente estiver atrás do
     * `ASSISTANT_FAB` (D122). Vender numa célula ao lado do preço um recurso que
     * só um punhado de clínicas enxerga é promessa contratual (CDC art. 30) de
     * algo que a maioria não recebe — a mesma razão pela qual `ai_imports` está
     * escondida. Quando o rollout terminar, tirar esta linha é o que a coloca na
     * tabela, e nada mais.
     */
    hiddenInComparison: true,
    format: (v) =>
      v === "unlimited"
        ? "Ilimitadas (uso justo)"
        : v === null
          ? "—"
          : String(v),
  },
  max_signatures_per_month: {
    key: "max_signatures_per_month",
    label: "Assinaturas digitais por mês",
    description:
      "Franquia mensal de assinaturas digitais ICP-Brasil, compartilhada pela clínica. Cada documento ou prontuário assinado consome uma.",
    /*
     * FORA da tabela comparativa do site enquanto a assinatura ICP-Brasil
     * estiver em mock (bloqueio de go-live, `PLAN_ROADMAP` já a lista como "em
     * desenvolvimento, sem data"). Uma célula ao lado de preço é promessa
     * contratual (CDC art. 30) de um recurso que hoje produz PDF "SEM
     * VALIDADE" — a mesma razão de `ai_imports` e do assistente. Quando o ICP
     * sair do mock, tirar esta linha é o que a coloca na tabela.
     */
    hiddenInComparison: true,
    format: (v) =>
      v === "unlimited"
        ? "Sem limite"
        : v === null
          ? "—"
          : String(v),
  },
};

/** Ordem em que as capacidades aparecem na tabela do site. */
export const COMPARISON_KEYS: readonly EntitlementKey[] = ENTITLEMENT_KEYS.filter(
  (k) => !ENTITLEMENTS[k].hiddenInComparison,
);

/* ── Seed: os valores de HOJE, derivados de PLANS ────────────────────────── */

/**
 * Ponte de `PLANS` (constante) para o formato do banco. É o seed da migração,
 * e também o **fallback fail-closed** quando o banco não responde ou a linha
 * não existe: cai no plano, NUNCA no ilimitado.
 *
 * Derivado em vez de digitado de novo: uma segunda cópia dos números seria
 * exatamente a divergência que este épico veio matar.
 */
export function planEntitlementsFromCatalog(
  planId: PlanId,
): Record<EntitlementKey, EntitlementValue> {
  const plan = PLANS[planId];
  return {
    included_doctors: plan.includedDoctors,
    // `maxDoctors: null` em PLANS significa "sem teto". Aqui vira explícito.
    max_doctors: plan.maxDoctors === null ? "unlimited" : plan.maxDoctors,
    extra_doctor_cents: plan.extraDoctorCents,
    free_secretaries: plan.freeSecretaries,
    ai_consults_per_month: plan.aiConsultsPerMonth,
    // TODO(produto): a franquia numérica de importações por IA por plano ainda
    // não foi decidida. Nasce `unlimited` em TODOS os planos — a INFRA (contador
    // kind='ai_imports', débito idempotente, gate antes de enfileirar) é o que
    // importa neste sprint; o número entra depois como valor de plano/override,
    // sem tocar código. Ver SPEC-WEB-SITE feature 2.2.
    ai_imports_per_month: "unlimited",
    /*
     * Sai de `PLANS` (150/500/1500 — D112) em vez de ser digitado aqui, pela
     * mesma razão de todas as outras: uma segunda cópia dos números é a
     * divergência que este catálogo veio matar. É também o que faz o seed da
     * migration e o fallback concordarem por construção — e o AC-4.1.3 depende
     * de os dois darem o MESMO número, para que o teste tenha de olhar o
     * `source` em vez do valor.
     */
    ai_assistant_messages_per_month: plan.aiAssistantMessagesPerMonth,
    /*
     * Sai de `PLANS` (200/700/1500 — Q2 da SPEC-ICP-CERTILLION, dono,
     * 30/08/2026), como todas as outras. `PlanDef.maxSignaturesPerMonth` é
     * `number` SEM `"unlimited"` de propósito: assinatura custa por unidade e
     * "ilimitado" seria margem negativa garantida (AC-5.1.1) — o compilador
     * reprova quem tentar.
     */
    max_signatures_per_month: plan.maxSignaturesPerMonth,
  };
}

/** Seed completo, para a migração e para os testes. */
export const PLAN_ENTITLEMENT_SEED: Record<
  PlanId,
  Record<EntitlementKey, EntitlementValue>
> = Object.fromEntries(
  PLAN_IDS.map((planId) => [planId, planEntitlementsFromCatalog(planId)]),
) as Record<PlanId, Record<EntitlementKey, EntitlementValue>>;

/* ── Resolvido ───────────────────────────────────────────────────────────── */

/**
 * Capacidade ZERO — o resultado fail-closed.
 *
 * É para onde a resolução cai quando não há assinatura ativa, quando o plano
 * não resolve, ou quando algo dá errado. Nunca existe caminho que devolva
 * "ilimitado por omissão": era exatamente isso que `getPlanLimits` fazia com
 * `plan: null` e com assinatura `CANCELED` que ainda guardava `plan: "PRO"`.
 *
 * `extra_doctor_cents: null` = não vende adicional (e `limitOf` lê null como
 * zero, então também não cabe ninguém).
 */
export const ZERO_ENTITLEMENTS: ResolvedEntitlements = {
  included_doctors: 0,
  max_doctors: 0,
  extra_doctor_cents: null,
  free_secretaries: 0,
  ai_consults_per_month: 0,
  ai_imports_per_month: 0,
  ai_assistant_messages_per_month: 0,
  max_signatures_per_month: 0,
};

/** O que uma clínica pode, já com plano + exceção aplicados. */
export type ResolvedEntitlements = Record<EntitlementKey, EntitlementValue>;

/**
 * Origem do valor resolvido — para a UI do futuro admin conseguir mostrar
 * "este cliente tem exceção" sem adivinhar.
 */
export type EntitlementSource = "plan" | "override" | "fallback";

export interface EntitlementResolution {
  values: ResolvedEntitlements;
  sources: Record<EntitlementKey, EntitlementSource>;
  planId: PlanId | null;
}

/* ── Tabela de planos, GERADA (Bloco 4.2) ───────────────────────────────── */

/**
 * O que TODO plano inclui. Não é comparação — é lista, porque não diferencia
 * nada. Cada linha aqui precisa apontar para código que a sustenta, e a
 * verificação item a item está no relatório do épico.
 *
 * ⚠️ Isto NÃO é lugar de roteiro. Recurso que ainda não existe vai para
 * `PLAN_ROADMAP`, fora da tabela: check verde ao lado de preço é promessa
 * contratual (CDC art. 30), "no roteiro" não é.
 */
export const INCLUDED_IN_EVERY_PLAN: readonly string[] = [
  "Agenda, pacientes e prontuário por voz",
  "Revisão e aprovação suas: nada entra no prontuário sozinho",
  "Receita, atestado e pedido de exame em PDF",
  "Compartilhamento seguro com o paciente",
  "Áudio descartado depois do processamento",
  "Equipe com papéis e permissões",
  "Financeiro da clínica",
  "Importação de pacientes por planilha",
];

/**
 * Roteiro. Fica FORA da tabela comparativa e SEM data, de propósito. Antes
 * disto, "Assinatura digital ICP-Brasil: Em breve" era uma célula da
 * comparação, ao lado de preço — o que a aproxima perigosamente de promessa.
 */
export const PLAN_ROADMAP: readonly { title: string; text: string }[] = [
  {
    title: "Assinatura digital ICP-Brasil",
    text: "Conectar seu certificado em nuvem para assinar prontuário e documentos. Em desenvolvimento, sem data.",
  },
];

export interface ComparisonRow {
  key: EntitlementKey;
  label: string;
  description: string;
  /** Valor já formatado por plano. */
  values: Record<PlanId, string>;
}

/**
 * Monta a tabela comparativa a partir do catálogo e dos valores resolvidos.
 *
 * É o ponto do épico: a tabela sai da MESMA fonte que o servidor consulta para
 * bloquear, então não tem como mentir de novo. Capacidade que não está no
 * catálogo não tem como aparecer — foi assim que "API e multiunidade" existiu
 * por meses ao lado de um preço de R$ 899.
 */
export function buildPlanComparison(
  valuesByPlan: Record<PlanId, ResolvedEntitlements>,
): ComparisonRow[] {
  return COMPARISON_KEYS.map((key) => {
    const def = ENTITLEMENTS[key];
    return {
      key,
      label: def.label,
      description: def.description,
      values: Object.fromEntries(
        PLAN_IDS.map((planId) => [planId, def.format(valuesByPlan[planId][key])]),
      ) as Record<PlanId, string>,
    };
  });
}

/* ── Helpers de leitura ──────────────────────────────────────────────────── */

/**
 * Teto numérico de uma capacidade. `"unlimited"` vira `null` (sem teto) e a
 * ausência vira **0**, não infinito: a régua é fail-closed.
 */
export function limitOf(
  values: ResolvedEntitlements,
  key: EntitlementKey,
): number | null {
  const v = values[key];
  if (v === "unlimited") return null;
  if (v === null) return 0;
  return v;
}

/** `true` se ainda cabe mais um dentro do teto da capacidade. */
export function fitsWithin(
  values: ResolvedEntitlements,
  key: EntitlementKey,
  current: number,
  adding = 1,
): boolean {
  const limit = limitOf(values, key);
  if (limit === null) return true;
  return current + adding <= limit;
}

/** Serialização para o banco: uma coluna de texto com JSON. */
export function encodeEntitlementValue(value: EntitlementValue): string {
  return JSON.stringify(value);
}

/**
 * Desserialização defensiva. Valor corrompido no banco NÃO vira ilimitado —
 * devolve `undefined` e quem chama cai no fallback do plano.
 */
export function decodeEntitlementValue(raw: string): EntitlementValue | undefined {
  try {
    const parsed = EntitlementValueSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
