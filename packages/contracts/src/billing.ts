import { z } from "zod";
import { TenantIdSchema } from "./common";
import { mesNoFusoDoNegocio } from "./fuso";
import { BillingChargeFactSchema } from "./tenant-charge";

/**
 * Billing (Stripe) — M3 + Épico 2 (planos). A assinatura é POR CLÍNICA
 * (tenant) num de 3 planos (Solo/Clínica/Pro); médicos além dos inclusos
 * entram como item adicional "Profissional adicional".
 *
 * INCOMPLETE = customer criado mas checkout não concluído (estado local,
 * pré-assinatura). Os demais espelham o ciclo de vida no Stripe.
 */
export const SubscriptionStatusSchema = z.enum([
  "INCOMPLETE",
  "TRIALING",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  INCOMPLETE: "Assinatura pendente",
  TRIALING: "Período de teste",
  ACTIVE: "Ativa",
  PAST_DUE: "Pagamento pendente",
  CANCELED: "Cancelada",
};

/** Status que liberam o app no gating (arquitetura §10). */
export const ACTIVE_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  "TRIALING",
  "ACTIVE",
];

export function isSubscriptionActive(status: SubscriptionStatus | null | undefined): boolean {
  return !!status && ACTIVE_SUBSCRIPTION_STATUSES.includes(status);
}

/**
 * Diz se a clínica ainda não passou pelo checkout — sem assinatura
 * (`undefined`/`null`) ou com `INCOMPLETE`. É a janela em que o criador é o
 * primeiro assento e não existe plano: o teto de profissionais não pode se
 * aplicar a ele. Assim que a assinatura passa a existir, o teto volta a valer.
 */
export function isPreCheckout(status: SubscriptionStatus | null | undefined): boolean {
  return !status || status === "INCOMPLETE";
}

/* ── Escolha da clínica da sessão no login (B4) ──────────────────────── */

/**
 * Um vínculo do usuário anotado com o que decide a clínica ativa no login.
 * `seatActive` = assento não desativado por downgrade (Épico 21, 1.3.5);
 * `subscriptionActive` = a assinatura da clínica libera o app. Eixos
 * INDEPENDENTES: dá para ter assento ativo numa clínica com assinatura bloqueada.
 */
export interface SessionOrgCandidate {
  organizationId: string;
  seatActive: boolean;
  subscriptionActive: boolean;
}

/**
 * Qual clínica abrir no login (B4). Recebe os vínculos JÁ ordenados por
 * `createdAt asc` e prefere, em ordem:
 *   1. assento ativo E assinatura ativa — entra e o app abre direto;
 *   2. assento ativo — entra (pode cair no gate de cobrança, mas é onde trabalha);
 *   3. qualquer vínculo — sem assento em lugar nenhum, /acesso-suspenso decide.
 *
 * Antes o login pegava o assento ativo MAIS ANTIGO sem olhar a assinatura: quem
 * tinha uma clínica bloqueada (antiga) e uma ativa (nova) caía sempre na
 * bloqueada, e deslogar não resolvia — voltava para o mesmo beco. A camada 1 é
 * a saída do loop. Devolve `undefined` quando não há vínculo nenhum.
 */
export function pickSessionOrganization(
  candidates: readonly SessionOrgCandidate[],
): string | undefined {
  return (
    candidates.find((c) => c.seatActive && c.subscriptionActive)?.organizationId ??
    candidates.find((c) => c.seatActive)?.organizationId ??
    candidates[0]?.organizationId
  );
}

/* ── Planos (02-regras-de-negocio.md §1.2 — FONTE ÚNICA de preço/limite) ── */

export const PlanIdSchema = z.enum(["SOLO", "CLINICA", "PRO"]);
export type PlanId = z.infer<typeof PlanIdSchema>;

export const BillingIntervalSchema = z.enum(["month", "year"]);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;

