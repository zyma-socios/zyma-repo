# Gate `testar-sistema:falhas` — sprint 4 da `SPEC-ICP-CERTILLION` (2ª rodada)

> Rodado em **29/08/2026** · alvo **`feat/icp-s4-assinar-de-verdade`**, HEAD
> **`437b3d6`** · modo **full** · agente `qa-tester`.
>
> **Rodada de RETESTE.** A 1ª rodada (`icp-certillion-4-testar-sistema-falhas.md`,
> HEAD `31181c2`) reprovou com quatro 🔴 e três 🟡. Este relatório vale contra
> `437b3d6` e **refaz as medições do zero** — nenhum veredito abaixo foi herdado
> do relato do coder.
>
> ⛔ **Rodada SÓ DE LEITURA.** Quatro outros gates liam a mesma árvore em
> paralelo. Não houve `git worktree`, `git stash`, `git checkout`, mutação de
> fonte nem `taskkill`. Todas as sondas moram **fora do repositório**, no
> scratchpad da sessão, e rodam por um `vitest --config` próprio cuja `root`
> aponta para `apps/web`. `git status --porcelain` **vazio** no início e no fim;
> HEAD `437b3d6` nos dois instantes.
>
> A pergunta deste gate continua não sendo *"funciona?"* — é **"como quebra, e
> quem paga?"**. Aqui quem paga é o médico, em dinheiro real: na Certillion não
> existe sandbox (R2), o PDF assinado não se reescreve (invariante 6), não se
> apaga (invariante 4) e não tem backfill (D56).

## 🔴 VEREDITO: REPROVADO

**Os quatro 🔴 da 1ª rodada estão fechados** — F1, F2, F3 e F4, os três últimos
remedidos por mim contra o Postgres com instrumento próprio, não com o do coder.
O bloqueio é **um achado novo**, dentro da mesma feature 4.2 e da mesma
invariante (lacuna L1) que o sprint existe para proteger.

| # | cenário | veredito |
|---|---|---|
| **F1** | a bomba-relógio da fixture | 🟢 **fechado** — 24/24, exit 0 |
| **F2** | duas execuções simultâneas pelo mesmo alvo | 🟢 **fechado** — 1 cobrança, medido com barreira MINHA em outro ponto |
| **F3** | o destrave que apagava a trava alheia | 🟢 **fechado** — condicional ao dono, funções REAIS contra o Postgres |
| **F4** | a prova da cobrança que evaporava | 🟢 **fechado** — a 2ª gravação salva a prova; a retentativa não recobra |
| **N1** | a trava de 10 min vence com a assinatura **em voo** → a outra aba cobra de novo | 🟡 mecanismo **medido**; alcançabilidade **não demonstrada** |
| **N2** | **o sistema desiste de ESPERAR sem desistir da OPERAÇÃO**: a entry é destravada, a edição volta a ser aceita e a assinatura abandonada conclui e cobra | 🔴 **medido ponta a ponta, num run só** |
| **N3** | no ramo "cobrou e nada gravou", a trava **adia** a segunda cobrança; não a impede | 🟡 medido (2 cobranças passados 10 min) |
| **F5** | `BAIXADA` gravado antes de o PDF ser guardado | 🟡 **mantido**, com um estado novo pior medido |
| **F6** | `signDocument` sem `comDeadline` | 🟡 **AGRAVADO** — virou o teto que falta para sustentar a trava nova |
| **F7** | botões individuais com trava de estado | 🟡 **a metade CARA caiu de verdade** (medida, não deduzida); sobra ruído de UI |

**Vermelho de ASSERÇÃO: 8 · vermelho de EXPLOSÃO: 0** nas minhas sondas. Todos
chegaram à asserção e leram a propriedade falsa. Dois erros de INSTRUMENTO meus
morreram antes de virar veredito (seção própria abaixo) — nenhum deles produziu
número neste relatório.

---

## O instrumento, antes do código

### A bancada

As sondas não podiam entrar na árvore. Elas vivem em
`…/scratchpad/g4b/` e rodam por um config próprio que fixa
`root: apps/web`, reusa os alias `@/` e `server-only` do app e aponta o
`include` para o scratchpad. **Duas correções de instrumento** foram
necessárias, e as duas são minhas, não do alvo:

1. **`Cannot find package '@prisma/client' imported from '@repo/db'`** — a
   cadeia de resolução do Vite parte do ARQUIVO, e de fora do repositório ela
   não alcança o `node_modules` do monorepo. Resolvido com um alias explícito.
   Vermelho de **coleta**, não de asserção: nenhum caso chegou a rodar.
2. **`Cannot read properties of undefined (reading 'filter')`** na sonda do PDF
   — eu tinha escrito `sections: [{ key, label }]` **a partir da minha crença**
   sobre a forma do dado; a forma real é `{ label, keys[] }`. É a família
   *fixture escrita a partir da crença do código*, já registrada no `AGENTS.md`.
   Consertado tirando a fixture da minha cabeça: as `sections` passaram a sair
   de `DEFAULT_TEMPLATES[0]`, **a mesma fonte que `signature.ts:919-920` usa**.

