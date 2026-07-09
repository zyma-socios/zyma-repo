"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";

/** Links úteis do Início — atalhos pessoais do usuário (por clínica). */

const CreateLinkSchema = z.object({
  label: z.string().trim().min(1, "Dê um nome ao link.").max(60, "Máximo de 60 caracteres."),
  url: z
    .string()
    .trim()
    .transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
    .pipe(z.url("Informe uma URL válida.")),
});

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export async function createUserLink(input: unknown): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  const parsed = CreateLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Link inválido." };
  }

  const link = await withTenant(ctx.tenantId, async (tx) => {
    const max = await tx.userLink.aggregate({
      where: { userId: ctx.userId },
      _max: { order: true },
    });
    return tx.userLink.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        label: parsed.data.label,
        url: parsed.data.url,
        order: (max._max.order ?? -1) + 1,
      },
    });
  });

  revalidatePath("/");
  return { ok: true, data: { id: link.id } };
}

export async function deleteUserLink(linkId: string): Promise<ActionResult> {
  const ctx = await requireAppContext();
  try {
    await withTenant(ctx.tenantId, async (tx) => {
      // deleteMany com userId: só o dono remove os próprios links.
      const res = await tx.userLink.deleteMany({
        where: { id: linkId, userId: ctx.userId },
      });
      if (res.count === 0) throw new Error("Link não encontrado.");
    });
  } catch {
    return { ok: false, error: "Não foi possível remover o link." };
  }
  revalidatePath("/");
  return { ok: true };
}
