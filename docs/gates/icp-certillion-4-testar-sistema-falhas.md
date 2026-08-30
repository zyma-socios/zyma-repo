# Gate `testar-sistema:falhas` — sprint 4 da `SPEC-ICP-CERTILLION`

> Rodado em **29/08/2026** · alvo **`feat/icp-s4-assinar-de-verdade`**, HEAD
> **`31181c2`** · modo **full** · agente `qa-tester`.
>
> **O veredito vale contra o commit `31181c2`**, medido numa **árvore isolada**
> (`git worktree` em `.claude/worktrees/gate4-falhas`, detached em `31181c2`),
> nunca contra a árvore de trabalho compartilhada. A razão está na próxima seção
> e não é teórica.
>
> A pergunta deste gate não é *"funciona?"* — é **"como quebra, e quem paga?"**.
> Aqui quem paga é o **médico**, em dinheiro real: na Certillion **não existe
> sandbox** (R2), toda assinatura é ICP-Brasil de verdade e cobrada, o PDF
> assinado não se reescreve (invariante 6), não se apaga (invariante 4) e não
> tem backfill (D56). Cobrança dobrada aqui **não tem volta por caminho nenhum**.

## 🔴 VEREDITO: REPROVADO

**Quatro achados 🔴** — um deles é a suíte-alvo do próprio sprint vermelha no
HEAD; três são caminhos medidos em que **o crédito do médico é gasto duas
vezes** ou a trava da corrida se desfaz sozinha. Mais **três 🟡**.

| # | cenário | veredito |
|---|---|---|
| **F1** | **a suíte da trava está VERMELHA no HEAD** — bomba-relógio de fixture | 🔴 **5 casos, inclusive a própria âncora anti-vácuo** |
| **F2** | **duas requisições concorrentes pelo mesmo DOCUMENTO** | 🔴 **`ASSINAR=2` — duas cobranças reais** |
| **F3** | **o processo lento DESTRAVA a assinatura de quem o substituiu** | 🔴 **carimbo→NULL com B em voo; um terceiro toma a trava** |
| **F4** | **a escrita do `transactionId` falha** | 🔴 **a prova da cobrança evapora e a retentativa RECOBRA** |
| **F5** | gravação no S3 falha DEPOIS do download | 🟡 o resumo conta como **assinado** um PDF que não foi guardado |
| **F6** | `signDocument` não tem `comDeadline` | 🟡 assimetria com `signProntuario`; a frase que manda **conferir** nunca alcança o documento |
| **F7** | botões individuais protegidos por ESTADO, o do lote por REF | 🟡 2 disparos no mesmo tick; 1 com re-render (calibrado) |
| — | **a retomada sequencial nas 3 posições de falha** | 🟢 **não recobra** — medido contra o Postgres |
| — | **carimbo velho expira e destrava** (a entry não fica presa) | 🟢 medido, nas duas metades (SQL + predicado puro) |
| — | **a trava do prontuário serializa em paralelo de verdade** | 🟢 `counts = 1 e 0` |
| — | **`errorDetail` não vaza PHI** em 5 classes de erro | 🟢 só as 4 chaves do envelope |

**Vermelho de ASSERÇÃO: 11 · vermelho de EXPLOSÃO: 0.** Todos os vermelhos
deste relatório chegaram à asserção e leram a propriedade falsa — nenhum morreu
com erro cru antes de assertar. (5 em F1 · 1 em F2 · 1 em F3 · 1 em F4 · 1 em
F5 · 2 em F7.)

---

## ⚠️ Antes de tudo: a árvore compartilhada MUDOU durante este gate

O `AGENTS.md` obriga (B212/B213) a registrar o `git status` do início e do fim e
a nomear o commit. **Aqui isso não foi hipótese: aconteceu de novo.**

| instante | árvore principal (`C:/Users/fabio/dev/medicine`) |
|---|---|
| início (12:2x) | **limpa** (`git status --porcelain` vazio), HEAD `31181c2` |
| fim (12:5x) | **4 arquivos modificados** por outra sessão + 1 relatório de gate novo |

No fim, na árvore principal: `signature-panel.tsx` **M** ·
`signature-attempt.ts` **M** · `assinatura-trava-da-corrida.test.ts` **M** ·
`packages/core/src/assinatura/falha.ts` **M** (este sumiu da lista entre duas
leituras minhas, com minutos de diferença — a outra sessão estava escrevendo ao
vivo) · `apps/web/test/gate-a11y-lote-scratch.test.tsx` **??** ·
`docs/gates/icp-certillion-4-conserta-design-ruim.md` **??**.

