# Gate `testar-sistema:features` — Sprint 2 da **SPEC-ASSISTENTE-IA** (Medir o que já se gasta)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** A pasta atende mais de
> uma spec e os `2-*.md` já são do sprint 2 da `SPEC-PRE-PENTEST`
> (`2-testar-sistema-features.md`, `2-testar-sistema-falhas.md`,
> `2-conserta-design-ruim.md`, `2-sincronizar-docs.md`). O README da pasta
> prescreve o desempate: *prefixar a spec no nome do arquivo — não reaproveitar
> o número*. Escrever em `docs/gates/2-testar-sistema-features.md` teria
> **destruído** o gate da `SPEC-PRE-PENTEST`. Segundo caso real da regra, depois
> do sprint 1 desta mesma SPEC.

- **Data**: 2026-08-20 (duas rodadas no mesmo dia)
- **Skill**: `testar-sistema`, passo 1 (features contra a SPEC)
- **Quem rodou**: `qa-tester` (o coder foi o `backend-developer`; quem mede não é
  quem escreveu)
- **Árvore**: branch `feat/assistente-ia-s2-medir-custo`, sobre `9f541cb`, com o
  trabalho do sprint **não commitado**
- **Veredito**: 🟢 **PASSA** — 13 de 13 acceptance criteria com evidência, e
  **8 de 8 mutações mataram teste** na 2ª rodada (na 1ª foram 7 de 8)

> **`gates_razao` da SPEC**: *"database + migration + RLS + GRANT.
> `verificar-seguranca:full` porque toca fronteira de dado por tenant e grants de
> papel — o histórico deste repositório com tabela nova nascendo gravável
> exige."* Este relatório é o passo 1. Os gates `verificar-seguranca:full` e
> `testar-sistema:falhas` são arquivos irmãos e **ainda não rodaram**.

---

## 0. As duas rodadas — por que este relatório tem duas

Relatório de gate é o instantâneo de quem o rodou, e não se reescreve como se a
1ª rodada não tivesse existido. O que aconteceu, em ordem:

| | 1ª rodada | Entre elas | 2ª rodada |
|---|---|---|---|
| **Veredito** | 🔴 **REPROVA** | — | 🟢 **PASSA** |
| **Criteria** | 13/13 sustentados | — | 13/13 sustentados |
| **Mutações que mataram teste** | **7 de 8** | — | **8 de 8** |
| `@repo/core check-types` | **exit 2**, 8 erros | B377 | **exit 0** |
| `temContagem` (M6) | **sobreviveu** | B378 | **morre** |
| `@repo/core` testes | 677 | +1 | **678** |

**O que foi consertado entre as rodadas** (por outro agente, com aprovação
explícita do dono; registrado em `docs/BUGS.md`):

- **B377** (era o achado 🔴 **F1**): `tenantId: TENANT` acrescentado às 8
  chamadas de `processJob` em
  `packages/core/src/prontuario/consumo-medido.test.ts`.
- **B378** (era o achado 🟡 **F2**): teste novo no mesmo arquivo —
  `@spec:AC-2.3.1 resposta 200 com usageMetadata PRESENTE e VAZIA não grava`,
  com `stubGemini({})`.

**Conferi que o conserto não tocou produção**, e isso não é confiança: guardei
cópias dos arquivos de produção na 1ª rodada e comparei byte a byte na 2ª.

```
$ diff <cópia da 1ª rodada> packages/core/src/ports/usage-sink.ts
usage-sink.ts: IDENTICO a rodada 1 (producao intocada)
$ diff <cópia da 1ª rodada> packages/contracts/src/ai-usage.ts
ai-usage.ts: IDENTICO a rodada 1 (producao intocada)
```

A guarda `temContagem` está exatamente como eu a encontrei — o que mudou foi
**passar a existir um teste que a prende**. É a ordem certa: o defeito era de
cobertura, e o conserto foi de cobertura.

**A 2ª rodada foi remedida do zero.** Nenhum número foi reaproveitado — suítes,
13 criteria, as 8 mutações (inclusive as 7 que já haviam matado), cobertura por
tag e a prova do entregável, tudo rodado de novo, com dados novos. É o padrão da
2ª rodada do gate do sprint 4 da `SPEC-PRE-PENTEST`, e existe porque este
repositório já pagou caro por conciliar medição de árvores diferentes.

---

## 1. Passos que NÃO se aplicam, e por quê

Os passos 3 (carga) e 4 (stress de arquitetura) da skill **não foram rodados, e
não é omissão**. O sprint não acrescenta endpoint, não acrescenta processo
servindo requisição e não muda caminho de request: pendura um `INSERT` de uma
linha estreita no fim de uma chamada de IA que já leva de segundos a minutos.

