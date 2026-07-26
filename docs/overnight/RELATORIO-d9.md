# Relatório D9 — Migração de `apps/web`/`apps/site` para `PlanPricing` (banco)

> **Branch:** `feat/d9-plan-pricing-db` (5 commits, a partir de `main`/`f5cbdb4`).
> **Roteiro:** `docs/prompt-claude-code-admin-d9.md`.
> **Estado:** implementado e verificado, **LOCAL** — não empurrado pro `origin`.
> Aguarda `git diff main...feat/d9-plan-pricing-db` + revisão humana antes de qualquer merge.
> **Data:** 2026-07-26.

---

## Resumo

A partir do D9, `apps/web`, `apps/site` e o adapter de pagamento resolvem o **preço**
(cents + Stripe Price id) do banco (`PlanPricing`), não mais da constante `PLANS`
(`packages/contracts/src/billing.ts`). Uma edição de preço no Admin passou a **valer de
verdade** — cobra E exibe o preço novo para assinaturas NOVAS. Assinaturas ativas
continuam grandfathered no preço antigo (D7 — inalterado).

**Fora de escopo (inalterado, como o roteiro definiu):** entitlements/capacidade
(`includedDoctors`, `maxDoctors`, `freeSecretaries`, `aiConsultsPerMonth`) seguem
dinâmicos via `PlanEntitlement` (Épico 21); o preço do **médico extra**
(`extraDoctorCents`/`lookupKeys.extraDoctor`) continua em `PLANS` (o `PlanPricing` só
modela a mensalidade base por [plano, intervalo]).

---

## DoD por sprint

### D9.1 — Backfill do `PlanPricing` — ✅ (commit `73ad098`)
- `packages/db/scripts/backfill-plan-pricing.mts`: resolve os 6 Prices estáveis
  (SOLO/CLINICA/PRO × month/year) pelo lookup_key no Stripe e grava em `PlanPricing`
  com `active:true`.
- **Trava anti-drift tripla** (fail-closed): `unit_amount`(Stripe) == `PLANS` == moeda
  `brl`/interval, TODAS as asserções antes de qualquer escrita; escrita atômica em
  `$transaction` como owner (`DIRECT_URL`); idempotente por `stripePriceId`.
- Evidência: 6 linhas, 6 ativas, 0 inativas; valores batendo com contrato e Stripe;
  idempotência confirmada (re-run não duplica). **Evaluator: APROVADO.**

### D9.2 — Resolver de preço injetado no `StripePaymentAdapter` — ✅ (commit `c9afdb0`)
- `packages/core` NÃO ganhou dependência de `@repo/db`. Dois resolvers injetados via
  `StripePaymentOptions` (obrigatórios): `resolvePlanPrice(plan,interval)` (base do
  catálogo ativo, **fail-closed** — throw se não houver linha `active`, nunca cai em
  `PLANS`) e `resolvePriceRef(stripePriceId)` (classifica o item de plano por priceId,
  buscando linhas **ativas E inativas** — grandfathering).
- `createCheckout`/`changePlan` usam `resolvePlanPrice`; `classifyItems`/
  `snapshotFromSubscription` viraram async e usam `resolvePriceRef`. Médico extra segue
  por lookup_key (fora de escopo).
- `apps/web/lib/plan-pricing.ts` monta os resolvers lendo `PlanPricing` cru (catálogo
  global sem RLS), com snapshot de processo TTL 60s.
- Correção de segurança (finding F3): o webhook não sobrescreve `plan`/`billingInterval`
  com `null` num miss transitório do cache.
- **Teste de grandfathering (obrigatório): PASS** — ver seção própria abaixo.
- **Evaluator: APROVADO. Security-auditor: money path fail-closed confirmado, 0 🔴.**

### D9.3 — Rota pública cacheada + `apps/site` — ✅ (commit `e4792da`)
- `apps/web/app/api/public/plan-pricing/route.ts`: `GET` público (`force-static` +
  `revalidate=300`), devolve o preço das linhas `active:true`.
