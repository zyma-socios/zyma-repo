# Sprints 8 e 10 · `testar-sistema:falhas`

| | |
|---|---|
| **Data** | 2026-08-13 — **2ª emissão** (a 1ª, 🔴, está reproduzida na íntegra no fim deste arquivo) |
| **Dono do gate** | `qa-tester` |
| **Veredito** | 🟡 **aprovado com ressalva** — o que reprovou na 1ª emissão foi consertado e **provado por execução**; o que sobra do sprint 10 (B116/B117) é 🟡 aberto com o dono ciente, sem o agravante que o tornava bloqueante |
| **Escopo** | Sprint 8 — suspensão (8.3) · Sprint 10 — linha do tempo (10.1 e 10.2). **Só cenário de FALHA** |
| **Árvore** | `dev`, avaliado em `b73897a` + as alterações não commitadas do gate `conserta-design-ruim` |
| **Novos achados** | **B124 🟡 · B125 🔵 · B126 🔵 · B127 🔵** |

---

## Por que existe uma 2ª emissão

A 1ª emissão ficou 🔴. Depois dela houve uma rodada de correção que o `BUGS.md`
descreveu como **treze achados fechados** — e um deles, o **B100**, nunca havia
sido tocado. Foi derrubado por um evaluator que reproduziu **por render**, não
lendo o commit.

Por isso esta passada não confiou em documento nenhum. **Cada "corrigido" foi
conferido no código de hoje e, onde havia teste, provado rodando.** Onde o
documento e a execução discordaram, a execução venceu — e a discordância virou
achado (é a origem do B124).

---

## 1. Os "corrigidos" — conferidos no código, provados por execução

Todos passaram. Nenhum B100 desta vez.

| Bug | Onde está o conserto, hoje | Como foi PROVADO |
|---|---|---|
| **B78** | `stripe-admin.ts:1150` e `:1200` — `subscriptions.retrieve` DEPOIS do update, exigindo `pause_collection.behavior === "void"` na pausa e ausência de `pause_collection` na retomada | `suspensao-acoes`: *"suspender PAUSA com behavior void — nunca keep_as_draft"*, *"reativar RETOMA com string vazia — nunca null"* |
| **B82 / B93 / B112** | `stripe-admin.ts:1282-1300` — `status: "all"` + filtro nosso por `STATUS_QUE_COBRAM` = `{active, trialing, past_due, unpaid}` | O bloco antes chamado *ACHADO S8-D* agora se chama **"S8-D fechado"** e seus testes rodam como `it` COMUM: *"a cobrança viva do inadimplente é encontrada"*, *"`canceled` NÃO é encontrada"*. Mais `suspensao-acoes`: *"assinatura em `past_due` conta como cobrando — e é pausada"* |
| **B83a** | `suspension.ts:257-266` — `tenant.suspension_partial` com `etapa`, `kind` e `cobrancaPausada: "indeterminado"`, só nos `kind` em que a dúvida existe | *"grava `tenant.suspension_partial` com etapa `stripe` e pausa indeterminada"* · *"recusa por PERMISSÃO não gera linha de dúvida"* |
| **B85** | `business-data-access.ts:2756-2785` — `findFirst` da linha ABERTA, CAS pelo `id` dela, devolve `stripeSubIdPausado` | Os dois `it.fails` viraram `it` comuns e o bloco foi renomeado para *B85 fechado* |
| **B89** | `stripe-admin.ts:149` — `resource_missing` ⇒ `not_found`, e o ramo `clienteInexistente` deixa a suspensão seguir | *"cliente INEXISTENTE no Stripe não derruba a suspensão"* e o par *"mas erro de REDE ao procurar o cliente derruba — aí não sabemos"* |
| **B90 / B101** | `business-data-access.ts:3005-3126` — cursor composto `(ocorridoEm, id)`, corte frouxo (`lte`) no banco e corte fino em memória contra o par; `temMais` passou a olhar também se a fonte voltou CHEIA | *"S10-A fechado"* em `timeline-paginacao-sabotagem`: *"a página 2 TRAZ o segundo gêmeo — ele não evapora mais"* **e** *"e NÃO repete"* — os dois lados, que é o que impede trocar perda por duplicata |
| **B91** | O evento nasce na ORIGEM, em CAS sobre o valor antigo | `subscription-events-escrita-local` inteira mudou de lado: *"o webhook chega DEPOIS da escrita local e NÃO duplica"* + *"mas quando a origem NÃO gravou, o webhook é quem registra"*. 7 verdes; antes era vermelha |
| **B94** | `suspension.ts:178-188` — `viva.varias` ⇒ **409**, banco intocado, Sentry avisado | *"duas assinaturas COBRANDO recusam a suspensão, e nada é alterado"* |
| **B113** | `suspension.ts:137`, `:229`, `:264` — `idTentado` na linha de dúvida E no Sentry | Bloco **"S8-E fechado"**, como `it` comum: *"a dúvida nomeia a assinatura que a operação de fato tocou"*, *"o Sentry também recebe o id certo"* |