Medir p95 disso produziria número com aparência de prova sobre uma operação que
não é o gargalo de nada. A carga entra quando existir a rota
`/api/assistant/stream` (sprint 4) e a tela de custo (sprint 7). O **veredito de
arquitetura em 3 faixas** está na seção 8 — ele foi produzido, porque "esta
tabela aguenta?" se responde por volumetria e não depende de k6.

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
| AC-2.3.2 | "consertar" a segunda linha do reprocessamento | a Zyma pagou duas vezes ao provedor e registra uma — o custo real fica invisível |
| AC-2.3.3 | `recordLlmUsage` sem sink muda de comportamento | o retrofit vira big-bang e as suítes existentes quebram |
| AC-2.3.4 | script que não soma | não há como conferir a fatura do provedor antes de existir tela |

Nenhum critério ficou sem as duas respostas.

---

## 3. Comandos da 2ª rodada, com a saída

Árvore parada. `git diff | git hash-object --stdin` = **`55a80b95…`** antes e
depois de todas as mutações e sabotagens.

| Comando | 1ª rodada | **2ª rodada** | Escopo |
|---|---|---|---|
| `pnpm --filter @repo/contracts test --run` | 517 passed, exit 0 | **517 passed / 24 arq.**, exit 0 | `@repo/contracts` |
| `pnpm --filter @repo/core test --run` | 677 passed, exit 0 | **678 passed / 54 arq.**, exit 0 | `@repo/core` |
| `pnpm --filter web test --run` | 570 + 6 skipped | **570 passed + 6 skipped / 59 arq.**, exit 0 | `apps/web` |
| `RUN_DB_TESTS=1 pnpm --filter @repo/db test --run` | 140 passed, 0 skipped | **140 passed, 0 skipped / 17 arq.**, exit 0 | `@repo/db` |
| **`pnpm --filter @repo/core check-types`** | **exit 2 — 8 erros** 🔴 | **exit 0 — 0 erros** ✅ | `@repo/core` |
| `pnpm --filter @repo/contracts check-types` | exit 0 | **exit 0** | `@repo/contracts` |
| `pnpm --filter web check-types` | exit 0 | **exit 0** | `apps/web` |
| `pnpm --filter @repo/core lint` · `contracts lint` · `web lint` | exit 0 | **exit 0** (os três) | — |
| `pnpm --filter admin lint` | exit 0 | **exit 0** | `apps/admin` |
| `node scripts/check-spec-tags.mjs` | exit 0 | **exit 0** | raiz |
| `check-app-write-grants.mts` | exit 0 | **exit 0** | catálogo real do Neon dev |
| `pnpm --filter @repo/db ai-usage:report` | exit 0 | **exit 0**, com dados | `@repo/db` |

**A régua do coordenador bate com a minha**: `@repo/core` **678 passed** e
`check-types` **exit 0**. Os 678 são os 677 da 1ª rodada + o teste do B378.

### ⚠️ `RUN_DB_TESTS=1` — skip não é verde, e aqui não houve skip

`packages/db` tem 104 testes atrás desse gate. Na 2ª rodada, com a variável:
**`140 passed, 0 skipped`**, 17 arquivos, `test/ai-usage.rls.test.ts` entre eles.
A prova de que a RLS rodou contra o Neon é o erro do próprio Postgres na saída,
que só existe se a policy estiver lá:

```
prisma:error Raw query failed. Code: `42501`.
Message: `ERROR: new row violates row-level security policy for table "AiCallUsage"`
```

### ⚠️ Uma reprovação intermitente que eu mesmo provoquei — e o que ela revelou

Na 1ª execução da suíte de `db` desta rodada eu disparei **quatro suítes em
paralelo** contra o mesmo Neon de dev. Resultado: **139 passed, 1 failed**.

```
× DIV4 — lastMessageAt sob concorrência
  > CONCORRENTE: duas respostas sobrepostas — a mais velha commita por último  5186ms
```

Rodada **sozinha**, a mesma suíte deu **140 passed** e o mesmo teste levou
**1502 ms** — contra 5186 ms sob contenção. É **flake sob carga**, não regressão,
e o teste **não é deste sprint** (`test/support-last-message-race.test.ts`, DIV4,
domínio de suporte). Registro como 🟡 **F6** na seção 6, e registro também que a
causa foi meu paralelismo: número medido com a bancada disputada não vale, e
quase virou um vermelho falso no relatório.

### ⚠️ B371 — pré-existente, e o que ela ainda esconde

`pnpm check-types` da RAIZ reprova por `site#check-types` × `@sentry/nextjs`.
É a **B371**, ambiental e anterior a este sprint — não é achado meu.

O que a 1ª rodada descobriu e **continua verdadeiro**: o CI
(`.github/workflows`, linhas 54–58) roda `check-types` só de `admin` e de `web`.
**`@repo/core` não é typechecado por ninguém no CI**, e o único comando que o
alcançaria — o da raiz, via turbo — já está vermelho por outro motivo. Foi
exatamente esse buraco que deixou a F1 chegar até mim. A **causa estrutural
segue aberta**; ver a seção 6 (🟡 **F7**) e a 9.

