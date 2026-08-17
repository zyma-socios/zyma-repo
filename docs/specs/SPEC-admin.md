# SPEC — Zyma Admin (`apps/admin`) · v0.1 · **encerrada, superseded**
> Fonte canônica: `docs/specs/SPEC-admin.json` · PRD: `docs/PRD-ADMIN.md`

> ## ⚠️ NÃO USE ESTA SPEC COMO MODELO
>
> Ela foi **executada e encerrada** (7/7 `done` desde 25/07/2026), mas os
> `gates` dos sprints estão **vazios** — é anterior à régua de gate por sprint
> que o `AGENTS.md` (regra 2) passou a exigir.
>
> **Procurando um exemplo de como uma SPEC deste projeto se parece?** Abra
> `SPEC-PRE-PENTEST.json` ou `SPEC-ADMIN-OPERACAO.json`: aquelas têm `gates`
> por sprint, `acceptance_criteria` escritos **antes** do coder, e
> `gates_resultado` apontando para relatório em `docs/gates/`.
>
> **Por que os gates ficam vazios:** preencher gate de sprint já encerrado é
> inventar um controle que nunca rodou. A ausência é honesta; a lista
> preenchida seria mentira.
>
> **Para o verificador:** `spec_audit.py` e `verificar_projeto.py` vão
> continuar apontando "sprint sem gates" aqui. É esperado, está reconhecido,
> e **não é dívida a pagar** — não abra bug e não "conserte".
>
> **Trabalho novo no painel** entra pela `SPEC-ADMIN-OPERACAO`, nunca aqui.

## Notas importantes

- Os 15 agents do dev-pack (`dev-pack/agents/*.md`) precisam ser copiados pra `medicine/.claude/agents/` antes do Claude Code invocá-los automaticamente por description (cópia manual — ver instruções no chat). Os nomes usados em `coder_agent_id`/`evaluator` abaixo já são os nomes exatos desses agents: `fullstack-developer`, `backend-developer`, `evaluator`, `security-auditor`, `qa-tester`.
- **Sprint 6** (US7, catálogo de planos + Stripe) é o ponto de maior risco financeiro do épico — evaluator inclui `security-auditor` dedicado (OBRIGATÓRIO), não só ao final do épico inteiro.
- **Pendência do PRD (§6), de propósito NÃO incluída nestes sprints:** migrar `apps/web`/`apps/site` pra ler `PLANS`/preço do banco (D9) — fica pra uma SPEC própria, numa sessão futura, **depois** deste épico fechar. Não remover esta nota ao revisar a SPEC.
- Revisão futura desta SPEC/PRD (protocolo de entrevista da `criar-specs`) é trabalho natural do agent `product-manager`; sincronizar `AGENTS.md`/README depois da implementação é trabalho do agent `docs-writer`.

## Stack

| Tecnologia | Versão | Razão | Decisão |
|---|---|---|---|
| Next.js | 16.2.x (App Router, TS strict) | mesma versão do `apps/web` — zero tecnologia nova | D1 |
| Better Auth | mesma do `apps/web`, instância própria | auth separada (D1), reusa lib já dominada | D1 |
| Prisma | mesma do repo (`@repo/db`) | cliente base (sem `withTenant`) | D5 |
| Stripe SDK (`stripe`) | mesma já usada em `apps/web` | criar/gerenciar Price com restricted key própria | D7, D8 |
| `@repo/ui`, `@repo/contracts`, `@repo/db`, `@repo/core` | workspace (JIT) | reaproveita tokens, schemas Zod e client Prisma existentes | — |
| Zod | mesma do repo | validação de input na borda | — |

## Data Models

