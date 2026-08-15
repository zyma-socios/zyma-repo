import { prisma } from "./client";

/**
 * DESDE QUANDO esta base guarda cobrança por cliente (Sprint 14).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO É PRODUTO, E NÃO CURIOSIDADE DE INFRAESTRUTURA
 *
 * A `TenantCharge` não reconstrói o passado: ela vale do dia em que a migration
 * foi aplicada. Em produção, no primeiro dia, o histórico de TODO cliente estará
 * vazio por construção — e uma lista vazia calada responde "nunca foi cobrado" a
 * uma pergunta em que isso é falso. A restrição inegociável nº 3 do sprint 14
 * obriga a tela a dizer a DATA em que o registro começou.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ POR QUE A DATA VEM DAQUI, E NÃO DE UMA CONSTANTE NO CÓDIGO
 *
 * O aviso equivalente do sprint 10 (`AvisoDeInicio`, na linha do tempo) nasceu
 * com a data LITERAL da migration — *"começou em 11/08/2026"* — e ela estava
 * errada: era o dia em que a migration foi ESCRITA. Ela entrou em dev no dia 13
 * e em produção ainda não entrou. A frase afirmava, com autoridade de número,
 * uma coisa diferente em cada base. O conserto de lá foi tirar a data e dizer
 * "na data em que entrou nesta base", o que é verdadeiro em qualquer base — e
 * mais fraco, porque não responde a pergunta.
 *
 * `_prisma_migrations.finished_at` é a única fonte que é verdadeira em CADA
 * base separadamente. Ler infraestrutura para uma tela de produto é um custo
 * real; ele se paga porque a alternativa é escolher entre não dizer a data
 * (critério não cumprido) e dizer uma data que muda de verdade conforme o banco.
 *
 * Módulo ESTREITO, no molde de `support-reply.ts` e `tenant-notice.ts`: o painel
 * não pode rodar SQL cru (`check-admin-access.mjs` reprova o lint), e não existe
 * model do Prisma para `_prisma_migrations`. A assinatura não tem parâmetro —
 * não há como transformar isto numa porta de leitura genérica.
 */

/** O nome da migration que criou a tabela. Mudar aqui exige mudar o diretório. */
const MIGRATION = "20260815000000_tenant_charge";

/**
 * Memo de processo. A resposta não muda enquanto o processo vive: uma migration
 * já aplicada não muda de `finished_at`. `undefined` = ainda não perguntamos;
 * `null` = perguntamos e a migration não está aplicada aqui.
 */
let memo: Date | null | undefined;

export async function chargeRegistryStart(): Promise<Date | null> {
  if (memo !== undefined) return memo;

  const linhas = await prisma.$queryRaw<{ finished_at: Date | null }[]>`
    SELECT finished_at FROM _prisma_migrations
    WHERE migration_name = ${MIGRATION} AND finished_at IS NOT NULL
    LIMIT 1
  `;

  /*
   * Ausência NÃO é erro e NÃO vira uma data inventada. Banco de CI numa
   * migration anterior, ou base restaurada: a tela precisa poder dizer "não sei
   * desde quando" em vez de afirmar um dia que não aconteceu. Quem consome
   * trata o `null` — ver `cobrancas.tsx`.
   *
   * ⚠️ E o `null` NÃO é memorizado. Se a migration ainda não rodou quando o
   * processo subiu, ela pode rodar depois — memorizar a ausência congelaria a
   * tela em "não sei" até o próximo deploy.
   */
  const encontrada = linhas[0]?.finished_at ?? null;
  if (encontrada) memo = encontrada;
  return encontrada;
}

/** Só para teste: esquece o memo. */
export function _resetChargeRegistryStart(): void {
  memo = undefined;
}
