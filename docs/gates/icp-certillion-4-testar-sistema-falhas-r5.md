# Gate `testar-sistema:falhas` — sprint 4 da `SPEC-ICP-CERTILLION` (5ª rodada)

> Rodado em **29–30/08/2026** · alvo **`985a5b6`** (`feat/icp-s4-assinar-de-verdade`)
> · modo **full** · agente `qa-tester`.
>
> **5ª RODADA.** A 1ª reprovou com quatro 🔴; a 2ª com o N2; a 3ª com o N4 e o
> N4b; a 4ª com o N5 e o N4-residual. Este relatório **refaz as medições do
> zero** e não reaproveita número nenhum das anteriores.
>
> ⛔ **Rodada SÓ DE LEITURA.** Nenhum `git stash`, `git checkout`, mutação de
> fonte ou `taskkill`. Todas as sondas moram **fora do repositório**
> (`…/scratchpad/g5/`) e carregam os módulos REAIS de `apps/web` por alias —
> ponteiro, nunca cópia. O único arquivo escrito na árvore é este.

## 🔴 VEREDITO: REPROVADO

**O N5 e o N4-residual fecharam, e fecharam bem.** A fronteira achatada é um
conserto de classe (o compilador passou a ser a trava), a gravação condicional
ao `contentHash` fecha a janela atômica sem inventar um terceiro relógio, e a
liberação da trava no caminho do órfão — a pergunta 4 do pedido — **está
correta**: a F3 não ressuscita.

O bloqueio são **três vermelhos, e os três são do lote novo**. Os três moram na
metade que o conserto CRIOU: a assinatura órfã. O coder declarou o custo de
`cobranças = 2` em vez de escondê-lo, e isso está certo — mas o preço medido não
é 2, o registro que deveria tornar o órfão recuperável **afirma o texto errado**,
e o artefato pago que ele promete preservar **é sobrescrito**.

| # | achado | veredito |
|---|---|---|
| **N6** | 🔴 **a MESMA versão do prontuário pode ser cobrada duas vezes** — a âncora da idempotência é o SHA de bytes que dependem do RELÓGIO, não só do texto | 🔴 **novo** · medido: **3 cobranças** onde o custo honesto é 2 |
| **N7** | 🔴 **a linha `prontuario.signature_orphaned` da origem MAIS COMUM nomeia o texto errado** — `textoAtestado` traz o texto NOVO, e `textoAgora` é idêntico a ele | 🔴 **novo** · a linha existe, e o que ela diz é falso |
| **N8** | 🔴 **o PDF assinado do órfão É sobrescrito** — a `signedKey` é endereçada pelo TEXTO, e duas assinaturas pagas distintas do mesmo texto colidem na mesma chave | 🔴 **novo** · contradiz o comentário do próprio código e a invariante 6 |
| N5 (o PDF vazio) | a fronteira é `StructuredProntuario`, o `as` está num ponto só, e a trava afirma sobre os bytes que o PROVEDOR recebeu | 🟢 **fechado** — `[N5a]` `[N5b]` |
| N4-residual (eixo) | a assinatura paga não pousa sobre texto que mudou; a trava do órfão é liberada e a âncora oposta segura | 🟢 **fechado** — `[S4-2]` `[S5]` `[S5-âncora]` |
| **Pergunta 4** — a F3 ressuscitou? | **NÃO.** O palpite do coder é falso (a órfã É retomada), mas o dano não existe: quem impede o pouso errado é a cláusula `contentHash`, que não tem relógio | 🟢 **limpo** — `[S4-3]` |
| **F5** | `BAIXADA` antes do PDF guardado | 🟡 **PIOROU** — o caminho do órfão criou uma instância nova e determinística |
| **órfão falso na trilha** | a órfã que depois POUSA deixa a linha `signature_orphaned` de pé, sem nada que a resolva | 🟡 **novo** |
| F6 · S4 | `comDeadline` com **um** call-site; zero `AbortSignal` | 🟡 **mantido, inalterado** |
| F7 | botões individuais com trava de estado de React | 🟡 **mantido, inalterado** |
| N2-custo (10 min) | mudou de novo, e **a favor** | 🟢 ver §7 |

