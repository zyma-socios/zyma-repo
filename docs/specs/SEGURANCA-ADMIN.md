# Registro de segurança — épico `apps/admin`

> Achados das auditorias de segurança por sprint (agente `security-auditor` +
> skill `verificar-seguranca`). Rastreia o que foi corrigido e o que fica como
> **condição de produção** (o Admin roda só local nesta fase — D4). Reler este
> arquivo antes de expor o Admin a qualquer domínio público.

## Sprint 2 — Autenticação do Admin (auditado 2026-07-25)

Veredito da auditoria: **nada 🔴 bloqueia o fechamento local (D4)**. Isolamento
D1 real, CSRF/origin ativos, anti-enumeração e session-fixation OK.

| # | Sev | Achado | Status |
|---|-----|--------|--------|
| **F1** | 🟡→🔴 prod | Provisionamento não-atômico deixava conta **sem 2FA** se `enableTwoFactor` falhasse, e a trava de duplicidade impedia reconsertar. Além disso **nada no servidor reexige `twoFactorEnabled`** na sessão — uma conta sem 2FA logaria com senha só. | **Parcial.** Rollback no script `create-admin-user.mjs` **APLICADO** (Sprint 2). **Gate faltando** → ver "Condição para Sprint 3". |
| **F2** | 🟡→🔴 prod | `ADMIN_BETTER_AUTH_SECRET` só validado `min(1)`; better-auth 1.6.20 tem `DEFAULT_SECRET = "better-auth-secret-12345678901234567890"` de fallback silencioso; placeholder de 47 chars passava. | **CORRIGIDO** (Sprint 2): `env.ts` exige `min(32)` + rejeita o placeholder do `.env.example` e o DEFAULT_SECRET. |
| **F3** | 🟡→🔴 prod | Sem headers de segurança no `next.config.ts` — form de senha+TOTP embutível em iframe (clickjacking), sem HSTS/nosniff. `apps/web` tem a mesma lacuna. | **DIFERIDO** → condição de produção. Correção pronta no relatório da auditoria (`headers()` com `X-Frame-Options: DENY`, `CSP frame-ancestors 'none'`, `nosniff`, HSTS em prod). |
| **F4** | 🔵 | `/two-factor/disable` exposto pelo catch-all: Admin autenticado (ou sessão sequestrada + senha) remove o próprio 2FA. | **DIFERIDO** — coberto pelo gate do F1 (reexigir 2FA) no Sprint 3; considerar não expor `disable`. |
| **F5** | 🔵 | `minPasswordLength` não setado (default 8 do better-auth); os 12 chars só valiam no script, não em `/change-password` etc. | **CORRIGIDO** (Sprint 2): `admin-auth.ts` com `minPasswordLength: 12`, `maxPasswordLength: 128`. |
| **F6** | 🔵→🟡 se multi-instância | Lockout em memória, por IP+path, não por-conta: zera no restart, dilui atacante multi-IP, pode travar Admins atrás de NAT. | **DIFERIDO** → produção: `rateLimit.storage: "database"` + regra apertando `/two-factor/verify-totp`. |

### Condição para o Sprint 3 (gate de acesso)
`requireAdminContext()` **deve** rejeitar sessão cujo usuário não tenha
`twoFactorEnabled === true` — senão o caminho "conta sem 2FA" (F1/F4) vira
bypass real do segundo fator. Registrar como critério de DoD do Sprint 3.

### Condições para produção (antes de expor o Admin — reler antes de D4→deploy)
- **F1-gate** (acima) aplicado.
- **F3** — headers de segurança no `apps/admin` (e idealmente no `apps/web`).
- **F6** — rate limit em store compartilhado/persistente.
- Revisar endpoints do catch-all do better-auth que ficam abertos por padrão
  e não são usados pelo Admin (`/two-factor/disable`, listagem de sessões etc.).

## Sprint 3 — Camada de acesso a dado + auditoria (implementado 2026-07-25)

Entregue: `lib/business-data-access.ts` (módulo único, allowlist),
`lib/admin-context.ts` (`requireAdminContext`), `lib/admin-audit.ts`
(`recordAdminAudit`, fail-closed), `AdminAuditLog` (migration aditiva, sem RLS),
`scripts/check-admin-access.mjs` (guard G1 no `lint`).

