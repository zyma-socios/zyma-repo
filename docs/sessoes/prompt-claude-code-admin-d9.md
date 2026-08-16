# Prompt Claude Code — D9: migrar apps/web e apps/site para PlanPricing (banco)

> **Branch:** `feat/d9-plan-pricing-db`
> **Pendência de:** `docs/PRD-ADMIN.md` (D9) · `docs/overnight/RELATORIO-admin.md` ("O QUE NÃO FOI FEITO") · `docs/specs/SEGURANCA-ADMIN.md` (Sprint 6, B1 e a seção de lookup_key staging)
> **Pré-requisito:** `feat/apps-admin` já revisada e mergeada em `main` — `PlanPricing` precisa existir no schema. Se não estiver mergeada, PARE e avise; não implemente D9 em cima de uma branch não integrada.

Leia os quatro documentos referenciados INTEIROS antes de escrever qualquer código. Este prompt não repete o que já está neles — referencia.

---

## 0. Contexto (por que este épico existe e onde ele para)

`PlanPricing` (`packages/db/prisma/schema.prisma`) foi criado no Sprint 6 do épico Admin, mas está **vazio** — nenhuma linha. O Admin (`apps/admin`) já sabe EDITAR preço (`updatePlanPricing`), mas cria Prices no Stripe com um lookup_key **versionado** e deliberadamente SEM `transfer_lookup_key` — o lookup_key **estável** (`zyma_clinica_monthly_brl` etc.) continua no Price ANTIGO. Isso foi decisão explícita de "encenar até o D9" (ver docblock de `createPlanPrice` em `apps/admin/lib/stripe-admin.ts`).

**O que este épico muda:** `apps/web`, `apps/site` e o adapter `packages/core/src/adapters/stripe-payment.ts` passam a resolver preço (cents + Stripe Price id) do banco (`PlanPricing`), não mais da constante `PLANS` em `packages/contracts/src/billing.ts`. A partir daqui, uma edição de preço no Admin passa a valer de verdade — cobra E exibe o preço novo para assinaturas NOVAS. Assinaturas ativas continuam grandfathered no preço antigo (D7 — isso não muda).

**Fora de escopo, não mexer:** `includedDoctors`, `maxDoctors`, `freeSecretaries`, `aiConsultsPerMonth`, `extraDoctorCents` (preço do médico extra). Esses campos JÁ são dinâmicos via `PlanEntitlement`/`entitlements(tenantId)` desde o Épico 21 — não são deste épico. `PlanPricing` não tem uma linha para o Price de "Profissional adicional" (o schema só modela a mensalidade base por [plano, intervalo]); `lookupKeys.extraDoctor` continua hardcoded em `PLANS`. Isso não é bug do D9 — é o formato atual do `PlanPricing`; não crie uma linha nova de schema para isso sem reportar primeiro.

**Decisão do founder para este épico:** `apps/site` (hoje SEM nenhuma dependência de banco) não ganha um client Prisma próprio. Ele lê o preço de uma rota pública cacheada exposta por `apps/web` (ISR/revalidate) — ver D9.3. Isso preserva o site como app "burro" sem acoplamento a Postgres, e uma queda de banco não derruba a home pública.

---

## 1. Pré-requisitos

1. `git checkout main && git pull && git checkout -b feat/d9-plan-pricing-db`.
2. Baseline verde: `pnpm install && pnpm build && pnpm lint && pnpm check-types`. Confirme que `PlanPricing` existe em `packages/db/prisma/schema.prisma` (veio do merge do épico Admin) — se não existir, pare, o pré-requisito acima não foi cumprido.
3. Ordem de leitura: `docs/PRD-ADMIN.md` (seção D9) → `docs/overnight/RELATORIO-admin.md` ("O QUE NÃO FOI FEITO") → `docs/specs/SEGURANCA-ADMIN.md` (Sprint 6 inteiro) → `packages/db/prisma/schema.prisma` (model `PlanPricing`) → `packages/contracts/src/billing.ts` (PLANS, `planFromLookupKey`) → `packages/core/src/adapters/stripe-payment.ts` (adapter inteiro) → `apps/admin/lib/stripe-admin.ts` + `apps/admin/lib/actions/plans.ts` → `apps/web/lib/billing.ts`, `apps/web/lib/entitlements.ts` → `apps/web/components/ajustes/plan-picker.tsx`, `apps/web/app/(app)/ajustes/cobranca/page.tsx` → `apps/site/components/pricing.tsx`, `apps/site/app/planos/page.tsx`, `apps/site/app/page.tsx`.

