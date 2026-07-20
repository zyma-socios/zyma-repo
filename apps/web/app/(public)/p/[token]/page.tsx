import type { Metadata } from "next";
import { ShareAccess } from "@/components/scribe/share-access";

// Página do paciente: NUNCA indexar (link privado com PHI atrás de 2º fator).
export const metadata: Metadata = {
  title: "Acesso do paciente | Zyma",
  robots: { index: false, follow: false, noarchive: true, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function PatientSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-4 py-10">
      <ShareAccess token={token} />
    </main>
  );
}