### Âncora negativa da bancada

```
$ npx vitest run --config …/vitest.gate.config.ts   (smoke)
[SMOKE] TRAVA_DO_ATO_COBRADO_MS=600000 SIGNATURE_TIMEOUT_MS=120000
[SMOKE] travada=true
 Tests  3 passed (3)   exit=0
```

Inclui um caso que **exige que a bancada consiga reprovar**
(`expect(() => expect(1).toBe(2)).toThrow()`) — sem ele, uma bancada quebrada
daria verde em tudo.

### Papel e banco (B425 · B443)

`packages/db/.env`: `DATABASE_URL` sob **`zyma_app`**, endpoint
`ep-falling-mouse-ac8j4kxb` (**dev**); o bloco `#Prod` segue comentado.
`DIRECT_URL` (`neondb_owner`) **não foi usada em medição nenhuma**. Todo
`deleteMany` das sondas leva `where`. Ao fim: **0 organizações da sonda
restantes** no banco.

---

## Baseline — a âncora anti-vácuo deste gate

Medido por mim, **em série** (B379), no HEAD `437b3d6`:

| suíte | comando | arquivos | passa | falha | skip | exit |
|---|---|---|---|---|---|---|
| `apps/web` | `pnpm --filter web test` | 128 | **2031** | 0 | 91 (10 arquivos) | **0** |
| `@repo/core` | `pnpm --filter @repo/core test` | 74 | 971 | 0 | 0 | **0** |
| `@repo/contracts` | `pnpm --filter @repo/contracts test` | 28 | 611 | 0 | 0 | **0** |
| `@repo/db` | `RUN_DB_TESTS=1 pnpm --filter @repo/db test` | 28 | 262 | **1** | 0 | **1** |

Confere com o que o pedido informou (2031 / 128 / 0 falhas).

### 🟡 A contenção do Neon ACONTECEU — e a âncora do sprint 3 a pegou

O único vermelho do `@repo/db` é `test/verificacao-publica.rls.test.ts`
(AC-3.1.2, sprint 3) **declarando que o próprio instrumento dele falhou**:

```
o pooler trocou de backend entre as duas sondas (2966 → 3390):
esta medição NÃO vale. Aponte DATABASE_URL para a DIRECT_URL…
  expected 2966 to be 3390
```

Rodado **isolado**, o mesmo arquivo passa:

```
$ RUN_DB_TESTS=1 npx vitest run test/verificacao-publica.rls.test.ts
 Test Files  1 passed (1) · Tests  11 passed (11)   exit=0
```

**É instrumento, não defeito** — família B379, com cinco gates disputando o
pooler. E é uma âncora funcionando: ela se recusou a certificar em vez de
certificar errado. ⚠️ Não é defeito do sprint 4 nem do sprint 3.

### 🔵 O que a suíte verde NÃO afirma — e isto importa para o veredito

`pnpm --filter web test` dá **exit 0 com 91 casos SKIPADOS em 10 arquivos**.
Entre eles estão **exatamente as duas travas que provam F2, F3 e F4**:

```
test/assinatura-concorrencia.db.test.ts        ← F2 + F4
test/assinatura-trava-da-corrida.db.test.ts    ← F3
```

Elas só rodam com `RUN_DB_TESTS=1`, e **`.github/workflows/ci.yml` não seta a
flag** — o próprio workflow diz isso, com um comentário que hoje está
**factualmente errado**:

```yaml
# O único teste que fala com banco de verdade
# (`apps/web/test/plan-change-aplicacao.db.test.ts`) fica atrás de
# RUN_DB_TESTS=1, que este workflow NÃO seta
```

Não é mais o único: `apps/web/test/` tem **11 arquivos `*.db.test.ts`** hoje.
Consequência para a malha, que é o meu escopo: **a proteção contra cobrança
dobrada não tem guarda automática nenhuma.** Ela é verdade na máquina de quem
lembrar de exportar a variável. O comentário do `apps/web/vitest.config.ts`
("a EXCEÇÃO, e ela é nominal — hoje DOIS arquivos") está defasado pela mesma
razão.

---

## 🟢 F1 — a bomba-relógio está desarmada

```
$ npx vitest run test/assinatura-trava-da-corrida.test.ts
 Test Files  1 passed (1)
      Tests  24 passed (24)     exit=0
```

O conserto (`4135e18`) trocou o instante de parede absoluto por um relativo, e
o arquivo entrou íntegro nos 128 do baseline. A âncora anti-vácuo do arquivo
voltou a valer.

---

## 🟢 F2 — fechado, medido com barreira MINHA, em outro ponto do fluxo

