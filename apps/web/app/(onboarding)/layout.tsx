import { redirect } from "next/navigation";
import { getSession } from "@/lib/tenant";
import { AuthShell } from "@/components/auth/auth-shell";

// Sessão via headers() — renderização dinâmica.
export const dynamic = "force-dynamic";

/** Onboarding: só para logado SEM clínica. Com clínica, vai direto ao app. */
export default async function OnboardingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.session.activeOrganizationId) redirect("/dashboard");

  return <AuthShell>{children}</AuthShell>;
}
