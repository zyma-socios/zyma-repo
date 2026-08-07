"use server";

import { revalidatePath } from "next/cache";
import { requireAppContext } from "@/lib/app-context";
import { dismissAnnouncement } from "@/lib/announcements";

/**
 * Dispensar um aviso de plataforma (SPEC-ADMIN-OPERACAO 2.3).
 *
 * Dispensar é REQUISITO, não extra: aviso que não some vira ruído, e ruído no
 * sino faz a pessoa parar de olhar o sino — inclusive quando a notificação é da
 * clínica dela.
 *
 * A gravação vai para `AnnouncementRead` (P21), não para `localStorage`: ela
 * precisa acompanhar o usuário entre dispositivos, e é dela que sai a métrica de
 * leitura do painel.
 *
 * `revalidatePath("/", "layout")` porque o sino é renderizado no layout do
 * grupo `(app)` — é o mesmo caminho que `markNotificationsRead` usa.
 */
export async function dismissAnnouncementAction(
  announcementId: string,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAppContext();

  if (typeof announcementId !== "string" || announcementId.length === 0) {
    return { ok: false, error: "Aviso inválido." };
  }

  try {
    const ok = await dismissAnnouncement(ctx, announcementId);
    if (!ok) return { ok: false, error: "Este aviso não existe mais." };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("[announcements] dispensar falhou", e);
    return { ok: false, error: "Não foi possível dispensar o aviso agora." };
  }
}