Os `sha1` divergem dos meus em todos eles — por exemplo
`apps/web/lib/actions/signature.ts` é `6647ad2e…` no meu worktree (o conteúdo de
`31181c2`) e `a1e9d918…` na árvore principal.

✅ **Nenhuma medição deste relatório foi feita na árvore compartilhada.** Todas
saíram do worktree isolado, e os `sha1` dele foram conferidos no fim:

```
6647ad2ed0f5e9326dbb85b37aed1e70490d018c  apps/web/lib/actions/signature.ts
6b804b97461dde32cc9aecad793383b977936f97  apps/web/lib/signature-attempt.ts
c0e5f8a1786d82fadc8f45fb7011e214153c2dab  apps/web/lib/signature-quota.ts
35654ab610d724956624ff29e648450adf986044  apps/web/components/scribe/signature-panel.tsx
c0a3bcd8cfe370ecb866fff2f5c30a459e0a16ef  packages/core/src/assinatura/trava.ts
9e42b54ddc352bf771ead2ca3609cb77f2af855e  packages/core/src/assinatura/falha.ts
57ac654028455b24b81d27f3900291f703fa4dad  packages/db/prisma/schema.prisma
9ca31e3be9b88860c305fdbefdbefbec03663ccc  apps/web/test/assinatura-trava-da-corrida.test.ts
ee5cc0ecac8ea2b7306a3de28b83479e773dd96f  apps/web/test/assinatura-lote.test.tsx
```

`git status --porcelain` do worktree no fim: **vazio**. HEAD: **`31181c2`**.

🙋 **Resíduo meu, e removido**: um `--outputFile` com caminho relativo criou
`C:/Users/fabio/dev/medicine/AppData/…` dentro do repositório. Apagado; o
`git status` acima já é o de depois.

---

## ☠️ Erros do próprio INSTRUMENTO, pegos antes de virarem veredito

A regra da casa é medir o instrumento antes de acusar o código. **Três erros
meus** morreram no caminho — os três teriam virado 🔴 falso:

1. **Prisma Client não gerado no worktree.** A 1ª rodada da suíte do `web` deu
   **19 arquivos / 38 casos** vermelhos com
   `Cannot find module '.prisma/client/default'`. Não é defeito do sprint: é
   `pnpm --filter @repo/db db:generate` faltando num worktree novo. Depois de
   gerar: **5** vermelhos.
2. **Seletor pegou o botão errado (1ª vez).** Filtrei os botões individuais por
   `/^assinar$/i` e o do prontuário se chama **"Assinar prontuário"** — o índice
   0 era o primeiro DOCUMENTO. Dois casos mediram o objeto errado e um deles
   acusaria falsamente.
3. **Seletor pegou o botão errado (2ª vez), e esta quase passou.** Ao ligar
   `loading`, o rótulo do botão vira **"AssinarCarregando…"** e o mesmo filtro
   deixa de casar com ele: re-consultar depois do 1º clique devolvia **outro
   documento**. Eu tinha em mãos a leitura *"2 disparos mesmo com re-render"* —
   que é **falsa** — e ela só caiu porque fui conferir `aria-busy` botão a botão
   e vi `BTN[3] aria-busy=true`. Com a referência do elemento capturada **uma
   vez**, o número correto é **1**.

⚠️ As três são a mesma família — *asserção sobre o objeto errado*, a classe
dominante deste repositório. **A F7 abaixo já está corrigida por esta
descoberta**, e por isso é 🟡 e não 🔴.

---

## Baseline (a âncora anti-vácuo do gate)

Medido no worktree, em `31181c2`, **em série** (B379):

| suíte | comando | total | passa | falha | skip | exit |
|---|---|---|---|---|---|---|
| `apps/web` | `pnpm --filter web test` | 2075 | 2005 | **5** | 65 | **1** |
| `@repo/core` | `pnpm --filter @repo/core test` | 970 | 970 | 0 | 0 | **0** |
| `@repo/contracts` | `pnpm --filter @repo/contracts test` | 611 | 611 | 0 | 0 | **0** |
| `@repo/db` | `RUN_DB_TESTS=1 pnpm --filter @repo/db test` | 263 | 262 | **1** | 0 | **1** |

⛔ O `@repo/db` foi rodado com **`RUN_DB_TESTS=1`** (B425) e sob o papel
**`zyma_app`** da `DATABASE_URL` — **nunca** o `neondb_owner` da `DIRECT_URL`
(B443). Conferido no `.env`: endpoint `ep-falling-mouse-ac8j4kxb` (dev), bloco
`#Prod` comentado.