export interface PlanDef {
  name: string;
  /** Preço mensal/anual do plano em centavos (BRL). Anual = 2 meses grátis. */
  monthlyCents: number;
  annualCents: number;
  /** Médicos inclusos no preço base. */
  includedDoctors: number;
  /** Preço do médico extra POR MÊS (centavos); null = plano não aceita extra. */
  extraDoctorCents: number | null;
  /** Teto de médicos do plano; null = sem teto (Pro 10+ → vendas). */
  maxDoctors: number | null;
  freeSecretaries: number | "unlimited";
  /** Franquia de consultas com IA por mês (pool da clínica); "unlimited" no Pro. */
  aiConsultsPerMonth: number | "unlimited";
  /**
   * Franquia de mensagens ao assistente por mês, pool da clínica (D112).
   *
   * ⚠️ Escala num eixo DIFERENTE do `aiConsultsPerMonth`, e é por isso que os
   * números não se parecem: consulta escala por MÉDICO (quem atende gera
   * consulta), mensagem de assistente escala por PESSOA USANDO O APP — e
   * Clínica e Pro têm recepção ilimitada, que é justamente o papel com a
   * rotina mais repetitiva (D126). Nenhum plano é `"unlimited"` aqui,
   * inclusive o Pro: este é o único gasto de IA do produto que NÃO está
   * atrelado a ato clínico — a consulta gasta porque alguém foi atendido, o
   * assistente gasta porque alguém está curioso (D113).
   */
  aiAssistantMessagesPerMonth: number | "unlimited";
  /**
   * Teto de assinaturas digitais ICP-Brasil por mês, pool da clínica
   * (SPEC-ICP-CERTILLION, feature 5.1 — Q2, dono, 30/08/2026).
   *
   * ⚠️ O tipo é `number` SEM a alternativa `"unlimited"`, e isso é a regra
   * inteira virada em compilador (AC-5.1.1): a assinatura é vendida num preço
   * fixo e custa por unidade (R$0,33 na faixa atual), então "ilimitado" aqui
   * seria margem negativa garantida. Quem precisar de exceção comercial usa o
   * override por tenant (D46 da SPEC-WEB-SITE), nunca este catálogo.
   *
   * A conta por trás dos números (Q2): 2 assinaturas por consulta ×
   * ~87 consultas/médico/mês ≈ 174/médico — os tetos dão ~15% de folga para
   * 1, 3 e 6 médicos.
   */
  maxSignaturesPerMonth: number;
  /** lookup_keys estáveis no Stripe (scripts/stripe-setup.mjs cria por eles). */
  lookupKeys: {
    monthly: string;
    annual: string;
    /** Price do item "Profissional adicional" (licensed, mensal). */
    extraDoctor: string | null;
  };
}

export const PLANS: Record<PlanId, PlanDef> = {
  SOLO: {
    name: "Solo",
    monthlyCents: 14900,
    annualCents: 149000,
    includedDoctors: 1,
    extraDoctorCents: null,
    maxDoctors: 1,
    freeSecretaries: 1,
    aiConsultsPerMonth: 50,
    aiAssistantMessagesPerMonth: 150,
    maxSignaturesPerMonth: 200,
    lookupKeys: {
      monthly: "zyma_solo_monthly_brl",
      annual: "zyma_solo_annual_brl",
      extraDoctor: null,
    },
  },
  CLINICA: {
    name: "Clínica",
    monthlyCents: 44900,
    annualCents: 449000,
    includedDoctors: 3,
    extraDoctorCents: 12900,
    maxDoctors: 10,
    freeSecretaries: "unlimited",
    aiConsultsPerMonth: 200,
    aiAssistantMessagesPerMonth: 500,
    maxSignaturesPerMonth: 700,
    lookupKeys: {
      monthly: "zyma_clinica_monthly_brl",
      annual: "zyma_clinica_annual_brl",
      extraDoctor: "zyma_extra_doctor_clinica_brl",
    },
  },
  PRO: {
    name: "Pro",
    monthlyCents: 89900,
    annualCents: 899000,
    includedDoctors: 6,
    extraDoctorCents: 11900,
    maxDoctors: null,
    freeSecretaries: "unlimited",
    aiConsultsPerMonth: "unlimited",
    aiAssistantMessagesPerMonth: 1500,
    maxSignaturesPerMonth: 1500,
    lookupKeys: {
      monthly: "zyma_pro_monthly_brl",
      annual: "zyma_pro_annual_brl",
      extraDoctor: "zyma_extra_doctor_pro_brl",
    },
  },
};

export const PLAN_IDS: readonly PlanId[] = ["SOLO", "CLINICA", "PRO"];

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
}

