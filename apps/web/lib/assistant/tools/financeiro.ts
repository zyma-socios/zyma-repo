import { lerContasAVencer, lerMeuResumoFinanceiro, lerResumoFinanceiro } from "../data";
import { definirExecutor } from "../tipos";

/** `resumo_financeiro` — receita, despesa e saldo do período (gestão). */
export const resumoFinanceiro = definirExecutor<{
  periodo: string | { de: string; ate: string };
}>("resumo_financeiro", async (ctx, argumentos) => ({
  ok: true,
  dados: await lerResumoFinanceiro(ctx, argumentos),
}));

/**
 * `meu_resumo_financeiro` — as PRÓPRIAS receitas e o próprio repasse.
 *
 * ⚠️ O recorte por pessoa é do `ctx.userId`, não de argumento. Se o
 * profissional pudesse passar o id de outro, a ferramenta viraria um
 * `resumo_financeiro` sem o gate de `read_all`.
 */
export const meuResumoFinanceiro = definirExecutor<{ periodo: string }>(
  "meu_resumo_financeiro",
  async (ctx, argumentos) => ({
    ok: true,
    dados: await lerMeuResumoFinanceiro(ctx, argumentos),
  }),
);

/** `contas_a_vencer` — despesas previstas nos próximos N dias. */
export const contasAVencer = definirExecutor<{ dias: number }>(
  "contas_a_vencer",
  async (ctx, argumentos) => ({
    ok: true,
    dados: await lerContasAVencer(ctx, argumentos),
  }),
);