**Vermelho de ASSERÇÃO: 7 · vermelho de EXPLOSÃO: 0.** Todos chegaram à asserção
e leram a propriedade falsa. **QUATRO erros de INSTRUMENTO meus** morreram antes
de virar veredito, e estão declarados abaixo — um deles teria produzido um 🔴
inteiramente falso.

---

## 0. O instrumento, antes do código

### A árvore e o alvo

```
$ git rev-parse HEAD
985a5b6286388b8e8ddd2d6de12cfbbab0275d57
$ git status --short
(vazio, no início e no fim)
```

### ☠️ Os QUATRO erros de instrumento desta rodada, declarados

1. **A fixture do `contentHash` era a minha crença, não a fórmula.** A primeira
   montagem do caso "o médico corrige e desfaz" nascia com
   `contentHash: "HASH-T"` — um literal escrito por mim. Ao desfazer,
   `editEntryWithinWindow` recalcula pela fórmula real
   (`sha256(JSON.stringify(parsed.data))`) e o hash **nunca voltava ao literal**.
   O caso media **3 cobranças por um motivo que não existe em produção**. Era um
   🔴 perfeito e falso. ✅ Refeito em `s3-desfaz.sonda.ts`, onde o hash do texto
   original é **produzido pelo produto** (uma edição na janela) e o caso ganhou
   uma âncora que o mata se o texto não voltar de verdade.
2. **Sobrescrevi o carimbo para reabrir a edição — e o destrave compara por
   VALOR.** Para envelhecer a trava eu escrevia `entry.signingStartedAt = <24 h
   atrás>`. Isso troca o valor do carimbo, e o conserto do F3 (`where:
   { signingStartedAt: carimbo }`) então não casa: o destrave virava no-op **por
   causa da minha sonda**, e eu leria "a trava ficou de pé" sobre um produto que
   a solta. ✅ `s5-trava.sonda.ts` envelhece **o relógio** (`vi.setSystemTime`),
   não o carimbo.
3. **O mock de `next/cache` não pegava.** `vi.doMock("next/cache", …)` numa
   bancada que mora **fora** de `apps/web` resolve o especificador a partir do
   arquivo que chama o mock — id diferente do que a action importa. Sintoma:
   `Invariant: static generation store missing in revalidatePath`, cinco casos
   vermelhos, nenhum deles achado. ✅ Virou alias no config da sonda.
4. **Dois dublês faltando (`signatureAttempt.findMany`) e um contrato lido
   errado** (`{ itens }` onde `ResumoDoLoteSchema` pede `{ alvos }`): o resumo
   do lote voltava `undefined` e eu quase o registrei como "o resumo não
   responde".

⚠️ Nos quatro casos o sintoma foi vermelho **do alvo**. O nº 1 é a minha classe
dominante e é a mesma do `MEMORY` desta casa: *fixture escrita a partir da
crença, não do produto*.

### ⚠️ O DUBLÊ QUE A BANCADA DO CODER USA APAGA A PERGUNTA DO DINHEIRO

Esta é a diferença entre o instrumento dele e o meu, e é dela que sai o N6.

`assinatura-trava-da-corrida.test.ts:605` conserta um defeito real (o dublê era
uma **constante**) trocando-o por uma **função pura do texto**:

```ts
renderProntuarioPdf: async ({ contentHash }) => {
  mundo.bytesDoPdf = bytesDoPdfDoTexto(contentHash);
  return mundo.bytesDoPdf;
},
```

O docblock justifica: *"dois textos diferentes produzem PDFs diferentes"*. Isso é
verdade. Mas o dublê afirma também a **volta** — *dois textos IGUAIS produzem
PDFs IGUAIS* —, e é essa metade que o renderizador de verdade **nega**.

