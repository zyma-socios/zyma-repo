/**
 * Tipos da trava `check-gate-universal` — escritos à mão porque o script é um
 * `.mjs` que roda por `node` direto no `lint` da raiz e no CI, sem build.
 *
 * Existem pelo mesmo motivo do `check-provider-error-body.d.mts`: a trava tem
 * TESTE DELA MESMA (`packages/core/src/adapters/check-gate-universal.test.ts`),
 * o teste é TypeScript, e sem este arquivo o `check-types` do `@repo/core`
 * reprovaria por módulo sem declaração.
 *
 * ⚠️ Mexeu na assinatura do `.mjs`? Mexe aqui também — nada casa os dois
 * automaticamente. Divergindo, o teste passa a compilar contra uma forma que
 * não existe mais: é a armadilha da *fixture escrita a partir da crença do
 * código*, que este repositório já pagou (B388).
 */

/** O gate que roda ao fim de TODO sprint, em qualquer modo de trabalho. */
export declare const GATE_UNIVERSAL: string;

/**
 * Estados em que o sprint já fechou — a lista dele é história.
 * ⚠️ `review` NÃO está aqui, e é deliberado.
 */
export declare const ESTADOS_FECHADOS: Set<string>;

/**
 * Varre UMA spec já parseada. Puro: não lê disco, não imprime, não sai do
 * processo — é isso que permite testá-la sem tocar em `docs/specs/`.
 */
export declare function varrerSpec(
  spec: unknown,
  nomeDaSpec: string,
): { spec: string; sprint: string; progress: string }[];
