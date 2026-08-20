# Gate `testar-sistema:falhas` — Sprint 2 da **SPEC-ASSISTENTE-IA** (Medir o que já se gasta)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** `docs/gates/2-testar-sistema-falhas.md`
> já existe e é do sprint 2 da **`SPEC-PRE-PENTEST`**. Escrever lá teria destruído
> relatório alheio. O par direto deste arquivo é
> `assistente-ia-1-testar-sistema-falhas.md`.

- **Data**: 2026-08-20
- **Skill**: `testar-sistema`, passo 2 (cenários de falha)
- **Quem rodou**: `qa-tester`. O gate `testar-sistema:features` é arquivo irmão e
  passou 🟢 em duas rodadas — **não repito o trabalho dele**: ele mediu se a
  feature funciona, eu meço o que acontece quando ela não pode funcionar
- **Árvore**: branch `feat/assistente-ia-s2-medir-custo`, sobre `9f541cb`, com o
  trabalho do sprint **não commitado**
- **Banco**: Neon de **dev** (`ep-falling-mouse`). Produção (`ep-solitary-paper`,
  o bloco `#Prod` comentado) **não foi tocada em momento nenhum**
- **Veredito**: 🟢 **PASSA** — os 6 cenários da cadeia de gravação se sustentam
  sob execução real; os achados abertos estão todos no **7º** (o relatório de
  conferência), que é justamente o AC sem rede automatizada

---

## 0. Esta é a terceira tentativa deste gate, e as duas primeiras morreram antes de medir

Registro porque muda como se lê o resto.

| | 1ª tentativa | 2ª tentativa | **3ª (esta)** |
|---|---|---|---|
| Desfecho | processo encerrou no meio | parou **antes** de sabotar | mediu e reportou |
| Motivo | reinício do Claude Code | `.claude/.sessao-aberta.json` ausente | — |
| Deixou relatório? | não | não (parada deliberada) | **sim** |
| Deixou resíduo? | **sim — ver 🔵 F10** | não | não |

A causa das duas primeiras é a mesma e está confirmada: o `SessionStart` chama
`cmd_contexto()` (`sessao.py:233`), que faz `unlink` do marcador — sessão nova
nasce trancada. A 2ª parou por isso, de propósito, sem escrever nada.

---

## 1. O que este gate mediu, e o que deliberadamente não mediu

**Mediu**: os 7 cenários de falha nomeados no escopo, **em execução contra o
Postgres real**, com a cadeia de produção inteira ligada — o `GeminiLLMAdapter`
de verdade, o `contextoDeConsumo` de verdade (`prismaUsageSink` + `precosVigentes`),
o `withTenant` de verdade e o Neon de dev de verdade. Só o provedor de IA é
dublê, por `fetch` stubado: chamar o Google de verdade custaria dinheiro e não
mediria nada que o stub não meça.

Isso é **um degrau acima** do que o gate de features alcançou. Ele registrou, com
honestidade, que o AC-2.2.4 estava provado com "Postgres dublê" (o 🔵 F4 dele) e
que o `prismaUsageSink` de produção nunca tinha sido acionado por uma chamada de
verdade (o 🔵 F5 dele). **Aqui foi.** O Postgres que recusa o INSERT nesta rodada
é o Postgres, não um mock que promete recusar.

**Não mediu — carga (passos 3 e 4 da skill).** Pelo mesmo motivo que o gate de
features deu, e eu confirmo: o sprint não acrescenta rota, processo ou caminho de
request. Um p95 daqui seria número com aparência de prova sobre uma operação que
não é gargalo de nada. **O diagnóstico de arquitetura em 3 faixas está na seção
5** — mas é sobre o **envelope de falha** deste desenho, não sobre volumetria (a
volumetria o gate de features já fez, e não tenho o que acrescentar a ela).

### A bancada, e por que ela não é vácua

Escrevi uma bancada temporária (`apps/web/test/ZZ2-falhas-medicao.db.test.ts`,
29 casos), rodei, e **apaguei ao fim**. Ela **imprime o observado** em vez de só
asserir o esperado — num gate de falhas, o que interessa é o que o sistema faz,
não o que eu acho que ele faz.

