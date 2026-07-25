# apps/admin — Zyma Admin

Painel administrativo **interno** da Zyma: visão consolidada da carteira de
clínicas-cliente (quem são, se pagam, quanto custam em API de IA), catálogo de
planos e exceções comerciais — sem nunca tocar em dado clínico de paciente.

> **Regra dura do épico:** o Admin opera no plano de **negócio**, nunca no plano
> **clínico**. Ele lê organizações, assinaturas, uso agregado (`UsageCounter`) e
> entitlements — e **jamais** `Patient`, `ProntuarioEntry`, `ProntuarioDraft`,
> `Document` ou `ConsultationSession`. Ver `docs/REGRA-ACESSO-DADO-CLINICO.md`
> (seção "O caso do Admin"). Auth própria, isolada do web (D1). Cliente Prisma
> base, fora do RLS (D5).

Status: **Sprint 1 — Fundação executável.** O app existe no monorepo, builda,
valida env no boot e responde ao health check. Ainda **não** há autenticação,
telas de dado real nem integração com Stripe — isso chega nos próximos sprints
(ver `docs/specs/SPEC-admin.json`).

## Rodar local

Porta dedicada: **3002** (`web`=3000, `site`=3001).

```bash
# 1. na raiz do monorepo
pnpm install

# 2. configurar as envs do Admin
cp apps/admin/.env.example apps/admin/.env.local
# preencha DATABASE_URL / DIRECT_URL (reaproveite os do apps/web/.env.local),
# ADMIN_BETTER_AUTH_SECRET (openssl rand -base64 32) e STRIPE_ADMIN_RESTRICTED_KEY.

# 3. subir em dev
pnpm --filter admin dev        # http://localhost:3002
```

Se faltar uma env obrigatória, o boot **aborta** com a lista do que falta
(fail-fast — ver `lib/env.ts`), em vez de quebrar no meio de uma request.

## Variáveis de ambiente

Todas documentadas em [`.env.example`](./.env.example). Obrigatórias no boot:

| Env | Papel |
|---|---|
| `DATABASE_URL` | Postgres pooled (runtime) — mesmo banco do repo, cliente base |
| `DIRECT_URL` | Postgres direto (migrate/introspection) |
| `ADMIN_BETTER_AUTH_SECRET` | Segredo próprio da auth do Admin (D1) — **nunca** o do web |
| `STRIPE_ADMIN_RESTRICTED_KEY` | Restricted key do Stripe (D8) — só Prices/Products/Subscription Schedules |

## Verificação

```bash
pnpm --filter admin check-types   # 0 erros
pnpm --filter admin lint          # 0 erros
pnpm --filter admin build         # exit 0
curl http://localhost:3002/api/health   # 200 { "ok": true, ... }
```

O health check faz um `SELECT 1` no banco: **200** se o banco responde, **503**
se não — sem vazar credencial ou erro cru na resposta.
