import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, MessageCircle, Settings } from "lucide-react";
import { requireAppContext } from "@/lib/app-context";
import { Card, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { EmptyState } from "@/components/dashboard/empty-state";

/** Ajustes é só para ADMIN — checagem no server, não só na UI (handoff §11). */
export default async function AjustesPage() {
  const ctx = await requireAppContext();
  if (ctx.role !== "ADMIN") redirect("/");

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Ajustes</h1>

      <div className="mb-6 max-w-3xl space-y-4">
        <Link
          href="/ajustes/cobranca"
          className="block rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <Card className="cursor-pointer transition-colors hover:border-primary/40">
            <CardHeader>
              <div className="flex items-center gap-3">
                <CreditCard className="size-5 text-primary" strokeWidth={1.5} />
                <div className="flex-1">
                  <CardTitle>Cobrança</CardTitle>
                  <CardDescription>
                    Plano, status da assinatura e portal de pagamento
                  </CardDescription>
                </div>
                <ChevronRight className="size-4 text-muted" strokeWidth={1.5} />
              </div>
            </CardHeader>
          </Card>
        </Link>

        <Link
          href="/ajustes/whatsapp"
          className="block rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <Card className="cursor-pointer transition-colors hover:border-primary/40">
            <CardHeader>
              <div className="flex items-center gap-3">
                <MessageCircle className="size-5 text-primary" strokeWidth={1.5} />
                <div className="flex-1">
                  <CardTitle>WhatsApp</CardTitle>
                  <CardDescription>
                    Conecte a conta da clínica para falar com o paciente pelo número de vocês
                  </CardDescription>
                </div>
                <ChevronRight className="size-4 text-muted" strokeWidth={1.5} />
              </div>
            </CardHeader>
          </Card>
        </Link>
      </div>

      <EmptyState
        icon={<Settings strokeWidth={1.5} />}
        title="Mais ajustes em construção"
        description="Usuários e dados da clínica chegam na próxima leva. As colunas do kanban você já gerencia em Pacientes."
      />
    </>
  );
}
