# Prompt Claude Code — apps/admin (painel administrativo da Zyma)

> **Branch:** `feat/apps-admin`
> **Fonte canônica:** `docs/specs/SPEC-admin.json` (o SPEC.md é só espelho de leitura — se os dois divergirem, o `.json` vence)
> **Porquê:** `docs/PRD-ADMIN.md`
> **Regra dura que atravessa o épico inteiro:** `docs/REGRA-ACESSO-DADO-CLINICO.md` (seção "O caso do Admin")

Leia os quatro documentos acima INTEIROS antes de escrever qualquer código. Não resuma por cima — a SPEC tem os Server Actions, o schema Prisma e os `acceptance_criteria` completos; não rederive isso da memória.

---

## 0. Pré-requisitos (rodar antes de tudo)

1. **Agents do dev-pack.** Confirme `.claude/agents/` tem os 15 arquivos (`fullstack-developer.md`, `backend-developer.md`, `evaluator.md`, `security-auditor.md`, `qa-tester.md`, etc.). Se faltar algum, copie de `dev-pack/agents/*.md` (mesma máquina, repo irmão) para `.claude/agents/` antes de continuar — sem isso você não consegue invocar o subagente certo por sprint.
2. `git checkout main && git pull && git checkout -b feat/apps-admin`
3. Baseline verde antes de tocar em código: `pnpm install && pnpm build && pnpm lint && pnpm check-types`. Se algo já estiver quebrado no `main`, pare e reporte — não é problema deste épico.
4. Ordem de leitura de contexto (skill `contexto-projeto`): `docs/PRD-ADMIN.md` → `docs/specs/SPEC-admin.json` → `docs/REGRA-ACESSO-DADO-CLINICO.md` → `apps/web/lib/clinical-access.ts` e `apps/web/lib/app-context.ts` (padrão a espelhar) → `packages/db/prisma/schema.prisma` (nomes reais de model/enum antes de escrever o novo) → `packages/contracts/src/billing.ts` (o `PLANS` hardcoded que o épico não migra ainda, D9) → `docs/overnight/00-LEIA-PRIMEIRO.md` (convenção de relatório final).

---

## 1. Como rodar cada sprint

`SPEC-admin.json` define 7 sprints, cada um com `coder_agent_id`, `evaluator` e `pre_requisito`. Respeite a ordem — não adiante sprint por achar mais fácil.

Para cada sprint:

1. Invoque o subagente de `coder_agent_id` (ele roda o próprio protocolo de início: `contexto-projeto` + a fatia da SPEC do sprint atual).
2. Implemente só as features do sprint corrente.
3. Commit pequeno por camada (`feat(admin): sprint N — schema`, depois `service`, depois `ui`...) — nunca um commit gigante cobrindo o sprint inteiro.
4. Ao terminar, marque a(s) feature(s) como `review` na SPEC e invoque `evaluator` — ele roda os `acceptance_criteria` e os `casos_alternativos` de cada feature e reporta pass/fail com evidência (não com "parece que funciona").
5. **Sprints 2, 3 e 6 exigem `security-auditor` além do `evaluator`** (ver `sprints[].evaluator` na SPEC) — não pule mesmo se o evaluator genérico já deu pass. Sprint 6 também leva `qa-tester` para sabotagem (queda simulada do Stripe, edição concorrente de preço, retry de webhook).
6. Só marque `done` e siga para o próximo sprint depois de evaluator (+ security-auditor/qa-tester quando aplicável) confirmarem. Duas reprovações seguidas na mesma feature: pare e reporte — é gap na SPEC, não insista sozinho tentando adivinhar.

---

## 2. Regras que valem em TODOS os sprints

