# Gate `conserta-design-ruim` — Sprint 4 da `SPEC-ICP-CERTILLION`

> Rodado em **29/08/2026**, pelo agente `design-review`.
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `31181c2`** (o mesmo no
> início e no fim — nenhum commit foi feito por este gate).
>
> Superfície: a **feature 4.3** — o lote de assinaturas no `SignaturePanel`
> (`apps/web/components/scribe/signature-panel.tsx`).
>
> ⚠️ **A ÁRVORE SE MEXEU EMBAIXO DESTE GATE, TRÊS VEZES.** A seção
> *"O gate rodou em paralelo com o `acessibilidade`"* conta o que aconteceu,
> com horário. Uma das vezes **as minhas duas correções foram apagadas** por
> uma reescrita do arquivo inteiro, e eu as reapliquei. Quem for conferir os
> números deste relatório confere contra a árvore, não contra o `31181c2`
> puro — a lista exata do que é meu está em "O que eu corrigi".

## Veredito

🔴 **REPROVA — 1 achado 🔴 aberto, sem dono designado por mim.**

| | |
|---|---|
| 🔴 **1 aberto** | dois artefatos do mesmo tipo e do mesmo paciente renderizam **linhas byte-a-byte idênticas** na lista de seleção — e cada caixa marcada é uma assinatura paga e irreversível. **É o precedente do sprint 3 se repetindo**, agravado por agora haver uma decisão de seleção em cima. |
| 🟡 **2 corrigidos** | o estado de ERRO saía no mesmo token, tamanho e peso do estado de SUCESSO · a frase do resumo dizia *"1 falharam"*. |
| 🟡 **4 reportados, não corrigidos** | alvo de toque de 20px no controle novo · o rótulo do item que falha encolhe 94px · a região que agrupa o lote separa a 1,18:1 · o estado `pendente` não renderiza nada. |
| 🔵 **3 reportados** | resumo a 193px do caminho de retentar · dois botões de alturas diferentes na mesma lista (pré-existente) · 320px aperta o prontuário a 23% do rótulo. |
| ✅ **Contraste de texto: ZERO reprovações** | 23 nós de texto medidos, nos **dois temas**. Nenhum 🟡 de contraste — e isso é resultado, não ausência de medição. |

**Por que 🔴 e não 🟡 com ressalva.** O prompt deste gate pediu, literalmente,
para conferir se *"a pílula que tornava dois documentos indistinguíveis na
lista"* — o 🔴 do sprint 3 — se repete aqui. **Repete, e por outro mecanismo.**
Não é a pílula: é o próprio rótulo. `title` de documento é
`` `${DOCUMENT_KIND_LABEL[kind]} de ${patient.name}` ``
(`apps/web/lib/actions/documents.ts:209`) e **nada impede duas receitas do
mesmo paciente na mesma consulta** — receita comum + receita de controle
especial é fluxo real. As duas linhas saem com o mesmo texto, o mesmo
`clientWidth`, o mesmo estado de checkbox e o mesmo botão. Medido: as duas
linhas comparam **iguais** campo a campo. Marcar a caixa errada aqui não é um
clique errado — é uma assinatura ICP-Brasil cobrada, sobre um PDF que não se
reescreve (invariante 6), não se apaga (invariante 4) e não tem backfill (D56).

⚠️ **Não executei o 🔴 por regra do meu papel.** O conserto exige que o painel
receba um dado que ele hoje **não recebe** — `createdAtISO` já viaja até o
`documents-panel` e é ignorado lá também — e mudar o que o servidor passa ao
componente é mudança de comportamento, não polish. Reportado com a correção
proposta e o número ao lado. **Dono: `frontend-developer`** (a fiação) com
arbitragem de `design` sobre o desempate escolhido.

**AC-4.3.13 (`:manual` — "375px verificado e passada de acessibilidade")**: a
metade de **375px está provada e medida** por este relatório, mais 320px de
folga. A metade de acessibilidade é do gate `acessibilidade`, que rodou em
paralelo.

---

## Baseline de branding usado

`docs/design-system-app.md` + `packages/ui/src/styles/theme.css`, lidos, não
supostos. O que a auditoria cobrou:

