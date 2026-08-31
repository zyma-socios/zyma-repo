# Gate `conserta-design-ruim` — Sprint 4 da `SPEC-ICP-CERTILLION` (3ª rodada)

> Rodado em **29/08/2026**, pelo agente `design-review`.
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `866e54e`** no início e no
> fim · `git status` limpo antes e depois.
>
> ⛔ **SOMENTE LEITURA.** Nenhum arquivo fora de `docs/gates/` foi tocado.
> Toda a bancada mora no scratchpad da sessão.
>
> Superfícies: `SignaturePanel` (feature 4.3) e `DocumentsPanel`.

---

## Veredito

🟢 **PASSA — o 🔴 das duas rodadas anteriores está FECHADO na tela.**

O desempate agora chega ao pixel **nos três viewports**, inclusive no pior
(1280px, onde o `aside` é fixo em `20rem` e o rótulo recebe 175px). Medido com a
folha compilada e a Inter real, e **ancorado**: o mesmo instrumento que diz
"4 distintos" sobre o código entregue diz "3 distintos" quando eu replanto a
hora no fim.

| | |
|---|---|
| ✅ 🔴 **FECHADO** | duas receitas do mesmo paciente ficam distinguíveis a **320, 375 e 1280px**. Pior caso (`Pedido de exame` ×3): **4 de 4 distintos** — com o defeito plantado, 2 de 4 |
| ⚠️ **O orçamento de 24 caracteres: CORRETO na faixa declarada, frouxo a 320px** | medido 27–28 ch a 1280 · 27–33 a 375 · **21–23 a 320**. Ver §2 — e o 🟡 3, que é a consequência real |
| 🟡 **1 NOVO** | durante o lote o rótulo mostra **`cursor: pointer`** e não faz nada — o `peer-disabled:cursor-not-allowed` do DS está **morto** (regra sem camada em `theme.css:499`) |
| 🟡 **1 NOVO** | a **320px o tipo `Pedido de exame` perde a última letra** (`14:42 · Pedido de exam`) e a trava não vê, porque modela 24 e a tela dá 22 |
| 🟡 **1 herdado, inalterado** | a região do lote separa a **1,18:1** (claro) / **1,32:1** (escuro) |
| ✅ 🟡 **herdado, MELHOROU** | o rótulo da linha que falhou continua encolhendo para 100px, **mas agora a hora sobrevive ao encolhimento** — antes era a primeira coisa perdida |
| 🔵 **3** | resumo a 193px do caminho de retentar (inalterado) · dois botões de alturas diferentes (32/40, pré-existente) · o comentário do código diz "13 call-sites do `Label`" e são **157** |
| ✅ **Contraste: ZERO reprovações de texto** | **7 estados × 2 temas**, opacidade composta. Único vermelho: os 4 botões desabilitados a `opacity .4` — isento de 1.4.3 |
| ✅ **0px de rolagem horizontal** | 320, 375 e 1280, em todos os estados |

**Por que 🟢 e não 🟡.** O que as duas rodadas anteriores cobraram era uma
propriedade: *"o médico consegue distinguir os dois na tela"*. Ela está
atendida, medida e ancorada, no pior viewport que existe neste layout. Os 🟡
que ficam não são o achado antigo com outra roupa — são consequências novas e
menores da própria mudança (o cursor) e um caso de 320px, que fica **abaixo do
menor breakpoint declarado** no DS §1.8.

---

## Como foi medido — e a aferição do instrumento

1. **Dev server do `apps/web` de pé** (`preview_start`, porta 3000).
2. **Folha COMPILADA** baixada dele — **109.658 bytes**,
   `/_next/static/chunks/[root-of-the-server]__19xvtoa._.css`. ⛔ não o fonte.
   Conferido que ela contém o que este relatório julga: `toque-44`, `truncate`,
   e as **três** variantes `peer-disabled\:{opacity-40, opacity-100,
   cursor-not-allowed}`.