### O B90 foi conferido no ROUND-TRIP, não só na escrita

Era o candidato natural a um segundo B100: consertar metade. Não é o caso.
`timeline.tsx:425` emite `?ate=<iso>|<id>` e `getClientTimeline`
(`lib/actions/clients.ts:386-390`) faz `rawAte.split("|")` e **só aceita o
cursor se as DUAS partes existirem**. Link antigo com data sozinha cai na
primeira página em vez de derrubar a tela — degradação declarada no código.

---

## 2. Os que continuam abertos — os `it.fails` ainda reprovam pelo motivo certo

Esta era a pergunta com armadilha: um `it.fails` passa se o teste falhar **por
qualquer motivo**, inclusive um erro incidental do dublê. Um bug corrigido sem
ninguém atualizar o teste também some assim.

Método: cópia do arquivo com `sed 's/it\.fails(/it(/g'`, execução, leitura da
mensagem de cada reprovação.

| Achado | Mensagem observada | Bate com a asserção pretendida? |
|---|---|---|
| **B114** (S8-F) | `expected 1 to be greater than 1` — `subscriptions.retrieve` chamado **uma** vez, sem o backoff | ✅ |
| **B114** (S8-F) | `expected false to be true` — pausa efetiva na conta e **nenhuma** suspensão gravada | ✅ |
| **B115** (S8-G) | `expected [] to have a length of 1` — **nenhuma** linha de dúvida na reativação | ✅ |
| **B115** (S8-G) | `"O acesso da clínica foi devolvido, mas a cobrança continua pausada no Stripe."` não casa `/pode ter\|confira\|não foi possível confirmar/i` — a mensagem AFIRMA o que ninguém conferiu | ✅ |
| **B116** (S10-B) | `expected 2 to be 3` — a cadeia de assentos é descontínua: o `from` do segundo não é o `to` do primeiro | ✅ |
| **B117** (S10-C) | `expected 5 to be 2` — a primeira linha cronológica afirma que a clínica saiu de **5**, e ela saiu de 2 | ✅ |

**Nenhum passou a passar.** Nenhum reprova por erro de dublê. As seis mensagens
descrevem exatamente o defeito que o nome do teste anuncia.

⚠️ **O B118 é a exceção, e virou achado novo (B125):** ele é o único dos cinco
abertos **sem** `it.fails`. É sustentado por três `it` comuns que afirmam o
comportamento de HOJE (`webhook-memoria-sabotagem.test.ts:578-597`). No dia em
que alguém tirar o `createMany` de dentro da transação, esses três ficam
vermelhos com uma mensagem que se lê como regressão — e o caminho de menor
esforço passa a ser reverter o conserto.

---

## 3. `timeline-vazio.test.tsx` — a validação por mutação, refeita

O autor afirmou ter validado por mutação. **Conferido, e a afirmação procede** —
com uma precisão que vale registrar.