- **§1.1 — mapa de status**: `Falhou → danger` · `Aprovado → primary/verde
  forte` · `Rascunho → muted`.
- **§1.3 — espaçamento base 4**: `4 8 12 16 24 32 48 64 96`.
- **§1.4 — radius**: `md 12` (cards internos) · `lg 16` (cards).
- **§4 / §4.1 — AA**: texto ≥ 4,5:1 · componente ≥ 3:1 · **alvo de toque
  ≥ 44px** · cor nunca sozinha (1.4.1) · `prefers-reduced-motion`.
- **§2.1 — botão**: `sm 32` · `md 40` · `lg 44`; *"em ação de toque use `lg`
  ou `icon` (44)"*.

**Conformidade de escala — passa.** Todo espaçamento novo da 4.3 está na base
4: cabeçalho do lote `padding 12px` · `gap 8px` · `margin-bottom 12px` · lista
`gap 8px` · card `padding 16px`. Radius: card **16px** (`lg` ✅), cabeçalho do
lote **12px** (`md` ✅). Nenhum hardcode de cor, espaçamento ou fonte no
diff da 4.3 — **conferido por leitura do `git show 56c409d`**: tudo é token
(`text-muted`, `bg-surface-2`, `border-border`, `text-text-2`).

**Motion — passa.** O spinner do botão de lote é
`animate-spin motion-reduce:animate-none` (lido do DOM compilado, não do
fonte). Atende DS §1.6 e a NR-03 ★.

---

## Como foi medido — e por que não de outro jeito

☠️ *"Trava de geometria lida do FONTE aprova a geometria errada"* — regra
permanente do `AGENTS.md`, três reincidências. **Nenhum número deste relatório
vem de refazer conta a partir de classe.** A bancada, na forma que o
`AGENTS.md` exige para o painel autenticado (que não renderiza neste ambiente,
por causa do `loading.tsx`):

1. **dev server do `apps/web` de pé** (`preview_start`, name `web`, porta 3000);
2. **folha de estilo COMPILADA** baixada dele — **109.574 bytes**,
   `/_next/static/chunks/[root-of-the-server]__19xvtoa._.css`; ⛔ não o fonte
   do Tailwind;
3. **marcação REAL de produção**, despejada por um `.gate.test.tsx`
   descartável que renderiza o `SignaturePanel` de verdade com as actions
   dublê e escreve `document.body` em disco. **Nenhum `expect` de pixel no
   arquivo** — ele despeja, e a medição acontece no navegador. Os estados
   *em curso*, *abortado* e *concluído* saem de **dirigir o handler real**
   (clicar o botão e prender a promessa no item 2), não de marcação montada
   à mão;
4. **cadeia de containers REAL**, lida do fonte e não inventada:
   `main px-4` → `mx-auto max-w-[1200px]` → `grid gap-5 lg:grid-cols-[1fr_20rem]`
   → `<aside class="flex min-w-0 flex-col gap-4">` (`review-client.tsx:581`).
   Sem ela as bordas seriam medidas contra `--bg` e eu inventaria um defeito
   que a tela não tem;
5. servido por **HTTP** (`127.0.0.1:8899`) — `file://` vira snapshot estático
   e o `getComputedStyle` não vale;
6. `getBoundingClientRect()` / `getComputedStyle()` em Chrome real, a **375 e
   320px**, com `document.documentElement.clientWidth` **conferido antes de
   cada leitura** (`innerWidth` mente sob emulação móvel);
7. **transições e animações mortas** antes de qualquer leitura de cor
   (`*{transition:none!important;animation:none!important}`), com
   `document.getAnimations().length === 0` conferido **no momento da leitura**
   — lastro **B420**, em que ler cor durante a transição gerou um 🟡 falso de
   3,40:1 que era 8,43:1.

### Aferição do instrumento — antes de acusar o código

☠️ *"TRÊS gates registraram erro do próprio instrumento que teria virado 🔴
falso"*. A bancada de cor pinta **toda** cor num canvas 1×1 e lê o pixel, o que
normaliza `oklab()`, `color(srgb …)`, `color-mix()` e `rgba()` de uma vez.
Aferida **antes** de produzir um número:

