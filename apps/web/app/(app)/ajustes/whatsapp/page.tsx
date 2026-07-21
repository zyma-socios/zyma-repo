import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import { getWhatsAppConnection } from "@/lib/actions/whatsapp-connection";
import { WhatsAppConnectionForm } from "@/components/dashboard/whatsapp-connection-form";

export const dynamic = "force-dynamic";

/** Conexão do WhatsApp é ajuste de clínica: só ADMIN, checado no server. */
export default async function WhatsAppAjustesPage() {
  const ctx = await requireAppContext();
  if (ctx.role !== "ADMIN") redirect("/");

  const conexao = await getWhatsAppConnection();
  const conectada = conexao?.status === "ATIVA";

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">WhatsApp</h1>

      <div className="max-w-3xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Conta da clínica</CardTitle>
            <CardDescription>
              Conecte a conta de WhatsApp Business da clínica para que lembretes e confirmações
              cheguem ao paciente com o número de vocês. Conectar é opcional: sem isso, as
              mensagens continuam saindo pelo número da Zyma.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <WhatsAppConnectionForm
              connected={conectada}
              phone={conexao?.displayPhoneNumber ?? null}
              provider={conexao?.provider ?? null}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>O que trafega por aqui</CardTitle>
            <CardDescription>
              Apenas o nome da clínica, a data e o horário da consulta. Nenhuma informação
              clínica é enviada por mensagem, em nenhuma hipótese.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </>
  );
}