- **F1-gate APLICADO.** `requireAdminContext()` reexige `twoFactorEnabled === true`
  no servidor, fail-closed (`if (!has2FA) redirect("/login")`) — fecha o
  caminho "conta sem 2FA" (F1/F4). Sai da lista de condições de DoD do Sprint 3.
- **Auditoria fail-closed.** Toda leitura de `business-data-access.ts` chama
  `recordAdminAudit` ANTES de devolver o dado; se a gravação falhar, o erro sobe
  e nada é servido (US4).
- **G1 automatizado.** `@repo/db` só em `business-data-access.ts` (+ exceções
  registradas com motivo); qualquer referência a tabela clínica falha o build.

### Hardening do guard `check-admin-access.mjs` (auditoria do Sprint 3)
6 pontos cegos fechados (nenhum vazava, mas o guard é a barreira principal em
dev — owner com BYPASSRLS — e o Sprint 4 lê dado real):
1. **Detecção clínica por ALLOWLIST de models**, não blacklist. Qualquer
   `prisma.<model>` fora de `MODELS_PERMITIDOS` (negócio + auth do Admin) falha —
   clínico (`Patient`, `Consent`, `Appointment`, `WhatsAppThread`, `PatientStage`…)
   ou desconhecido. Uma tabela PHI **nova nasce barrada**, sem depender de lista
   de proibidos. Fecha também o vetor de re-alias/tabela renomeada.
2. **SQL cru** (`$queryRaw`/`$executeRaw`(+`Unsafe`)) barrado em todo o Admin —
   escapa da análise estática (o SQL vive numa template string). Única exceção: o
   `SELECT 1` do health check.
3. **Escopo ampliado** para os `*.ts` soltos na raiz de `apps/admin`
   (`instrumentation.ts`, `next.config.ts`, futuro `middleware.ts`).
4. **Import de `@repo/db`** cobre `require("@repo/db")` e `import("@repo/db")`
   dinâmico, além de `from`.
5. **`import type … from "@repo/db"`** isento (tipo é apagado em compile).
6. **CONDIÇÃO DE CI:** o guard roda no `lint`, **não** no `build`. O pipeline de
   produção **precisa** rodar `pnpm --filter admin lint` (não só `build`), senão
   a barreira principal não é exercida no CI.

Teste deliberado (rodado): rogue de negócio fora do helper, rogue clínico
(`prisma.appointment`), `$queryRaw "Patient"`, `require`/`import()` dinâmico e
rogue na raiz → todos falham apontando arquivo:linha; `import type` NÃO falha;
remover tudo → verde.

### Condição de produção NOVA — troca de role de banco (D5/D6)
Em dev o Admin conecta como **`neondb_owner`** (BYPASSRLS) — decisão do founder.
Antes de expor o Admin a produção, **provisionar a role escopada `zyma_admin`**
(least-privilege) e apontar a `DATABASE_URL` de produção para ela:
1. `packages/db/prisma/sql/provision-admin-role.sql` — cria `zyma_admin` com
   LOGIN + senha + **BYPASSRLS** (necessário: lê `Subscription`/`UsageCounter`/
   `TenantEntitlementOverride`, que têm FORCE RLS, cross-tenant).
2. `packages/db/prisma/sql/grant-admin-write.sql` — GRANT **SELECT** só no
   allowlist de negócio (sem tabela clínica → o banco NEGA leitura clínica mesmo
   que o código tente, 2ª parede atrás do guard); **INSERT/UPDATE** em
   `PlanEntitlement`/`TenantEntitlementOverride`/`PlanPricing`; **INSERT+SELECT**
   (append-only) em `AdminAuditLog`; DML completo nas tabelas `Admin*` de auth.
   Sem `ALTER DEFAULT PRIVILEGES` (tabela nova não nasce acessível).
- Só então o **AC 3.4** é testável de verdade (web INSERT em `PlanEntitlement` →
  permission denied; `zyma_admin` INSERT → sucesso). Enquanto o Admin usar o
  owner, esse teste de grants fica pendente como condição de produção.
- **Correção de doc pendente:** `TenantEntitlementOverride` **tem** FORCE RLS
  (migration `20260721184213_entitlements`), ao contrário do que o prompt/notas
  classificaram ("sem RLS"). Não afeta o runtime (owner/`zyma_admin` têm
  BYPASSRLS), mas a categorização deve ser corrigida onde aparecer.