/** Que price é esse? Resolve pelo lookup_key (plano+intervalo OU extra). */
export function planFromLookupKey(
  lookupKey: string | null | undefined,
):
  | { kind: "plan"; planId: PlanId; interval: BillingInterval }
  | { kind: "extra"; planId: PlanId }
  | null {
  if (!lookupKey) return null;
  for (const planId of PLAN_IDS) {
    const keys = PLANS[planId].lookupKeys;
    if (lookupKey === keys.monthly) return { kind: "plan", planId, interval: "month" };
    if (lookupKey === keys.annual) return { kind: "plan", planId, interval: "year" };
    if (keys.extraDoctor && lookupKey === keys.extraDoctor) {
      return { kind: "extra", planId };
    }
  }
  return null;
}

/** Entrada do checkout com escolha de plano (form da tela de cobrança). */
export const StartCheckoutSchema = z.object({
  planId: PlanIdSchema,
  interval: BillingIntervalSchema,
});
export type StartCheckoutInput = z.infer<typeof StartCheckoutSchema>;

/**
 * Query de plano vinda do site (Épico 10): `?plano=CLINICA&intervalo=anual`
 * atravessa signup → onboarding → cobrança, que pré-seleciona o PlanPicker.
 */
export const PlanQuerySchema = z.object({
  plano: PlanIdSchema,
  intervalo: z.enum(["mensal", "anual"]),
});

/** Parse tolerante da query (param ausente/ruim = null, sem erro). */
export function parsePlanQuery(params: {
  plano?: string | null;
  intervalo?: string | null;
}): { planId: PlanId; interval: BillingInterval } | null {
  const parsed = PlanQuerySchema.safeParse({
    plano: params.plano ?? undefined,
    intervalo: params.intervalo ?? undefined,
  });
  if (!parsed.success) return null;
  return {
    planId: parsed.data.plano,
    interval: parsed.data.intervalo === "anual" ? "year" : "month",
  };
}

/** Reconstrói a query (`plano=...&intervalo=...`) para repasse entre rotas. */
export function planQueryString(params: {
  plano?: string | null;
  intervalo?: string | null;
}): string | null {
  const parsed = PlanQuerySchema.safeParse({
    plano: params.plano ?? undefined,
    intervalo: params.intervalo ?? undefined,
  });
  if (!parsed.success) return null;
  return `plano=${parsed.data.plano}&intervalo=${parsed.data.intervalo}`;
}

/* ── Snapshot do webhook ─────────────────────────────────────────────── */

/**
 * Snapshot normalizado da assinatura extraído de um evento de webhook.
 * O adapter (Stripe) resolve tudo — o route handler só persiste.
 * `quantity` = nº de médicos pagos (inclusos + extras; legado per-seat usa a
 * quantity do item único).
 */
export const BillingSubscriptionSnapshotSchema = z.object({
  stripeCustomerId: z.string().min(1),
  stripeSubId: z.string().min(1),
  status: SubscriptionStatusSchema,
  priceId: z.string().nullable(),
  quantity: z.number().int().min(1).nullable(),
  currentPeriodEnd: z.date().nullable(),
  plan: PlanIdSchema.nullable(),
  billingInterval: BillingIntervalSchema.nullable(),
  /** id do subscription item "Profissional adicional" (quando existir). */
  extraSeatItemId: z.string().nullable(),
  /** Cancelamento agendado para o fim do ciclo (Épico 21, 1.3.1b). */
  cancelAtPeriodEnd: z.boolean().default(false),
});
export type BillingSubscriptionSnapshot = z.infer<typeof BillingSubscriptionSnapshotSchema>;