Método: `git show 64f96b5^:…/timeline.tsx` para um arquivo temporário (a versão
SEM o conserto do B100), cópia do teste apontada para ele, execução, remoção dos
dois temporários.

| Teste | Contra o componente de HOJE | Contra o componente SEM o conserto |
|---|---|---|
| *página vazia ALCANÇADA POR PAGINAÇÃO oferece caminho de volta* | ✅ | ❌ `expected 0 to be greater than 0` |
| *e o caminho de volta aponta para a aba, sem cursor* | ✅ | ❌ `Unable to find an accessible element with the role "link"` |
| *clínica SEM evento nenhum não inventa link de volta* | ✅ | ✅ |
| *as duas frases de vazio são distintas* | ✅ | ✅ |
| *o aviso de início aparece só na primeira página* | ✅ | ✅ |

`expected 0 to be greater than 0` é literalmente a mensagem que o commit
`64f96b5` alega — o beco cego, contado em saídas.

**A precisão:** são **2 dos 5** que pegam o B100, não os 5. Os outros três são
complementares e igualmente necessários — um impede a supercorreção (inventar
link de volta para quem nunca paginou), outro fixa o acceptance criterion do
10.3 (as duas frases de vazio precisam ser distintas), o terceiro guarda o aviso
de início. Nenhum deles ficaria vermelho se o conserto sumisse de novo. Quem for
mexer nesse arquivo precisa saber **quais duas linhas** são a trava do B100.

---

## 4. B119 — o que esta passada conseguiu: um resultado NEGATIVO decisivo

Não isolei a causa. Consegui **exonerar o principal suspeito**, o que estreita a
busca de forma verificável.

### O que foi medido

Reconstruí o esqueleto real da tela e medi num **motor de layout de verdade** —
`jsdom` não serve, ele devolve zero para `getBoundingClientRect()`, que é
exatamente por que a suíte inteira é cega para esta classe de defeito (B127).

O esqueleto reproduz, com CSS equivalente: shell `flex min-h-dvh flex-col
lg:flex-row`; `aside` com `sticky top-0 h-dvh self-start overflow-y-auto` (o
estado pós-B120); `main min-w-0 flex-1` com `mx-auto max-w-6xl px-4 py-8`;
`PageHeader` + faixa de KPIs; `TabsList` + quatro `TabsContent` com os inativos
sob `hidden`; e a caixa `flex max-h-[34rem] flex-col gap-6 overflow-y-auto
overscroll-contain pr-1` com 25 eventos em 5 dias.

| Largura | `documentElement.scrollHeight` | shell | caixa | `scrollHeight` da caixa |
|---|---|---|---|---|
| 375 px | **1211** | **1211** | 544 | 2654 |
| 768 px | **1211** | **1211** | 544 | 2654 |
| 1440 px | **1050** | **1050** | 856 (aside) / 1050 (main) | 2654 |

**O documento coincide com o shell em todas as larguras.** A caixa recorta em
544 px enquanto seu conteúdo mede 2654. Nenhum vazio, nenhum descolamento.

### O que isso permite afirmar, e o que não permite

- ✅ **O molde está inocente.** O shell com a `aside` sticky, o `TabsContent`
  sob `hidden`, o `main flex-1` e a caixa com `max-h` + `overflow-y-auto`
  **não produzem o sintoma**. Reintroduzir o `max-h` não é, por si, o gatilho —
  o que o B119 manda evitar continua valendo, mas por precaução, não por
  mecanismo conhecido.
- ✅ **O shell do dono estava CERTO.** Os 1211 px medidos a 375 px batem com os
  **1223** que ele viu no console. O `main` e o shell estavam corretos; a
  anomalia é só o `documentElement.scrollHeight` (2976).
- ✅ **A ordem de grandeza fecha com "a lista aberta".** 2654 (conteúdo da caixa)
  + a moldura da página dá algo muito perto de 2976 — o documento estava
  dimensionado como se a caixa **não tivesse teto**, enquanto ela tinha.
