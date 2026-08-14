import { z } from "zod";

/**
 * Financeiro DA ZYMA — vocabulário e contratos (Sprint 9, D68).
 *
 * ⚠️ NÃO é o financeiro da clínica. Aquele é `FinanceTransaction` e irmãos, por
 * `tenantId` e sob RLS, e vive no `apps/web`. Este é o da EMPRESA: quanto
 * gastamos, quanto entrou, quanto sobrou. Mesma palavra, domínios opostos.
 */

/* ── O que o lançamento é ─────────────────────────────────────────────── */

/** Espelha `LedgerEntryKind` do Prisma. O sinal do valor sai daqui. */
export const LedgerKindSchema = z.enum(["RECEITA", "CUSTO"]);
export type LedgerKind = z.infer<typeof LedgerKindSchema>;

/**
 * Espelha `LedgerCategory` do Prisma.
 *
 * ⚠️ FECHADO, pela mesma régua da D62. Categoria digitada à mão vira "infra",
 * "Infra" e "infraestrutura" em três meses — e aí nenhum relatório soma o que
 * deveria somar, sem que nada apareça quebrado.
 */
export const LedgerCategorySchema = z.enum([
  "ASSINATURA",
  "IA_RECARGA",
  "ICP_BRY",
  "INFRAESTRUTURA",
  "DOMINIO",
  "FERRAMENTA",
  "IMPOSTO",
  "OUTRO",
]);
export type LedgerCategory = z.infer<typeof LedgerCategorySchema>;

export const LEDGER_CATEGORY_LABEL: Record<LedgerCategory, string> = {
  ASSINATURA: "Assinatura de cliente",
  IA_RECARGA: "Recarga de crédito de IA",
  ICP_BRY: "Crédito de assinatura ICP (BRy)",
  INFRAESTRUTURA: "Infraestrutura",
  DOMINIO: "Domínio",
  FERRAMENTA: "Ferramenta",
  IMPOSTO: "Imposto",
  OUTRO: "Outro",
};

/**
 * Qual categoria combina com qual natureza.
 *
 * `ASSINATURA` é a única receita, e ela não é lançada à mão: vem das faturas
 * pagas do Stripe (9.2). Deixar um humano lançar receita de assinatura abriria
 * a porta para o número do relatório divergir do que o Stripe cobrou — e a
 * receita existe justamente para ser o dado que não se estima.
 */
export const CATEGORIA_E_RECEITA: Record<LedgerCategory, boolean> = {
  ASSINATURA: true,
  IA_RECARGA: false,
  ICP_BRY: false,
  INFRAESTRUTURA: false,
  DOMINIO: false,
  FERRAMENTA: false,
  IMPOSTO: false,
  OUTRO: false,
};

/* ── Criar lançamento ─────────────────────────────────────────────────── */

/**
 * Valor em CENTAVOS e sempre positivo — o sinal é do `kind`.
 *
 * Teto de R$ 1.000.000 por lançamento: não é limite de negócio, é rede contra
 * dedo escorregado. Um zero a mais num custo de infra distorce a margem do mês
 * inteiro, e o número errado só aparece quando alguém for decidir repasse.
 */
export const LANCAMENTO_MAX_CENTS = 100_000_000;

const CentavosSchema = z
  .number()
  .int("o valor é em centavos — sem decimal")
  .positive("o valor é sempre positivo; quem dá o sinal é a natureza do lançamento")
  .max(LANCAMENTO_MAX_CENTS, "valor acima do teto — confira se não sobrou um zero");

/**
 * ⚠️ AS DUAS DATAS SÃO OBRIGATÓRIAS, e nenhuma tem default.
 *
 * A tentação é assumir "competência = caixa" e pedir uma só. Isso apagaria o
 * ponto inteiro do modelo: com crédito PRÉ-PAGO as duas divergem por
 * construção — uma recarga paga em agosto e consumida em setembro pertence a
 * agosto no DFC e a setembro no DRE. Quem lança é obrigado a pensar nas duas,
 * porque só ele sabe qual é qual.
 */