Eu não reusei o instrumento do coder. A barreira dele segura as execuções no
`abrir`; **a minha segura no `tomarTravaDaCobranca`** — o milissegundo
imediatamente anterior ao `UPDATE` condicional, com as duas linhas já abertas e
`transactionId` lido como nulo nas duas. É a janela exata em que o defeito F2
vivia.

```
[P1] chegaram=2 · assinar=1 · linhas=1 · ok=1
 ✓ P1 barreira em `tomarTravaDaCobranca` (e não em `abrir`): 2 simultâneas cobram 1×
```

E a âncora que prova que a sonda discrimina (mesmo cenário, carimbo fresco):

```
[P2-ANC] B=recusada · total de cobranças=1
 ✓ P2 ÂNCORA: com o carimbo FRESCO, a segunda aba é recusada e NÃO cobra
```

A trava do coder também foi executada, isolada, e passa inteira:

```
$ RUN_DB_TESTS=1 npx vitest run test/assinatura-concorrencia.db.test.ts
 Test Files  1 passed (1) · Tests  19 passed (19)   exit=0
   ✓ 2 execuções simultâneas num DOCUMENT cobram UMA vez
   ✓ 3 execuções simultâneas num DOCUMENT cobram UMA vez
   ✓ 2 execuções simultâneas num PRONTUARIO cobram UMA vez
   ✓ 3 execuções simultâneas num PRONTUARIO cobram UMA vez
```

✅ **E li o instrumento dela antes de aceitar o verde**: a barreira segura TODAS
as execuções até a última chegar; há âncora anti-vácuo (`quantosChegaram()`) em
cada célula; a asserção é sobre **quantas vezes o passo COBRADO foi chamado**, e
não sobre a existência de uma coluna — um conserto por advisory lock ou fila
passaria por ela, que é como tem de ser.

### ⚠️ Uma dúvida minha que caiu na medição, e vale registrar

A trava endereça `(alvo × SHA-256 do PDF)`. Se o mesmo prontuário produzisse
bytes diferentes a cada geração, duas execuções cairiam em **linhas diferentes**
e a trava não as encontraria — o conserto seria verde no teste e falso em
produção. Medido:

```
[P5] bytes=1740/1740 · sha A=8f4077ed1696923f… · sha B=8f4077ed1696923f… · iguais? true
 ✓ P5  · ✓ P5b (duas execuções, 1 linha, 1 cobrança)
```

`renderProntuarioPdf` é **determinístico** (o `pdf-lib` daqui não carimba
`CreationDate`), e de todo modo o caminho de produção relê o PDF do S3 pelo
`pdfKey` em vez de regerar. **Hipótese descartada por medição**, não por
raciocínio.

---

## 🟢 F3 — fechado, com as funções de PRODUÇÃO

```
$ RUN_DB_TESTS=1 npx vitest run test/assinatura-trava-da-corrida.db.test.ts
 Test Files  1 passed (1) · Tests  7 passed (7)   exit=0
   ✓ @spec:AC-4.2.3 o processo LENTO não apaga a trava de quem o substituiu
   ✓ @spec:AC-4.2.3 o DONO continua destravando o próprio carimbo (não virou no-op)
   ✓ @spec:AC-4.2.3 destravar uma entry LIVRE não explode nem inventa efeito
```

O arquivo importa `tomarTravaDaAssinatura`/`liberarTravaDaAssinatura` de
`apps/web/lib/trava-da-assinatura.ts` — as funções reais, não uma cópia do SQL,
que foi o erro da minha sonda da 1ª rodada. As duas metades do conserto estão
cobertas: A não apaga o carimbo de B **e** o dono não virou no-op.

---

## 🟢 F4 — fechado

A escrita canônica falha, o caminho do erro grava a prova por uma chamada
independente, a linha volta a `ASSINADA` com `transactionId`, e a retentativa
**só baixa**. Verde nas duas variantes da trava do coder (falha só em
`registrarAssinatura`; e banco INTEIRO fora do ar). Confirmado por mim no ramo
mais duro:

```
[P3a] erro=SignatureProofLostError/signature.prova_perdida · txId=null
      · status=INICIADA · carimbo=DE PÉ · retentativa=recusada · cobranças=1
 ✓ P3 prova perdida: a trava fica de pé e a retentativa IMEDIATA é recusada
```

O `transactionId` também vai ao log antes de tudo — observado no `stderr` da
suíte, com o envelope escrito por `log.assinatura.error` e **sem PHI**.

---

## 🔴 N2 — o sistema desiste de ESPERAR sem desistir da OPERAÇÃO

**Este é o achado que bloqueia o `done` sozinho.** Ele responde à pergunta 3 do
pedido (as duas travas interagem mal?) e é a invariante da lacuna L1 — a razão
de a feature 4.2 existir — sendo quebrada num caminho inteiramente normal.

### O mecanismo, em uma frase

`comDeadline` (`actions/signature.ts:775-782`) é um `Promise.race`. Ele
**rejeita a espera**; ele não cancela nada — e **não há `AbortController` nem
`AbortSignal` em ponto nenhum do caminho da assinatura**:

```
$ grep -rn "AbortSignal|AbortController|signal:" \
    apps/web/lib/actions/signature.ts apps/web/lib/signature-attempt.ts \
    apps/web/lib/signature.ts packages/core/src/adapters/certillion-signature.ts
(vazio)
```

Aos 120 s o médico recebe `SignatureDeadlineError`, o `finally` de
`signProntuario` roda `liberarTravaDaAssinatura(tenant, entry, agora)`
(`signature.ts:1064`) — o carimbo é **dele**, então a cláusula do conserto F3
não impede nada, e não deveria — e **a entry fica destravada**. A
`assinarComRetomada` continua viva, o provedor responde depois, e ela **cobra**.

### Medido — a sequência inteira, num run só

```
[P7] antes do deadline a edição era recusada? true
     · DEPOIS do destrave? false
     · a assinatura abandonada cobrou? 1
     · linha=BAIXADA/tx-1
     · entry.icpSignedAt=null  signedPdfKey=null
× 🔴 a EDIÇÃO passou a ser aceita com a assinatura ICP ainda em voo:
     expected false to be true
```

A âncora está na primeira coluna: **antes do deadline a edição ERA recusada**.
Sem ela, um caso em que a entry nunca esteve protegida passaria "provando" o
defeito por vácuo.

A pergunta que a sonda faz é literalmente a de `editEntryWithinWindow`
(`actions/prontuario.ts:238-242`): `travaDaAssinatura({ signingStartedAt, now,
timeoutMs: SIGNATURE_TIMEOUT_MS }).travada`. **Ponteiro, não cópia.**

### E as duas travas discordam por 8 minutos

O mesmo defeito visto pelo outro lado — e é o que torna a contradição
inescapável, porque as duas afirmações são do próprio sistema:

```
[Q3-ANC] idade do carimbo ≈ 0 s · edição recusada? true · trava da cobrança: recusada
[Q3]     idade=130s · trava da COBRANÇA=recusada · trava da EDIÇÃO recusa? false
         (tetos: edição 120s · cobrança 600s)
[Q3-REL] janela em que as duas discordam = 8 min
```

- `SignatureAttempt.signingStartedAt`, teto **600 s**: *"há uma assinatura em
  voo — recuso a segunda cobrança."*
- `ProntuarioEntry.signingStartedAt`, teto **120 s**: *"não há assinatura em voo
  — aceito a edição."*

**As duas não podem estar certas.** O docblock de `TRAVA_DO_ATO_COBRADO_MS` é
explícito ao justificar os 10 min: *"curto demais → o carimbo vence com a
assinatura AINDA EM VOO"*. Ou seja: o próprio conserto afirma, por escrito, que
uma assinatura pode estar em voo por bem mais que 120 s — e é a trava da EDIÇÃO
que usa 120 s.

### O composto, que sai de graça da mesma raiz

```
[Q3c] B roubou a trava da entry? true · a cobrança recusou B? recusada
      · carimbo da entry depois do finally de B = null
      · a edição seria recusada? false · cobranças=1
```

B (a outra aba) rouba legitimamente a trava vencida da entry, é corretamente
recusado pela trava da cobrança, e o `finally` dele apaga **o próprio** carimbo
— tudo certo, peça por peça. O composto deixa a entry sem carimbo com a
assinatura de A em voo.

### Quem paga

1. **Uma assinatura ICP-Brasil real, paga, sobre um texto que o médico corrigiu
   depois.** Ela não se reescreve (invariante 6), não se apaga (invariante 4) e
   não tem backfill (D56). É exatamente a frase do docblock de
   `packages/core/src/assinatura/trava.ts`: *"a assinatura passa a atestar uma
   versão que não existe mais"*.
2. **A tela não sabe de nada**: `icpSignedAt` e `signedPdfKey` ficam nulos,
   porque a continuação depois do `await comDeadline(...)` nunca roda. O médico
   lê "não assinado", corrige a nota — que é o gesto que a própria frase de erro
   induz (*"confira nesta tela"*) — e o crédito já foi gasto.
3. E a linha vai a **`BAIXADA`**, o balde que `lerResumoDoLote` conta como
   assinado (`signature.ts:568`).

⚠️ **O que declaro sobre a origem**: a raiz (o teto de 120 s + `comDeadline` sem
cancelamento) **é anterior a este lote** e passou pela minha 1ª rodada, em que
eu registrei 🟢 *"a trava não prende o prontuário para sempre"* sem perguntar o
contrário — *"e ela solta cedo demais?"*. O conserto não criou o defeito; ele o
tornou visível, ao escrever no banco um segundo relógio que discorda do
primeiro. O achado é meu e é desta rodada; a dívida é mais velha.

⚠️ **O que NÃO medi**: não observei um provedor real demorando além de 120 s
(D78 — o certificado de teste segue em voo). O que está medido é que, QUANDO
isso acontece, o resto da sequência acontece.

