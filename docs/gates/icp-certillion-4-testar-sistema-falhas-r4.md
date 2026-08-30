# Gate `testar-sistema:falhas` — sprint 4 da `SPEC-ICP-CERTILLION` (4ª rodada)

> Rodado em **29/08/2026** · alvo **`feat/icp-s4-assinar-de-verdade`** · modo
> **full** · agente `qa-tester`.
>
> **4ª RODADA.** A 1ª (`…-falhas.md`) reprovou com quatro 🔴; a 2ª
> (`…-falhas-rerun.md`) com o N2; a 3ª (`…-falhas-r3.md`) com o N4 e o N4b. Este
> relatório **refaz as medições do zero** e não reaproveita número nenhum das
> anteriores.
>
> ⛔ **Rodada SÓ DE LEITURA.** Nenhum `git stash`, `git checkout`, mutação de
> fonte ou `taskkill`. Todas as sondas moram **fora do repositório**
> (`…/scratchpad/g4c/`). O único arquivo escrito na árvore é este.

## 🔴 VEREDITO: REPROVADO

**O N4 fechou no eixo que o conserto mirou** — e é um conserto bom: as três
origens de falha depois da cobrança seguram a entry, a âncora oposta solta, e a
porta nova do `temAssinaturaPagaPendente` não abriu nada que estivesse fechado.
O bloqueio são **dois vermelhos**, e o maior deles **não é deste lote**:

| # | achado | veredito |
|---|---|---|
| **N5** | 🔴 **o PDF que o ICP-Brasil assina do prontuário não carrega o texto clínico** — é byte a byte o PDF VAZIO | 🔴 **novo**, medido ponta a ponta pela action · **pré-existente**, e é este sprint que o liga de verdade |
| **N4-residual** | 🔴 o conserto fecha 0–600 s e **deixa aberta a faixa 601 s–1799 s** (20 min), em que a assinatura paga pousa sobre texto que mudou | 🔴 **o conserto ADIA, não fecha** |
| N4 (eixo do erro) | as 3 origens depois da cobrança seguram a entry; falha ANTES da cobrança solta | 🟢 **fechado** — `[R4]` `[R4c]` `[R4e]` `[R4d]` `[R4b]` |
| Porta `temAssinaturaPagaPendente` | não abre sem cobrança · idempotente em paralelo · não apaga carimbo alheio | 🟢 **limpa** — `[C1]` `[C2]` `[C3]` |
| **M15** | `transactionId` gravado ⇒ `status` ≠ `ERRO`, nas duas origens do pagamento | 🟢 **fechado** |
| F5 | `BAIXADA` gravado antes de o PDF ser guardado | 🟡 **mantido, inalterado** |
| F6 · S4 | `comDeadline` só em `signProntuario`; zero `AbortSignal` | 🟡 **mantido, inalterado** |
| F7 | botões individuais com trava de estado | 🟡 **mantido, inalterado** |
| N2-custo (10 min) | a entry ineditável e inassinável, sem gesto | 🟡 **mudou pela METADE** — ver §6 |

**Vermelho de ASSERÇÃO: 2 · vermelho de EXPLOSÃO: 0.** Os dois chegaram à
asserção e leram a propriedade falsa, em **três** execuções idênticas.
**TRÊS erros de INSTRUMENTO meus** morreram antes de virar veredito — os três
estão declarados abaixo, e um deles é o que me levou ao N5.

---

## 0. O instrumento, antes do código

### ⚠️ O HEAD MOVEU no meio da rodada — e por que as medições continuam valendo

O pedido nomeia `ab856aa`. Ao fim da rodada o HEAD é **`5096c72`**: o gate
`sincronizar-docs` commitou às 21:09, no meio das minhas medições. Isso podia
invalidar tudo, então **medi em vez de supor**:

```
$ git diff --name-only ab856aa..HEAD -- '*.ts' '*.tsx' '*.js' '*.mjs' '*.mts' '*.prisma' '*.yml' | wc -l
0
$ git diff --stat ab856aa..HEAD
 AGENTS.md · README.md · docs/BUGS-ABERTOS.md · docs/BUGS.md
 docs/CHECKLIST-LANCAMENTO.md · docs/CI-CD.md
 docs/specs/SPEC-ICP-CERTILLION.json · docs/specs/SPEC-ICP-CERTILLION.md
 8 files changed, 400 insertions(+), 156 deletions(-)
$ git diff ab856aa..HEAD -- docs/specs/SPEC-ICP-CERTILLION.json | grep -c "AC-4.2.3"
0
```