### `[S1]` · `[S1b]` — o renderizador do prontuário NÃO é determinístico

```
$ vitest run --config …/g5/vitest.sonda.mts --root …/g5 s1
[S1] shaA = b2704d82a427cff4f5ff2d5c372f29793eced50c935676af38e0774a49270a92
[S1] shaB = 0d9ecee33e9aa2c7d62b41f0f41e99381db328360b654b308ec12503dcb453f4
[S1] bytesA = 1555 bytesB = 1555
[S1] primeiro byte diferente = 1066
× renderizador NAO deterministico
exit 1
```

A entrada é a MESMA (`content`, `sections`, `contentHash`, `approvedAt` — tudo
literal). A causa, isolada:

```
$ vitest run … s1b
[S1b] colados iguais?  true
[S1b] separados iguais? false
[S1b] A CreationDate=2026-08-30T01:57:57.000Z ModDate=…:58.000Z producer=pdf-lib
[S1b] B CreationDate=2026-08-30T01:57:57.000Z ModDate=…:58.000Z producer=pdf-lib
[S1b] C CreationDate=2026-08-30T01:57:58.000Z ModDate=…:58.000Z producer=pdf-lib
exit 0
```

`PDFDocument.create()` estampa `/CreationDate` e `/ModDate` com `new Date()`
(granularidade de 1 s), e `renderProntuarioPdf` não os fixa — não há
`setCreationDate`/`setModificationDate` em `apps/web/lib/pdf.ts`.

**`renderProntuarioPdf` é função de (texto, relógio de parede).** A minha bancada
usa um dublê com essa mesma propriedade, e um interruptor (`relogioAnda`) que o
congela — é o interruptor que produz a discriminação do N6.

### Papel, banco e baseline

Nenhuma sonda tocou o banco: a bancada é de dublê, `environment: node`.
`RUN_DB_TESTS` **não** foi ligado; `DATABASE_URL` não foi lida por sonda nenhuma;
a `DIRECT_URL` do `neondb_owner` não apareceu em medição nenhuma.

| trava | comando | resultado | exit |
|---|---|---|---|
| suíte web | `pnpm --filter web test` | **130 arquivos passam · 11 skipped · 2071 testes passam · 104 skipped** | **0** |
| lint | `pnpm lint` | 7/7 · inclui `✓ acesso a dado clínico: nenhuma leitura fora de lib/clinical-access.ts` | **0** |
| tipos | `pnpm check-types` | 8/8 | **0** |

Bate com o que me foi entregue. ⚠️ `lint` e `check-types` vieram **do cache do
turbo** (`FULL TURBO`, 73 ms) — a árvore não mudou desde a medição do pedido,
então o cache é legítimo, mas o número é dele, não meu.

---

## 1. `[N5a]` `[N5b]` — o N5 fechou, e a prova é de classe 🟢

A fronteira mudou de forma, e o tipo diz isso (`lib/clinical-access.ts:193`):

```ts
export type ClinicalEntry = EntryMetadata & { content: StructuredProntuario | null };
```

O `as` sobrou num ponto só (`splitEntry`, `:245`), documentado. Em
`signature.ts:1159` a passagem ao renderizador é conferida pelo compilador.

A trava nova (`test/pdf-assinado-carrega-o-prontuario.test.ts`) afirma sobre **os
bytes que o provedor recebeu** — ela captura o `pdf` dentro de
`uploadDocument` (`:320`) e varre os 13 campos derivados de `DEFAULT_TEMPLATES`
/ `CANONICAL_FIELDS` (`:66`, `:374`), com âncora anti-vácuo negativa (`:408`) e
uma trava de que o modelo cobre o vocabulário canônico inteiro (`:383`).

**Nada a acrescentar. É um conserto bom, e a trava mede a propriedade certa.**

---

## 2. 🔴 N6 — a MESMA versão do prontuário pode ser cobrada DUAS vezes

### A propriedade que quebra