O primeiro caso é um **guard contra o caso vácuo** (`C0`): antes de qualquer
sabotagem, uma chamada normal grava **uma** linha com `costMicros=2700`, que é a
conta à mão `1000×1.500.000/1e6 + 200×6.000.000/1e6`. Sem ele, todo "0 linhas"
das sabotagens passaria igual com a bancada desligada.

> ☠️ **A 1ª execução da bancada reprovou, e o defeito era meu.** O caso "200 SEM
> `usageMetadata`" gravou linha. Causa: `stubGemini(undefined)` dispara o **valor
> padrão do parâmetro**, que era a contagem cheia — o teste dizia uma coisa e
> exercia o oposto, e teria passado como verde se o meu `expect` fosse frouxo.
> Consertado com sentinela `Symbol`. Registro porque é exatamente o modo de falha
> que este repositório já catalogou (fixture escrita a partir da crença do
> autor), e porque a tentativa morta tinha caído na **mesma** armadilha e
> documentado a **mesma** solução — duas pessoas, o mesmo buraco, no mesmo lugar.

---

## 2. Os sete cenários, um a um

Formato: **o que fiz** · **o que aconteceu** · **o que era esperado**.

### Cenário 1 — a gravação falha e a chamada de IA **não pode cair**

A consulta já foi processada e o provedor já cobrou. Derrubá-la depois do fato
não devolve dinheiro nem apaga a linha da fatura.

| # | Sabotagem | Observado | Esperado | |
|---|---|---|---|---|
| C1a | `REVOKE INSERT ON "AiCallUsage" FROM zyma_app` | `structure()` **concluiu** devolvendo o prontuário; **0 linhas** | conclui, perde a linha | ✅ |
| C1b | trigger `BEFORE INSERT` com `pg_sleep(8)` | `structure()` **concluiu**; **8150 ms**; 0 linhas — e **0 linhas 6 s depois**, ou seja o INSERT não sobreviveu do lado do servidor | conclui | ✅ **com ressalva — 🟡 F4** |
| C1c | insert recusado, capturando o log | o log **não** contém o texto clínico enviado | não vazar payload (disciplina da B373) | ✅ |

**O que sustenta a conclusão sobre o `processJob`**: o sink só é alcançável de
dentro do `structure()` do adapter. Provado que `structure()` conclui com o banco
recusando e com o banco travado, o `processJob` conclui por construção — e o
caminho dele já tem os 6 testes do AC-2.2.4 no `@repo/core` com sink que lança.
As duas camadas de `try/catch` (`reportarConsumo` e `reportarChamadaDeIa`) são
independentes de verdade, como o gate de features já tinha medido.

**A ressalva do C1b, que é achado novo — ver 🟡 F4**: provou-se *não derruba*.
**Ninguém prometeu *não atrasa*, e não atrasa é falso.** A chamada esperou os 8 s
inteiros do banco travado antes de seguir. O `timeout` da transação do Prisma não
salva: ele só é avaliado depois que a instrução volta.

### Cenário 2 — falha ao carregar o preço

| # | Sabotagem | Observado | Esperado | |
|---|---|---|---|---|
| C2a | `REVOKE SELECT ON "AiModelPrice" FROM zyma_app` | linha gravada: `costMicros=0`, `priceRuleId=null`, **`inputTokens=1000`, `outputTokens=200` preservados** | exatamente isso (AC-2.2.3) | ✅ |
| C2b | a mesma linha, lado a lado com a de um modelo **sem preço cadastrado** | **indistinguíveis** — os dois registros saem byte a byte iguais em `kind`, `costMicros`, `priceRuleId`, tokens e `period` | a SPEC assume que "os dois se separam no log" | ⚠️ **🟡 F3** |

O escopo deste gate pediu: *"Distinga de 'não havia preço cadastrado' — hoje os
dois só se separam no log."* **Medi o log, e eles não se separam nem lá** — ver
🟡 F3. O que era premissa aceita virou achado.

### Cenário 3 — chamada que falha **antes** da contagem: nada gravado