3. **A FONTE REAL.** Os 7 `.woff2` do `next/font` baixados do dev server e
   servidos ao lado, com a classe que o `layout.tsx` aplica
   (`inter_5901b7c6-module__ec5Qua__variable font-sans`). Conferido no
   navegador: `document.fonts.check('12px Inter') === true`, `font-family`
   resolvida `Inter, "Inter Fallback", …`. **Sem isto, medir truncamento é
   ficção.**
4. **Marcação REAL de produção**, despejada por uma bancada que renderiza
   `SignaturePanel` e `DocumentsPanel` de verdade com dublês. Os estados *em
   curso*, *abortado* e *individual* saem de **dirigir o handler** (clicar e
   prender/derrubar a promessa), nunca de marcação montada à mão.
5. **Cadeia de containers REAL**, lida do fonte:
   `app-shell.tsx:126 → aside hidden lg:flex w-[210px] → :143 → main :154
   px-4 sm:px-6 lg:px-8 → :165 max-w-[1200px] → revisao/page.tsx:200 .relative →
   review-client.tsx:355 → :403 grid lg:grid-cols-[1fr_20rem] → :581 aside
   min-w-0`.
6. Servido por **HTTP** (`127.0.0.1:8900`) — `file://` invalida o
   `getComputedStyle`.
7. **320, 375 e 1280px**, com `document.documentElement.clientWidth` conferido
   antes de cada leitura.

### Aferição — as provas que o instrumento passou ANTES de eu aceitar número

| Prova | Esperado | Medido |
|---|---|---|
| branco × preto | 21,00 | **21,00** |
| `rgba(0,0,0,0)` | alfa 0 | **0** |
| `oklab(0.7 0.1 0.1)` | resolve | `rgb(229,127,78)` |
| `color(srgb 0.967 0.894 0.894)` | resolve | `rgb(247,228,228)` |
| `color-mix(in srgb, #b8860b 10%, #fff)` | resolve | `rgb(248,243,231)` |
| `--bg` na folha aplicada | `#f7faf5` | `rgb(247,250,245)` ✅ |
| geometria contra a 2ª rodada | `aside` 320px · rótulo 175px a 1280 | **320 / 175** ✅ |
| 🎯 `opacity:.4` PLANTADA no rótulo | compõe e derruba | 9,35 → **2,05** → 9,35 |
| 🎯 **hora replantada no FIM** | volta a colidir | 4 distintos → **3** → 4 |
| 🎯 `toque-44` removido da árvore viva | alvo cai | 44×44 → **20×20** → 44×44 |

Os cinco números de geometria batem com os da 2ª rodada **casa a casa** (320px,
175px, 198px, 143px, 310px). O instrumento é o mesmo; o que mudou foi o código.

### ☠️ Os erros de instrumento desta rodada, declarados

1. **A bancada despejou um lote que nunca começou.** Eu cliquei nas caixas para
   "marcar", e elas **já nascem marcadas** — os cliques DESMARCARAM tudo e o
   estado *em curso* saiu com `aria-checked="false"` em toda a lista. Pego pela
   contagem de `disabled`, não por sorte.
2. **A fixture do resumo nasceu da minha crença, não do `.ts`.** Escrevi
   `{ ok, resumo: { falhados, total } }`; o contrato é
   `{ ok, data: { assinados, falharam, naoTentados } }`
   (`apps/web/lib/actions/signature.ts:491` e `:68`). O resumo nunca aparecia.
   Mesma família da B402 — conferi a forma no fonte de produção e só então
   acreditei.
3. **Pedi lote abortado e recebi lote completo.** Com `code: "item_recusado"` o
   `loteSegueApos` manda **seguir** (`packages/core/src/assinatura/falha.ts:94`).
   Sem código é que aborta. Medido, não suposto.