---

## 2. Sprints (ordem estrita — cada um depende do anterior)

### D9.1 — Backfill do `PlanPricing`
`PlanPricing` está vazio. Antes de qualquer leitura mudar de fonte, backfill as **6 linhas** (SOLO/CLINICA/PRO × month/year) a partir dos Prices ESTÁVEIS que já existem no Stripe (os que `scripts/stripe-setup.mjs` criou, com os `lookupKeys.monthly/annual` de `PLANS`).

- Script one-off (`scripts/` ou dentro de `packages/db`): para cada (plano, intervalo), busca no Stripe o Price ativo pelo lookup_key estável (mesma chamada que `resolvePriceId` já faz hoje), grava em `PlanPricing` com `active:true`. `unitAmountCents` deve bater com o `unit_amount` devolvido pelo Stripe E com `PLANS[plano][intervalo+"Cents"]` — se os três não baterem, PARE e reporte (é sinal de drift entre banco/Stripe/código que precisa de decisão humana, não de um valor "no meio" inventado por você).
- Rode em dev, confirme as 6 linhas manualmente antes de seguir para D9.2. Sem isso, D9.2 quebra todo checkout nesta máquina (o resolver é fail-closed por design — ver seção 3).
- **Coder:** `backend-developer`. **Evaluator:** `evaluator`.

### D9.2 — `packages/core`: resolver de preço injetado no `StripePaymentAdapter`
`packages/core` não tem (e não deve ganhar) dependência de `@repo/db` — é a camada portável/testável do payment port. Em vez de importar Prisma ali, injete o resolvedor via `StripePaymentOptions`, no mesmo espírito de `secretKey`/`webhookSecret`/`portalConfigurationId`:

- Algo como `resolvePlanPrice(plan, interval): Promise<{ stripePriceId: string; lookupKey: string }>` (substitui a busca por lookup_key dentro de `resolvePriceId`) e `resolvePriceRef(stripePriceId): Promise<{ planId: PlanId; interval: BillingInterval } | null>` (substitui `planFromLookupKey` dentro de `classifyItems`).
- `apps/web/lib/billing.ts` (`buildPayment()`) monta os dois resolvers a partir de leituras de `PlanPricing` — é catálogo global sem RLS, leitura direta com `prisma` cru é o padrão certo (mesmo que `prisma.planEntitlement.findMany` em `entitlements.ts`). Cache razoável (ideia equivalente ao `priceCache` que já existe dentro do adapter — preço muda raro, não precisa bater no banco a cada chamada).
- `resolvePriceId`, `createCheckout`, `changePlan` passam a chamar `resolvePlanPrice` em vez de `PLANS[planId].lookupKeys...` + busca no Stripe.
- `classifyItems` passa a chamar `resolvePriceRef`, que **precisa buscar em TODAS as linhas de `PlanPricing` — ativas E inativas — por `stripePriceId`**. Uma assinatura grandfathered num Price antigo (`active:false` depois de uma edição) TEM que continuar classificando certo. Isso é critério de aceite, não detalhe de implementação: teste explicitamente — edite um preço, confirme que uma assinatura simulada que ainda está no Price antigo continua resolvendo para o (plano, intervalo) certo.
- `extraDoctorCents`/`lookupKeys.extraDoctor` continuam vindo de `PLANS` (fora de escopo — seção 0).
- **Coder:** `backend-developer`. **Evaluator:** `evaluator` + `security-auditor` (módulo de billing/Stripe).

### D9.3 — Rota pública cacheada + `apps/site`
- `apps/web` expõe uma rota pública sem auth (ex.: `GET /api/public/plan-pricing`) devolvendo o preço das linhas `active:true` de `PlanPricing`, por plano e intervalo. `revalidate` curto (ex.: 300s) — é catálogo público, sem PII, sem custo de segurança em cachear.
- `apps/site` (`components/pricing.tsx`, `app/planos/page.tsx`, `app/page.tsx`) passa a buscar essa rota (fetch com revalidação) em vez de importar `PLANS` para os campos de PREÇO. `PLAN_ENTITLEMENT_SEED`/entitlements (capacidade — inclusos, teto, IA) continuam vindo de `@repo/contracts` como hoje — só o preço muda de fonte.
- **Fallback obrigatório:** se a rota falhar (web fora do ar), o site cai para os valores hardcoded de `PLANS` para EXIBIÇÃO — nunca pode quebrar a home pública por isso. Logue quando cair no fallback (não precisa ser bloqueante, mas precisa ser visível).
- **Coder:** `fullstack-developer` (mexe em `site` e numa rota nova do `web`). **Evaluator:** `evaluator`.