| Prova | Esperado | Medido |
|---|---|---|
| branco × preto | 21,00 | **21,00** |
| `rgba(0,0,0,0)` → alfa | 0 | **0** |
| `oklab(0.7 0.1 0.1)` resolve | sim | `rgb(229,127,78)` |
| `color(srgb 0.967…)` resolve | sim | `rgb(247,228,228)` |
| `color-mix(in srgb, #b8860b 10%, #fff)` resolve | sim | `rgb(248,243,231)` |
| `background` do `body` | `--bg` = `#f7faf5` | **`rgb(247,250,245)`** ✅ folha aplicada |

⛔ **Sem pré-preenchimento do canvas** — é o erro exato que o gate do sprint 3
registrou: pré-pintar de preto faz `rgba(0,0,0,0)` voltar **preto opaco** e
vira um 🔴 falso do tipo *"a tela não aplica o token de fundo"*.

### ☠️ O erro que a bancada quase me fez publicar (e que ela pegou)

A primeira leitura dos checkboxes **durante o lote** devolveu **6,74:1** —
número saudável. Está **errado**. `getComputedStyle().borderTopColor` devolve o
**token cru**; o `opacity: .4` do elemento desabilitado é uma etapa de
composição **separada**, que a função não aplicava. Com a opacidade acumulada
composta camada a camada, o mesmo checkbox mede **1,94:1**. Se eu tivesse
publicado 6,74 teria afirmado saudável exatamente o que este relatório reporta
como 🟡. **Nenhum número da v1 do medidor de opacidade sobreviveu.**

### ⛔ O que NÃO foi medido, e por quê

- **Screenshot.** O painel do navegador não compõe frames neste ambiente. Todo
  julgamento visual aqui é **geometria e cor medidas** — nada depende de eu ter
  olhado a tela e achado bonito.
- **A tela autenticada servindo.** Não há sessão; a bancada é a forma que o
  `AGENTS.md` prescreve. Consequência honesta: **hover, `:focus-visible` real e
  ordem de tabulação não foram medidos aqui** — são do gate `acessibilidade` e
  do AC-4.3.13 `:manual`.
- **`axe`.** Não rodei, e não é omissão: o `AGENTS.md` registra que o `axe` em
  jsdom **já deu zero sobre defeito montado** neste repo (B401/B63). Verde dele
  não seria prova, então não gasto a linha.

### Como reconstruir esta bancada

O arquivo era descartável e **foi removido** (`git status` no fim não tem
resto meu além do próprio painel). Para refazer: renderize o `SignaturePanel`
num `.gate.test.tsx` com as actions dublê do `test/assinatura-lote.tsx`, escreva
`document.body.innerHTML` embrulhado na cadeia de containers acima, baixe a
folha compilada do dev server, junte os dois num HTML servido por HTTP e abra a
375px. Os nove cenários medidos foram: 4 pendentes · lote em curso · abortado no
2º · concluído · misto (2 assinados + 2 pendentes) · 1 pendente · vazio · duas
receitas do mesmo paciente · lote de 3 com falha no 2º.

---

## 🔴 Falhas — bloqueiam entrega

### 🔴 1 · Dois artefatos do mesmo tipo e paciente são LINHAS IDÊNTICAS, e cada caixa é dinheiro

**Onde**: `signature-panel.tsx`, a lista de artefatos — `rotulo: doc.title`
(linha 160), renderizado em `<Label className="min-w-0 truncate text-xs">`.

**Medido** (375px, cenário *duas receitas do mesmo paciente*):

| | linha 2 | linha 3 |
|---|---|---|
| texto | `Receita de Maria Aparecida dos Santos Oliveira` | `Receita de Maria Aparecida dos Santos Oliveira` |
| largura visível | 203px | 203px |
| largura necessária | 249px | 249px |
| checkbox | `data-state="checked"` | `data-state="checked"` |
| botão | `Assinar` | `Assinar` |

Comparação campo a campo das duas linhas: **`true`**. Não há um pixel que as
separe. E como as duas truncam no mesmo ponto, nem rolar o texto ajuda: o
sufixo que as distinguiria não existe — **os títulos são iguais na origem**.

