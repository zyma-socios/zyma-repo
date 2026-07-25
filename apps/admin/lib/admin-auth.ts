import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@repo/db";

/**
 * Better Auth do Admin — instância SEPARADA e isolada da do apps/web (D1).
 *
 * Por que uma segunda instância e não um flag de admin no `user` do web:
 * o Admin tem acesso cross-tenant e adjacência a PHI; reusar a sessão/segredo
 * do web abriria caminho para escalonamento de privilégio. Aqui o isolamento é
 * físico e lógico:
 *   - Tabelas próprias, prefixadas `Admin*` (modelName abaixo) — nunca colidem
 *     com `user`/`session`/`account`/`verification` do web.
 *   - Segredo próprio (`ADMIN_BETTER_AUTH_SECRET`), nunca o do web.
 *   - Cookie com prefixo próprio (`zyma-admin`) — web (:3000) e admin (:3002)
 *     dividem o host `localhost`, e cookies são por host, não por porta; sem um
 *     prefixo distinto a sessão do admin sobrescreveria a do web e vice-versa.
 *
 * Segundo fator (TOTP) é OBRIGATÓRIO por construção: só o script de
 * provisionamento (`scripts/create-admin-user.mjs`) cria conta, e ele já liga o
 * TOTP na criação. Não há self-signup (`disableSignUp`).
 *
 * ⚠️ Este arquivo também é carregado FORA do Next: pela CLI do Better Auth
 * (`pnpm --filter admin admin:auth:generate`) e pelo script de provisionamento.
 * Por isso não pode importar nada `server-only` no topo — só `@repo/db` (cliente
 * base do Prisma, o mesmo que o web usa na camada de auth) e a própria lib.
 */
export const adminAuth = betterAuth({
  // Identidade de rede própria do Admin. Alimenta a checagem de CSRF (Origin
  // precisa bater com o baseURL) e o domínio dos cookies.
  baseURL: process.env.ADMIN_BETTER_AUTH_URL ?? "http://localhost:3002",
  // Segredo PRÓPRIO (D1) — assina cookies/tokens e cifra o segredo do TOTP.
  // NUNCA reusar o BETTER_AUTH_SECRET do web.
  secret: process.env.ADMIN_BETTER_AUTH_SECRET,

  database: prismaAdapter(prisma, { provider: "postgresql" }),

  // ── Tabelas próprias (D1) ──────────────────────────────────────────────────
  // O modelName renomeia cada entidade do Better Auth para uma tabela Admin*
  // dedicada. As referências (userId) seguem o rename automaticamente.
  user: { modelName: "AdminUser" },
  session: { modelName: "AdminSession" },
  account: { modelName: "AdminAccount" },
  verification: { modelName: "AdminVerification" },

  emailAndPassword: {
    enabled: true,
    // US1/D1: conta é provisionada manualmente; não existe cadastro público.
    // Fecha o endpoint /sign-up/email exposto pelo catch-all de auth.
    disableSignUp: true,
    // O Admin não envia e-mail (sem provider configurado); a conta nasce
    // verificada pelo script de provisionamento. Exigir verificação aqui
    // deixaria a conta recém-criada sem conseguir logar.
    requireEmailVerification: false,
    // Piso de senha no SERVIDOR (finding F5): sem isto o better-auth usa 8, e o
    // mínimo de 12 do script de provisionamento não valeria para outros
    // endpoints de senha do catch-all (ex. change-password).
    minPasswordLength: 12,
    maxPasswordLength: 128,
  },

  advanced: {
    // Ver nota de isolamento acima — prefixo distinto do web.
    cookiePrefix: "zyma-admin",
  },

  // ── Lockout de senha (autofill técnico, Feature 2.1) ───────────────────────
  // 5 tentativas erradas → 15 min de bloqueio. Rate limit nativo do Better Auth
  // por caminho, storage em memória (nenhuma tabela nova). Habilitado também em
  // dev (por padrão só valeria em produção) porque nesta fase o Admin roda só
  // local (D4). A 6ª tentativa dentro da janela recebe 429, que a tela de login
  // traduz para a mensagem de bloqueio.
  rateLimit: {
    enabled: true,
    storage: "memory",
    customRules: {
      "/sign-in/email": { window: 900, max: 5 },
    },
  },

  plugins: [
    twoFactor({
      issuer: "Zyma Admin",
      // Tabela própria do segundo fator (D1): AdminTwoFactor.
      schema: { twoFactor: { modelName: "AdminTwoFactor" } },
      // Provisionamento por CLI: `enable` é atômico (grava o segredo cifrado +
      // liga o 2FA) sem depender de um verify interativo — o script não tem o
      // autenticador em mãos para confirmar um código. O login continua exigindo
      // o TOTP correto; isto só afeta o momento da ativação, não a barra de
      // entrada.
      skipVerificationOnEnable: true,
    }),
    // nextCookies() DEVE ser o ÚLTIMO plugin (escreve os cookies na resposta).
    nextCookies(),
  ],
});

export type AdminAuth = typeof adminAuth;
export type AdminAuthSession = typeof adminAuth.$Infer.Session;

/**
 * Export default APENAS para a CLI do Better Auth (`admin:auth:generate`), que
 * procura um `default export` ou uma variável chamada `auth`. O código da app
 * usa sempre o export nomeado `adminAuth`.
 */
export default adminAuth;
