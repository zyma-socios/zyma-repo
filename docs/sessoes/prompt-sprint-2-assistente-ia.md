# Prompt — Sprint 2 da `SPEC-ASSISTENTE-IA`

> Escrito nesta sessão do Claude Code, a partir de
> `docs/specs/SPEC-ASSISTENTE-IA.json` (sprint 2) — não pela skill
> `criar-specs` (Passo 7), então não tem o selo automático que o prompt do
> sprint 1 tem. Cita arquivo e IDs; não cola o JSON inteiro — quem executa lê
> a fonte canônica.
>
> Pré-requisito: sprint 1 · **`done`** e commitado (`646f200`, em `origin/dev`).

---

## Cole isto na sessão de código

```
Sprint 2 — Medir o que já se gasta · SPEC-ASSISTENTE-IA · projeto Zyma

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo desta sessão: MODERADO · Tipo: SaaS/produto próprio ·
   Workflow: W2 feature. ⚠️ Mesmo em moderado, `verificar-seguranca` sobe
   para FULL neste sprint — não é opcional por modo (AGENTS.md regra 2 e
   `gates_razao` do próprio sprint): é migration + RLS + GRANT, e o
   histórico deste repositório com tabela nova nascendo gravável pelo
   `zyma_app` exige a passada completa.

2. Leia, nesta ordem:
   - AGENTS.md — a seção "🔴 Dois bancos Neon" inteira (a forma OFFLINE de
     gerar migration, por que `--shadow-database-url` é proibido — o banco
     já foi apagado uma vez por isso, 06/08/2026) e a regra de grants ("toda
     tabela nova nasce gravável pelo `zyma_app`; leitura-só exige REVOKE
     explícito E entrada em `check-app-write-grants.mts`").
   - `docs/specs/SPEC-ASSISTENTE-IA.json`: o **sprint 2 completo** (3
     features, 13 acceptance criteria já taggeados `@spec:AC-2.*`), mais as
     decisões **D110** (AiCallUsage append-only, custo carimbado na
     escrita, nunca recalculado com preço novo), **D111** (AiModelPrice
     sem tenantId, sem RLS, REVOKE de escrita para `zyma_app`) e **D113**
     (contexto do teto global — não é deste sprint, mas explica POR QUE
     `costMicros` precisa ser somável com confiança).
   - `data_models.AiCallUsage` e `data_models.AiModelPrice` no JSON — os
     campos exatos, os índices (`@@index([tenantId, period])`,
     `@@unique([provider, model, effectiveFrom])`) e as duas notas de RLS
     (`rls` no JSON): `AiCallUsage` tem RLS por `tenantId`, com linhas de
     `tenantId` NULO invisíveis ao app de propósito (só o `zyma_admin` as
     lê); `AiModelPrice` não tem RLS nenhuma, é dado da empresa.
   - `file_structure` do JSON, só as pastas que este sprint toca:
     `packages/contracts/src/ai-usage.ts` (schemas + aritmética de custo,
     pura), `packages/core/src/ports/usage-sink.ts` (`UsageSinkPort`),
     `packages/core/src/adapters/prompt.ts` (retrofit do `recordLlmUsage`),
     `packages/db/prisma/migrations/…_ai_usage/`.

3. Implemente como agente `backend-developer`, respeitando `file_structure`,
   `data_models` e o vocabulário de `kind` (`'scribe' | 'ai_import' |
   'assistant'` — mesmo vocabulário do `UsageCounter`, de propósito, não
   invente um novo). Este sprint não tem UI nenhuma — se você se pegar
   escrevendo `.tsx`, parou de seguir a SPEC (a tela é D116, sprint 7).

4. As 3 features, na ordem que a SPEC declara como dependência natural:

   a) **2.1 — Migration**: `AiCallUsage` (RLS por tenantId) e `AiModelPrice`
      (sem RLS, REVOKE de escrita). Gerada pela forma OFFLINE
      (`--from-schema-datamodel`), cabeçalho com a sequência de rollback
      escrita ANTES de aplicar (padrão do sprint 4 da SPEC-WEB-SITE — leia
      uma migration recente de lá como exemplo de formato). As duas tabelas
      entram na allowlist de `check-admin-access.mjs` — confira o lint do
      admin verde depois.

   b) **2.2 — Aritmética pura + `UsageSinkPort`**: `custoEmMicros(...)` é
      função pura, testada de mesa (números conferidos à mão, caso de 0
      tokens = 0 nunca `NaN`). Preço escolhido é o de MAIOR `effectiveFrom`
      **menor ou igual** ao instante da chamada — teste com três preços e
      uma chamada no meio. Sem preço cadastrado: grava com `costMicros = 0`
      e `priceRuleId = null`, NUNCA deixa de gravar os tokens. Falha ao
      gravar o consumo NUNCA derruba a chamada de IA que já aconteceu (sink
      loga e segue — teste de sabotagem com o insert recusando).

   c) **2.3 — Retrofit do scribe e da importação**: depois de `processJob`
      de um rascunho, uma linha `AiCallUsage` com `kind='scribe'` e
      `refId=draftId`. Reprocessamento gera uma SEGUNDA linha (é uma
      segunda chamada de verdade) — e isso é DIFERENTE da franquia
      (`UsageCounter`/`AiUsageEvent`), que é idempotente por rascunho. Um
      teste tem que assertar as duas coisas lado a lado, porque são
      métricas de propósitos diferentes (o que o cliente pode vs. o que a
      Zyma pagou). As 519 asserções de `@repo/core` continuam verdes — o
      `recordLlmUsage` sem sink preserva o comportamento antigo (é o que
      permite o retrofit sem big-bang). Escreva também o script
      `pnpm --filter @repo/db ai-usage:report <periodo>` (soma por kind e
      por modelo) — é a conferência manual antes de existir tela.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou
   apareceu dependência que a SPEC não menciona → PARE, registre (`P*` na
   SPEC, ou re-spec da feature com o dono), só então siga.

6. Evidência antes de afirmar:

   | Alegação | Evidência exigida |
   |---|---|
   | "teste passa" | saída fresca do runner com "0 failures" |
   | "RLS funciona" | teste rodado com `RUN_DB_TESTS=1` contra o Neon de
     dev, não skipped — `packages/db` já tem 104 skipped, e skip não é
     verde |
   | "grant fechado" | `check-app-write-grants.mts` reprova ANTES da
     correção e passa DEPOIS — verificado, não presumido |
   | "migration segura" | rodada em DEV (nunca produção), sem
     `--shadow-database-url`, com a sequência de rollback já escrita no
     cabeçalho ANTES de aplicar |

7. **Entregável**: depois de uma consulta processada pelo scribe em dev,
   existe uma linha em `AiCallUsage` com provider, modelo, tokens e
   `costMicros` calculado pelo preço vigente — e `SELECT sum(costMicros)`
   do mês devolve um número que bate com a conta feita à mão.

8. Antes de marcar `review`, rode os gates deste sprint e escreva o
   relatório de cada um em `docs/gates/2-<gate>.md` (o `:` vira `-`):

   - `testar-sistema:features` → `docs/gates/2-testar-sistema-features.md`
   - `testar-sistema:falhas` → `docs/gates/2-testar-sistema-falhas.md`
   - `verificar-seguranca:full` → `docs/gates/2-verificar-seguranca-full.md`

   `gates_razao` do JSON: *database + migration + RLS + GRANT.
   `verificar-seguranca:full` porque toca fronteira de dado por tenant e
   grants de papel — o histórico deste repositório com tabela nova
   nascendo gravável exige.*

9. Feche com o agente `evaluator` (acceptance criteria com evidência, não
   autorrelato — reproduza o que for barato, como o gate de segurança do
   sprint 6 do admin já fez) e com `boas-praticas-git-codigo` (branch
   `feat/assistente-ia-s2-medir-custo`, conventional commits, PR pelo
   template). Base é `dev`.

Gate vermelho → `corrigir-bugs`, e o sprint volta a `in_progress`. Não
marque `done` com gate pendente.
```

