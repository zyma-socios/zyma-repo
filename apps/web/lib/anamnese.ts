import "server-only";
import type { Prisma } from "@repo/db";
import { DEFAULT_ANAMNESE_TEMPLATE } from "@repo/contracts";

/**
 * Seed lazy do modelo padrão de anamnese (Épico 30).
 *
 * Mesmo padrão do kanban e do plano de contas: criado na primeira visita, não
 * numa migration. Migration que insere dado por tenant precisa saber quais
 * tenants existem no momento em que roda — e não sabe nada dos que vierem
 * depois.
 *
 * Idempotente por `(tenantId, name)`, que é unique no banco. O modelo nasce
 * `system: true`: não pode ser editado nem apagado, porque é o piso de quem
 * nunca criou modelo próprio. Quem quiser mudar, duplica e edita a cópia.
 */
export async function ensureAnamneseTemplates(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<void> {
  const exists = await tx.anamneseTemplate.findFirst({
    where: { system: true },
    select: { id: true },
  });
  if (exists) return;

  await tx.anamneseTemplate.create({
    data: {
      tenantId,
      name: DEFAULT_ANAMNESE_TEMPLATE.name,
      questions: DEFAULT_ANAMNESE_TEMPLATE.questions,
      system: true,
      // createdBy nulo: foi o sistema, não uma pessoa. Atribuir a quem abriu a
      // tela primeiro seria inventar autoria.
      createdBy: null,
    },
  });
}
