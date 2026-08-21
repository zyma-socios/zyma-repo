# Gate `testar-sistema:features` — Sprint 2 da **SPEC-ASSISTENTE-IA** (Medir o que já se gasta)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** A pasta atende mais de
> uma spec e os `2-*.md` já são do sprint 2 da `SPEC-PRE-PENTEST`
> (`2-testar-sistema-features.md`, `2-testar-sistema-falhas.md`,
> `2-conserta-design-ruim.md`, `2-sincronizar-docs.md`). O README da pasta
> prescreve o desempate: *prefixar a spec no nome do arquivo — não reaproveitar
> o número*. Escrever em `docs/gates/2-testar-sistema-features.md` teria
> **destruído** o gate da `SPEC-PRE-PENTEST`. Segundo caso real da regra, depois
> do sprint 1 desta mesma SPEC.

- **Data**: 2026-08-20 (**três rodadas** no mesmo dia)
- **Skill**: `testar-sistema`, passo 1 (features contra a SPEC)
- **Quem rodou**: `qa-tester` (o coder foi o `backend-developer`; quem mede não é
  quem escreveu)
- **Árvore da 3ª rodada**: branch `feat/assistente-ia-s2-medir-custo`, sobre
  **`108a869`**, com o trabalho posterior à B388 **não commitado**
- **Veredito**: 🟢 **PASSA** — 13 de 13 acceptance criteria com evidência e
  **16 de 16 mutações matando teste**, incluindo a que a regra nova do
  `AGENTS.md` exige que morra **no pacote dono da aritmética**

> **`gates_razao` da SPEC**: *"database + migration + RLS + GRANT.
> `verificar-seguranca:full` porque toca fronteira de dado por tenant e grants de
> papel — o histórico deste repositório com tabela nova nascendo gravável
> exige."* Este relatório é o passo 1. Os gates `verificar-seguranca:full` e
> `testar-sistema:falhas` são arquivos irmãos.

---

## 0. As TRÊS rodadas — o que cada uma achou, e o que mudou entre elas

Relatório de gate é o instantâneo de quem o rodou, e não se reescreve como se as
rodadas anteriores não tivessem existido. **Nenhum número foi reaproveitado**:
cada rodada remediu suítes, criteria, mutações e cobertura por tag do zero,
porque árvore diferente é medição diferente.

| | 1ª rodada | 2ª rodada | **3ª rodada** |
|---|---|---|---|
| **Veredito** | 🔴 **REPROVA** | 🟢 PASSA | 🟢 **PASSA** |
| **Base da árvore** | `9f541cb` | `9f541cb` | **`108a869`** |
| **Criteria** | 13/13 sustentados | 13/13 | **13/13** |
| **Mutações que mataram teste** | 7 de 8 | 8 de 8 | **16 de 16** |
| `@repo/contracts` | 517 | 517 | **519** |
| `@repo/core` | 677 | 678 | **701** |
| `apps/web` | 570 + 6 skip | 570 + 6 skip | **570 + 6 skip** (os 6 rodados à parte, verdes) |
| `@repo/db` (`RUN_DB_TESTS=1`) | 140 | 140 | **142** |
| `@repo/core check-types` | **exit 2**, 8 erros 🔴 | exit 0 | **exit 0** |
| Asserções taggeadas | 61 | 62 | **75** em 11 arquivos |

**O que mudou entre a 1ª e a 2ª** (conserto por outro agente, com aprovação
explícita do dono; em `docs/BUGS.md`):

- **B377** (o achado 🔴 **F1**): `tenantId: TENANT` acrescentado às 8 chamadas de
  `processJob` em `packages/core/src/prontuario/consumo-medido.test.ts` — o
  pacote não compilava.
- **B378** (o achado 🟡 **F2**): teste novo prendendo a guarda `temContagem`,
  que sobrevivia a `return true`.

**O que mudou entre a 2ª e a 3ª** — cinco frentes, e é por isso que esta rodada
existe:

1. **B388 — `thinkingTokens`.** O dono tentou o entregável e levou `Gemini HTTP
   404`: o padrão em código (`gemini-2.0-flash`) tinha sido aposentado. Ao
   investigar, mediu-se na API real que **todo modelo Gemini vivo hoje pensa** e
   que `thoughtsTokenCount` vem **FORA** do `candidatesTokenCount` usado como
   `outputTokens` — o adapter registrava **1 token onde o Google cobrou 112**.
   Entrou a migration `20260820140000_ai_call_usage_thinking_tokens`, o campo em
   `contracts`, os dois adapters, o sink, `apps/web/lib/ai-usage.ts` e o script
   de relatório.
2. **`provider-http-hint.ts`** (novo) — "prováveis causas" por status HTTP, texto
   NOSSO derivado só do **número**.
3. **O default do Gemini foi REMOVIDO** — o construtor lança se não houver
   `model` nem `GEMINI_MODEL`.
4. **Muros append-only** — migrations `130200`/`130300`, guard de classe
   `packages/db/test/append-only-tem-muro.test.ts`, lista em
   `packages/db/scripts/tabelas-so-leitura.mts`.
5. **Commits** — a árvore foi commitada até `108a869`.

### ⚠️ O que a 3ª rodada NÃO conseguiu remedir, e não é escolha minha

A **sabotagem de GRANT** (M8 das rodadas 1 e 2) **não foi refeita**: o
classificador do sandbox barrou o `GRANT`/`REVOKE` em `AiModelPrice`, tanto
inline quanto por script. Não contornei. O que isso significa para o AC-2.1.3
está dito sem maquiagem na seção 4, e o item está na seção 9.

---

## 1. Passos que NÃO se aplicam, e por quê

Os passos 3 (carga) e 4 (stress) da skill **não foram rodados, e não é omissão**.
O sprint não acrescenta endpoint, não acrescenta processo servindo requisição e
não muda caminho de request: pendura um `INSERT` de uma linha estreita no fim de
uma chamada de IA que já leva de segundos a minutos. Medir p95 disso produziria
número com aparência de prova sobre uma operação que não é o gargalo de nada.

A carga entra quando existir a rota `/api/assistant/stream` (sprint 4) e a tela
de custo (sprint 7). O **veredito de arquitetura em 3 faixas** está na seção 8 —
ele foi produzido, porque *"esta tabela aguenta?"* se responde por volumetria.

---

## 2. A régua de valor aplicada

Antes de contar critério verde: **que mudança realista cada teste reprova, e o
que o usuário perde se ela passar?**