### O conserto (descrito, não aplicado — rodada só de leitura)

Não estou prescrevendo a forma; a decisão é do coder e do `A*`. O que a medição
sustenta é que **desistir de esperar tem de implicar desistir da operação**, e
que os dois tetos precisam vir do mesmo número. Três caminhos que fecham:

1. **Cancelar de verdade**: um `AbortController` amarrado ao deadline, passado
   ao `fetchFn` do adapter. Aí "não está mais em voo" vira verdade, e as duas
   travas voltam a poder discordar sem estrago.
2. **Alinhar os tetos**: a trava da EDIÇÃO passa a usar o mesmo teto da trava da
   COBRANÇA. Custo: a entry fica travada por até 10 min depois de um processo
   morto. Barato perto do outro lado.
3. **Não destravar a entry no ramo do deadline** — é a única saída de
   `signProntuario` em que a operação continua viva. Combina com (2).

---

## 🟡 N1 — a trava de 10 min pode vencer com a assinatura em voo

Resposta direta à pergunta 2 do pedido: **sim, o mecanismo existe e está
medido**; o que não consegui demonstrar é que ele é alcançável em produção.

```
[P2] B=concluiu · cobranças TOTAIS=2 · linhas=1
     · txId depois de B=tx-2 · A=concluiu:tx-3 · txId final=tx-3 · status=BAIXADA
× 🔴 DUAS ASSINATURAS ICP-BRASIL REAIS no mesmo artefato: expected 2 to be 1
```

A está dentro de `requestSignature`; o carimbo dela envelhece além do teto; B
chega, **rouba a trava** — comportamento correto para um carimbo abandonado — e
cobra. Depois A volta e cobra também. Uma linha, dois créditos.

⚠️ **Instrumento**: envelheci o carimbo por `UPDATE` em vez de esperar 10 min
reais. Aritmeticamente é o mesmo (`signingStartedAt <= now - teto`) e é o
instrumento que a própria trava do coder usa
(`assinatura-concorrencia.db.test.ts:364`). A âncora que discrimina é a P2-ANC
acima: **sem** envelhecer, B é recusado e a conta fica em 1.

### Alcançabilidade — o que eu apurei, e onde parei

- `requestSignature` **não espera o PIN**: é um `POST` único a
  `/oauth/signature` (`certillion-signature.ts:347-395`); a autorização do
  médico acontece antes, na sessão OAuth. Um voo de 10 min exigiria a chamada
  HTTP pendurar por 10 min.
- **Nada bounda esse voo do nosso lado**: não há `AbortSignal` no `fetchFn` (o
  mesmo grep do N2), e no caminho do DOCUMENTO não há sequer `comDeadline`
  (F6). O único teto é o da plataforma, e **nenhuma das rotas que hospedam as
  actions de assinatura declara `maxDuration`** — não medi qual é o padrão em
  vigor e não escrevo número sobre isso.
- O kit do fornecedor **não promete teto nenhum**: ele documenta `301 TIMEOUT`
  como erro real e avisa que lote acima de 5–10 aumenta o risco de timeout no
  PSC (R8). Nada ali limita a latência a menos de 10 min.
- A trava que existe hoje sobre o assunto —
  `expect(TRAVA_DO_ATO_COBRADO_MS).toBeGreaterThan(SIGNATURE_TIMEOUT_MS)` —
  compara **um palpite nosso com outro palpite nosso**, e o segundo nem é
  aplicado no caminho do documento. Ela guarda a relação; ela não guarda a
  premissa.

**Por isso 🟡 e não 🔴**: não demonstrei caminho alcançável. Mas os 10 min são
**uma aposta sobre a latência máxima do provedor**, e essa latência hoje não é
observada, nem limitada, nem registrada. O conserto do N2 (um abort explícito,
mais curto que o teto, nos DOIS caminhos) fecha este também — passa a ser
relação **imposta**, e não suposta.

---

## 🟡 N3 — no ramo "cobrou e nada gravou", a trava ADIA a segunda cobrança

Resposta direta à pergunta 4 do pedido: **não é entry presa por outro nome — é
pior de descrever e melhor de consequência do que "presa".**

```
[P3b] retentativa=concluiu · cobranças TOTAIS=2 · txId=tx-2 · status=BAIXADA
× 🔴 a trava só ADIOU a segunda cobrança: expected 2 to be 1
```

Vencido o carimbo, a retentativa encontra `transactionId = null` (as duas
escritas falharam, por definição deste ramo) e **assina de novo**. O bloqueio é
de 10 minutos, não permanente — o artefato **não fica preso**, e isso é o que o
desenho promete e cumpre. O que ele não impede é a segunda cobrança; ele a
empurra para daqui a 10 min.

E o endereço da trava é `(alvo × conteúdo)`, não o artefato:

```
[P3c] segunda tentativa (outro conteúdo)=concluiu · cobranças TOTAIS=2
      · linhas: 1 → 2 · carimbos=DE PÉ,null
× 🔴 o carimbo não segurou o ARTEFATO, só o par (alvo × conteúdo)
```

Conteúdo diferente abre linha nova, com carimbo novo — e cobra **na hora**, sem
esperar os 10 min. Para o prontuário isso é o caminho comum: o médico corrige a
nota (o que o N2 acabou de deixar acontecer) e o `sourceSha256` muda.

**Três coisas que este ramo faz e que o texto atual não diz:**

1. A frase que o médico vê nos 10 minutos seguintes é *"Este item já está sendo
   assinado agora (talvez em outra aba)"* — e é **falsa** nesse estado: ninguém
   está assinando, a execução já desistiu com `SignatureProofLostError`.
2. Passados os 10 min, o sistema **recobra sozinho**, sem nenhum aviso novo. O
   que impede a segunda cobrança não é a trava; é o médico ter obedecido à frase
   *"não assine de novo, fale com o suporte"*.
3. O comentário do `finally` diz *"o carimbo é a única coisa que separa o
   artefato de uma segunda assinatura real"*. Ele separa **por 10 minutos**, e
   só enquanto o conteúdo não mudar.

🟡 e não 🔴 porque o ramo exige que **as duas** escritas falhem (banco fora do
ar), e porque a proteção que existe é real dentro da janela dela — o que falta é
a honestidade do texto e um caminho de reconciliação. É a residual declarada de
uma residual já declarada.

---

## 🟡 F5 — mantida, e com um estado novo, pior, medido

O mecanismo é o mesmo da 1ª rodada e não foi tocado: `registrarDownload` grava
`BAIXADA` **dentro** de `assinarComRetomada` (`signature-attempt.ts:425-427`), e
quem guarda o PDF é o chamador, depois (`signature.ts:657` no documento,
`:972` no prontuário).

```
[P4] status assim que a orquestração devolveu = BAIXADA
```

**O estado novo** vem do N2/P6 — a execução abandonada pelo deadline:

```
[P6] DEPOIS: status=BAIXADA txId=tx-1 · cobranças=1
     (BAIXADA e o balde que lerResumoDoLote conta como ASSINADO — signature.ts:568)
```

Aqui a linha diz **"assinado E guardado"** enquanto (a) ninguém guardou nada,
(b) a entry não tem `icpSignedAt`, e (c) o painel mostra o item como não
assinado. O AC-4.3.3 cobra que o número *"4 de 4 assinados"* seja **verdadeiro
no instante em que é escrito** — é a lição da B432/D68 — e neste estado ele não
é.

⚠️ Mantenho **🟡**: continua não gastando dinheiro novo (a retomada pelo
`transactionId` só baixa). Mas a justificativa de severidade da 1ª rodada
("retentar resolve") **encolheu**: ela vale para o erro de gravação, e não vale
para o estado do deadline, em que ninguém vai retentar porque ninguém sabe que
há o que retentar.

---

## 🟡 F6 — mantida no código, **AGRAVADA** na consequência

```
$ grep -n "comDeadline" apps/web/lib/actions/signature.ts
775:function comDeadline<T>(promessa: Promise<T>): Promise<T> {
956:    const { signedPdf, … } = await comDeadline(   ← só signProntuario
```

Inalterado desde a 1ª rodada. O que mudou é o **peso**: na 1ª rodada isto era
assimetria de classe de frase (a `SignatureDeadlineError` não alcançava 3 dos 4
artefatos da consulta). Agora, com a trava do ato cobrado no ar, é o **teto que
falta para sustentar a trava nova**:

- no caminho do DOCUMENTO não existe teto nosso nenhum — nem `comDeadline`, nem
  `AbortSignal` no `fetchFn`;
- logo, a única trava que guarda a relação dos 10 min
  (`TRAVA_DO_ATO_COBRADO_MS > SIGNATURE_TIMEOUT_MS`) é **vazia para documentos**:
  ela compara o teto com um deadline que ali não é aplicado.

Continua 🟡 pelo mesmo motivo do N1 (não demonstrei alcance), mas passa a ser
**o mesmo conserto** — e a triagem deve tratá-los como um item só.

---

## 🟡 F7 — a metade CARA caiu de verdade. Medida, não deduzida

O coder alegou que a metade cara caiu de graça, por raciocínio. **Está certo, e
agora está medido** — em dois instrumentos independentes, contra o Postgres:

| medição | resultado |
|---|---|
| minha barreira em `tomarTravaDaCobranca`, 2 simultâneas (P1) | `assinar=1` |
| a grade do coder, 4 células (DOCUMENT/PRONTUARIO × 2/3 simultâneas) | `assinar=1` nas 4 |
| âncora: carimbo fresco, 2ª execução (P2-ANC) | `recusada`, `assinar=1` |
| a recusa suja a linha da vencedora? | não — `status=BAIXADA`, `errorCode=null` |