4. **Meu varredor de regras CSS devolveu `[]` para `peer-disabled`** — ele só
   iterava regras de topo, e Tailwind v4 as põe dentro de `@layer`. Se eu
   tivesse publicado, teria escrito "a variante não existe na folha". Ela
   existe (`grep` na folha: as três). O que eu usei no lugar foi
   `el.matches()`, que não depende de eu saber varrer a folha.

### ⛔ O que NÃO foi medido, e por quê

- **Screenshot.** O painel não compõe frames neste ambiente. Todo julgamento é
  geometria e cor medidas.
- **`:focus-visible`.** `document.hasFocus()` é false nesta aba. Fica no
  AC-4.3.13 `:manual`.
- **`prefers-reduced-motion` emulado.** Confirmei a **estrutura** (o spinner
  carrega `motion-reduce:animate-none` e o corte global vive em
  `theme.css:442`), não a media query acionada. Não vendo isso como medição.
- **A tela autenticada servindo.** Não há sessão; a bancada é a forma que o
  `AGENTS.md` prescreve.

---

## 1 · 🔴 FECHADO — o desempate chega à tela, nos três viewports

**Cenário**: duas receitas do mesmo paciente (`Maria Aparecida dos Santos
Oliveira`, 35 caracteres) + um atestado + o prontuário.

| viewport | largura do rótulo | precisa | caracteres visíveis | **linhas distintas** |
|---|---|---|---|---|
| **1280px** (`aside` 20rem — o pior) | **175px** | 310px | 28 / 29 / 28 | **4 de 4** |
| 375px | 198px | 310px | 32 / 33 / 32 | **4 de 4** |
| 320px | 143px | 310px | 23 / 23 / 23 | **4 de 4** |

O que aparece a 1280px, palavra por palavra:

```
Prontuário
14:42 · Receita de Maria Apa      ← distinta
16:15 · Receita de Maria Apar     ← distinta
16:15 · Atestado de Maria Ap
```

🎯 **A âncora, no mesmo nó e no mesmo instante** — replantei a hora no fim
(`${title} · ${hora}`, a versão que o `eb40010` tinha):

```
Prontuário
Receita de Maria Aparecida        ← IDÊNTICAS
Receita de Maria Aparecida        ← IDÊNTICAS
Atestado de Maria Aparecida
```
→ **3 distintos de 4.** O instrumento vê o defeito quando ele está lá, e diz que
não está quando não está.

**O pior caso do produto também fechou.** Três `Pedido de exame de Ana Lima`
emitidos em minutos diferentes, a 1280px:

| | entregue | 🎯 com a hora no fim |
|---|---|---|
| linha 1 | `14:42 · Pedido de exame de ` | `Pedido de exame de Ana Li` |
| linha 2 | `16:15 · Pedido de exame de ` | `Pedido de exame de Ana Li` |
| linha 3 | `16:16 · Pedido de exame de ` | `Pedido de exame de Ana Li` |
| **distintos** | **4 de 4** | **2 de 4** |

Este é o tipo que a 2ª rodada apontou como *"NUNCA mostra a hora a 375px, nem
com o nome mais curto"*. Agora ele mostra a hora em **todos** os viewports.

**O painel de documentos também** (1280px): rótulo 246px, 40 caracteres,
**2 de 2 distintos**.

---

## 2 · ⚠️ O orçamento de 24 caracteres — o número, medido

O prompt pediu o número e ele é este. Orçamento **real**, em caracteres,
medido com a Inter no nó de produção:

| viewport | largura | nomes reais | pior texto sintético (`WWWW…`) |
|---|---|---|---|
| **1280px** | 175px | **27–28** | **24** |
| 375px | 198px | 27–33 | — |
| **320px** | 143px | **21–23** | — |