---

## 4. Os 13 criteria, um a um (2ª rodada)

`sprints[1]` tem **13** criteria (5 em 2.1, 4 em 2.2, 4 em 2.3), conferidos no
`.json` canônico. **62 asserções taggeadas** em 9 arquivos.

### Feature 2.1 — migration, RLS, índices e o REVOKE

| AC | Afirmação | Evidência (2ª rodada) | Veredito |
|---|---|---|---|
| **2.1.1** | migration pela forma OFFLINE, sem `--shadow-database-url` | cabeçalho traz o comando; `grep` não acha uso da flag em nenhum `migration.sql` nem no `package.json` (só a menção que **proíbe**); hook `.claude/hooks/bloqueia-reset-de-banco.mjs` presente; as duas migrations em `_prisma_migrations` (15:47:12 e 15:47:31) | ✅ **com ressalva** |
| **2.1.2** | tenant A não enxerga `AiCallUsage` de B, com `RUN_DB_TESTS=1` | 9 testes contra o Neon real, **0 skipped**, `42501` na saída | ✅ |
| **2.1.3** | guard reprova ANTES, passa DEPOIS | **provado nos dois sentidos, com DUAS travas independentes** — seção 5.2 | ✅ **forte** |
| **2.1.4** | `aiCallUsage`/`aiModelPrice` na allowlist; `admin lint` verde | ambos em `MODELS_PERMITIDOS` (`admin-access-rules.mjs:181-182`); `pnpm --filter admin lint` exit 0 | ✅ |
| **2.1.5** | cabeçalho traz a sequência de rollback | `20260820130000`: os dois `DROP TABLE IF EXISTS` na ordem, com a nota de que não há FK entre elas; `20260820130100`: o `GRANT …TO zyma_app` que desfaz o REVOKE | ✅ |

> **A ressalva do 2.1.1, dita sem maquiagem**: *como a migration foi gerada* não
> é falsificável depois do fato. Provo que o artefato é **consistente** com a
> forma offline, que a flag destrutiva não aparece em lugar nenhum e que o hook
> que barra o caminho perigoso está no lugar. Não é o mesmo que ter visto o
> comando rodar. Registro a diferença em vez de contá-la como prova completa.

**A armadilha do `tenantId` NULO está testada nos dois sentidos** — e é o ponto
mais bem construído da feature 2.1:

- a linha existe (semeada por cliente com BYPASSRLS no `DIRECT_URL`);
- **guard contra o caso vácuo**: um teste dedicado assere que ela está lá antes
  de os outros afirmarem que não aparece. Sem ele, os dois passariam com a linha
  nunca gravada — a doença do dublê que este repositório já pagou para aprender;
- é invisível a A **e** a B;
- e a clínica **não consegue gravá-la** (`WITH CHECK` recusa) — a regressão seria
  a clínica conseguindo se esconder da própria conta.

### Feature 2.2 — aritmética pura, port e gravação

| AC | Afirmação | Evidência (2ª rodada) | Veredito |
|---|---|---|---|
| **2.2.1** | `custoEmMicros` pura, mesa conferida à mão, 0 tokens = 0 e não `NaN` | 8 testes; **M1** mata 3, **M2** mata 1 | ✅ |
| **2.2.2** | maior `effectiveFrom` **≤** o instante; 3 preços, chamada no meio | 6 testes, com a borda exata, o filtro `provider`+`model` e o desempate; **M3** e **M4** matam | ✅ |
| **2.2.3** | sem preço: `costMicros=0`, `priceRuleId=null`, **não lança**, tokens preservados | 6 testes, incluindo *"custo zero POR falta de preço é distinguível de custo zero por falta de token"* | ✅ |
| **2.2.4** | falha ao gravar **nunca** derruba a chamada de IA | 6 testes; **M5** mata 4 | ✅ |

O AC-2.2.4 pede *"teste de sabotagem com o banco recusando insert"*. A sabotagem
está no nível certo: `apps/web/test/ai-usage-sink.test.ts` liga o
**`prismaUsageSink` de verdade** ao `reportarConsumo` do core com o Prisma
falhando (`h.falhaAoCriar = new Error("banco fora do ar")`) e prova que o erro é
**visto** (`onErro`) e não sobe. A composição é a real; só o Postgres é dublê.
🔵 menor em **F4**.

### Feature 2.3 — o retrofit

