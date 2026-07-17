import { requireAppContext } from "@/lib/app-context";
import { ensureDailyNotifications, getNotifications } from "@/lib/notifications";
import { AppShell } from "@/components/dashboard/app-shell";
import { AssistantFab } from "@/components/dashboard/assistant-fab";

// Sessão via headers() em toda página do app — renderização dinâmica.
export const dynamic = "force-dynamic";

/**
 * Grupo autenticado: exige sessão + clínica ativa (guard no requireAppContext).
 * skipBillingGate: o layout também envolve /ajustes/cobranca (destino do
 * gating) — o gate roda em cada PÁGINA, senão haveria loop de redirect.
 */
export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await requireAppContext({ skipBillingGate: true });

  // Notificações por regra (consultas de hoje, retornos próximos): geração
  // lazy 1×/dia na primeira visita, depois só leitura.
  await ensureDailyNotifications(ctx);
  const notifications = await getNotifications(ctx);

  return (
    <AppShell
      user={{
        name: ctx.userName,
        email: ctx.userEmail,
        clinicName: ctx.clinicName,
        role: ctx.role,
      }}
      notifications={notifications}
    >
      {children}
      <AssistantFab />
    </AppShell>
  );
}