| Grupo | Mudança que ele reprova | O que se perde |
|---|---|---|
| AC-2.1.2 | policy de RLS ausente, ou `tenantId` NULO visível à clínica | consumo de uma clínica somando no total de outra; e o gasto interno da Zyma vazando para o cliente |
| AC-2.1.3 | `AiModelPrice` nasce gravável (o default privileges do repo) | **o medido reescreve o próprio preço** — o número que decide repasse entre sócios fica editável por quem está sendo medido |
| AC-2.1.4 | tabela nova fora da allowlist do painel | o guard de acesso a dado do admin para de cobrir a tabela nova |
| AC-2.1.5 | migration sem rollback escrito | a saída de emergência é inventada sob pressão, com o banco já mudado |
| AC-2.2.1 | `undefined × preço` = `NaN` | `NaN` não dá erro em lugar nenhum: só faz o total do mês **sumir** |
| AC-2.2.1 (arredondar) | arredondar por componente em vez de no fim | quatro frações de 0,3 viram **0** — a mensagem barata do assistente soma zero o mês inteiro |
| AC-2.2.2 | `<` no lugar de `<=`; desempate pela ordem do banco | uma vez por vigência a chamada pega o preço errado, e some no ruído (é a B300 de novo) |
| AC-2.2.3 | falta de preço vira exceção, ou linha não gravada | perde-se **o dado** (tokens) por causa do **derivado** (custo) — irrecuperável |
| AC-2.2.4 | `try/catch` do sink removido | consulta médica já processada é derrubada por falha de **telemetria** |
| AC-2.3.1 | linha gravada sem contagem de token | linha de consumo sem consumo passa por "chamada barata" e suja a soma |
| AC-2.3.1 (**novo, B388**) | `thinkingTokens` vira quinta parcela de custo | o painel cobra o pensamento **duas vezes** — e o erro sai **para cima**, a única direção que ninguém investiga, porque a fatura vem menor que o painel e todo mundo comemora |
| AC-2.3.1 (**novo, B388**) | Gemini volta a ignorar `thoughtsTokenCount` | a saída sai subestimada: **1 token medido onde o Google cobrou 112** (na medição real, 45× menos custo naquela chamada) |
| AC-2.3.2 | "consertar" a segunda linha do reprocessamento | a Zyma pagou duas vezes ao provedor e registra uma — o custo real fica invisível |
| AC-2.3.3 | `recordLlmUsage` sem sink muda de comportamento | o retrofit vira big-bang e as suítes existentes quebram |
| AC-2.3.4 | script que não soma | não há como conferir a fatura do provedor antes de existir tela |

Nenhum critério ficou sem as duas respostas.

---

## 3. Comandos da 3ª rodada, com a saída

Árvore parada. `git diff | git hash-object --stdin` = **`75a1d7ce…`** e
`git status --porcelain | wc -l` = **22** antes e depois de todas as mutações e
de toda a semeadura. Os **dois** indicadores, porque `git diff` não enxerga
untracked — foi assim que resíduo passou despercebido hoje.

| Comando | 1ª | 2ª | **3ª rodada** |
|---|---|---|---|
| `pnpm --filter @repo/contracts test --run` | 517 | 517 | **519 passed / 24 arq.**, exit 0 |
| `pnpm --filter @repo/core test --run` | 677 | 678 | **701 passed / 56 arq.**, exit 0 |
| `pnpm --filter web test --run` | 570+6 skip | 570+6 skip | **570 passed + 6 skipped / 59 arq.**, exit 0 |
| `RUN_DB_TESTS=1 pnpm --filter @repo/db test --run` | 140 | 140 | **142 passed, 0 skipped / 18 arq.**, exit 0 |
| `check-types` de `contracts` · `core` · `web` · `db` | core em **exit 2** 🔴 | exit 0 | **exit 0 nos QUATRO** |
| `lint` de `core` · `contracts` · `web` · `admin` | exit 0 | exit 0 | **exit 0 nos quatro** |
| `node scripts/check-spec-tags.mjs` | exit 0 | exit 0 | **exit 0** |
| `node scripts/check-provider-error-body.mjs` | — | — | **exit 0 — ✓ 20 adapters** |
| `check-app-write-grants.mts` (catálogo real do Neon dev) | exit 0 | exit 0 | **exit 0** |
| `pnpm --filter @repo/db ai-usage:report` | exit 0, **vazio** | exit 0, com dados | **exit 0, com dados e com raciocínio** |

**A régua do coordenador bate com a minha nos quatro pacotes**: 519 / 701 /
570+6 / 142. Nenhuma divergência.

### ⚠️ `RUN_DB_TESTS=1` — skip não é verde, e desta vez eu fechei os DOIS lados

`packages/db`: **142 passed, 0 skipped**, 18 arquivos, com
`test/ai-usage.rls.test.ts` e `test/append-only-tem-muro.test.ts` entre eles. A
prova de que a RLS rodou contra o Neon é o erro do próprio Postgres na saída, que
só existe se a policy estiver lá:

```
prisma:error Raw query failed. Code: `42501`.
Message: `ERROR: new row violates row-level security policy for table "AiCallUsage"`
```

**E os 6 `skipped` de `apps/web` também foram rodados**, o que nenhuma rodada
anterior fez. São `test/plan-change-aplicacao.db.test.ts`, atrás da mesma flag:

```
$ RUN_DB_TESTS=1 pnpm --filter web test --run test/plan-change-aplicacao.db.test.ts
  Tests  6 passed (6)
```

Não são deste sprint (B70/B72/B73/B74, domínio de plano), mas *skip não é verde*
vale para a árvore inteira, não só para `packages/db`. **576 de 576 em `web`.**

### ⚠️ NÃO paralelizei as suítes

Uma suíte por vez, do começo ao fim. A **B379** (flake de contenção no
`support-last-message-race.test.ts`) nasceu de quatro vitest disputando o mesmo
Neon de dev na 2ª rodada. Nesta rodada **ela não apareceu**, o que é consistente
com a hipótese de contenção e não a prova.

### ⚠️ Migrations aplicadas no Neon de dev — conferidas, não presumidas

```
20260820130000_ai_usage                                 15:47:12
20260820130100_ai_model_price_revoke_app_write          15:47:31
20260820130200_ai_call_usage_revoke_app_update_delete   18:42:09
20260820130300_terms_acceptance_revoke_app_update_delete 18:47:27
20260820140000_ai_call_usage_thinking_tokens            20:37:59
```

E a coluna existe com a forma que a migration promete:
`thinkingTokens:integer def=0`, última do `ordinal_position` (`ADD COLUMN`
aditivo, sem rewrite).

---

## 4. Os 13 criteria, um a um (3ª rodada)

`sprints[1]` tem **13** criteria (5 em 2.1, 4 em 2.2, 4 em 2.3), conferidos no
`.json` canônico. **75 asserções taggeadas** em 11 arquivos.

### Feature 2.1 — migration, RLS, índices e o REVOKE

| AC | Afirmação | Evidência (3ª rodada) | Veredito |
|---|---|---|---|
| **2.1.1** | migration pela forma OFFLINE, sem `--shadow-database-url` | as **duas** migrations do sprint trazem o comando no cabeçalho; `grep` por `--shadow-database-url` em `migrations/` e no `package.json` só acha as menções que **proíbem** a flag; hook `.claude/hooks/bloqueia-reset-de-banco.mjs` presente; as 5 migrations em `_prisma_migrations` com `finished_at` | ✅ **com ressalva** |
| **2.1.2** | tenant A não enxerga `AiCallUsage` de B, com `RUN_DB_TESTS=1` | 9 asserções taggeadas contra o Neon real, **0 skipped**, `42501` na saída | ✅ |
| **2.1.3** | guard reprova ANTES, passa DEPOIS | **"passa DEPOIS" remedido; "reprova ANTES" NÃO** — ver o quadro abaixo | ✅ **com ressalva de método** |
| **2.1.4** | `aiCallUsage`/`aiModelPrice` na allowlist; `admin lint` verde | ambos em `MODELS_PERMITIDOS` (`admin-access-rules.mjs`); `pnpm --filter admin lint` exit 0 | ✅ |
| **2.1.5** | cabeçalho da migration traz a sequência de rollback | `130000`: os dois `DROP TABLE IF EXISTS` na ordem; `130100`: o `GRANT` que desfaz o REVOKE; **`140000` (nova)**: `ALTER TABLE "AiCallUsage" DROP COLUMN "thinkingTokens"` — **e diz o que o rollback NÃO desfaz**, que é o detalhe honesto: os `outputTokens` gravados depois já incluem o raciocínio, e voltar a coluna perde a *discriminação*, nunca o *total cobrado* | ✅ **melhor que nas rodadas anteriores** |