- ❌ **Não sei o que faz isso.** A causa está em algo que existe na página real e
  não no molde. Descartados por leitura: segunda renderização da `Timeline` (só
  existe uma, `client-detail.tsx:583`), `forceMount` nas abas do cliente
  (`client-tabs.tsx` não usa — quem usa é `planos-tabs.tsx`, outra tela),
  overlay de diálogo em `absolute` (`@repo/ui` usa `fixed inset-0` nos três) e
  regra de altura em `globals.css` (não há nenhuma).

### A receita, para quem for continuar (B127)

Roda sem sessão, sem servidor, sem banco. O truque é a página escrever as
próprias medidas no DOM e o navegador serializar o DOM depois de executar o
script:

```
msedge.exe --headless=new --disable-gpu --window-size=375,948 --dump-dom "file:///.../repro.html"
```

No HTML, ao fim do `<script>` (síncrono — `requestAnimationFrame` não sobrevive
ao `--dump-dom`):

```js
document.getElementById('out').textContent = JSON.stringify({
  janela: window.innerHeight,
  documento: document.documentElement.scrollHeight,
  shell: Math.round(document.getElementById('shell').getBoundingClientRect().height),
  caixa: Math.round(document.getElementById('box').getBoundingClientRect().height),
  caixa_conteudo: document.getElementById('box').scrollHeight,
});
```

**O próximo passo que eu faria:** repetir a medição na página REAL com sessão
autenticada — que é a única coisa que este gate não pôde fazer — bissectando por
remoção: tirar a faixa de KPIs, depois o `PageHeader`, depois as abas, medindo o
documento a cada passo. O molde já está eliminado; sobra o conteúdo.

---

## 5. Achados novos desta passada

### 🟡 B124 · uma suíte VERDE cujos nomes afirmam o defeito

`apps/admin/test/timeline-paginacao.test.ts` nasceu vermelha para reproduzir o
B90. O conserto virou os **corpos** — `expect(vistos.size).toBe(total)` — e o
arquivo hoje passa. Mas o cabeçalho continua abrindo com *"🔴 REPRODUÇÃO — A
PAGINAÇÃO DA LINHA DO TEMPO PERDE EVENTO"* e *"ESTE ARQUIVO NASCE VERMELHO, DE
PROPÓSITO"*, e os dois testes centrais continuam se chamando **"empate NA BORDA:
o evento gêmeo do 25º *some* entre as duas páginas"** e **"empate na borda ENTRE
FONTES diferentes *some* do mesmo jeito"**.

Quem lê o relatório de execução vê um ✓ ao lado da frase *"o evento some"* e
conclui o oposto do que o teste prova.

É a **mesma família do B100** — texto e execução discordando, e o texto ganhando
a leitura. Só que desta vez a mentira é a favor do produto, o que é pior:
ninguém desconfia de verde. Foi o que quase me fez abrir o B90 de novo.

### 🔵 B125 · o B118 é o único achado aberto sem `it.fails`

Detalhado na seção 2.

### 🔵 B126 · o docblock que descreve a decisão que o B94 derrubou

`acharAssinaturaAtivaDoCliente` (`stripe-admin.ts:1230-1240`) ainda diz que
*"devolve a PRIMEIRA ativa"* e que o `varias` *"avisa em vez de escolher em
silêncio"*. Desde o B94, quem chama **recusa com 409 e não pausa nada** — e o
corpo do próprio B94 registra que o texto antigo era exatamente o álibi do
defeito ("ele avisava o Sentry e escolhia em silêncio para quem clicou"). O
texto sobreviveu ao conserto, no arquivo onde a próxima pessoa vai procurar a
regra.

### 🔵 B127 · nada na suíte mede layout

Os 728 testes do admin rodam em `jsdom`, que não faz layout. Altura de
documento, `sticky` sem efeito e caixa que não recorta são **invisíveis por
construção** — e é literalmente por isso que o B119 e o B120 precisaram do olho
do dono, depois de quatro gates verdes. A receita da seção 4 é a base de uma
malha; primeiros casos: documento == shell em cada largura, `aside` não passa da
janela, caixa com teto recorta.

