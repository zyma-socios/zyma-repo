import Link from "next/link";
import { getCurrentTenant, getSession } from "@/lib/tenant";
import { CreateClinic } from "./create-clinic";

// Usa headers()/sessão — renderização dinâmica.
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();

  if (!session) {
    return (
      <main style={{ maxWidth: 640, margin: "0 auto", padding: "4rem 1.5rem" }}>
        <h1>Painel</h1>
        <p>
          Você não está autenticado. <Link href="/login">Entrar</Link>
        </p>
      </main>
    );
  }

  const tenant = await getCurrentTenant();

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "4rem 1.5rem" }}>
      <h1>Painel</h1>
      <p>
        Usuário: <strong>{session.user.email}</strong>
      </p>
      {tenant?.tenantId ? (
        <p>
          Clínica ativa (tenant): <code>{tenant.tenantId}</code>
        </p>
      ) : (
        <CreateClinic />
      )}
    </main>
  );
}