| # | Sabotagem | Observado | |
|---|---|---|---|
| C3a | HTTP 500 do provedor | lança `Gemini HTTP 500.`; **0 linhas** | ✅ |
| C3b | 200 **sem** `usageMetadata` | **não lança** (devolve prontuário); **0 linhas** | ✅ |
| C3c | 200 com `usageMetadata` **presente e vazia** (a **B378**) | não lança; **0 linhas** | ✅ |
| C3d | rede caída (`fetch` rejeita) | lança `Falha ao estruturar a transcrição.`; **0 linhas** | ✅ |

Os quatro caminhos fecham como a SPEC manda. **Mas C3b e C3c merecem leitura
operacional** — ver 🟡 F5: a chamada teve sucesso, o prontuário saiu, e a
medição sumiu **sem deixar rastro contável**. Nada quebra; o custo medido só fica
menor que a fatura.

### Cenário 4 — concorrência, sob corrida real

| # | Prova | Observado | Esperado | |
|---|---|---|---|---|
| C4a | 2 `structure()` simultâneos, mesmo `refId` | 2 `fulfilled`; **2 linhas**, custos `[2700, 2700]` | 2 linhas (append-only, D110) | ✅ |
| C4b | 10 simultâneos, mesmo `refId` | 0 rejeitadas; **10 linhas** | 10, sem perda silenciosa | ✅ |
| C4c | **guard** — 1 chamada de franquia isolada | `{ok:true, reason:"consumed", used:1}` | debita 1 | ✅ |
| C4d | 2 `consumeAiConsult` simultâneos, mesmo rascunho | contador **1 → 2** (delta **1**); **1** `AiUsageEvent` | não debitar duas vezes | ✅ |
| C4e | identidade do erro da perdedora | `PrismaClientKnownRequestError` **P2002** em `aiUsageEvent.create()` | — | ⚠️ **🟡 F6** |

**A invariante que a SPEC promete está de pé, e foi provada sob corrida real, não
em sequência**: `AiCallUsage` gera duas linhas e a franquia debita uma só. O C4c
existe para que o C4d não seja vácuo — sem ele, "não debitou duas vezes" passaria
com a franquia nunca debitando.

O achado é **como** a segunda chamada perde: com um `P2002` cru (🟡 F6). A
idempotência é `findUnique` seguido de `create`, que não é seguro por construção;
quem salva a invariante é o `UNIQUE (tenantId, kind, refId)` do banco. O caminho
gentil `already_counted` só cobre o caso sequencial.

### Cenário 5 — dado sujo e borda

| # | Entrada | Observado | |
|---|---|---|---|
| C5a | preço com `effectiveFrom` em **2099** | ignorado; custo `2700` do preço antigo, `priceRuleId` = o vigente | ✅ |
| C5b | 2º preço com o **mesmo** `effectiveFrom` | banco recusa: **P2002** (índice único) | ✅ |
| C5c | tokens **negativos** (`-500`) e **fracionários** (`10.7`) | grava `in=0`, `out=10` | ✅ |
| C5e | `NaN` e `Infinity` na contagem | grava `in=0`; **nenhum `NaN` no banco** | ✅ |
| C5g | `period` malformado (`"2026-8"`) no sink | recusado pelo **Zod**, na fronteira | ✅ |
| C5h | `usdToBrl` **nulo** | não afeta a aritmética — `precosVigentes` **nem lê a coluna** | ✅ |
| C5d | tokens **absurdos** (900.000.000) | `structure()` conclui; **linha inteira PERDIDA**, 0 gravadas | ⚠️ **🔵 F7** |
| C5f | `usageMetadata` com campo **string** (`"1000"`) | coage em silêncio e grava `in=1000` | ⚠️ **🔵 F9** |
| C5i | `costMicros` acima do **int4** | recusado pelo **Postgres**, não pelo Zod; linha perdida, chamada segue | ⚠️ **🔵 F8** |

### Cenário 6 — RLS sob falha (fail-closed é o esperado)

| # | Ataque | Observado | |
|---|---|---|---|
| C6a | consumo **sem `tenantId`** pelo sink | recusado, com mensagem que aponta a causa e o arquivo | ✅ |
| C6b | `zyma_app` grava `tenantId` **NULO** por SQL cru | `ERROR 42501` — RLS; **0 linhas** | ✅ |
| C6c | contexto **forjado**: sessão do tenant A gravando como B | `42501` no `WITH CHECK`; **0 linhas** do tenant forjado | ✅ |
| C6d | sessão **sem** contexto de tenant | vê **0** — e o **guard por BYPASSRLS confirma que a linha existe** (1) | ✅ |
| C6e | vazamento de contexto entre consultas da mesma conexão | consulta seguinte fora do `withTenant` vê **0** | ✅ |

