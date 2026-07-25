import { z } from "zod";

/**
 * Validação fail-fast das variáveis de ambiente obrigatórias do apps/admin.
 *
 * A regra é dura de propósito: o Admin roda FORA do RLS (cliente base do Prisma)
 * e, nos sprints seguintes, ganha auth própria e escrita em billing. Uma env
 * faltando não pode virar um erro no meio de uma request — tem que derrubar o
 * boot, com a lista exata do que falta.
 *
 * Por que uma função chamada no boot (instrumentation.ts `register()`) e não um
 * `parse` no topo do módulo: `register()` roda uma vez quando o servidor sobe
 * (`next dev` / `next start`), NUNCA durante `next build`. Assim o build passa
 * numa máquina sem segredos (CI), enquanto subir o app sem uma env obrigatória
 * aborta na hora. O resultado é memoizado — nenhuma revalidação por request.
 */
const adminEnvSchema = z.object({
  // Postgres pooled (runtime) — mesmo banco local do repo. Ver .env.example.
  DATABASE_URL: z.string().min(1, "obrigatória"),
  // Postgres direto (migrate/introspection).
  DIRECT_URL: z.string().min(1, "obrigatória"),
  // Segredo PRÓPRIO da instância Better Auth do Admin (D1) — NUNCA o
  // BETTER_AUTH_SECRET do apps/web. Usado a partir do Sprint 2; exigido já no
  // boot para a fundação nascer com o contrato de env correto.
  ADMIN_BETTER_AUTH_SECRET: z.string().min(1, "obrigatória"),
  // URL base da instância Better Auth do Admin (D1) — alimenta a checagem de
  // CSRF (Origin precisa bater) e o domínio dos cookies. Opcional: em dev cai
  // no default http://localhost:3002 (mesma porta do app).
  ADMIN_BETTER_AUTH_URL: z
    .string()
    .url("deve ser uma URL válida")
    .optional(),
  // Stripe restricted key do Admin (D8) — só Prices/Products/Subscription
  // Schedules. Usada de verdade no Sprint 6; aqui o boot só exige presença, por
  // isso um placeholder (rk_test_placeholder) já satisfaz a validação em dev.
  STRIPE_ADMIN_RESTRICTED_KEY: z.string().min(1, "obrigatória"),
});

/** Tipo das envs já validadas. */
export type AdminEnv = z.infer<typeof adminEnvSchema>;

let cache: AdminEnv | null = null;

/**
 * Valida as envs obrigatórias e devolve o objeto tipado. Lança um erro claro,
 * listando exatamente o que falta, na primeira chamada (boot). Idempotente.
 */
export function validateAdminEnv(): AdminEnv {
  if (cache) return cache;

  const parsed = adminEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const faltando = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      "\n[apps/admin] Boot abortado — variáveis de ambiente obrigatórias " +
        "ausentes ou inválidas:\n" +
        faltando +
        "\n\nCopie apps/admin/.env.example para apps/admin/.env.local e preencha " +
        "os valores. O app não sobe até isso ser resolvido.\n",
    );
  }

  cache = parsed.data;
  return cache;
}

/**
 * Acesso tipado às envs já validadas no boot. Se por algum caminho for chamado
 * antes do boot ter validado, valida na hora (mesma garantia, sem dado cru).
 */
export function getAdminEnv(): AdminEnv {
  return cache ?? validateAdminEnv();
}
