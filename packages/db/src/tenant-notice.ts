import { prisma } from "./client";

/**
 * Quem avisar na CLÍNICA quando uma decisão do painel a afeta (Sprint 8, D62).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO MORA AQUI, E NÃO EM `apps/admin`
 *
 * Pelo mesmo motivo de `support-reply.ts`: o painel **não pode** rodar SQL cru —
 * `check-admin-access.mjs` reprova o lint — e a única forma de ler e-mail de
 * usuário sem `GRANT SELECT ON "user"` é a view `support_reply_recipient`, que
 * só se consulta por `$queryRaw`. Um módulo estreito em `packages/db` é o
 * caminho que a D59 abriu para exatamente esta situação.
 *
 * A assinatura é FIXA — `(tenantId)` — e a função só sabe fazer uma coisa. Não
 * há parâmetro que escolha tabela, coluna ou filtro: quem chamar não consegue
 * transformá-la numa porta de leitura genérica de `user`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ POR QUE A VIEW DO SUPORTE, E A DÍVIDA DE NOME QUE ISSO CRIA
 *
 * `support_reply_recipient` expõe `(id, email)` de qualquer usuário que seja
 * `member` de alguma clínica — que é exatamente o dado necessário aqui. Criar
 * uma segunda view com a MESMA forma e os MESMOS grants, diferindo só no nome,
 * seria duplicar um objeto de banco para resolver uma questão de vocabulário.
 *
 * O custo: o nome passa a mentir um pouco — ela não serve só a resposta de
 * suporte. Quando a onda 2 da D63 chegar (ver membros da clínica no painel), a
 * view certa é uma com nome neutro, e as duas chamadas migram juntas. Registrado
 * para quem cruzar os dois usos não achar que é acidente.
 *
 * ⚠️ E o que NÃO se faz aqui: mandar o aviso para todo mundo. Suspensão é
 * assunto de quem responde pela clínica, não de cada médico — o filtro por
 * `role contains "ADMIN"` é o mesmo de `apps/web/lib/billing-emails.ts:79`, que
 * já resolve "avisar a gestão" para cobrança.
 */
export async function resolveTenantAdminEmails(
  tenantId: string,
): Promise<{ emails: string[]; clinicName: string | null }> {
  const [gestores, org] = await Promise.all([
    prisma.member.findMany({
      where: { organizationId: tenantId, role: { contains: "ADMIN" } },
      select: { userId: true },
    }),
    prisma.organization.findUnique({
      where: { id: tenantId },
      select: { name: true },
    }),
  ]);

  const ids = gestores.map((g) => g.userId);
  if (ids.length === 0) return { emails: [], clinicName: org?.name ?? null };

  const linhas = await prisma.$queryRaw<{ email: string }[]>`
    SELECT r."email" FROM support_reply_recipient r WHERE r."id" = ANY(${ids})
  `;

  /*
   * Dedup: uma pessoa pode ter mais de um `member` na mesma clínica em bases
   * antigas, e mandar o mesmo e-mail duas vezes numa notificação de suspensão é
   * o tipo de detalhe que faz o destinatário achar que houve DUAS suspensões.
   */
  return {
    emails: [...new Set(linhas.map((l) => l.email))],
    clinicName: org?.name ?? null,
  };
}
