# Roteiro — teste do Stripe ponta a ponta (test mode)

> Fecha a pendência nº 1 de `RELATORIO-ONDA-2.md` e o DoD do P1/M3 de `plano-execucao-mvp.md`.
> Escrito contra o código real: `apps/web/app/api/webhooks/stripe/route.ts`, `apps/web/lib/actions/billing.ts`, `apps/web/lib/billing.ts`, `packages/core/src/adapters/stripe-payment.ts`, `packages/contracts/src/billing.ts`.
> Tempo estimado: 40–60 min, a maior parte esperando o Stripe.

---

## 0. Pré-condições (não pule — duas delas fazem o teste falhar em silêncio)

### 0.1 Envs

Em `apps/web/.env.local`:

| Env | Estado esperado agora | O que fazer |
|---|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_...` já presente | nada |
| `STRIPE_WEBHOOK_SECRET` | **vazio** | preencher no passo 0.4 |
| `STRIPE_COUPON_FOUNDER` | `FUNDADOR` (ou ausente = default) | nada |

Não existe env de price: o adapter resolve tudo por `lookup_key` (`resolvePriceId`).

**Área restrita (Sandbox).** O ambiente em uso é a área restrita `acct_1TvJLBChJf339Upb`, e a `sk_test_` do `.env.local` pertence a ela. Sandboxes têm chaves próprias: se em algum momento o Dashboard mostrar "Nenhuma solicitação nos últimos 7 dias" enquanto o app parece funcionar, quase sempre é app e Dashboard apontando para contas diferentes. Confira o trecho do meio da key (`51TvJLBChJf339Upb`) contra o `acct_` da URL.

### 0.2 Objetos no Stripe (idempotente, pode rodar de novo sem medo)

```bash
node scripts/stripe-setup.mjs      # da raiz do repo; lê a key do apps/web/.env.local
```

Cria/confere 3 produtos × price mensal e anual, 2 produtos de "Profissional adicional", o cupom `FUNDADOR` (50% × 3 meses) e o promotion code homônimo. Ao final imprime a tabela `lookup_key → price id`.

**Se pular:** o checkout morre em `PaymentError("Price "zyma_clinica_monthly_brl" não existe no Stripe")` e a tela volta com `?erro=checkout` — mensagem genérica, causa invisível na UI.

### 0.3 Apagar a Subscription fake da org QA ⚠️

A org QA (`qa-overnight@zyma.dev`, tenant `dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5`) recebeu uma `Subscription` ACTIVE falsa no Neon dev para viabilizar o design review. **Enquanto ela existir, o checkout nunca roda**: `startCheckout` chama `isSubscriptionActive(subscription?.status)` e faz `redirect(COBRANCA)` sem passar pelo Stripe (`lib/actions/billing.ts:49`). Você clicaria em "Assinar" e voltaria para a mesma tela, sem erro nenhum.

```sql
-- psql com DIRECT_URL (owner). Confira antes de apagar:
SELECT "tenantId", status, "stripeCustomerId", "stripeSubId", plan
  FROM "Subscription"
 WHERE "tenantId" = 'dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5';
-- esperado: status ACTIVE, stripeCustomerId 'cus_qa_overnight', stripeSubId NULL

DELETE FROM "Subscription"
 WHERE "tenantId" = 'dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5'
   AND "stripeCustomerId" = 'cus_qa_overnight';
```

A org volta a ficar bloqueada — que é exatamente o estado inicial do Teste 1.

### 0.4 Webhook local — duas rotas, escolha uma

⚠️ `pnpm dlx stripe` **não funciona**: o pacote npm `stripe` é o SDK, não a CLI. A CLI é um binário Go, distribuído à parte.

**Opção A — Stripe CLI** (mais simples; o `whsec_` é da sessão, muda a cada `stripe listen`)

Instalação no Windows, sem Scoop/WinGet: baixe `stripe_X.X.X_windows_x86_64.zip` das releases do [stripe/stripe-cli](https://github.com/stripe/stripe-cli), descompacte e ponha o `stripe.exe` no PATH. Se preferir gerenciador: `winget install Stripe.StripeCli` ou `choco install stripe-cli`.

```bash
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

**Opção B — túnel + endpoint no Dashboard** (sem CLI; o `whsec_` é fixo e vem do Dashboard)

1. Suba um túnel para a porta 3000: `ngrok http 3000` ou `cloudflared tunnel --url http://localhost:3000`.
2. Dashboard (na mesma área restrita) → Webhooks → **Adicionar destino** → URL `https://<seu-túnel>/api/webhooks/stripe`, assinando os 8 eventos da seção 9.
3. **Revelar** o signing secret do endpoint e copiar.

A Opção B é mais fiel à produção (endpoint real, retentativas reais) e o segredo não muda a cada sessão. O custo é o túnel de pé. Os segredos das duas opções são **diferentes e não intercambiáveis**: o do Dashboard não valida eventos vindos do `stripe listen`.