**Fail-closed em cinco de cinco.** O C6d é o par certo: sem o guard por BYPASSRLS,
"não vê nada" passaria com a linha nunca gravada.

### Cenário 7 — o relatório `ai-usage:report` (**AC-2.3.4**)

É o único critério do sprint sem nenhuma rede automatizada, como o gate de
features registrou. **É onde estão todos os achados 🟡 restantes.**

| Argumento | Observado | |
|---|---|---|
| `2098-11` (período sem dados) | 0 chamadas, `R$ 0,0000`, **com a nota ℹ️** explicando que zero sob RLS pode ser escopo e não ausência de gasto | ✅ |
| `agosto` · `2026-8` · `26-08` · `2026-08-01` | recusa com `Período inválido`, **exit 1** | ✅ |
| **`""` (vazio)** | imprime **`período  (mês corrente)`** e `R$ 0,0000` — **sem ter consultado o mês corrente**, exit 0 | 🔴 do cenário → **🟡 F1** |
| `2026-13` · `2026-00` · `9999-99` · `0000-01` | aceitos; `R$ 0,0000` confiante, exit 0 | **🟡 F2** |
| linha real de `R$ 0,1235` cujo tenant não é `Organization` | relatório sob `zyma_app`: **0 chamadas, `R$ 0,0000`**. Mesmo script sob `neondb_owner`: **1 chamada, `R$ 0,1235`** | **🟡 F2b** |

---

## 3. Achados

### 🟡 F1 — `ai-usage:report ""` imprime "mês corrente" sem ter consultado o mês corrente

O caso mais concreto do risco que o escopo deste gate nomeou: *"não pode imprimir
R$ 0,00 de um jeito que se confunda com 'não gastamos nada'"*.

Duas linhas de `scripts/ai-usage-report.mts` se combinam:

```ts
if (argumento && !FORMATO_DE_PERIODO.test(argumento)) { /* … exit 1 */ }
const period = argumento ?? mesNoFusoDoNegocio(new Date());
```

String vazia é **falsy** (escapa da validação) mas **não é nullish** (escapa do
fallback). Resultado: consulta `period = ""`, que não casa com nada, e o rótulo
`(mês corrente)` é impresso porque `"" ? … : " (mês corrente)"` cai no ramo
errado. O operador pede o mês corrente e recebe `R$ 0,0000` **rotulado como o mês
corrente**.

Realista: `pnpm ai-usage:report "$MES"` com a variável vazia — cron, script de
fechamento, wrapper. Não é digitação improvável; é o modo normal de chamar
script.

### 🟡 F2 — a validação de período confere a **forma**, não a **faixa**

`/^\d{4}-\d{2}$/` aceita `2026-13`, `2026-00`, `9999-99`, `0000-01`. Todos
imprimem `R$ 0,0000` com exit 0 e sem uma palavra de ressalva. `2026-19` no lugar
de `2026-09` é erro de dedo de uma tecla.

### 🟡 F2b — o relatório é cego para linha cujo tenant não é `Organization`

`lerPeriodo()` sob RLS **itera as `Organization`** e soma tenant a tenant. Linha
de `AiCallUsage` cujo `tenantId` não está nessa lista existe, ocupa espaço e
**nunca entra em soma nenhuma**.

Provado com o mesmo script, mesmo período, papéis diferentes:

```
zyma_app      →  0 chamada(s)   TOTAL do período: R$ 0,0000
neondb_owner  →  1 chamada(s)   TOTAL do período: R$ 0,1235
```

O caminho realista é **churn**: clínica que sai e tem a `Organization` removida
leva junto, da conta de custo, todo o gasto que ela gerou. A tabela é
append-only justamente para isso não acontecer, e o leitor desfaz a garantia.
As três faltas (F1, F2, F2b) têm a mesma consequência: **`R$ 0,00` que parece
resposta e é ausência de pergunta.**

### 🟡 F3 — "falha ao ler o preço" × "não havia preço" não se separam **nem no log**

