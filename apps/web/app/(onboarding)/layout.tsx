import { redirect } from "next/navigation";
import { getSession } from "@/lib/tenant";
import { AuthShell } from "@/components/auth/auth-shell";

// Sessão via headers() — renderização dinâmica.
export const dynamic = "force-dynamic";
// A página é client component; o título fica no layout.
export const metadata = { title: "Primeiros passos" };

/** Onboarding: só para logado SEM clínica. Com clínica, vai direto ao app. */
export default async function OnboardingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.session.activeOrganizationId) redirect("/");

  return <AuthShell>{children}</AuthShell>;
}
