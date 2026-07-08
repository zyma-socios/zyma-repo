import { redirect } from "next/navigation";
import { getSession } from "@/lib/tenant";

// Sessão via headers() — renderização dinâmica.
export const dynamic = "force-dynamic";

/** Raiz: despacha para o destino certo conforme sessão/clínica. */
export default async function RootPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.session.activeOrganizationId) redirect("/onboarding");
  redirect("/dashboard");
}