`SignatureAttempt` é endereçada por `(tenant, alvo, sourceSha256)`, e
`sourceSha256 = sha256(bytes do PDF)`. O docblock do módulo afirma:

> *"Conteúdo diferente é OUTRA tentativa, e deve ser."*

Está certo. O que ninguém escreveu é a **volta**, e é dela que a idempotência
depende: *conteúdo IGUAL tem de ser a MESMA tentativa*. Com um renderizador que
carimba o relógio, **isso é falso**: o mesmo prontuário, renderizado em dois
segundos diferentes, abre **duas linhas** e **cobra duas vezes**.

Hoje uma única peça segura isso: o reaproveitamento do objeto guardado em
`entry.pdfKey` (`signature.ts:1130`). É um cache de **uma posição só** — um PDF
por entry. Basta o texto da entry visitar outro valor e voltar.

### A medição, e a discriminação

Sequência inteiramente normal: assina → o download morre (o caso que a 4.1
existe para tratar) → o médico corrige → reassina → o download morre → **ele
desfaz a correção** → assina.

```
$ vitest run … s3-desfaz
[S3-anda] sha por linha= ["7c27070997","c6ecbb78ba","dbd453b0c2"]
[S3-anda] audits= ["entry.edited_in_window","entry.edited_in_window",
   "prontuario.signing_timeout","prontuario.signature_orphaned",
   "entry.edited_in_window","prontuario.signing_timeout",
   "prontuario.signature_orphaned","prontuario.signed"]
× cobrou por um texto que ja tinha assinatura paga: expected 3 to be 2

[S3-congelado] sha por linha= ["72fe98bd10","853ae4f5f0"]
✓ relogio CONGELADO (dublê puro, como a bancada do coder): 2

Test Files 1 failed (1) · Tests 1 failed | 1 passed (2)
exit 1
```

**A única diferença entre os dois casos é o relógio do renderizador.** Com o
dublê puro (o da bancada do coder): 2 linhas, 2 cobranças. Com o dublê que tem
a propriedade do renderizador real: **3 linhas, 3 cobranças**.

O texto final é, byte a byte, o mesmo texto da primeira assinatura paga — e o
caso tem âncora que o prova antes de contar dinheiro:

```ts
expect(b.mundo.entry.contentHash, "o hash nao voltou: o cenario nem aconteceu").toBe(hashDeT);
```

### As âncoras que dão peso a isso

```
$ vitest run … s2
[A1] ok= true cobrancas= 1 renders= 1                     ✓
[A2] apos a 2a: ok= true cobrancas= 1 renders= 1 linhas= 1 ✓
[C1] cobrancas= 2 renders= 2 linhas= 2                     ✓
exit 0
```

`A2` é a âncora do instrumento: com o mesmo dublê impuro, a **retomada pura**
continua custando **1 cobrança** e **1 render** — o reaproveitamento pela
`pdfKey` funciona. Se `A2` medisse 2, o vermelho do N6 seria a minha bancada
medindo a si mesma. `C1` reproduz o custo que o coder declarou (2), e reproduz
igual.

### O que o usuário perde

Uma assinatura **ICP-Brasil real, paga da franquia do médico (D58), sem
sandbox (R2), irreversível** — por um documento que já tinha uma. E a primeira,
que ficou órfã, some junto (ver N8). A promessa da 4.1 é literalmente *"o passo
que gasta crédito acontece uma vez só por (alvo × conteúdo)"*; aqui o mesmo
conteúdo produziu três.

### ⚠️ O que este achado NÃO é

Não é o custo declarado pelo coder. `cobranças = 2` para *"o médico editou depois
de uma assinatura paga"* está certo e é honesto — são dois documentos. O N6 é a
**terceira** cobrança, por um documento que não é novo.

---

## 3. 🔴 N7 — a linha do órfão nomeia o texto ERRADO

`registrarAssinaturaOrfa` diz, no docblock, para que existe:

> *"`textoAtestado` × `textoAgora` — os dois lados da divergência, que é o motivo
> da recusa e a única forma de reconstruir o episódio."*

Ela é chamada de **dois** lugares, e num deles o `hashDoTexto` que ela grava não
é o texto que a assinatura órfã atesta — é o texto de AGORA. `signature.ts:1149`:

```ts
if (entry.pdfKey) await registrarAssinaturaOrfa("texto_mudou_antes_de_assinar");
```

Nessa chamada, `hashDoTexto` (`:855`) é o `contentHash` **do texto novo**. A
assinatura órfã atesta o texto ANTERIOR, cujo único traço é o hash embutido
*dentro da string* de `entry.pdfKey`.

```
$ vitest run … s4-orfa
[S4-1] hash de T  = 300e40c2fc1634c7
[S4-1] hash de T' = 62eb1d41e64bfe6f
[S4-1] LINHA DA TRILHA = {
 "entryId": "entry_1",
 "motivo": "texto_mudou_antes_de_assinar",
 "provider": "BIRDID",
 "textoAtestado": "62eb1d41e64bfe6fb81a984a2ac57990de19d35640aa663e9c1fb97f8b3815d7",
 "textoAgora":    "62eb1d41e64bfe6fb81a984a2ac57990de19d35640aa663e9c1fb97f8b3815d7",
 "pdfKey": "documents/org_1/prontuario/entry_1-300e40c2fc…dc8019fc.pdf"
}
× o texto que a assinatura orfa ATESTA: expected '62eb1d…' to be '300e40…'
```

**Os dois lados da divergência são o MESMO valor**, e nenhum dos dois é o texto
atestado. A linha que existe para registrar uma divergência registra que não há
divergência.

E ela não aponta para a assinatura:

```
[S4-1b] a linha cita o transactionId da orfa? false
[S4-1b] a linha cita algum signatureId/signedPdfKey? false false
× a trilha nao aponta para a assinatura paga
```

### O contraste que prova que isto é defeito, não desenho

A **outra** origem, no mesmo arquivo, está certa e é rica:

```
[S4-2] LINHA DA TRILHA = {
 "motivo": "texto_mudou_antes_de_pousar",
 "textoAtestado": "300e40c2fc1634c7…",   ← o texto que a assinatura ATESTA
 "textoAgora":    "fa84a3ca9e100844…",   ← o que o registro tem agora
 "signatureId": "tx-1",
 "contentHash": "7c2707099776…",          ← o SHA dos bytes assinados
 "signedPdfKey": "signed/org_1/prontuario/entry_1-300e40c2fc…pdf"
}
✓
```

A origem **pobre e falsa** é justamente a que o próprio código chama de *"o
caminho MAIS COMUM do órfão"* (`signature.ts:1136`).

### Por que seis gates não pegaram

Pela mesma razão do N5 e do achado `papel-nao-pode-AFIRMAR-a-assinatura`: a
trava confere que o campo **EXISTE**, não que ele é **VERDADE**.
`assinatura-trava-da-corrida.test.ts:1057-1059` afirma só `toBeDefined()` e o
`motivo`. As asserções sobre `textoAtestado`/`textoAgora` (`:1140-1141`) estão no
caso da **outra** origem — a que está certa.

---

## 4. 🔴 N8 — o artefato pago do órfão É sobrescrito

`signature.ts:1252` afirma, em tantas palavras:

> *"o PDF assinado está no storage, em `signedKey` — chave endereçada pelo hash
> do texto que ele atesta, então ele nunca se confunde com a assinatura da versão
> corrente e **nada o sobrescreve**"*

A chave é endereçada pelo **TEXTO**, não pela assinatura:

```ts
const signedKey = `signed/${ctx.tenantId}/prontuario/${entry.id}-${hashDoTexto}.pdf`;
await storage.putObject({ key: signedKey, contentType: "application/pdf" }, signedPdf);
```