| AC | Afirmação | Evidência (2ª rodada) | Veredito |
|---|---|---|---|
| **2.3.1** | após `processJob`, UMA linha com `kind='scribe'` e `refId=draftId` | **16** testes (era 15; +1 do B378); linha conferida campo a campo com a conta à mão no comentário (`1.000×1.500.000 + 200×6.000.000 → 2.700 micros`); **três** caminhos de "não gravar" agora com teste: falha antes da contagem, 200 sem `usageMetadata`, e **200 com `usageMetadata` vazia** | ✅ |
| **2.3.2** | reprocessar gera SEGUNDA linha, e a franquia **não** debita de novo | 3 testes, com o **lado a lado** em `apps/web/test/ai-usage-franquia-lado-a-lado.test.ts`; **M7** mata | ✅ **forte** |
| **2.3.3** | suítes de `@repo/core` e de `apps/web` continuam verdes; `recordLlmUsage` sem sink mantém o comportamento antigo | 678 core + 570 web, exit 0; 7 testes taggeados, incluindo *"o log estruturado sai IGUAL com contexto"* | ✅ |
| **2.3.4** | `ai-usage:report <periodo>` imprime a soma por kind e por modelo | script roda, exit 0 — **e agora com dados de DOIS kinds**, seção 5.3 | ✅ |

#### A armadilha da segunda linha: a trava morde nas duas rodadas

A SPEC avisou que um reviewer apressado lê "reprocessamento gera segunda linha"
como bug de duplicação. **Não é bug, e a trava trava.** A mutação **M7** aplicou
exatamente o "conserto" que esse reviewer faria — dedupe por `refId` dentro de
`reportarChamadaDeIa` — e o AC-2.3.2 morreu, nas duas rodadas. A distinção está
gravada em dois níveis: no core (`sink.linhas` com 2 entradas de mesmo `refId`) e
no `apps/web`, onde franquia e custo são assertados lado a lado no mesmo teste.

---

## 5. Mutação e sabotagem — a parte que vale o gate

Suíte verde não prova nada sozinha. **7 mutações de código** + **1 sabotagem de
GRANT no banco**, todas refeitas do zero nesta rodada e revertidas com `md5`
conferido.

### 5.1 As mutações de código

| # | Mutação | Alvo | 1ª rodada | **2ª rodada** |
|---|---|---|---|---|
| **M1** | `contagemUtil` perde as guardas: `Math.trunc(valor as number)` | `contracts/ai-usage.ts` | 3 mortos | **3 mortos** — AC-2.2.1 ×2, AC-2.2.3 |
| **M2** | arredondar **por componente** em vez de no fim | idem | 1 morto | **1 morto** — *"quatro frações somam 1 e não 0"* |
| **M3** | `effectiveFrom <= instante` → `<` | idem | 1 morto | **1 morto** — a borda exata |
| **M4** | desempate vira ordem da lista (`empatados[0]`) | idem | 1 morto | **1 morto** — o desempate por MAIOR id |
| **M5** | `try/catch` de `reportarConsumo` removido | `core/ports/usage-sink.ts` | 4 mortos | **4 mortos** — todos AC-2.2.4 |
| **M6** | `temContagem` sempre `true` | idem | **0 — SOBREVIVEU** 🟡 | ☠️ **1 morto** — e é o teste do B378 |
| **M7** | dedupe por `refId` (o "conserto" da segunda linha) | idem | 3 mortos | **3 mortos**, com AC-2.3.2 nomeando |
| **M8** | (banco) `GRANT INSERT,UPDATE,DELETE ON "AiModelPrice" TO zyma_app` | Neon **dev** | guard reprova | **guard reprova + teste de RLS morre** |
| | | | **7 de 8** | **8 de 8** |

**M6, a que importava.** Rodada contra a suíte inteira de `@repo/core`:

```
× feature 2.3 — o scribe passa a reportar o consumo
  > @spec:AC-2.3.1 resposta 200 com usageMetadata PRESENTE e VAZIA não grava  7ms
 Tests  1 failed | 677 passed (678)
```

Morre **exatamente um** teste, e é o que o B378 acrescentou. A mutação continua
sendo realista (a "simplificação" de uma guarda que parece redundante) e agora
tem quem a prenda. O caminho segue alcançável: `medidaDoGemini` devolve `null` só
com `usageMetadata` **ausente**; vindo **presente e vazia**, o objeto é não-nulo
com os 4 campos `undefined`, `prompt.ts` deixa passar, e `temContagem` é o único
obstáculo a uma linha de 0 token gravada como chamada barata. **F2 fechado.**

**Nota de M5 — defesa em profundidade, medida e não presumida.** Removido o
`try/catch` de `reportarConsumo`, os 4 testes do AC-2.2.4 morrem, mas
`consumo-medido.test.ts` **segue verde**: o `try` externo de
`reportarChamadaDeIa` absorve. As duas camadas existem de verdade e são
independentes — o comentário no código que promete isso está correto.

### 5.2 A sabotagem de GRANT — agora com duas travas

O AC-2.1.3 afirma que o guard **"reprova ANTES da correção e passa DEPOIS"**.
Rodar o script na árvore entregue prova só a metade "passa DEPOIS". A outra
metade só se prova reabrindo o muro. Em **dev**, com o `REVOKE` de volta em
seguida:

```
$ node --env-file=.env scripts/ZZ-sab2.mjs grant
GRANT [{"ins":true,"sel":true}]

$ pnpm --filter @repo/db exec tsx scripts/check-app-write-grants.mts
  ⛔ MURO DE ESCRITA ABERTO
    · AiModelPrice: zyma_app pode INSERT, UPDATE, DELETE. […] com escrita, o mesmo
      runtime que CONSOME a IA poderia reescrever o preço do que consumiu […]
      Feche com uma migration:  REVOKE INSERT, UPDATE, DELETE ON "AiModelPrice" FROM zyma_app;
guard sob sabotagem EXIT=1

$ RUN_DB_TESTS=1 pnpm --filter @repo/db test --run test/ai-usage.rls.test.ts
  × o app NÃO grava preço de modelo — o muro é o GRANT, não a policy @spec:AC-2.1.3  75ms
  Tests  1 failed | 9 passed (10)

$ node --env-file=.env scripts/ZZ-sab2.mjs revoke
REVOKE [{"ins":false,"sel":true}]
```

**Melhor que na 1ª rodada**: lá eu só rodei o script sob sabotagem. Aqui rodei
também a suíte de RLS, e o teste taggeado **AC-2.1.3** morre junto. São **duas
travas independentes** sobre o mesmo muro — o guard de catálogo e o teste de
banco —, e nenhuma delas depende da outra. Restaurado e reconferido:
`✓ AiModelPrice SELECT, sem INSERT/UPDATE/DELETE`, guard exit 0, RLS 10 passed.

### 5.3 A prova do entregável — refeita com números novos

O **entregável** do sprint diz: *"…existe uma linha em `AiCallUsage` com
provider, modelo, tokens e `costMicros` calculado pelo preço vigente — e `SELECT
sum(costMicros)` do mês devolve um número que bate com a conta feita à mão."*

Na 1ª rodada descobri que **o banco de dev tinha ZERO linhas** nas duas tabelas —
o `ai-usage:report` corria contra o vazio e imprimia `R$ 0,0000`, o que passa por
"verde" e não prova soma nenhuma. Refiz agora com **preço, tokens e período
diferentes**, e com **dois `kind`** (a 1ª rodada só tinha `scribe`):

```
  scribe:    in=9876  out=4321 cw=2500 cr=7500 -> 46553 micros
  scribe:    in=1111  out=222  cw=0    cr=0    ->  2999 micros
  ai_import: in=50000 out=1200 cw=0    cr=0    -> 82200 micros

  CONTA A MAO : 131752 micros = R$ 0.1318
  SUM NO BANCO: 131752 micros = R$ 0.1318 (3 linhas)
  BATE? SIM
```

E o `ai-usage:report`, com dados, agrega certo **e separa por kind**:

```
📊 Consumo de IA MEDIDO — período 2098-07
   Papel: zyma_app (sob RLS — 23 clínica(s) varrida(s); linhas de tenant NULO ficam de fora)
   3 chamada(s) em `AiCallUsage`.

Por TIPO DE CHAMADA (`kind`):
                    chamadas       entrada         saída         cache           custo
   ai_import               1        50.000         1.200             0       R$ 0,0822
   scribe                  2        10.987         4.543        10.000       R$ 0,0496

Por MODELO (`provider/model` — versão de modelo tem preço próprio):
   gate-r2/modelo-r2           3        60.987         5.743        10.000       R$ 0,1318

   TOTAL do período: R$ 0,1318 (131.752 micros)
```

Conferido linha a linha: `scribe` entrada `10.987 = 9876+1111` · saída
`4.543 = 4321+222` · cache `10.000 = 2500+7500` · custo `0,0496 = 46553+2999` ·
modelo `60.987 = 50000+10987` · total idêntico à conta à mão. **AC-2.3.4 provado
com dados, não com vazio, e agora com agregação por mais de um kind.** Dados
removidos ao fim.

O que isso **não** prova: a cadeia foi exercida do `AiModelPrice` até o `sum`,
com schema, RLS e script reais, mas o `prismaUsageSink` de produção não foi
acionado por um `processJob` de verdade (exigiria chamada real ao provedor). Essa
ponta continua coberta por teste com Prisma dublê.

---

## 6. Achados

### ✅ F1 (era 🔴) — **fechado pelo B377**

`@repo/core check-types` estava em exit 2 com 8 erros TS2345 em
`consumo-medido.test.ts` — `processJob({ draftId }, …)` sem o `tenantId`
obrigatório. Remedido nesta rodada: **exit 0, zero erros TS**. As 8 chamadas
agora passam `tenantId: TENANT` (linhas 201, 229, 269, 280, 290, 311, 320, 335,
356 — a constante já existia na linha 48).