**Veredito: 24 está CERTO para a faixa que o DS declara, e não está apertado
demais.** Na faixa `≥375px` (DS §1.8) a folga é de 3 a 9 caracteres; a 1280px,
que é o mais estreito por causa do `aside` fixo, a folga é de 3–4 para nomes
reais e **zero** para um nome patológico de `W` maiúsculos. A derivação do coder
(175 ÷ ≈6,0 ⇒ ≈29, apertado para 24) chegou ao número certo — e o aperto foi o
que salvou, porque 29 teria sido **frouxo** a 1280px.

**Onde ele erra: a 320px.** Ali a tela dá 21–23 caracteres e a trava modela 24 —
frouxa por 1 a 3. E isso não é teórico; ver o 🟡 3.

### E o número é load-bearing? Só para UM caso — medido

Varri a trava inteira com o orçamento de 14 a 34 e olhei quais casos mudam de
resposta:

| propriedade da trava | sensível ao orçamento? | limiar |
|---|---|---|
| META "com o desempate no SUFIXO, os dois ficam iguais" | **não**, de 14 a 34 | — |
| META "com o desempate no PREFIXO, ficam distintos" | **não**, de 14 a 34 | — |
| 🔴 "dois artefatos iguais aparecem diferentes" | **não** (a hora está no caractere 1) | ≥ 6 |
| "o TIPO do documento sobrevive ao corte" | **sim** | **≥ 23** |

⚠️ **Consequência honesta**: o `ORCAMENTO_VISIVEL_EM_CARACTERES` **não é o que
protege o 🔴**. Com a hora na frente, qualquer orçamento ≥ 6 aprova. O número
só morde no caso *"o tipo do documento sobrevive"*, cujo limiar real é 23 — e
24 dá exatamente 1 caractere de margem. Quem for mexer nesse `const` precisa
saber disso: baixar para 22 **reprova** o `Pedido de exame`; subir para 30
**não afrouxa** nenhuma asserção de desempate, porque não é ele que as segura.

---

## 3 · 🟡 NOVO — a 320px o `Pedido de exame` perde a última letra, e a trava não vê

**Onde**: `apps/web/test/rotulo-de-artefato.test.tsx:82`
(`ORCAMENTO_VISIVEL_EM_CARACTERES = 24`) × a realidade de 143px.

A própria trava tem um caso chamado *"o tipo ainda se IDENTIFICA no que
aparece"*. Medido, a 320px:

| tipo | o que a TRAVA modela (24 ch) | o que a TELA mostra (22 ch) | o tipo sobrevive? |
|---|---|---|---|
| `Receita` | `14:42 · Receita de Ana L` | `14:42 · Receita de Ana ` | ✅ / ✅ |
| `Atestado` | `14:42 · Atestado de Ana ` | `14:42 · Atestado de An` | ✅ / ✅ |
| **`Pedido de exame`** | `14:42 · Pedido de exame ` ✅ | **`14:42 · Pedido de exam`** ❌ | ✅ / **❌** |

**2 discordâncias medidas** entre o modelo e a tela, as duas no `Pedido de
exame`. O médico lê *"Pedido de exam"* — uma palavra cortada no meio.

⚠️ **Por que 🟡 e não 🔴**: 320px está **abaixo do menor breakpoint declarado**
no DS §1.8 (375px), o desempate (a hora) continua visível, e o tipo continua
reconhecível a olho humano. É frouxidão de trava e acabamento de tela, não
quebra de uso.

**Correção proposta** (uma linha e um comentário, não apliquei): baixar o
orçamento para **21** e aceitar que o caso do `Pedido de exame` reprove — o que
seria a trava dizendo a verdade sobre 320px —, **ou** manter 24 e escrever ao
lado que ele modela `≥375px`, que é a faixa do DS. As duas são defensáveis; a
segunda é a que não muda comportamento. **Dono**: `design` decide a faixa,
`frontend-developer` executa.

---

## 4 · 🟡 NOVO — durante o lote o rótulo diz "clique aqui" e não faz nada

**Onde**: `packages/ui/src/styles/theme.css:494-501` (regra **sem camada**) ×
`packages/ui/src/label.tsx:31` (`peer-disabled:cursor-not-allowed`).

