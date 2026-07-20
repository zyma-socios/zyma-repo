import { requireAppContext } from "@/lib/app-context";
import { ensureDailyNotifications, getNotifications } from "@/lib/notifications";
import { hasAcceptedCurrentTerms } from "@/lib/terms-acceptance";
import { TERMS_VERSION } from "@/lib/legal-terms";
import { AppShell } from "@/components/dashboard/app-shell";
import { AssistantFab } from "@/components/dashboard/assistant-fab";
import { TermsGate } from "@/components/legal/terms-gate";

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

  // Re-aceite de termos (Épico 7): sem aceite da versão corrente → dialog
  // bloqueante por cima do app. Rotas públicas/API ficam fora (grupo (app)).
  const accepted = await hasAcceptedCurrentTerms(ctx.userId);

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
      {!accepted && <TermsGate version={TERMS_VERSION} />}
      {/* Assistente (FAB): ainda é maquete — não há rota de chat, tools nem
          histórico (Épico 13, Bloco 4). Escondido por padrão até existir
          backend; ligar com ASSISTANT_FAB=1 só em ambiente de desenvolvimento
          para não prometer ao usuário algo que não funciona. */}
      {process.env.ASSISTANT_FAB === "1" && <AssistantFab />}
    </AppShell>
  );
}