- **Correção crítica:** o matcher do `proxy.ts` (middleware Next 16) não excluía
  `api/public` → a rota respondia `307→/login` (NÃO era pública). Achado no smoke-test
  ao vivo (build/type-check não pegam). Corrigido.
- `apps/site` (sem banco) lê o preço da rota (fetch ISR 300s) em `pricing.tsx`,
  `page.tsx`, `planos/page.tsx`, `json-ld.tsx`. Capacidade segue de `@repo/contracts`.
- **Fallback obrigatório:** falha/incompletude da rota → `PLANS` hardcoded SÓ para
  exibição, com `console.warn`; `getSitePricing` nunca lança.
- Verificado ao vivo: rota `200` com o catálogo; `/planos` renderiza `source:db`
  (sem warn de fallback). **Evaluator: APROVADO 7/7.**

### D9.4 — plan-picker e página de cobrança (`apps/web`) — ✅ (commit `136099f`)
- `plan-picker.tsx` virou apresentacional pro preço: recebe prop `pricing`; não importa
  `PLANS` pro preço nem `@/lib/plan-pricing`/`@repo/db`.
- `cobranca/page.tsx` (único caller) resolve via `getActivePlanPricingMap()`, monta mapa
  completo (`?? PLANS` por intervalo, fallback só de EXIBIÇÃO — cobrança é fail-closed no
  checkout) e passa pro picker; card do plano atual e erro de teto exibem preço do banco.
- Bug pré-existente `planMonthlyCents()` corrigido: respeita `billingInterval`
  (anual → `annualCents/12`). **Evaluator: APROVADO 5/5.**

### D9.5 — Fecha o ciclo do Sprint 6: lookup_key deixa de ser staging + B1 + F1 — ✅ (commit `318f73f`)
- **Reframe (só docblocks, lógica intacta):** `stripe-admin.ts`, `plans.ts`,
  `SEGURANCA-ADMIN.md`. A edição deixou de ser "encenada até o D9" — agora é LIVE.
  Decisão: manter o esquema versionado (rastreabilidade permanente) + estável no Price
  original (é como `createPlanPrice` resolve o Product), **sem `transfer_lookup_key`**.
- **B1 (reconciliação de Prices órfãos):** `packages/db/scripts/reconcile-orphan-prices.mts`
  (report-only). Dev: **0 órfãos**. B1 marcado RESOLVIDO em `SEGURANCA-ADMIN.md`.
- **F1 (finding do security-auditor no D9.2):** migration
  `20260726120000_plan_pricing_revoke_app_write` — `REVOKE INSERT/UPDATE/DELETE ON
  "PlanPricing" FROM zyma_app` (mantém SELECT), espelhando a de entitlements. A tabela
  que decide a cobrança ganhou o muro de banco. Provado: INSERT/UPDATE/DELETE=`false`,
  SELECT=`true`. Guard reutilizável `check-plan-pricing-grants.mts`.
- **Gate: evaluator (5/5) + security-auditor (GO, 0 🔴/🟡, F1 provado) + qa-tester**
  (caminho ativo seguro; concorrência re-testada ao vivo → `P2002`; grandfathering ao
  vivo; 0 órfãos; core suite 21/21).

---

## Teste de grandfathering (obrigatório — com evidência de execução real)

Script: `apps/web/scripts/verify-grandfather-pricing.ts`
(de `apps/web`: `node --env-file=.env.local --import tsx scripts/verify-grandfather-pricing.ts`).

Cenário: uma linha TEMP inativa (Price "antigo") é inserida; os resolvers REAIS
(`apps/web/lib/plan-pricing.ts`) são exercitados contra o banco dev; a linha é removida
no fim (catálogo volta a 6/6/0).