A SPEC aceita que as duas linhas fiquem idênticas no banco porque *o log
distingue*. Medi o log. Ele sai assim:

```
ERROR [ai-usage] falha ao gravar consumo de IA — a chamada seguiu
  kind=scribe provider=gemini model=[removido] period=[removido]
  costMicros=[removido] inputTokens=[removido] outputTokens=[removido]
```

O raspador de log tira `model`, `period`, `costMicros` e **as duas contagens de
token**. Sobram `kind` e `provider`. Ou seja: quando uma linha se perde, **o log
não permite reconstruí-la à mão** — e a distinção que a SPEC delegou ao log não
está no log.

Some-se a isso o que o relatório **afirma** sobre essas linhas, com todas as
letras:

> "⚠️ N chamada(s) com `priceRuleId` NULO — **não havia preço cadastrado no
> instante em que ocorreram**."

Para a linha que nasceu de falha de leitura, essa frase é **falsa**, e manda o
operador para o conserto errado: ele vai cadastrar um preço que já existe,
enquanto a permissão quebrada continua produzindo linha de custo zero.

**Não bloqueia**: o AC-2.2.3 pede custo 0, `priceRuleId` nulo e tokens
preservados — e os três se sustentam. É lacuna de **SPEC**, não defeito de
código: proponho um campo que carimbe o motivo do custo zero.

### 🟡 F4 — a telemetria não derruba a chamada, mas **atrasa sem teto**

Com o banco travado (`pg_sleep(8)`), a chamada esperou **8150 ms** e seguiu. O
`timeout` da transação do Prisma não corta: ele é avaliado depois que a instrução
volta. O atraso da consulta médica é, hoje, **o tempo que o Postgres levar**.

No scribe isso se dilui numa operação de segundos a minutos. **No sprint 4 não
se dilui**: a rota de streaming do assistente responde em tempo de conversa, e
8 s de banco lento ali são 8 s de silêncio na tela. É o gatilho da faixa 🟡 da
seção 5.

### 🟡 F5 — chamada bem-sucedida e **não medida** não é contada em lugar nenhum

C3b e C3c: o provedor devolve 200, o prontuário sai, e a medição não acontece —
corretamente, porque não houve contagem. Só que **ninguém conta as não medidas**.
Se o Gemini parar de mandar `usageMetadata` numa atualização de API, o custo
medido cai para perto de zero, nada quebra, nenhum alerta dispara, e o número
que a D110 promete como base factual passa a ser ficção otimista.

É primo da lacuna já conhecida do `deepseek-intent`, mas o mecanismo é outro:
lá é `kind` que falta, aqui é o provedor mudando de comportamento. Um contador de
"chamadas sem contagem" resolve os dois.

### 🟡 F6 — a idempotência da franquia é `findUnique` + `create`; quem segura é o `UNIQUE`

Sob corrida real, a perdedora recebe `PrismaClientKnownRequestError` **P2002** em
`aiUsageEvent.create()` — semanticamente um `already_counted`, entregue como erro
opaco. **A invariante não quebra** (contador +1, um `AiUsageEvent`), e o job
falho é retentado e aí encontra o caminho gentil.

Fora do escopo da entrega deste sprint (`ai-quota.ts` é anterior), mas dentro do
cenário 4 que este gate tinha de provar. Custo real hoje: um job de scribe
marcado como falho onde caberia um "já contabilizado".

### 🔵 F7 — token acima do teto do schema descarta a **linha inteira**

900 M tokens (acima do teto de 50 M do `ContagemDeTokensSchema`) fazem o Zod
recusar no sink: a chamada segue e a medição **some**. O teto existe para barrar
lixo — mas a reação a lixo é perder o dado, não gravá-lo marcado. Hoje 50 M está
muito acima de qualquer chamada real; vira problema quando não estiver.

### 🔵 F8 — `costMicros` acima do `int4` é barrado pelo **Postgres**, não pela fronteira

Os tetos do próprio schema admitem um custo que a coluna não guarda:
50 M tokens × 1 G micros/MTok = **5 × 10¹⁰**, contra o máximo `2.147.483.647` de
`INTEGER`. `NovoConsumoDeIaSchema.costMicros` é `int().min(0)` **sem `max`**.
Falha segura (linha perdida, chamada segue), mas quem pega é a coluna, e a
mensagem que sobra é um erro de driver.