O `peer-disabled:opacity-100` fez o que prometeu — e ao fazer, tirou o **único**
sinal que a linha tinha de "este controle está inativo agora". O sinal reserva
que o DS previu (`cursor: not-allowed`) **nunca funcionou**.

**Medido** (375px, lote em curso):

| nó | `opacity` | cursor | razão |
|---|---|---|---|
| rótulo do artefato | **1** | **`pointer`** ⚠️ | **9,35:1** |
| checkbox (o controle) | 0,4 | `not-allowed` | — |
| botão do item | 0,4 | — | 1,97:1 |

🎯 **A âncora que prova a causa**: tirei só o atributo `for` do rótulo na árvore
viva → o cursor virou **`not-allowed`**; devolvi → voltou a `pointer`. Quem
vence é `label[for] { cursor: pointer }` do `theme.css`, que está **fora de
qualquer `@layer`** — e regra sem camada bate qualquer utilitário de
`@layer utilities`, por mais específico que seja.

⚠️ **Isto não é defeito da 4.3: é do DS, e vale para os 157 `<Label>` do
produto.** Todo `<Label htmlFor>` ao lado de um controle desabilitado mostra
`pointer`. A 4.3 apenas ficou sendo o primeiro lugar onde isso **importa**,
porque foi o primeiro a tirar o esmaecimento.

🎯 **E o clique é inerte — medido com as duas metades da âncora**: em repouso,
clicar no rótulo **alterna** a caixa; com o lote rodando, clicar no rótulo
**não altera nada**. (Sem a primeira metade, o caso passaria mesmo se o rótulo
nunca funcionasse.)

**Correção proposta**: `label[for]:not(:has(~ .peer:disabled))` — ou, mais
simples e sem `:has`, mover o bloco de cursor do `theme.css` para dentro de
`@layer base`, que é onde ele deveria estar; aí o utilitário do `Label` volta a
vencer. **Não apliquei**: mexe no `theme.css`, que é o DS inteiro. **Dono**:
`design` + `frontend-developer`, em mudança própria com gate próprio.

---

## 5 · ✅ 🟡 herdado que MELHOROU — o encolhimento continua, a hora não some mais

**Medido** (375px, lote abortado no 2º, estado REAL saído de dirigir o handler):

| linha | largura do rótulo | o que aparece | 🎯 com a hora no fim |
|---|---|---|---|
| `Prontuário` | 55px (precisa 59) | `Prontuá…` | `Prontuá…` |
| **a que FALHOU** | **100px** (precisa 310) | **`14:42 · Receita `** ✅ | `Receita de Mari` ❌ |
| pendente | 198px | `16:15 · Receita de Maria Aparecid` | `Receita de Maria Aparecida dos ` |
| pendente | 198px | `16:15 · Atestado de Maria Aparec` | `Atestado de Maria Aparecida do` |

A perda de largura é a mesma (198 → 100px, **49%**, porque `Tentar de novo`
mede mais que `Assinar`). O que mudou é **o que sobra**: a linha que falhou —
justamente a que o médico precisa identificar para retentar — agora abre com a
hora. A 2ª rodada registrou que *"a única pista de qual é qual passa a ser qual
delas encolheu"*; essa dependência acabou.

O achado **continua aberto como 🟡 de layout** (o rótulo ainda perde metade da
largura por causa da copy do botão), mas a consequência que o tornava grave
sumiu.

---

## 6 · 🟡 herdado, INALTERADO — a região do lote separa a 1,18:1

**Onde**: `signature-panel.tsx:766`, `rounded-md border border-border bg-surface-2 p-3`.

**Re-medido nesta rodada** (não copiado):