- **Nunca leia nem escreva `Patient`, `ProntuarioEntry`, `ProntuarioDraft`, `Document`, `ConsultationSession`** (ou qualquer tabela clínica) em código de `apps/admin`. Regra dura, não de rotina. Se alguma tela parecer exigir uma dessas tabelas, PARE e reporte — não implemente, é sinal vermelho de que a tela está fora de escopo do Admin.
- Toda leitura de dado de negócio passa por `lib/business-data-access.ts` (único módulo que toca `@repo/db` com o client base) e grava `AdminAuditLog`. `scripts/check-admin-access.mjs` (sprint 3) automatiza essa checagem — rode-o a partir do sprint 3 em diante, a cada sprint seguinte.
- Client Prisma do Admin é o **base** (sem `withTenant`/RLS) — nunca importe o client tenant-scoped do `web` aqui. O Admin roda fora do RLS de propósito; o allowlist do sprint 3 é a única rede de segurança, trate isso como prioridade #1 do épico.
- Decisões `D1`–`D9` do PRD já estão tomadas — não reabra debate de arquitetura. Se o código real (schema, lib existente) divergir do que PRD/SPEC descrevem, **o código real vence em COMO fazer**, mas **o PRD vence em O QUÊ fazer**; divergência relevante → reporte, não improvise regra de negócio nova.
- Env nova (ex. `STRIPE_ADMIN_RESTRICTED_KEY`, `BETTER_AUTH_SECRET` do admin) ⇒ atualize `.env.example` de `apps/admin` + `turbo.json`. O Admin usa **credenciais próprias**, nunca reaproveita `STRIPE_SECRET_KEY`/`BETTER_AUTH_SECRET` do `web` (D1, D8) — a restricted key do Stripe é só o que o sprint 6 precisa, nada de secret key completa.
- UI em `@repo/ui`, tokens do design system (nunca hex direto), pt-BR — mesmo padrão do `web`.
- Não toque: pipeline do scribe, textos jurídicos (`lib/legal.ts`), nada de `apps/web`/`apps/site` além do que D9 explicitamente adia (seção 4).

---

## 3. Armadilhas conhecidas deste ambiente

- Prisma engine trava no Windows com `next dev` rodando — pare os processos antes de `db:generate`/migrations.
- Sprint 6 (Stripe) é o de maior risco financeiro do épico. Teste em modo Stripe **test**, nunca live. Confirme idempotency key na criação de `Price` antes de considerar o sprint pronto — Prices são imutáveis (criar novo, nunca editar um existente).
- `PlanPricing` é tabela nova, separada de `PlanEntitlement` (o schema de valor de `PlanEntitlement` só aceita `number | "unlimited" | null`, não serve para armazenar identidade de price do Stripe) — não tente reaproveitar `PlanEntitlement` para isso.
- Mudança de plano/preço em assinatura ativa reusa o padrão existente `PlanChangeIntent` + `subscription_schedules` (Epic 21b) — não invente um mecanismo novo de orquestração.

---

## 4. Fora de escopo (não implemente, mesmo que pareça fácil)

- Qualquer tabela ou tela clínica (regra permanente, não é deste épico nem de nenhum outro fora do `web`).
- Livro-caixa da própria clínica (`FinanceAccount`/`FinanceTransaction`, Epic 18 ERP) — o "financeiro" do Admin é só a receita de assinatura da Zyma.
- Custo de API medido granularmente (`asr_minutes`/`llm_tokens` por evento) — nesta versão é **estimado** (D2), a partir de `UsageCounter`/`AiUsageEvent` + uma média de custo pesquisada, não instrumentação nova.
- Deploy em domínio público / projeto Vercel próprio (D4) — fica local por enquanto.
- **Migrar `apps/web`/`apps/site` para ler `PLANS` do banco em vez do `packages/contracts/src/billing.ts` hardcoded (D9).** Isso fica para uma sessão futura separada — não é trabalho deste épico. **Mas não declare o Admin "100% completo" sem citar essa pendência no relatório final.** É a única pendência que precisa sobreviver ao fim deste prompt.

---

## 5. Ao final (todos os 7 sprints `done`)

Gere `docs/overnight/RELATORIO-admin.md` no formato já usado no projeto:

- DoD checado item a item, por sprint.
- Resultado de `pnpm lint`, `pnpm check-types`, `pnpm test`, `pnpm build` — os 4 verdes, sem exceção.
- Divergências entre SPEC e o que foi de fato construído (se houver).
- TODOs que sobraram.
- Seção explícita **"O que NÃO foi feito"** citando a migração de `apps/web`/`apps/site` para `PLANS` no banco (D9) — mesmo não sendo deste épico, precisa aparecer aqui para não se perder.

Depois do relatório: **aguarde revisão humana** (`git diff main...feat/apps-admin`) antes de qualquer merge. Não faça merge sozinho.