**A falha do `@repo/db` não é do sprint 4** e não é defeito de produto: é o
próprio teste do sprint 3 (`verificacao-publica.rls.test.ts`, AC-3.1.2)
declarando que **o instrumento dele falhou** — *"o pooler trocou de backend
entre as duas sondas (2408 → 2407): esta medição NÃO vale"*. É uma âncora
funcionando, não um bug.

**Estabilidade**: a suíte do `web` deu **5 / 2005** em duas rodadas
consecutivas (12:33 e 12:36), números idênticos. ⚠️ Uma rodada anterior (12:26)
deu **7 / 2003** e **não consegui reproduzi-la**; registro como possível flake
de 2 casos **não caracterizado**, não como fato.

---

## 🔴 F1 — a suíte da trava da corrida está VERMELHA no HEAD, e fica para sempre

**Este é o achado que bloqueia o `done` sozinho**: o arquivo central do sprint —
`apps/web/test/assinatura-trava-da-corrida.test.ts`, 851 linhas escritas pela
feature 4.2 — **não passa no HEAD**, e entre os 5 casos vermelhos está a
**própria âncora anti-vácuo do arquivo**.

### O mecanismo

A bancada monta a entry com um instante de PAREDE **absoluto**:

```ts
signedAt: new Date("2026-08-29T11:50:00.000Z"),
```

`prontuarioLock` (`packages/core/src/prontuario/lock.ts`) trava a edição quando
`now - signedAt >= EDIT_WINDOW_MS` (30 min). Logo a janela fecha às **12:20
UTC** de 29/08/2026 — e a partir daí `editEntryWithinWindow` responde
*"A janela de edição encerrou. A correção entra como adendo."* em vez do
caminho que os casos exercitam.

O arquivo passou quando foi escrito (~11:50 UTC) e **vira vermelho 30 minutos
depois, para sempre**. Medido às **15:33 UTC** — 3 h 13 min depois de a janela
fechar.

### A prova, nos dois sentidos

```
$ sha1sum test/assinatura-trava-da-corrida.test.ts
9ca31e3be9b88860c305fdbefdbefbec03663ccc

$ npx vitest run test/assinatura-trava-da-corrida.test.ts
 Tests  5 failed | 19 passed (24)
 exit=1
```

Trocando **um único literal** por um instante relativo
(`new Date(Date.now() - 10 * 60_000)`), sem tocar em mais nada:

```
 Test Files  1 passed (1)
      Tests  24 passed (24)
 exit=0
```

Arquivo restaurado e conferido: `sha1 = 9ca31e3b…`, `git status` vazio.

### Os 5 casos (todos vermelho de ASSERÇÃO)

```
× ÂNCORA: com o prontuário PARADO, a correção na janela é aceita
× terminada a assinatura, a edição volta a ser aceita
× a entry nunca fica presa — erro do provedor (traduzido para domínio)
× a entry nunca fica presa — erro CRU de rede, sem código nenhum
× a entry nunca fica presa — exceção depois de a assinatura ter voltado (o download)
```

Todos com `AssertionError: A janela de edição encerrou. …: expected false to be true`.

### Por que isso é grave além do vermelho

Os quatro casos não-âncora são exatamente os que provam **"a entry nunca fica
presa"** — o `AC-4.2.3`. Enquanto o arquivo está vermelho por outro motivo,
**ninguém consegue distinguir "a trava quebrou" de "a fixture venceu"**: o
sintoma é o mesmo e a suíte não separa. E a âncora anti-vácuo, que existe
justamente para impedir que os casos passem por vácuo, é a primeira a cair.

É uma variante nova de uma família já registrada no `AGENTS.md` — *fixture
escrita a partir da crença do código* —, mas aqui a crença não é sobre a forma
do dado e sim sobre **o instante em que o teste roda**.

🙋 **Fato que preciso registrar**: enquanto eu media, **outra sessão já tinha
consertado isto na árvore de trabalho** (não commitado) com
`signedAt: new Date(Date.now() - 60_000)` — a mesma correção que eu provei.
Corroboração independente do achado. ⛔ **Mas não está no `31181c2`**, e o gate
vale contra o HEAD.

---

## 🔴 F2 — duas requisições concorrentes pelo MESMO documento cobram DUAS VEZES

### A afirmação que caiu

O schema afirma, com todas as letras (`packages/db/prisma/schema.prisma`):