**Zero fonte, zero teste, e o `AC-4.2.3` não foi tocado.** O binário sob medição
é o mesmo nos dois instantes. `git status --porcelain` vazio no início e no fim.

### ☠️ Os TRÊS erros de instrumento desta rodada, declarados

1. **Comparei o objeto errado (a minha classe dominante).** A primeira asserção
   do `[R4b]` comparava `JSON.stringify(entry.content)` com os bytes do PDF. Mas
   o que a action passa ao renderizador **não é** `entry.content`: é
   `{ content: <json> }`. As duas strings nunca seriam iguais — **nem no caminho
   correto**. Era um 🔴 perfeito e falso. ⚠️ **E foi puxando esse fio que o N5
   apareceu**: o embrulho que quebrou a minha comparação é o mesmo que esvazia o
   PDF assinado.
2. **`[B2]` — envelheci UM relógio de dois.** Afirmei "24 h depois a sequência
   completa igual" tendo envelhecido só o `signingStartedAt`, deixando o
   `signedAt` em "agora" — ou seja, medi uma janela de 30 min que na vida real
   já teria fechado. **O vermelho do `[B2]` NÃO é achado**, e o `[B3]`/`[B5]`
   corrigem: a faixa tem teto em 1799 s. Mantive o caso na sonda com esta nota
   em vez de apagá-lo.
3. **Duas montagens cegas da sonda do PDF, as duas com a ÂNCORA morta.** A 1ª
   usou `key` onde o contrato tem `keys` (a fixture veio da minha crença, não do
   `DEFAULT_TEMPLATES`); a 2ª procurou a marca em `latin1` num stream que o
   `pdf-lib` **comprime** — "não achei a string" não distingue "não entrou" de
   "entrou comprimido". Só a terceira montagem discrimina, e ela **não lê o
   PDF**: compara TAMANHOS de três renderizações do mesmo renderizador real.

⚠️ Nos três casos o sintoma foi vermelho **do alvo**. Se eu tivesse parado no
primeiro sintoma, este relatório teria dois achados inventados e teria perdido
o verdadeiro.

### Papel e banco (B425 · B443)

`DATABASE_URL` sob **`zyma_app`**, endpoint `ep-falling-mouse-ac8j4kxb-pooler`
(**dev**); o bloco `#Prod` segue comentado. A `DIRECT_URL` (`neondb_owner`)
**não foi usada em medição nenhuma**. Todo `deleteMany` das sondas leva `where`.
Ao fim de cada arquivo: `[LIMPEZA] orgs da sonda antes do delete: 1 → 0`.

### Sobre a explosão do `pnpm test --force`

**Não a reproduzi, e não a classifiquei como asserção.** `pnpm --filter web test`
fechou **140/140 arquivos · 1 skipped · exit 0**. O `write UNKNOWN` do esbuild
sob paralelismo é explosão de instrumento (já registrada como **B471**) e não
produz número neste relatório.

---

## 1. Baseline — a âncora anti-vácuo

Medido por mim, **em série** (B379):

| suíte | comando | resultado | exit |
|---|---|---|---|
| `apps/web` | `pnpm --filter web test` | **140/140 arquivos · 1 skipped** | **0** |
| `@repo/core` | `pnpm --filter @repo/core test` | **973 passam** | **0** |
| `@repo/contracts` | `pnpm --filter @repo/contracts test` | **611 passam** | **0** |
| `@repo/db` | `RUN_DB_TESTS=1 pnpm --filter @repo/db test` | **263 passam** | **0** |

Bate com o que me foi entregue. ⚠️ A contenção do Neon (a guarda do
`verificacao-publica.rls.test.ts`) **não disparou** nesta rodada.

### As travas do sprint, isoladas