---

## 6. Saúde da suíte

| | 1ª emissão | Hoje |
|---|---|---|
| `apps/admin` | 767 (declarado) | **728**, 35 arquivos, 29 s — **0 falhas** |
| `apps/web` | 432 (declarado) | **412** + 6 pulados (`.db.test`), 37 arquivos, 29 s — **0 falhas** |

- **As duas suítes vermelhas da 1ª emissão ficaram verdes pelo motivo certo**:
  `timeline-paginacao.test.ts` (B90/B101) e
  `subscription-events-escrita-local.test.ts` (B91) — esta última também
  destravou o `tsc` do `web`, que reprovava por dois `PlanId` inexistentes
  (`ESSENCIAL`/`PROFISSIONAL`, hoje `CLINICA`/`PRO`).
- ⚠️ **Os números declarados na 1ª emissão estavam altos.** 767/432 contra
  728/412 medidos. A diferença não é regressão — é consolidação de testes na
  rodada de correção (a suíte de escrita local foi reescrita inteira). Fica
  registrado porque contagem declarada e não medida é o começo de um B100.
- Os três arquivos deste gate: 77 · 24 · 23, todos verdes. Tempo total ~58 s,
  muito abaixo do teto de 10 min. Nenhum flaky observado; o detector de
  vazamento entre testes da suíte de suspensão segue verde.
- Suíte re-executada **depois** das alterações não commitadas do gate
  `conserta-design-ruim` em `timeline.tsx` (troca de `text-warning` por
  `text-warning-strong`): continua verde.

## 7. Carga e veredito de arquitetura

Sem mudança de substância desde a 1ª emissão — e agora com um agravante que
**deixou de ser hipotético**.

A aba faz 3 consultas por página, com `take: 26`. O gargalo é o
`AdminAuditLog`: `@@index([targetTenantId])` e `@@index([createdAt])`
**separados**, com o filtro `action IN (…)` aplicado depois de o índice de
tenant entregar as linhas. Como **doze** das ações da trilha são de LEITURA e a
mais frequente (`client.viewed`) é escrita a cada abertura de ficha, o conjunto
a ordenar **cresce com as visitas, não com os fatos**.

- 🟢 **Confortável hoje.** Uma conta de admin, dezenas de clínicas, centenas de
  linhas por tenant.
- 🟡 **Atenção** quando qualquer tenant passar de alguns milhares de linhas em
  `AdminAuditLog`. Sintoma esperado: a **primeira** página da aba fica lenta
  antes de qualquer outra tela.
- 🔴 **Agir** se a aba passar a paginar rotineiramente além da 2ª página, ou se a
  trilha de um tenant chegar às dezenas de milhares.

⚠️ **O que mudou:** a 1ª emissão dizia que `@@index([targetTenantId, createdAt])`
seria *preventivo*, e que viraria **requisito** se o conserto do B90 adotasse
keyset composto. **O B90 foi consertado com cursor composto.** O índice composto
saiu do campo "preventivo" — o corte hoje é frouxo (`lte`) com desempate em
memória, o que ainda cabe nos índices atuais no volume de hoje, mas o gatilho 🟡
acima passa a valer com margem menor. Continua não aplicado: não é defeito, e
este gate não toca produção.

## 8. Como reproduzir

```
cd apps/admin && ./node_modules/.bin/vitest run test/suspensao-sabotagem.test.ts \
  test/timeline-paginacao-sabotagem.test.ts test/timeline-paginacao.test.ts test/timeline-vazio.test.tsx
cd apps/web && ./node_modules/.bin/vitest run test/webhook-memoria-sabotagem.test.ts \
  test/subscription-events-escrita-local.test.ts
```

Para **ver** cada achado aberto reprovar com a mensagem que o descreve (foi assim
que a tabela da seção 2 foi produzida):

