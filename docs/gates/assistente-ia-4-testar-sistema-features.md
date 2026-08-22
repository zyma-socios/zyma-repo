# Gate `testar-sistema:features` — sprint 4 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026 · sprint **4, "O chat de verdade"** · modo full
> ⚠️ **Não confundir com `docs/gates/4-testar-sistema-features.md`**, que é da
> `SPEC-ADMIN-OPERACAO`. Os cinco nomes colidem um a um; por isso o prefixo.

## Como foi rodado

```bash
cd packages/core && npx vitest run
cd packages/db && RUN_DB_TESTS=1 npx vitest run
cd apps/admin && npx vitest run
cd apps/web && RUN_DB_TESTS=1 npx vitest run
pnpm lint                      # da RAIZ — ver o achado 🟡 2 abaixo
```

| suíte | resultado |
|---|---|
| `packages/core` | **832 / 832** |
| `packages/db` (com banco) | **189 / 189** |
| `apps/admin` | **1233 / 1233** |
| `apps/web` (com banco) | **755 / 756** — a que falta é o 🟡 1 |
| `pnpm lint` da raiz | **verde**: 4 travas + 7/7 do turbo |

## Cobertura dos acceptance criteria

36 critérios na SPEC. **35 têm caso de teste carregando a tag `@spec:`**, e o
`check-spec-tags.mjs` garante que toda tag está no título de um `it()` — não
solta num comentário. O único sem teste é o AC-4.1.6, que **pede** para não ter:
ele é passo manual, e está registrado abaixo.

### 4.1 — franquia, migration, purga

| AC | veredito | prova |
|---|---|---|
| 4.1.1 | 🟢 | `packages/db/test/assistant-thread.rls.test.ts:107-210` (9 casos, contra o Neon) |
| 4.1.2 | 🟢 | `packages/contracts/src/entitlements.test.ts:230-256` (as 4 derivações) |
| 4.1.3 | 🟢 | `apps/web/test/assistant-franquia.db.test.ts:179,197` + `entitlements.test.ts:263` — `source: 'plan'`, não `'fallback'` |
| 4.1.4 | 🟢 | `apps/admin/test/planos-editor-capacidade-nova.test.tsx:69-113` |
| 4.1.5 | 🟢 | `assistant-franquia.db.test.ts:204,211` (plano e exceção por cliente) |
| 4.1.6 | ⚠️ | **passo manual — ver "O que fica pendente"** |
| 4.1.7 | 🟢 | `assistant-franquia.db.test.ts:242,279,330` (transação + rollback do `AiUsageEvent`) |
| 4.1.8 | 🟢 | `assistant-franquia.db.test.ts:290` — 5 paralelas, teto 3, **3 debitadas** |
| 4.1.9 | 🟢 | `purge-assistant.test.ts:28-56` + `assistant-purge.db.test.ts:100-210` (borda 29/30/31 dias) |
| 4.1.10 | 🟢 | `assistant-fab.test.tsx:237` |

### 4.2 — a porta e o laço

| AC | veredito | prova |
|---|---|---|
| 4.2.1 | 🟢 | `assistant-porta-ordem.test.ts:184-239` + `service.test.ts:61-128`. ⚠️ com a **divergência de ordem já declarada na SPEC** (rate limit depois do `getApiContext`), decidida pelo dono em 21/08 |
| 4.2.2 | 🟢 | `loop.test.ts:106-221,608` — stub pede 10 vezes, executa 6 |
| 4.2.3 | 🟢 | `loop.test.ts:301-340`, `service.test.ts:136`, `ai-usage-orcamento-de-tempo.test.ts:63` |
| 4.2.4 | 🟢 | `assistant-porta-ordem.test.ts:254-287` — 429 `user` e 429 `tenant`, textos distintos |
| 4.2.5 | 🟢 | `assistant-porta-ordem.test.ts:301-320` |
| 4.2.6 | 🟢 | `loop.test.ts:365-490` + `assistant-sabotagem-stream.test.ts:134-172`. ⚠️ **o critério mudou de significado com a trava de servidor** — ver abaixo |
| 4.2.7 | 🟢 | `assistant-sentry-scrub.test.ts:159-217` + os dois adapters |

### 4.3 — a interface