## Sprint 6 — Catálogo de planos + Stripe (US7) — o ponto de maior risco financeiro

O Admin passa a ter **escrita ao vivo em billing** (cria Price no Stripe). Toda
essa escrita é isolada em `lib/stripe-admin.ts` (o único ponto que fala com o
Stripe) e orquestrada por `lib/actions/plans.ts`, com o banco tocado só por
`business-data-access.ts` — as três fronteiras que o guard e a arquitetura já
sustentam. Auditoria: `plan.price_changed`/`plan.entitlement_changed`, atômicas
com a mutação (mesma transação). Assinaturas ativas **não** são migradas (D7).

### Decisão: edição de preço é ENCENADA até o D9 — SEM `transfer_lookup_key`

Decisão do founder: a edição de preço no Admin **não tem efeito voltado ao
cliente** até o web/site migrarem a leitura para o banco (D9). Por isso o Price
novo recebe um **lookup_key VERSIONADO** (`<estável>_v_<digest>`, derivado do
mesmo material da idempotencyKey), e o lookup_key **ESTÁVEL** (`zyma_clinica_
monthly_brl` etc.) **FICA no Price antigo** — que continua ativo. O web resolve o
checkout pelo estável, então **cobra E exibe o preço antigo até o D9** (sem o
descasamento "mostrado ≠ cobrado" que um `transfer_lookup_key` criaria). Só o
Admin/`PlanPricing` conhece o versionado; o web só passa a usar o priceId novo
quando o D9 trocar a leitura para o banco. Reforça (não muda) a pendência D9.

### Condição de produção NOVA — Stripe restricted key least-privilege (D8)

Em dev a `STRIPE_ADMIN_RESTRICTED_KEY` aponta, **por decisão do founder**, para a
**`sk_test_` completa do web** como stand-in (modo TEST sempre). Isso é o
equivalente Stripe da role de banco: **owner em dev → escopo mínimo em prod**.

**Antes de expor o Admin a produção** (ou de dar a ele qualquer chave `live`):
1. Criar no dashboard do Stripe uma **restricted key** com permissão de escrita
   **só** em `Prices`, `Products` e `Subscription Schedules` — nada de Customers,
   Charges, Payouts, webhooks, refunds. É o least-privilege que o D8 exige.
2. Apontar `STRIPE_ADMIN_RESTRICTED_KEY` de produção para essa chave. O código já
   lê **essa env** (nunca a `STRIPE_SECRET_KEY` do web) — a troca é só de valor.
3. Enquanto a chave for a `sk_test_` completa, o **AC "key sem a permissão certa
   → erro claro, não crash" (Feature 6.2)** fica como condição de produção
   testável (uma restricted key real recusaria `prices.create` com um erro
   tipado, que a action já traduz em 502).

### Decisões de segurança embutidas no código (auditáveis)

- **`maxNetworkRetries: 0`** no cliente Stripe: criar Price NÃO é idempotente por
  natureza (cada POST gera um Price novo). Retry automático após timeout poderia
  duplicar cobrança. A idempotência é **explícita**, via `idempotencyKey`
  determinística (sha256 de `plan:interval:valor:requestId`, **sem** `Date.now`) —
  reenvio da mesma operação devolve o mesmo Price; `timeout` explícito (20s).
- **Tudo-ou-nada** (Feature 6.3): ordem estrita 422 (faixa, antes do Stripe) →
  502 (Stripe falhou, **banco intocado**) → 500 (banco falhou **depois** do
  Stripe → Price órfão logado como **inconsistência crítica** para reconciliação
  manual, nunca silencioso). Stack trace nunca vaza ao cliente.
- **Índice UNIQUE PARCIAL** (`PlanPricing(plan, interval) WHERE active`) é a
  fronteira de banco contra duas edições concorrentes deixarem dois Prices
  "vigentes": a 2ª gravação viola o índice e cai no caminho 500 (com o órfão
  logado), em vez de dois preços ativos em silêncio.
- **Sem PHI, como sempre:** `PlanPricing` é catálogo global (sem `tenantId`), na
  allowlist do guard (`planPricing`); nenhuma tabela clínica é tocada.