### 🔵 F9 — tipo errado no `usageMetadata` degrada para número em silêncio

`promptTokenCount: "1000"` (string) virou `1000` por coerção de JS; `NaN` e
`Infinity` viram `0`. Nenhum caso suja o banco — o desenho é à prova de exceção,
como promete. Registro só para que a promessa esteja medida e não presumida.

### 🔵 F10 — **resíduo da tentativa morta continua na árvore**, e um pedaço dele é uma mina

⚠️ O briefing desta rodada afirmou: *"Nenhum resíduo ficou na árvore."* **Não é o
caso.** Encontrei, antes de tocar em qualquer coisa:

- `apps/web/test/ZZ-falhas-cadeia.db.test.ts` — **624 linhas, 28 casos**, a
  bancada de sabotagem da tentativa que morreu;
- `packages/db/scripts/ZZ-baseline.mjs` — 14 linhas, leitura de estado.

Os dois são **não rastreados**, e por isso **invisíveis ao hash de baseline**:
`git diff` não enxerga arquivo untracked. Quem confere só o hash conclui "árvore
limpa" com eles lá.

O `.db.test.ts` está guardado por `describe.skipIf(!process.env.RUN_DB_TESTS)` —
inerte na suíte normal, **vivo** em `RUN_DB_TESTS=1 pnpm --filter web test`, que
é comando que este projeto roda. Ele executa `REVOKE`/`GRANT` contra o Neon de
dev. Se o processo morrer no meio outra vez, **o muro de escrita fica aberto**.

A diferença já aparece na contagem: **60 arquivos / 34 pulados** hoje, contra
**59 / 6** no gate de features.

**Não apaguei** — não é meu arquivo e a árvore tem de voltar como a encontrei.
**Não usei as asserções dele** como evidência: bancada de processo que morreu não
é evidência auditada. Li a lista de casos como conferência de cobertura, e
escrevi a minha. Decisão de apagar é sua (seção 7).

---

## 4. O que se sustentou — a lista do que **não** virou achado

Um gate de falhas que só lista problema mente sobre o produto. O que aguentou
sabotagem real:

- **A chamada de IA não cai.** Nem com o INSERT revogado no Postgres, nem com o
  banco travado 8 s. As duas camadas de `try/catch` são independentes de verdade.
- **O log da perda não vaza payload clínico** — a disciplina da B373 se mantém na
  cadeia nova.
- **Os tokens sobrevivem à falta de preço.** O derivado (custo) se perde; o dado
  (contagem) fica.
- **Os quatro caminhos de "não gravar" fecham**, inclusive a `usageMetadata`
  presente e vazia da B378 e a rede caindo no meio.
- **Append-only aguenta corrida**: 2 e 10 chamadas simultâneas do mesmo rascunho
  produzem 2 e 10 linhas, com zero perda e zero rejeição.
- **A franquia não debita duas vezes sob corrida real.**
- **A RLS é fail-closed em cinco tentativas de cinco**, incluindo contexto
  forjado e escrita de tenant NULO por SQL cru — e o contexto não vaza para a
  consulta seguinte da mesma conexão.
- **O banco recusa preço duplicado** por índice único, e preço com vigência
  futura é ignorado.
- **Nenhum `NaN` chega ao banco** por nenhum dos caminhos que tentei.

---

## 5. Diagnóstico de arquitetura — quando este desenho de medição deixa de servir

O desenho é: **gravação síncrona, best-effort, pendurada no caminho da chamada de
IA**. A pergunta não é "a tabela aguenta?" (o gate de features respondeu por
volumetria: anos de folga). É **"quando best-effort deixa de ser bom o
suficiente?"**.