```
[a] inserida linha TEMP inativa: price_TEST_grandfather_solo_m (SOLO/month, active:false)
    count=7 active=6 inactive=1
[b] resolvePriceRef("price_TEST_grandfather_solo_m") = {"planId":"SOLO","interval":"month"}
    OK: classificou o Price inativo como SOLO/month (independe de active).
[c] resolvePlanPrice("SOLO","month") = {"stripePriceId":"price_1TvPub...","lookupKey":"zyma_solo_monthly_brl"}
    OK: devolveu o Price ATIVO real, nunca o temp inativo.
[d] linha TEMP removida (1 linha).  count=6 active=6 inactive=0  → OK
```

Complemento (permanente, CI): `packages/core` — testes de grandfathering por priceId
(ignorando `active`/lookup_key) + fail-closed (`createCheckout`/`changePlan` com resolver
que rejeita → `PaymentError`). Suite verde.

Reforço qa-tester (ao vivo): 2ª linha ativa para o mesmo [plano,intervalo] é **rejeitada**
pelo índice UNIQUE parcial (`P2002`), catálogo intacto 6/6/0.

---

## Os 4 comandos verdes

| Comando | Resultado |
|---|---|
| `pnpm lint` | ✅ 7/7 (guards `check-clinical-access` e `check-admin-access` passaram) |
| `pnpm check-types` | ✅ 8/8 |
| `pnpm test` | ✅ 5/5 (`@repo/core` 438 passando; integração `@repo/db` que exige DB ao vivo segue skipped, comportamento pré-existente) |
| `pnpm build` | ✅ 4/4 (web · admin · site; rota `/api/public/plan-pricing` como `○` Static ISR) |

---

## Pendência D9 — pode ser marcada como RESOLVIDA

- `docs/PRD-ADMIN.md` (linha D9 da tabela de decisões): a frente separada de migrar a
  leitura de preço pro banco está **feita**. Atualizado neste sprint.
- `docs/overnight/RELATORIO-admin.md` ("O QUE NÃO FOI FEITO"): o item D9 está
  **resolvido** — a edição de preço no Admin não é mais encenada. Atualizado neste sprint.

O épico do Admin (`apps/admin`) pode agora ser considerado "100% completo" no que dependia
do D9.

---

## Follow-ups não-bloqueantes (registrados, decisão do founder)

1. **Guard de grants no CI** (security-auditor 🔵): `check-plan-pricing-grants.mts` roda só
   manualmente. É o 2º REVOKE manual causado pelo mesmo gotcha (`ALTER DEFAULT PRIVILEGES`
   concede escrita a `zyma_app` em toda tabela nova). Recomendação: passo de CI que falhe
   se qualquer tabela de catálogo comercial sem RLS ficar gravável por `zyma_app`.
2. **Janela de propagação do cache** (qa-tester 🔵): o resolver do web tem cache de
   processo TTL 60s; após uma edição, checkouts em ≤60s ainda podem usar o preço anterior
   (que era legítimo — fail-closed preservado, nunca valor inventado). Documentar como
   comportamento esperado (hoje só vive num docblock).
3. **Deploy (nota de arquitetura):** a rota `force-static` faz o `web build` precisar de
   `DATABASE_URL` para pré-renderizar o snapshot inicial (comportamento normal de ISR
   force-static). Se preferir desacoplar o build do banco, trocar por `unstable_cache` sem
   `force-static` (1ª request pós-deploy paga a leitura).
4. **Condições de produção herdadas do Sprint 6** (já em `SEGURANCA-ADMIN.md`): restricted
   key least-privilege real do Admin; rerodar `reconcile-orphan-prices.mts` e
   `check-plan-pricing-grants.mts` contra live antes/depois do 1º `migrate deploy`.

---

## Próximo passo

`git diff main...feat/d9-plan-pricing-db` — revisão humana antes de qualquer merge.
Nada foi empurrado pro `origin` (decisão do founder de manter local por ora).
