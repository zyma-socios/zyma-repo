# Gate `testar-sistema:falhas` — Sprint 2 da **SPEC-ASSISTENTE-IA** (Medir o que já se gasta)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** `docs/gates/2-testar-sistema-falhas.md`
> já existe e é do sprint 2 da **`SPEC-PRE-PENTEST`**. Escrever lá teria destruído
> relatório alheio. O par direto deste arquivo é
> `assistente-ia-1-testar-sistema-falhas.md`.

- **Skill**: `testar-sistema`, passo 2 (cenários de falha) · **Quem rodou**: `qa-tester`
- **Branch**: `feat/assistente-ia-s2-medir-custo`, sobre `108a869`, trabalho do sprint **não commitado**
- **Banco**: Neon de **dev** (`ep-falling-mouse`). Produção (`ep-solitary-paper`, bloco `#Prod` comentado) **não foi tocada em nenhuma das duas rodadas**
- **Este arquivo cobre DUAS rodadas.** A 1ª (2026-08-20, sobre `9f541cb`) passou 🟢. A 2ª (2026-08-20, sobre `108a869`) **remediu os 7 cenários do zero** — nenhum número foi reaproveitado — e acrescentou as três frentes que nasceram entre elas

---

# 🟢 VEREDITO: PASSA

**A cadeia de gravação continua se sustentando sob execução real**, agora com a
coluna de raciocínio no meio dela. O que abriu nesta rodada não está no caminho
do dinheiro — está em **três lugares onde o sistema conta a própria história de
um jeito que não se sustenta na medição**: uma invariante que os comentários
juram ter teste e o dado sujo quebra (🟡 N1), um `throw` que a documentação diz
cair no arranque e cai no meio do job já debitado (🟡 N2), e uma coluna nova que
repete no *raciocínio* exatamente a confusão que o relatório evita com cuidado no
*dinheiro* (🟡 N4).

Nenhum deles reprova a entrega do sprint 2 — a razão da fronteira está na
seção 8, e ela é de escopo, não de evidência.

**Árvore ao fim, os dois indicadores** — ⚠️ medidos **excluindo este relatório**,
que é a entrega e por definição muda a árvore. Fingir hash idêntico com um
arquivo novo dentro dele seria a mesma desonestidade que o 🔵 F10 denunciou:

| | Antes | **Depois (sem este arquivo)** | Depois (bruto) |
|---|---|---|---|
| `git diff \| git hash-object --stdin` | `399ce6877f014ac410d34eb0bc457b814176ef14` | **`399ce6877f014ac410d34eb0bc457b814176ef14`** ✅ | `af9bf590…` |
| `git status --porcelain` | 26 entradas | **26 entradas** ✅ | 27 entradas |
| `git rev-parse --short HEAD` | `108a869` | `108a869` ✅ | `108a869` |

Reproduzível:

```
git diff -- . ':(exclude)docs/gates/assistente-ia-2-testar-sistema-falhas.md' \
  | git hash-object --stdin        → 399ce6877f014ac410d34eb0bc457b814176ef14
git status --porcelain | grep -v assistente-ia-2-testar-sistema-falhas | wc -l  → 26
```

**A única entrada nova entre as 27 é este relatório.** Nenhum arquivo de produção
foi tocado; nada foi commitado; nenhum `progress` foi marcado.

---

## 1. O que mudou entre as duas rodadas

| | 1ª rodada | 2ª rodada (esta) |
|---|---|---|
| Base | `9f541cb` | `108a869` |
| Casos exercidos | 29 | **39** |
| Injeção de falha de escrita | `REVOKE INSERT` **global** | **trigger com alcance ao prefixo `zz3-`** |
| Frentes novas | — | dica de status HTTP · `throw` do construtor · `thinkingTokens` |
| Resíduo deixado | nenhum (mas achou resíduo alheio — 🔵 F10) | nenhum |

**As três frentes que nasceram entre as rodadas**, e duas são território direto
deste gate:

1. **`packages/core/src/adapters/provider-http-hint.ts`** (novo) — muda o que
   acontece **quando o provedor falha**;
2. **o modelo padrão do Gemini foi REMOVIDO** — modo de falha novo, `LLMError` no
   construtor;
3. **`thinkingTokens`** — migration `20260820140000`, coluna nova, e o token de
   raciocínio passou a entrar em `outputTokens` no Gemini (B388).

### ☠️ Por que a sabotagem da 2ª rodada é diferente da 1ª — e é melhoria, não atalho

A 1ª rodada derrubou a gravação com `REVOKE INSERT ON "AiCallUsage" FROM zyma_app`,
e o próprio relatório dela registrou o risco disso no 🔵 F10: **processo morto no
meio deixa o muro de escrita aberto**. Nesta rodada o dev server do dono estava
**rodando**, então um REVOKE global pegaria o tráfego real dele.

Troquei por um `TRIGGER BEFORE INSERT` que só dispara para `NEW."model" LIKE
'zz3-%'`. Prova a mesma coisa — **o Postgres recusa o INSERT e a chamada de IA não
pode cair** — com raio de alcance zero. O erro que chega ao `try/catch` é
`P0001` em vez de `42501`; a contenção medida é idêntica, porque o que está sob
teste é o `catch`, não o código do erro.

**O `REVOKE` foi conferido de outra forma**: `check-app-write-grants.mts` rodou ao
fim e devolveu `exit 0` com `AiCallUsage → SELECT, sem UPDATE/DELETE`.