Vale registrar o que **não** era: nunca foi defeito de comportamento. O
`tenantId` da linha de consumo vem do `AiCallContext` injetado, não do argumento
de `processJob`; as asserções sempre estiveram certas e os testes sempre
passaram, porque o vitest não typecheca. Era defeito de **entrega**: pacote que
não compila.

### ✅ F2 (era 🟡) — **fechado pelo B378**

A guarda `temContagem` sobrevivia a `return true` contra os 677 testes. Agora
morre, no teste novo. Detalhe em 5.1. **O código de produção não mudou** —
verificado por `diff` contra cópia da 1ª rodada.

### 🟡 F7 — a causa estrutural da F1 continua aberta (e é decisão do dono)

O conserto do B377 fechou o sintoma. **Não fechou o buraco**: o CI segue
typechecando só `admin` e `web`, `@repo/core` segue sem typecheck no pipeline, e
o comando da raiz que o alcançaria segue vermelho pela B371.

O coordenador pediu para eu dizer se isso mantém o gate 🔴. **Não mantém, e vou
ser explícito sobre o porquê da fronteira**: o gate `testar-sistema:features`
mede *esta entrega* contra *estes criteria*. Hoje a entrega compila, as suítes
passam e as 8 mutações morrem — não há nada vermelho **nesta árvore** para eu
reprovar. Escopo de pipeline de CI é decisão de infra do dono, e reprovar a
entrega do `backend-developer` por uma configuração que não é dele seria usar o
gate para forçar uma decisão que não me cabe.

O que **cabe** a mim é dizer o risco sem suavizar: enquanto `@repo/core` não for
typechecado no CI, **a próxima F1 chega calada do mesmo jeito**. Foi assim desta
vez, e só não passou porque um gate manual olhou. Isso não é rede — é sorte com
testemunha. Fica na seção 9 como item de decisão, e recomendo que seja resolvido
antes do sprint 3, que mexe em `packages/core` de novo.

### 🟡 F6 — flake sob contenção em `support-last-message-race.test.ts` (fora do sprint)

Reproduzido nesta rodada: com 4 suítes disputando o mesmo Neon de dev, o teste
`DIV4 — CONCORRENTE: duas respostas sobrepostas` reprovou a **5186 ms**; sozinho,
passou a **1502 ms**. Não é deste sprint (domínio de suporte) e não bloqueia este
gate, mas é **saúde de suíte**, que é meu escopo permanente: teste que reprova
conforme a carga da máquina ensina o time a reexecutar até passar, e é assim que
um vermelho de verdade vira ruído ignorado.

Recomendo tratar como flake declarado — timeout explícito ou serialização do
arquivo —, e não "rodar de novo". Não abri bug porque a decisão de fila é do
dono; se quiser, vira B379.

### 🔵 F3 — o AC-2.3.3 cita "as 519 asserções de `@repo/core`", e são 678

Número envelhecido dentro do texto do próprio critério — e que **envelheceu de
novo entre as duas rodadas** (677 → 678), o que é a demonstração mais limpa
possível do problema. É a terceira vez nesta SPEC que uma contagem publicada não
é remedida (o gate do sprint 1 registra `73 → 75` e `648 → 650`). O critério **se
sustenta**; a redação é que prende o AC a um número que muda a cada sprint.
Sugestão ao `sincronizar-docs`: *"as suítes de `@repo/core` continuam verdes"*,
sem número.

### 🔵 F4 — AC-2.2.4 é provado com Postgres dublê

A composição testada é a real (`prismaUsageSink` + `reportarConsumo`); só o banco
é mock. Registro porque o texto do AC diz *"com o banco recusando insert"*, e o
banco recusando insert de verdade só aparece no teste de RLS, em outro arquivo e
por outro motivo. Não bloqueia.

### 🔵 F5 — o entregável não tinha sido exercido; agora foi, duas vezes

Registrado em 5.3. Fica a régua: `ai-usage:report` imprimindo `R$ 0,0000` **não é
evidência de que o sprint funciona** — é evidência de tabela vazia. O próprio
script avisa isso no rodapé, o que é bom sinal de desenho.

### Sobre o `deepseek-intent` — lacuna conhecida, não redescoberta

O classificador de intenção do WhatsApp gasta token e não é medido, porque não há
`kind` para ele em `AI_USAGE_KINDS` (`["scribe","ai_import","assistant"]`).

**Impacto na D110, que é o que me cabe avaliar**: a D110 promete que
`AiCallUsage` é a base factual do custo de IA. Enquanto o `deepseek-intent`
existir fora do vocabulário, o total do painel é um **piso**, não o custo. Hoje a
flag `DEEPSEEK_API_KEY` está desligada e piso = total. Vira problema no dia em
que ligar, e o modo de falha é silencioso: nada quebra, o número só fica menor
que a fatura. Decisão do dono (seção 9).

---

## 7. Cobertura por tag (2ª rodada)