```
RUN_DB_TESTS=1 npx vitest run test/assinatura-concorrencia.db.test.ts      → 23/23
RUN_DB_TESTS=1 npx vitest run test/assinatura-trava-da-corrida.db.test.ts  →   7/7
RUN_DB_TESTS=1 npx vitest run test/assinatura-resumo-do-lote.db.test.ts    →   9/9
npx vitest run test/assinatura-tetos-das-travas.test.ts \
                test/assinatura-trava-da-corrida.test.ts                   → 42/42
```

---

## 2. 🔴 N5 — O PDF QUE O ICP-BRASIL ASSINA ESTÁ VAZIO

**Este achado bloqueia o `done` sozinho, e é maior que os três sprints de
travas que vieram antes dele.** Todo o esforço do sprint 4 é garantir que a
assinatura paga atesta a versão certa do texto. Ela não atesta **nenhuma**.

### A medição, ponta a ponta, pela action real

Sem dublê de PDF: a action real, `readEntry` real, Postgres real,
`renderProntuarioPdf` real. Comparo o que a action **enviou ao provedor** com
duas renderizações de referência do **mesmo** renderizador:

```
[PDF-E2E] o que a ACTION enviou = 1420 B
          · render VAZIO ({})   = 1420 B      ← IDÊNTICO
          · render COM o texto da entry = 1547 B
× 🔴 o PDF assinado por ICP-Brasil tem o tamanho do prontuário VAZIO:
     expected 1420 to be 1547
```

A **âncora** está na terceira coluna: o renderizador REAGE ao texto (1547 > 1420).
Sem ela, `enviado == vazio` provaria apenas um renderizador que ignora tudo.

E a medição isolada do renderizador, com as três formas:

```
[PDF] (a) cru com texto = 1752 B · (b) VAZIO = 1415 B · (c) forma DA ACTION = 1415 B
```

**(c) == (b), byte a byte.** A forma que a action passa produz o PDF do
prontuário vazio.

### O mecanismo, em três linhas de produção

```
packages/core/src/clinical/access.ts:79   splitClinical(): M & { content: C | null }
                                          return { ...metadata, content: … }
apps/web/lib/clinical-access.ts:191       splitEntry(): const { content, ...meta } = row;
                                          return splitClinical(meta, { content: content ?? null }, access)
apps/web/lib/actions/signature.ts:~1004   renderProntuarioPdf({ …, content: entry.content as StructuredProntuario, … })
```

O saco de conteúdo da entry tem **um** campo, e ele se chama `content`. Então
`splitClinical` devolve `entry.content = { content: <json> }` — embrulhado duas
vezes. `renderProntuarioPdf` lê `input.content[key]` (`lib/pdf.ts:724`), acha
`undefined` em toda seção, e desenha o formulário vazio. Medido pela action:

```
[PDF-DIAG] chaves do input=clinicName,patientName,content,sections,contentHash,…
           · content={"content":{"queixaPrincipal":"texto ORIGINAL"}}
```

⚠️ O `as StructuredProntuario` é o que faz o `tsc` calar: o cast **afirma** a
forma que o dado não tem. `check-types` exit 0 sobre isto.

### Por que nenhuma das CINCO suítes que tocam o PDF enxerga

```
apps/web/test/assinatura-trava-da-corrida.test.ts:538   renderProntuarioPdf: async () => BYTES_DO_PDF   ← constante
apps/web/test/assinatura-travas-de-servidor.test.ts     dublado
apps/web/test/verificacao-protocolo-e-pdf.test.ts       dublado
apps/web/test/pdf-geometria-do-papel.test.ts:698        content: { conduta: "…" } as StructuredProntuario   ← forma CRUA
apps/web/test/pdf-saneamento-de-todo-campo.test.ts:99   content: { conduta: "…" } as StructuredProntuario   ← forma CRUA
```

Três **dublam** o renderizador (um deles devolve constante, então nem vê o
input). Dois o chamam **de verdade** — e o alimentam com a forma que o autor
**acredita** que a action passa. É a família do `MEMORY` desta casa: *fixture
escrita a partir da crença do código*. Ninguém compara a entrada REAL com a
entrada do teste, e é exatamente aí que o defeito mora.

### De quando é, e por que é ESTE sprint que paga