Em qualquer uma: cole o `whsec_...` em `STRIPE_WEBHOOK_SECRET` (`apps/web/.env.local`) e **reinicie o `pnpm dev`**. O `StripePaymentAdapter` é singleton de módulo (`lib/billing.ts:39`, `payment ??= new ...`) e o secret é lido na construção: hot reload não pega.

**Checagem rápida:** com o secret ausente ou o server não reiniciado, o endpoint responde `503 {"error":"stripe_not_configured"}` e o terminal do `stripe listen` mostra `[503]` em vez de `[200]`.

### 0.5 Customer Portal em test mode

Stripe Dashboard → Settings → Billing → Customer portal → ativar e salvar (permitindo cancelamento e troca de plano). Sem isso o Teste 6 falha com `?erro=portal`.

---

## 1. Gate bloqueando (estado "sem assinatura")

Login na org QA → abra `/agenda` (ou qualquer rota do grupo `(app)`).

| Esperado | Onde |
|---|---|
| 307 para `/ajustes/cobranca` | `enforceSubscriptionGate`, `lib/billing.ts:57` |
| Alerta "Sua clínica ainda não tem assinatura ativa" | `cobranca/page.tsx:164` |
| `PlanPicker` com CTA "Assinar (14 dias grátis)" | `cobranca/page.tsx:278` |

É o mesmo `NEXT_REDIRECT` que apareceu no design review. Aqui ele é o resultado correto, não o incidente.

---

## 2. Checkout + trial de 14 dias

Clique em **Clínica → mensal** (qualquer plano serve; Clínica exercita o item de médico extra).

**Antes do redirect** — `startCheckout` grava a linha local provisória:

```sql
SELECT status, "priceId", quantity, plan, "billingInterval", "stripeCustomerId"
  FROM "Subscription" WHERE "tenantId" = 'dq9eVGhBh3SsvjaXpHr9wuH4G4274YB5';
-- INCOMPLETE | zyma_clinica_monthly_brl | 1 | CLINICA | month | cus_...
```

O `priceId` aqui é o **lookup_key**, não o price id — provisório, o webhook sobrescreve com o real (`lib/actions/billing.ts:82`, comentado no código). Deve existir também um `AuditLog` com `action = 'checkout.created'`.

**No checkout do Stripe** (deve abrir em pt-BR): cartão `4242 4242 4242 4242`, validade futura qualquer, CVC qualquer, CPF qualquer válido se pedir.

**Depois:**

| Esperado | Verificação |
|---|---|
| Volta para `/ajustes/cobranca?checkout=sucesso` com alerta "Assinatura confirmada" | UI |
| No terminal do `stripe listen`: `checkout.session.completed` e `customer.subscription.created`, ambos `[200]` | CLI (a ordem varia) |
| `status = TRIALING`, `stripeSubId = sub_...`, `plan = CLINICA`, `billingInterval = month`, `priceId = price_...` | SQL |
| `currentPeriodEnd` ≈ hoje + 14 dias | SQL |
| `AuditLog` com `action = 'subscription.updated'` | SQL |
| `/agenda` abre normalmente (gate liberado) | UI |
| Card de status mostra "Período de teste" e "Teste grátis termina em \<data\>" | UI |

### Observação para conferir aqui (possível divergência, não bug confirmado)

`quantity` vai pular de **1 → 3** depois do webhook. Os dois escritores usam semânticas diferentes: `startCheckout` grava `doctorCount` (médicos reais = 1), enquanto `snapshotFromSubscription` grava `includedDoctors + extras` (3 + 0 = 3, `stripe-payment.ts:377`).

Consequência prática: `syncSeatQuantity` compara `countMedicoSeats()` (1) com `subscription.quantity` (3), vê diferença, chama o Stripe (que não faz nada, pois `extras = max(0, 1-3) = 0`) e regrava 1 localmente — até o próximo webhook devolver 3. Oscilação inofensiva no acesso, mas gera `AuditLog subscription.quantity_synced` repetido a cada convite/troca de papel. **Vale decidir qual semântica é a certa** antes do live. Se `quantity` significa "seats cobrados", 3 está certo e quem deveria mudar é o `startCheckout` e a comparação do `syncSeatQuantity`.

---

## 3. Idempotência do webhook

Pegue um `evt_...` do terminal do `stripe listen` e reenvie:

```bash
stripe events resend evt_...
```

| Esperado | Verificação |
|---|---|
| Resposta `200 {"ok":true,"duplicate":true}` | terminal do CLI |
| `SELECT count(*) FROM "StripeEvent"` não muda | SQL |
| Nenhum `AuditLog` novo | SQL |

Cobre o fast path (`route.ts:45`) e, em corrida, o unique de `StripeEvent.id` dentro da transação (`route.ts:90`, P2002 → 200).

---

## 4. Cupom FUNDADOR

Precisa de um checkout novo (a org já é assinante). Ou apague a linha de novo (0.3, ajustando o `stripeCustomerId`) ou use uma segunda org de teste.

No checkout do Stripe: **"Adicionar código promocional"** → `FUNDADOR`.

