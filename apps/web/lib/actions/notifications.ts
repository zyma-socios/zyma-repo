"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";

/** Marca todas as notificações do usuário como lidas (ao abrir o sino). */
export async function markNotificationsRead(): Promise<void> {
  const ctx = await requireAppContext();
  await withTenant(ctx.tenantId, async (tx) => {
    await tx.notification.updateMany({
      where: { userId: ctx.userId, readAt: null },
      data: { readAt: new Date() },
    });
  });
  revalidatePath("/", "layout");
}