Duas assinaturas pagas **diferentes** do **mesmo** texto caem na mesma chave — e
o `putObject` acontece antes de qualquer verificação. O N6 produz exatamente esse
par.

```
$ vitest run … s6-artefato
[S6] apos a #1: cobrancas= 1 | assinado de T = %PDF		tx-1
[S6] apos a #3: ok= true | COBRANCAS= 3 | linhas= 3
[S6] assinado de T AGORA = %PDF		tx-3
[S6] o artefato do orfao sobreviveu? false
× o PDF assinado do orfao foi SOBRESCRITO pela assinatura seguinte do mesmo texto:
  expected '%PDF\t\ttx-3' to be '%PDF\t\ttx-1'
exit 1
```

⚠️ Para medir isto o dublê de `downloadDocument` teve de devolver bytes **por
assinatura** em vez de uma constante — uma constante afirma que toda assinatura
produz o mesmo artefato, e com ela a pergunta *"o artefato do órfão sobreviveu?"*
não pode nem ser feita.

**O que isso viola**: a invariante 6 (*o PDF assinado não se reescreve*), a
invariante 4 (*não se apaga*) e a D56 (*não tem backfill*). E derruba a resposta
à pergunta 2 do pedido: **o órfão não é recuperável de verdade**. O
`transactionId` na linha da 4.1 continua de pé (isso é verdade e foi confirmado),
mas os bytes que ele nomeia já não estão lá.

---

## 5. 🟢 Pergunta 4 — a liberação da trava no caminho do órfão NÃO é a F3

O coder liberou com o palpite de que *"nenhuma execução futura a retoma (os bytes
do texto novo têm outro SHA, logo outra linha de tentativa)"*.

**O palpite é falso — e medi que é falso.** Se o texto voltar, o PDF guardado em
`entry.pdfKey` é reaproveitado, o SHA é o mesmo, e a órfã **é retomada de graça e
pousa**:

```
$ vitest run … s4-orfa
[S4-3] apos o orfao: carimbo= null | cobrancas= 1 | linhas= 1
[S4-3] apos o desfaz + assinar: ok= true | COBRANCAS= 1 | linhas= 1
       | icpSignedAt= 2026-08-30T02:06:…
✓ origem 2 - a trava e LIBERADA, e a assinatura orfa AINDA POUSA se o texto voltar
```

**E isso não é a F3, porque o palpite não é o que sustenta a segurança.** Quem
impede o pouso errado é a cláusula `contentHash` do `updateMany` — atômica, sem
relógio, e válida para sempre. Aquela assinatura só pode pousar sobre o texto que
ela atesta, hoje ou daqui a um mês. Liberar a entry não abre nada.

A medição da liberação, sem tocar no carimbo (envelhecendo **o relógio**, não o
valor — ver erro de instrumento nº 2):

```
$ vitest run … s5-trava
[S5] ok= false | cobrancas= 1
[S5] icpSignedAt= null
[S5] CARIMBO DEPOIS = null                      ← liberou
[S5] audits= ["entry.edited_in_window","entry.edited_in_window",
              "prontuario.signature_orphaned"]
✓ o carimbo desta execucao E liberado quando a assinatura paga nao pousa

[S5-ancora] carimbo depois = 2026-…  | cobrancas= 1
✓ ANCORA - no caminho em que a assinatura paga AINDA pode pousar, a trava FICA
exit 0
```

A âncora oposta é o que dá sentido ao caso: no desfecho em que a assinatura paga
**pode** pousar, o carimbo **não** é solto. O eixo do N4 continua fechado.

### 🟡 Mas o órfão FALSO fica na trilha

O `[S4-3]` termina com `prontuario.signature_orphaned` gravado para uma
assinatura que **pousou**, e nada marca a linha como resolvida. O docblock do
próprio `registrarAssinaturaOrfa` diz por que isso importa: *"Órfão de mentira na
trilha gasta a atenção que o órfão de verdade vai precisar."* 🟡 — não gasta
dinheiro, mas envenena o único sinal que o N6/N8 vão exigir que alguém leia.

