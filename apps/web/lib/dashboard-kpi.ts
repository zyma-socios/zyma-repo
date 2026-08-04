/**
 * Exibição dos KPIs de decisão diária do Início (sprint 6).
 *
 * Parte PURA e testável da resiliência: a página (`app/(app)/page.tsx`) captura
 * a falha da query de cada KPI (`.catch`) para que um KPI secundário NÃO derrube
 * a Início inteira; estas funções traduzem o resultado (incluindo o de falha) no
 * que o card mostra. Assim o contrato "falha vira '—', não some, não quebra"
 * fica coberto por teste sem precisar renderizar o Server Component.
 */

/**
 * Resultado da query do "Caixa de hoje":
 * - `null` → o papel NÃO pode ver o agregado (`financeiro:read_all`) → card ausente;
 * - `{ ok: false }` → a query FALHOU → card presente, mostra "—" (falha ≠ "sem acesso");
 * - `{ ok: true, cents }` → valor do dia.
 */
export type CashboxResult = { ok: true; cents: number } | { ok: false } | null;

export function cashboxDisplay(
  result: CashboxResult,
  formatBrl: (cents: number) => string,
): { hidden: boolean; value: string } {
  if (result === null) return { hidden: true, value: "" };
  if (!result.ok) return { hidden: false, value: "—" };
  return { hidden: false, value: formatBrl(result.cents) };
}

/**
 * "Faltas hoje": `null` (a query falhou) vira "—"; `0` é contagem VÁLIDA e
 * aparece como 0 (o `??` só troca null/undefined, nunca o zero).
 */
export function noShowDisplay(count: number | null): number | string {
  return count ?? "—";
}