| Faixa | Limite | Onde estamos |
|---|---|---|
| 🟢 **Confortável** | a escrita é 1 `SELECT` indexado + 1 `INSERT` estreito, pendurada numa operação de segundos a minutos; perder uma linha custa uma linha | **aqui**. O scribe absorve a latência e a perda é rara e barata |
| 🟡 **Atenção** | (a) a latência do banco entra no orçamento de **resposta ao usuário**; ou (b) a taxa de perda deixa de ser observável | **gatilho já datado: o sprint 4.** A rota de streaming responde em tempo de conversa e não dilui 8 s (🟡 F4). E hoje **não existe contador de linha perdida nem de chamada não medida** (🟡 F5) — a perda só aparece em log raspado (🟡 F3). Ação: orçamento de tempo explícito no sink + um contador das duas perdas |
| 🔴 **Agir** | o custo medido virar base de **cobrança ou repasse** entre sócios | a D110 já promete que essa é a base factual. No dia em que um real trocar de mão por causa deste número, best-effort com perda silenciosa não serve: precisa de outbox (grava o consumo na mesma transação do fato) ou fila com retentativa e reconciliação contra a fatura do provedor |

**Nenhum gatilho disparado neste sprint.** O que eu observaria antes dos outros
não é volume: é **a primeira vez que uma linha se perder em produção sem ninguém
notar** — e, do jeito que está, ninguém notaria.

---

## 6. Estado da árvore e do banco

**Baseline tirado ANTES de qualquer sabotagem** (o anterior, `c514e4e4…`, foi
invalidado de propósito pelo dono ao registrar a B379 e ao pôr o sprint 2 em
`in_progress`):

| | Antes | **Depois** |
|---|---|---|
| `git rev-parse HEAD` | `9f541cb` | `9f541cb` |
| `git diff \| git hash-object --stdin` | `fe26d9dccb50616033766675513d008fbf88248f` | **`fe26d9dccb50616033766675513d008fbf88248f`** |
| `git status --porcelain` | 33 entradas | **33 entradas** |

> ⚠️ **O hash do diff não cobre arquivo não rastreado.** Por isso a contagem de
> `git status` vai junto — foi ela que expôs o 🔵 F10. Hash igual **não** é prova
> de árvore limpa.

**Meus temporários foram apagados**: `apps/web/test/ZZ2-falhas-medicao.db.test.ts`,
`packages/db/scripts/ZZ2-orfao.mjs`, `packages/db/scripts/ZZ2-check.mjs`. Busca
por `ZZ2*` volta vazia. Os dois `ZZ-*` que sobram **não são meus** (🔵 F10).

**Banco de dev, conferido ao fim:**

```
trigger zz2*=0  funcao zz2*=0  AiUsageEvent zz2=0  UsageCounter zz2=0
AiModelPrice=0  AiCallUsage=0
grants: {"pr_ins":false,"pr_sel":true,"us_ins":true}
check-app-write-grants.mts → OK: nenhuma tabela de leitura está gravável (exit 0)
```

Cada `REVOKE` foi desfeito no `finally` do próprio caso; o trigger e a função de
lentidão foram removidos; o tenant sintético, o preço semeado e a linha órfã
foram apagados. **Produção não foi tocada** — a bancada tinha um fusível que
aborta se `DATABASE_URL` não for o host de dev.

**Suítes, rodadas EM SÉRIE** (nunca em paralelo — foi o paralelismo que gerou a
B379), antes e depois de todas as sabotagens:

| Suíte | Antes | **Depois** |
|---|---|---|
| `@repo/contracts` | 517 passed / 24 arq. | — |
| `@repo/core` | 678 passed / 54 arq. | — |
| `web` | 570 passed + 34 skipped / 60 arq. | **570 passed + 34 skipped / 60 arq.** |
| `@repo/db` com `RUN_DB_TESTS=1` | 140 passed, **0 skipped** / 17 arq. | **140 passed, 0 skipped / 17 arq.** |

**`RUN_DB_TESTS=1` esteve ligado e não houve skip** — skip não é verde, e aqui os
104 testes atrás do gate rodaram contra o Neon. **Zero flake** nesta rodada, com
tudo em série.

Nenhum commit foi feito. Nenhum arquivo de produção foi tocado por mim.

---

## 7. Resumo para quem decide

**Entreguei**: os 7 cenários exercidos contra o Postgres real com a cadeia de
produção ligada (29 casos, todos com observado impresso ao lado do esperado); a
prova de que `structure()` conclui com o banco recusando **e** travado; a corrida
real de 2 e 10 chamadas simultâneas; cinco tentativas de furar a RLS; o relatório
de conferência atacado por cinco entradas ruins; o diagnóstico de arquitetura em
3 faixas com o gatilho datado; e a árvore e o banco de volta ao baseline, com os
hashes.