| tema | borda × fundo | preenchimento × fundo |
|---|---|---|
| claro | **1,18:1** (`rgb(228,239,232)` × `rgb(255,255,255)`) | 1,10:1 |
| escuro | **1,32:1** (`rgb(45,51,46)` × `rgb(24,29,25)`) | 1,14:1 |

Número idêntico ao da 2ª rodada. Achado de hierarquia, não de WCAG (1.4.11
cobre o necessário à compreensão; borda de agrupamento fica na fronteira).
**Dono**: `design`.

---

## 7 · 🔵 Recomendações

### 🔵 7.1 · O resumo continua a 193px do único caminho de retentar (INALTERADO)

Medido no estado abortado real, 375px: rodapé do botão "Assinar selecionados
(N)" → topo do `<p role="status">` = **193px**, número idêntico ao da 2ª
rodada. A frase *"clique em assinar de novo"* continua apontando para cima, e
no ponto onde o médico lê não há controle nenhum.

### 🔵 7.2 · Dois botões de alturas diferentes na mesma lista (PRÉ-EXISTENTE)

`Assinar prontuário` = 40px (`md`) · `Assinar` = 32px (`sm`), lado a lado. Os
dois abaixo do piso de 44px do DS §4.1. Anterior ao `56c409d`.

### 🔵 7.3 · O comentário do conserto diz "13 call-sites do `Label`" — são 157

**Onde**: `apps/web/components/scribe/signature-panel.tsx:859` — *"a variante do
`Label` vale para os 13 call-sites do repo"*.

Contado hoje: **157** `<Label>` em código de produto (99 em `apps/web`, 56 em
`apps/admin`, 2 em `apps/site`). O "13" parece ter vindo da contagem de
`<Checkbox>` de outro relatório — que hoje é **15, em 12 arquivos**.

⚠️ Não é preciosismo: o número está num comentário permanente que existe
justamente para dizer ao DS **o tamanho do raio** da decisão. Subestimar em mais
de dez vezes faz o próximo leitor tratar como remendo local o que é mudança de
sistema. **Dono**: `docs-writer` ou quem tocar o `Label` a seguir.

---

## O que PASSA, com o número ao lado

| O que | Veredito | Evidência |
|---|---|---|
| **Contraste de texto, 7 estados × 2 temas** | ✅ **0 reprovações** | 20 (repouso) · 21 (em curso) · 23 (abortado) · 20 (erro) · 20 (pior caso) · 13 (1 pendente) · 6 (documentos) nós por estado. Opacidade composta camada a camada |
| Único vermelho de contraste | ✅ isento | os 4 botões **desabilitados** a `opacity .4`: **1,97:1** claro / **2,49:1** escuro. 1.4.3 isenta componente inativo — e agora **só os controles** esmaecem |
| **"Falhou" ≠ "Assinado"** (conserto da 1ª rodada) | ✅ mantido | `Falhou` `rgb(186,26,26)` **6,46:1** claro / `rgb(255,180,171)` **10,07:1** escuro · `Assinado` **5,63** / **7,52**. A **palavra** continua sendo o portador (1.4.1) |
| **Concordância do resumo** (conserto da 1ª rodada) | ✅ mantido | frase real medida na tela: `1 de 4 assinados · 1 falhou · 2 não tentados — …` |
| **Sem rolagem horizontal** | ✅ **0px** | 320, 375 e 1280, em todos os estados |
| **Alvo de toque** | ✅ (instância) | 44×44 / 44×40 / 44×40 / 44×44 · 🎯 sem `toque-44`: **20×20** |
| **Motion** | ✅ estrutural | `animate-spin motion-reduce:animate-none` no spinner + corte global em `theme.css:442`. ⚠️ a media query não foi **emulada** nesta rodada |
| **Tokens do diff** | ✅ | `5149bc0` não acrescenta hardcode de cor, espaçamento ou fonte — é string, `aria-label` e uma variante de utilitário |
| **1 pendente sem checkbox** (AC-4.3.12) | ✅ | 0 `[role=checkbox]` na tela |