`node scripts/check-spec-tags.mjs` cobra a **forma** (toda tag no título de um
`it`) e passa. A **distribuição** é medida aqui — é ela que revela AC sem teste:

| AC | 1ª rodada | **2ª rodada** | Onde | Situação |
|---|---:|---:|---|---|
| 2.1.1 | 0 | **0** | — | ⚠️ propriedade de artefato — inspeção + hook |
| 2.1.2 | 9 | **9** | `db/test/ai-usage.rls.test.ts` | ✅ |
| 2.1.3 | 1 | **1** | idem | ✅ + sabotagem de GRANT (duas travas) |
| 2.1.4 | 0 | **0** | — | ⚠️ verificado por comando (`admin lint` exit 0) |
| 2.1.5 | 0 | **0** | — | ⚠️ propriedade de artefato — inspeção |
| 2.2.1 | 8 | **8** | `contracts/src/ai-usage.test.ts` | ✅ |
| 2.2.2 | 6 | **6** | idem | ✅ |
| 2.2.3 | 6 | **6** | idem | ✅ |
| 2.2.4 | 6 | **6** | `core/ports/usage-sink.test.ts` | ✅ |
| 2.3.1 | 15 | **16** ⬆ | core + web (5 arquivos) | ✅ (+1 do B378) |
| 2.3.2 | 3 | **3** | core + `web/ai-usage-franquia-lado-a-lado.test.ts` | ✅ |
| 2.3.3 | 7 | **7** | core + web | ✅ |
| 2.3.4 | 0 | **0** | — | ⚠️ verificado por execução com dados (5.3) |
| **total** | 61 | **62** | 9 arquivos | |

**Os 4 AC com zero tag não são iguais entre si**, e a distinção importa:

- **2.1.1 e 2.1.5 são propriedades de artefato** (como a migration foi gerada; o
  que está escrito no cabeçalho). Teste de unidade não é a ferramenta; inspeção +
  hook é. **Não conto como dívida.**
- **2.1.4 tem rede permanente** mesmo sem tag: `admin lint` roda no CI.
- **2.3.4 não tem rede nenhuma.** Se alguém quebrar o `ai-usage-report.mts`, nada
  avisa — foi o único AC que precisei provar à mão nas duas rodadas. É o
  candidato mais claro a virar teste, e a conta da seção 5.3 serve de fixture
  pronta. **É a dívida de cobertura que sobra deste sprint.**

---

## 8. Veredito de arquitetura — três faixas

A pergunta é se `AiCallUsage`, sendo **append-only por chamada**, aguenta.

**Volumetria.** Cresce com chamadas de IA, não com usuários. Hoje: scribe (≈1 por
consulta, +1 por reprocessamento) e importação. Com o assistente (sprints 4–5) o
laço de ferramenta multiplica — a D120 registra que é **por chamada, não por
turno**, e uma pergunta com 3 saltos de ferramenta são 4 linhas.