const DataSchema = z.string().datetime();

export const CriarLancamentoSchema = z
  .object({
    kind: LedgerKindSchema,
    category: LedgerCategorySchema,
    amountCents: CentavosSchema,
    /** O MOTIVO — pedido explícito do dono para as recargas de IA. */
    description: z.string().trim().max(280).optional(),
    supplier: z.string().trim().max(80).optional(),
    competenceDate: DataSchema,
    cashDate: DataSchema,
  })
  .refine((v) => CATEGORIA_E_RECEITA[v.category] === (v.kind === "RECEITA"), {
    message:
      "a categoria não combina com a natureza do lançamento — assinatura é receita, o resto é custo",
    path: ["category"],
  })
  .refine((v) => !(v.kind === "RECEITA" && v.category === "ASSINATURA"), {
    message:
      "receita de assinatura não se lança à mão: ela vem das faturas pagas do Stripe. Lançar aqui faria o relatório divergir do que foi cobrado.",
    path: ["category"],
  });
export type CriarLancamentoInput = z.infer<typeof CriarLancamentoSchema>;

/* ── Estornar ─────────────────────────────────────────────────────────── */

/**
 * Estorno EXIGE motivo, e o motivo é texto livre de propósito.
 *
 * Diferente do `caseRef` da suspensão (que grava em tabela append-only e por
 * isso é formato fechado), aqui o texto vive no próprio livro-caixa da empresa,
 * que os sócios leem entre si. Um estorno sem explicação é pior que o erro que
 * ele conserta: quem abrir o relatório em janeiro vê dois lançamentos que se
 * anulam e nenhuma razão.
 */
export const EstornarLancamentoSchema = z.object({
  entryId: z.string().min(1),
  voidReason: z.string().trim().min(3, "diga por que está estornando").max(280),
});
export type EstornarLancamentoInput = z.infer<typeof EstornarLancamentoSchema>;

/* ── Repasse ──────────────────────────────────────────────────────────── */

/**
 * REGISTRO, não cálculo (D68).
 *
 * A tela não decide quanto cada sócio deve receber. Distribuição de lucros e
 * pró-labore têm tratamento fiscal distinto no Brasil, e software que inventa
 * regra fiscal produz número que PARECE oficial e não é. Aqui se anota o que já
 * foi repassado.
 */
export const RegistrarRepasseSchema = z.object({
  partner: z.string().trim().min(2).max(80),
  amountCents: CentavosSchema,
  paidAt: DataSchema,
  note: z.string().trim().max(280).optional(),
});
export type RegistrarRepasseInput = z.infer<typeof RegistrarRepasseSchema>;

/* ── Período ──────────────────────────────────────────────────────────── */

/** "2026-08" — o mesmo formato do `UsageCounter`, para os dois casarem. */
export const PeriodoSchema = z.string().regex(/^\d{4}-\d{2}$/, "use AAAA-MM");

/**
 * O intervalo de um período, em UTC.
 *
 * ⚠️ UTC e não São Paulo, de propósito, e a escolha tem consequência: um
 * lançamento feito no dia 1º às 00:30 de Brasília cai no mês anterior aqui. É
 * aceitável porque as duas datas do lançamento são escolhidas por um humano
 * olhando a nota fiscal — ele digita o dia que a nota diz —, e não carimbadas
 * pelo relógio do servidor. Fuso importaria se a data fosse automática.
 */
export function intervaloDoPeriodo(periodo: string): { de: Date; ate: Date } {
  const [ano, mes] = periodo.split("-").map(Number) as [number, number];
  return {
    de: new Date(Date.UTC(ano, mes - 1, 1)),
    ate: new Date(Date.UTC(ano, mes, 1)),
  };
}