```
sed 's/it\.fails(/it(/g' test/suspensao-sabotagem.test.ts > test/zz-tmp.test.ts
./node_modules/.bin/vitest run test/zz-tmp.test.ts ; rm test/zz-tmp.test.ts
```

Para refazer a mutação do B100 (seção 3):

```
git show 64f96b5^:"apps/admin/app/(admin)/clientes/[tenantId]/_components/timeline.tsx" \
  > apps/admin/test/zz-tmp-mutante.tsx
sed 's#@/app/(admin)/clientes/\[tenantId\]/_components/timeline#./zz-tmp-mutante#' \
  apps/admin/test/timeline-vazio.test.tsx > apps/admin/test/zz-tmp-vazio.test.tsx
cd apps/admin && ./node_modules/.bin/vitest run test/zz-tmp-vazio.test.tsx
rm apps/admin/test/zz-tmp-mutante.tsx apps/admin/test/zz-tmp-vazio.test.tsx
```

Nenhum banco foi tocado. Nenhuma rede. Nenhum código de produção alterado por
este gate — os achados novos são linhas em `docs/BUGS.md` (B124–B127).

---

## Veredito

🟡 **Aprovado com ressalva. Este gate não bloqueia mais o `done`.**

**O sprint 8 fecha limpo — 🟢.** Os dois 🟡 que este gate abriu (B112, o filtro
que não enxergava o inadimplente, e B113, a testemunha mal nomeada) estão
fechados no código e provados por testes que hoje rodam como `it` comuns em
blocos renomeados para *"fechado"*. O que sobra — B114 e B115 — é 🔵, está do
lado seguro (clínica com acesso), e está **fixado por `it.fails` que eu conferi
reprovarem pela asserção pretendida**, que é a forma certa de um bug aberto não
virar verde.

**O sprint 10 fica 🟡.** O que rebaixou a 1ª emissão para 🔴 foi a combinação:
uma aba append-only que podia, ao mesmo tempo, **esconder um fato** (B90/B101,
perda no empate da borda) **e inventar outro** (B116/B117). **Metade caiu.** O
B90 foi consertado com cursor composto, conferido no round-trip inteiro, com
teste para os dois lados — não perde e não repete. O B91 fechou na origem. A aba
não esconde mais nada.

O B116 e o B117 continuam abertos, e continuam sendo o que eu disse que eram:
registro imutável de fato errado. Não os estou absolvendo. Mas eles mudaram de
natureza para efeito de gate — de **defeito não visto** para **risco conhecido,
medido, com trava permanente na suíte e com o dono ciente**: a SPEC os registra
em `sprints[8].gates_resultado.aberto` como *"precisam de decisão de desenho"*, e
decisão de desenho não é trabalho de gate de falhas. O sprint 10 já está gravado
como 🟡 pelo dono; este relatório concorda com esse número em vez de sobrepor um
🔴 que descreveria uma árvore que não existe mais.

**A ressalva, e é uma só:** B116/B117 estão "abertos, dono: `backend-developer`".
Isso é fila, não decisão. B84 virou **D67** quando o dono aceitou o risco por
escrito; B119 tem a decisão dele registrada no código e no `BUGS.md`. B116/B117
não têm equivalente. Recomendo ao `evaluator` que o `done` do sprint 10 exija a
mesma formalidade — um `D*` dizendo o que se aceita e até quando —, não porque o
gate reprova, mas porque **a tabela é append-only**: cada dia em que a decisão
não existe é um dia de linhas erradas que não se corrigem depois.

**O que este gate acrescentou de novo, e não é bloqueante:** B124 (🟡 — suíte
verde com nomes que afirmam o defeito, a família do B100 pela porta oposta),
B125 (🔵 — B118 sem `it.fails`), B126 (🔵 — docblock que descreve a decisão que o
B94 derrubou) e B127 (🔵 — nada na suíte mede layout, com a receita do probe que
exonerou o molde do B119).