---

## O que este sprint NÃO faz

Nenhuma tela. A coluna "Medido" no `apps/admin` é D116/sprint 7. O
kill-switch e o teto global de gasto (D113) são sprint 5. O alerta de
75%/95% do orçamento (D130) é depois disso. Este sprint só grava o dado —
tudo que lê e mostra vem em sprints futuros, e é por isso que o entregável
pede `SELECT sum(costMicros)` manual em vez de uma tela.

## A armadilha específica deste sprint

Duas, e as duas já estão nos acceptance criteria porque a SPEC já viu o
risco:

- **RLS com `tenantId` NULO não é bug, é a intenção** — uma sessão de
  clínica que consegue ver uma linha de `tenantId` nulo é a regressão. Só o
  `apps/admin`, com o papel `zyma_admin` fora da RLS, deve enxergar o total
  da empresa. Teste isso nos dois sentidos: tenant vê só o próprio, ninguém
  do lado do `apps/web` vê o agregado.
- **`AiCallUsage` e `UsageCounter`/`AiUsageEvent` medem coisas diferentes,
  de propósito** — a franquia é idempotente por rascunho (o cliente não
  paga duas vezes por reprocessar); `AiCallUsage` é append-only por CHAMADA
  (a Zyma pagou duas vezes ao provedor, então registra duas vezes). Um
  reviewer apressado vai ler "reprocessamento gera segunda linha" como bug
  de duplicação. Não é — o teste que assere as duas métricas lado a lado
  existe exatamente para isso não virar uma "correção" que quebra a medição
  de custo real.