> *"A idempotência, imposta pelo BANCO e não pela nossa disciplina: duas
> requisições concorrentes pelo mesmo alvo e mesmo conteúdo colidem aqui, e a
> segunda lê a linha existente e retoma."*

E o `caso_alternativo` da feature 4.1 repete: *"E se duas requisições
concorrentes pelo mesmo alvo: o unique barra a segunda; ela lê a linha existente
e retoma."*

**É falso.** O unique impede uma segunda **LINHA**; ele não impede uma segunda
**COBRANÇA**. As duas requisições fazem `upsert` na mesma chave, as duas leem
`transactionId: null` no mesmo instante, e as duas seguem para
`requestSignature`.

### Medido contra o Postgres real, com o `repositorioDeTentativas` de produção

Sonda com barreira (a primeira a chegar ao passo cobrado espera a segunda
chegar — sem isso o escalonamento transformaria o caso no sequencial por
acidente):

```
[S2-PARALELO] linhas=1 · upload=1 · ASSINAR=2 · baixar=2 · resolvidas=2 · transactionId=tx-1
× 🔴 DUAS COBRANÇAS no mesmo alvo: expected 2 to be 1
```

**`linhas=1`** — o unique fez o trabalho dele. **`ASSINAR=2`** — e mesmo assim
foram duas assinaturas ICP-Brasil reais.

**Âncora que prova que a sonda discrimina** (mesma bancada, em série):

```
✓ ÂNCORA: em SÉRIE, o mesmo alvo cobra 1× (o unique retoma)
```

### A assimetria que é o defeito

| alvo | trava de servidor | concorrência |
|---|---|---|
| `PRONTUARIO` | `tomarTravaDaAssinatura` (`UPDATE` condicional atômico) | 🟢 **serializa** — medido: `counts = 1 e 0` |
| `DOCUMENT` | **nenhuma** | 🔴 **duas cobranças** |

O prontuário foi blindado pela lacuna L1; o documento não tem trava equivalente,
e `signDocument` só confere `doc.signatureStatus === "ASSINADO"` — um estado que
só é escrito **depois** de todo o fluxo terminar, tarde demais para serializar.

### Alcance real (não é cenário de laboratório)

- **duas abas** / celular + desktop — o painel é a mesma tela em qualquer aba;
- **o médico recarrega e clica de novo** enquanto a 1ª requisição ainda está em
  voo numa rede lenta;
- **duplo clique no botão individual** dentro do mesmo tick (ver F7).

⛔ **Este achado NÃO depende da pergunta em aberto ao fornecedor.** As duas
chamadas a `requestSignature` **retornaram com sucesso** — assinatura que
conclui é cobrada, e isso não está em disputa.

---

## 🔴 F3 — o processo lento DESTRAVA a assinatura de quem o substituiu

A pergunta que o gate manda fazer é *"a trava não prende o prontuário para
sempre?"*. **Ela não prende** (medido, 🟢 abaixo). O defeito é o **oposto**: ela
se solta na mão de quem não é o dono.

### O mecanismo

`liberarTravaDaAssinatura` (`apps/web/lib/actions/signature.ts:832-837`) roda em
`finally` e é **incondicional**:

```ts
tx.prontuarioEntry.updateMany({
  where: { id: entryId },              // ⛔ sem condição sobre o carimbo
  data: { signingStartedAt: null },
})
```

Sequência, toda ela dentro do comportamento normal do produto:

1. **A** toma a trava e carimba. Depois disso a action ainda gera o PDF, grava
   no S3 e o relê (`signature.ts:1001-1018`) — o carimbo **envelhece por todo
   esse trecho antes de o `comDeadline` sequer começar a contar**.
2. O carimbo de **A** passa de `SIGNATURE_TIMEOUT_MS`. **B** chega e rouba a
   trava — comportamento **correto e desejado** (entry abandonada).
3. **A** finalmente desiste e o `finally` dele roda — e apaga **o carimbo de B**.
4. **B ainda está em voo, e a entry está destravada.**

### Medido contra o Postgres real (comandos VERBATIM da produção)

```
[T2] carimbo_apos_liberar_de_A=null · travada=false
[T2] um TERCEIRO tomou a trava com B em voo? count=1
× 🔴 a entry ficou EDITÁVEL com a assinatura de B em voo: expected false to be true
```

**Duas consequências, as duas irreversíveis:**

- `editEntryWithinWindow` volta a **aceitar edição** com o PDF de B em voo — que
  é exatamente o que a lacuna L1 existe para impedir: assinatura ICP-Brasil
  válida sobre um texto que não é mais o registro;
