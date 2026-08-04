import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CircleSlash } from "lucide-react";
import { prisma } from "@repo/db";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Card, CardContent } from "@repo/ui/card";
import { auth } from "@/lib/auth";
import { getSession } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const metadata = { title: "Acesso suspenso" };

/**
 * Quem perdeu o assento (Épico 21, 1.3.8).
 *
 * ⚠️ Fica FORA do grupo `(app)` de propósito. O layout daquele grupo chama
 * `requireAppContext`, que é justamente quem redireciona para cá — colocá-la
 * lá dentro seria um laço de redirect infinito. Aqui ela resolve a sessão
 * direto e mostra o mínimo.
 *
 * A regra do prompt: "mensagem clara explicando o que aconteceu e a quem
 * falar, nunca app quebrado ou erro cru". E como o motivo é COMERCIAL, não
 * disciplinar, o texto não acusa ninguém — a clínica desceu de plano, e voltar
 * é um clique quando ela crescer de novo.
 */
export default async function AcessoSuspensoPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const memberships = await prisma.member.findMany({
    where: { userId: session.user.id },
    include: { organization: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });

  const inativos = memberships.filter((m) => m.seatState === "INACTIVE");
  const ativa = memberships.find((m) => m.seatState === "ACTIVE");

  /*
   * Tem clínica ativa em outro lugar? Então TROCA a clínica da sessão antes
   * de voltar.
   *
   * ⚠️ Um `redirect("/")` seco aqui produzia LAÇO INFINITO: o
   * `activeOrganizationId` da sessão continuava apontando para a clínica onde
   * a pessoa está inativa, o guard mandava para cá de novo, e assim por
   * diante — bloqueio total até deslogar. O hook `session.create.before` só
   * corrige no login, e quem já estava logado quando o downgrade aplicou
   * ficaria preso.
   */
  if (ativa) {
    await auth.api.setActiveOrganization({
      headers: await headers(),
      body: { organizationId: ativa.organizationId },
    });
    redirect("/");
  }
  if (inativos.length === 0) redirect("/");

  const clinica = inativos[0]?.organization.name ?? "a clínica";

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 py-10">
      <Alert>
        <CircleSlash strokeWidth={1.5} />
        <AlertTitle>Seu acesso a {clinica} está pausado</AlertTitle>
        <AlertDescription>
          A clínica mudou para um plano com menos profissionais, e o seu acesso
          entrou em pausa. Não é nada com o seu trabalho.
        </AlertDescription>
      </Alert>

      <Card>
        <CardContent className="flex flex-col gap-3 pt-6 text-sm text-text-2">
          <p>
            <strong className="text-text">Seus registros continuam lá.</strong>{" "}
            Os prontuários que você aprovou e os documentos que você assinou
            seguem na clínica, com a sua autoria, exatamente como estavam.
          </p>
          <p>
            <strong className="text-text">Voltar é imediato.</strong> Quem
            administra {clinica} pode reativar o seu acesso a qualquer momento,
            em Ajustes, Cobrança. Não é preciso convite novo.
          </p>
          <p>Fale com quem administra a clínica para reativar.</p>
          {/*
           * A PORTA DO SUPORTE (BAIXA-3). Sem este link a correção do guard não
           * serve para nada: esta é a única tela que a pessoa pausada vê, e
           * "removeram meu acesso" é dos motivos mais comuns de abrir chamado
           * (D45). Ela precisa de um lugar para perguntar quando quem administra
           * a clínica não responde — que é exatamente quando isso dói.
           */}
          {/*
           * `min-h-11`: medido em 17px de altura antes disso. Esta é a ÚNICA
           * saída da única tela que a pessoa pausada vê, e ela chega aqui pelo
           * celular e irritada — dezessete pixels é a altura das letras, não um
           * alvo de dedo. O padrão já existe no app (`finance-settings.tsx`).
           * Sublinhado sempre pelo mesmo motivo do aviso do quadro reduzido.
           */}
          <p>
            <Link
              href="/suporte"
              className="inline-flex min-h-11 items-center rounded-sm font-semibold text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              Falar com o suporte da Zyma
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
