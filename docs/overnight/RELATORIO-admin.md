# Relatório — Épico `apps/admin` (painel administrativo da Zyma)

| Campo | Valor |
|---|---|
| Branch | `feat/apps-admin` (34 commits, 64 arquivos, +7732/-18) |
| Fonte | `docs/specs/SPEC-admin.json` (7 sprints) · PRD `docs/PRD-ADMIN.md` |
| Data | 2026-07-25 |
| Status | **7/7 sprints `done`** · aguardando revisão humana (`git diff main...feat/apps-admin`) antes de merge |
| Migrations novas | `admin_auth`, `admin_audit_log`, `plan_pricing` (todas aditivas) |

Executado sprint a sprint pelo ciclo Input → Coder → Evaluator → Progress, com os
agents do dev-pack (`fullstack-developer`/`backend-developer` como coders;
`evaluator` + `security-auditor` + `qa-tester` como revisores). Cada sprint foi
commitado em camadas e verificado com evidência de execução real, não "parece que
funciona". Nada foi mergeado.

## Os 4 verdes (verificação final)

| Comando | Resultado |
|---|---|
| `pnpm lint` | **7 successful, 7 total** (inclui o guard `check-admin-access.mjs` do admin) |
| `pnpm check-types` | **8 successful, 8 total** |
| `pnpm test` | **5 successful, 5 total** (@repo/ui 13 passed; @repo/db 4 passed / 31 skipped — DB tests exigem `RUN_DB_TESTS`, comportamento pré-existente) |
| `pnpm build` | **4 successful, 4 total** (admin/site/web compilam) |

## DoD por sprint

### Sprint 1 — Fundação executável ✅ (evaluator: 6/6 ACs)
- `apps/admin` no turborepo (Next 16.2, TS strict, porta 3002), layout com tokens do DS, `robots:noindex`.
- Env fail-fast no boot (`lib/env.ts` + `instrumentation.register()`), `.env.example`, `turbo.json`.
- Health check `/api/health` → **`200 {ok:true}` verificado por curl** (banco conectado), `no-store`, sem vazar credencial.

### Sprint 2 — Autenticação do Admin ✅ (evaluator + security-auditor)
- Instância Better Auth PRÓPRIA (D1): tabelas `Admin*` (geradas em schema temp e mescladas à mão — decisão do founder), cookie `zyma-admin`, secret próprio, `disableSignUp`, **TOTP obrigatório**, lockout 5/15min.
- Telas login + segundo fator (anti-enumeração, TOTP mantém etapa); script de provisionamento com QR/backup codes; senha nunca logada.
- Runtime provado: login+TOTP→sessão, lockout 6ª=429, CSRF ativo. **Hardening aplicado:** F1 rollback no provisionamento, F2 secret ≥32 (rejeita placeholder/default), F5 minPasswordLength 12.

### Sprint 3 — Camada de acesso a dado + auditoria ✅ (evaluator + security-auditor, 0 🔴)
- `business-data-access.ts` — ÚNICO módulo que toca `@repo/db`; selects explícitos; **ZERO tabela clínica**.
- `admin-context.ts` `requireAdminContext()` com **F1-gate** (reexige `twoFactorEnabled` no servidor, fail-closed).
- `admin-audit.ts` `recordAdminAudit` **fail-closed** (sem auditoria, sem dado — US4); toda leitura audita ANTES de devolver.
- Guard `check-admin-access.mjs` no lint (allowlist de models; barra clínico/desconhecido, SQL cru, import estático/dinâmico/require) — endurecido após auditoria (6 pontos cegos fechados).
- `AdminAuditLog` (migration aditiva, sem RLS, FK sem cascade). Grants D6 escritos como artefatos de produção.

### Sprint 4 — Lista e detalhe de clientes ✅ (evaluator: 4/4 features)
- Grupo `(admin)` gateado por `requireAdminContext`; `listClients`/`getClientDetail` (padrão `AdminActionResult` com `code`).
- Runtime provado com sessão real: filtro por status, estado vazio, "sem assinatura", 404 amigável, e as linhas de `AdminAuditLog` (`client.viewed`/`usage.viewed`/`entitlements.viewed`).

### Sprint 5 — Exceção de entitlement por tenant ✅ (evaluator)
- `writeEntitlementOverride` — 1ª escrita comercial: transação **atômica** (escrita + auditoria na mesma transação, sem log órfão nem escrita silenciosa, G3); rollback provado no 404. Motivo obrigatório (servidor E UI). 400 (forma) / 422 (faixa) / 404. Editor no detalhe atualiza sem reload.

### Sprint 6 — Catálogo de planos + Stripe ✅ (evaluator + security-auditor 0 🔴 + qa-tester)
- `PlanPricing` + migration + **índice unique parcial** (`WHERE active`, só 1 ativo por [plan,interval]). `stripe-admin.ts` com restricted key (D8), `maxNetworkRetries:0`, idempotencyKey determinística.
- `updatePlanPricing` **tudo-ou-nada**: 400→422 (antes do Stripe)→502 (Stripe falha, banco intocado)→500 (banco falha pós-Stripe = Price órfão logado crítico). `updatePlanEntitlement` (422 em max_doctors<included_doctors). Tela de planos com confirmação explícita 2 passos.
- **qa-tester (sabotagem):** Stripe cai→502 banco intocado; banco falha→rollback atômico; concorrência→nunca 2 preços ativos; double-submit→1 Price; staging→lookup_key estável não se move. **Todos falharam seguro.** Y1 aplicado (env recusa chave LIVE / exige `rk_` em prod).