- um **terceiro** processo toma a trava e assina de novo → **segunda cobrança**
  no prontuário, pelo mesmo caminho da F2.

### A âncora do conserto (provada nas duas direções)

Trocando o `where` por `{ id, signingStartedAt: meuCarimbo }` — libera só o
próprio carimbo:

```
✓ ÂNCORA DO CONSERTO: com o destrave CONDICIONAL, A não mexe na trava de B
```

- `liberar` de A sobre o carimbo de B → **count 0** (não mexe);
- carimbo de B **sobrevive**; um terceiro → **count 0** (barrado);
- e o **dono** continua conseguindo destravar o próprio → **count 1** (não virou
  um no-op).

⚠️ Não estou prescrevendo a forma do conserto — a decisão é do coder e do `A*`.
O que está medido é que **uma cláusula no `where` fecha o caso sem quebrar o
destrave legítimo**.

---

## 🔴 F4 — se a escrita do `transactionId` falhar, a prova da cobrança evapora

O `transactionId` é, nas palavras do próprio schema, *"a PROVA DE QUE A
ASSINATURA FOI COBRADA"*. O código o grava **imediatamente** depois de
`requestSignature` retornar (`signature-attempt.ts:522-525`), e o docblock diz
que essa gravação vem *"antes de qualquer outra coisa"*.

**Mas se essa gravação específica falhar, o identificador não sobrevive em lugar
nenhum.**

### Medido

Sonda que faz `registrarAssinatura` lançar (banco fora do ar naquele instante),
com tudo o mais real:

```
[S3] cobrou=1 · transactionId_na_linha=null · status=INICIADA
     · errorCode=erro_desconhecido
     · errorDetail={"code":null,"http":null,"name":null,"detail":null}
     · gerado=tx-1
[S3-RETRY] assinar=1  (0 = retomou · 1 = RECOBROU)
× 🔴 a retentativa RECOBROU: expected 1 to be +0
```

O `tx-1` **existiu** — o provedor cobrou e devolveu. E ele não está: nem na
linha, nem no `errorDetail` (que é todo nulo, corretamente, porque o erro não é
`DomainError`), nem em log nenhum antes da escrita. A retentativa então **assina
de novo**.

⚠️ Repare no `status=INICIADA`: o `manterAssinada: true` funcionou como
desenhado (não rebaixou para `ERRO`), mas **sem o `transactionId` isso não
ajuda** — não há de onde retomar. A proteção existe e não alcança este ramo.

⛔ **Também não depende da pergunta em aberto**: `requestSignature` **retornou
com sucesso**.

🙋 O evento mais caro do sistema fica indistinguível de qualquer outro erro
desconhecido: `errorCode = "erro_desconhecido"`, envelope todo nulo. Não há como
reconciliar depois — nem no nosso lado, nem contra a fatura.

---

## 🟡 F5 — o resumo do lote conta como "assinado" um PDF que não foi guardado

O `AC-4.3.3` é explícito: o número *"4 de 4 assinados"* **tem de ser VERDADEIRO
no instante em que é escrito** — é a lição da B432/D68, em que seis gates
conferiram se a frase EXISTIA e nenhum se ela era verdadeira.

O desenho é honesto: `lerResumoDoLote` lê `SignatureAttempt`, e o docblock
define os baldes com cuidado — **`BAIXADA` = "assinado E guardado"**, o único
que conta como assinado.

**Mas quem guarda não é a orquestração.** A ordem é:

1. `assinarComRetomada` baixa e grava `status = "BAIXADA"`
   (`signature-attempt.ts:425-427`);
2. **depois** o chamador faz `storage.putObject(signedKey, signedPdf)`
   (`signature.ts:653` no documento, `:1048` no prontuário);
3. se o passo 2 falhar → `catch` → `Document.signatureStatus = "ERRO"`
   (`signature.ts:736`), **e a linha continua `BAIXADA`**.

### Medido

```
[S5] status_da_linha=BAIXADA · o resumo conta BAIXADA como assinado (signature.ts:563)
     · Document.signatureStatus iria para ERRO (signature.ts:736)
× 🔴 a linha diz BAIXADA (= assinado e guardado) e o PDF não foi guardado
```

O médico lê **"assinado"** sobre um documento que o sistema marcou **ERRO** e
cujo PDF assinado **não existe no storage**. É a metade que sobrou da B432/D68:
a frase é lida de uma fonte de servidor (o critério foi cumprido), mas a fonte
carimba `BAIXADA` **antes** de o significado dela ficar verdadeiro.

