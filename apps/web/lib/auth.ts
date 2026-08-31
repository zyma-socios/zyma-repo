import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { prisma, withTenant } from "@repo/db";
import {
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
  isSubscriptionActive,
  pickSessionOrganization,
} from "@repo/contracts";
import { ac, roles } from "./permissions";
import { sendEmail } from "./email";
import { verificationEmail, welcomeEmail } from "./email-templates";

/**
 * Import DINÂMICO de propósito: lib/billing.ts é `server-only`, e este arquivo
 * também é carregado pela CLI do Better Auth (`pnpm auth:generate`) fora do
 * Next — um import estático quebraria a geração do schema.
 */
async function syncSeats(organizationId: string) {
  const { syncSeatQuantity } = await import("./billing");
  await syncSeatQuantity(organizationId);
}

/**
 * Teto de médicos do plano no ACEITE (Épico 2): o convite já é bloqueado na
 * criação, mas dois convites pendentes podem ser aceitos em sequência — o
 * segundo cai aqui. Lança para abortar o aceite com mensagem clara.
 */
async function assertDoctorSeatOnAccept(organizationId: string, role: string | null) {
  if (!role?.includes("MEDICO")) return;
  // Épico 21: lê da porta única de entitlements (import dinâmico pelo mesmo
  // motivo do syncSeats acima — este arquivo roda fora do Next na CLI).
  const { countMedicoSeats } = await import("./billing");
  const { entitlementLimit } = await import("./entitlements");
  const limit = await entitlementLimit(organizationId, "max_doctors");
  if (limit === null) return;
  const current = await countMedicoSeats(organizationId);
  if (current + 1 > limit) {
    throw new Error(
      `O plano da clínica comporta até ${limit} profissional(is) de saúde. Peça um upgrade à gestão.`,
    );
  }
}

/**
 * A assinatura desta clínica libera o app? (B4) Leitura por clínica porque
 * Subscription tem RLS FORCE — só `withTenant` enxerga a linha. Sem Stripe
 * configurado (dev) o gate está desligado: devolve false, e a escolha da clínica
 * cai no assento mais antigo, preservando o comportamento anterior.
 */
async function tenantSubscriptionActive(organizationId: string): Promise<boolean> {
  if (!process.env.STRIPE_SECRET_KEY) return false;
  const sub = await withTenant(organizationId, (tx) =>
    tx.subscription.findUnique({
      where: { tenantId: organizationId },
      select: { status: true },
    }),
  );
  return isSubscriptionActive(sub?.status);
}