---

## 6. Os 🟡 de sempre

### 🟡 F5 — **PIOROU**, e a piora é deste lote

O estado antigo continua lá:

```
$ vitest run … s7-f5
[S7] status da linha = BAIXADA | transactionId = tx-1
[S7] chaves no storage = ["documents/org_1/prontuario/entry_1-HASH-T.pdf"]
[S7] carimbo da entry depois = 2026-08-30T02:07:42.210Z     ← segura, correto (N4)
× a linha diz BAIXADA e o PDF assinado nao esta guardado em lugar nenhum
```

O que é **novo**: o caminho do órfão é um caso em que o download COMPLETA (logo a
linha vira `BAIXADA`) e o pouso é **recusado de propósito**. O produto passa a se
contradizer na mesma tela, no mesmo segundo:

```
$ vitest run … s8-resumo
[S8] a action devolveu ok= false
[S8] frase ao medico = "O prontuário foi corrigido enquanto esta assinatura estava
     sendo emitida, então ela não foi aplicada … Confira o texto e assine novamente."
[S8] status da linha da 4.1 = BAIXADA
[S8] entry.icpSignedAt = null | entry.signedPdfKey = null
[S8] RESUMO DO LOTE = {"assinados":1,"falharam":0,"naoTentados":0}
× o resumo conta como ASSINADO um prontuario que a action acabou de recusar
```

O docblock de `lerResumoDoLote` (`:523`) afirma: *"`BAIXADA` → assinado E
guardado. É o único que conta como assinado."* As duas metades da frase são
falsas — não está guardado (F5 antigo) e, agora, nem foi aplicado.

Segue 🟡 (não gasta dinheiro novo), mas **não é mais "inalterado"**: ganhou uma
instância determinística e alcançável que antes não existia.

### 🟡 F6 · S4 — mantido, inalterado

```
$ grep -n "comDeadline\|AbortSignal\|AbortController" \
    apps/web/lib/actions/signature.ts apps/web/lib/signature-attempt.ts \
    packages/core/src/adapters/*.ts
apps/web/lib/actions/signature.ts:781:function comDeadline<T>(…)
apps/web/lib/actions/signature.ts:1186:  … = await comDeadline(   ← único call-site
packages/core/src/adapters/gemini-assistant.ts:229: signal: AbortSignal.timeout(…)
packages/core/src/adapters/gemini-llm.ts:333:       signal: AbortSignal.timeout(…)
```

Um call-site só, e ele é o `signProntuario`. O caminho do DOCUMENTO segue sem
teto do nosso lado. Nenhum `AbortSignal` no caminho da assinatura — os dois que
existem são dos adapters do Gemini. Inalterado.

### 🟡 F7 — mantido, inalterado

`components/scribe/signature-panel.tsx` não foi tocado por este lote. Os botões
individuais seguem `disabled={loteEmCurso}` + `loading={busy === …}` (`:900-901`)
— estado de React, janela do mesmo tick aberta. A metade cara continua fechada
pela trava do ato cobrado, em `assinarComRetomada`.

---

## 7. 🟢 O custo dos 10 minutos — mudou de novo, e a favor

Resposta direta à última pergunta do pedido.

| situação | edição | assinatura |
|---|---|---|
| cobrança ACONTECEU, assinatura em voo | recusada por 600 s | 🟢 liberada na hora pela porta do `temAssinaturaPagaPendente` |
| **cobrança ACONTECEU e a assinatura NÃO pousou (órfão)** | 🟢 **liberada na hora** | 🟢 **liberada na hora** — `[S5]` `CARIMBO DEPOIS = null` |
| cobrança NÃO aconteceu (processo morreu antes) | recusada por 600 s | 🔴 recusada por 600 s |