### D9.4 — `apps/web`: plan-picker e página de cobrança
- `apps/web/components/ajustes/plan-picker.tsx` e `apps/web/app/(app)/ajustes/cobranca/page.tsx` hoje leem `PLANS[planId].monthlyCents/annualCents` direto num client component. Precisam de um Server Component pai que resolve `PlanPricing` (mesma função do D9.2, ou uma leitura direta equivalente) e passa os cents como prop — `plan-picker` vira apresentacional (recebe preço pronto, não importa `PLANS` para isso).
- **Achado, não é escopo do D9:** `planMonthlyCents()` em `apps/web/lib/billing.ts` hoje ignora o `billingInterval` real da assinatura (sempre usa `monthlyCents`) — bug pré-existente, não introduzido aqui. Se a correção for barata dentro deste sprint, aplique; se não for trivial, registre em `docs/BUGS.md` (skill `corrigir-bugs`) e não deixe bloquear o D9 por isso.
- **Coder:** `fullstack-developer`. **Evaluator:** `evaluator`.

### D9.5 — Fecha o ciclo do Sprint 6 (Admin): lookup_key deixa de ser staging
Com o web resolvendo preço por `PlanPricing.stripePriceId` direto (não mais buscando por lookup_key estável no Stripe), o esquema "versionado escondido + estável preso no Price antigo" deixa de ser necessário como mecanismo de correção — ele só existia para não vazar o preço editado antes da hora.

- Revise `apps/admin/lib/stripe-admin.ts` (`createPlanPrice`) e `apps/admin/lib/actions/plans.ts` (`buildPriceKeys`). Não é obrigatório adotar `transfer_lookup_key` — o que muda é que a correção do sistema não depende mais de o lookup_key estável ficar "preso" no Price antigo, porque agora ela vem inteiramente de `PlanPricing.active`. Decida com critério o esquema de lookup_key mais simples de manter daqui pra frente (ex.: manter versionado só por rastreabilidade no dashboard do Stripe é aceitável).
- Atualize os comentários/docblocks que dizem "staging até o D9" — eles descrevem um estado que este sprint encerra; texto desatualizado é pior que nenhum texto.
- Resolva **B1** (`docs/specs/SEGURANCA-ADMIN.md`): reconcilie Prices órfãos (ativos no Stripe sem linha correspondente em `PlanPricing`) antes de considerar o D9 fechado.
- **Coder:** `backend-developer`. **Evaluator:** `evaluator` + `security-auditor` (mesmo módulo financeiro sensível do Sprint 6) + `qa-tester` (reroda os 5 cenários de sabotagem do Sprint 6 — Stripe cai, banco falha pós-Stripe, concorrência, double-submit — agora contra o caminho ATIVO, não mais staged).

---

## 3. Regras que valem no D9 inteiro

- Mesma disciplina do épico Admin: nenhuma tabela clínica, auditoria antes de servir dado onde já se aplica, tudo-ou-nada em qualquer escrita.
- **Fail-closed em preço, sem exceção no caminho de cobrança real:** se `PlanPricing` não tiver uma linha `active` para o (plano, intervalo) que o checkout pede, ERRE (502/500 tratado) — NUNCA caia silenciosamente para `PLANS` hardcoded nesse caminho. Cobrar o valor errado é pior que recusar o checkout. O fallback para `PLANS` do D9.3 vale SÓ para exibição da home pública do site, nunca para o que é de fato cobrado.
- Teste de grandfathering (D9.2) é obrigatório antes de fechar o sprint, com evidência de execução real — não "parece que funciona".
- Commits pequenos por sprint (D9.1 a D9.5). Evaluator (+ security-auditor/qa-tester onde marcado) antes de avançar pro próximo. Duas reprovações seguidas na mesma feature: pare e reporte.

---

## 4. Ao final

Gere `docs/overnight/RELATORIO-d9.md`: DoD por sprint (D9.1–D9.5), os 4 comandos verdes (`lint`, `check-types`, `test`, `build`), o teste de grandfathering documentado com evidência de execução, e confirmação explícita de que a pendência D9 em `docs/PRD-ADMIN.md` e em `docs/overnight/RELATORIO-admin.md` ("O QUE NÃO FOI FEITO") pode ser marcada como resolvida.

`git diff main...feat/d9-plan-pricing-db` — aguarde revisão humana antes de qualquer merge.
