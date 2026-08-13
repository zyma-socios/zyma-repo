import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleSlash, Download, LifeBuoy } from "lucide-react";
import { prisma } from "@repo/db";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Card, CardContent } from "@repo/ui/card";
import { getSession } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const metadata = { title: "Clínica suspensa" };

/**
 * A clínica inteira foi suspensa pela Zyma (Sprint 8, D61–D66).
 *
 * ⚠️ Fica FORA do grupo `(app)` de propósito, pelo mesmo motivo de
 * `/acesso-suspenso`: o layout daquele grupo chama `requireAppContext`, que é
 * justamente quem redireciona para cá — colocá-la lá dentro seria um laço de
 * redirect infinito.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELA NÃO É A `/acesso-suspenso`
 *
 * As duas telas dizem "você não entra", e é a única coisa que têm em comum:
 *
 *   • `/acesso-suspenso` .. o ASSENTO da pessoa foi desativado pela própria
 *     clínica (downgrade de plano). Quem resolve é a gestão da clínica.
 *   • esta tela .......... a CLÍNICA foi suspensa pela Zyma. A gestão dela não
 *     tem o que fazer, e mandar a pessoa "falar com o administrador" seria
 *     empurrá-la para quem não pode ajudar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTA TELA NÃO DIZ, E É DECISÃO
 *
 * Ela NÃO mostra o motivo da suspensão. O motivo é código fechado (D62) e vai
 * no e-mail que a Zyma manda para a gestão — repeti-lo aqui exibiria a
 * classificação interna ("suspeita de uso irregular") para qualquer pessoa da
 * clínica que abrir o app, incluindo quem não tem nada a ver com o assunto.
 *
 * O que ela mostra são as DUAS PORTAS QUE CONTINUAM ABERTAS, e isso não é
 * cortesia: são as saídas da clínica.
 */
export default async function ClinicaSuspensaPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const tenantId = session.session.activeOrganizationId;

  /*
   * Se a suspensão já foi levantada enquanto a pessoa estava nesta tela, ela
   * volta para o app em vez de ficar presa num aviso que virou mentira. Sem
   * isto, quem estivesse aqui no instante da reativação continuaria vendo
   * "suspensa" até fechar a aba.
   */
  if (tenantId) {
    const aberta = await prisma.tenantSuspension.findFirst({
      where: { tenantId, reactivatedAt: null },
      select: { id: true },
    });
    if (!aberta) redirect("/");
  }

  const org = tenantId
    ? await prisma.organization.findUnique({
        where: { id: tenantId },
        select: { name: true },
      })
    : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-6 px-4 py-10">
      <Alert>
        <CircleSlash aria-hidden />
        <AlertTitle>
          {org?.name ? `${org.name} está com o acesso suspenso` : "Clínica com acesso suspenso"}
        </AlertTitle>
        <AlertDescription>
          O acesso desta clínica à Zyma foi suspenso. Enviamos um e-mail para
          quem administra a clínica com o motivo e os próximos passos. Enquanto
          a suspensão durar, a assinatura fica pausada — ninguém é cobrado por
          este período.
        </AlertDescription>
      </Alert>

      <Card>
        <CardContent className="flex flex-col gap-5 pt-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-h3 text-text">O que continua disponível</h2>
            <p className="text-small text-muted">
              Suspender é tirar a ferramenta, nunca o acervo.
            </p>
          </div>

          <div className="flex items-start gap-3">
            <Download aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.75} />
            <div className="flex flex-col gap-1">
              <p className="text-small font-medium text-text">
                Exportar o acervo clínico
              </p>
              <p className="text-small text-muted">
                O prontuário é do paciente, e a clínica tem dever de guarda por
                20 anos. A exportação continua funcionando normalmente.
              </p>
              <Link
                href="/ajustes/cobranca"
                className="mt-1 inline-flex min-h-11 items-center text-small font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Ir para a exportação →
              </Link>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <LifeBuoy aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.75} />
            <div className="flex flex-col gap-1">
              <p className="text-small font-medium text-text">
                Abrir um chamado
              </p>
              <p className="text-small text-muted">
                Se você discorda desta decisão, este é o canal para contestar —
                e ele continua aberto justamente por isso.
              </p>
              <Link
                href="/suporte"
                className="mt-1 inline-flex min-h-11 items-center text-small font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Falar com o suporte →
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