A linha do meio é nova e é do lote do N4-residual: o desfecho em que a assinatura
paga foi recusada **encerra o episódio**, e a entry volta a ser editável e
assinável imediatamente. É o desenho certo — o `pousou === 0` é uma conclusão,
não uma incerteza.

O caso *"morreu antes de cobrar"* continua com a entry ineditável e inassinável
por 10 minutos, sem gesto de destrave, com a frase *"está sendo assinado agora"*
sobre um processo morto. É a **B468**, já aberta e com dono; nada aqui a fecha.

---

## 8. O que fecha esta rodada

| # | o que precisa acontecer |
|---|---|
| **N6** | A âncora da idempotência não pode depender do relógio. As duas saídas com o mesmo efeito: (a) fixar `CreationDate`/`ModDate` em `renderProntuarioPdf` a partir de um instante do DOMÍNIO (o `approvedAt`, que já entra no PDF) — o render vira função só do texto e o `sourceSha256` volta a endereçar o documento; ou (b) trocar a âncora da `SignatureAttempt` do SHA dos bytes para o `contentHash` do texto, que já é a identidade que todo o resto do conserto usa. ⚠️ Qualquer que seja, a trava tem de rodar **com um dublê que não seja função pura do texto** — com o dublê atual o caso passa por construção, e foi por isso que ele chegou até aqui. |
| **N7** | O `textoAtestado` da origem `texto_mudou_antes_de_assinar` tem de ser o hash que a assinatura órfã ATESTA (ele está disponível: é o hash embutido em `entry.pdfKey`), e a linha precisa do `transactionId`/`signatureId` daquela assinatura — sem eles ela não permite achar o que se perdeu. A trava tem de afirmar que os dois lados são **DIFERENTES**, nas DUAS origens. |
| **N8** | A `signedKey` precisa de um componente que distinga duas assinaturas do mesmo texto (o `transactionId` é o candidato óbvio, e já é o que a linha da 4.1 guarda), **ou** o `putObject` precisa recusar sobrescrever. Hoje o comentário afirma uma propriedade que o código não tem. |
| 🟡 F5 | `BAIXADA` deveria significar *baixado E guardado*: mover a escrita para depois do `putObject` do assinado, ou parar de contá-la como assinado no resumo do lote. |
| 🟡 órfão falso | uma órfã que depois pousa precisa de uma linha que a resolva, senão a trilha ensina a ignorar o sinal. |

---

## 9. Inventário das sondas

Todas fora do repositório, em
`…/424ab58e-…/scratchpad/g5/`, rodadas com
`vitest run --config g5/vitest.sonda.mts --root g5` a partir de `apps/web`.

| arquivo | o que mede | resultado |
|---|---|---|
| `s1-pdf-determinismo.sonda.ts` | `renderProntuarioPdf` é determinístico? | 🔴 não |
| `s1b-causa.sonda.ts` | a causa (relógio do pdf-lib) | 🟢 isolada |
| `s2-cobranca.sonda.ts` | âncoras A1/A2 + o custo declarado C1 | 🟢 3/3 |
| `s3-desfaz.sonda.ts` | corrigir e desfazer, com e sem relógio | 🔴 3 vs 2 |
| `s4-orfa.sonda.ts` | as duas origens da trilha + a retomada da órfã | 🔴 2/4 |
| `s5-trava.sonda.ts` | a liberação no caminho do órfão + âncora oposta | 🟢 2/2 |
| `s6-artefato.sonda.ts` | o artefato pago do órfão sobrevive? | 🔴 não |
| `s7-f5.sonda.ts` | F5 | 🔴 mantido |
| `s8-resumo.sonda.ts` | F5 no caminho novo do órfão | 🔴 novo |

```
$ vitest run --config …/g5/vitest.sonda.mts --root …/g5
Test Files  6 failed | 3 passed (9)
     Tests  7 failed | 9 passed (16)
exit 1
```

**9 passam (as âncoras) · 7 falham (os achados).** Nenhuma sonda toca banco,
rede ou produção. Nenhum arquivo do repositório foi modificado — só este.