> ⚠️ **Numeração**: a faixa reservada era a partir de B122, mas o gate
> `conserta-design-ruim`, rodando na mesma árvore, ocupou **B122–B123** antes
> desta escrita. Os achados daqui entram em **B124–B127**.

---
---

# Anexo — 1ª emissão (2026-08-13, 🔴), preservada na íntegra

| | |
|---|---|
| **Veredito** | 🔴 **reprovado** — a memória da assinatura (sprint 10) grava fatos que **não aconteceram** sob concorrência e sob reentrega fora de ordem; e a defesa do B82 (sprint 8) não enxerga a assinatura em cobrança do cliente inadimplente, que é o cliente mais provável desta feature |
| **Árvore** | `feat/admin-s8-suspensao`, avaliado em `d74303b` |

## O que este gate perguntou

O sprint 8 já tinha malha de sabotagem (53 testes) e o sprint 10 nasceu com 21
testes da derivação. **Nenhum dos dois cobre o que este gate ataca**, e a razão
é a mesma nos dois casos: os testes existentes param na fronteira do módulo.

- Os 21 do sprint 10 testam a **função pura** `derivarEventosDaAssinatura`.
  Ela nunca vê de onde vem o `anterior`, nem quando o evento chega, nem o que
  acontece com a assinatura quando a memória falha — as três coisas moram
  **fora** dela, no route handler.
- Os 53 do sprint 8 sabotam o Stripe, mas com um dublê de `subscriptions.list`
  que **ignorava o filtro de `status`** e sem como falhar a *segunda* escrita ou
  a leitura de confirmação. Três buracos de instrumentação, três achados.

## O que é dublê e o que é real

| Suíte | REAL | DUBLÊ |
|---|---|---|
| `suspensao-sabotagem` | `actions/suspension.ts`, `stripe-admin.ts`, `business-data-access.ts`, `admin-audit.ts`, `observability.ts`, `rate-limit.ts` | SDK `stripe` (conta falsa com estado, cache de idempotência de 24h e filtro de `status`), `@repo/db`, Sentry, e-mail, sessão |
| `timeline-paginacao-sabotagem` | `business-data-access.ts#readClientTimeline`, `timeline-acoes.ts` | Prisma — `findMany` com `lt` **estrito**, `orderBy desc` e `take` |
| `webhook-memoria-sabotagem` | `app/api/webhooks/stripe/route.ts` inteiro, `lib/subscription-events.ts` | Prisma (transação como **fila de operações**), adapter do Stripe, e-mail, Sentry |

**A propriedade que faz o dublê do webhook ser prova:** a transação falsa aplica
**operações** no commit (inserção *apenda*, `upsert` é last-writer-wins na
linha) e as leituras vão ao estado já commitado. Uma cópia-e-substitui faria a
última transação **apagar as linhas que a outra inseriu**, o que o Postgres não
faz, e mediria a coisa errada exatamente no cenário de concorrência.

## Achados (1ª emissão)

### 🟡 S8-D · a assinatura viva que o `status: "active"` não enxerga → **B112**

O conserto do B82 pergunta pelo CLIENTE quando o nosso `stripeSubId` dá 404. O
filtro é que é estreito: `acharAssinaturaAtivaDoCliente` pede `status: "active"`,
e no Stripe `past_due`, `unpaid` e `trialing` são status **diferentes** de
`active` — todos com cobrança viva. **`INADIMPLENCIA` é um dos seis motivos da
D62**: a clínica que mais provavelmente será suspensa é a que mais provavelmente
está `past_due`. Observado: `ok: true` com `cobrancaPausada: false`, acesso
cortado, `pause_collection` ainda `null`, e o e-mail afirmando à clínica que
*"não havia assinatura ativa para pausar"*. **Sem acesso e sendo cobrada.**

### 🟡 S8-E · a linha da dúvida aponta para a assinatura errada → **B113**