**Por que é 🔴 e não 🟡.** A régua não é estética: é a `padroes-ui`
(`estados-e-feedback.md`) — um controle de seleção precisa identificar o que
seleciona. Aqui a consequência de errar é **uma assinatura ICP-Brasil real e
cobrada** (não existe sandbox na Certillion, R2) sobre um PDF imutável. É o
mesmo mecanismo do 🔴 do sprint 3 — *dois documentos indistinguíveis na lista* —
mudado de portador: lá era a pílula, aqui é o rótulo.

⚠️ **A classe é maior que esta tela.** O `documents-panel.tsx:270` renderiza
`{d.title}` com o **mesmo** `truncate text-xs` e **recebe `createdAtISO` sem
usar** (`documents-panel.tsx:36`). Consertar só o painel de assinatura repete
*"consertar a instância não é consertar a classe"* — regra permanente com
lastro B433/B434/B435. **O conserto é do rótulo do documento, nos dois lugares.**

**Correção proposta (1 linha de decisão, não de código)**: desempatar pela hora
de emissão, que já existe no banco e já viaja até o `documents-panel` —
`Receita · 14:42`. ⛔ **Não desempatar por ordinal** (*"Receita (1)"*,
*"Receita (2)"*): o número não diz ao médico **qual é qual**, só que são dois.

**Dono**: `frontend-developer` (passar `createdAtISO` ao `SignaturePanel` e
compor o rótulo) · `design` arbitra o formato do desempate.

---

## 🟡 Avisos

### 🟡 2 · CORRIGIDO — o estado de ERRO era visualmente idêntico ao de SUCESSO

**Onde**: `signature-panel.tsx`, o `<span aria-live="polite">` do estado por item.

**Medido ANTES** (375px, cenário *abortado no 2º*):

| estado | token | cor | px | peso | contraste (claro / escuro) |
|---|---|---|---|---|---|
| `assinado` → "Assinado" | `--muted` | `rgb(91,107,99)` | 12 | 400 | 5,63 / 7,52 |
| `erro` → "Falhou" | `--muted` | `rgb(91,107,99)` | 12 | 400 | **5,63 / 7,52** |
| `assinando` → "Assinando…" | `--muted` | `rgb(91,107,99)` | 12 | 400 | 5,63 / 7,52 |

**Mesmo token, mesmo tamanho, mesmo peso, mesma posição.** O DS §1.1 tem um
mapa de status escrito (`Falhou → danger`) e o painel não o usava. Numa lista
em que cada linha é dinheiro irreversível, o estado que **pede ação** tinha
exatamente o peso visual do que **deu certo**.

**Medido DEPOIS** (mesma bancada, mesmo viewport, re-rodada inteira):

| estado | token | cor | contraste claro | contraste escuro |
|---|---|---|---|---|
| `assinado` → "Assinado" | `--muted` | `rgb(91,107,99)` | 5,63 | 7,52 |
| `erro` → "Falhou" | **`--danger`** | **`rgb(186,26,26)`** / `rgb(255,180,171)` | **6,46** | **10,07** |

Confirmado nos **dois** cenários que produzem erro (*abortado no 2º* de um lote
de 4, e *lote de 3 com falha no 2º*) e nos **dois** temas.

⛔ **A cor é ACRÉSCIMO, nunca o portador.** Quem distingue continua sendo a
**palavra** — "Falhou" × "Assinado" × "Assinando…". Se o conserto tivesse
trocado a palavra por cor, ele criaria dependência de cor (WCAG 1.4.1) e viraria
um defeito novo. **A resposta à pergunta do prompt** — *os quatro estados são
distinguíveis sem depender só de cor?* — é **sim, e continua sim depois do
conserto**; o que faltava era o inverso, hierarquia.

### 🟡 3 · CORRIGIDO — a frase do resumo não concordava com o número

**Onde**: `signature-panel.tsx`, o `<p role="status">` do resumo do lote.

**Medido ANTES** — string literal lida da tela, não hipótese:

```
1 de 4 assinados · 1 falharam · 2 não tentados — os que faltam continuam
selecionados; clique em assinar de novo.
```

