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

/**
 * Período de faturamento corrente no formato AAAA-MM, em America/Sao_Paulo.
 */
export function currentPeriodSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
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