| AC | veredito | prova |
|---|---|---|
| 4.3.1 | 🟢 | `assistant-fab.test.tsx:269-332` (os seis estados) |
| 4.3.2 | 🟢 | `assistant-exposicao-e-geometria.test.ts:25-51` |
| 4.3.3 | 🟢 | `assistant-fab.test.tsx:166-193` (foco volta ao botão — B36) |
| 4.3.4 | 🟢 | `assistant-fab.test.tsx:374,381,446` |
| 4.3.5 | 🟢 | `markdown.test.tsx:31-65` (`<script>` e `<img onerror>` como TEXTO) |
| 4.3.6 | 🟢 | `assistant-exposicao-e-geometria.test.ts:81-115` (375px, folha compilada) |
| 4.3.7 | 🟢 | `assistant-fab.test.tsx:208-228` |
| 4.3.8 | 🟢 | `markdown.test.tsx:113-154` — os 5 que renderizam e os 2 que não |

### 4.4 — voz e escopo

Os 11 critérios têm caso em `packages/core/src/assistant/canarias.test.ts`
(linhas 60-483), e a rodada real contra o provedor está no relatório irmão
**`assistente-ia-4-canarias-de-voz.md`**: 40/40 medidas, 0 vazias, 3 achados.

⚠️ **O que o teste unitário prova aqui é o DETECTOR, não a voz.** A voz só se
mede chamando o provedor, e o veredito final dela é humano por decisão da
própria SPEC (AC-4.4.11).

## O entregável, exercitado inteiro

O `entregavel` do sprint é uma frase com seis afirmações. Cada uma tem um caso
em `apps/web/test/assistant-ponta-a-ponta.db.test.ts`, **contra o banco**:

| a frase diz | caso |
|---|---|
| pergunta atravessa a pilha | `:179` |
| a ferramenta leu o banco de verdade | `:212` |
| a franquia decrementa | `:235` |
| consumo medido por iteração | `:244` |
| a conversa reabre com histórico | `:261` |
| 11ª no mesmo minuto recusada com texto próprio | `:297` |

⚠️ **Uma diferença declarada**: o entregável diz "e o Gemini". Estes casos rodam
com o **stub** roteirado (o laço e a porta são os mesmos), e a medição real de
provedor foi feita contra o **Anthropic**, que é a queda da cadeia (D128), não a
cabeça. A metade Gemini do gate de voz continua bloqueada por cota — 20
requisições por dia por modelo no free tier, contra ~80 chamadas necessárias.

## Achados

### 🟡 1 — a suíte do `apps/web` com banco estoura prazo sob carga, e o caso muda a cada rodada

Com `RUN_DB_TESTS=1`, a suíte completa do `apps/web` reprova **um caso
diferente a cada execução**, sempre com `Test timed out in 5000ms`:

| rodada | caso que caiu | duração |
|---|---|---|
| 1ª | `tools-estaticos` · registry · + `consumeAiConsult` · `enforceSubscriptionGate` ×2 · **AC-4.1.7** | 9150 / 7071 / 6922 / 900 / 5066 ms |
| 2ª | `tools-estaticos` · "todo executor de tools/ está registrado" | 5009 ms |

**Não é defeito de produto e não é asserção falhando** — é o `testTimeout` de
5 s do vitest sendo atingido enquanto as consultas ao Neon e o resto da suíte
disputam a máquina. As mesmas provas passam quando o recorte é menor:

- `apps/web` sem banco: **731 / 731** (25 pulados)
- `assistant-ferramentas.db` + `assistant-ponta-a-ponta.db` isolados: **11 / 11**
- `packages/db` com banco: **189 / 189**
- `apps/admin`, que também piscou na 1ª rodada (2 casos, 5014 e 5015 ms):
  **1233 / 1233** na 2ª, e 39/39 rodando os dois arquivos sozinhos

⚠️ **Isto NÃO foi classificado como flake por eliminação.** Três coisas o
provam: a duração bate na fronteira dos 5 s em todos os casos, o conjunto que
falha muda de execução para execução, e nenhum deles falha em recorte menor. Um
teste com asserção errada falharia sempre, e no mesmo lugar.

**O custo real**: `RUN_DB_TESTS=1` na suíte inteira **não é um sinal
confiável** hoje — quem rodar assim vai ver vermelho e não saber se é produto.
O conserto é `testTimeout` maior para os arquivos `.db.test.ts` (ou
`fileParallelism: false` neles), e é mudança no `vitest.config.ts`, fora do
escopo deste sprint. **Fica declarado, não consertado por conta própria.**