No caminho do B82 há **duas** assinaturas em jogo, e quando a *segunda* escrita
dá timeout o `catch` grava o `stripeSubId` **defasado** (a atribuição só
acontece depois do `await` que falhou). Quem conferir abre no Stripe a
assinatura que não existe e fecha o caso. O registro da dúvida existe e
funciona — ele só nomeia a testemunha errada, que é o modo de falhar mais caro
para um registro de reconciliação: ele parece completo.

### 🔵 S8-F · a leitura de confirmação não tem o backoff das outras → **B114**

`comRetryDeLeitura` envolve **todas** as leituras de `stripe-admin.ts`. O
`retrieve` do conserto do B78 ficou de fora — e é a leitura que decide se uma
**escrita já aplicada** será registrada. Medido: 429 na confirmação ⇒ `retrieve`
chamado **1 vez**, pausa efetiva na conta, **nenhuma** `TenantSuspension`.

### 🔵 S8-G · a reativação afirma o que não conferiu → **B115**

No timeout do `update` de retomada ela afirma *"a cobrança continua pausada no
Stripe"* — fato que ninguém conferiu — e **nenhuma** linha de dúvida é gravada.
Assimetria com o lado gêmeo, mesma classe do B70 e do B83.

### 🟡 S10-B · dois workers, dois eventos, o mesmo `anterior` → **B116**

O `findUnique` que produz o `anterior` roda dentro da transação e **sem lock de
linha**. Sob READ COMMITTED, duas transações sobrepostas leem o mesmo estado
antigo e as duas commitam. Medido com os workers entrelaçados: linha do tempo
`[2 → 4]` **e** `[2 → 3]`, e `Subscription.quantity` termina em **3** (o commit
mais recente carrega o evento mais **velho**). Mesma classe do **B65**.

### 🟡 S10-C · o evento atrasado conta a história ao contrário → **B117**

O snapshot de `customer.subscription.*` vem do **payload** — estado congelado no
instante em que o evento nasceu. O Stripe reentrega por até três dias e **não
garante ordem**. Medido (terça 2→3, sexta 3→5, o de terça chegando depois): a
aba passa a afirmar `5 → 3` na terça e `3 → 5` na sexta, e a `Subscription`
**retrocede** para 3.

### 🔵 S10-D · a memória derruba a fonte da verdade → **B118**

`subscriptionEvent.createMany` está **dentro** da transação do `upsert`. Isso dá
idempotência de graça, mas inverte a gravidade: a tabela nova passa a poder
derrubar a sincronização da assinatura. Medido: `createMany` explodindo ⇒
**500**, `upsert` revertido, `StripeEvent` não gravado.

## O que a sabotagem NÃO conseguiu quebrar (1ª emissão)

1. **A leitura de volta do B78 fecha o replay de idempotência.** Carimbo reusado
   ⇒ suspensão **recusada**.
2. **"Falhou" ≠ "não aconteceu" está registrado** nos `kind` em que a dúvida
   existe, e **não** nos que são recusa antes de qualquer efeito.
3. **Reentrega do webhook não duplica memória**, nem pelo fast path nem pela
   corrida.
4. **Evento parcial não vira mudança.** `quantity` nula não zera a coluna;
   `plan` nulo não apaga o plano.
5. **A ordem dos dois sistemas** (Stripe→banco ao suspender, banco→Stripe ao
   reativar) segue observada, não presumida.
6. **A paginação não repete evento** — o `lt` estrito acerta esse lado. É por
   isso que o conserto do B90 precisa ser cursor **composto**, e não trocar `lt`
   por `lte`.

## Veredito da 1ª emissão

🔴 **Reprovado**, e o que bloqueia não é o sprint 8 — é o **sprint 10**.

A suspensão está madura. A linha do tempo é outra história: append-only por
decisão, e a sabotagem produziu, por dois caminhos independentes e ambos comuns
em produção, linhas que **descrevem um caminho que a clínica não percorreu**.
Registro imutável de fato errado é pior que registro ausente: o ausente se
admite, o errado se cita. Some-se a perda de evento na fronteira da página
(B90/B101), e o resultado é uma aba que pode, ao mesmo tempo, esconder um fato e
inventar outro.