export const BillingWebhookEventSchema = z.object({
  /** event.id do Stripe — chave da idempotência (StripeEvent). */
  id: z.string().min(1),
  type: z.string().min(1),
  /**
   * Quando o fato aconteceu NO STRIPE (`event.created`), não quando chegou aqui.
   *
   * A diferença deixou de ser acadêmica no sprint 10: o Stripe reentrega por até
   * três dias, e a linha do tempo do cliente ordena e data os eventos pelo FATO.
   * Usar a hora do processamento faria um evento de terça aparecer como de
   * sexta — errado na data e, pior, fora de ordem em relação ao que veio depois.
   */
  criadoEm: z.date(),
  /** tenantId do metadata (checkout/subscription). null = evento ignorável. */
  tenantId: TenantIdSchema.nullable(),
  /** null quando o evento não carrega assinatura (ex.: checkout expirado). */
  subscription: BillingSubscriptionSnapshotSchema.nullable(),
  /**
   * O FATO de cobrança que o evento carrega (Sprint 14, D72). `null` na maioria
   * dos tipos — só `invoice.payment_*` e `charge.refunded` movem dinheiro.
   *
   * ⚠️ CAMPO IRMÃO DE `subscription`, NÃO FILHO. Um evento pode ter cobrança e
   * NÃO ter assinatura utilizável (é o caso do estorno, cujo objeto é um
   * `charge`), e o handler precisa gravar a cobrança mesmo assim. Aninhar isto
   * dentro de `subscription` faria a linha se perder exatamente nos eventos que
   * o sprint existe para registrar.
   */
  cobranca: BillingChargeFactSchema.nullable().default(null),
});
export type BillingWebhookEvent = z.infer<typeof BillingWebhookEventSchema>;

/* ── Franquia de IA (UsageCounter) ───────────────────────────────────── */

/** kind do UsageCounter que conta consultas com IA no mês. */
export const AI_USAGE_KIND = "ai_consults";

/**
 * kind do UsageCounter que conta EXTRAÇÕES de prontuário importado por IA
 * (Sprint 2, feature 2.2). Eixo de custo PRÓPRIO, separado de `ai_consults`: a
 * migração de acervo é o maior consumo do produto e tem franquia própria
 * (`ai_imports_per_month`). O modelo `UsageCounter` já é genérico por `kind`,
 * então nenhum campo novo — só um valor de `kind` novo.
 */
export const AI_IMPORTS_USAGE_KIND = "ai_imports";

/**
 * kind do UsageCounter que conta MENSAGENS ao assistente no mês (Sprint 4,
 * feature 4.1 — D112). Terceiro eixo de custo do produto, com franquia própria
 * (`ai_assistant_messages_per_month`).
 *
 * ⚠️ É o MESMO vocabulário usado pelo `AiCallUsage.kind` de propósito (D110):
 * uma série mede o que o CLIENTE pode consumir (franquia, idempotente por
 * mensagem) e a outra o que a ZYMA PAGOU ao provedor (uma linha por CHAMADA, e
 * um turno faz várias). As duas precisam poder ser postas lado a lado sem
 * tabela de-para — e quem confundir as duas vai concluir que o laço de
 * ferramenta "cobra a mais do cliente", que é justamente o que ele não faz:
 * o débito de franquia é UM por mensagem, o teto de passos é outro assunto
 * (D120).
 */
export const AI_ASSISTANT_USAGE_KIND = "ai_assistant";

/**
 * Período corrente no formato do UsageCounter ("2026-07"), **no fuso de São
 * Paulo** — nunca no fuso do processo (B352, D77).
 *
 * ⚠️ ATÉ 17/08/2026 ESTA FUNÇÃO USAVA `getFullYear()`/`getMonth()`, que são hora
 * LOCAL DO PROCESSO. Não há `TZ` configurado no repositório e na Vercel o
 * runtime é UTC, então **toda consulta feita entre 21h e meia-noite do último
 * dia do mês era debitada da franquia do mês SEGUINTE**. A clínica perdia uma
 * consulta de um mês que ainda nem tinha começado — e o defeito era invisível
 * para quem desenvolve, porque a máquina de quem desenvolve está em São Paulo.
 *
 * É ela que grava `UsageCounter.period` e `AiUsageEvent.period`, então o erro
 * não era de relatório: era de FRANQUIA, o que a clínica pode ou não fazer.
 *
 * ⚠️ E isto corrige uma afirmação que estava escrita no docblock do B227 em
 * `costs.ts`: que o período do consumo era "gravado no fuso de São Paulo". A
 * LEITURA era; a ESCRITA não. O descasamento do B227 nunca foi numerador ×
 * denominador — era o denominador brigando consigo mesmo.
 */
export function usagePeriod(date: Date = new Date()): string {
  return mesNoFusoDoNegocio(date);
}

/** Código de erro estável quando a franquia de IA do mês estourou. */
export const AI_QUOTA_ERROR = "franquia_ia_esgotada";

