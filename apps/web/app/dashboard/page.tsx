import { redirect } from "next/navigation";
import { getCurrentTenant, getSession } from "@/lib/tenant";

// Usa headers()/sessão — renderização dinâmica.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const tenant = await getCurrentTenant();
  // Logado sem clínica → onboarding (guard do handoff).
  if (!tenant?.tenantId) redirect("/onboarding");

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-bold text-text">Painel</h1>
      <p className="mt-4 text-text-2">
        Usuário: <strong className="text-text">{session.user.email}</strong>
      </p>
      <p className="mt-1 text-text-2">
        Clínica ativa (tenant):{" "}
        <code className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-sm">
          {tenant.tenantId}
        </code>
      </p>
    </main>
  );
}