/**
 * Better Auth — login self-hosted (dados no próprio Neon) + RBAC.
 *
 * organization = clínica = tenant. `session.activeOrganizationId` é o tenantId
 * que alimenta o `app.current_tenant` do RLS em cada request (ver lib/tenant.ts).
 * Auth e RLS são as duas metades do mesmo cadeado.
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),

  // B30: sem isto, herdava o default do Better Auth (7 dias fixos) e o testador
  // era deslogado cedo demais. `updateAge` só renova via server action — a
  // navegação RSC não desliza (nextCookies pula o refresh), por isso a janela
  // (expiresIn) é o que garante o pior caso. Valores em @repo/contracts.
  session: {
    expiresIn: SESSION_EXPIRES_IN_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Redefinir sua senha",
        text: `Para redefinir sua senha, acesse: ${url}`,
      });
    },
  },

  // Login social. Registrado só com credenciais presentes — sem elas o client
  // recebe PROVIDER_NOT_FOUND e a UI mostra um erro amigável (dev sem OAuth).
  socialProviders:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            prompt: "select_account",
          },
        }
      : undefined,

  // Google só entrega e-mail verificado, então é seguro vincular ao usuário
  // existente de mesmo e-mail (senão "login com Google" numa conta de senha
  // criaria erro de conta não vinculada).
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
    },
  },

  // emailVerification é chave TOP-LEVEL (não fica dentro de emailAndPassword).
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({ to: user.email, ...verificationEmail(url) });
    },
    // Boas-vindas disparado logo após a verificação. Best-effort: a conta já
    // está verificada quando este hook roda, então uma falha de envio não pode
    // derrubar o fluxo (o captureIssue do email.ts já registra a falha no Sentry).
    afterEmailVerification: async (user) => {
      try {
        await sendEmail({ to: user.email, ...welcomeEmail(user.name) });
      } catch {
        // Silêncio proposital — ver nota acima.
      }
    },
  },

  // Campos extras. Reexecute `pnpm auth:generate` ao alterar campos.
  user: {
    /**
     * Troca de e-mail (Épico 20, Bloco 2). E-mail é identidade de login e
     * está ligado a verificação e a convites, então a troca NÃO é direta.
     *
     * Como o app exige e-mail verificado (`requireEmailVerification`), o
     * Better Auth toma o caminho `sendChangeEmailConfirmation`: o link vai
     * para o e-mail ATUAL e o endereço só muda depois do clique. Assim
     * quem perdeu a caixa nova não fica sem conta, e quem roubou uma sessão
     * aberta não consegue sequestrar o login — a aprovação passa pelo
     * e-mail que a pessoa já controla.
     *
     * `updateEmailWithoutVerification` fica DESLIGADO de propósito.
     *
     * ⚠️ Esse caminho só é escolhido quando `emailVerified === true`. Com a
     * conta não verificada o Better Auth manda o link para o e-mail NOVO, e
     * aí a promessa acima cai. Por isso a action `requestEmailChange`
     * (lib/actions/profile.ts) exige o e-mail atual verificado ANTES de
     * chamar aqui: a garantia é nossa, não herdada da biblioteca.
     */
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
        await sendEmail({
          to: user.email,
          subject: "Confirme a troca do seu e-mail",
          text:
            `Pedimos a troca do e-mail desta conta para ${newEmail}.\n\n` +
            `Se foi você, confirme em: ${url}\n\n` +
            `Enquanto você não confirmar, nada muda e o login continua sendo ${user.email}. ` +
            `Se não foi você, ignore esta mensagem e troque sua senha.`,
        });
      },
    },
    additionalFields: {
      crm: { type: "string", required: false, input: true },
      // UF do CRM (sprint 3 da SPEC-ICP-CERTILLION). Sem declarar aqui a coluna
      // existe no banco mas o Better Auth não a lê nem a grava — o campo ficaria
      // permanentemente nulo, e o PDF imprimiria só o CRM para sempre.
      crmUf: { type: "string", required: false, input: true },
      // Versão dos termos aceita no signup (Épico 7) — o hook abaixo converte
      // em TermsAcceptance com IP/UA. Google (OAuth) não envia → TermsGate
      // colhe o aceite no 1º acesso autenticado.
      acceptedTermsVersion: { type: "string", required: false, input: true },
    },
  },

  // Seleciona automaticamente a clínica ativa no login, populando
  // session.activeOrganizationId (não é setado sozinho pelo Better Auth).
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          /*
           * Escolhe a clínica ativa da sessão. Duas correções empilhadas:
           *
           * Épico 21, 1.3.8 — não basta ser a mais antiga: um médico inativo na
           * clínica A e ativo na B não pode cair na A (a única onde NÃO entra).
           *
           * B4 — nem basta ter assento: quem tem uma clínica bloqueada (antiga)
           * e uma de assinatura ativa (nova) caía sempre na bloqueada, e deslogar
           * não resolvia porque o login reescolhia a mesma. Agora a preferência é
           * assento ativo E assinatura ativa (pickSessionOrganization). A regra
           * pura mora em @repo/contracts; a leitura da assinatura é por clínica (RLS).
           */
          const memberships = await prisma.member.findMany({
            where: { userId: session.userId },
            orderBy: { createdAt: "asc" },
            select: { organizationId: true, seatState: true },
          });

          // Um vínculo só: nada a decidir — não lê assinatura à toa (hot path do
          // login). Zero vínculos: undefined, como antes.
          const activeOrganizationId =
            memberships.length <= 1
              ? memberships[0]?.organizationId
              : pickSessionOrganization(
                  await Promise.all(
                    memberships.map(async (m) => ({
                      organizationId: m.organizationId,
                      seatActive: m.seatState === "ACTIVE",
                      subscriptionActive: await tenantSubscriptionActive(m.organizationId),
                    })),
                  ),
                );

          return { data: { ...session, activeOrganizationId } };
        },
      },
    },
    // Evidência de aceite (Épico 7 §3.3): o signup só acontece com a caixa
    // marcada (Zod) e envia acceptedTermsVersion; aqui vira TermsAcceptance
    // com IP/UA do request. Best-effort — nunca derruba o cadastro (o
    // TermsGate cobre qualquer registro perdido no próximo acesso).
    user: {
      create: {
        after: async (user, ctx) => {
          const version = (user as { acceptedTermsVersion?: string | null })
            .acceptedTermsVersion;
          if (!version) return;
          try {
            const hdrs = ctx?.headers ?? ctx?.request?.headers ?? null;
            const ip = (hdrs?.get("x-forwarded-for") ?? hdrs?.get("x-real-ip") ?? "local")
              .split(",")[0]!
              .trim();
            const userAgent = hdrs?.get("user-agent")?.slice(0, 500) ?? null;
            await prisma.termsAcceptance.create({
              data: { userId: user.id, version, ip, userAgent },
            });
          } catch (error) {
            console.error("[legal] falha ao gravar aceite do signup:", error);
          }
        },
      },
    },
  },

  plugins: [
    organization({
      ac,
      roles,
      // Quem cria a clínica no onboarding vira ADMIN dela (roles do RBAC local;
      // sem isso o Better Auth usaria "owner", que não existe em `roles`).
      creatorRole: "ADMIN",
      schema: {
        organization: {
          additionalFields: {
            cnpj: { type: "string", input: true, required: false },
            // Dono da clínica (B23). input:false → só o servidor grava (no
            // onboarding), nunca o cliente na criação. Ver actions/onboarding.ts.
            ownerUserId: { type: "string", input: false, required: false },
          },
        },
      },
      sendInvitationEmail: async (data) => {
        const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
        await sendEmail({
          to: data.email,
          subject: "Convite para a clínica",
          text: `Você foi convidado(a). Aceite em: ${base}/accept-invitation/${data.id}`,
        });
      },
      // Billing por seat (M3): qualquer mudança de membro recalcula o nº de
      // médicos e sincroniza a quantity no Stripe. Best-effort (nunca derruba
      // convite/remoção/troca de papel) — syncSeatQuantity só loga falhas.
      organizationHooks: {
        afterAddMember: async ({ member }) => {
          await syncSeats(member.organizationId);
        },
        afterRemoveMember: async ({ member }) => {
          await syncSeats(member.organizationId);
        },
        afterUpdateMemberRole: async ({ member }) => {
          await syncSeats(member.organizationId);
        },
        beforeAcceptInvitation: async ({ invitation }) => {
          await assertDoctorSeatOnAccept(invitation.organizationId, invitation.role);
        },
        // Aceite de convite cria o member por fora do afterAddMember — sem
        // este hook, um médico que entra por convite não viraria seat.
        afterAcceptInvitation: async ({ member }) => {
          await syncSeats(member.organizationId);
        },
      },
    }),
    // nextCookies() DEVE ser o ÚLTIMO plugin.
    nextCookies(),
  ],
});

export type Auth = typeof auth;
export type Session = typeof auth.$Infer.Session;