/**
 * Mensagem gravada no rascunho quando o WORKER recusa o job por franquia — e o
 * sinal que a tela usa para saber que "Tentar novamente" não tem chance.
 *
 * ⚠️ POR QUE UMA CONSTANTE COMPARTILHADA E NÃO PROSA SOLTA (D78, critério 9).
 *
 * Chegar a FALHOU por franquia e chegar a FALHOU porque o Deepgram caiu levam a
 * lugares DIFERENTES: o segundo pode dar certo na próxima tentativa, o primeiro
 * não dá até virar o mês. A tela oferecia "Tentar novamente" nos dois — um botão
 * que, no caso da franquia, só repete a negativa.
 *
 * O worker escreve esta string em `ProntuarioDraft.errorMessage`; o stream SSE
 * compara a `errorMessage` com ESTA constante e publica um booleano. Comparar
 * contra o símbolo (e não contra um trecho de frase) é o que impede que uma
 * revisão de copy desligue a lógica em silêncio: quem edita o texto edita as
 * duas pontas de uma vez, porque só existe um texto.
 */
export const AI_QUOTA_DRAFT_FAILURE =
  "A franquia de consultas com IA do mês acabou, então este áudio não foi processado. O registro manual continua disponível.";

/**
 * As DUAS mensagens de falha genérica dos workers — irmãs da constante acima, e
 * pelo mesmo motivo dela, mais um (B373, sprint 4 da SPEC-PRE-PENTEST).
 *
 * ☠️ POR QUE O CAMPO NUNCA PODE RECEBER `error.message`.
 *
 * Os dois campos que essas mensagens alimentam —
 * `ProntuarioDraft.errorMessage` e `ImportedRecord.extractionError` — moram no
 * lado METADADO da fronteira de autorização clínica (`DRAFT_METADATA` e
 * `IMPORTED_METADATA` em `apps/web/lib/clinical-access.ts`). Esse é o lado que
 * vai para quem NÃO pode ler conteúdo clínico: `draftSelect` devolve só o
 * metadado quando `canReadContent` é falso.
 *
 * Enquanto o worker escrevia `error.message`, qualquer erro podia carregar
 * payload para dentro desse campo — e carregava: a API do Google ecoa o
 * conteúdo enviado em 400 de schema. Escrever `error.message` ali é escrever
 * texto de origem NÃO CONTROLADA num campo declarado livre de PHI.
 *
 * A regra que fica: o campo aceita SÓ constante daqui. Erro de origem externa
 * vai para o logger (que varre por allowlist) e para o painel do provedor —
 * nunca para uma coluna que atravessa a fronteira de autorização.
 *
 * ⚠️ Elas também são visíveis ao médico, como a da franquia. Texto novo aqui é
 * mudança de copy: edite pensando em quem vai ler na tela.
 */
export const DRAFT_GENERIC_FAILURE =
  "Não foi possível processar este áudio. Tente novamente; o registro manual continua disponível.";

/**
 * As falhas do scribe POR CLASSE — o que o médico lê quando o rascunho falha.
 *
 * ⚠️ ESTE BLOCO EXISTE PARA NÃO DESFAZER O QUE O SPRINT 3 CONSTRUIU.
 *
 * Aquele sprint decidiu, de propósito, que o rascunho guarda a mensagem da
 * PRIMEIRA falha e não a da última: a primeira é a que DIAGNOSTICA ("o Deepgram
 * caiu"), a última costuma ser consequência do estado em que a primeira deixou
 * o rascunho. Trocar isso por uma mensagem única fecharia o vazamento do B373 e
 * apagaria a distinção junto — e ela é visível, porque
 * `api/consulta/[id]/stream/route.ts` publica `errorMessage` no SSE.
 *
 * A saída é separar as duas coisas que estavam grudadas: **QUAL erro** (a
 * seleção — segue sendo o primeiro) e **COMO ele é dito** (agora uma constante
 * daqui, escolhida pela CLASSE do erro, nunca o texto do provedor).
 *
 * O médico continua sabendo se o áudio não transcreveu ou se a nota não se
 * organizou — que é a diferença que muda o que ele faz a seguir. O texto cru do
 * provedor, que era o que carregava o ditado de volta, sai de cena.
 */