### Sprint 7 — Custo estimado de API por cliente ✅ (evaluator)
- `getEstimatedApiCost` — `UsageCounter.count` (ai_consults) × constante configurável (`ADMIN_AVG_COST_CENTS_PER_CONSULT`, opcional). Ausente → `available:false` ("indisponível", nunca número inventado). null→0 (linha presente), 404. Bloco no detalhe (período atual + anterior, BRL, disclaimer de estimativa D2). **7×85=595 conferido.**

## Decisões do founder tomadas durante a execução

1. **Geração da auth (Sprint 2):** gerar `Admin*` em schema temporário e mesclar à mão (evita o CLII reescrever a auth do web no schema compartilhado).
2. **RLS do Admin (Sprint 3):** role com BYPASSRLS. **Em dev o Admin conecta como `neondb_owner`** (testado: lê `Subscription`/`UsageCounter` cross-tenant; `zyma_app` vê 0). A role escopada `zyma_admin` é condição de produção (SQL pronto em `prisma/sql/`).
3. **Chave Stripe (Sprint 6):** `STRIPE_ADMIN_RESTRICTED_KEY` aponta para a `sk_test_` do web como stand-in em dev (modo TEST). A restricted key least-privilege real é condição de produção.
4. **lookup_key (Sprint 6):** edição de preço **encenada até o D9** (SEM `transfer_lookup_key`) — o web cobra E mostra o preço antigo até migrar a leitura pro banco; sem descasamento mostrado≠cobrado.
5. **Hardening (Sprint 2):** aplicar as correções de auth baratas (F1/F2/F5) no fechamento do sprint.

## Divergências SPEC × código (código real venceu em COMO; texto da SPEC corrigido)

- **`PlanPricing.interval`**: SPEC dizia `"monthly"/"annual"`; o real é **`"month"/"year"`** (BillingInterval do repo/Stripe). Alinhado.
- **`getClientDetail` tenantId**: SPEC dizia "cuid"; o id da organização é do Better Auth (não-cuid). Validado como string; texto do `api_spec` corrigido.
- **`getEstimatedApiCost` constante ausente**: SPEC modelava como 500; a US6 pede estado gracioso — implementado `{available:false}` e o texto do `api_spec` corrigido.
- **`TenantEntitlementOverride`**: as notas diziam "sem RLS"; ela **tem** FORCE RLS (não afeta runtime com owner/bypassrls). Corrigido em `SEGURANCA-ADMIN.md`.
- **`grant-admin-write.sql`**: `AdminAuditLog` recebe só INSERT+SELECT (append-only, US4), mais restritivo que o "INSERT/UPDATE" literal — least-privilege.

## TODOs / condições de produção (registrados em `docs/specs/SEGURANCA-ADMIN.md`)

Nenhum bloqueia o fechamento local (D4). Antes de expor o Admin com dado/dinheiro real:
1. Provisionar a role escopada **`zyma_admin`** (D5/D6) e apontar a `DATABASE_URL` de prod pra ela (`provision-admin-role.sql` + `grant-admin-write.sql`). Só então o AC 3.4 (web negado / admin permitido) é testável de verdade.
2. **Restricted key** Stripe least-privilege real (D8) + a validação de formato Y1 (já no código).
3. **CI roda `pnpm --filter admin lint`** (não só `build`) — o guard é a barreira principal com o owner BYPASSRLS.
4. **Scrub nos logs** de erro do Stripe/DB (Y2) antes de log drain de produção.
5. **Reconciliação de Prices órfãos** (B1) antes do D9.
6. **Suíte de teste permanente** do admin (não há test runner) — portar as invariantes financeiras (índice parcial, rollback atômico, idempotência) para integração/CI.
7. Endurecimentos multi-admin (rate-limit nas escritas B2, capability de edição de preço B3) e o gate de 2FA já cobrem o v1 single-user.

## O QUE NÃO FOI FEITO (de propósito — reler antes de declarar o Admin "100% completo")

> **✅ ATUALIZAÇÃO (26/07/2026): D9 FEITO.** A pendência abaixo foi resolvida na branch
> `feat/d9-plan-pricing-db` (5 sprints, D9.1–D9.5). `apps/web`/`apps/site` e o
> `StripePaymentAdapter` agora resolvem preço do banco (`PlanPricing`); a edição de
> preço no Admin **não é mais encenada** — vale de verdade (cobra e exibe o novo para
> assinaturas novas; ativas seguem grandfathered). Também fechados aqui: B1
> (reconciliação de Prices órfãos — 0 em dev) e F1 (REVOKE de escrita em `PlanPricing`
> para `zyma_app`). Ver `docs/overnight/RELATORIO-d9.md`. O que segue é o texto
> histórico original.

**Migração de `apps/web` e `apps/site` para ler `PLANS`/preço do banco em vez da
constante hardcoded em `packages/contracts/src/billing.ts` (D9).** É uma frente
SEPARADA, para uma sessão futura, DEPOIS deste épico — não é gap de nenhum sprint
aqui. Consequência prática enquanto D9 não for feito: um preço editado no Admin
fica **encenado** (o web continua cobrando e exibindo o preço antigo via lookup_key
estável). **O épico do Admin não fecha como "100% completo" sem o D9 feito ou pelo
menos agendado.** — pendência do PRD §6, registrada aqui de propósito.

## Próximo passo

Revisão humana: `git diff main...feat/apps-admin`. Não faça merge sem revisar.