```
$ git log --oneline -S "splitClinical(meta, { content: content ?? null }, access)" -- apps/web/lib/clinical-access.ts
79b5f13 feat(seguranca): ponto unico de acesso a dado clinico, com guard automatico
$ git log --oneline -S "content: entry.content as StructuredProntuario" -- apps/web/lib/actions/signature.ts
3752754 feat(assinatura): ICP-Brasil mock-first (BRy Integra + PSC) — Epico 5
```

**Não foi este lote que introduziu**, e digo isso em tantas palavras. Mas o
sprint 4 se chama *"assinar de verdade"*: até aqui era mock-first, e é agora que
um PDF vazio vira **assinatura ICP-Brasil real, paga e irreversível** — que não
se reescreve (invariante 6), não se apaga (invariante 4) e não tem backfill
(D56). Assinar o documento errado e assinar o documento vazio custam o mesmo.

⚠️ **O caminho do DOCUMENTO não é afetado**: `signDocument` usa `doc.pdfKey`,
gerado por `renderDocumentPdf` em `lib/actions/documents.ts`, que não passa por
`splitClinical`. O defeito é **só do prontuário**.

⚠️ **O que NÃO afirmo**: não abri o PDF num leitor nem rodei validador de
ICP-Brasil. O que está medido é que os bytes enviados ao provedor são
**idênticos** aos de um prontuário sem conteúdo nenhum, pelo mesmo renderizador,
em três execuções.

---

## 3. 🔴 O N4-residual — o conserto fecha 600 s de uma janela de 1800 s

### O que o conserto FECHOU, e é real (§ os cinco verdes)

Refeitos com o meu instrumento, pela fronteira das actions, contra o Postgres:

```
[R4]  falha crua no download já cobrado → cobranças=1 · linha=ASSINADA/tx-1
      · carimbo depois da falha=DE PÉ · EDIÇÃO=recusada ✅
[R4c] `signature.timeout` (301 do fornecedor) → carimbo=DE PÉ · EDIÇÃO=recusada ✅
[R4e] falha da NOSSA gravação (`putObject` do assinado) → chamadas=subir>assinar>baixar
      · linha=BAIXADA/tx-1 · carimbo=DE PÉ · icpSignedAt=null · EDIÇÃO=recusada ✅
[R4d] ÂNCORA OPOSTA — falha ANTES da cobrança → cobranças=0 · carimbo=null
      · EDIÇÃO=aceita ✅
[R4b] a sequência inteira → edição=recusada · 2ª ok=true · cobranças TOTAIS=1
      · icpSignedAt=PREENCHIDO · registro == assinado ✅
```

As duas metades do `AC-4.2.3` reescrito estão de pé **no instante t≈0**, e o
`[R4e]` importa em separado: é a origem em que **nenhum erro de fornecedor
participa** — só a nossa escrita morre — e ela segura igual. O eixo está certo:
o `catch` não toca na variável, e o fato sobe por `aoCobrar`.

### 🔴 E o que ele NÃO fechou: a dimensão TEMPO

O carimbo da entry expira aos 600 s. A **assinatura paga não expira nunca**, e o
`pdfKey` da entry é grudento — `signature.ts:1000` só gera PDF quando `pdfKey`
é nulo, e **nada em `apps/web` limpa esse campo**:

```
$ grep -rn "pdfKey" apps/web --include=*.ts --include=*.tsx | grep -v test | grep -v signedPdfKey
  → 1 escrita, em signature.ts:1015, e só quando o campo está nulo
```

Então, passados os 10 minutos, a sequência do N4 completa inteira:

```
[B1] aos 0 s a edição era recusada? true (âncora)
     · aos 601 s edição=ACEITA · 2ª action.ok=true · cobranças TOTAIS=1
     · icpSignedAt=PREENCHIDO · signedPdfKey=PREENCHIDO · pdfKey reaproveitado? true
[B1-COMPARA] registro="texto CORRIGIDO pelo médico" · assinado="texto ORIGINAL"
× 🔴 passados os 600 s a assinatura paga POUSA atestando o texto anterior
```

**A âncora está na primeira linha**: aos 0 s o conserto está de pé. O que muda
é só o relógio.

### A LARGURA da faixa, medida — e ela tem teto