*"1 falharam"*. E o lote de 2 com uma falha é o caso **mais** comum, não o raro.
Erro de concordância na única frase que diz ao médico **quanto ele pagou** é o
descuido que faz duvidar do número — e o número aqui vem do `SignatureAttempt`,
que é a parte cara e correta desta feature.

**Medido DEPOIS**, nos dois arranjos que separam singular de plural:

```
1 de 4 assinados · 1 falhou · 2 não tentados — …     (lote de 4, falha no 2º)
1 de 3 assinados · 1 falhou · 1 não tentado — …      (lote de 3, falha no 2º)
```

⚠️ O lote de **3** entrou na bancada de propósito: é o **único** arranjo que põe
`falharam === 1` **e** `naoTentados === 1` na mesma frase. Um lote de 4 nunca
produz `naoTentados === 1`, e medir só nele teria deixado metade do conserto sem
prova — a armadilha do domínio-cruz da `nota_de_dominio_do_lote` (lastro B442).

**Regressão**: `apps/web/test/assinatura-lote.test.tsx` continua verde — o caso
que assere `toContain("não tentados")` roda com `naoTentados === 2`, onde o
plural se mantém. **130 casos passam** nas três suítes do painel.

### 🟡 4 · O alvo de toque do controle NOVO é de 20px — o piso do DS é 44

**Onde**: o `<Checkbox>` por artefato (`size-5` em `packages/ui`) e o `<Label>`
ao lado.

**Medido** (375px, hit-test com `elementFromPoint` varrendo a coluna de 2 em
2px — não conta a partir de classe):

| alvo | tamanho | altura que REALMENTE responde |
|---|---|---|
| checkbox | 20 × 20px | **20px** |
| rótulo (`htmlFor` ligado) | 203,2 × 16px | **16px** |
| zona morta entre os dois | — | **8px** |

Piso do **DS §4.1**: 44px (*"um botão de 24px não está [certo]"*). Piso da
**WCAG 2.5.8**: 24 × 24px.

⚠️ **O comentário do próprio código acredita o contrário**: *"sem a associação
… o alvo de toque fica só na caixa de 20px"* — a associação por `htmlFor`
**existe e funciona**, mas ela dá um segundo alvo de **16px de altura**, não um
alvo maior. A frase é do tipo que o `AGENTS.md` proíbe (*comentário que afirma
uma medição*) e envelheceu no dia em que foi escrita.