```prisma
// --- Autenticação do Admin (instância separada do Better Auth) ---
// Gerado via `pnpm auth:generate` numa config própria (lib/admin-auth.ts),
// plugins: emailAndPassword + twoFactor. ILUSTRATIVO — rodar o gerador e
// conferir contra a versão real instalada antes de aplicar a migration.

model AdminUser {
  id               String   @id @default(cuid())
  email            String   @unique
  name             String?
  emailVerified    Boolean  @default(false)
  twoFactorEnabled Boolean  @default(false)
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt

  sessions  AdminSession[]
  accounts  AdminAccount[]
  auditLogs AdminAuditLog[]
}

model AdminSession {
  id          String   @id @default(cuid())
  adminUserId String
  token       String   @unique
  expiresAt   DateTime
  ipAddress   String?
  userAgent   String?
  createdAt   DateTime @default(now())

  adminUser AdminUser @relation(fields: [adminUserId], references: [id], onDelete: Cascade)
}

model AdminAccount {
  id           String   @id @default(cuid())
  adminUserId  String
  providerId   String   // "credential"
  accountId    String
  passwordHash String?
  createdAt    DateTime @default(now())

  adminUser AdminUser @relation(fields: [adminUserId], references: [id], onDelete: Cascade)
}

model AdminVerification {
  id         String   @id @default(cuid())
  identifier String
  value      String
  expiresAt  DateTime
  createdAt  DateTime @default(now())
}
// Tabela de segredo/backup codes do plugin twoFactor — nome exato depende
// da versão instalada; gerar e conferir (não inventar campos).

// --- Auditoria do Admin (sem RLS — Admin roda fora do RLS por natureza) ---
model AdminAuditLog {
  id             String   @id @default(cuid())
  adminUserId    String
  action         String   // ex.: "client.viewed", "entitlement.overridden", "plan.price_changed"
  targetTenantId String?  // clínica cujo dado foi lido/alterado; null = sem alvo único
  metadata       Json?
  createdAt      DateTime @default(now())

  adminUser AdminUser @relation(fields: [adminUserId], references: [id])

  @@index([targetTenantId])
  @@index([createdAt])
}

// --- Catálogo de preço dos planos (sem RLS — catálogo comercial global,
// mesma família do PlanEntitlement já existente) ---
model PlanPricing {
  id              String   @id @default(cuid())
  plan            Plan     // enum já existe: SOLO | CLINICA | PRO
  interval        String   // "monthly" | "annual" — CONFIRMAR tipo real de Subscription.billingInterval
  stripePriceId   String   @unique
  lookupKey       String   @unique
  unitAmountCents Int
  currency        String   @default("brl")
  active          Boolean  @default(true) // false = price antigo, mantido p/ assinaturas grandfathered
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}
// Só pode existir 1 linha active=true por [plan, interval] — Prisma não
// expressa unique parcial; aplicar via prisma/sql (mesmo padrão do
// enable-rls.sql), numa migration dedicada.
```

**Relações:**
- `AdminUser` 1:N `AdminSession` (cascade) · 1:N `AdminAccount` (cascade) · 1:N `AdminAuditLog` (sem cascade)
- `PlanPricing` referencia o enum `Plan` já existente, **sem FK** com `Subscription` — ligação via `stripePriceId`/`lookupKey` do lado do Stripe
- `PlanPricing` é tabela **nova**, deliberadamente separada de `PlanEntitlement` (já existente): `PlanEntitlement` guarda só capacidades numéricas (`EntitlementValueSchema = number | "unlimited" | null`); preço e IDs do Stripe não cabem nesse contrato
- `TenantEntitlementOverride` (já existente) é reusado sem alteração de schema — só ganha grant de escrita pra role do Admin (D6)

## API

| Endpoint | Auth | Erros |
|---|---|---|
| `listClients()` | sessão Admin | 400, 401, 429 (reservado), 500 |
| `getClientDetail(tenantId)` | sessão Admin | 400, 401, 404, 500 |
| `setEntitlementOverride(input)` | sessão Admin | 400, 401, 404, 422, 500 |
| `getEstimatedApiCost(tenantId, period?)` | sessão Admin | 400, 401, 404, 500 |
| `updatePlanPricing(input)` | sessão Admin | 400, 401, 422, 500, **502** (falha Stripe) |
| `updatePlanEntitlement(input)` | sessão Admin | 400, 401, 422, 500 |

Request/response completos por endpoint: ver `SPEC-admin.json` → `api_spec`. Todas são Server Actions (não REST clássico) — auth via `requireAdminContext()`, nunca confiar no client.

## File Structure

```
apps/admin/
├── app/
│   ├── (auth)/login/{page,layout}.tsx           — US1
│   ├── (admin)/layout.tsx                        — gate requireAdminContext
│   ├── (admin)/page.tsx                          — redirect /clientes
│   ├── (admin)/clientes/page.tsx                 — US2
│   ├── (admin)/clientes/[tenantId]/page.tsx      — US3 + US5 + US6
│   ├── (admin)/planos/page.tsx                   — US7
│   ├── api/auth/[...all]/route.ts                — Better Auth catch-all (instância própria)
│   └── api/health/route.ts
├── lib/
│   ├── env.ts, admin-auth.ts, admin-context.ts
│   ├── business-data-access.ts                   — D5: allowlist, único ponto de leitura
│   ├── admin-audit.ts, stripe-admin.ts           — D8: restricted key
│   └── actions/{clients,entitlements,plans}.ts
├── scripts/
│   ├── create-admin-user.mjs
│   └── check-admin-access.mjs                    — D5/G1: falha o build fora do allowlist
└── package.json, tsconfig.json, next.config.ts, .env.example

packages/contracts/src/admin.ts                    — novo: schemas Zod do Admin
packages/db/prisma/schema.prisma                   — novo: AdminUser/Session/Account/Verification, AdminAuditLog, PlanPricing
packages/db/prisma/sql/grant-admin-write.sql       — D6
packages/db/prisma/sql/plan-pricing-partial-unique.sql
```

---

## Sprint 1 — Fundação executável `risco: baixo` `pré-req: —`
**Coder:** fullstack-developer · **Evaluator:** evaluator (`pnpm --filter admin build`/`lint` verdes, health check) · **Progress:** pending
**Entregável:** app roda local, build verde, `/api/health` responde 200.

