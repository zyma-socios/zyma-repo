# Plano de execução — MVP Zyma (13/07/2026 → go-live)

> Marcos: **M3 (monetização) vence 15/07** · Sprint 4 = buffer + go-live. Owners: **Yan** (infra/arquitetura/Stripe), **JV** (workers/integrações), **Dudu** (legal/comercial).

---

## P0 — Segurança (HOJE, ~meio dia) · Yan · **bloqueia tudo**
A credencial `neondb_owner` vazou e essa role **bypassa RLS** → o isolamento entre clínicas está desligado na prática.

1. **Rotacionar** a credencial do `neondb_owner` no Neon (revogar a antiga).
2. Aplicar `provision-app-role.sql` → role **`zyma_app` sem BYPASSRLS**.
3. `DATABASE_URL` (runtime, host **-pooler**) → `zyma_app`. `DIRECT_URL` (owner) fica **só** para Prisma CLI/migrations.
4. **Teste automatizado de isolamento**: 2 tenants, query cruzada tem que voltar vazia.
5. **Auditar e rotacionar todo segredo exposto** na sessão do JV (Deepgram, Gemini, QStash, Resend, AWS).

**DoD:** RLS forçado com role não-owner · teste de isolamento verde · credenciais antigas revogadas.
*Não é incidente LGPD reportável (só dado de teste), mas vira um se entrar paciente real antes disso.*

---

## P1 — M3: Stripe (até 15/07) · Yan · **prioridade do marco**
Escopo **mínimo do marco** (não inventar além):
- Produto/price recorrente: **R$ 249 por médico/mês** (quantity = nº de usuários MEDICO ativos).
- Checkout + `stripeCustomerId` por clínica.
- **Webhook idempotente** (registrar `event.id` processado) → atualiza `Subscription.status`.
- **Gating**: bloqueia o app (exceto billing) se status ∉ {TRIALING, ACTIVE}.
- Link "Assinar / Gerenciar" via **Customer Portal** do Stripe (economiza telas).
- **Trial de 14 dias** (cartão exigido no checkout: trialing → active).
- **Cupom FUNDADOR 50% por 3 meses** — já prometido na lista de espera → criar o coupon no Stripe (`percent_off=50`, `duration=repeating`, `duration_in_months=3`).

**DoD:** assinar → acesso liberado · cancelar/past_due → gating · webhook idempotente testado · cupom aplicável.

---

## P1b — Ajustes mínimo (fecha o RBAC) · Yan/JV
- Dados da clínica.
- **Usuários**: convidar secretária (o `sendInvitationEmail` já existe), trocar papel, remover.
- Seção **Cobrança** (link pro Customer Portal).
**DoD:** convite ponta a ponta · troca de papel com checagem **no server** · RBAC fechado.
*Se apertar o prazo, este é o item a enxugar (só convite + cobrança).*

---

## P2 — Credenciais reais (destrava o scribe) · Yan/JV
`DEEPGRAM_API_KEY` (role **Member+**) · créditos Anthropic **ou** `LLM_ADAPTER=gemini` + `GEMINI_API_KEYS` · `QSTASH_TOKEN` + signing keys + `WORKER_URL` · AWS keys (S3).
**DoD:** pipeline real ponta a ponta (áudio → rascunho) fora do stub, com áudio deletado do S3.

## P2b — Deepgram streaming no recorder · JV
Plugar o token efêmero + streaming ao vivo no gravador (hoje batch/placeholder) → habilita o "espiar" da transcrição.

---

## P3 — Bloqueadores de go-live · Dudu + Yan
1. **Texto jurídico real** em `lib/legal.ts` + **bump da versão do termo** (hoje é placeholder). **Bloqueia go-live** — consentimento com texto placeholder não sustenta a base legal. → cobrar do Dudu **agora**.
2. Limpeza dos dados de teste do JV no Neon (handoff §8).
3. **Teste manual com mic e celular reais** (headless não cobre).

---

## P4 — Site institucional (home, planos) · Yan
Necessário pro funil **self-service pagante**: home + **planos/preços (R$ 249/médico/mês, 14 dias grátis)** + CTA assinar → signup. **Decidido: novo app no monorepo (`apps/site`)**, compartilhando tokens/componentes com o app.
*(Também aqui: "Documentos" como área própria — desejável, não bloqueia.)*

---

## P5 — Sprint 4: buffer + go-live · todos
Sem feature nova. Observabilidade (Sentry + logs), caça-bugs, checklist de go-live, **soft launch com 2-3 design partners**.

---

## Pós-MVP (ordem de ROI)
1. **ICP-Brasil (assinatura em nuvem)** — fast-follow; validade jurídica (ver `analise-icp-esus-rnds.md`).
2. Lembretes WhatsApp (anti no-show).
3. Templates por especialidade · Dashboard · Financeiro.
4. Portal do paciente · RNDS/FHIR.

## Riscos
- **M3 em 2 dias + P0 no meio** → apertado. Mitigação: P0 primeiro (é curto), Ajustes no mínimo, buffer da Sprint 4 absorve.
- **Texto jurídico depende do Dudu** → risco de bloquear o go-live. Cobrar hoje.
- **Sem credenciais reais o scribe não é validável** → destravar esta semana.
- Cupom prometido na landing sem existir no Stripe → promessa quebrada no lançamento.

## Decisões travadas (13/07)
- Stripe: **R$ 249/médico/mês** · **trial 14 dias** · cupom **FUNDADOR** 50% por 3 meses.
- Site institucional: **novo app no monorepo (`apps/site`)**.

## Decisão ainda aberta
- Data-alvo de **go-live** (Sprint 4).
