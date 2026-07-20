# Prompt Claude Code — Épico 2: Billing multi-plano (Solo/Clínica/Pro) + ciclo de vida completo

> Rode na raiz do repo, em branch `feat/billing-planos`, **depois do Épico 1 (equipe)**. Contexto obrigatório: `docs/overnight/02-regras-de-negocio.md` (§1 completo — planos, preços, franquias), `docs/overnight/01-estado-atual.md` (§3), `docs/prompt-claude-code-stripe.md` (o que já foi feito no M3). O billing atual (per-seat único) FUNCIONA — isto é evolução, não reescrita: preserve `PaymentPort`, webhook idempotente e gating.
>
> ⚠️ Se o Zyma não bateu o martelo nas decisões §1.2 de `02-regras-de-negocio.md` (3 planos vs per-seat; trial com/sem cartão), use os defaults de lá (3 planos; cartão exigido) e deixe isso explícito no relatório final.

## Decisões já tomadas (não reabrir)
- Planos/preços/limites: matriz de `02-regras-de-negocio.md` §1.2. Cupom FUNDADOR permanece. Trial 14 dias.
- Sem metered billing na v1: franquia de IA é aplicada **no app** (bloqueio + upsell), não na fatura.
- Médicos extras = 2º subscription item ("Profissional adicional", price por plano) com `quantity` = extras além dos inclusos.
- Preço/limite NUNCA hard-coded em página: fonte única `packages/contracts/src/billing.ts` (`PLANS`).

## Definition of Done
- [ ] `pnpm lint && pnpm check-types && pnpm build` verdes; testes vitest passando (incl. novos).
- [ ] `scripts/stripe-setup.mjs` recriado: 3 Products × prices mensal/anual + prices de "Profissional adicional" + cupom FUNDADOR, tudo por `lookup_key`, idempotente.
- [ ] Checkout com escolha de plano + intervalo; trial 14d; FUNDADOR aplicável.
- [ ] Webhook trata também: `trial_will_end` (e-mail D-3), `invoice.payment_succeeded` (e-mail de recuperação quando vinha de PAST_DUE), `checkout.session.expired` (remove `Subscription INCOMPLETE` órfã sem `stripeSubId`).
- [ ] E-mails de billing via `lib/email.ts`: trial acabando, pagamento falhou, cancelada, recuperada (pt-BR, texto sóbrio).
- [ ] Enforcement de limites: nº de médicos > teto do plano bloqueia convite de MEDICO (Épico 1) com mensagem de upgrade; franquia de IA/mês bloqueia nova consulta IA (MANUAL sempre liberado).
- [ ] `/ajustes/cobranca` mostra: plano atual, uso do mês (consultas IA x/franquia, médicos x/inclusos), seletor de plano (upgrade/downgrade via Checkout ou Portal), status, ciclo.
- [ ] Zero regressão: fluxo atual (assinar → trialing → active; past_due → gating; cancelar → gating; webhook idempotente) continua verde.
- [ ] `SEAT_PRICE_CENTS` órfão removido/absorvido por `PLANS` (estava duplicado em contracts e no script).

## Passo 1 — Contratos e schema
- `packages/contracts/src/billing.ts`: `PlanId = "SOLO"|"CLINICA"|"PRO"`, `PLANS: Record<PlanId, { name, monthlyCents, annualCents, includedDoctors, extraDoctorCents, maxDoctors, freeSecretaries: number|"unlimited", aiConsultsPerMonth: number|"unlimited", lookupKeys: {...} }>` com os valores de §1.2. `PlanIdSchema`. Manter `SubscriptionStatusSchema`/`isSubscriptionActive`.
- Prisma `Subscription`: adicionar `plan PlanId?` (enum novo `Plan`), `billingInterval String?` ("month"|"year"), `extraSeatItemId String?`. Migration + RLS já cobre a tabela.
- Novo model `UsageCounter { id, tenantId, kind String, period String /* "2026-07" */, count Int, @@unique([tenantId, kind, period]) }` + RLS (adicionar em `enable-rls.sql`) — contador de consultas IA.