🟡 e não 🔴 porque **não gasta dinheiro novo** e a retentativa resolve sem
recobrar (a retomada pelo `transactionId` funciona, F-verde abaixo). O custo é
de confiança e de decisão clínica — o médico entrega uma receita que não saiu.

---

## 🟡 F6 — `signDocument` não tem `comDeadline`

```
$ grep -n "comDeadline" apps/web/lib/actions/signature.ts
851:function comDeadline<T>(promessa: Promise<T>): Promise<T> {
1032:    const { signedPdf, … } = await comDeadline(   ← só signProntuario
```

`signDocument` chama `assinarComRetomada` cru (`signature.ts:639`). Duas
consequências:

- **uma assinatura de documento pendurada não tem teto nosso** — fica esperando
  o PIN até o runtime derrubar a função, e no lote (4.3) o item fica em
  "assinando" enquanto o aviso de saída (`beforeunload`) segue ligado;
- **a `SignatureDeadlineError` nunca alcança o caminho do documento.** Ela é a
  classe escrita justamente para este caso — a frase que **não afirma falha** e
  manda **conferir** em vez de repetir, porque repetir pode CRIAR assinatura. No
  documento o médico recebe a frase genérica de "sem confirmação", que é da
  família certa, mas a distinção de classe que a 4.2 construiu com cuidado
  **não vale para 3 dos 4 artefatos da consulta**.

⚠️ Não medi o comportamento do runtime sob timeout de plataforma — **não foi
medido**, e não escrevo número sobre isso.

---

## 🟡 F7 — os botões individuais são protegidos por ESTADO; o do lote, por REF

O `AC-4.3.1` blinda o botão do lote com um `ref` (`loteRodando`), e o docblock
explica exatamente por quê: *"`setLoteEmCurso(true)` só vale no próximo render:
dois cliques dentro do mesmo tick leem `false` os dois"*. **Os botões
individuais, que a SPEC manda PERMANECER (item 2 do caso positivo), não
ganharam a mesma blindagem** — eles dependem de `loading={busy === …}`, que é
estado.

Medido com **o instrumento que este repositório já aceitou** para o AC-4.3.1
(dois `fireEvent.click` no mesmo `act`), com a referência do elemento capturada
uma vez:

```
[BOTAO-DOC]     chamadas a signDocument   = 2     ×
[BOTAO-PRONT]   chamadas a signProntuario = 2     ×
[CALIBRACAO]    aria-busy apos o 1o clique = true
[CALIBRACAO]    com re-render no meio, signDocument = 1     ✓
[LOTE]          consultas de franquia = 1                   ✓ (controle)
[LOTE+INDIVIDUAL] signProntuario = 1                        ✓ (`disabled={loteEmCurso}` segura)
```

**Calibração é o que segura este achado em 🟡.** Com um re-render entre os dois
cliques — que é o que acontece num duplo clique humano — a trava **funciona**
(`aria-busy=true`, 1 chamada). A exposição é só a janela do **mesmo tick**.

⚠️ **Furo declarado**: é jsdom. O `AGENTS.md` é explícito — *o jsdom não decide o
que é do navegador*. O que medi aqui é agendamento de render do React e quais
actions foram chamadas, que o jsdom representa com honestidade; **não** medi um
duplo clique real em navegador.

🙋 A consequência prática vale pelo que a F2 mostra: **no prontuário, dois
disparos não viram duas cobranças** (a trava de servidor serializa); **no
documento, viram**. É a mesma assimetria da F2, alcançada por outra porta.

---

## 🟢 O que resistiu — e como foi medido

### A retomada sequencial não recobra, nas três posições de falha

Contra o Postgres real, com o `repositorioDeTentativas` de produção:

| cenário | medido |
|---|---|
| ÂNCORA: caminho feliz | `{upload:1, assinar:1, baixar:1}`, linha `BAIXADA`, `transactionId=tx-1` |
| falha **entre upload e assinatura** | retentativa **não re-sobe** (`upload` fica em 1); 1 linha |
| falha **entre assinatura e download** | `transactionId` persistido, status `ASSINADA`; retentativa **`assinar=1`** — só baixa |
| **processo morto** depois do `transactionId` | retentativa: **`assinar=0`, `upload=0`, `baixar=1`** |

O `manterAssinada` faz o que promete: crédito gasto **não** vira tentativa
perdida.

### A trava não prende o prontuário para sempre