**Decisões que tomei sozinho**:

- **Não rodei carga**, pelo mesmo motivo do gate de features. Se eu estiver
  errado: nada muda neste sprint, mas o sprint 4 precisa de carga de verdade e
  não herda nada daqui.
- **Não usei a bancada da tentativa morta como evidência** — escrevi a minha e li
  a dela só como conferência de cobertura. Se eu estiver errado, o custo foi
  refazer trabalho; o risco que evitei foi assinar medição que não auditei.
- **Não apaguei os dois `ZZ-*` alheios** nem os rodei. Se eu estiver errado, eles
  ficam mais um dia na árvore — e a mina do 🔵 F10 segue armada.
- **Classifiquei tudo do relatório como 🟡 e não como 🔴.** A fronteira: o
  AC-2.3.4 pede que o script some por kind e por modelo, e ele soma. O que achei
  é robustez de entrada e escopo de leitura. **Se você discordar, o veredito vira
  🔴 sem nenhuma medição mudar** — a fronteira é de escopo, não de evidência.
- **Semeei em dev** um tenant sintético, um preço e uma linha órfã, todos
  removidos e conferidos a zero.

**Preciso que você faça**:

1. **Decidir o destino dos dois `ZZ-*` da tentativa morta** (🔵 F10) — apagar, ou
   promover o `.db.test.ts` a suíte permanente com revisão. Enquanto ficar como
   está, `RUN_DB_TESTS=1` na suíte de `web` dispara sabotagem de GRANT contra o
   Neon de dev sem ninguém pedir.
2. **Decidir se as três faltas do relatório (🟡 F1, F2, F2b) entram como bug
   antes do sprint 7**, que vai desenhar tela sobre esse número. As três produzem
   `R$ 0,00` que se lê como "não gastamos nada".
3. **Decidir sobre a distinção do custo zero (🟡 F3)**: é lacuna de SPEC, não
   defeito. Ou entra um campo que carimbe o motivo (`sem_preco` × `falha_ao_ler`),
   ou o texto do relatório para de afirmar a causa que ele não conhece.
4. **Decidir se o contador de perdas entra no sprint 3** (🟡 F4 + F5) — linha
   perdida e chamada não medida hoje não são contadas em lugar nenhum, e é o que
   separa a faixa 🟢 da 🟡 da seção 5.
5. **Decidir se a 🟡 F6 (P2002 cru na franquia) vira bug** — é código anterior a
   este sprint, e a invariante não quebra.

---

## Veredito final

# 🟢 PASSA

**Os seis cenários da cadeia de gravação se sustentam sob execução real**, e não
por teste com dublê: o Postgres que recusou o INSERT, travou por 8 segundos,
barrou o tenant forjado e recusou o preço duplicado é o Postgres. A chamada de IA
nunca caiu por causa de telemetria; os tokens nunca se perderam por causa do
preço; a RLS foi fail-closed em cinco de cinco; e a corrida real produziu
exatamente o que a D110 promete — duas linhas de consumo e um só débito de
franquia.

**O que fica aberto é o sétimo cenário**, e é coerente com o que o gate de
features já tinha apontado: o `ai-usage:report` é o único critério sem rede
automatizada nenhuma, e é onde estão os cinco 🟡. Nenhum deles perde dinheiro no
caminho da gravação — todos fazem o **leitor** dizer `R$ 0,00` quando a resposta
certa seria "não sei" ou "não posso ver daqui". Isso não reprova a entrega, mas
**reprovaria uma tela construída sobre ela sem conserto**, e o sprint 7 é essa
tela.

**Ressalva de processo que não é sobre o código**: o 🔵 F10 é a segunda vez nesta
SPEC que um gate deixa arquivo executável não rastreado na árvore. Hash de `git
diff` não vê arquivo untracked — quem auditar só pelo hash vai concluir "limpo"
com uma sabotagem de GRANT adormecida no repositório.

> Quem conserta é o `corrigir-bugs`; este gate mede e não conserta. Nenhum
> arquivo de produção foi tocado, nenhum `progress` foi marcado, nenhum commit
> foi feito.