## Passo 2 — Stripe setup + adapter
- `scripts/stripe-setup.mjs`: idempotente por `lookup_key`; products `zyma_solo|zyma_clinica|zyma_pro` (+ `zyma_extra_doctor_clinica|_pro`); prices BRL mensal/anual conforme `PLANS`; cupom FUNDADOR igual ao atual. Imprimir tabela de lookup_keys ao final.
- Envs: substituir `STRIPE_PRICE_ID` único por resolução via `lookup_key` no boot (cachear) — `stripePriceId()` em `lib/billing.ts` vira `resolvePrices()`. Atualizar `.env.example` + `turbo.json` (remover `STRIPE_PRICE_ID` se ficar sem uso).
- `packages/core/src/adapters/stripe-payment.ts`: `createCheckout` aceita `{planId, interval, doctorCount}` → line_items = [price do plano, ...(extras>0 ? [{price extra, quantity: extras}] : [])]; metadata `tenantId`+`planId`. `snapshotFromSubscription` passa a derivar `plan` + `billingInterval` dos price lookup_keys e a expor `extraSeatItemId`. `syncQuantity` atualiza o item de extras (criar/remover item conforme extras 0↔n).
- Testes do adapter (seguir os vitest existentes de `stripe-payment`): mapeamento plano←price, extras 0/2, snapshot.

## Passo 3 — Webhook + e-mails
- `app/api/webhooks/stripe/route.ts` / `parseWebhook`: adicionar os 3 eventos novos do DoD. `checkout.session.expired`: apagar `Subscription` do tenant somente se `status=INCOMPLETE && stripeSubId=null`. E-mails disparados APÓS commit da transação (best-effort, try/catch com `console.error`), destinatários = membros ADMIN da clínica.
- AuditLog para cada evento novo.

## Passo 4 — Limites no app
- `lib/billing.ts`: `getPlanLimits(tenantId)` (lê `Subscription.plan`; sem plano/dev-aberto → limites infinitos), `getAiUsage(tenantId)` (UsageCounter do período corrente), `incrementAiUsage(tx, tenantId)`.
- Consumo: incrementar em `startConsultationWithConsent`/`chooseCapture` (CELULAR|COMPUTADOR) — **MANUAL não consome**. Checar ANTES de criar: estourou → `{ok:false, error:"franquia_ia_esgotada"}` e a UI (`new-consultation.tsx` / `session-client.tsx`) mostra card de upgrade com link `/ajustes/cobranca`.
- Convite de MEDICO (tela do Épico 1): checar `includedDoctors + extras <= maxDoctors` e orientar upgrade; convite que adiciona médico dentro do teto dispara `syncSeatQuantity` (extras = max(0, médicos − inclusos)).

## Passo 5 — UI Cobrança
- `/ajustes/cobranca`: cards de plano (3 colunas, badge "Recomendado" no Clínica, toggle mensal/anual mostrando economia) quando sem assinatura ativa; com assinatura: plano atual + barras de uso (médicos, IA no mês) + trocar plano + Portal. Estados INCOMPLETE/TRIALING/ACTIVE/PAST_DUE/CANCELED continuam cobertos. Usar componentes `@repo/ui` e tokens do DS (nada de hex).

## Passo 6 — Verificação
- `stripe listen --forward-to localhost:3000/api/webhooks/stripe`. Rodar `scripts/stripe-setup.mjs` em modo teste. Cartões `4242…`/`4000 0000 0000 0341`.
- Cenários: assinar Solo mensal com FUNDADOR → trialing → active · upgrade Solo→Clínica · Clínica com 5 médicos (extras=2) e conferir invoice preview no dashboard Stripe · `payment_failed` → PAST_DUE → gating + e-mail · reenvio de evento → não duplica · abandono de checkout → `expired` limpa órfã · franquia: criar consultas IA até estourar (baixar franquia via env/registro de teste se preciso) → bloqueio + upsell.
- Migração de assinantes existentes do per-seat antigo: NÃO automatizar; listar no relatório final os passos manuais (se houver assinatura ativa no modo antigo, mapear para Clínica mensal equivalente via Portal/support).
- Rodar `pnpm build`. Reportar TODOs.