Não deixei isto como "para sempre", que foi o meu erro no `[B2]`. Envelhecendo
os **dois** relógios (o carimbo e o `signedAt` dos 30 min), com uma assinatura
PAGA de pé:

```
[B3] 300s=recusada · 599s=recusada · 601s=ACEITA · 900s=ACEITA · 1500s=ACEITA
     · 1799s=ACEITA · 1801s=recusada · 3600s=recusada · 86400s=recusada
[B3] LARGURA da exposição: de 601s a 1799s
[B5] aos 40 min → edição=recusada · motivo="A janela de edição encerrou. A correção entra como adendo."
```

**A faixa é de 601 s a 1799 s — 20 minutos.** O piso é o conserto do N4; o teto é
o `EDIT_WINDOW_MS` dos 30 min, que já existia. Ou seja: **o conserto removeu
600 s de uma janela de 1800 s.** Um terço.

E dentro da faixa o desfecho é o mesmo do N4, com a trilha provando a
divergência:

```
[B4] 2ª ok=true · cobranças TOTAIS=1 · icpSignedAt=PREENCHIDO
     · registro="texto CORRIGIDO pelo médico" · assinatura atesta="texto ORIGINAL"
     AC-4.2.6 · contentHash no AuditLog = c9efeba550489e…   ← o hash do PDF VELHO
     sourceSha256 na linha             = c9efeba550489e…   ← o mesmo
     entry.contentHash AGORA           = 2a10caa2a05a4f…   ← outro
```

### Por que isto é 🔴 e não 🟡

1. **O `AC-4.2.3` que o próprio lote reescreveu diz o contrário, ao pé da
   letra**: *"depois de ele voltar, nenhuma falha destrava e a edição continua
   recusada **até o ICP pousar**"*. Metade do criterion é verdade (nenhuma falha
   destrava); a outra metade é falsa aos 601 s, com o ICP sem ter pousado.
2. **É a MESMA doença do N2, com sujeitos novos.** O N2 eram duas travas com
   tetos diferentes (120 × 600). Aqui o carimbo da entry tem teto e a **retomada
   paga não tem nenhum** — dois relógios que respondem à mesma pergunta e
   discordam a partir do minuto 10.
3. **É exatamente quando o médico volta.** A frase que ele lê é *"Aguarde alguns
   instantes e confira nesta tela se ele já consta como assinado"*. Ele aguarda,
   volta no minuto 11, lê **não assinado**, corrige e reassina. O produto
   instrui o gesto que abre a janela.
4. **Não há segunda cobrança** (`cobranças TOTAIS=1`) — então nada financeiro
   jamais sinaliza. O único sintoma é um registro clínico assinado que diverge
   do prontuário, e ele é irreversível.

⚠️ **A porta nova NÃO é a causa disto.** Aos 601 s o carimbo está vencido e
`tomarTravaDaAssinatura` **toma** a trava normalmente — o
`temAssinaturaPagaPendente` nem é consultado. O buraco é a expiração + o
`pdfKey` grudento, e ele é o resíduo do N4, não um efeito do conserto.

### O que a suíte do repositório cobre — e o que não