### O guard contra o caso vácuo, de novo

Primeiro caso da bancada (`C0`), antes de qualquer sabotagem: chamada normal grava
**1 linha** com `costMicros=2700`, a conta à mão `1000×1.500.000/1e6 +
200×6.000.000/1e6`. Sem ele, todo "0 linhas" das sabotagens passaria igual com a
bancada desligada.

> ☠️ **A 1ª rodada reprovou por defeito do próprio teste** (`stubGemini(undefined)`
> disparava o valor padrão do parâmetro e exercia o oposto do que o caso dizia).
> A sentinela `Symbol` que conserta isso foi reescrita nesta bancada.
> **E esta rodada teve o seu próprio defeito de bancada**: o `C3e` afirmava que o
> adapter lançaria, sem eu ter desligado o texto da resposta no dublê — a
> asserção estava errada, não o produto. Registro os dois porque um gate que só
> mostra o produto falhando esconde metade do que aconteceu.

---

## 2. Os sete cenários, remedidos

Formato: **o que fiz** · **o que aconteceu** · **o que era esperado**.
Todos os números abaixo são desta rodada.

### Cenário 1 — a gravação falha e a chamada de IA não pode cair

| # | Sabotagem | Observado | | |
|---|---|---|---|---|
| C1a | trigger recusa o INSERT (`P0001`) | `structure()` **concluiu**; **0 linhas** | conclui, perde a linha | ✅ |
| C1b | trigger com `pg_sleep(8)` | concluiu; **8295 ms**; 0 linhas | conclui | ✅ **com a ressalva do 🟡 F4** |
| C1c | gravação recusada, capturando o log | log **sem** texto clínico; `model`, `period`, `costMicros` e as contagens todas `[removido]` | não vazar payload (B373) | ✅ |

**O que sustenta a conclusão sobre o `processJob`**: o sink só é alcançável de
dentro do `structure()`. Provado que `structure()` conclui com o banco recusando
e travado, o `processJob` conclui por construção.

**A ressalva do C1b tem detalhe novo.** O `timeout` da transação do Prisma
**dispara** — a mensagem capturada é literal:

```
Transaction already closed: … The timeout for this transaction was 5000 ms,
however 8080 ms passed since the start of the transaction.
```

Ou seja: o timeout de 5 s existe, é atingido, **e não corta nada** — ele só é
avaliado depois que a instrução volta do Postgres, aos 8 s. O efeito prático é
o pior dos dois mundos: a chamada esperou o tempo inteiro **e** perdeu a linha
assim mesmo.

### Cenário 2 — falha ao carregar o preço

| # | Sabotagem | Observado | | |
|---|---|---|---|---|
| C2a | a função de preço **lança** | linha gravada: `costMicros=0`, `priceRuleId=null`, **`in=1000`, `out=200`, `think=50` preservados** | AC-2.2.3 | ✅ |
| C2b | a mesma linha ao lado de um modelo **sem preço cadastrado** | **indistinguíveis** em `costMicros`, `priceRuleId`, os três de token, `period` — e **a coluna nova não separa** | a SPEC assume que "os dois se separam no log" | ⚠️ **B383** |

O log de perda sai assim, medido:

```
ERROR [ai-usage] falha ao gravar consumo de IA — a chamada seguiu
  kind=scribe provider=gemini model=[removido] period=[removido]
  costMicros=[removido] inputTokens=[removido] outputTokens=[removido]
```

Sobram `kind` e `provider` — `model`, `period`, custo e contagens são raspados
(não estão em `SAFE_CONTEXT_KEYS`). **A distinção que a SPEC delegou ao log não
está no log**, e `thinkingTokens` nem sequer é logado. **B383 segue aberta e a
coluna nova não a resolve.**

### Cenário 3 — os caminhos de "não gravar", agora com a coluna nova

| # | Resposta do provedor | Observado | | |
|---|---|---|---|---|
| C3a | HTTP 500 | lança `Gemini HTTP 500. Prováveis causas: …`; **0 linhas** | ✅ |
| C3b | 200 **sem** `usageMetadata` | não lança; **0 linhas**; **nem avisa** | ✅ **ver 🔵 N6** |
| C3c | 200 com `usageMetadata` **vazia** (**B378**) | não lança; **0 linhas**; **avisa** `sem contagem` | ✅ **B378 de pé com a coluna nova** |
| C3d | rede caiu (`fetch` rejeita) | lança `Falha ao estruturar a transcrição.`; **0 linhas** | ✅ |
| C3e | **novo** — pensou e **não** respondeu (`thoughts` sem `candidates`, sem texto) | **lança E grava**: `out=624`, `think=624`, `custo=3759` | ✅ |
| C3f | **novo** — `thoughtsTokenCount` ausente | `out=200`, `think=0` | ✅ |
| C3g | **novo** — a medição real do dono `{6, 1, 111}` | `in=6`, **`out=112`**, `think=111`, e `6+112 = 118 = totalTokenCount` | ✅ |

**O C3g é a prova de mesa da B388**: o `totalTokenCount` do Google só fecha com o
raciocínio somado, e fecha. **O C3e é o caso que a coluna nova tornou possível** —
uma chamada que gastou 624 tokens pensando e não devolveu prontuário. Ela falha
para o médico **e** vira linha de custo, porque foi paga. Antes da B388 ela sumia
inteira. A ordem que faz isso funcionar é `recordLlmUsage` **antes** do
`if (!text) throw`, e ela está medida.