| Esperado |
|---|
| Desconto de 50% exibido, com validade de 3 meses |
| `allow_promotion_codes: true` já está no adapter (`stripe-payment.ts:142`) — se o campo não aparecer, o promotion code não existe: rode 0.2 |

Atenção ao raciocínio de valor: com trial de 14 dias, a primeira fatura só sai no fim do trial, então o desconto incide sobre as 3 primeiras faturas **reais**, não sobre o período de teste.

---

## 5. Falha de pagamento → PAST_DUE

⚠️ **`stripe trigger invoice.payment_failed` não serve.** O evento sintético do CLI cria uma subscription própria, sem `metadata.tenantId` — o handler cai em `if (!event.tenantId || !event.subscription)` e responde `200 {"ok":true,"ignored":true}` (`route.ts:78`). Você vê 200 no terminal e conclui que passou, sem nada ter acontecido no banco.

O caminho real, sobre a subscription criada no Teste 2:

1. Stripe Dashboard (test mode) → Customers → a subscription → trocar o cartão para `4000 0000 0000 0341` (aceita anexar, falha na cobrança).
2. Encerrar o trial agora: Dashboard → subscription → **Advance to end of trial**, ou usar um Test Clock se quiser controlar as tentativas.

| Esperado | Verificação |
|---|---|
| Evento `invoice.payment_failed` com `[200]` | CLI |
| `status = PAST_DUE` | SQL |
| E-mail `payment_failed` disparado | log do Resend / console |
| `/agenda` volta a redirecionar para cobrança | UI |
| Alerta "Pagamento pendente" + botão "Gerenciar assinatura" (não o PlanPicker) | `cobranca/page.tsx:195` — PAST_DUE mantém o plano, regularização é no portal |

Recuperação: pagar a fatura pendente no portal → `invoice.payment_succeeded` com status anterior `PAST_DUE` dispara o e-mail `payment_recovered` (`route.ts:156`).

---

## 6. Cancelamento pelo Customer Portal

Em `/ajustes/cobranca` → **Gerenciar assinatura** → portal → cancelar imediatamente.

| Esperado | Verificação |
|---|---|
| `AuditLog action = 'billing.portal_opened'` ao abrir | SQL |
| Evento `customer.subscription.deleted` com `[200]` | CLI |
| `status = CANCELED` | SQL |
| E-mail `subscription_canceled` | log |
| Gate bloqueia de novo; alerta "Assinatura cancelada" e CTA "Reativar neste plano" | UI |

Se cancelar "ao fim do período", o evento é `customer.subscription.updated` e o status local **continua ACTIVE até a virada** — comportamento correto (o cliente pagou o ciclo).

---

## 7. Checkout abandonado (opcional)

O `checkout.session.expired` real só chega ~24h depois. Para não esperar, expire a sessão pela API:

```bash
stripe checkout sessions expire cs_test_...
# equivalente à API: POST /v1/checkout/sessions/{id}/expire
```

| Esperado | Verificação |
|---|---|
| A linha `Subscription` órfã em `INCOMPLETE` com `stripeSubId IS NULL` some | SQL |
| `AuditLog action = 'checkout.expired'` com `removedIncomplete: 1` | SQL |

O handler só apaga linhas INCOMPLETE órfãs — se o webhook de conclusão já promoveu a assinatura, ele não toca (`route.ts:55`).

---

## 8. Depois do teste

- A org QA fica com uma assinatura **real** em test mode. Não recrie a linha fake: ela existia só porque não havia assinatura nenhuma.
- Se quiser voltar a testar o estado bloqueado, cancele pelo portal (Teste 6) em vez de mexer no banco.
- Deixe registrado no `RELATORIO-ONDA-2.md` qual foi a decisão sobre a semântica de `quantity` (seção 2).

---

## 9. Antes de virar a chave para live mode

- [ ] `STRIPE_SECRET_KEY=sk_live_... node scripts/stripe-setup.mjs` (cria os mesmos objetos na conta live; os lookup_keys são os mesmos, o código não muda)
- [ ] Endpoint de webhook no Dashboard live → `https://dashboard.zymamed.com.br/api/webhooks/stripe`, assinando exatamente os 8 eventos tratados (`HANDLED_EVENTS`, `stripe-payment.ts:28`):
      `checkout.session.completed`, `checkout.session.expired`,
      `customer.subscription.created`, `customer.subscription.updated`,
      `customer.subscription.deleted`, `customer.subscription.trial_will_end`,
      `invoice.payment_failed`, `invoice.payment_succeeded`
- [ ] `STRIPE_WEBHOOK_SECRET` de produção (o `whsec_` do endpoint criado acima, não o do CLI)
- [ ] Customer Portal configurado **também** em live mode
- [ ] `NEXT_PUBLIC_APP_URL=https://dashboard.zymamed.com.br` (entra nas `success_url`/`cancel_url`/`return_url`)
- [ ] Conferir que a conta live tem os dados fiscais e o método de payout preenchidos
