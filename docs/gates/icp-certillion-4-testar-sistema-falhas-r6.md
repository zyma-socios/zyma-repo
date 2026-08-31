# 🟢 VEREDITO: APROVADO — gate `testar-sistema:falhas`, sprint 4 da `SPEC-ICP-CERTILLION` (6ª rodada, FINAL)

> Rodado em **30/08/2026** · alvo **`a4e8b1e`** (`feat/icp-s4-assinar-de-verdade`),
> árvore limpa no início e no fim · modo **full** · agente `qa-tester`.
>
> **6ª RODADA — a do veredito.** As cinco anteriores reprovaram, cada uma por
> achado novo; a r5 fechou com N6/N7/N8. Este relatório **refaz as três medições
> com instrumento meu**, responde as quatro perguntas do pedido e não reaproveita
> número nenhum das rodadas anteriores.
>
> ⛔ **Rodada SÓ DE LEITURA.** Nenhum stash/checkout/mutação/kill. Todas as
> sondas moram fora do repositório (`…/scratchpad/g6/`) e carregam os módulos
> REAIS de `apps/web` por alias — ponteiro, nunca cópia. O único arquivo escrito
> na árvore é este. `progress` intocado.

## O resumo em uma tabela

| # | pergunta do pedido | veredito | evidência |
|---|---|---|---|
| **N6/B473** | o render é determinístico? (dois renders REAIS separados no tempo) | 🟢 **fechado** | `[A1]` SHA idêntico com 1,23 s de parede · `[A2-real]` T1→T2→T1 = **2 cobranças, nunca 3** |
| **N7/B474** | a trilha do órfão nomeia o texto CERTO, lados DIFERENTES? | 🟢 **fechado** | `[S4-1]` `[S4-2]` — texto, SHA, `transactionId` e `tentativaId`, tudo casado |
| **N8/B475 + D84** | duas assinaturas pagas distintas em chaves distintas? | 🟢 **fechado** (defesa em profundidade) | `[S6-2]` chaves distintas, a primeira INTACTA · `[S6-1]` a retomada converge |
| **Pergunta 2** | formato novo quebra a ida-e-volta antes de quebrar a trilha? | 🟢 sim, com uma nuance declarada (§4) | `[S4-4]` 3 formatos alheios → `null`, nunca lixo |
| **Pergunta 3** | `estes-bytes` sem os bytes devolve nulo? | 🟢 sim — id nunca inventado | `[S4-3]` `sourceSha256/signatureId/tentativaId` = `null` com a busca larga DISPONÍVEL |
| **Pergunta 4** | sobrou porta aberta? | 🟡 **uma, estreita e de fronteira** (§6): linha paga PRÉ-determinismo + `pdfKey` deslocada recobra o mesmo texto UMA vez. População em produção: **zero** (D60/A6) | `[S6-2]` 1 cobrança nova · `[S6-3]` com `pdfKey` intacta, **0** |
| **Pergunta 5** | os 🟡 permanentes mudaram de severidade? | 🟢 não — B465 (F5), B466 (F6/S4), B468, B469 (F7) e o órfão-resolvido-na-trilha, todos como estavam | `[A5-F5]` `[A5-resumo]` + greps §7 |

**Vermelho de asserção: 0 · vermelho de explosão: 0 · sondas: 13/13 passam.**
**UM erro de instrumento meu** morreu antes de virar veredito e está declarado
no §0 — mantendo a série: seis rodadas, seis declarações.

---

## 0. O instrumento, antes do código

### A árvore e o alvo

```
$ git rev-parse HEAD
a4e8b1e4a980d8e61bc24d53631bcdba22ac098c
$ git status --short
?? docs/gates/icp-certillion-4-verificar-seguranca-full-r3.md   ← de OUTRO gate, em paralelo; não é meu
```

### ☠️ O erro de instrumento desta rodada, declarado