Desta vez **não há trava invertida** (foi o agravante da 3ª rodada, e o lote o
corrigiu). O caso novo `assinatura-trava-da-corrida.test.ts:821` — *"a assinatura
paga NÃO pousa atestando um texto que mudou depois dela"* — é bom e mede o
desfecho, não a forma. Mas ele roda **a sequência sem envelhecer nada**: prova a
faixa 0–600 s e nada mais. E o caso `:1009` (*"volta a ser aceita quando o
carimbo passa do teto"*) monta a bancada **sem linha paga**, então não afirma o
defeito — é âncora legítima. O domínio varrido é o de **classes de erro**;
**ninguém varre o TEMPO com uma cobrança de pé.**

---

## 4. 🟢 A porta nova (`temAssinaturaPagaPendente`) — confirmo o coder

Era o item que o pedido mandou desmentir ou confirmar. **Confirmo: ela está
limpa nos três eixos que consegui atacar.**

```
[C1] ÂNCORA — carimbo vivo e NENHUMA cobrança → segunda aba=recusada (item_recusado)
     · cobranças=0                                    ← a porta não abriu geral
[C2] DUAS abas retomando EM PARALELO (Promise.all, depois de uma cobrança que
     morreu no download):
     aba1.ok=true · aba2.ok=true · COBRANÇAS TOTAIS=1 · downloads=3 · linhas=1
     · [BAIXADA/tx-1] · signedPdfKey=signed/<tenant>/prontuario/<entry>.pdf
     · icpSignedAt=2026-08-29T23:53:06.975Z
[C3] retomada pela porta com carimbo ALHEIO de pé → ok=true
     · carimbo alheio preservado? true               ← conserto do F3 intacto
```

- **Sem segunda cobrança**: 1 cobrança, 1 linha, um `transactionId` só. A
  retomada pura não disputa a trava do ato cobrado, e as duas abas convergem.
- **Mesmo `signedPdfKey`**: a chave é determinística por entry, então a segunda
  gravação sobrescreve a primeira com os mesmos bytes. Idempotente **porque o
  conteúdo é o mesmo**, não por trava.
- **Não apaga carimbo alheio**: quem passa pela porta segue sem carimbo próprio,
  e o `finally` é condicional ao `agora` desta execução.

⚠️ **Resíduo cosmético que não vale 🟡 sozinho**: depois de uma recuperação
bem-sucedida **pela porta**, o carimbo do processo morto continua na entry até
vencer (`[C2] carimbo no fim` não é nulo). Como `icpSignedAt` já está gravado,
quem recusa a edição passa a ser o ICP e não o carimbo — sem consequência
medida. Registro para não ser descoberto como surpresa.

---

## 5. 🟢 O M15 fechou

A propriedade é sobre a LINHA, e as **duas** origens do pagamento foram
exercitadas pela action contra o Postgres:

```
[M15] cobrou-nesta-execução  → ASSINADA/tx-1
      retomada-pura-que-falha → ASSINADA/tx-1 · 2ª ok=false · cobranças TOTAIS=1
[M15-ÂNCORA] falha-antes-da-cobrança → ERRO/null
```

Nenhuma linha com `transactionId` ficou em `ERRO`, **inclusive na retomada pura
que falha de novo** — que era a metade descoberta. E a âncora oposta prova que a
bancada sabe produzir `ERRO`: sem ela isto passaria por vácuo.

---

## 6. Os 🟡 de sempre, e o custo dos 10 minutos

### 🟡 F5 — mantido, inalterado

```
[F5] linha=BAIXADA · entry.icpSignedAt=null · entry.signedPdfKey=null
     · RESUMO DO LOTE: assinados=1 falharam=0 naoTentados=0
× 🔴 o resumo conta como ASSINADO um prontuário sem assinatura nenhuma na entry
```

Idêntico à 3ª rodada, medido pela action `lerResumoDoLote`. Segue 🟡 pelo mesmo
motivo (não gasta dinheiro novo) e com a mesma ressalva: no estado do deadline
ninguém retenta, porque a tela do lote diz que está pronto.

### 🟡 F6 · S4 — mantido, inalterado

```
$ grep -n "comDeadline\|AbortSignal\|AbortController\|signal:" \
    apps/web/lib/actions/signature.ts apps/web/lib/signature-attempt.ts \
    apps/web/lib/signature.ts packages/core/src/adapters/certillion-signature.ts
apps/web/lib/actions/signature.ts:782:function comDeadline<T>(promessa, aoEstourar?)
apps/web/lib/actions/signature.ts:1032:    … = await comDeadline(   ← só signProntuario
(nenhum AbortSignal / AbortController em lugar nenhum)
```

O `comDeadline` ganhou o `aoEstourar` (parte do conserto do N4) mas continua com
**um** call-site. O caminho do DOCUMENTO segue sem teto nosso; o abort segue
recusado pelo dono com razão registrada.

### 🟡 F7 — mantido, inalterado

`signature-panel.tsx` não foi tocado por este lote (último commit no arquivo é
`5149bc0`, de antes). A trava dos botões individuais continua
`disabled={loteEmCurso}` + `loading={busy === …}` (`:900-901`): estado de React,
janela do mesmo tick aberta. A metade cara segue fechada pela trava do ato
cobrado.

### 🟡 O custo dos 10 min — mudou pela METADE

Resposta direta à pergunta 5 do pedido. **Mudou só para quem já pagou.**

| situação | edição | assinatura |
|---|---|---|
| **cobrança ACONTECEU** (download morreu) | recusada por 600 s | 🟢 **liberada na hora** pela porta |
| **cobrança NÃO aconteceu** (processo morreu antes) | recusada por 600 s | 🔴 **recusada por 600 s** |

```
[CUSTO] edição:     1s=recusada · 300s=recusada · 599s=recusada · 601s=ACEITA
        assinatura: 1s=item_recusado · 300s=item_recusado · 599s=item_recusado
        (cobranças=0 em toda a varredura)
```

O `temAssinaturaPagaPendente` abriu o caminho de recuperação **exatamente onde
ele era necessário** — e não abriu onde não havia o que recuperar, que é o
desenho certo. Mas o caso "morreu antes de cobrar" continua com a entry
**ineditável e inassinável por 10 minutos**, sem gesto de destrave, e com as duas
frases falsas (*"está sendo assinado agora"* sobre um processo morto). Isso é a
**B468**, já aberta e com dono; nada aqui a fecha.

---

## Achados propostos para o `BUGS.md`

⚠️ Proposta minha; quem abre ID é a triagem.

| # | sev | uma linha |
|---|---|---|
| **N5** | 🔴 | o PDF do prontuário que vai à assinatura ICP-Brasil é **byte a byte o PDF vazio**: `splitClinical` embrulha o conteúdo (`entry.content = { content: … }`) e `renderProntuarioPdf` lê `input.content[key]` → `undefined` em toda seção. Pré-existente (`79b5f13` + `3752754`); é o sprint 4 que o torna real e pago. Cinco suítes tocam o PDF: três dublam, duas o alimentam com a forma CRUA que a action não usa |
| **N4-residual** | 🔴 | a faixa **601 s–1799 s** continua aberta: o carimbo da entry expira, o `pdfKey` é grudento e a retomada paga não expira nunca — o médico corrige e a assinatura paga pousa atestando a versão anterior, sem segunda cobrança. Contradiz o `AC-4.2.3` reescrito (*"até o ICP pousar"*) |
| N2-custo | 🟡 | inalterado para o caso sem cobrança (B468 já aberta) |
| F5 · F6/N1 · F7 | 🟡 | inalterados (B465 · B466 · B469 já abertas) |

## Atualizações de SPEC / doc que este gate propõe

1. **Criterion novo, sobre o ARTEFATO e não sobre a trava** — *"o PDF que vai ao
   provedor contém o texto do prontuário: renderizado com o conteúdo da entry, o
   resultado difere do PDF vazio."* Nenhum dos 9 criteria da 4.2 cobre o
   conteúdo do que é assinado; todos cobram travas, cobrança e trilha.
2. **Trava para o N5 no lugar certo**: a asserção tem de nascer da entrada REAL
   da action (ou de um teste de contrato entre `readEntry` e
   `renderProntuarioPdf`), nunca de uma fixture montada à mão — as duas suítes
   que chamam o renderizador de verdade já provam que a fixture concorda com a
   crença de quem a escreveu.
3. **Estender o `AC-4.2.3` à dimensão TEMPO**: hoje o domínio varrido é o de
   classes de erro, com o relógio parado em t≈0. A propriedade precisa ser
   varrida também em **idades do carimbo com uma linha paga de pé**.
4. **Decidir o que expira junto com o carimbo** (é decisão de dono, não minha):
   ou a edição passa a perguntar `temAssinaturaPagaPendente` — o fato **já
   existe**, tipado, e o código o usa para ABRIR a porta da assinatura sem nunca
   usá-lo para FECHAR a edição —, ou a **gravação** de `icpSignedAt` passa a
   conferir que o `sourceSha256` ainda corresponde ao conteúdo da entry e recusa
   pousar quando não corresponde. A segunda não precisa de relógio nenhum.
5. **Corrigir o cast `as StructuredProntuario`** em `signature.ts`: ele é o que
   faz o `tsc` calar sobre uma forma que o dado não tem.
6. **Regra permanente candidata ao `AGENTS.md`** — *dublê de renderizador e
   fixture montada à mão provam a função, nunca a FIAÇÃO. Onde um artefato sai
   do produto para o mundo (PDF assinado, e-mail, webhook), pelo menos uma trava
   compara o que a ACTION produz com uma referência, não o que o teste monta.*
   Lastro: N5, e as cinco suítes que não o viam.

---

## Sobre o que este gate NÃO afirma

- **Não rodei `lint`, `check-types` nem `build`** — foram medidos por quem abriu
  a rodada (todos exit 0) e não são escopo deste gate.
- **Não abri o PDF num leitor** nem passei validador de ICP-Brasil: o N5 está
  medido por comparação de bytes contra o PDF vazio do mesmo renderizador.
- **Não observei o provedor real** falhando no download — é premissa declarada
  do N4 desde a 3ª rodada.
- **Não medi o `AC-4.2.1`** (homologação com validador externo): é `:manual` e
  está travado pela D78. ⚠️ **E o N5 muda o peso desse passo humano**: é ele que
  teria pego isto, e ele é o único que ninguém pode rodar.
- **Não medi carga (k6)** — sem PRD de produto não há pico com lastro.
- **Não reproduzi a explosão do `pnpm test --force`** (B471).
- **Não consertei nada, não toquei em `progress`**, e não escrevi nenhum arquivo
  fora de `docs/gates/`.

---

## Como reproduzir

⛔ As sondas moram **fora** do repositório, em `…/scratchpad/g4c/`
(`vitest.gate.config.ts`, `stub-next-cache.ts`, `r4-conserto.probe.ts`,
`r4-janela.probe.ts`, `r4-pdf2.probe.ts`, `r4-pdfe2e.probe.ts`).

```bash
export DATABASE_URL="<a do zyma_app, packages/db/.env>"   # ⛔ nunca a DIRECT_URL
export RUN_DB_TESTS=1

# baseline (em série — B379)
pnpm --filter web test                       # 140/140 arquivos · 1 skipped · exit 0
pnpm --filter @repo/core test                # 973 · exit 0
pnpm --filter @repo/contracts test           # 611 · exit 0
pnpm --filter @repo/db test                  # 263 · exit 0

# as travas do sprint, ISOLADAS
cd apps/web
npx vitest run test/assinatura-concorrencia.db.test.ts      # 23/23
npx vitest run test/assinatura-trava-da-corrida.db.test.ts  #  7/7
npx vitest run test/assinatura-resumo-do-lote.db.test.ts    #  9/9
npx vitest run test/assinatura-tetos-das-travas.test.ts \
                test/assinatura-trava-da-corrida.test.ts    # 42/42

# as sondas deste gate (actions REAIS + Postgres REAL)
npx vitest run --config <scratchpad>/g4c/vitest.gate.config.ts r4-conserto
#   → 11 passam · 3 vermelhos (B1 · B2* · F5)   *B2 é erro de instrumento MEU, ver §0
npx vitest run --config <scratchpad>/g4c/vitest.gate.config.ts r4-janela
#   → 2 passam (B3 B5) · 1 vermelho de ASSERÇÃO (B4)
npx vitest run --config <scratchpad>/g4c/vitest.gate.config.ts r4-pdf2     # o renderizador isolado
npx vitest run --config <scratchpad>/g4c/vitest.gate.config.ts r4-pdfe2e   # ponta a ponta pela action
```

**Determinismo**: `r4-conserto` foi executado **três** vezes e devolveu os mesmos
3 vermelhos, nas mesmas asserções, com as mesmas mensagens; `r4-janela` e
`r4-pdfe2e`, **três** vezes cada, idem. ⚠️ Os números absolutos de bytes do
`r4-pdfe2e` variam ±1 entre rodadas (o `approvedAt` é `new Date()`); o que é
estável — e é a asserção — é a **igualdade** `enviado == vazio` e a desigualdade
`com texto > vazio`.

### Estado da árvore ao fim

```
$ git status --porcelain
?? docs/gates/icp-certillion-4-testar-sistema-falhas-r4.md
$ git rev-parse HEAD
5096c720b94079f110e74d49d4b1b7e0de5d583d
```

Nenhum arquivo do repositório foi criado, alterado ou removido fora de
`docs/gates/`. As organizações de fixture das sondas foram apagadas do banco de
dev.