> **A ressalva do 2.1.1, dita sem maquiagem**: *como a migration foi gerada* não
> é falsificável depois do fato. Provo que o artefato é **consistente** com a
> forma offline, que a flag destrutiva não aparece em lugar nenhum e que o hook
> que barra o caminho perigoso está no lugar. Não é o mesmo que ter visto o
> comando rodar.

#### ☠️ AC-2.1.3 — o que eu consegui provar nesta rodada, e o que não

O critério tem **duas metades**. Rodar o guard na árvore entregue prova só uma.

**Provado do zero nesta rodada:**

- `check-app-write-grants.mts` **exit 0** contra o catálogo real, com
  `✓ AiModelPrice SELECT, sem INSERT/UPDATE/DELETE` e
  `✓ AiCallUsage SELECT, sem UPDATE/DELETE`;
- o teste de RLS taggeado `@spec:AC-2.1.3` verde (*"o app NÃO grava preço de
  modelo — o muro é o GRANT, não a policy"*);
- **o guard não é vazio**: o catálogo devolve três formas DIFERENTES para quatro
  tabelas, e os veredictos do guard acompanham cada uma —
  `AiModelPrice {sel:t, ins:f, upd:f, del:f}` · `AiCallUsage {sel:t, ins:t,
  upd:f, del:f}` · `ProntuarioDraft {sel:t, ins:t, upd:t, del:t}` ·
  `terms_acceptance {sel:t, ins:t, upd:f, del:f}`. Ele lê privilégio de verdade e
  aplica regra por tabela;
- **e a mutação M16** (seção 5) prova a metade "reprova" num outro plano: afrouxar
  a lista `TABELAS_SO_LEITURA` mata o guard de classe.

**NÃO provado nesta rodada, e a razão não é minha escolha:** o `GRANT INSERT,
UPDATE, DELETE ON "AiModelPrice" TO zyma_app` em dev foi **barrado pelo
classificador do sandbox**, inline e por script. Não contornei — a instrução é
explícita sobre não driblar a negação. A metade "**reprova ANTES**" deste critério
continua sustentada pela evidência da **2ª rodada**, que a mediu com o mesmo
guard e a mesma migration `130100` (nenhum dos dois foi tocado desde então; a
única mudança de banco da 3ª rodada é a coluna aditiva `140000`).

**Por que isso não vira 🔴**: o critério se sustenta com evidência independente e
falsificável nos dois planos acima, e o pedaço herdado é de uma medição feita
sobre artefatos byte a byte idênticos. Mas é herança, e herança se declara. Se o
dono quiser o critério 100% remedido do zero, é uma permissão de `Bash`, não um
conserto de código — item 4 da seção 9.

**A armadilha do `tenantId` NULO segue testada nos dois sentidos** — a linha
existe (semeada por cliente com BYPASSRLS), um teste dedicado assere que ela está
lá **antes** de os outros afirmarem que não aparece (guard contra o caso vácuo, a
doença do dublê que este repositório já pagou para aprender), é invisível a A e a
B, e a clínica **não consegue gravá-la** (`WITH CHECK` recusa).

### Feature 2.2 — aritmética pura, port e gravação

| AC | Afirmação | Evidência (3ª rodada) | Veredito |
|---|---|---|---|
| **2.2.1** | `custoEmMicros` pura, mesa conferida à mão, 0 tokens = 0 e não `NaN` | 8 asserções; **M1** mata **7** em `contracts`, **M2** mata 1 | ✅ |
| **2.2.2** | maior `effectiveFrom` **≤** o instante; 3 preços, chamada no meio | 6 asserções, com a borda exata, o filtro `provider`+`model` e o desempate; **M3** e **M4** matam 1 cada, nominalmente | ✅ |
| **2.2.3** | sem preço: `costMicros=0`, `priceRuleId=null`, **não lança**, tokens preservados | 6 asserções, incluindo *"custo zero POR falta de preço é distinguível de custo zero por falta de token"* | ✅ |
| **2.2.4** | falha ao gravar **nunca** derruba a chamada de IA | 6 asserções; **M5** mata 4 no core **e 1 em `apps/web`** | ✅ |

O AC-2.2.4 pede *"teste de sabotagem com o banco recusando insert"*. A sabotagem
está no nível certo: `apps/web/test/ai-usage-sink.test.ts` liga o
**`prismaUsageSink` de verdade** ao `reportarConsumo` do core com o Prisma
falhando, e prova que o erro é **visto** (`onErro`) e não sobe. A composição é a
real; só o Postgres é dublê — 🔵 **F4**, que segue aberto e segue não bloqueando.

### Feature 2.3 — o retrofit, agora com o raciocínio dentro

| AC | Afirmação | Evidência (3ª rodada) | Veredito |
|---|---|---|---|
| **2.3.1** | após `processJob`, UMA linha com `kind='scribe'` e `refId=draftId` | **27** asserções taggeadas (era 16), em 7 arquivos; a linha conferida campo a campo; **três** caminhos de "não gravar" com teste; e agora **12 asserções novas de `thinkingTokens`** nos dois provedores | ✅ **forte** |
| **2.3.2** | reprocessar gera SEGUNDA linha, e a franquia **não** debita de novo | 3 asserções, com o lado a lado em `apps/web`; **M7** mata 12 no core e **M7b** mata 3 no web — ver o refinamento em 5.3 | ✅ **forte** |
| **2.3.3** | suítes de `@repo/core` e de `apps/web` continuam verdes | 701 core + 570 web, exit 0; 7 asserções taggeadas. ⚠️ **O 🔵 F3 das rodadas anteriores foi FECHADO na SPEC**: o texto do critério não tem mais número, e o número do fechamento migrou para `suites_no_fechamento` | ✅ |
| **2.3.4** | `ai-usage:report <periodo>` imprime a soma por kind e por modelo | script roda, exit 0, com dados novos, dois `kind` e **a coluna de raciocínio** — seção 5.4 | ✅ |

#### A armadilha da segunda linha: a trava trava nas três rodadas

A SPEC avisou que um reviewer apressado lê "reprocessamento gera segunda linha"
como bug de duplicação. **Não é bug, e a trava trava.** A mutação **M7** aplica
exatamente o "conserto" que esse reviewer faria — dedupe por `refId` — e o
AC-2.3.2 morre, nomeado, nas três rodadas.

---

## 5. Mutação e sabotagem — a parte que vale o gate

Suíte verde não prova nada sozinha. **16 mutações**, todas escritas e revertidas
nesta rodada, com `md5` conferido contra cópia tirada antes de qualquer edição.
As 8 clássicas foram refeitas do zero; 8 são novas, e existem por causa do que
mudou entre a 2ª e a 3ª rodada.

### 5.1 O quadro completo

| # | Mutação | Alvo | 1ª | 2ª | **3ª rodada** |
|---|---|---|---|---|---|
| **M1** | `contagemUtil` perde as guardas (`Math.trunc(valor as number)`) | `contracts/ai-usage.ts` | 3 | 3 | **7 em `contracts`, 0 em `core`** |
| **M2** | arredondar **por componente** em vez de no fim | idem | 1 | 1 | **1** — *"quatro frações somam 1 e não 0"* |
| **M3** | `effectiveFrom <= instante` → `<` | idem | 1 | 1 | **1** — a borda exata |
| **M4** | desempate vira ordem da lista (`empatados[0]`) | idem | 1 | 1 | **1** — o desempate por MAIOR id |
| **M5** | `try/catch` de `reportarConsumo` removido | `core/ports/usage-sink.ts` | 4 | 4 | **4 no core + 1 no web** |
| **M6** | `temContagem` sempre `true` | idem | **0 🟡** | 1 | **1** — o teste do B378 |
| **M7** | dedupe por `refId` em `reportarChamadaDeIa` | idem | 3 | 3 | **12 no core, 0 no web** |
| **M8** | (banco) `GRANT INSERT,UPDATE,DELETE ON "AiModelPrice"` | Neon dev | reprova | reprova | ⛔ **bloqueada pelo sandbox** |
| **M9** | ☠️ `thinkingTokens` vira **quinta parcela de custo** | `contracts/ai-usage.ts` | — | — | **1 em `contracts` + 3 em `core`** |
| **M10** | ☠️ Gemini volta a ignorar `thoughtsTokenCount` | `core/adapters/gemini-llm.ts` | — | — | **4 no core, 0 no web** |
| **M11** | ☠️ Anthropic **soma** `thinking_tokens` ao `output_tokens` | `core/adapters/anthropic-llm.ts` | — | — | **2** |
| **M12** | ☠️ o default `?? "gemini-2.0-flash"` de volta no construtor | `core/adapters/gemini-llm.ts` | — | — | **1** |
| **M13** | corpo do provedor vazando **por dentro** da dica | `provider-http-hint.ts` + call site | — | — | **2** (e a **lint passa** — ver 5.5) |
| **M13b** | corpo do provedor vazando **no próprio `throw`** | `core/adapters/gemini-llm.ts` | — | — | **4** (e a **lint passa** — ver 5.5) |
| **M14** | o sink de produção para de repassar `thinkingTokens` | `apps/web/lib/ai-usage.ts` | — | — | **1** |
| **M15** | `reportarChamadaDeIa` para de repassar `thinkingTokens` | `core/ports/usage-sink.ts` | — | — | **5** |
| **M16** | o muro append-only de `AiCallUsage` afrouxa para só `DELETE` | `db/scripts/tabelas-so-leitura.mts` | — | — | **1** (e o guard de catálogo **passa** — ver 5.6) |
| | | | 7/8 | 8/8 | **16 de 16** |

### 5.2 ☠️ A mutação que a regra nova do `AGENTS.md` existe para pegar (M9)

A regra que entrou nesta árvore diz: **"a trava mora no PACOTE onde o
comportamento mora"**, e o lastro dela é justamente esta mutação — na entrega
original, `thinkingTokens` virando parcela de custo matava **ZERO** testes em
`@repo/contracts`, a camada dona da aritmética, porque nenhum teste de mesa
passava o campo. A proteção existia só no adapter.

**Medido nesta rodada, com os 2 testes de mesa que o coder acrescentou:**

```
$ pnpm --filter @repo/contracts test --run          # ← só o pacote DONO
  × montarConsumoDeChamada > thinkingTokens NÃO entra no custo
                             — é subconjunto de outputTokens @spec:AC-2.3.1
  Tests  1 failed | 518 passed (519)
```

Um teste, mas **no pacote certo** — e a regra é exatamente essa: quem mexe em
`contracts` e roda só `contracts` é avisado. Em `@repo/core` a mesma mutação mata
outros 3, que é a camada de **adição** que a regra descreve, nunca a de
substituição. **A regra nova está coberta, e coberta pelo método que ela própria
prescreve** (mutar a peça e rodar só a suíte do dono).

### 5.3 ☠️ A polaridade invertida entre provedores — os dois lados mordem

É a assimetria que alguém "uniformiza" sem querer, e por isso vale medir os dois
sentidos separadamente:

```
M10 — Gemini deixa de somar thoughtsTokenCount:
  × a MEDIÇÃO REAL de 2026-08-20 vira 112 tokens de saída, não 1
  × `thinkingTokens` NÃO é uma quinta parcela — o custo ignora o campo
  × modelo que só pensou e não respondeu ainda é chamada MEDIDA
  × Gemini: o raciocínio nunca excede a saída, porque está dentro dela

M11 — Anthropic passa a somar thinking_tokens (o "vamos deixar igual"):
  × `outputTokens` é o `output_tokens` PURO, sem somar `thinking_tokens`
  × raciocínio IGUAL à saída é o limite legítimo, não violação
```

Os dois lados morrem, cada um com o teste que fala do **seu** provedor. A
invariante `thinkingTokens <= outputTokens` tem trava própria nos dois, e o caso
de borda (raciocínio **igual** à saída, que é legítimo e não violação) tem teste
nomeado — é ele que morre quando alguém soma na Anthropic.

**O refinamento do M7, que corrige uma frase da 2ª rodada.** O relatório anterior
disse que a distinção do reprocessamento está gravada *"em dois níveis: no core e
no `apps/web`"*. É verdade, mas os dois níveis prendem **pontos de inserção
diferentes**, e isso agora está medido:

- dedupe em `reportarChamadaDeIa` (core) → **12 mortos no core, ZERO no web**;
- dedupe dentro do `prismaUsageSink.record` (web) → **3 mortos no web**.

O teste lado a lado do `apps/web` chama `prismaUsageSink.record` **direto**, sem
passar pelo core — por isso não vê o primeiro. Não é furo: é defesa em
profundidade de verdade, com as duas portas cobertas. Mas a frase da 2ª rodada
sugeria redundância onde há **complementaridade**, e a diferença importa para
quem for mexer nisso.

### 5.4 ☠️ O default do Gemini — e a trava invertida que quase passou

Esta é a **terceira ocorrência** desta família nesta base, e o coder deixou o
aviso escrito no próprio teste. Confirmei os dois lados:

```
Versão FINAL do teste — vi.stubEnv("GEMINI_MODEL", undefined):
  M12 aplicada  →  × sem `model` e sem GEMINI_MODEL → LLMError na construção
                   Tests  1 failed | 700 passed (701)          ☠️ MORDE

Versão INVERTIDA — vi.stubEnv("GEMINI_MODEL", ""):
  M12 aplicada  →  Tests  16 passed (16)                       ☠️ VERDE COM O DEFEITO
```

String vazia **não é nullish**: o `??` para nela e o terceiro operando nunca
roda. Reproduzi o falso verde de propósito, no arquivo de teste, e restaurei —
`md5` conferido. **A versão que está na árvore é a que morde.**

### 5.5 A prova do entregável — refeita, e agora com raciocínio no meio

O **entregável** do sprint diz: *"…existe uma linha em `AiCallUsage` com
provider, modelo, tokens e `costMicros` calculado pelo preço vigente — e `SELECT
sum(costMicros)` do mês devolve um número que bate com a conta feita à mão."*

As duas tabelas estavam com **0 linhas** no dev (como na 1ª rodada — o script
correndo contra o vazio imprime `R$ 0,0000`, que passa por verde e não prova
soma nenhuma). Refiz com **preço, período e chamadas novos** (`2097-05`, período
impossível para nenhum `DELETE` alcançar dado real), montando as linhas com a
**aritmética real** de `@repo/contracts` e conferindo contra conta escrita à parte:

```
  scribe     in=6     out=112  think=111 cw=0   cr=0     ->    908 micros
  assistant  in=3000  out=900  think=600 cw=200 cr=1000  -> 13.900 micros
  ai_import  in=50000 out=1500 think=0   cw=0   cr=0     ->112.000 micros

  CONTA A MAO : 126808 micros
  SUM NO BANCO: 126808 micros (3 linhas)
  BATE? SIM
  raciocinio somado: 711 de 2512 tokens de saida — invariante think <= out: OK
```

A primeira linha **é a medição real da B388** (`6 / 1 candidato / 111
pensamentos`). Vale escrever o que ela custa dos dois jeitos, porque é o tamanho
do defeito que este sprint fechou: com a soma, **908 micros**; sem ela (o código
de antes), `6×2.000.000 + 1×8.000.000` = **20 micros**. **45× menos**, numa única
chamada, e nada quebrava.

E o `ai-usage:report`, com dados, agrega certo, separa por kind e por modelo, e
trata o raciocínio como o que ele é:

```
📊 Consumo de IA MEDIDO — período 2097-05
   ⚠️  `raciocínio` está DENTRO de `saída`, não ao lado — é quanto da saída
      cobrada o modelo gastou pensando. Somar as duas conta duas vezes.
      Linhas anteriores a 2026-08-20 trazem 0 aqui porque a coluna não
      existia: 0 nelas significa "não medido", não "não pensou".

Por TIPO DE CHAMADA (`kind`):
                    chamadas   entrada     saída  └─ raciocínio   cache      custo
   ai_import               1    50.000     1.500             0        0  R$ 0,1120
   assistant               1     3.000       900           600    1.200  R$ 0,0139
   scribe                  1         6       112           111        0  R$ 0,0009

   gate-r3/modelo-r3       3    53.006     2.512           711    1.200  R$ 0,1268
   TOTAL do período: R$ 0,1268 (126.808 micros)
```

Conferido linha a linha: entrada `53.006 = 50000+3000+6` · saída
`2.512 = 1500+900+112` · raciocínio `711 = 600+111` · cache `1.200 = 200+1000` ·
total idêntico à conta à mão. **A distinção "0 porque não pensou" × "0 porque não
media" está escrita no rodapé do próprio script** — é o tipo de honestidade que
impede um painel de mentir por omissão. Dados removidos ao fim
(`AiCallUsage=0 AiModelPrice=0`).

O que isso **não** prova: a cadeia foi exercida do `AiModelPrice` até o `sum`,
com schema, RLS e script reais, mas o `prismaUsageSink` de produção não foi
acionado por um `processJob` de verdade (exigiria chamada real ao provedor).

### 5.6 ☠️ A contenção da B373 — cobrada com ceticismo, e o resultado é misto

O pedido era desconfiar do `provider-http-hint.ts`, porque *"a lint só olha a
linha do `throw`"*. Desconfiei, e achei mais do que o esperado.

**M13 — o vazamento por dentro** (a mutação que o próprio docblock do arquivo
prevê: interpolar `await res.text()` numa das frases da dica):

```
$ node scripts/check-provider-error-body.mjs
✓ check-provider-error-body: 20 adapter(s) sem o padrão da B373     ← LINT PASSA
$ pnpm --filter @repo/core test --run
  × a dica é CONSTANTE: o mesmo status produz o mesmo texto, venha o corpo que vier
  × o 404 que o dono levou agora chega com o próximo passo junto
  Tests  2 failed | 699 passed (701)                                 ← O TESTE PEGA
```

**M13b — o vazamento pela porta da frente**, que é o padrão original da B373
(`${await res.text()}` interpolado no próprio `throw`):

```
$ node scripts/check-provider-error-body.mjs
✓ check-provider-error-body: 20 adapter(s) sem o padrão da B373     ← ☠️ LINT PASSA
  × o corpo da resposta do Google NÃO aparece na mensagem, mesmo com PHI dentro
  × o 404 que o dono levou agora chega com o próximo passo junto
  × a dica é CONSTANTE: …
  × o corpo do erro do provedor NÃO entra na mensagem @spec:AC-4.1 @spec:AC-4.2
  Tests  4 failed | 697 passed (701)                                 ← 4 TESTES PEGAM
```

**A contenção está de pé — mas quem a segura é o teste, não a lint.** E o motivo
de a lint falhar é um furo **não declarado** entre os quatro que ela lista: ela
casa **linha a linha**, e o regex exige `throw new XError(` e o template literal
**na mesma linha**. O `throw` do `gemini-llm.ts` era de uma linha só antes deste
sprint (`throw new LLMError(\`Gemini HTTP ${res.status}.\`);`) e **passou a ser
multilinha nesta entrega**, ao ganhar a dica — ou seja, **a mudança deste sprint
tirou o arquivo do alcance da própria trava**, em silêncio. Hoje há **16 sites de
`throw` multilinha em 9 adapters** fora da varredura. Vira o 🟡 **F10**.

**Uma nuance menor, mas é a que eu queria ter encontrado antes de confiar** (🔵
**F11**): o teste que carrega **PHI** usa status **400** — o único que **não tem
dica**, e por isso cai no `return ""` antes de qualquer concatenação. Ele pega o
vazamento no `throw` (M13b) e **não pega** o vazamento por dentro da dica (M13).
Quem pegou o M13 foi o teste de constância, no 429, que não carrega PHI. A
cobertura existe inteira, mas está repartida entre dois testes e **nenhum
exercita "dica presente + corpo com PHI" no mesmo caminho** — que é a combinação
que a produção realmente terá num 404 ou num 429.

### 5.7 O muro append-only, e por que a lista precisa de trava própria (M16)

`M16` afrouxa `AiCallUsage` de `["UPDATE","DELETE"]` para `["DELETE"]` em
`tabelas-so-leitura.mts`:

```
$ RUN_DB_TESTS=1 pnpm --filter @repo/db test --run test/append-only-tem-muro.test.ts
  × toda tabela declarada APPEND-ONLY está em TABELAS_SO_LEITURA sem UPDATE/DELETE
    @spec:AC-2.1.3
  Tests  1 failed | 1 passed (2)
$ pnpm --filter @repo/db exec tsx scripts/check-app-write-grants.mts
  GUARD EXIT=0                                                     ← ☠️ o guard PASSA
```

O guard de catálogo passa **porque a lista é o INPUT dele**: enfraquecer a lista
enfraquece o guard sem nenhum sinal. É exatamente por isso que o guard de classe
(que lê o `schema.prisma` e compara com a lista) precisa existir, e ele tem
**piso anti-vácuo** — um teste que assere que a varredura acha tabelas antes do
outro afirmar que todas estão cobertas. Desenho certo, e agora **medido**.

---

## 6. Achados — estado final de cada um, nas três rodadas

| | Achado | 1ª | 2ª | **3ª** |
|---|---|---|---|---|
| **F1** | `@repo/core check-types` em exit 2 (8 erros TS2345) | 🔴 | ✅ B377 | ✅ segue fechado |
| **F2** | `temContagem` sobrevivia a `return true` | 🟡 | ✅ B378 | ✅ segue morrendo |
| **F3** | AC-2.3.3 citava "as 519 asserções", e eram 678 | 🔵 | 🔵 (envelheceu de novo: 677→678) | ✅ **FECHADO na SPEC** — o número saiu do critério |
| **F4** | AC-2.2.4 provado com Postgres dublê | 🔵 | 🔵 | 🔵 **inalterado** |
| **F5** | o entregável nunca tinha sido exercido | 🔵 | 🔵 (exercido 2×) | ✅ exercido 3×, agora com raciocínio |
| **F6** | flake de contenção no `DIV4` | 🟡 | 🟡 | ✅ virou **B379**; não reapareceu sem paralelismo |
| **F7** | causa estrutural: `@repo/core` fora do CI | 🟡 | 🟡 | 🟠 **ESCALADO — ver F9** |
| **F8** | AC-2.3.4 sem rede automatizada | 🔵 | 🔵 | 🔵 **agravado** (mais uma coluna para errar) |
| **F9** | **o CI não roda as suítes que travam este sprint** | — | — | 🟡 **NOVO, e é o mais caro** |
| **F10** | **a lint da B373 tem um quinto furo não declarado — e este sprint entrou nele** | — | — | 🟡 **NOVO** |
| **F11** | **o teste com PHI está no único status sem dica** | — | — | 🔵 **NOVO** |
| **F12** | **"falha barulhenta no arranque" não é o que a fiação faz** | — | — | 🟡 **NOVO** |

### 🟡 F9 — o CI não roda nenhuma das suítes que travam este sprint

A F7 das rodadas anteriores dizia que `@repo/core` não é typechecado no CI. Medi
o escopo inteiro nesta rodada, e o buraco é maior: `.github/workflows/ci.yml`
roda **`lint` + `check-types` + `test` de `admin` e de `web`, e mais nada**.

Não rodam no CI: os **701** testes de `@repo/core`, os **519** de
`@repo/contracts`, os **142** de `@repo/db`, o `check-types` desses três, o
`check-spec-tags.mjs` e o `check-provider-error-body.mjs`.

**Traduzido em mutação, que é a régua que interessa: das 16 mutações desta
rodada, 12 passariam pelo CI com o defeito dentro.** As duas carro-chefe da B388
foram medidas contra a única suíte que o CI roda:

```
M10 (Gemini volta a ignorar o raciocínio) → apps/web: 570 passed | 6 skipped ✅ VERDE
M9  (raciocínio vira parcela de custo)    → apps/web: 570 passed | 6 skipped ✅ VERDE
```

Ou seja: **o defeito que custou a B388, e o defeito oposto que cobraria o
pensamento duas vezes, ambos entram por PR com o CI verde.** Toda a malha que
este gate acabou de validar vive fora do pipeline. Ela só é executada por um
agente rodando um gate à mão — o que não é rede, é sorte com testemunha.

**Isto mantém o gate 🟢, e vou ser explícito sobre a fronteira**, pelo mesmo
critério da 2ª rodada: o gate mede *esta entrega* contra *estes criteria*, e nesta
árvore não há nada vermelho. Escopo de pipeline é decisão de infra do dono, e
reprovar o `backend-developer` por uma configuração que não é dele seria usar o
gate para forçar decisão que não me cabe. O que me cabe é dizer o risco sem
suavizar, e o número acima é o risco: **12 de 16**.

### 🟡 F10 — a lint da B373 não pega `throw` multilinha, e este sprint entrou no furo

Detalhe e evidência em 5.6. O arquivo declara honestamente quatro furos
(indireção, `res.body`/SDK, "não sabe o que é PHI", escopo de pasta). **O quinto
não está lá**: casamento por linha. Como o `throw` do `gemini-llm.ts` virou
multilinha **nesta entrega**, o efeito prático é que a trava parou de cobrir o
adapter que ela nasceu para cobrir, sem nenhum sinal. Somado à F9 (a lint nem
roda no CI), a proteção efetiva da B373 hoje é **só o teste**.

Não bloqueia: os testes pegam os dois vetores, e o texto do médico continua sendo
constante do catálogo (`draftFailureMessage` nunca deriva do texto do erro —
conferido).

### 🟡 F12 — "falha barulhenta no arranque" não é o que a fiação faz

O docblock do `gemini-llm.ts` justifica a remoção do padrão assim: *"erro de
configuração no arranque acontece antes de qualquer paciente entrar na sala; 404
no `structure()` acontece depois"*. **A fiação não entrega essa troca.**

`GeminiLLMAdapter` é construído em um único lugar de produção —
`apps/web/lib/scribe-services.ts:78`, dentro de `buildLLM()` —, que é chamado
**por job**, no worker, e que tem um `☠️ NÃO MEMOIZE ESTA FUNÇÃO` escrito em cima
(por uma razão correta e diferente). Não há construção em tempo de import, nem
checagem de env no boot. E `resolveLLMChoice` devolve `gemini` incondicionalmente
quando `LLM_ADAPTER=gemini`, **inclusive em produção**.

Consequência: com `LLM_ADAPTER=gemini` e `GEMINI_MODEL` ausente, o `LLMError`
estoura **dentro do worker, no primeiro job** — exatamente onde o `HTTP 404`
estourava, depois de o ASR já ter sido pago e com o médico esperando. **A
mensagem melhorou muito** (nomeia a variável, o comando de listagem e a armadilha
do `ListModels`), e isso é ganho real. O que **não** aconteceu é a antecipação da
falha, que é como a decisão está justificada no código e na `docs/ENVS-POR-APP.md`.

Registro como 🟡 e não como 🔵 por causa de uma regra desta casa que o próprio
arquivo invoca duas linhas acima: *comentário que nomeia a peça errada é pior que
comentário nenhum, porque fecha a busca*. Quem ler aquele bloco vai acreditar que
um deploy sem `GEMINI_MODEL` quebra no arranque, e vai deixar de conferir a env.
O conserto é de uma linha de texto — ou de uma checagem de env de verdade no
boot, se a troca prometida for a desejada. **Decisão do dono**, seção 9.

### Sobre `deepseek-intent` e Deepgram — lacunas conhecidas, não redescobertas

Seguem em aberto por decisão do dono, e o efeito sobre a **D110** não mudou: o
total do painel é um **piso**, não o custo. Com `DEEPSEEK_API_KEY` desligada,
piso = total. O Deepgram é o mais caro dos dois em potencial: `AGENTS.md` agora
registra que **ninguém sabe se o ASR é 10% ou 80% do custo do scribe** — e
enquanto não souber, o painel de custo de IA responde metade da pergunta que ele
parece responder.

---

## 7. Cobertura por tag (3ª rodada)

`node scripts/check-spec-tags.mjs` cobra a **forma** (toda tag no título de um
`it`) e passa. A **distribuição** é medida aqui — é ela que revela AC sem teste:

| AC | 1ª | 2ª | **3ª** | Onde | Situação |
|---|---:|---:|---:|---|---|
| 2.1.1 | 0 | 0 | **0** | — | ⚠️ propriedade de artefato — inspeção + hook |
| 2.1.2 | 9 | 9 | **9** | `db/test/ai-usage.rls.test.ts` | ✅ |
| 2.1.3 | 1 | 1 | **3** ⬆ | + `db/test/append-only-tem-muro.test.ts` | ✅ **duas travas de código** + M16 |
| 2.1.4 | 0 | 0 | **0** | — | ⚠️ verificado por comando (`admin lint`) |
| 2.1.5 | 0 | 0 | **0** | — | ⚠️ propriedade de artefato — inspeção |
| 2.2.1 | 8 | 8 | **8** | `contracts/src/ai-usage.test.ts` | ✅ |
| 2.2.2 | 6 | 6 | **6** | idem | ✅ |
| 2.2.3 | 6 | 6 | **6** | idem | ✅ |
| 2.2.4 | 6 | 6 | **6** | `core/ports/usage-sink.test.ts` | ✅ |
| 2.3.1 | 15 | 16 | **27** ⬆⬆ | core + web (7 arquivos), com `thinking-tokens.test.ts` | ✅ |
| 2.3.2 | 3 | 3 | **3** | core + `web/ai-usage-franquia-lado-a-lado.test.ts` | ✅ |
| 2.3.3 | 7 | 7 | **7** | core + web | ✅ |
| 2.3.4 | 0 | 0 | **0** | — | ⚠️ verificado por execução com dados (5.5) |
| **total** | 61 | 62 | **75** | **11 arquivos** | |

**Os 4 AC com zero tag não são iguais entre si**, e a distinção segue valendo:

- **2.1.1 e 2.1.5 são propriedades de artefato** (como a migration foi gerada; o
  que está escrito no cabeçalho). Teste de unidade não é a ferramenta; inspeção +
  hook é. **Não conto como dívida.**
- **2.1.4 tem rede permanente** mesmo sem tag: `admin lint` roda no CI — e é um
  dos poucos deste sprint que roda mesmo (F9).
- **2.3.4 não tem rede nenhuma, e piorou.** Se alguém quebrar o
  `ai-usage-report.mts`, nada avisa; foi o único AC que precisei provar à mão nas
  três rodadas. E agora o script tem **uma coluna a mais** para errar — a de
  raciocínio, cuja regra ("está DENTRO da saída") é justamente a que se erra
  somando. A conta da seção 5.5 serve de fixture pronta. **É a dívida de
  cobertura que sobra deste sprint.**

---

## 8. Veredito de arquitetura — três faixas

A pergunta é se `AiCallUsage`, sendo **append-only por chamada**, aguenta.

**Volumetria.** Cresce com chamadas de IA, não com usuários. Hoje: scribe (≈1 por
consulta, +1 por reprocessamento) e importação. Com o assistente (sprints 4–5) o
laço de ferramenta multiplica — a D120 registra que é **por chamada, não por
turno**, e uma pergunta com 3 saltos de ferramenta são 4 linhas.

**Tamanho da linha.** **15** colunas estreitas (8 inteiros depois da B388, 6
textos curtos, 1 timestamp) ≈ 150–200 bytes com overhead. Sem `TEXT` livre — e o
comentário na allowlist do admin trava isso explicitamente ("não existe campo
onde caiba texto do usuário"). A coluna nova é `INTEGER NOT NULL DEFAULT 0`:
`ADD COLUMN` instantâneo no PG 11+, sem rewrite, e não muda a faixa.

| Faixa | Limite | Onde estamos |
|---|---|---|
| 🟢 **Confortável** | até ~10 M linhas (≈2 GB); os 3 índices servem as duas leituras previstas (`tenantId+period` para a clínica, `period+kind` para o painel) | **aqui**. 22 clínicas; **0 linhas** em dev depois da limpeza. Mesmo com o assistente ligado e 4 linhas por pergunta, são anos de folga |
| 🟡 **Atenção** | soma do mês passa de ~1 s, ou a tabela passa de ~50 M linhas | gatilho: `sum(costMicros)` por período varrendo o índice inteiro. Ação: agregado materializado por `period`+`kind`+`tenantId`, atualizado no fechamento do mês — **não** recalcular custo (a D110 proíbe: o custo é carimbado na escrita) |
| 🔴 **Agir** | retenção infinita domina o storage do Neon, ou a soma vira gargalo de tela | ação: particionar por `period` ou arquivar frio (>12 meses). `period` já é `TEXT AAAA-MM`, o que torna o particionamento barato — **acerto de desenho, e vale registrar como tal** |

**Nenhum gatilho de escala disparado neste sprint.** O que eu observaria antes
dos outros: o número de linhas por **pergunta do assistente** quando o sprint 5
entrar — é ele, e não o número de clínicas, que muda a inclinação da curva.

**Um dado novo de arquitetura que a B388 trouxe, e que vale mais que a
volumetria**: a medição real mostra `gemini-3.5-flash` gastando **624 tokens de
raciocínio para a mesma saída** que os `lite` entregam com 0 — 796 tokens totais
contra 185. Agora que `thinkingTokens` é gravado, essa comparação deixa de ser
uma medição de bancada e vira **série histórica**: a pergunta "vale trocar de
modelo?" passa a ter resposta no banco. É a primeira consequência prática da
coluna, e ela justifica a coluna sozinha.

Custo de request a registrar (inalterado): cada chamada de IA que grava consumo
faz **uma consulta a mais** (`precosVigentes`, indexada) e **um INSERT**.
Carregar preço sob demanda — e só depois de haver contagem de token — está certo:
o Neon é cobrado por hora de compute.

---

## 9. Resumo para quem decide

**Entreguei**:

- Os **13 criteria** rodados um a um na 3ª rodada, do zero — `pnpm --filter
  @repo/contracts|@repo/core|web test --run` e `RUN_DB_TESTS=1 pnpm --filter
  @repo/db test --run`, com `check-types` e `lint` dos quatro pacotes.
- **16 mutações**, 8 refeitas e 8 novas, **16 de 16 matando teste** — inclusive a
  que a regra nova do `AGENTS.md` exige que morra **em `@repo/contracts`**
  (`pnpm --filter @repo/contracts test --run` com M9 aplicada: `1 failed`).
- A **trava invertida do `GEMINI_MODEL` verificada nos dois sentidos**: a versão
  final morde (`1 failed`), a versão com `""` fica verde com o defeito de volta
  (`16 passed`).
- A contenção da **B373 cobrada por dois vetores** (M13 por dentro da dica, M13b
  no `throw`) — os testes pegam os dois; a lint não pega nenhum.
- O **entregável exercido com dados novos**: `CONTA A MAO 126808 = SUM NO BANCO
  126808`, com `ai-usage:report 2097-05` agregando por kind e por modelo, e os
  dados removidos ao fim (`AiCallUsage=0 AiModelPrice=0`).
- **576 de 576 em `apps/web`** — os 6 `skipped` rodados à parte com
  `RUN_DB_TESTS=1`, coisa que nenhuma rodada anterior fez.
- Cobertura por tag remedida (**75 asserções em 11 arquivos**) e o veredito de
  arquitetura em 3 faixas.

**Decisões que tomei sozinho**:

- **Não rodei carga (passos 3 e 4)** — o sprint não acrescenta caminho de
  request. Se eu estiver errado, o que muda: nada neste sprint, mas o sprint 4
  (rota de streaming) precisa de carga de verdade e não herda nada daqui.
- **Não paralelizei nenhuma suíte**, aceitando rodada mais lenta, por causa da
  B379. Se eu estiver errado, o custo foi só tempo.
- **Semeei e removi dados sintéticos** em `2097-05`, período impossível, para o
  `DELETE` não alcançar nada real. Conferido ao fim: as duas tabelas em 0.
- **Classifiquei F9 e F12 como 🟡 e não como bloqueio.** A justificativa de
  fronteira está na seção 6. Se você discordar, o veredito vira 🔴 sem nenhuma
  outra medição mudar — é decisão de escopo, não de evidência.
- **Contei o AC-2.1.3 como ✅ mesmo com metade herdada da 2ª rodada**, porque a
  outra metade tem três evidências independentes nesta árvore e os artefatos
  medidos são byte a byte os mesmos. Se você achar que herança não conta, este
  critério cai para ⚠️ e o gate vira 🔴 — e o conserto é uma permissão, não código.
- **Não abri bug para F9, F10, F11 nem F12.** Gate mede e não conserta, e a
  numeração é sua.

**Preciso que você faça**:

1. **Decidir o escopo do CI (F9)** — hoje ele roda `lint`/`check-types`/`test` só
   de `admin` e `web`; **12 das 16 mutações deste gate passariam verdes**,
   incluindo as duas da B388. O que decidir: acrescentar `@repo/core`,
   `@repo/contracts` (e `check-spec-tags` + `check-provider-error-body`) ao
   workflow, ou registrar por escrito que a malha do custo é validada só por gate
   manual. Recomendo o primeiro, **antes do sprint 3**, que mexe em
   `packages/core` de novo.
2. **Decidir o texto do `gemini-llm.ts` e do `ENVS-POR-APP.md` (F12)** — a
   promessa de "falha no arranque" não se cumpre: `buildLLM` roda por job. Ou
   corrigir a frase (dizer que a falha é no primeiro job, com mensagem acionável,
   que é o ganho real), ou implementar de fato uma checagem de env no boot, se a
   antecipação for o que você quer comprar.
3. **Decidir sobre a lint da B373 (F10)** — declarar o quinto furo (casamento por
   linha) junto dos outros quatro, ou fazê-la varrer por bloco. Hoje há **16
   `throw` multilinha em 9 adapters** fora do alcance dela, e o `gemini-llm.ts`
   entrou nessa lista **nesta entrega**.
4. **Decidir se quer o AC-2.1.3 remedido do zero** — a sabotagem de `GRANT` em
   dev foi barrada pelo classificador do sandbox. Se quiser a metade "reprova
   ANTES" medida nesta árvore, é uma regra de permissão de `Bash` para
   `GRANT`/`REVOKE` em dev; sem ela, o critério fica com o pedaço herdado da 2ª
   rodada, declarado na seção 4.
5. **Decidir o `deepseek-intent` e o Deepgram** — dar-lhes `kind` e medi-los, ou
   registrar por escrito que o total do painel é **piso** enquanto existirem. O
   sprint 7 vai desenhar tela sobre esse número, e o `AGENTS.md` já registra que
   ninguém sabe se o ASR é 10% ou 80% do custo do scribe.
6. **Decidir se o AC-2.3.4 ganha teste** (F8) — é o único critério sem rede
   automatizada nas três rodadas, e agora com uma coluna a mais para errar. A
   conta da seção 5.5 é fixture pronta.

---

## 10. Estado da árvore

Conferido ao fim da 3ª rodada, depois de todas as 16 mutações, da semeadura e da
limpeza, **antes** de escrever este relatório:

```
$ git diff | git hash-object --stdin
75a1d7ceb4f1205f579bbf726bd0556f4633cdc5   # idêntico ao baseline desta rodada
$ git status --porcelain | wc -l
22                                          # idêntico ao baseline desta rodada
```

**Os dois indicadores, e não só o primeiro** — `git diff` não enxerga untracked,
e foi assim que resíduo passou despercebido hoje.

Cada arquivo de produção conferido por `md5` contra a cópia tirada antes da
primeira mutação:

```
OK  packages/contracts/src/ai-usage.ts
OK  packages/core/src/ports/usage-sink.ts
OK  packages/core/src/adapters/gemini-llm.ts
OK  packages/core/src/adapters/anthropic-llm.ts
OK  packages/core/src/adapters/provider-http-hint.ts
OK  apps/web/lib/ai-usage.ts
OK  packages/db/scripts/tabelas-so-leitura.mts
OK  packages/core/src/adapters/gemini-llm.test.ts   (mutado para provar a trava invertida)
```

Nenhum arquivo temporário sobrou: `ZZ-sab3.mjs` e `ZZ-e2e3.mts` apagados, busca
por `ZZ-*` volta vazia. Banco de dev com `AiCallUsage=0`, `AiModelPrice=0` e
`has_table_privilege('zyma_app','AiModelPrice','INSERT') = false`. Suítes
reconferidas verdes **depois** de tudo: 519 / 701 / 570+6 / 142.

**Nenhum commit feito. Nada em produção foi tocado. Nenhuma migration criada ou
editada.** A única alteração intencional posterior à medição acima é **este
arquivo** — o que leva `git status` a 23 entradas e muda o hash do diff, e está
dito aqui para o próximo leitor não achar que a árvore andou sozinha.

---

## Veredito final

# 🟢 PASSA

**13 de 13 acceptance criteria com evidência**, e **16 de 16 mutações matando
teste** numa árvore que mudou em cinco frentes desde a rodada anterior.

O que esta rodada acrescenta de substantivo:

- **A polaridade invertida entre provedores está travada dos dois lados.** Gemini
  somando o raciocínio e Anthropic **não** somando — o "vamos deixar igual" mata
  teste nos dois sentidos, com a invariante `thinkingTokens <= outputTokens` e o
  caso de borda (raciocínio igual à saída) nomeados.
- **A regra nova do `AGENTS.md` está coberta pelo método que ela prescreve**: a
  mutação que faz `thinkingTokens` virar parcela de custo mata teste **rodando só
  `@repo/contracts`**, o pacote dono da aritmética — que era exatamente onde ela
  matava zero na entrega.
- **A trava invertida do `GEMINI_MODEL` foi verificada nos dois sentidos**, e a
  versão que está na árvore morde. Terceira ocorrência desta família nesta base,
  e a primeira que não passou.
- **O entregável foi exercido com o defeito da B388 no meio**: a chamada real
  custa 908 micros com a soma e custaria 20 sem ela.

**Ressalvas que seguem abertas e não bloqueiam**, em ordem de custo: o **CI não
roda 12 das 16 travas** que este gate acabou de validar (🟡 **F9**); a promessa de
**"falha no arranque"** não é o que a fiação faz (🟡 **F12**); a **lint da B373**
ganhou um furo silencioso nesta própria entrega (🟡 **F10**); o teste com **PHI**
está no único status sem dica (🔵 **F11**); e o **AC-2.3.4** segue sem rede
automatizada pela terceira rodada seguida (🔵 **F8**).

E uma ressalva de método, dita porque omiti-la seria pior que o furo: a metade
"**reprova ANTES**" do **AC-2.1.3** não foi remedida nesta rodada — o
`GRANT`/`REVOKE` em dev foi **barrado pelo sandbox**, não dispensado por mim.

> Quem conserta é o `corrigir-bugs`; este gate mede e não conserta. Nenhum
> arquivo de produção foi tocado por mim em nenhuma das três rodadas.
