"use server";

import { revalidatePath } from "next/cache";
import { requireAppContext } from "@/lib/app-context";
import { setFirstStepsDismissed } from "@/lib/first-steps";

/**
 * Dispensar (e retomar) o checklist de primeiros passos — Épico 22.
 *
 * A dispensa é da PESSOA: o alvo é sempre `ctx.userId` da sessão, e nenhum
 * `userId` é aceito do cliente (régua do Épico 14). Duas pessoas da mesma
 * clínica têm cada uma o seu momento de aprender.
 */
export async function dismissFirstSteps(): Promise<{ ok: true }> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  await setFirstStepsDismissed(ctx.userId, true);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Retomar: a entrada permanente vive em /ajuda. */
export async function restoreFirstSteps(): Promise<{ ok: true }> {
  const ctx = await requireAppContext({ skipBillingGate: true });
  await setFirstStepsDismissed(ctx.userId, false);
  revalidatePath("/", "layout");
  return { ok: true };
}
