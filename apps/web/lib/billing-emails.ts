import "server-only";
import { prisma } from "@repo/db";
import { sendEmail } from "@/lib/email";

/**
 * E-mails transacionais de billing (Épico 2). Disparados pelo webhook APÓS o
 * commit — best-effort SEMPRE (falha vira log; o Stripe é a fonte da verdade
 * e o estado local já está persistido). Destinatários: ADMINs da clínica.
 * Texto sóbrio, pt-BR, sem HTML — consistente com lib/email.ts.
 */

export type BillingEmailKind =
  | "trial_ending"
  | "payment_failed"
  | "subscription_canceled"
  | "payment_recovered";

const COBRANCA_URL = () =>
  `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/ajustes/cobranca`;

function template(kind: BillingEmailKind, clinicName: string): { subject: string; text: string } {
  switch (kind) {
    case "trial_ending":
      return {
        subject: "Seu teste grátis da Zyma termina em 3 dias",
        text: [
          `O período de teste da clínica ${clinicName} termina em 3 dias.`,
          "",
          "Nenhuma ação é necessária para continuar: a primeira cobrança acontece",
          "automaticamente no cartão cadastrado quando o teste acabar.",
          "",
          `Para revisar plano, cartão ou cancelar: ${COBRANCA_URL()}`,
        ].join("\n"),
      };
    case "payment_failed":
      return {
        subject: "Não conseguimos cobrar a assinatura da sua clínica",
        text: [
          `A cobrança da assinatura da clínica ${clinicName} falhou.`,
          "",
          "O acesso ao app fica suspenso até o pagamento ser regularizado —",
          "os dados da clínica continuam guardados e seguros.",
          "",
          `Atualize o cartão em: ${COBRANCA_URL()}`,
        ].join("\n"),
      };
    case "subscription_canceled":
      return {
        subject: "Assinatura da Zyma cancelada",
        text: [
          `A assinatura da clínica ${clinicName} foi cancelada.`,
          "",
          "Sentiremos sua falta. Seus dados continuam guardados — para voltar,",
          `reative a assinatura em: ${COBRANCA_URL()}`,
        ].join("\n"),
      };
    case "payment_recovered":
      return {
        subject: "Pagamento confirmado — acesso restabelecido",
        text: [
          `O pagamento da assinatura da clínica ${clinicName} foi confirmado`,
          "e o acesso ao app está normalizado. Obrigado!",
          "",
          `Recibos e faturas: ${COBRANCA_URL()}`,
        ].join("\n"),
      };
  }
}

/** Envia o e-mail `kind` para todos os ADMINs da clínica (best-effort). */
export async function sendBillingEmail(
  tenantId: string,
  kind: BillingEmailKind,
): Promise<void> {
  try {
    const [org, admins] = await Promise.all([
      prisma.organization.findUnique({ where: { id: tenantId }, select: { name: true } }),
      prisma.member.findMany({
        where: { organizationId: tenantId, role: { contains: "ADMIN" } },
        include: { user: { select: { email: true } } },
      }),
    ]);
    if (!org || admins.length === 0) return;

    const { subject, text } = template(kind, org.name);
    await Promise.all(
      admins.map((admin) =>
        sendEmail({ to: admin.user.email, subject, text }).catch((error) =>
          console.error(`[billing-email] falha ao enviar ${kind}:`, error),
        ),
      ),
    );
  } catch (error) {
    console.error(`[billing-email] falha ao preparar ${kind}:`, error);
  }
}