### 🟡 2 — o `pnpm lint` da raiz estava vermelho e o número que eu vinha reportando era de outro comando

Está **verde agora**, mas o registro importa porque quase custou o gate: o
`pnpm lint` da raiz roda quatro travas próprias **antes** do turbo, encadeadas
por `&&`. O `check-fuso.mjs` reprovava havia commits e o turbo **nem chegava a
rodar** — enquanto "7/7 verde" era reportado, vindo de `turbo run lint`.

O que a trava apontava não era ruído: era a **B402**, corrigida neste sprint
pela **D134** (a assistente anunciava a hora em UTC, +3h em tudo).

### 🔵 3 — o AC-4.2.6 mudou de significado, e isso está no teste

A trava de servidor da 4.4 (turno que pede ferramenta é plano, não resposta)
fez o parcial de uma queda **antes** da resposta ficar vazio, onde antes ele
guardava o preâmbulo. O critério continua satisfeito, por uma regra mais forte —
*o que foi mostrado é o que é guardado* —, e o `loop.test.ts` traz a nota e um
caso irmão para o critério não passar por vácuo. Registrado para o `evaluator`
não ler como regressão.

## O que fica pendente

### ⚠️ AC-4.1.6 — o `migrate:prod` é manual e NÃO foi rodado

Três migrations deste sprint estão aplicadas **só em dev**:

- `20260821120000_assistant_threads`
- `20260821130000_assistant_message_tenant_fk`
- `20260821140000_ai_monthly_spend_view`

```bash
pnpm --filter @repo/db migrate:prod
```

☠️ **São dois bancos, e o seed não chega em produção sozinho** (AGENTS.md). A
`20260821120000` **semeia as três linhas de `PlanEntitlement`** (SOLO 150,
CLINICA 500, PRO 1500 — D112): sem ela em produção, `resolveEntitlements`
devolve `source: 'fallback'`, e a diferença entre `plan` e `fallback` é
exatamente o que faz o painel mostrar (ou não) o selo "padrão".

⚠️ A `20260821130000` é a **FK composta** que fecha a escrita cross-tenant — a
checagem de integridade referencial do Postgres não passa por RLS. Ela não é
opcional.

O AC-4.1.6 diz que este passo pertence ao fechamento **deste** sprint, não ao
sprint 8. **É do dono**, e depende da janela de corte.

### Limite declarado — o sensor de discriminação não rodou

O `testar-sistema:discriminacao` **não está na lista de gates deste sprint**
(são cinco: features, segurança full, falhas, design, acessibilidade), e a
pré-condição dele não está satisfeita: mutação exige linha de base determinística,
e o achado 🟡 1 mostra que a suíte com banco não é determinística hoje. Rodar
assim produziria "mutação sobrevivente" que é ruído de prazo.

**O que foi feito no lugar**, por amostragem nos caminhos de risco (dinheiro e
acesso), lendo as asserções em vez de contar tags:

- **AC-4.1.8** não mede idempotência por engano: as 5 chamadas usam `refId`
  **diferentes** de propósito, e a asserção final é o `UsageCounter` **no
  banco** (`= 3`) mais a contagem de `AiUsageEvent` (`= 3`) — o número que
  decide dinheiro, não o retorno da função.
- **AC-4.2.1** conta adapters instanciados com spy e exige **zero** nos quatro
  caminhos de recusa, além da sequência exata de marcos. É a lição do B7, e
  `toBe(0)` discrimina.
- **B402**, achada neste sprint: a trava que ficou é de **runtime**, não
  varredura — olha o que SAI de cada leitura, então pega campo novo e conversão
  indireta, e tem contagem mínima anti-vácuo. Mutação manual aplicada (uma das
  seis saídas revertida): **2 casos morrem** nomeando campo e hora.

## Veredito

**🟢 PASSA**, com dois 🟡 declarados e um passo manual pendente.

Os 35 critérios automatizáveis têm prova executada e verde; o 36º é manual por
desenho e está registrado. Nenhum dos achados é defeito de produto: o 🟡 1 é do
harness de teste, o 🟡 2 já está verde e deixou a B402 corrigida atrás de si.

⛔ **O `migrate:prod` bloqueia o go-live, não este gate** — e some da vista com
facilidade, porque tudo passa em dev sem ele.