Dois disparos do mesmo artefato no mesmo tick **não viram duas cobranças**, nem
no documento nem no prontuário. Isso vale para o botão individual, para o duplo
clique e para as duas abas, porque a trava não está no botão: está no ponto por
onde toda assinatura passa.

E a trava de UI promovida (`assinatura-botao-individual.test.tsx`) foi executada
— 4/4 verde — e **é honesta sobre o que não afirma**: ela trava o clique único e
o duplo clique com re-render no meio, e diz por escrito que a janela do mesmo
tick continua aberta. Isso é o certo: travar o que é verdade, não o que se
gostaria.

**O que sobra do F7, e por isso ele continua 🟡:**

1. O segundo disparo ainda **sai** — duas server actions, duas idas de rede, e
   o médico recebe uma mensagem de erro num gesto que ele considera único.
2. 🔵 **Observação nova, de LEITURA, não medida**: no caminho do DOCUMENTO o
   `catch` de `signDocument` grava `Document.signatureStatus = "ERRO"`
   (`signature.ts:736-741`) **sem olhar a classe do erro**. O perdedor do duplo
   clique é recusado com `SignatureInFlightError` — que não é falha do documento
   — e mesmo assim carimba `ERRO` num documento que está sendo assinado com
   sucesso pela outra execução. Na ordem comum o vencedor sobrescreve com
   `ASSINADO` depois; não medi a ordem inversa e **não afirmo** que ela
   acontece. Vale uma cláusula no `catch`: recusa da trava não é erro do
   artefato.

---

## 🟢 O que resistiu, e como foi medido

- **A retomada sequencial não recobra**, nas três posições de falha (entre
  upload e assinatura · entre assinatura e download · processo morto depois do
  `transactionId`) — 4 casos verdes contra o Postgres, com âncora de caminho
  feliz `{upload:1, assinar:1, baixar:1}`.
- **O carimbo abandonado não prende o artefato para sempre** — medido nas duas
  travas (cobrança e entry), com o predicado por NEGAÇÃO e ramo próprio para o
  nulo.
- **A recusa não suja a linha de quem está assinando** — a trava é tomada
  **antes** do `try`, e a linha da vencedora fica `BAIXADA` com `errorCode`
  nulo.
- **`errorDetail` não vaza PHI** em 5 classes de erro, com âncora anti-vácuo em
  cada uma (exige linha existente **e** `errorCode` não-vazio antes de afirmar
  ausência).
- **O raio da recusa é de ARTEFATO** — `SignatureInFlightError` →
  `item_recusado` → o lote SEGUE. E `SignatureDeadlineError` e
  `SignatureProofLostError` caem em `undefined` → o lote **aborta**, que é o
  fail-closed correto: raio desconhecido é global.
- **`renderProntuarioPdf` é determinístico** — o endereço da trava é estável
  (medido acima).

---

## Sobre o que este gate NÃO afirma

- **Não rodei `pnpm lint`, `check-types` nem `build`** — foram medidos por quem
  abriu esta rodada (todos exit 0) e não são escopo deste gate.
- **Não medi carga (k6).** Sem PRD de produto não há pico com lastro, e inventar
  número seria pior que não ter. O único teto numérico existente
  (`TETO_DE_ASSINATURAS`, 20/5 min) está coberto por trava própria — 10 casos
  verdes em `signature-quota.test.ts`, incluindo a varredura de 9 tamanhos de
  lote. ⚠️ Dívida conhecida e **não medida aqui**: `rateLimit` é em MEMÓRIA e a
  app roda em serverless.
- **Não medi o AC-4.2.1** (homologação com validador externo): é `:manual` e
  está travado pela D78.
- **Não observei o provedor real** demorando além do deadline, nem o teto de
  duração da plataforma. Os dois são premissas do N1 e do N2, e estão declarados
  como tal em cada um.
- **Não medi a ordem** entre a escrita `ERRO` do perdedor e a escrita `ASSINADO`
  do vencedor (F7, item 2).
- **Não consertei nada, não toquei em `progress`** e não escrevi nenhum arquivo
  fora de `docs/gates/`.

---

## Achados propostos para o `BUGS.md`

⚠️ Proposta minha; quem abre ID é a triagem.