- **1.1** `estrutura` — Scaffold do `apps/admin` no turborepo
- **1.2** `build` — Validação de env obrigatória no boot (fail-fast)
- **1.3** `infra` — Health check local

*(steps completos, casos alternativos e acceptance criteria: ver JSON)*

## Sprint 2 — Autenticação do Admin `risco: alto` `pré-req: Sprint 1` `US1`
**Coder:** fullstack-developer · **Evaluator:** evaluator (suíte de auth) + `security-auditor` (audita com `verificar-seguranca`) · **Progress:** pending
**Entregável:** login com 2FA funcional; conta provisionada manualmente.

- **2.1** `auth` — Instância própria do Better Auth (emailAndPassword + twoFactor), tabelas `Admin*`
- **2.2** `frontend` — Telas de login (senha) e segundo fator (TOTP)
- **2.3** `auth` — Provisionamento manual da conta de Admin (sem self-signup)

## Sprint 3 — Camada de acesso a dado e auditoria `risco: alto` `pré-req: Sprint 2` `US4`
**Coder:** backend-developer · **Evaluator:** evaluator (`check-admin-access.mjs` + cobertura de `AdminAuditLog`) + `security-auditor` (diff inteiro) · **Progress:** pending
**Entregável:** `business-data-access.ts` é o único ponto de leitura; toda leitura audita; role própria com grants corretos.

- **3.1** `database` — Módulo único com allowlist explícito
- **3.2** `build` — Script `check-admin-access.mjs` (trava automatizada, G1)
- **3.3** `database` — `AdminAuditLog` + `recordAdminAudit()`
- **3.4** `database` — Role própria no Postgres com grant de escrita (D6)

## Sprint 4 — Lista e detalhe de clientes `risco: médio` `pré-req: Sprint 3` `US2, US3`
**Coder:** fullstack-developer · **Evaluator:** evaluator (roteiro manual) · **Progress:** pending
**Entregável:** lista filtrável por status + detalhe com assinatura/uso/entitlements.

- **4.1** `api_endpoint` — `listClients()`
- **4.2** `frontend` — Tela de lista (US2)
- **4.3** `api_endpoint` — `getClientDetail(tenantId)`
- **4.4** `frontend` — Tela de detalhe (US3)

## Sprint 5 — Exceção de entitlement por tenant `risco: médio` `pré-req: Sprint 4` `US5`
**Coder:** fullstack-developer · **Evaluator:** evaluator · **Progress:** pending
**Entregável:** formulário de override com motivo obrigatório, auditado.

- **5.1** `api_endpoint` — `setEntitlementOverride(input)`
- **5.2** `frontend` — Formulário de edição no detalhe do cliente

## Sprint 6 — Catálogo de planos e sincronização com o Stripe `risco: alto` `pré-req: Sprint 5` `US7`
**Coder:** backend-developer · **Evaluator:** evaluator (roteiro Stripe test) + **`security-auditor` OBRIGATÓRIO** (credencial restricted key + allowlist de escrita) + `qa-tester` (sabotagem: queda do Stripe, edições concorrentes) · **Progress:** pending
**Entregável:** editar preço/capacidades cria Price no Stripe e atualiza o banco atomicamente; assinaturas ativas não migram sozinhas.

- **6.1** `database` — Model `PlanPricing` + migration + unique parcial
- **6.2** `integracao` — Cliente Stripe com restricted key própria (D8)
- **6.3** `api_endpoint` — `updatePlanPricing(input)` — tudo-ou-nada
- **6.4** `api_endpoint` — `updatePlanEntitlement(input)`
- **6.5** `frontend` — Tela de planos, com confirmação explícita antes de mudar preço

## Sprint 7 — Custo estimado de API por cliente `risco: baixo` `pré-req: Sprint 4 (paralelo a 5 e 6)` `US6`
**Coder:** fullstack-developer · **Evaluator:** evaluator (confere cálculo contra a constante do PRD) · **Progress:** pending
**Entregável:** custo estimado visível no detalhe do cliente.

- **7.1** `api_endpoint` — `getEstimatedApiCost(tenantId, period?)`
- **7.2** `frontend` — Exibição no detalhe do cliente

---

## Autocrítica (Passo 5)

- Todo endpoint tem status de erro, incluindo os específicos de negócio (422, 502 no Stripe) — sim.
- Toda feature Must/Should tem caso alternativo — sim.
- Todo sprint tem evaluator definido — sim; Sprints 3 e 6 exigem `/security-review` explicitamente (não só ao final do épico).
- Decisão de negócio implícita? Duas ficaram como nota técnica em vez de pergunta, por serem resolvíveis pelo coder: (1) nome exato do enum de `interval` — confirmar contra o schema real; (2) tabela do plugin `twoFactor` — gerar via `auth:generate`, não inventar.
- Gap **não** resolvido nesta SPEC, de propósito (ver Notas importantes): migração de `apps/web`/`apps/site` pra ler `PLANS` do banco (D9) — não é sprint desta SPEC, fica pra uma SPEC futura.