A pergunta explícita do gate, medida nas **duas metades** (o SQL e o predicado
puro), para que uma não sirva de dublê da outra:

```
✓ carimbo VELHO (processo morto) expira e destrava — count 1
  travaDaAssinatura(...) → { travada: false, expirada: true }
✓ carimbo NOVO não expira — count 0
✓ ÂNCORA: entry livre — 1ª toma (1), 2ª recusada (0)
✓ EM PARALELO de verdade: [T1-PARALELO] counts = 1 e 0
```

O predicado é por **negação** (`signingStartedAt IS NULL OR <= limite`), não por
lista de estados mortos — a regra permanente do sprint 2 foi seguida, e o ramo
do nulo é próprio, como a lógica de três valores exige.

### `errorDetail` não vaza, sobre o domínio dos erros — não sobre uma fixture

Cinco classes, cada uma carregando PHI plantada
(`"Maria Silva, 42 anos, HIV+, CPF 123.456.789-00"`):

| classe | resultado |
|---|---|
| `DomainError` do domínio (PHI na `message`) | 🟢 |
| `Error` cru com PHI na `message` | 🟢 |
| `Error` com PHI no **`cause`** | 🟢 |
| **string** lançada | 🟢 |
| **objeto** com corpo do provedor | 🟢 |

Em todas: o JSON gravado não contém `Maria Silva`, `123.456.789-00` nem `HIV`, e
as chaves são **exatamente** `["code","detail","http","name"]`.

⚠️ **Com âncora anti-vácuo**, porque sem ela um `errorDetail` nulo passaria nas
cinco "provando" que nada vaza: cada caso exige que a linha exista **e** que
`errorCode` seja não-vazio antes de afirmar a ausência.

### A grade do lote já é grade, não cruz

O `assinatura-lote.test.tsx` monta **7 classes × 7 pontos de {posição ×
quantidade}** e afirma as **duas** metades (contagem **e** prefixo da ordem
exibida) — a `nota_de_dominio_do_lote` foi cumprida. E o `code` de cada classe
sai de `classificarFalhaDeAssinatura`, a função real, não de uma string
digitada. ✅ Inclusive a classe mais importante e mais fácil de esquecer: **a
rejeição da promessa, sem código nenhum** (D76), que aborta.

⚠️ **Furo que declaro**: essa grade roda com as **actions dubladas**. Ela prova
que o painel decide certo dado o código; **não** prova que a action produz o
código certo para cada erro do provedor. Quem guarda o mapeamento é
`packages/core/src/assinatura/falha.test.ts`, no pacote dono — a regra "a trava
mora no pacote onde o comportamento mora" está respeitada.

---

## 🔴 A premissa que eu NÃO assumi resolvida

> **"Assinatura que falha é cobrada?" segue SEM RESPOSTA do fornecedor.**

**Declaro, em vez de assumir:**

- **F2, F3 e F4 NÃO dependem dela.** Nos três, a chamada a `requestSignature`
  **retornou com sucesso** — assinatura que conclui é cobrada, e isso não está
  em disputa. Os três seguem 🔴 qualquer que seja a resposta.
- **UM caso meu toca a premissa e por isso não afirma sobre dinheiro**: o de
  *"falha ENTRE upload e assinatura"* (S1). Ali a 1ª chamada a `requestSignature`
  **lançou**, e o total de chamadas ao passo cobrado vai a 2. Eu afirmei **só**
  que o upload não se repete e que a linha continua uma. **Se uma chamada que
  falha for cobrada, esse caminho custa 2 créditos** — e a regra de abortar lote
  da D76 muda de peso junto. Não escrevi número sobre isso porque não há como
  medir sem a resposta do fornecedor.
- A mesma pergunta pesa no **gap G2** (301/timeout) que a própria SPEC já
  registra.

---

## Sobre o que este gate NÃO afirma

- **Não rodei `pnpm build`** (B423/B448) — não é escopo deste gate, e o
  fechamento tem de rodá-lo à parte.
- **Não medi carga** (k6). O sprint não tem volumetria de assinatura no PRD (não
  há PRD de produto), e inventar pico seria número sem lastro. O único teto
  numérico que existe é o `TETO_DE_ASSINATURAS` (20 / 5 min), e ele **está**
  coberto por trava própria no `assinatura-trava-da-corrida.test.ts` (3 casos
  verdes, incluindo *"um LOTE de 4 cabe folgado"* e *"a RETOMADA não consome"*).
  ⚠️ **Dívida já conhecida e não medida aqui**: `rateLimit` é em MEMÓRIA e a app
  roda em serverless — entre instâncias ele não vale.