**Fixei `entry.signedAt` num literal de DOIS DIAS atrás** ("pela estabilidade da
estampa entre processos") — e a janela de 30 min do `prontuarioLock` fechou:
`editEntryWithinWindow` recusava TODO passo 0 com *"A janela de edição
encerrou"* e **onze casos morreram no cenário, não no alvo**. Um veredito lido
dali diria qualquer coisa sobre um produto que nem foi exercitado. ✅ O
determinismo só precisa de estampa constante DENTRO do cenário (o objeto da
entry persiste na bancada); `signedAt` voltou a ser "1 min atrás", como na r5.

### ☠️ E o erro que NÃO aconteceu porque foi procurado: o dublê da r5 mentiria no HEAD

O aviso do pedido ("confira os SEUS dublês") acertou o alvo. O dublê de
`signatureAttempt.findFirst` da bancada r5 devolvia `{ id }` fixo e ignorava
`where.sourceSha256`, `orderBy` e `select`. No HEAD, `assinaturaPagaPendente`
seleciona `transactionId`/`sourceSha256`/`status` — com o dublê velho o
`transactionId` sairia `undefined`, a trilha gravaria `signatureId: null` e eu
declararia um **🔴 falso no N7, fabricado pelo meu instrumento**. A bancada r6
foi reconstruída: o dublê honra o `where` inteiro (inclusive `transactionId:
{not: null}` e a igualdade de `sourceSha256`), a ordem `updatedAt desc` (com
`updatedAt` mantido monotônico de verdade) e a projeção do `select`.

### O que mais mudou na bancada r6

- **`renderReal: true`** não mocka `@/lib/pdf`: quem roda é o renderizador de
  PRODUÇÃO (pdf-lib), com relógio de parede real. O dublê impuro da r5
  (`relogioAnda`) continua disponível como **controle** — ver `[A2-controle]`.
- Storage continua um Map chave→bytes que serve **o que foi gravado naquela
  chave**; `downloadDocument` devolve bytes **por assinatura** (nunca constante).

### Papel, banco e baseline

Nenhuma sonda tocou banco real: bancada de dublê, `environment: node`.
`RUN_DB_TESTS` não foi ligado; `DATABASE_URL` não foi lida por sonda nenhuma;
nenhuma credencial (`zyma_app` ou outra) apareceu em medição nenhuma.

| trava | comando | resultado | exit |
|---|---|---|---|
| suíte web | `pnpm --filter web test` | **130 arquivos passam · 11 skipped · 2081 testes passam · 104 skipped (2185)** | **0** |
| lint | `pnpm lint` | 7/7 (⚠️ FULL TURBO — cache legítimo, árvore idêntica à medição do pedido) | **0** |
| tipos | `pnpm check-types` | 8/8 (7 do cache, 1 executado) | **0** |
| sondas r6 | `vitest run --config …/g6/vitest.sonda.mts --root …/g6` | **5 arquivos · 13/13 passam** | **0** |

---

## 1. 🟢 N6 fechou — medido com o renderizador REAL, duas vezes

### `[A1]` — dois renders reais, 1,23 s de parede, entrada literal idêntica

```
[A1] shaA = 98e514121eb1115ebf9a088e066b8395cf37558f87736bb239067f4442e9a31e
[A1] shaB = 98e514121eb1115ebf9a088e066b8395cf37558f87736bb239067f4442e9a31e
[A1] bytesA = 1563 bytesB = 1563 | parede entre renders ~ 1232 ms          ✓
```

A sonda exige `dt > 1100 ms` antes de comparar — sem cruzar um segundo de
parede o caso não mede nada (o defeito da r5 tinha granularidade de 1 s).

**Anti-tautologia `[A1b]`** — a mesma sonda discrimina: conteúdo diferente ⇒
SHA diferente (`1e9e6ac1f915`), e **estampa diferente ⇒ SHA diferente**
(`370ec253e6f4`, `approvedAt` +1 s). A segunda metade prova que a estampa
REALMENTE chega aos bytes e é o `approvedAt` que a fixa — o "iguais" do caso 1
não é a sonda comparando a própria fixture.

### `[A2-real]` — o cenário que reprovou a r5, ponta a ponta, sem dublê de render

Corrige → reassina → desfaz → assina, com `@/lib/pdf` REAL e 1,2 s de parede
antes do re-render de T. Âncoras do cenário: o hash volta MESMO ao de T
(produzido pelo produto, nunca literal meu) e a `pdfKey` está deslocada.

```
[A2-real] ok= true | COBRANCAS= 2 renders= 3 LINHAS= 2
[A2-real] sha por linha= ["1a8bae32e0","22d18b737e"]
[A2-real] entry.signatureId= tx-1 | signedPdfKey= signed/org_1/prontuario/entry_1-300e40c2…-tx-1.pdf
```

**2 cobranças por 2 textos — e a terceira execução RETOMA `tx-1`**, a
assinatura original de T, que pousa. O T1→T2→T1 cai no mesmo `sourceSha256`,
como o coder afirmou. A medição dele está **confirmada por instrumento
independente**.

### `[A2-controle]` — a cena ainda enxergaria a 3ª cobrança

```
[A2-controle] ok= true | COBRANCAS= 3 LINHAS= 3
```

A MESMA cena com o dublê impuro (a propriedade do renderizador velho) mede
**3**. O verde do caso real não é cegueira do cenário: se o determinismo
regredir, esta cena fica vermelha.

---

## 2. 🟢 N7 fechou — a trilha nomeia o texto certo, e a assinatura certa

### `[S4-1]` — a origem que estava errada (`texto_mudou_antes_de_assinar`)

```
[S4-1] LINHA = {
 "textoAtestado": "300e40c2fc1634c7…",   ← o texto que a assinatura PAGA cobre (hash de T, do produto)
 "textoAgora":    "62eb1d41e64bfe6f…",   ← o texto atual (hash de T')
 "pdfKey": "documents/org_1/prontuario/entry_1-300e40c2…pdf",
 "sourceSha256": "7c2707099776…",         ← == sha256 dos bytes GUARDADOS na pdfKey (conferido)
 "signatureId": "tx-1", "tentativaId": "att_1", "statusDaTentativa": "ASSINADA"
}
```

Na r5 os dois lados saíam **iguais** e nenhum era o texto atestado. Agora:
lados **diferentes** (asserção explícita), `textoAtestado` == hash de T
extraído da chave, `sourceSha256` == SHA dos bytes que o storage da cena
realmente guarda naquela chave, e `signatureId`/`tentativaId` casam com a linha
paga daqueles bytes. **Cada campo conferido contra a FONTE, não contra
`toBeDefined()`** — a lição da B432/D68 aplicada.

### `[S4-2]` — a origem de primeira mão (`texto_mudou_antes_de_pousar`)

```
[S4-2] textoAtestado= 300e40c2… | textoAgora= HASH-MUDOU-EM-VOO | signatureId= tx-1
       signedPdfKey= signed/org_1/prontuario/entry_1-300e40c2…-tx-1.pdf   ← o artefato ESTÁ lá (conferido no storage)
       entry.signingStartedAt= null                                        ← a trava liberada (r5 [S5], reconferido)
```

E `[A2-real]` mostra a mesma propriedade na cena com renderizador real: a órfã
de T' sai nomeada com `textoAtestado` = hash de T', `signatureId` = `tx-2`.

🔵 **Observação, sem efeito no veredito**: nesta origem o campo `pdfKey` da
linha sai `null` (o snapshot da entry é anterior ao render desta execução). O
episódio segue reconstruível — `textoAtestado` determina a chave por construção
e `signedPdfKey`/`sourceSha256` estão na linha. Na mesma família: o comentário
do call-site chama `sourceSha256` de "SHA dos bytes **assinados**" — é o SHA
dos bytes de ORIGEM (o valor gravado está certo; a palavra, não).

---

## 3. 🟢 Pergunta 3 — a união discriminada não inventa identificador

### `[S4-3]` — `estes-bytes` sem os bytes

Cenário idêntico ao `[S4-1]`, com UMA sabotagem: o storage perde os bytes
atestados antes da segunda assinatura. A busca larga (`qualquer-conteudo`)
ACHARIA `tx-1` — e é exatamente o que não pode acontecer.

```
[S4-3] textoAtestado= 300e40c2… | textoAgora= 62eb1d41…      ← o que dá para saber, dito
       sourceSha256= null | signatureId= null | tentativaId= null   ← o que não dá, NULO
```

A linha existe, os dois hashes (o coração do registro) estão lá, e **nenhum
identificador foi adivinhado**. ⚠️ O sobrevivente declarado pelo coder
(`estes-bytes` → `qualquer-conteudo` indistinguíveis pelo caminho do produto
quando os bytes EXISTEM) continua declarado — estruturalmente as duas buscas
concordam em todo cenário alcançável hoje; o irmão da propriedade (*sem bytes,
nada se inventa*) é o que está guardado, por esta sonda.

---

## 4. 🟢 Pergunta 2 — a ida-e-volta da chave quebra ANTES de a trilha mentir

### `[S4-4]` — três formatos alheios alimentados pela bancada

| chave em `entry.pdfKey` | `textoAtestado` | `signatureId` |
|---|---|---|
| formato ANTIGO `…/entry_1.pdf`, **com** os bytes pagos no storage | `null` | **`tx-velho`** — casado pelo SHA dos bytes (D84: chave antiga segue servível) |
| formato NOVO hipotético `…/v2/entry_1-<hash>.pdf` | `null` | `null` |
| hash VAZIO `…/entry_1-.pdf` | `null` | `null` |

Nenhum pedaço de chave vira "hash de texto" na trilha: o inverso **falha
fechado**. E a assinatura do texto ATUAL completa normalmente nas três
variantes (a trilha nunca bloqueia o produto).

**Sobre mudar o formato NA FONTE** (que esta rodada não pode fazer — só
leitura): o par é exercitado nos dois sentidos pelo MESMO cenário de produto —
a chave que a execução 1 constrói é a que a execução 2 lê (`[S4-1]`). Mudança
unilateral em qualquer lado desalinha construção×leitura e reprova as asserções
de igualdade (`textoAtestado == hash produzido pelo produto`) — a minha e a da
suíte do coder (`assinatura-trava-da-corrida.test.ts:2211`). **A nuance,
declarada**: um formato novo que PRESERVE o prefixo e acrescente sufixo
(`…-<hash>-v2.pdf`) não cai no `null` — o inverso devolveria `<hash>-v2` — e
quem o pega é a asserção de igualdade, não o fail-closed. A trava existe; ela é
de igualdade, não de forma.

---

## 5. 🟢 N8 fechou — chaves distintas, artefato intacto, retomada convergente

### `[S6-2]` — duas assinaturas pagas distintas do MESMO texto

Linha paga PRÉ-determinismo semeada (`tx-velho`, SHA que nenhum render novo
reproduz) com o artefato na chave do formato antigo; `pdfKey` deslocada
(T1→T2→T1). A assinatura nova percorre o produto inteiro:

```
[S6-2] chaves assinadas = [
  "signed/org_1/prontuario/entry_1-300e40c2….pdf",          ← a velha, bytes "tx-velho" INTACTOS (byte a byte)
  "signed/org_1/prontuario/entry_1-300e40c2…-tx-1.pdf"      ← a nova, bytes "tx-1"
]
```

Na r5, a segunda assinatura do mesmo texto APAGAVA a primeira. Agora são duas
chaves, e a primeira não perde um byte. `encodeURIComponent` é bijetivo — dois
`transaction_id` distintos não colidem por construção (inspecionado; o dublê
não exercita id com caractere especial).

### `[S6-1]` — o rewrite PERMITIDO é só o da mesma assinatura

Órfã em pleno voo (`tx-1`), médico desfaz, assina de novo → a retomada baixa a
MESMA transação e reescreve a MESMA chave com os MESMOS bytes:

```
[S6-1] ok= true | COBRANCAS= 1 | signatureId= tx-1
[S6-1] chaves assinadas no fim = ["…entry_1-300e40c2…-tx-1.pdf"]   ← UMA, byte a byte igual à da órfã
```

Uma cobrança, uma chave, convergência — exatamente o que o docblock da chave
promete separar (assinaturas DISTINTAS) e permitir (gravações repetidas da
mesma).

---

## 6. 🟡 Pergunta 4 — a porta que sobra é de FRONTEIRA, e está medida

O caminho `T1→T2→T1` com linhas ANTIGAS (pré-determinismo), pedido por nome:

| cenário (linha antiga paga, SHA do render velho) | cobranças novas | evidência |
|---|---|---|
| `entry.pdfKey` **intacta**, apontando os bytes velhos | **0** — a retomada casa pelo SHA dos bytes GUARDADOS e pousa `tx-velho` | `[S6-3]` `signatureId= tx-velho`, `signedPdfKey= …-tx-velho.pdf` |
| `entry.pdfKey` **deslocada** (o T1→T2→T1 atravessando o deploy) | **1** — o re-render determinístico produz SHA que nenhuma linha velha tem; linha nova, cobrança nova | `[S6-2]` `COBRANCAS NOVAS= 1 · LINHAS= 2` |

**Por que 🟡 e não 🔴**: a população exposta é *linha de tentativa PAGA criada
antes do commit `ab547a1` com o pouso pendente E o texto revisitado depois* — e
em produção essa população é **ZERO**: a assinatura ICP real está atrás do
bloqueio A6 (D60), o sprint 4 nunca foi deployado, não existe cobrança real
pré-determinismo. O custo é limitado a ambientes de dev, a UMA cobrança por
(alvo × linha velha), o artefato velho não é tocado (§5) e a trilha do episódio
sai honesta (`signatureId: null` quando os bytes deslocados não têm dono). Não
há o que consertar no código — há o que **saber no deploy**: se algum ambiente
com linhas pagas pré-`ab547a1` for promovido, essas linhas não são retomáveis
após revisita de texto. Recomendo UMA linha na D84 registrando isso (dono:
`docs-writer`/PM — fora do meu escopo de gate).

Varri o resto dos consertos atrás de porta nova: o gate do órfão com snapshot
concorrente degrada para "linha não escrita + log" (correto — a prova
financeira está na 4.1); a edição na janela não toca `signedAt`, então a
estampa não muda entre renders da mesma versão (conferido no fonte e coberto
pelo `[A2-real]`, que edita duas vezes no meio); nenhum consumidor reconstrói
`signedKey` (grep: só `chaveDoProntuarioAssinado` e o fluxo de Document usam o
prefixo `signed/`; share/export/documents leem a coluna). **Nada novo.**

---

## 7. O que este VERDE NÃO afirma — com todas as letras

O 🟢 deste gate cobre N6, N7, N8 e as quatro perguntas do pedido. Ele **não**
afirma que os itens abaixo estão bem — eles continuam abertos, com ID e dono,
e não bloqueiam pela régua do sprint:

| 🟡 | ID | estado medido NESTA rodada |
|---|---|---|
| F5 — `BAIXADA` antes de o PDF assinado estar guardado | **B465** | inalterado — `[A5-F5] status= BAIXADA · chaves assinadas no storage= []`, com a metade cara protegida (1 cobrança, `tx-1` na linha) |
| resumo do lote conta a órfã recusada como assinado | **B465** (a instância da r5) | inalterado — `[A5-resumo] {"assinados":1,"falharam":0,"naoTentados":0}` sobre `ok= false` |
| F6/S4 — `comDeadline` com um call-site; zero `AbortSignal` no caminho da assinatura | **B466** (⏸️ A6) | inalterado — grep: declaração `:873`, único uso `:1420`, nenhum `AbortSignal` em `signature.ts`/`signature-attempt.ts`/adapter Certillion |
| trava de 10 min sem gesto de destrave ("morreu antes de cobrar") | **B468** | inalterado — `TRAVA_DO_ATO_COBRADO_MS = 10 * 60_000`, nenhum escritor novo de `signingStartedAt` |
| F7 — botões individuais com trava de estado de React | **B469** | inalterado — `signature-panel.tsx` sem NENHUM commit em `985a5b6..a4e8b1e` |
| órfã que depois POUSA fica na trilha sem linha que a resolva | (r5 §5) | inalterado — `[A2-real]` audits: `signature_orphaned` de `tx-1` fica de pé e `tx-1` pousa em seguida; nenhuma action `*_resolved` existe (grep) |
| a fronteira da migração (§6) | novo nesta rodada | 🟡 declarado acima — população zero em produção |

E dois 🔵 cosméticos anotados no §2 (o `pdfKey` nulo da origem 2; a palavra
"bytes assinados" no comentário do `sourceSha256`).

## 8. Veredito de arquitetura — 3 faixas

**Confortável.** Este lote não adicionou I/O ao caminho quente: o render
determinístico custa as mesmas ~dezenas de ms (2 renders reais + asserções em
1,24 s **incluindo** 1,2 s de sleep — `[A1]`); a única ida nova ao storage
(`reconstruirOAtestado`) mora no caminho RARO do órfão, falha isolada (o
`catch` degrada para `null`) e não segura a assinatura. Nenhum gatilho de
escala novo apareceu; a volumetria da assinatura segue a do sprint (lote ≤ 8
alvos por consulta, teto no schema). Nada a planejar além do que a B466 (A6) já
segura.

## 9. Inventário das sondas

`…/scratchpad/g6/` · `vitest run --config g6/vitest.sonda.mts --root g6` a
partir de `apps/web` · **13/13 · exit 0** (saída completa em `g6/saida-r6.txt`).

| arquivo | o que mede | resultado |
|---|---|---|
| `a1-render-real.sonda.ts` | render REAL determinístico + anti-tautologia | 🟢 2/2 |
| `a2-desfaz-real.sonda.ts` | T1→T2→T1 com render real (2 cobranças) + controle impuro (3) | 🟢 2/2 |
| `a3-orfa.sonda.ts` | as duas origens da trilha · `estes-bytes` sem bytes · formatos alheios | 🟢 4/4 |
| `a4-artefatos.sonda.ts` | N8 (chaves distintas, artefato intacto) · convergência · fronteira | 🟢 3/3 |
| `a5-f5-resumo.sonda.ts` | os 🟡 permanentes, fotografados (verde = inalterado) | 🟢 2/2 |

Nenhuma sonda toca banco, rede ou produção. Nenhum arquivo do repositório foi
modificado — só este.

---

## Entreguei

- Veredito 🟢 do gate `testar-sistema:falhas` r6 — este arquivo; prova: `vitest run --config …/g6/vitest.sonda.mts --root …/g6` → 13/13, exit 0.
- Re-medição independente de N6 (render real, 1,23 s de parede — `[A1]`, `[A2-real]`), N7 (`[S4-1]`, `[S4-2]`), N8 (`[S6-1]`, `[S6-2]`).
- Resposta medida às perguntas 2 (`[S4-4]`), 3 (`[S4-3]`) e 4 (`[S6-2]`/`[S6-3]`).
- Fotografia dos 🟡 permanentes (B465/B466/B468/B469) confirmando severidade inalterada — `[A5-*]` + greps do §7.
- Baseline independente do alvo: suíte web 130 arquivos/2081 testes verdes (exit 0), lint 0, check-types 0.

## Decisões que tomei sozinho

- **Reconstruí a bancada (g6) em vez de reaproveitar a da r5** — o dublê de `findFirst` da r5 produziria um 🔴 falso no N7 sob a superfície nova. Palpite: minha reconstrução é fiel ao contrato Prisma usado pelo HEAD. Se estiver errado, o N7 estaria aprovado por dublê meu — mitigado porque `[S4-1]` confere cada campo contra a FONTE do valor (bytes do storage, linha da 4.1), não contra o dublê.
- **Classifiquei a fronteira da migração (§6) como 🟡 e não 🔴**, pelo dado: população de linhas pagas pré-determinismo em produção é zero (D60/A6; sprint nunca deployado). Se esse palpite estiver errado (existir ambiente promovível com cobrança real pré-`ab547a1`), o item vira 🔴 de deploy e a D84 precisa de plano de reconciliação antes do go-live.
- **Não abri bug novo para os dois 🔵 cosméticos** (§2) — custo de triagem maior que o valor. Se o time discordar, os dois cabem numa linha da B474.
- **Rodei a pergunta 5 como fotografia verde** (asserto o comportamento defeituoso conhecido): se um 🟡 for consertado, a sonda fica vermelha e avisa que a severidade mudou. É deliberado e está escrito no cabeçalho da sonda.

## Preciso que você faça

- Nada que bloqueie o veredito. Dois encaminhamentos: (1) levar este relatório ao `evaluator` como o `falhas` verde da rodada final; (2) decidir se a nota de fronteira do §6 entra como linha na D84 (recomendo que sim — é conhecimento de deploy, não de código).