---

## O que eu corrigi

**NADA.** Rodada somente leitura, por ordem do prompt. `git status` limpo;
`git rev-parse HEAD` continua `866e54e`.

---

## Entreguei

- Auditoria a **320, 375 e 1280px** dos dois painéis, em **7 estados**, com a
  folha compilada **e a Inter real**.
- O 🔴 das duas rodadas anteriores **medido como fechado**, com âncora que o
  reabre quando eu replanto o defeito (4 distintos → 3 → 4).
- **O número que o prompt pediu**: o orçamento visível real é **27–28 ch a
  1280px**, 27–33 a 375, **21–23 a 320** — e a análise de sensibilidade que
  mostra para qual caso o `const` é load-bearing (só um, limiar 23).
- Contraste em **7 estados × 2 temas**, opacidade composta: **zero reprovações
  de texto**.
- Instrumento aferido em **10 provas** e ancorado **3 vezes** (opacidade
  plantada, hora replantada no fim, `toque-44` removido).
- **4 erros de instrumento declarados** antes de virarem número publicado.
- **2 achados 🟡 novos** e **3 🔵**, cada um com arquivo, linha e conserto
  descrito — nenhum aplicado.

## Decisões que tomei sozinho

- **Dei 🟢 com dois 🟡 novos em aberto.** Palpite: a propriedade cobrada pelas
  rodadas 1 e 2 é *"o médico distingue os dois na tela"*, e ela está atendida e
  ancorada no pior viewport. Se o dono ler o `cursor: pointer` durante o lote
  como "afeta o uso", isto vira 🔴 e o sprint não fecha por este gate.
- **Classifiquei o corte do `Pedido de exame` a 320px como 🟡, não 🔴.** Palpite:
  320px está abaixo do menor breakpoint do DS §1.8 e o desempate continua
  visível. Se o produto atender aparelho de 320px de verdade, sobe.
- **Afirmei que 24 é o número CERTO para a faixa declarada.** Palpite: a faixa é
  a do DS §1.8 (≥375px) mais o 1280px que este layout torna o mais estreito. Se
  o dono decidir que a trava deve modelar 320px, o número certo passa a ser 21 —
  e o caso do `Pedido de exame` da própria trava passa a reprovar, corretamente.
- **Tratei a perda do nome do paciente como custo aceito.** Palpite: os dois
  painéis são de UM encontro, logo de UM paciente — o nome é redundante dentro
  da lista, e a hora não é. Se algum dia uma lista destas juntar pacientes
  diferentes, esta conta se inverte e o conserto A vira problema.
- **Não emulei `prefers-reduced-motion` nem `:focus-visible`.** Palpite: medida
  que eu não consigo fazer aqui é melhor declarada do que copiada da rodada
  anterior como se fosse minha.

## Preciso que você faça

1. **Decidir a faixa que a trava modela (🟡 3)**: `≥375px` (mantém 24 e escreve
   isso ao lado) ou `≥320px` (baixa para 21, e o caso do `Pedido de exame`
   passa a reprovar — corretamente). É decisão de escopo de suporte, não minha.
2. **Decidir o `cursor: pointer` durante o lote (🟡 4)**: mover o bloco de
   cursor do `theme.css:494` para dentro de `@layer base` conserta os 157
   `<Label>` de uma vez, e é mudança no DS inteiro — precisa de gate próprio.
3. **AC-4.3.13 continua `:manual` com você**: `:focus-visible` com a aba em foco
   do sistema, toque de dedo em aparelho real e `prefers-reduced-motion`
   acionado de verdade. Os 320/375/1280px eu provei.
4. **Saber que o nome do paciente sumiu do `Pedido de exame` a 1280px** — a
   linha mostra `14:42 · Pedido de exame de ` e zero caracteres do nome. É o
   preço medido da opção A, e ele só é barato porque a lista é de um paciente
   só. Se isso mudar, me chame de volta.