export const DRAFT_FAILURE_BY_CLASS = {
  /** Falhou ao transcrever: o áudio não virou texto. */
  asr: "Não foi possível transcrever o áudio desta consulta. Tente novamente; o registro manual continua disponível.",
  /** Transcreveu, mas não organizou: existe texto, falta estrutura. */
  llm: "O áudio foi transcrito, mas não foi possível organizar a nota. Tente novamente pela tela do rascunho.",
  /** Fila/infra: nem chegou a processar. */
  fila: "Este áudio não chegou a ser processado por uma falha interna. Tente novamente; o registro manual continua disponível.",
  /** Qualquer outra — o balde honesto, sem fingir diagnóstico que não temos. */
  desconhecida: DRAFT_GENERIC_FAILURE,
} as const;

export type DraftFailureClass = keyof typeof DRAFT_FAILURE_BY_CLASS;

/**
 * ☠️ A TRAVA DO LADO DA LEITURA — a segunda metade do B373.
 *
 * Consertar quem ESCREVE resolve o futuro. Não resolve o passado: linha gravada
 * antes do conserto pode ter o corpo do provedor dentro, e a decisão de apagar
 * essas linhas (o P7 do sprint 4) foi autorizada pelo dono mas é ato manual —
 * pode não ter acontecido ainda, e pode falhar em um dos dois bancos.
 *
 * Enquanto isso, o campo continua atravessando a fronteira de autorização
 * clínica e sendo publicado no SSE. Então o leitor não confia no que está lá:
 * valor que não seja uma constante CONHECIDA vira a mensagem genérica.
 *
 * ⚠️ Allowlist, não blocklist, e a diferença é o motivo de esta função existir
 * em vez de um regex: não há padrão que reconheça prosa clínica — o `scrub.ts`
 * já diz isso por escrito. Só dá para afirmar sobre o que se conhece; tudo que
 * não está na lista é tratado como suspeito, e o custo de errar para esse lado
 * é uma mensagem menos específica.
 */
const MENSAGENS_DE_FALHA_CONHECIDAS: readonly string[] = [
  AI_QUOTA_DRAFT_FAILURE,
  DRAFT_GENERIC_FAILURE,
  DRAFT_FAILURE_BY_CLASS.asr,
  DRAFT_FAILURE_BY_CLASS.llm,
  DRAFT_FAILURE_BY_CLASS.fila,
];

/** `errorMessage` do rascunho, saneado na leitura. `null` continua `null`. */
export function safeDraftFailureMessage(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return MENSAGENS_DE_FALHA_CONHECIDAS.includes(value) ? value : DRAFT_GENERIC_FAILURE;
}


export const IMPORT_EXTRACTION_FAILURE =
  "Não foi possível extrair o conteúdo deste documento. O arquivo continua salvo e pode ser lido manualmente.";

/**
 * As falhas de ENFILEIRAMENTO da importação — irmãs da de cima, e diferentes
 * dela num ponto que importa para o usuário: elas dizem O QUE FAZER.
 *
 * ⚠️ Elas já existiam como literais soltos em `lib/actions/imported-records.ts`.
 * Viraram constantes porque o gate `verificar-seguranca` do sprint 4 perguntou
 * "quem MAIS escreve neste campo?" e achou as duas — que a allowlist da leitura
 * teria achatado na mensagem genérica, apagando justamente a parte acionável.
 * Uma trava de segurança que come a instrução ao usuário é uma trava mal feita.
 */
export const IMPORT_ENQUEUE_FAILURE =
  "Não foi possível iniciar a extração. Use 'reprocessar'.";

export const IMPORT_REENQUEUE_FAILURE =
  "Não foi possível iniciar a extração. Tente novamente.";

/**
 * `extractionError` do registro importado, saneado na leitura — allowlist, no
 * mesmo molde da irmã do rascunho.
 *
 * ⚠️ Ela já foi "qualquer valor não-nulo vira a constante", e isso estava
 * ERRADO: as mensagens de falha de enfileiramento dizem ao usuário o que fazer,
 * e achatá-las apagava a instrução. O gate de segurança do sprint 4 pegou.
 */
const ERROS_DE_IMPORTACAO_CONHECIDOS: readonly string[] = [
  IMPORT_EXTRACTION_FAILURE,
  IMPORT_ENQUEUE_FAILURE,
  IMPORT_REENQUEUE_FAILURE,
];

export function safeImportExtractionError(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return ERROS_DE_IMPORTACAO_CONHECIDOS.includes(value) ? value : IMPORT_EXTRACTION_FAILURE;
}
