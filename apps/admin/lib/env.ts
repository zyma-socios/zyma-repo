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
  // BETTER_AUTH_SECRET do apps/web. Assina cookies/tokens de sessão e CIFRA o
  // segredo do TOTP; um segredo fraco compromete os dois. Por isso ≥32 chars e
  // rejeição explícita do placeholder do .env.example e do DEFAULT_SECRET do
  // próprio better-auth (que ele usa de fallback silencioso se `secret` for
  // undefined) — sem isso um segredo adivinhável passaria batido (finding F2).
  ADMIN_BETTER_AUTH_SECRET: z
    .string()
    .min(32, "precisa de ao menos 32 caracteres — gere com: openssl rand -base64 32")
    .refine(
      (v) =>
        v !== "troque-por-um-segredo-proprio-do-admin-32+bytes" &&
        v !== "better-auth-secret-12345678901234567890",
      "não use o placeholder do .env.example nem o segredo default do better-auth",
    ),
  // URL base da instância Better Auth do Admin (D1) — alimenta a checagem de
  // CSRF (Origin precisa bater) e o domínio dos cookies. Opcional: em dev cai
  // no default http://localhost:3002 (mesma porta do app).
  ADMIN_BETTER_AUTH_URL: z
    .string()
    .url("deve ser uma URL válida")
    .optional(),
  // Stripe restricted key do Admin (D8) — só Prices/Products/Subscription
  // Schedules. O MODO (test vs live) é 100% definido pelo valor da chave, então
  // o schema é a única parede contra editar preço com dinheiro real por engano
  // (finding Y1): rejeita qualquer chave LIVE sempre, e em produção exige uma
  // RESTRICTED key (rk_), nunca a secret completa. Em dev a chave é a sk_test_
  // stand-in (decisão do founder) — modo TEST, passa. Placeholder também passa
  // o boot (só exige presença); a chave real só é usada quando o Admin chama o
  // Stripe.
  STRIPE_ADMIN_RESTRICTED_KEY: z
    .string()
    .min(1, "obrigatória")
    .refine(
      (v) => !v.startsWith("sk_live_") && !v.startsWith("rk_live_"),
      "chave LIVE recusada: o Admin opera em modo TEST até liberação explícita de produção",
    )
    .refine(
      (v) => process.env.NODE_ENV !== "production" || v.startsWith("rk_"),
      "em produção a chave do Admin precisa ser uma RESTRICTED key (rk_...), nunca a secret key completa do web (D8)",
    ),
  // Custo médio ESTIMADO por consulta com IA, em CENTAVOS inteiros (D2/US6).
  // OPCIONAL de propósito: a estimativa de custo é um "should", não fundação. Sem
  // ela, a tela de detalhe marca a estimativa como "indisponível" e NUNCA inventa
  // um número (US6, caso alternativo) — por isso a ausência precisa passar o boot.
  // Recomendação: 85 (= R$0,85), midpoint da faixa R$0,80–R$1,00 pesquisada em
  // 25/07/2026 (ver .env.example / PRD US6). Presente porém INVÁLIDA (não-inteiro
  // ou ≤ 0) → boot falha com mensagem clara (fail-fast, mesmo espírito das demais):
  // um "0" silencioso zeraria toda estimativa, o oposto de "indisponível honesto".
  ADMIN_AVG_COST_CENTS_PER_CONSULT: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === "") return undefined;
      const n = Number(v);
      if (!Number.isInteger(n) || n <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "deve ser um inteiro POSITIVO de centavos (ex.: 85 = R$0,85) — ou omita para deixar a estimativa indisponível",
        });
        return z.NEVER;
      }
      return n;
    }),
  // Upstash Redis (REST) — backing store do rate-limit (`lib/rate-limit.ts`),
  // desde 31/08/2026. OBRIGATÓRIA em produção: o painel protege ação com
  // dinheiro real (cupom, financeiro) e não deveria subir com o teto por
  // instância que o Map em memória tinha (dívida fechada por esta troca).
  // OPCIONAL em dev/test: sem as duas envs, `rate-limit.ts` cai num limitador
  // local em memória — aceitável ali porque dev/test roda um processo só (a
  // dívida é especificamente sobre MÚLTIPLAS instâncias serverless).
  UPSTASH_REDIS_REST_URL: z
    .string()
    .url("deve ser uma URL válida")
    .optional()
    .refine(
      (v) => process.env.NODE_ENV !== "production" || (v !== undefined && v.length > 0),
      "obrigatória em produção — o rate-limit do painel protege ação com dinheiro real e não " +
        "pode subir sem backing store durável (lib/rate-limit.ts)",
    ),
  UPSTASH_REDIS_REST_TOKEN: z
    .string()
    .min(1, "obrigatória")
    .optional()
    .refine(
      (v) => process.env.NODE_ENV !== "production" || (v !== undefined && v.length > 0),
      "obrigatória em produção — ver UPSTASH_REDIS_REST_URL (lib/rate-limit.ts)",
    ),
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

/**
 * Custo médio estimado por consulta com IA, em centavos (D2/US6) — ou `null`
 * quando `ADMIN_AVG_COST_CENTS_PER_CONSULT` não está configurada. `null` é o
 * sinal de "estimativa indisponível": o chamador (getEstimatedApiCost) NUNCA
 * inventa um número, e a tela avisa explicitamente (US6, caso alternativo).
 */
export function getAvgCostCentsPerConsult(): number | null {
  return getAdminEnv().ADMIN_AVG_COST_CENTS_PER_CONSULT ?? null;
}