### Cenário 4 — concorrência

| # | Prova | Observado | | |
|---|---|---|---|---|
| C4a | 2 `structure()` simultâneos, mesmo `refId` | 2 `fulfilled`; **2 linhas** | append-only (D110) | ✅ |
| C4b | 10 simultâneos, mesmo `refId` | **0 rejeitadas; 10 linhas** | sem perda silenciosa | ✅ |

**A parte da FRANQUIA deste cenário eu NÃO remedi, e digo por quê** — está na
seção 8 como decisão. `apps/web/lib/ai-quota.ts` **não está entre os arquivos que
este sprint tocou** (conferido: `git status --porcelain` não o lista, e o último
commit que o tocou é `6590809`, anterior ao sprint). O código é byte a byte o que
a 1ª rodada mediu contra o Postgres real, e o achado dela virou **B384**, aberta.
Carrego o resultado dela: contador **1 → 2**, **um** `AiUsageEvent`, e a perdedora
recebendo `P2002` cru.

### Cenário 5 — dado sujo e borda

| # | Entrada | Observado | | |
|---|---|---|---|---|
| C5a | tokens **negativo** (`-500`) e **fracionário** (`10.7`) | `in=0`, `out=10` | ✅ |
| C5b | `NaN` e `Infinity`, inclusive em `thoughts` | tudo `0`; **nenhum `NaN` no banco** | ✅ |
| C5g | preço com `effectiveFrom` em **2099** | ignorado; custo `2700` do vigente | ✅ |
| C5h | 2º preço com o **mesmo** `effectiveFrom` | banco recusa: **P2002** | ✅ |
| C5i | `period` malformado (`"2097-5"`) | recusado pelo **Zod**, na fronteira | ✅ |
| C5c | tokens **absurdos** (900 M) | **linha inteira PERDIDA** | ⚠️ **🔵 F7** |
| C5j | `costMicros` acima do **int4** | barrado pelo **Postgres**, não pelo Zod | ⚠️ **🔵 F8** |
| C5d | **novo** — `thoughtsTokenCount` acima do teto (60 M) | **linha inteira PERDIDA** | ⚠️ **🟡 N3** |
| C5e | **novo** — `candidatesTokenCount` **string** + `thoughts` numérico | `out=0`, `think=111` — **invariante violada e gravada** | 🔴 do cenário → **🟡 N1** |
| C5f | controle do C5e — `promptTokenCount` **string** | `in=1000`, coage bem | — |

### Cenário 6 — RLS sob ataque (fail-closed é o esperado)

| # | Ataque | Observado | |
|---|---|---|---|
| C6a | consumo **sem `tenantId`** pelo sink | recusado, com mensagem que nomeia a RLS | ✅ |
| C6b | `zyma_app` grava `tenantId` NULO por SQL cru | **`42501`** | ✅ |
| C6c | contexto **forjado** (sessão de A gravando como B) | recusado; **0 linhas** do tenant forjado | ✅ |
| C6d | sessão **sem** contexto | vê **0** — e o guard por BYPASSRLS confirma que a linha existe (**1**) | ✅ |
| C6e | vazamento de contexto na mesma conexão | dentro do `withTenant`: **1**; fora: **0** | ✅ |

**Fail-closed em cinco de cinco**, de novo. O C6d é o par que impede o caso
vácuo: sem o guard por BYPASSRLS, "não vê nada" passaria com a linha nunca
gravada.

### Cenário 7 — o relatório `ai-usage:report` (**AC-2.3.4**)

Semeei em **`2097-05`** — período impossível — para não encostar no mês do dono.

| Argumento / papel | Observado | |
|---|---|---|
| `2097-05` sob `zyma_app` | 2 chamadas, **R$ 0,0094** | — |
| `2097-05` sob `neondb_owner` (BYPASSRLS) | **3 chamadas, R$ 0,4094** | **B382** |
| `""` (vazio) | `período  (mês corrente)`, 0 chamadas, **exit 0** | **B380** |
| `2026-13` · `2026-00` · `9999-99` · `0000-01` | aceitos; `R$ 0,0000` confiante; **exit 0** | **B381** |
| `agosto` · `2026-8` · `26-08` · `2026-08-01` | `Período inválido`, **exit 1** | ✅ |
| 1 chamada com raciocínio + 1 "pré-migration" no MESMO grupo | `2 chamadas · saída 1.428 · raciocínio 624` | **🟡 N4** |
| `2026-08` (o mês real do dono) | 1 chamada, `R$ 0,0020`, raciocínio **0** | ✅ **e ver 🔵 N7** |

**A B382 ficou muito mais concreta nesta rodada.** Mesma base, mesmo período,
papéis diferentes:

```
zyma_app      →  2 chamada(s)   TOTAL: R$ 0,0094
neondb_owner  →  3 chamada(s)   TOTAL: R$ 0,4094
```

**97,7% do gasto do período é invisível** ao papel que o próprio cabeçalho do
script chama de "a conexão padrão do `.env`". Uma linha só, de tenant que não é
`Organization`, e o relatório some com 42× o total que ele imprime.

---

## 3. Achados NOVOS desta rodada

### 🟡 N1 — a soma da B388 **concatena** quando o provedor manda string, e a invariante que três comentários juram ter teste vai para o banco quebrada

A linha é `packages/core/src/adapters/gemini-llm.ts`, dentro de `medidaDoGemini`:

