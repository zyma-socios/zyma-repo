/**
 * Escape de curinga de `LIKE`/`ILIKE` para termos de busca.
 *
 * Vive FORA do `business-data-access.ts` de propósito: aquele módulo carrega
 * `server-only` e o cliente do Prisma, então nenhum teste consegue importá-lo.
 * Uma função pura de uma linha não deveria ser inauditável por causa disso.
 */

/**
 * Neutraliza `%` e `_` num termo que vai para `contains` do Prisma.
 *
 * O `contains` interpola o termo dentro de `ILIKE '%' || $1 || '%'` e NÃO
 * escapa curinga. Sem isto, buscar `%` devolve a base inteira, `a_c` casa com
 * "abc", e cada tecla digitada custa um full scan — com uma linha de auditoria
 * junto. Não é injeção de SQL (o parâmetro está ligado); é resultado
 * mentiroso, que é pior porque ninguém desconfia.
 *
 * A barra invertida é escapada PRIMEIRO, senão escaparíamos as barras que a
 * própria função acabou de inserir. O `ESCAPE` padrão do Postgres já é `\`,
 * então não há cláusula extra a declarar.
 */
export function escapeLikeWildcards(termo: string): string {
  return termo.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}
