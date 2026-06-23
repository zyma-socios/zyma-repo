import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@repo/db";
import { ac, roles } from "./permissions";
import { sendEmail } from "./email";

/**
 * Better Auth — login self-hosted (dados no próprio Neon) + RBAC.
 *
 * organization = clínica = tenant. `session.activeOrganizationId` é o tenantId
 * que alimenta o `app.current_tenant` do RLS em cada request (ver lib/tenant.ts).
 * Auth e RLS são as duas metades do mesmo cadeado.
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),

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

  // emailVerification é chave TOP-LEVEL (não fica dentro de emailAndPassword).
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Verifique seu e-mail",
        text: `Confirme seu e-mail para ativar a conta: ${url}`,
      });
    },
  },

  // Campo extra do médico. Reexecute `pnpm auth:generate` ao alterar campos.
  user: {
    additionalFields: {
      crm: { type: "string", required: false, input: true },
    },
  },

  // Seleciona automaticamente a clínica ativa no login, populando
  // session.activeOrganizationId (não é setado sozinho pelo Better Auth).
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const membership = await prisma.member.findFirst({
            where: { userId: session.userId },
            orderBy: { createdAt: "asc" },
          });
          return {
            data: { ...session, activeOrganizationId: membership?.organizationId },
          };
        },
      },
    },
  },

  plugins: [
    organization({
      ac,
      roles,
      schema: {
        organization: {
          additionalFields: {
            cnpj: { type: "string", input: true, required: false },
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
    }),
    // nextCookies() DEVE ser o ÚLTIMO plugin.
    nextCookies(),
  ],
});

export type Auth = typeof auth;
export type Session = typeof auth.$Infer.Session;