```ts
...(temSaida ? { outputTokens: (candidatos ?? 0) + (raciocinio ?? 0) } : {}),
```

Com `candidatesTokenCount: "200"` (string) e `thoughtsTokenCount: 111`, o `+` do
JavaScript **concatena**: `"200" + 111 === "200111"`. `Number.isFinite("200111")`
é `false`, então `contagemUtil` devolve **0**. Medido (C5e):

```
outputTokens = 0     thinkingTokens = 111     invariante violada = true
```

**A invariante `thinkingTokens <= outputTokens` está declarada em quatro lugares**
— no `schema.prisma` ("Invariante: `thinkingTokens <= outputTokens`, nos dois
provedores"), no docblock de `medidaDoGemini` ("Invariante: … e ela tem teste"),
em `TokensDaChamada` e na migration ("Invariante gravada em teste nos dois
adapters"). **Nenhum desses testes exercita entrada de tipo errado**, e a linha
violada é gravada sem um erro.

**A assimetria é o coração do defeito** (controle C5f): a leitura de entrada é
`Math.max(0, prompt - (cacheRead ?? 0))` — o `-` **coage** e `"1000"` vira `1000`
corretamente. Só a saída, que ganhou a soma nesta mudança, quebra.

**E é realista, não hipótese de laboratório.** O docblock do próprio arquivo diz:
*"Não há SDK do Gemini neste projeto: a chamada é `fetch` cru e a forma do
`usageMetadata` é declarada À MÃO … não existe `.d.ts` instalado contra o que
conferir"*. A serialização JSON do protobuf do Google renderiza campo `int64`
como **string**; um campo de contagem que seja alargado para `int64` numa versão
de API chega como `"200"` sem aviso. Foi exatamente assim que a B388 nasceu — a
forma escrita de memória.

⚠️ **E o erro sai para baixo**: `outputTokens=0` zera a maior parcela do custo. A
fatura do provedor vem **maior** que o painel — a direção que ninguém investiga.

### 🟡 N2 — o `throw` do construtor cai **depois** do débito e do lease, e **fora** do `try/finally` — e a documentação promete o contrário

**Primeiro, a boa notícia, porque ela é a pergunta que o escopo fez.** Quando o
construtor lança, **nada pago foi gasto**:

| Prova | Observado |
|---|---|
| G1 — sem `model` e sem env | lança `LLMError`; **`chamouFetch = false`** |
| G2 — `GEMINI_MODEL="   "` | tratado como ausente; lança |
| G4 — `buildScribeService` com `DEEPGRAM_API_KEY` presente | ASR escolhido = **`deepgram`**; **lançou**; **`chamouRede = false`** |

`buildScribeService` monta `asr` e `llm` no mesmo literal de objeto
(`apps/web/lib/scribe-services.ts:214`); `asr` é avaliado **antes**, mas o
construtor do `DeepgramASRAdapter` só monta o cliente do SDK e **não faz I/O**.
Então a transcrição paga não acontece e não é jogada fora. **A hipótese do escopo
se confirma.**

**Agora o que a medição achou no lugar.** As posições no worker do scribe
(`apps/web/app/api/worker/scribe/route.ts`), medidas mecanicamente (G5):

```
consumeAiConsult   linha 271   ← a franquia do cliente JÁ foi debitada
acquireScribeLease linha 389   ← o lease JÁ foi tomado
buildScribeService linha 415   ← ☠️ é AQUI que o construtor lança
try {              linha 418
  …                             ← o pipeline
} finally {                     ← libera o lease, descarta o áudio
  releaseScribeLease linha 550
```

**A construção está entre o lease e o `try`.** Se ela lançar, a exceção escapa do
handler inteiro e, de uma vez: a **franquia já foi debitada** (a clínica perdeu
uma consulta do plano por um erro de configuração nosso), o **lease fica preso**
até o TTL de 360 s, o **áudio não é descartado**, o rascunho **não vai a FALHOU**
(a tela do médico fica girando) e o worker devolve 500 — que faz o QStash
reentregar, encontrar o lease vivo, receber 409, e repetir até o TTL.

⚠️ **E o worker de IMPORTAÇÃO faz o oposto, no mesmo repositório**: ele envolve
`buildLLM` em `try/catch` e marca o registro como falho com mensagem ao usuário
(`app/api/worker/import/route.ts:199`). Medido em G5: `importProtegeBuildLLM =
true`, `construcaoForaDoTry = true`. **Os dois caminhos de LLM do produto tratam
o MESMO erro de construção de formas opostas.**

⚠️ **A parte de registro, e ela é da classe que este repositório já cataloga
(B352, D80, B370): o comentário afirma mais do que o código faz.** O bloco
`☠️ POR QUE NÃO HÁ MODELO PADRÃO` diz, com todas as letras:

> *"este adapter LANÇA na construção — **em produção, no arranque**. … Erro de
> configuração no arranque acontece **antes de qualquer paciente entrar na
> sala**"*

**Não é o que acontece.** `buildLLM` é chamado **por job**, dentro do request
(`route.ts:415`), e não na inicialização do módulo — não há construção em tempo
de arranque em lugar nenhum. Em Vercel serverless não existe "arranque" separado
do request. O paciente **já entrou na sala**, a consulta **já foi gravada** e a
franquia **já foi debitada** quando o `throw` acontece.

A decisão de não ter padrão continua certa e as medições que a sustentam também.
**O que está errado é a promessa de quando a falha chega** — e é ela que faria
alguém não pôr a construção dentro do `try`.

### 🟡 N3 — a coluna nova acrescenta um caminho de perda **total** da linha

`thinkingTokens` passa pelo mesmo `ContagemDeTokensSchema` (teto de 50 M) dos
outros quatro. Medido (C5d): `thoughtsTokenCount: 60_000_000` faz o Zod recusar
**a linha inteira** no sink — a chamada segue e a medição some, inclusive
`costMicros`, `inputTokens` e `outputTokens`, que estavam corretos.

É a mesma forma do 🔵 F7 da 1ª rodada, mas por uma **porta nova**: um valor ruim
num campo **declaradamente informativo, que não entra no custo**, destrói o
registro **de custo**. A superfície do F7 cresceu em um campo, e o campo que
cresceu é o que menos importa para a conta.

### 🟡 N4 — a coluna de raciocínio repete no *pensamento* a confusão que o relatório evita com cuidado no *dinheiro*

O relatório é escrupuloso com `R$ 0,00`: quatro casas decimais de propósito, a
nota do `priceRuleId` nulo, o `ℹ️` do escopo sob RLS. **Com a coluna nova ele não
é.** Medido (R7) — dois registros do mesmo modelo, um medido e um "pré-migration":

```
gemini/zz3-modelo    2 chamadas    entrada 164    saída 1.428    └─ raciocínio 624
```

Quem lê conclui "44% da saída foi pensamento". A verdade é que **uma** chamada foi
87% pensamento e a outra **não foi medida**. O relatório declara a regra para
desfazer isso:

> *"Linhas anteriores a 2026-08-20 trazem 0 aqui porque a coluna não existia: 0
> nelas significa 'não medido', não 'não pensou'."*

**Mas ele não imprime a data**, e as linhas saem **agregadas** por `kind` e por
modelo — um grupo mistura os dois lados da migration e some com a diferença. **A
regra que o relatório dá não pode ser aplicada com o que o relatório mostra.**

E não é caso de laboratório: a **única linha real** de `AiCallUsage` hoje é
`2026-08`, posterior à migration, e imprime `raciocínio 0`. Um leitor que só tem
a nota não sabe dizer se aquele 0 é "não pensou" ou "não medido" — e a resposta
certa (`gemini-3.5-flash-lite` não pensa) está num docblock, não no relatório.

### 🔵 N5 — a dica cobre **1 de 6** adapters que lançam com status de provedor

`dicaDeStatusDeProvedor` está ligada em **um** lugar: `gemini-llm.ts:338`. Os
outros cinco que lançam com status seguem crus:

| adapter | lança com status | dica |
|---|---|---|
| `gemini-llm.ts` | 1 site | ✅ |
| **`gemini-assistant.ts:158`** | 1 site | ❌ `Gemini HTTP ${res.status}.` |
| `deepseek-intent.ts:118` | 1 site | ❌ |
| `meta-whatsapp.ts` · `qstash-queue.ts` | 1 site cada | ❌ |
| `bry-signature.ts` | 4 sites | ❌ (e é a **B374**, aberta) |

⚠️ **O que faz disto achado e não inventário**: `gemini-assistant.ts` é o **mesmo
provedor**, e é o adapter do **sprint 4**. É também o gêmeo já registrado que
esqueceu o `thoughtsTokenCount` (**B389**). A dor exata que a dica resolve — o
dono recebendo `Gemini HTTP 404.` e não conseguindo diagnosticar um erro trivial
de configuração — **volta no lugar em que o próximo sprint constrói**, no mesmo
arquivo que já esqueceu a mudança irmã.

### 🔵 N6 — as duas perdas silenciosas fazem barulhos **diferentes**, e a mais provável é a mais quieta

Refina o 🟡 F5 da 1ª rodada com uma distinção que ela não tinha:

| Caso | Caminho | Aviso |
|---|---|---|
| C3c — `usageMetadata: {}` (**B378**) | `medidaDoGemini` devolve objeto → `reportarChamadaDeIa` → `temContagem` falso | **avisa** `chamada de IA sem contagem de tokens` |
| C3b — **sem** `usageMetadata` | `medidaDoGemini` devolve `null` → `recordLlmUsage` sai no `if (!info.detalhe) return` | **silêncio total** |

O caminho que **não avisa nada** é justamente o de "o provedor parou de mandar o
bloco de uso" — que é o modo de falha realista de uma atualização de API. O que
avisa é o bloco presente e vazio, que é o caso raro. **A defesa está no lugar
menos provável.**

### 🔵 N7 — a prova real do entregável traz **0** na coluna que motivou a mudança

A única linha real de `AiCallUsage` é `gemini/gemini-3.5-flash-lite`, `in=323`,
`out=115`, **`thinkingTokens=0`**, `costMicros=1994` (aritmética conferida à mão:
`323×1.555.860/1e6 + 115×12.965.500/1e6 = 1993,57 → 1994` ✅).

O modelo escolhido pelo dono **não pensa** — é o que a tabela de custo do próprio
docblock mostra (`gemini-3.5-flash-lite`: raciocínio 0). Então a coluna que a
B388 abriu **nunca foi exercida de ponta a ponta por uma chamada paga de
verdade**. A aritmética está provada (C3g reproduz `{6, 1, 111}` exatamente, com
dublê), mas **a linha de evidência do sprint não distingue "funciona" de "sempre
zero"**. Não é defeito; é o limite do que a prova do entregável prova.

---

## 4. O estado de cada achado da 1ª rodada

| 1ª rodada | Bug | Estado na 2ª | Evidência desta rodada |
|---|---|---|---|
| 🟡 F1 | **B380** | **aberto** | R3 — `""` → `período  (mês corrente)`, exit 0 |
| 🟡 F2 | **B381** | **aberto** | R4 — `2026-13`/`9999-99`/`0000-01` aceitos, exit 0 |
| 🟡 F2b | **B382** | **aberto, e pior do que parecia** | R1×R2 — `R$ 0,0094` × `R$ 0,4094` (97,7% invisível) |
| 🟡 F3 | **B383** | **aberto; a coluna nova não ajuda** | C2b — indistinguíveis inclusive em `thinkingTokens` |
| 🟡 F4 | — | **confirmado, com detalhe novo** | C1b — 8295 ms; o timeout de 5 s do Prisma dispara e não corta |
| 🟡 F5 | — | **confirmado e refinado** | C3b × C3c → 🔵 N6 |
| 🟡 F6 | **B384** | **aberto** (não remedido — seção 8) | `ai-quota.ts` byte a byte igual ao da 1ª rodada |
| 🔵 F7 | — | **confirmado, e com porta nova** | C5c; a porta nova é 🟡 N3 |
| 🔵 F8 | — | **confirmado** | C5j — barrado pelo Postgres, não pelo Zod |
| 🔵 F9 | — | **confirmado, e agora é metade de um defeito** | C5f coage bem; C5e (a soma) não → 🟡 N1 |
| 🔵 F10 | — | ✅ **RESOLVIDO** | `find -iname "ZZ*"` na árvore volta vazio; os dois arquivos alheios sumiram |

---

## 5. O que se sustentou — a lista do que **não** virou achado

Um gate de falhas que só lista problema mente sobre o produto.

- **A chamada de IA não cai.** Nem com o Postgres recusando o INSERT, nem com ele travado 8 s. As duas camadas de `try/catch` são independentes de verdade.
- **O corpo do erro do provedor NÃO atravessa** (H1): com `"…paciente Maria da Silva, CPF 123.456.789-00, dor de cabeça"` no corpo de um 400, a mensagem que sai é `Gemini HTTP 400.` e o `cause` está vazio. **A B373 continua de pé com a dica ligada.**
- **A dica não inventa causa** (H2): 400 e 418 devolvem string vazia (16 chars de mensagem, só o status); 401/403/404/429 e a **faixa** 5xx inteira (500/502/503/504 **e 507**) trazem causa e como investigar. **Nenhum status pede segredo em log.**
- **A dica é a que faltava ao dono** (H3): o 404 do Gemini traz `GEMINI_MODEL`, o comando de `ListModels` **e** a armadilha ("aparecer na lista NÃO prova que o modelo aceita `generateContent`").
- **A contenção da B373 não depende da lint furada (B390)**: cinco dos seis adapters que lançam com status têm teste próprio de "o corpo não entra na mensagem" — `gemini-llm`, `gemini-assistant`, `deepseek-intent`, `meta-whatsapp`, `qstash-queue`. O único sem teste é `bry-signature.ts`, que é a **B374**, aberta e com decisão do dono. **A rede segura onde este sprint mexeu.**
- **O construtor lança sem gastar nada**: `chamouFetch = false` no adapter isolado e `chamouRede = false` com `buildScribeService` montando um ASR Deepgram real.
- **A B378 sobreviveu à coluna nova**: `usageMetadata` presente e vazia continua não gravando, e continua avisando.
- **A aritmética da B388 fecha**: `6 + 112 = 118 = totalTokenCount`.
- **Chamada que só pensou vira linha**: `thoughts` sem `candidates` grava `out=624`, porque foi cobrada.
- **Os tokens sobrevivem à falta de preço**, incluindo `thinkingTokens`.
- **Append-only aguenta corrida**: 2 e 10 simultâneas do mesmo rascunho ⇒ 2 e 10 linhas, zero rejeição.
- **A RLS é fail-closed em cinco de cinco**, inclusive contexto forjado e tenant NULO por SQL cru, e o contexto não vaza para a consulta seguinte da mesma conexão.
- **Nenhum `NaN` chega ao banco** por nenhum dos caminhos tentados, inclusive pelo campo novo.
- **O relatório marca a coluna nova como contida**: o `└─` e a nota "somar as duas conta duas vezes" estão lá, e estão certos.

---

## 6. Diagnóstico de arquitetura — quando este desenho de medição deixa de servir

O desenho é: **gravação síncrona, best-effort, pendurada no caminho da chamada de
IA**. A pergunta não é "a tabela aguenta?" (o gate de features respondeu por
volumetria: anos de folga). É **"quando best-effort deixa de ser bom o
suficiente?"**.

| Faixa | Limite | Onde estamos |
|---|---|---|
| 🟢 **Confortável** | a escrita é 1 `SELECT` indexado + 1 `INSERT` estreito, pendurada numa operação de segundos a minutos; perder uma linha custa uma linha | **aqui**. O scribe absorve a latência, e a perda é rara e barata. **Evidência desta rodada**: 10 chamadas simultâneas, 10 linhas, zero rejeição |
| 🟡 **Atenção** | (a) a latência do banco entra no orçamento de **resposta ao usuário**; ou (b) a taxa de perda deixa de ser observável | **gatilho já datado: o sprint 4**, e esta rodada acrescentou dois motivos. (1) A rota de streaming responde em tempo de conversa e não dilui os 8 s do 🟡 F4 — **e o timeout de 5 s do Prisma não corta, está medido**. (2) Não existe contador de linha perdida nem de chamada não medida (🔵 N6), e a perda mais provável é a **mais silenciosa**. (3) `gemini-assistant.ts` — o adapter do sprint 4 — está fora da dica (🔵 N5) e fora da B388 (B389). **Ação**: orçamento de tempo explícito no sink + um contador das duas perdas |
| 🔴 **Agir** | o custo medido virar base de **cobrança ou repasse** entre sócios | a D110 já promete que este é o número factual. No dia em que um real trocar de mão por causa dele, best-effort com perda silenciosa não serve: precisa de outbox (grava o consumo na mesma transação do fato) ou fila com retentativa e reconciliação contra a fatura do provedor. **E antes disso o 🟡 N1 tem de fechar** — uma invariante que o dado sujo quebra em silêncio não sustenta cobrança |

**Nenhum gatilho disparado neste sprint.** O que eu observaria antes dos outros
continua não sendo volume: é **a primeira vez que uma linha se perder em produção
sem ninguém notar** — e, do jeito que está, ninguém notaria.

---

## 7. Estado da árvore e do banco

**Suítes, rodadas EM SÉRIE** (nunca em paralelo — foi o paralelismo que gerou a
**B379**), antes e depois de todas as sabotagens:

| Suíte | Baseline do dono | Antes | **Depois** |
|---|---|---|---|
| `@repo/contracts` | 519 | 519 / 24 arq. | **519 / 24 arq.** |
| `@repo/core` | 704 | 704 / 57 arq. | **704 / 57 arq.** |
| `web` (`RUN_DB_TESTS=1`) | 570 + 6 skip | **576, 0 skip** / 59 arq. | **576, 0 skip / 59 arq.** |
| `@repo/db` (`RUN_DB_TESTS=1`) | 142, 0 skip | 142 / 18 arq. | **142 / 18 arq.** |

**`RUN_DB_TESTS=1` esteve ligado nas duas suítes de banco e não houve skip** — skip
não é verde, e os 6 casos que ficariam pulados no `web` rodaram contra o Neon.
**Zero flake**, com tudo em série.

`check-types` verde nos quatro pacotes · `check-spec-tags` verde ·
`check-provider-error-body` (a lint da B373) verde.

**Banco de dev, conferido ao fim** — não presumido:

```
APAGADO: AiCallUsage=4  AiModelPrice=1  organization=1
SOBROU:  {"usoZz3":0,"precoZz3":0,"orgZz3":0}
triggers zz3=0   funcoes zz3=0

PROTEGIDOS — AiModelPrice=2 (esperado 2), AiCallUsage=1 (esperado 1)
  preco: gemini/gemini-3.5-flash-lite   cmt236scz00009b2gw0vqcyvm
  preco: anthropic/claude-haiku-4-5     cmt24vfj500009b9kx1044pd7
  uso:   gemini-3.5-flash-lite in=323 out=115 think=0 cost=1994 period=2026-08
Organization TOTAL = 22 (esperado 22)

check-app-write-grants.mts → OK: nenhuma tabela de leitura está gravável (exit 0)
```

**As três linhas protegidas estão intactas e idênticas ao censo que tirei antes de
começar.** Tudo que semeei foi em tenant sintético e no período impossível
`2097-05`; os triggers e funções foram removidos no `finally` de cada caso **e**
conferidos a zero ao fim.

**Meus temporários foram apagados**: `apps/web/test/ZZ3-falhas-r2.db.test.ts` e
quatro scripts `packages/db/scripts/ZZ3-*.mts`. `find -iname "ZZ*"` na árvore
volta vazio (o único acerto é `apps/web/.next/…/zz-audit`, cache do dev server do
dono, e `.next` é ignorado pelo git — conferido com `git check-ignore`).

> ⚠️ **O hash do diff não cobre arquivo não rastreado** — foi essa a lição do
> 🔵 F10. Por isso a contagem de `git status` vai junto, e as duas batem (com a
> exclusão declarada deste relatório — ver o topo).

Nenhum commit foi feito. Nenhum arquivo de produção foi tocado. Nenhum `progress`
foi marcado. **O arquivo alheio `docs/gates/2-testar-sistema-falhas.md` (da
`SPEC-PRE-PENTEST`) não foi tocado** — `git status` não o lista. O dev server do
dono na porta 3000 não foi derrubado e `db:generate` não foi rodado.

---

## 8. Resumo para quem decide

**Entreguei**

- Os **7 cenários remedidos do zero** contra o Postgres real, com a cadeia de produção ligada — **39 casos**, cada um com o observado impresso ao lado do esperado. Roda com: `RUN_DB_TESTS=1 npx vitest run test/ZZ3-falhas-r2.db.test.ts` (a bancada foi apagada; o relatório é o registro).
- As **três frentes novas** medidas: o `throw` do construtor (onde cai e o que já se gastou), a dica de status HTTP sob falha real com payload clínico no corpo, e os caminhos de "não gravar" com `thinkingTokens` no meio.
- O **relatório atacado por sete entradas**, incluindo a comparação de papéis que quantifica a B382 em 97,7%.
- **B380–B384 reafirmadas**, uma a uma, com o comando e a saída.
- O **diagnóstico de arquitetura em 3 faixas**, com o gatilho datado e três motivos novos na faixa 🟡.
- A **árvore e o banco de volta ao baseline**, com os dois indicadores e o censo dos dados protegidos.

**Decisões que tomei sozinho** (o que decidi · o palpite · o que muda se ele estiver errado)

1. **Troquei o `REVOKE INSERT` global da 1ª rodada por um trigger de alcance
   limitado.** Palpite: o que está sob teste é o `catch` do sink, não o código
   do erro do Postgres. **Se eu estiver errado**, não medi o caminho de
   *permissão* especificamente — mitigado por `check-app-write-grants.mts`, que
   rodou e passou. O que evitei: derrubar a gravação do tráfego real do dono, que
   estava com o dev server no ar.
2. **NÃO remedi a parte de franquia do cenário 4** (C4c/C4d da 1ª rodada) e
   carreguei o resultado dela. Palpite: `apps/web/lib/ai-quota.ts` não está entre
   os arquivos deste sprint (conferido mecanicamente) e é byte a byte o que foi
   medido contra o Postgres real. **Se eu estiver errado**, a invariante "duas
   linhas de consumo, um débito de franquia" está sem prova NESTA rodada — e ela
   é a que casa `AiCallUsage` com `AiUsageEvent`. Custo de me corrigir: montar
   assinatura e entitlements sintéticos, ~1 h.
3. **Não rodei carga (passos 3 e 4 da skill)**, pelo mesmo motivo das rodadas
   anteriores: o sprint não acrescenta rota, processo nem caminho de request.
   **Se eu estiver errado**: nada muda neste sprint, mas o sprint 4 precisa de
   carga de verdade e **não herda nada daqui**.
4. **Classifiquei o 🟡 N2 como 🟡 e não 🔴.** A fronteira: ele só dispara com
   `LLM_ADAPTER=gemini`, que hoje é configuração de dev, e o Anthropic (a escolha
   de produção do CLAUDE.md §4) não tem esse modo de falha. **Se você discordar —
   e a leitura "a franquia do cliente é debitada por erro de configuração nosso"
   sustenta 🔴 — o veredito deste gate vira 🔴 sem nenhuma medição mudar.**
5. **Semeei em dev**: um tenant sintético como `organization`, um tenant órfão, um
   preço e sete linhas de consumo, todos no período impossível `2097-05` ou em
   modelo com prefixo `zz3-`. Todos removidos e conferidos a zero, com os três
   registros protegidos do dono recontados um a um.

**Preciso que você faça** (cada item diz O QUE decidir)

1. **Decidir se o 🟡 N1 vira bug antes do sprint 4** — a soma que concatena e
   grava a invariante quebrada. O conserto é uma linha (`Number(candidatos ?? 0) +
   Number(raciocinio ?? 0)`, ou passar cada parcela por `contagemUtil` **antes** de
   somar), mas **a decisão de escopo é sua**: o mesmo defeito existe por
   construção em `gemini-assistant.ts` (B389) e conserta-se junto ou não se
   conserta.
2. **Decidir onde o 🟡 N2 se resolve — no código ou no comentário**, porque são
   consertos diferentes: (a) mover `buildScribeService` para dentro do `try` do
   worker do scribe, adotando o padrão que o worker de importação já usa; (b)
   corrigir o bloco `☠️ POR QUE NÃO HÁ MODELO PADRÃO`, que promete falha "no
   arranque, antes de qualquer paciente entrar na sala" e entrega falha por job,
   depois do débito. **Fazer só (b) deixa o defeito; fazer só (a) deixa o
   registro mentindo para o próximo.**
3. **Decidir se a coluna de raciocínio ganha desambiguação no relatório (🟡 N4)**
   — ou uma coluna de data/contagem de "não medido" por grupo, ou o texto para de
   dar uma regra que a saída não permite aplicar. É a mesma escolha que você já
   fez a favor do leitor no `R$ 0,00`, aplicada ao outro número.
4. **Decidir se `gemini-assistant.ts` entra no sprint 3 ou 4 (🔵 N5 + B389)** — ele
   é hoje o gêmeo esquecido em duas frentes ao mesmo tempo (sem dica de status,
   sem `thoughtsTokenCount`), e é o adapter que o sprint 4 vai usar.
5. **Decidir se as três faltas do relatório (B380, B381, B382) entram antes do
   sprint 7**, que vai desenhar tela sobre esse número. A B382 agora tem
   tamanho: **97,7% do gasto do período invisível** ao papel padrão.
6. **Decidir sobre a B383** (custo zero por falta de preço × por falha de leitura):
   ou entra um campo que carimbe o motivo, ou o relatório para de afirmar a causa
   que ele não conhece. A coluna nova **não** resolveu isso, está medido.
7. **Decidir se o contador de perdas entra no sprint 3** (🟡 F4 + 🔵 N6): linha
   perdida e chamada não medida hoje não são contadas em lugar nenhum, e é o que
   separa a faixa 🟢 da 🟡 da seção 6.
8. **Decidir se vale uma chamada real com modelo que PENSA (🔵 N7)** — hoje a
   única evidência do entregável tem `thinkingTokens=0`, porque o
   `gemini-3.5-flash-lite` não pensa. Uma chamada de `gemini-3.5-flash` fecharia
   a prova de ponta a ponta da B388 por ~R$ 0,01. **É gasto real, então é sua
   decisão.**

---

> Quem conserta é o `corrigir-bugs`; este gate mede e não conserta. Quem valida a
> entrega do sprint é o `evaluator`.
