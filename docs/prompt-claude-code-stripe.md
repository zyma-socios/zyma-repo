# Prompt Claude Code — M3: Stripe (cobrança recorrente + onboarding self-service pagante)

> Rode na raiz do repo. Contexto: `docs/plano-execucao-mvp.md` (P1), `docs/arquitetura-mvp.md` (§10 billing, ports), `docs/design-system-app.md` (tokens). **Marco M3 — vence 15/07.** Escopo enxuto de propósito: não invente telas além do especificado.
>
> ⚠️ **Pré-requisito (P0):** o `DATABASE_URL` de runtime já deve estar na role `zyma_app` (sem BYPASSRLS). Se ainda estiver no `neondb_owner`, avise antes de começar.

## Decisões já tomadas (não reabrir)
- Preço: **R$ 249 por médico/mês** (por seat; `quantity` = nº de usuários com role **MEDICO** ativos na clínica).
- **Trial: 14 dias** (cartão exigido no checkout → `trialing` → `active`).
- **Cupom FUNDADOR**: 50% de desconto por 3 meses (`percent_off=50`, `duration=repeating`, `duration_in_months=3`) — foi prometido na lista de espera, precisa existir.
- Gestão de assinatura via **Stripe Customer Portal** (não construir telas de cartão/cancelamento).

## Definition of Done
- [ ] `pnpm build` / lint / check-types verdes.
- [ ] Assinatura recorrente funcionando: Checkout → `trialing` → acesso liberado.
- [ ] **Webhook idempotente** (`event.id` persistido; reprocessar não duplica) atualizando `Subscription`.
- [ ] **Gating**: status ∉ {`TRIALING`,`ACTIVE`} bloqueia o app (exceto Ajustes→Cobrança e logout).
- [ ] Cupom FUNDADOR aplicável no checkout.
- [ ] Seção **Cobrança** em Ajustes: plano, status, próximo ciclo, nº de médicos, botão **Gerenciar** (Customer Portal).
- [ ] `quantity` reflete o nº de médicos (ver "Se apertar o prazo").
- [ ] Envs declaradas no `turbo.json` (`globalPassThroughEnv`) — o lint `turbo/no-undeclared-env-vars` exige.
- [ ] Testado com **Stripe CLI** (`stripe listen`) + cartões de teste: trial→active, `payment_failed`→`past_due`→gating, cancelamento→gating.

## Passo 1 — Schema & config
- `Subscription { id, tenantId @unique, stripeCustomerId, stripeSubId?, status (TRIALING|ACTIVE|PAST_DUE|CANCELED), priceId, quantity, currentPeriodEnd? }` (tenant-scoped, RLS) + `StripeEvent { id @id, processedAt }` (idempotência). Migration + `db push` + RLS.
- Envs: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `STRIPE_COUPON_FOUNDER`, `NEXT_PUBLIC_APP_URL`. `.env.example` + `turbo.json`.
- **PaymentPort** em `@repo/core` (adapter Stripe): `createCheckout`, `createPortalSession`, `parseWebhook`, `syncQuantity`.

## Passo 2 — Checkout
- Server action/route `createCheckout(tenantId)`: cria/reusa `stripeCustomerId` da clínica; `mode=subscription`; `line_items=[{price: STRIPE_PRICE_ID, quantity: nºMedicos}]`; `subscription_data.trial_period_days=14`; `allow_promotion_codes=true` (ou aplicar `STRIPE_COUPON_FOUNDER` direto); `success_url`/`cancel_url` → Ajustes→Cobrança. Metadata: `tenantId`.
- Onboarding self-service: após criar a clínica, oferecer o checkout (não bloquear a criação da conta).

## Passo 3 — Webhook
- `POST /api/webhooks/stripe` (runtime node, **raw body**, verificar assinatura). Idempotência: se `StripeEvent.id` existe → 200 e sai.
- Eventos: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.payment_failed`. Mapear para `Subscription.status`/`currentPeriodEnd`/`quantity`. `AuditLog` em cada mudança.

## Passo 4 — Gating
- Guard no layout do app (server): carrega `Subscription` do tenant; se status ∉ {TRIALING, ACTIVE} → redireciona pra `/ajustes/cobranca` com um `Alert` explicando (sem "Error:"). Liberar: `/ajustes/cobranca`, `/onboarding`, logout, rotas públicas (`/p/[token]`, `/privacidade`, webhook).

## Passo 5 — Ajustes → Cobrança
- Página: plano (R$ 249/médico/mês), **status** (badge, cores do DS), **trial termina em / próximo ciclo**, nº de médicos, botão **Gerenciar** → `createPortalSession` → Customer Portal. Só **ADMIN** (checagem no server).

## Passo 6 — Seats
- `syncQuantity(tenantId)`: recalcula nº de MEDICO ativos e faz `subscriptions.update` (proration padrão). Chamar ao convidar/remover/trocar papel.
- **Se apertar o prazo:** definir `quantity` no checkout e deixar o `syncQuantity` como fast-follow — mas registre um TODO explícito.

## Passo 7 — Verificação
`stripe listen --forward-to localhost:3000/api/webhooks/stripe`; cartão `4242…` (sucesso) e `4000 0000 0000 0341` (falha). Testar: checkout com cupom → `trialing` → acesso; forçar `payment_failed` → `past_due` → gating; cancelar no portal → gating; reenviar o mesmo evento → **não duplica**. Rodar `pnpm build`. Reportar o que ficou como TODO.