**Tamanho da linha.** 14 colunas estreitas (7 inteiros, 6 textos curtos, 1
timestamp) ≈ 150–200 bytes com overhead. Sem `TEXT` livre — e o comentário na
allowlist do admin trava isso explicitamente ("não existe campo onde caiba texto
do usuário").

| Faixa | Limite | Onde estamos |
|---|---|---|
| 🟢 **Confortável** | até ~10 M linhas (≈2 GB); os 3 índices servem as duas leituras previstas (`tenantId+period` para a clínica, `period+kind` para o painel) | **aqui**. 23 clínicas; **0 linhas** em dev. Mesmo com o assistente ligado e 4 linhas por pergunta, são anos de folga |
| 🟡 **Atenção** | soma do mês passa de ~1 s, ou a tabela passa de ~50 M linhas | gatilho: `sum(costMicros)` por período varrendo o índice inteiro. Ação: agregado materializado por `period`+`kind`+`tenantId`, atualizado no fechamento do mês — **não** recalcular custo (a D110 proíbe: o custo é carimbado na escrita) |
| 🔴 **Agir** | retenção infinita domina o storage do Neon, ou a soma vira gargalo de tela | ação: particionar por `period` ou arquivar frio (>12 meses). `period` já é `TEXT AAAA-MM`, o que torna o particionamento barato — **acerto de desenho, e vale registrar como tal** |

**Nenhum gatilho de escala disparado neste sprint.** O que eu observaria antes
dos outros: o número de linhas por **pergunta do assistente** quando o sprint 5
entrar — é ele, e não o número de clínicas, que muda a inclinação da curva.

Custo de request a registrar: cada chamada de IA que grava consumo faz **uma
consulta a mais** (`precosVigentes`, indexada, filtrada por `provider`+`model`) e
**um INSERT**. Carregar preço sob demanda — e só depois de haver contagem de
token — está certo: o Neon é cobrado por hora de compute, e a consulta não
acontece em chamada que não vai gerar linha.

---

## 9. Resumo para quem decide

**Entreguei**: os 13 criteria rodados um a um, em duas rodadas independentes; 7
mutações de código + 1 sabotagem de GRANT, refeitas do zero na 2ª rodada, com
8/8 matando teste; a prova do entregável executada duas vezes com dados
diferentes; a cobertura por tag; o veredito de arquitetura em 3 faixas; e a
confirmação, por `diff` contra cópia da 1ª rodada, de que o conserto entre elas
não tocou produção.

**Decisões que tomei sozinho**:

- **Não rodei carga (passos 3 e 4)** — o sprint não acrescenta caminho de
  request. Se eu estiver errado, o que muda: nada neste sprint, mas o sprint 4
  (rota de streaming) precisa de carga de verdade e não herda nada daqui.
- **Sabotei o GRANT no banco de dev** (as duas rodadas) para provar a metade
  "reprova ANTES" do AC-2.1.3, com `REVOKE` reaplicado e conferido
  (`ins: false`). Era a única forma de provar aquela metade.
- **Semeei e removi dados sintéticos** em períodos impossíveis (`2099-01` na 1ª,
  `2098-07` na 2ª) para o `DELETE` não alcançar nada real. Conferido ao fim:
  `AiCallUsage=0 AiModelPrice=0`.
- **Classifiquei a F7 como 🟡 e não como bloqueio**, mesmo tendo sido ela a
  deixar a F1 passar. A justificativa está na seção 6; se você discordar, o
  veredito vira 🔴 sem nenhuma outra medição mudar — a fronteira é de escopo, não
  de evidência.
- **Não abri bug para a F6** (o flake do DIV4): é fora do sprint e a decisão de
  fila é sua. Vira B379 se quiser.

**Preciso que você faça**:

1. **Decidir se o CI passa a typechecar `@repo/core`** (F7). É escopo de
   pipeline, seu, e continua em aberto de propósito. Recomendo resolver **antes
   do sprint 3**, que mexe em `packages/core` outra vez — sem isso, a próxima
   regressão de tipo chega tão calada quanto esta chegou.
2. **Decidir o `deepseek-intent`**: dar-lhe um `kind` e medi-lo, ou registrar por
   escrito que o total do painel é **piso** enquanto a flag existir. O sprint 7
   vai desenhar tela sobre esse número.
3. **Decidir se a F6 (flake do DIV4) entra na fila** como B379, e se a B371 entra
   antes do sprint 3 — enquanto o `check-types` da raiz estiver vermelho, ele não
   serve de rede para nada.

---

## 10. Estado da árvore

Conferido ao fim da 2ª rodada, depois de todas as mutações e da sabotagem:

```
$ git diff | git hash-object --stdin
55a80b95bb5634e9685a7cfdfa02ac34d992d8e5   # idêntico ao baseline desta rodada
```

29 entradas em `git status` (14 modificados — incluindo o `docs/BUGS.md` do
B377/B378 — e 15 não rastreados), a mesma lista de quando comecei. Nenhum arquivo
temporário sobrou (`ZZ-sab2.mjs`, `ZZ-e2e2.mjs`, `ZZ-cl2.mjs` apagados; busca por
`ZZ-*` volta vazia). Banco de dev com `AiCallUsage=0`, `AiModelPrice=0` e
`has_table_privilege('zyma_app','AiModelPrice','INSERT') = false`. Nenhum commit
feito. **Nada em produção foi tocado.**

---

## Veredito final

# 🟢 PASSA

**13 de 13 acceptance criteria com evidência**, e **8 de 8 mutações matando
teste** — inclusive a M6, que era a sobrevivente da 1ª rodada e agora morre no
teste que o B378 acrescentou. As armadilhas que a SPEC previu estão todas
cobertas por testes que **morrem quando o código muda**: a segunda linha do
reprocessamento, o `tenantId` NULO nos dois sentidos, o desempate de preço, a
borda do `<=` e o muro de escrita do `AiModelPrice` (este com duas travas
independentes).

O que reprovava na 1ª rodada — `@repo/core` sem compilar — está verde, e o
conserto foi **só em teste**: verifiquei por `diff` que os arquivos de produção
estão byte a byte como eu os encontrei.

**Ressalvas que seguem abertas e não bloqueiam**: a causa estrutural da F1 (🟡
**F7** — `@repo/core` fora do typecheck do CI) é decisão sua e recomendo resolver
antes do sprint 3; o flake do DIV4 (🟡 **F6**) é de outro domínio e pede
tratamento como flake declarado; e o AC-2.3.4 segue sendo o único critério sem
rede automatizada — se quebrarem o `ai-usage-report.mts`, nada avisa.

> Quem conserta é o `corrigir-bugs`; este gate mede e não conserta. Nenhum
> arquivo de produção foi tocado por mim em nenhuma das duas rodadas.