⚠️ **Honestidade sobre a WCAG 2.5.8**: a exceção de espaçamento provavelmente
salva o critério — os centros de checkbox vizinhos estão a **44, 40 e 40px**, e
círculos de 24px não se cruzam. **O que não se salva é o §4.1 do DS**, que é a
régua deste gate e é a que fala do público real (*"médico de 50+, alguns com
baixa visão, no celular entre consultas"*).

**Não corrigi**, e a razão é o próprio DS: *"se o problema está num componente
de `packages/ui`, conserte lá"*. O `Checkbox` é `size-5` para o app inteiro;
crescer o alvo aqui muda a densidade do painel (linha de 32 → 44px) e crescer lá
muda toda tela do produto. **É decisão de `design`, não polish meu.**
**Correção proposta**: manter o desenho de 20px e crescer a **área** por padding
no invólucro `checkbox + label` (o DS autoriza: *"área de toque pode crescer por
padding sem mudar o desenho"*), fechando a zona morta de 8px de quebra.

### 🟡 5 · O rótulo do item que FALHOU encolhe 94px — some justo o que precisa ser lido

**Onde**: a mesma linha; o botão troca de `Assinar` (tonal) para
`Tentar de novo` (secondary) e rouba a largura do rótulo, que é `truncate`.

**Medido** (375px, mesmo documento, mesma linha, dois estados):

| estado da linha | largura visível do rótulo | do que precisa | prefixo visível |
|---|---|---|---|
| pendente | **203px** | 249px | `Receita de Maria Aparecida dos Sant…` |
| **falhou** | **109px** | 249px | `Receita de Maria A…` |

**Perda: 94px, 46% do rótulo.** A linha que mais precisa ser identificada — a
que o médico vai reprocessar e pagar de novo — é a que menos se identifica.

⚠️ **E ele compõe com o 🔴 1**: com duas receitas do mesmo paciente, uma
falhando, a única pista de qual é qual passa a ser **qual delas encolheu**.

**Não corrigi**: estabilizar a largura exige ou reservar coluna para o estado, ou
fixar a copy do botão — as duas são decisão de layout/produto, não polish.
**Dono**: `design` / `frontend-developer`.

### 🟡 6 · A região que agrupa o lote separa a 1,18:1 — dois sinais fracos não somam um forte

**Onde**: o cabeçalho do lote,
`rounded-md border border-border bg-surface-2 p-3`.

**Medido** (contra o fundo do card, `--surface`):

| tema | borda × fundo | preenchimento × fundo |
|---|---|---|
| claro | **1,18:1** | 1,10:1 |
| escuro | **1,32:1** | 1,14:1 |

A região que diz *"estes controles são o lote, e são diferentes da lista abaixo"*
tem os **dois** sinais quase invisíveis. No celular, em luz de consultório,
"Assinar de uma vez" lê como texto solto, não como um grupo.

⚠️ **Não é reprovação de WCAG** e não vou vendê-la como tal: 1.4.11 cobre
componentes e objetos gráficos necessários à compreensão; borda de agrupamento
decorativa fica na fronteira. É achado de **hierarquia**, com o número junto.

⚠️ **O token é compartilhado** (`--border`, todo o app) e **já foi reportado por
gates anteriores** com o mesmo valor. O que é deste sprint não é o token: é a
**composição** — ter escolhido apoiar uma região nova só nele. **Dono**: `design`.

### 🟡 7 · O estado `pendente` não renderiza nada — 3 dos 4 estados declarados chegam à tela

**Onde**: `ROTULO_DO_ESTADO.pendente = ""` (linha 90) mais a guarda
`estado && estado !== "pendente"` no render.

O `page_structure` da 4.3 declara `estados_por_item: [pendente, assinando,
assinado, erro]`. **Três renderizam.** Durante o lote, um item *na fila* e um
item *que o médico desmarcou* aparecem assim:

| | checkbox | contraste real do checkbox | texto de estado |
|---|---|---|---|
| na fila (marcado, desabilitado) | preenchido | **1,94:1** | (nada) |
| fora do lote (desmarcado, desabilitado) | vazado | **1,56:1** | (nada) |

Toda a diferença entre "vai ser assinado e cobrado" e "não vai" é **um
preenchimento de 20px a 40% de opacidade, com 0,38 de diferença de razão**.

⚠️ **Não é reprovação de contraste**: controle desabilitado é explicitamente
isento (1.4.3 / 1.4.11). É achado de **estado incompleto** — e vale notar que os
1,94:1 e 1,56:1 só apareceram porque o medidor foi corrigido para compor a
opacidade; a primeira leitura dizia 6,74:1 nos dois.

**Correção proposta**: dar corpo ao `pendente` durante o lote (`Na fila`), pelo
mesmo mecanismo do `assinando`. Uma linha no mapa. **Não corrigi** porque
acrescentar texto que o médico lê é copy de produto, não polish — e a
`copywriting-persuasivo` é quem escreve a palavra.

---

## 🔵 Recomendações

### 🔵 8 · O resumo fica a 193px do único caminho de retentar

**Medido**: no cenário abortado, a distância vertical do rodapé do botão
"Assinar selecionados (N)" até o topo do `<p role="status">` é **193px**; o card
tem **562px**. Resposta direta à pergunta do prompt: **não fica abaixo da
dobra** — os dois cabem juntos num viewport de 812px, e mesmo a 320px o card
não passa de uma tela. Mas a frase que diz *"clique em assinar de novo"* aponta
para cima, e no ponto onde o médico está lendo não há controle nenhum.
**Sugestão**: repetir o disparo junto ao resumo quando `falharam +
naoTentados > 0`.

### 🔵 9 · Dois botões de alturas diferentes na mesma lista (PRÉ-EXISTENTE)

**Medido**: `Assinar prontuário` = **40px** (`md`) · `Assinar` (documentos) =
**32px** (`sm`), lado a lado na mesma coluna. Os dois abaixo do piso de 44px do
DS §4.1.

⚠️ **Não é da 4.3.** `git log -S` mostra que o `size` por `kind` é anterior ao
commit `56c409d`. Registro porque o gate do sprint 2 anotou *"o painel INTEIRO
está em 40"* — **está em 40 e 32**, e a anotação envelheceu. Dívida
pré-existente, dono do painel.

### 🔵 10 · A 320px o prontuário fica com 23% do rótulo

**Medido** a 320px, cenário abortado: o rótulo `Prontuário` mostra **13px de
56px** (23%); a receita que falhou, **54px de 249px** (22%). **Sem rolagem
horizontal em nenhum viewport** (375: 0px · 320: 0px).

⚠️ 320px está **abaixo** do menor breakpoint declarado no DS §1.8 (375). Fica
🔵 por isso, com o número registrado — não invento requisito que o projeto não
assumiu.

---

## O que eu corrigi (e só isto)

**Um arquivo**: `apps/web/components/scribe/signature-panel.tsx`.

1. **Achado 2** — `className` do `<span>` de estado passa a
   `` `text-xs ${estado === "erro" ? "text-danger" : "text-muted"}` ``.
   Re-medido: 6,46:1 claro / 10,07:1 escuro. A palavra continua sendo o portador.
2. **Achado 3** — concordância de `falharam` / `não tentados` no resumo.
   Re-medido nas duas frases que separam singular de plural.

**Provas rodadas depois das correções**:

- `npx vitest run test/assinatura-lote.test.tsx test/assinatura-painel-conexao.test.tsx test/assinatura-superficie-responde.test.tsx` → **3 arquivos, 130 casos, todos verdes**.
- `npx tsc --noEmit -p apps/web/tsconfig.json` → **os únicos erros são do
  arquivo de rascunho do gate `acessibilidade`** (`gate-a11y-lote-scratch.test.tsx`:
  `axe-core` sem tipos, `any` implícito). **Nenhum erro nos meus arquivos.**

⛔ **Não toquei no `progress` da SPEC.** Nenhum commit foi feito.

---

## ⚠️ O gate rodou em paralelo com o `acessibilidade`, e isso mordeu

Os dois gates editaram **o mesmo arquivo** na mesma janela. O que aconteceu,
com horário, porque o `evaluator` precisa saber contra o que os números valem:

1. **12:36:20 — sabotagem viva na árvore.** `signature-panel.tsx:493` estava
   com **`if (true) return;`** no lugar de `if (loteRodando.current) return;`.
   Com essa linha, `assinarSelecionados` retorna na primeira instrução e a
   **feature 4.3 inteira é inerte**. Era mutação de um ciclo de discriminação do
   gate vizinho, e ele a reverteu sozinho minutos depois. ✅ **Conferido no
   fim: a linha está correta.** ⛔ Registro porque uma mutação dessas commitada
   por engano mata a feature sem quebrar nada visível.
   **Minhas medições de ANTES são anteriores a ela** — os despejos mostram
   "Assinando…", "Falhou" e "1 de 4 assinados", que só existem se o handler
   roda.
2. **~12:37 — as minhas duas correções foram APAGADAS.** O gate vizinho
   reescreveu o arquivo inteiro a partir de uma cópia anterior às minhas edições.
   Reapliquei as duas cirurgicamente, **sem desfazer o trabalho dele** (o
   resgate de foco do resumo, `resumoRef` + `tabIndex={-1}`, está intacto).
3. **Ao longo da sessão** o arquivo mudou mais três vezes por mão dele
   (`lib/signature-attempt.ts` também). **Todos os números "DEPOIS" deste
   relatório foram medidos na ÚLTIMA rodada**, depois da reaplicação — nunca
   antes. É a regra *"meça por último, ou não escreva número"*.

⚠️ **Erro meu, declarado**: na limpeza eu matei **três processos `python.exe`**
para liberar o diretório da bancada. Se o gate vizinho tinha um
`discriminacao.py` em voo, **eu o matei**. Não sei se tinha; deveria ter
filtrado por PID do meu próprio servidor em vez de por nome de imagem.

⚠️ **Lixo na raiz do repo, não meu**: `AppData/Local/Temp/claude/…/scratchpad/web-baseline.json`
— o scratchpad da sessão criado com caminho **relativo** de dentro do repo.
Está `untracked` e um `git add -A` o commita. **Não apaguei** (pode estar em
uso); alguém tem de removê-lo antes do commit do sprint.

### Estado da árvore no fim

```
 M apps/web/components/scribe/signature-panel.tsx   ← minhas 2 correções + o gate a11y
 M apps/web/lib/signature-attempt.ts                ← NÃO É MEU
 M apps/web/test/assinatura-trava-da-corrida.test.ts ← NÃO É MEU
?? AppData/                                          ← NÃO É MEU (lixo, ver acima)
?? apps/web/test/gate-a11y-lote-scratch.test.tsx     ← NÃO É MEU
```

Nenhum arquivo de bancada meu sobrou.

---

## Entreguei

- Auditoria **mobile (375px) e 320px** da feature 4.3, nos **nove** estados de
  página do `page_structure`, com a folha compilada do dev server — comando e
  aferições do instrumento na seção "Como foi medido".
- **23 nós de texto** com contraste medido nos **dois temas**: zero reprovações.
- Relatório 🔴🟡🔵 com **10 achados**, cada um com número medido.
- **2 correções aplicadas e re-medidas** em
  `apps/web/components/scribe/signature-panel.tsx`, com o número de antes e o de
  depois lado a lado.
- Regressão verde depois das correções: 3 suítes, **130 casos**; `tsc` sem erro
  nos meus arquivos.

## Decisões que tomei sozinho

- **Corrigi só 2 dos 6 achados 🔴/🟡.** Palpite: "polish" é o que não muda
  comportamento nem dado. Se estiver errado e o dono quisesse o alvo de toque
  consertado agora, **o achado 4 volta como trabalho de `design`** — e o
  conserto certo mexe em `packages/ui`, atingindo todas as telas.
- **Usei `--danger` cru no texto de erro** (6,46:1 no claro). Palpite: é o token
  que o DS §1.1 nomeia para `Falhou`. Se o time preferir a família de badge
  (`#fcebeb / #ba1a1a`), muda o tratamento mas **não o achado** — o defeito era
  não haver distinção nenhuma.
- **Classifiquei o achado 1 como 🔴 sem o dono ter pedido.** Palpite: o prompt
  mandou conferir o precedente do sprint 3, e o precedente era 🔴. Se o dono
  julgar que duas receitas na mesma consulta são raras demais, isto vira 🟡 e o
  sprint fecha 🟢 — **mas a decisão é dele, não minha**, porque o custo do erro
  é uma assinatura cobrada e irreversível.
- **Não reverti a sabotagem `if (true) return;`** quando a encontrei. Palpite:
  era mutação transitória de outro gate e reverter estragaria a medição dele.
  Acertei — ele reverteu sozinho. Se tivesse errado, a linha teria sido commitada.

## Preciso que você faça

1. **Decidir o desempate do achado 🔴 1**: dois documentos do mesmo tipo e
   paciente hoje são indistinguíveis. Quero **a hora de emissão no rótulo**
   (`Receita · 14:42`). Você decide se é a hora, outro campo, ou se aceita o
   risco — e se o conserto cobre também o `documents-panel`, que tem o mesmo
   defeito e já recebe o dado.
2. **Decidir o alvo de toque (achado 4)**: 20px hoje, 44px no seu DS. Crescer só
   neste painel muda a densidade dele; crescer no `packages/ui` muda o app
   inteiro. **Qual dos dois**, ou fica como dívida com prazo?
3. **AC-4.3.13 é `:manual` e continua com você**: a passada de teclado em
   navegador real. Os 375px eu provei; **a ordem de tabulação e o
   `:focus-visible` reais não** — bancada não substitui dedo em tela.
4. **Mandar remover `AppData/` da raiz do repo** antes do commit do sprint — é
   lixo de scratchpad e um `git add -A` o leva junto.
5. **Saber que dois gates editaram o mesmo arquivo hoje** e que um deles chegou
   a apagar correções do outro. Se for para rodar gates em paralelo de novo,
   vale separá-los por arquivo — ou aceitar que o último a escrever ganha.