- **Não medi o `AC-4.2.1`** (homologação com validador externo): é `:manual` e
  está travado pela **D78**, com o certificado de teste ainda em voo no
  fornecedor.
- **Não rodei os gates de UI** (`conserta-design-ruim`, `acessibilidade`) —
  outra sessão os estava rodando na árvore principal durante este gate.
- **Não consertei nada** e **não toquei em `progress`**.

---

## Achados propostos para o `BUGS.md`

⚠️ Proposta minha; quem abre ID é a triagem. Pela regra da casa, achado que
**nasce e morre dentro do sprint** não ganha ID — mas nenhum destes morreu.

| # | severidade | uma linha |
|---|---|---|
| F1 | 🔴 | fixture com instante de parede absoluto derruba a suíte da trava 30 min depois de escrita (✅ já corrigida na árvore de trabalho por outra sessão, **não commitada**) |
| F2 | 🔴 | `signDocument` não tem trava de concorrência; duas requisições no mesmo documento = duas cobranças reais. O comentário do schema e o `caso_alternativo` da 4.1 afirmam o contrário |
| F3 | 🔴 | `liberarTravaDaAssinatura` é incondicional e apaga o carimbo de outro processo |
| F4 | 🔴 | falha na escrita do `transactionId` perde a prova da cobrança; a retentativa recobra |
| F5 | 🟡 | `status = BAIXADA` é gravado antes de o PDF assinado ser guardado; o resumo do lote conta como assinado |
| F6 | 🟡 | `signDocument` sem `comDeadline`; a `SignatureDeadlineError` não alcança o documento |
| F7 | 🟡 | botões individuais com trava de estado, não de `ref` (janela do mesmo tick) |

## Atualizações de SPEC que este gate propõe

1. **`caso_alternativo` da 4.1** — *"duas requisições concorrentes pelo mesmo
   alvo: o unique barra a segunda"* está **factualmente errado** e precisa ser
   reescrito: o unique barra a **linha**, não a **cobrança**. O comentário do
   `@@unique` no `schema.prisma` diz o mesmo e tem o mesmo problema.
2. **Criterion novo na 4.1 ou 4.2** — *"duas assinaturas concorrentes do mesmo
   DOCUMENTO: a segunda é recusada"*. Hoje o `caso_alternativo` equivalente
   existe só para o **prontuário** (4.2), e é justamente por isso que só ele foi
   blindado.
3. **Criterion novo na 4.2** — *"o destrave só apaga o PRÓPRIO carimbo"*. O
   `AC-4.2.3` cobra que a entry destrave em toda classe de falha; nenhum
   criterion cobra que ela **não destrave a de outro**.
4. **Régua para fixture de tempo** — nenhum caso de teste deste sprint pode
   ancorar em instante de parede absoluto quando a lógica sob teste compara com
   `now`. Candidata a regra permanente no `AGENTS.md`, com a F1 como lastro.

---

## Como reproduzir

```bash
git worktree add .claude/worktrees/gate4-falhas 31181c2 --detach
cd .claude/worktrees/gate4-falhas
pnpm install --frozen-lockfile --prefer-offline
pnpm --filter @repo/db db:generate        # ⛔ sem isto a suíte do web dá 38 falsos
cp ../../../apps/web/.env.local apps/web/.env.local
cp ../../../packages/db/.env    packages/db/.env

# F1 — a suíte da trava, no HEAD
cd apps/web && npx vitest run test/assinatura-trava-da-corrida.test.ts   # 5 failed | 19 passed

# F2 · F4 · F5 e o domínio de errorDetail
RUN_DB_TESTS=1 npx vitest run test/zz-gate4-falhas-sonda.db.test.ts

# F3 — a trava da corrida contra o Postgres
RUN_DB_TESTS=1 npx vitest run test/zz-gate4-trava-sonda.db.test.ts

# F7 — os botões individuais
npx vitest run test/zz-gate4-botao-individual.test.tsx
```

⛔ **`RUN_DB_TESTS=1` e papel `zyma_app`** (B425 · B443). As três sondas estão em
`…/scratchpad/gate4falhas/` — **arquivos de medição, removidos do worktree ao
fim do gate** (`git status` vazio). Se forem promovidas a travas permanentes,
precisam de tag `@spec:` **no `it(`** (B424: conferir por arquivo) e de decisão
sobre onde moram: a de concorrência e a da trava decidem coisas de **servidor**,
então o pacote dono importa.
