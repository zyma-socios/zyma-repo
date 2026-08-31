/**
 * Helpers de PERÍODO de faturamento (AAAA-MM), ancorados em America/Sao_Paulo —
 * o MESMO fuso em que `UsageCounter.period` é gravado. Sem fixar o fuso, na
 * virada do mês o servidor (UTC) leria o contador do mês errado na primeira/
 * última hora do dia.
 *
 * Este módulo vive FORA dos arquivos "use server" de propósito: um módulo com
 * "use server" só pode EXPORTAR funções async (Server Actions). Estes helpers
 * são síncronos e usados tanto pelas actions (`lib/actions/clients.ts`) quanto
 * pelo server component da página de detalhe (US6) — por isso moram aqui.
 */
import { inicioDoMesNoFusoDoNegocio } from "@repo/contracts";

/** Formata AAAA-MM de uma data no fuso de faturamento (America/Sao_Paulo). */
const PERIOD_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
});

/**
 * Período (AAAA-MM) de uma data ARBITRÁRIA em America/Sao_Paulo. Base de
 * `currentPeriodSaoPaulo` e da bucketização por mês (dashboard): uma data UTC
 * (ex.: `organization.createdAt`) cai no mês SP correto mesmo na virada do dia.
 */
export function saoPauloPeriodOf(date: Date): string {
  const parts = PERIOD_FMT.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

/**
 * Período de faturamento corrente no formato AAAA-MM, em America/Sao_Paulo.
 */
export function currentPeriodSaoPaulo(): string {
  return saoPauloPeriodOf(new Date());
}

/**
 * Início do mês de `period` (AAAA-MM) como instante UTC — a fronteira para
 * `createdAt >= ...` do dashboard (novos clientes no mês).
 *
 * ⚠️ ATÉ 17/08/2026 ISTO SOMAVA 3 HORAS À MÃO (D77), com a simplificação
 * declarada no comentário: *"o Brasil é UTC-3 FIXO desde 2019"*. Era verdade
 * hoje e falso ontem — medido com a biblioteca:
 *
 *     meia-noite de 01/01/2026 em São Paulo → 2026-01-01T03:00:00Z  (UTC−3)
 *     meia-noite de 01/01/2018 em São Paulo → 2018-01-01T02:00:00Z  (UTC−2)
 *
 * O offset escrito à mão erra por uma hora em qualquer data anterior a 2019, e
 * erraria de novo, em silêncio, no dia em que o Brasil reintroduzir horário de
 * verão. O dono rejeitou o offset fixo por escrito na D77; agora quem responde
 * é o banco de fusos do runtime, via `date-fns-tz`.
 *
 * O comportamento para as datas de hoje é IDÊNTICO — 03:00Z — então nada na
 * tela muda. O que muda é o que acontece no dia em que a regra mudar.
 */
export function saoPauloMonthStartUtc(period: string): Date {
  const [yearStr, monthStr] = period.split("-");
  const year = Number.parseInt(yearStr ?? "", 10);
  const month = Number.parseInt(monthStr ?? "", 10);
  /*
   * O fallback tolerante fica: esta função é chamada com período já validado
   * na borda, mas ela nasceu defensiva e trocar isso por um throw seria mudar
   * contrato fora do escopo do sprint. 1970-01 continua sendo o "não sei".
   */
  const y = Number.isFinite(year) ? year : 1970;
  const m = Number.isFinite(month) && month >= 1 && month <= 12 ? month : 1;
  return inicioDoMesNoFusoDoNegocio(y, m);
}

/**
 * Os últimos `count` períodos AAAA-MM, do mais ANTIGO ao mais recente,
 * terminando no período corrente (inclui-o). Base da série mensal do dashboard.
 */
export function recentPeriods(count: number): string[] {
  const n = Math.max(1, Math.trunc(count));
  const out: string[] = [];
  let p = currentPeriodSaoPaulo();
  for (let i = 0; i < n; i++) {
    out.push(p);
    p = previousPeriod(p);
  }
  return out.reverse();
}

/**
 * Período (AAAA-MM) imediatamente anterior a `period`. Janeiro recua para
 * dezembro do ano anterior. Assume o formato já validado na borda (Zod) — faz
 * a aritmética em UTC sobre o 1º dia do mês, então só o par ano-mês importa (o
 * instante exato é irrelevante para a conta).
 */
export function previousPeriod(period: string): string {
  const [yearStr, monthStr] = period.split("-");
  const year = Number.parseInt(yearStr ?? "", 10);
  const month = Number.parseInt(monthStr ?? "", 10);
  const date = new Date(Date.UTC(year, month - 1, 1));
  date.setUTCMonth(date.getUTCMonth() - 1);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Período (AAAA-MM) imediatamente POSTERIOR a `period` — o irmão de
 * `previousPeriod`, com a mesma disciplina (aritmética UTC sobre o dia 1º; só
 * o par ano-mês importa). Existe para fechar janelas `[início do mês, início
 * do mês seguinte)` sobre `createdAt` — o consumo de assinaturas (feature 5.2
 * do ICP) filtra assim, com as DUAS bordas vindas de `saoPauloMonthStartUtc`.
 */
export function nextPeriod(period: string): string {
  const [yearStr, monthStr] = period.split("-");
  const year = Number.parseInt(yearStr ?? "", 10);
  const month = Number.parseInt(monthStr ?? "", 10);
  const date = new Date(Date.UTC(year, month - 1, 1));
  date.setUTCMonth(date.getUTCMonth() + 1);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Quantos meses o seletor de período do Início oferece (sprint 5).
 *
 * Seis, e não doze: o painel existe para responder "como está o mês", e a
 * pergunta de tendência longa já tem dono — o gráfico de 12 meses. Um seletor
 * com 12 opções competiria com ele oferecendo a mesma resposta pior.
 */
export const MESES_NO_SELETOR = 6;

/**
 * Os períodos que o seletor oferece, do mais RECENTE ao mais antigo (é a ordem
 * em que se lê um seletor de mês).
 */
export function periodosDisponiveis(): string[] {
  return recentPeriods(MESES_NO_SELETOR).reverse();
}

/**
 * Normaliza o `?periodo=` da URL: fora da lista oferecida, cai no mês corrente.
 *
 * Mesma disciplina dos outros parâmetros de URL do painel (`safeParse` + padrão):
 * link velho, URL digitada à mão ou período fora da janela de dados trocam o
 * recorte, nunca derrubam a página — e nunca fazem a tela comparar contra um mês
 * que a janela de leitura não cobre.
 */
export function normalizaPeriodo(raw: string | string[] | undefined | null): string {
  const valor = Array.isArray(raw) ? raw[0] : raw;
  const disponiveis = periodosDisponiveis();
  return valor && disponiveis.includes(valor)
    ? valor
    : (disponiveis[0] ?? currentPeriodSaoPaulo());
}

/**
 * Rótulo AAAA-MM → "julho de 2026" para exibição. Formata em UTC (mesmo fuso da
 * construção da data): sem fixar `timeZone`, num servidor em horário de Brasília
 * o dia 1 às 00:00 UTC recuaria para o mês anterior e o rótulo mostraria o mês
 * errado. Devolve o próprio `period` cru se ele não parsear.
 */
const MONTH_FMT = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export function formatPeriodLabel(period: string): string {
  const [year, month] = period.split("-").map((n) => Number.parseInt(n, 10));
  if (!year || !month) return period;
  return MONTH_FMT.format(new Date(Date.UTC(year, month - 1, 1)));
}

/**
 * Rótulo curto AAAA-MM → "jul." para o eixo do gráfico mensal (dashboard).
 * Mesma disciplina de fuso que `formatPeriodLabel` (formata em UTC sobre o 1º
 * dia do mês, evitando recuar de mês num servidor em horário de Brasília).
 */
const MONTH_SHORT_FMT = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  timeZone: "UTC",
});
export function formatPeriodShortLabel(period: string): string {
  const [year, month] = period.split("-").map((n) => Number.parseInt(n, 10));
  if (!year || !month) return period;
  return MONTH_SHORT_FMT.format(new Date(Date.UTC(year, month - 1, 1)));
}