| # | sev | uma linha |
|---|---|---|
| N2 | 🔴 | o deadline desiste de esperar sem cancelar a operação: a entry é destravada, a edição volta a ser aceita e a assinatura abandonada conclui e cobra sobre o texto anterior. Os tetos das duas travas do prontuário discordam por 8 min |
| N1 | 🟡 | `TRAVA_DO_ATO_COBRADO_MS` é uma aposta sobre a latência máxima do provedor, que ninguém limita nem observa; vencido o carimbo com a assinatura em voo, a outra aba cobra de novo |
| N3 | 🟡 | no ramo "cobrou e nenhuma escrita funcionou" a trava ADIA a segunda cobrança em 10 min em vez de impedi-la, e a frase mostrada nesse intervalo ("já está sendo assinado") é falsa |
| F5 | 🟡 | `BAIXADA` gravado antes de o PDF ser guardado; o resumo do lote conta como assinado — agora também no estado do deadline, em que a entry não tem assinatura nenhuma |
| F6 | 🟡 | `signDocument` sem `comDeadline` e sem abort: o caminho do documento não tem teto nosso, e a trava que guarda a relação dos 10 min é vazia para ele |
| F7 | 🟡 | janela do mesmo tick nos botões individuais (só ruído de UI — a metade cara está fechada) · 🔵 o perdedor da corrida carimba `Document.signatureStatus = "ERRO"` |
| — | 🔵 | as travas que provam F2/F3/F4 **não rodam no CI** (`RUN_DB_TESTS` não é setado) e o comentário do workflow diz que só há um `.db.test.ts` no `web` — há 11 |

## Atualizações de SPEC / doc que este gate propõe

1. **Criterion novo na 4.2** — *"enquanto uma assinatura estiver EM VOO, a
   edição da entry é recusada; e o teto que define 'em voo' é o mesmo nas duas
   travas"*. Hoje o AC-4.2.2 cobra a recusa da SEGUNDA ASSINATURA e o AC-4.2.3
   cobra que a entry **não fique presa** — nenhum cobra que ela **não fique
   solta cedo demais**, que é o N2.
2. **Regra permanente candidata ao `AGENTS.md`** — *desistir de esperar não é
   desistir da operação: todo deadline sobre chamada externa que gasta dinheiro
   precisa de cancelamento (`AbortSignal`), ou de uma trava que sobreviva à
   desistência.* Lastro: N2 medido.
3. **Corrigir o docblock de `TRAVA_DO_ATO_COBRADO_MS`** — ele afirma que o teto
   é seguro porque é maior que `SIGNATURE_TIMEOUT_MS`. A premissa que importa é
   a latência do PROVEDOR, que não é medida nem limitada; e no caminho do
   documento o `SIGNATURE_TIMEOUT_MS` nem é aplicado.
4. **Corrigir o docblock do `finally` de `assinarComRetomada`** — *"o carimbo é
   a única coisa que separa o artefato de uma segunda assinatura real"* é
   verdade **por 10 minutos** e **só para o mesmo conteúdo** (N3 medido).
5. **Corrigir o comentário do `ci.yml`** e o do `apps/web/vitest.config.ts` —
   os dois dizem que há um (ou dois) teste de banco no `web`; há 11. E decidir
   se as travas de cobrança dobrada podem continuar fora do CI.

---

## Como reproduzir

⛔ **Rodada só de leitura**: as sondas moram fora do repositório e não devem
entrar nele. O config e os cinco arquivos estão em
`…/scratchpad/g4b/` (`vitest.gate.config.ts`, `smoke.probe.ts`,
`p1-trava.probe.ts`, `p2-duas-travas.probe.ts`, `p3-endereco.probe.ts`,
`p4-abandonada.probe.ts`, `p5-composto.probe.ts`).

```bash
# baseline (em série — B379)
pnpm --filter web test                                  # 128 · 2031 · exit 0
pnpm --filter @repo/core test                           # 971 · exit 0
pnpm --filter @repo/contracts test                      # 611 · exit 0
RUN_DB_TESTS=1 pnpm --filter @repo/db test              # 1 falha: âncora do pooler

# as travas do sprint, ISOLADAS (⛔ RUN_DB_TESTS=1, papel zyma_app — B425·B443)
cd apps/web
RUN_DB_TESTS=1 npx vitest run test/assinatura-concorrencia.db.test.ts      # 19/19
RUN_DB_TESTS=1 npx vitest run test/assinatura-trava-da-corrida.db.test.ts  #  7/7
npx vitest run test/assinatura-trava-da-corrida.test.ts                    # 24/24
npx vitest run test/assinatura-botao-individual.test.tsx test/signature-quota.test.ts

# as sondas deste gate
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts p1-trava
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts p2-duas-travas
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts p3-endereco
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts p4-abandonada
RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/g4b/vitest.gate.config.ts p5-composto
```

Se alguma sonda for promovida a trava permanente, ela precisa de tag `@spec:`
**no título do `it(`** (B424 — conferir por ARQUIVO) e de decisão sobre o pacote
dono. A candidata óbvia é a **P7**: ela guarda a invariante da lacuna L1 no
único ponto em que ela hoje se desfaz.

### Estado da árvore ao fim

```
$ git status --porcelain
(vazio)
$ git rev-parse HEAD
437b3d68be812ba31cbf512b0b80d18c713b728b
```

Nenhum arquivo do repositório foi criado, alterado ou removido fora de
`docs/gates/`. As organizações de fixture das sondas foram apagadas do banco de
dev (`orgs da sonda restantes: 0`).
