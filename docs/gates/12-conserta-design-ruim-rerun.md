# Sprint 12 · `conserta-design-ruim` — **REEMISSÃO** (+ passada de `acessibilidade` na D70)

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🟡 **APROVA COM RESSALVA — 0 🔴, 7 🟡, 3 🔵.** O 🔴 que reprovava a rodada anterior (**B269**) está fechado e reconferido. Nenhum achado novo quebra uso nem reprova WCAG AA · **0 correções aplicadas nesta rodada, e a §6 diz por quê** |
| **Motivo da reemissão** | **B307** — o B295 exigiu rerodada dos gates do sprint 12 sobre a árvore entregue, e só `verificar-seguranca` e `testar-sistema` foram reemitidos. Os dois de UI seguiam assinados sobre `3d1e41c`, **antes da D70 inteira** |
| **Árvore auditada** | `dev` @ **`a62ffd8`** (working tree limpo no escopo — conferido) |
| **Árvore da rodada anterior** | `dev` @ `3d1e41c` |
| **Escopo** | `apps/admin/app/(admin)/financeiro/custos/` — `page.tsx`, `_components/custo-dialog.tsx`, `_components/editor-de-faixas.tsx`, `_components/historico-de-regras.tsx`, `_components/formato.ts`. Alcance de token: `packages/ui/src/{alert,badge,input,dialog}.tsx` e `styles/theme.css` |
| **Régua** | `docs/DESIGN-ADMIN.md §A7` · `docs/design-system-app.md` + `theme.css` · `padroes-ui` · WCAG 2.1 AA (+ SC 2.5.8 da 2.2) |
| **Relatórios anteriores** | `12-conserta-design-ruim.md` (🔴) · `12-acessibilidade.md` (🟡) · `9-conserta-design-ruim-rerun.md` |

---

## 0. ⚠️ O LIMITE DESTA RODADA, DECLARADO EM VEZ DE CONTORNADO

**Não houve medição de navegador.** A rodada anterior mediu no DOM porque tinha
uma sonda servindo o CSS compilado em `localhost:4479`; **esta não tem**, por
duas razões que ninguém deve tentar contornar daqui:

1. **Nenhum agente autentica no painel.** `requireAdminContext()` com 2FA TOTP e
   sem autocadastro.
2. **`next build` não roda.** O dev server do dono segura o engine do Prisma e o
   `db:generate` devolve **EPERM** — sem build, não há bundle novo de CSS para
   servir, e servir o bundle VELHO seria auditar a árvore errada, que é
   exatamente o defeito que este relatório existe para corrigir.

**Fica FORA, e nenhum achado abaixo depende disso:** contraste lido do DOM
renderizado, transbordo em px reais, captura de tela, teclado virtual sobre o
diálogo, `dvh` no Safari iOS e leitor de tela real.

> **A régua honesta:** o achado mais fino da rodada anterior foi uma **sobra de
> 0,1px** (B278a). Leitura de código não acha isso, e este relatório **não
> afirma** nada dessa natureza. Onde há número aqui, ele vem de uma destas três
> fontes, todas reproduzíveis sem sessão:

| Fonte | O que sustenta |
|---|---|
| **Render em jsdom** dos componentes de PRODUÇÃO | tudo que é texto renderizado, ordem de foco, contagem de regiões vivas, atributos |
| **Contraste calculado** dos tokens de `theme.css`, com `color-mix(in srgb)` resolvido em aritmética | todos os pares de cor citados |
| **Aritmética sobre as classes** (largura declarada do `DialogContent`) | só onde a conta fecha sem depender de fonte — e está marcado como tal |

**Quem tiver sessão deve refazer**: o B312 (ordem de foco vista na tela) e o
B315 (o campo apagado) — os dois têm evidência de código, mas ver é diferente.

---

## 1. A pergunta que motivou a reemissão: **o 🔴 caiu**

### B269 — fechado, e reconferido aqui

A rodada anterior reprovou por isto: `flex items-end` com o "A partir de" em
112px fixos, o preço no que sobrasse e o rótulo *"Preço por documento assinado"*
quebrando em 4 linhas — a **320px o campo de moeda tinha 12px de interior útil**
contra os 34,3px que "2,90" precisa.

O commit `8f29521` trocou o bloco por **grade com posições explícitas**:

```
grid grid-cols-[1fr_auto] … sm:grid-cols-[6.5rem_1fr_auto]
  "A partir de" → col-start-1 row-start-1
  "Preço"       → col-span-2 row-start-2   ·  sm:col-start-2 sm:row-start-1
  🗑 remover     → col-start-2 row-start-1  ·  sm:col-start-3
```

**Aritmética a 320px** (`DialogContent` = `w-[calc(100vw-2rem)] max-w-lg p-6`,
`dialog.tsx:43`; bloco da faixa = `border p-3`):

| | |
|---|---|
| diálogo | 320 − 32 = **288** |
| interior do diálogo (`p-6`) | 288 − 48 = **240** |
| interior do bloco (`p-3` + borda) | 240 − 24 − 2 = **214** |
| **coluna do preço no celular** (`col-span-2`) | **214px** |
| precisava de | 34,3px |

De 12px para **214px**. O rótulo encurtou para **"Preço"** e a unidade foi para
a linha de apoio (`Formato brasileiro: 0,33 — por documento assinado`), que é
exatamente a decisão (2) que o relatório anterior propôs. O `items-end` saiu, e
com ele a escada de 113,6px. **O 🔴 não existe mais.**

**Também fechado, e não anotado no `BUGS.md`:** o **B272(b)** — o botão de
remover foi de `size="sm"` (40px) para `size-11` = **44px** no celular.

**O que a mudança trouxe de novo está no B312** (§3): a grade resolveu a
largura e desalinhou a ordem de foco no celular.

---

## 2. O que a D70 acrescentou de tela, bloco a bloco

Quatro blocos que **nenhum dos dois gates de UI viu**:

| Bloco | Onde | Veredito |
|---|---|---|
| Alerta *"Isto é uma correção"* | `custo-dialog.tsx:297-307` | 🟡 B314 · 🔵 B317 |
| Alerta *"N mês(es) já fechado(s) mudam de valor"* | `custo-dialog.tsx:309-333` | 🟡 B310, B311, B314 · 🔵 B317 |
| Selos `vigente` / `corrigida` | `historico-de-regras.tsx:77,83` | 🟡 B313 · 🔵 B316 |
| Linha riscada da regra revogada | `historico-de-regras.tsx:84-90` | ✅ passa (§5) |

---

## 3. 🟡

### B309 — o conserto do B271 trocou "Julho **De** 2026" por "de **J**ulho de 2026", nos oito usos

**Onde:** `_components/formato.ts:76` — `texto.charAt(0).toUpperCase() + texto.slice(1)`.

O B271 estava certo no diagnóstico: `capitalize` do CSS maiusculiza **toda**
palavra. A correção moveu a maiúscula para a origem, dentro de `nomeDoMes()`, e
apagou a classe. O `capitalize` sumiu de `custos/` — conferido, `grep` volta
vazio.

**Mas `nomeDoMes()` tem oito consumidores e nenhum deles começa frase.**
Renderizado em jsdom, com os componentes de produção:

| Onde | Sai hoje |
|---|---|
| `historico-de-regras.tsx:75` | "desde **O**utubro de 2026" · "correção de **A**gosto de 2026" |
| `page.tsx:262-263` | "Vigente em **A**gosto de 2026, valendo desde **J**ulho de 2026" |
| `page.tsx:79` | "Consulta com IA em **A**gosto de 2026" |
| `custo-dialog.tsx:302` | "A regra atual de **A**gosto de 2026 continua registrada" |
| `custo-dialog.tsx:326-327` | "…mudam de valor: **A**bril de 2026 (era R$ 0,70), **M**aio de 2026…" |
| `custo-dialog.tsx:338` | "…passam a ter uma: **A**bril de 2026, …" |

Antes do conserto, dois dos usos saíam errados. **Agora saem oito** — e o card do
topo, que o gate anterior marcou com ✅ justamente por não ter a classe, entrou
na conta. A função capitaliza para **zero** dos seus chamadores.

**Correção proposta:** `nomeDoMes()` volta a devolver minúsculo (é a saída do
`Intl`, e é o que o irmão `formatPeriodLabel` de `lib/period.ts` já faz), e quem
**começa frase** aplica `first-letter:uppercase` na própria frase — que é o outro
caminho que o B271 tinha listado. Hoje ninguém começa frase com ele, então
provavelmente não há nem isso a fazer.

⚠️ **A trava está do lado errado:** `custos-formato.test.ts` fixa a maiúscula
atual, então o conserto precisa mover a asserção junto — não é um `git revert`.

**Não aplicada: é copy, e mexer em `nomeDoMes()` desmonta uma trava verde.**
**Dono:** produto (copy) + `frontend-developer`.

---

### B310 — o mês **corrente** é anunciado como "já fechado"

**Onde:** `custo-dialog.tsx:313-315` × `company-cost.ts:335` (`mesesAfetados`).

`mesesAfetados` varre `for (cursor = novoValidFrom; cursor <= mesCorrente; …)` —
**incluindo o mês corrente**. O texto rotula todos de uma vez:
*"N mês(es) **já fechado(s)** mudam de valor"*.

**Medido em jsdom, com a data real da máquina (São Paulo = `2026-08`):**

```
escolher validFrom = 2026-08  (= o mês de HOJE)
→ "1 mês(es) já fechado(s) mudam de valor: Agosto de 2026 (era R$ 0,70)."
```

Agosto está **aberto**. E o caso não é de canto: `mesCorrente()` é o **valor
padrão** do campo (`custo-dialog.tsx:100`), então esta é a primeira frase que a
tela mostra a quem abre o diálogo num mês que já tem regra.

O erro é para o lado do alarme (chama de fechado o que está aberto), não para o
lado do silêncio — por isso é 🟡 e não 🔴. Mas o bloco existe para ser lido ao pé
da letra, e ele erra ao pé da letra.

**Correção proposta:** separar o mês corrente do texto — *"N mês(es) mudam de
valor, sendo M já fechado(s)"* — ou excluir o corrente da contagem de "fechados"
e citá-lo à parte. **Não aplicada: é copy sobre a regra central da D70.**
**Dono:** produto (copy) + `frontend-developer`.

---

### B311 — a AUSÊNCIA do aviso quer dizer cinco coisas, e só uma delas é "nada muda"

**Onde:** `custo-dialog.tsx:137-147` (a guarda `mesValido`) + `:281-285` (a ajuda).

O B302 consertou a mentira (o campo parcial fazia a tela nomear meses errados) —
e fez isso **calando o bloco**. O que sobrou é ambíguo. Medido em jsdom, um caso
por linha:

| valor digitado | alertas | bloco "passam a ter uma" | `aria-invalid` | ajuda do campo |
|---|---|---|---|---|
| `2026-04` | **1** | não | `null` | "A regra passa a valer deste mês em diante." |
| `2026-12` (futuro válido) | **0** | não | `null` | *idem* |
| `2026-4` (sem zero à esquerda) | **0** | não | `null` | *idem* |
| `2026-13` | **0** | não | `null` | *idem* |
| `""` (esvaziado) | **0** | não | `null` | *idem* |
| `abc` | **0** | não | `null` | *idem* |

**Cinco entradas produzem tela idêntica**, e em quatro delas o silêncio é falso.
A ajuda continua afirmando *"A regra passa a valer deste mês em diante"* sobre um
campo que não tem mês.

**E o caminho é real, não hipotético:** o **B278(b)** continua aberto — em
Firefox e Safari iOS o `<input type="month">` não existe e o campo **degrada para
texto livre**. `2026-4` é a digitação natural de quem não sabe que precisa de
dois dígitos.

**O dado está guardado** (`PeriodoDeVigenciaSchema` na borda e na action, com
`regex(/^\d{4}-\d{2}$/)`), então isto não grava nada errado: a pessoa clica em
Salvar e leva o erro genérico do B263. **O que falha é a leitura** — e a leitura
é a obrigação inteira que a D70 criou.

**Correção proposta:** mês inválido é um ESTADO, não um vazio — `aria-invalid` no
campo e uma frase no lugar do bloco (*"Escolha um mês para ver o que muda"*),
distinta de *"nenhum relatório muda de valor"*. Fecha junto do **B278(b)** (campo
de mês com fallback) e do **B263** (erro por campo).
**Não aplicada: muda estado e comportamento do formulário.**
**Dono:** `frontend-developer`.

---

### B312 — no celular o Tab desce até o "Preço" e **volta para cima** no botão de apagar

**Onde:** `editor-de-faixas.tsx:145, 190, 224` — a grade que o conserto do B269
introduziu (`8f29521`).

Posição visual no celular (`< sm`), pelas classes:

```
linha 1 :  [ A partir de ]  [ 🗑 ]
linha 2 :  [ ------- Preço, largura inteira ------- ]
```

Ordem do DOM (e portanto de tabulação): **A partir de → Preço → 🗑**.
Medido em jsdom, com duas faixas:

```
ORDEM FOCÁVEL: [ preco-0, "Remover a faixa que começa em 1",
                 min-1, preco-1, "Remover a faixa que começa em 500", … ]
```

Então quem navega por teclado a 375px: começa no campo de cima à esquerda, **desce
para a linha de baixo**, e o Tab seguinte **sobe** para o botão de apagar da
linha de cima, à direita. **SC 1.3.2** (sequência com significado) e **SC 2.4.3**
(ordem de foco) — e o controle que fica fora de ordem é o **destrutivo**.

**O docblock afirma o contrário**, e é preciso dizer isso porque é o que faria o
próximo leitor não conferir (`editor-de-faixas.tsx:44-47`):

> "A ordem do DOM não muda entre os dois — quem navega por teclado passa por
> 'começa em', 'preço', 'remover', nessa ordem, nas duas larguras."

A ordem do **DOM** de fato não muda. O que muda é a **ordem visual**, e no `sm`
as duas coincidem (`[6.5rem_1fr_auto]`, uma linha só) enquanto no celular não.
A promessa que o comentário faz — o caminho do teclado não muda com a largura da
tela — é justamente a que a grade não cumpre.

**Correção proposta:** no celular, colocar o 🗑 na linha 2 ao lado do preço
(`row-start-2 col-start-2`, com o preço em `col-start-1`), fazendo DOM e visual
coincidirem nas duas larguras — sem mexer na ordem do DOM. É a grade de novo, e
precisa ser vista na tela antes de subir.
**Não aplicada: é layout mobile e precisa de olho, não de `grep`.**
**Dono:** `design-mobile`.

---

### B313 — o selo da regra **em vigor** usa a variante que o DS reserva para "Rascunho"

**Onde:** `historico-de-regras.tsx:77` e `:83`.

`badge.tsx:8-9` escreve o mapa do design system:

> `success` (Pronto), `warning` (Em revisão), `info` (Processando), `neutral` (Rascunho)

E o histórico escolheu:

| Linha | Variante | Papel no DS |
|---|---|---|
| `vigente` — **a regra que vale hoje** | `neutral` | *Rascunho* |
| `corrigida` — **a regra revogada** | `warning` | *Em revisão* |

**Contraste calculado dos dois selos — os dois passam, e isto não é achado de
WCAG:**

| Par | claro | escuro | mín. | |
|---|---|---|---|---|
| `vigente`: `text-2` × fundo (`--muted` 18% + surface) | **7,31:1** | **7,18:1** | 4,5 | ✅ |
| `corrigida`: `warning-strong` × fundo (`--warning` 15% + surface) | **5,06:1** | **7,25:1** | 4,5 | ✅ |
| `vigente`: FUNDO × card (saliência) | 1,28 | 1,40 | — | decoração |
| `corrigida`: FUNDO × card (saliência) | 1,17 | 1,37 | — | decoração |

O achado é de **hierarquia**: a luminância dos dois fundos é quase igual (1,28 ×
1,17), então quem separa as duas linhas é a **matiz** — e a única linha com cor é
a que **não vale**. Numa lista cuja pergunta é *"qual está valendo?"*, o âmbar
puxa o olho para a linha revogada e a resposta certa sai em cinza.

**Correção proposta:** `vigente` → `success` (o papel *Pronto* do DS; medido pelo
B53 em 7,32:1 claro / 7,10:1 escuro), e reavaliar se `corrigida` é *Em revisão* ou
`neutral`. **Não aplicada: é vocabulário de cor do design system — dono de DS
decide, não o gate.**
**Dono:** `design` / `packages/ui`.

---

### B314 — os dois alertas da D70 herdam o B275, e a correção que o gate anterior propôs **não existe**

**Onde:** `custo-dialog.tsx:298` e `:310`, os dois `<Alert>` sem `variant`.

Os dois blocos que a D70 criou para ser impossíveis de ignorar usam a variante
`default` = `border-border bg-surface-2 text-text` (`alert.tsx:11`). Calculado
contra o fundo do diálogo (`DialogContent` é `bg-surface`):

| | claro | escuro |
|---|---|---|
| fundo do alerta × diálogo | **1,10:1** | **1,14:1** |
| borda do alerta × diálogo | **1,18:1** | **1,32:1** |
| texto × fundo do alerta | 15,49:1 ✅ | 12,13:1 ✅ |

E o ícone: o `<TriangleAlert>` é renderizado **sem classe de cor** (conferido no
DOM: `class="lucide lucide-triangle-alert"`), e a variante `default` não define
`[&>svg]:text-*` — então o triângulo de aviso herda `--text` e sai **preto**
(15,49:1). Nenhum canal de cor, nenhuma forma: o aviso é um parágrafo com um
ícone escuro.

**Três pesos semânticos diferentes usam a mesma pintura nesta tela** — o aviso da
env (`page.tsx:249`, que é o B275), *"Isto é uma correção"* e *"N meses mudam de
valor"*. Nada distingue "nota de transição" de "você está prestes a reescrever
relatórios fechados".

> ⚠️ **A correção que o `12-conserta-design-ruim.md` propôs para o B275 —
> `variant="warning"` — NÃO É APLICÁVEL: o `Alert` de `packages/ui` só tem
> `default` e `destructive`.** A variante precisa ser criada, e este gate mediu
> os pares para que ela não nasça reprovando:

| Par (com `--surface-warning`, o token que já existe) | claro | escuro | |
|---|---|---|---|
| fundo × card | **1,11** | **1,22** | ⚠️ a forma vem da **matiz**, não da luminância |
| ícone `--warning` × fundo | **2,94** | 8,14 | ❌ **reprova SC 1.4.11 no claro** |
| ícone `--warning-strong` × fundo | **5,34** | 8,14 | ✅ |
| texto `--text` × fundo | 15,43 | 11,26 | ✅ |

**Ou seja: o ícone tem de ser `--warning-strong`, não `--warning`** — o mesmo
raciocínio que o próprio `theme.css:31-33` já escreveu para o texto do badge.

**Não aplicada: cria variante em componente compartilhado e é decisão de peso
semântico.** **Dono:** `design` / `packages/ui` (junto do B275).

---

### B315 — o campo permanentemente apagado que exibe dado real e pede preenchimento

**Onde:** `editor-de-faixas.tsx:151-167`.

O "A partir de" da **primeira** faixa é `disabled={disabled || i === 0}` — e o
`i === 0` não tem nada a ver com o envio: a primeira faixa **sempre** começa em 1
(`custo-dialog.tsx:185`), então este campo nasce e morre desabilitado.

Mesmo assim ele carrega **`required`** e o `<Label required>` desenha o
asterisco. Medido no DOM: `LABELS: ["A partir de*", "Preço*", "A partir de*", "Preço*"]`,
com `disabled: true, required: true` no primeiro.

**Contraste calculado** — `input.tsx:20` aplica `disabled:opacity-40`, que compõe
o elemento inteiro contra o fundo do diálogo:

| | claro | escuro |
|---|---|---|
| borda normal (`--input-border`) | 3,49:1 | 3,31:1 |
| **borda a 40%** | **1,56:1** | **1,55:1** |
| **o texto "1" a 40%** | **2,48:1** | 3,29:1 |

**Não reprova a 1.4.3** — a norma isenta explicitamente componente de interface
inativo. O achado é que a isenção está guardando **dado de leitura**: o "1" é o
começo da tabela de faixas, a informação que responde *"a partir de quanto vale
este preço?"*, e ela sai a 2,48:1 no tema claro. Somado ao asterisco, a tela dá
uma instrução falsa (preencha) sobre um campo que ninguém pode preencher.

É a mesma família do **B262/B204** (`disabled` como estado visual), mas aqui não
é transitório: é o estado permanente de um em cada dois campos de volume.

**Correção proposta:** o começo da primeira faixa deixa de ser um `<input>` e
vira texto (*"a partir de 1"*), com o `<Label required>` só onde há o que
preencher. **Não aplicada: tira um campo do formulário — muda a árvore de
acessibilidade e desfaz parte do B261, que é achado fechado.**
**Dono:** `design-mobile` / `packages/ui` (junto do B204/B262).

---

## 4. 🔵

### B316 — a regra FUTURA continua sem marca, e agora "sem selo" quer dizer duas coisas opostas

Extensão do **B274** (aberto). `readRegrasDeCusto()` segue sem filtro de período
(`business-data-access.ts:3427-3430` chama `regrasDeCustoParaCalculo()` inteiro),
e a lista continua sob o título "Histórico".

O que a D70 mudou: **agora existe vocabulário de selo**, e a regra futura é a
única linha que não recebe nenhum. Renderizado em jsdom, período exibido
`2026-08`:

| Linha | Texto | Selo | Valor |
|---|---|---|---|
| `2026-10` — **ainda não vale** | "desde Outubro de 2026" | *nenhum* | `text-text` |
| `2026-08` (correção) | "correção de Agosto de 2026" | `vigente` | `text-text` |
| `2026-08` (corrigida) | "desde Agosto de 2026" | `corrigida` | `text-muted line-through` |
| `2026-03` — **não vale mais** | "desde Março de 2026" | *nenhum* | `text-text` |

**A primeira e a última linha saem tipograficamente idênticas**, e uma é
"o preço de outubro" enquanto a outra é "o preço que valia até março". A futura
fica no **topo** da lista, que é onde o olho procura o que vale agora.

**Correção:** a do B274 (selo "a partir de outubro", ou dois blocos), agora com o
argumento a mais. **Dono:** `frontend-developer` + produto.

### B317 — até três regiões vivas **assertivas** no mesmo diálogo

`Alert` de `packages/ui` traz `role="alert"` embutido (`alert.tsx:41`), que é
`aria-live="assertive"` + atômico. Medido em jsdom, escolhendo um mês que já tem
regra:

```
ALERTS(2026-08): 2
  "Isto é uma correção. A regra atual de Agosto de 2026 continua registrada…"
  "1 mês(es) já fechado(s) mudam de valor: Agosto de 2026 (era R$ 0,85)."
```

Mais o erro de envio, que é a terceira — e é a única em que o `role="alert"` está
certo (é o padrão do B165, e recebe o foco).

Os dois da D70 **se refazem a cada mudança do campo de mês**, e no Chrome as
setas do widget mudam o valor passo a passo. É o **espelho do B268**: lá,
assertivo demais para conteúdo que nunca muda; aqui, assertivo para conteúdo que
muda enquanto a pessoa mexe no campo. Nenhum dos dois é urgência — são
consequência.

**Correção proposta:** um contêiner único de consequência com
`aria-live="polite"` e `role={undefined}`, reservando `role="alert"` ao erro.
Fecha junto do **B268**.

### B318 — três linhas do `BUGS.md` dizem "aberto" e estão fechadas (ou meio fechadas) no código

Foi a maior fonte de ruído desta sessão e o **B297** já registrou o padrão. Ao
conferir cada achado das duas rodadas anteriores contra `a62ffd8`:

| ID | Linha diz | Está |
|---|---|---|
| **B272(b)** | *"aberto com o B269"* — e o B269 está fechado | **fechado** — `editor-de-faixas.tsx:235` é `size-11` (44px) no celular |
| **B273** | *"aberto — produto"* | **fechado** — `page.tsx:139-145` acrescentou o `sufixo` *"acima do estimado"* / *"abaixo do estimado"* e `Math.abs` no número (`page.tsx:203-205`) |
| **B271** | *"aberto — produto + `frontend-developer`"* | **meio fechado** — o `capitalize` sumiu de `custos/` (a maiúscula foi para `nomeDoMes`); segue aberto **só** em `painel-financeiro.tsx:117,118,121,129,130`, que é o trecho pré-existente que o gate anterior declarou fora de escopo. ⚠️ E o conserto criou o **B309** |

**Um acabamento a mais, que não vira ID:** o botão de remover é `size-11 sm:size-9`
(44 → **36px**), enquanto todos os outros botões do diálogo são `h-11 sm:h-10`
(44 → 40px). Passa folgado na SC 2.5.8 (24px); é divergência de ritmo com os
irmãos da mesma tela, e cabe ao dono do B312 alinhar de passagem.

---

## 5. O que foi exercido e **passou**

- **B269 fechado** — a coluna do preço vai de 12px para **214px** de interior a
  320px, por aritmética sobre as classes (§1). O `items-end` e a escada saíram.
- **B272(b) fechado** — 40 → 44px no celular.
- **B276 fechado** — `text-overline uppercase text-text-2` nos três rótulos do
  `Numero` **e** no `<h3>` do histórico novo (conferido no DOM:
  `<h3 class="text-overline uppercase text-text-2">Histórico</h3>`). O componente
  novo nasceu já no vocabulário do `KpiCard`, que é o que o B150 pedia.
- **B273 fechado** — o percentual saiu de `+18%` cru para `18% acima do estimado`,
  com a palavra em `text-small font-normal text-text-2` ao lado do número.
- **Contraste dos blocos NOVOS: nenhuma reprovação.** Os dois selos (§B313), o
  valor riscado (`--muted`: **5,63:1** claro / **7,52:1** escuro) e o texto dos
  dois alertas (15,49:1 / 12,13:1) passam a AA. **O riscado não é canal único** —
  o selo "corrigida" carrega a mesma informação em texto, que é a regra do
  `badge.tsx` (*"sempre cor + TEXTO"*) cumprida.
- **Nenhuma cor crua, nenhum espaçamento cru** nos cinco arquivos do escopo —
  `grep` por `#hex`/`rgb(`/`hsl(` volta vazio (regra 6 do `AGENTS.md`). O único
  valor arbitrário continua sendo `max-h-[90dvh]` no call-site do diálogo, que é
  o **B209.1**, ainda redundante com a base do primitivo (`dialog.tsx:43` já o
  traz).
- **`ml-auto text-right` + `tabular-nums` na coluna de dinheiro do histórico
  novo** — a receita do B202/B152, mantida no componente que nasceu depois.
- **`min-w-0` no rótulo de cada linha** — o par do `ml-auto`, também mantido.
- **B260 fechado e não regrediu** — `remover()` leva o foco para "Acrescentar
  faixa" sob `requestAnimationFrame` (`editor-de-faixas.tsx:118-120`).
- **B261 fechado e não regrediu** — os quatro `<input>` do editor têm `required`.
  (O atributo HTML já mapeia para `aria-required` na árvore de acessibilidade;
  não falta atributo ARIA explícito. A ressalva é o **B315**, que é sobre o campo
  desabilitado, não sobre o `required`.)
- **`aria-describedby` sem órfão** nos blocos novos — os alertas da D70 não
  declaram `id` nem são referenciados, então não há referência quebrada a criar.
- **`nomeDoMes` não derruba mais o diálogo** (B302) — conferido nas seis entradas
  da tabela do B311: `""`, `abc`, `2026-4`, `2026-13` renderizam sem lançar.
- **O erro de envio continua com `role="alert"` + `ref` + `tabIndex={-1}` e foco**
  — a metade boa do B165, intacta.
- **"Cancelar" no rodapé** (B156) ✅ · **envio não nasce inerte** (B164) ✅ ·
  **`loading` em vez de `disabled` no "Salvar"** (B161) ✅.
- **`prefers-reduced-motion`** — os blocos novos não animam nada; o corte global
  do `theme.css` cobre.
- **Semântica dos blocos novos** — `<ul>/<li>` no histórico com `key={r.id}`
  (chave estável, ao contrário do editor — ver B264), `<h3>` no lugar certo da
  árvore, ícones com `aria-hidden`.

---

## 6. Correções aplicadas nesta rodada: **nenhuma**, e por quê

O portão da skill manda aplicar 🔴/🟡 **de polish, sem mudar comportamento**.
Cada um dos sete 🟡 acima falha nesse teste, e o gate prefere dizer isso a
inventar uma mudança para ter o que listar:

| Achado | Por que não é polish |
|---|---|
| B309 | copy, e o conserto exige mover uma trava verde (`custos-formato.test.ts`) |
| B310 | copy sobre a frase central da D70 |
| B311 | acrescenta estado de erro ao formulário — comportamento |
| B312 | layout mobile; precisa ser visto na tela, e este gate não vê tela (§0) |
| B313 | vocabulário de cor do design system — dono de DS |
| B314 | cria variante em `packages/ui`, componente compartilhado |
| B315 | tira um campo do formulário e desfaz parte do B261, que é achado fechado |

**Nenhum arquivo de produção foi tocado.** A árvore está exatamente como estava
em `a62ffd8` no escopo auditado.

`pnpm --filter admin test` — **972/972**, antes e depois. A sonda temporária foi
removida da árvore (§7).

---

## 7. Como reproduzir

A sonda é um arquivo de teste **descartável**, guardado fora do repositório em
`…/scratchpad/probe12-rerun/sonda-d70.test.tsx`. Ela só imprime — não afirma —
por decisão explícita: um teste que sempre passa é a armadilha que o **B299**
acabou de custar quarenta minutos a este projeto, e evidência de gate não deve
virar trava que absolve.

```
cp …/scratchpad/probe12-rerun/sonda-d70.test.tsx apps/admin/test/
cd apps/admin && ./node_modules/.bin/vitest run test/sonda-d70.test.tsx
rm apps/admin/test/sonda-d70.test.tsx      # ⚠️ não comitar
```

### ⚠️ Nota de convivência — a árvore estava sendo mutada por outra corrida

No fim desta auditoria o `git status` acusou
`apps/admin/app/(admin)/clientes/[tenantId]/_components/timeline.tsx` modificado,
com um `hidden` acrescentado ao `<p>` de `AvisoDeInicio()` (`:517`). **Não foi
este gate**, e tem cara de mutação em andamento do **B308** (a reemissão do gate
de features do sprint 10, que cita exatamente esse aviso). Fica registrado e
**não foi revertido** — desfazer trabalho de outra corrida é pior que conviver
com ele.

O que isso obriga a declarar:

- **O escopo auditado está intocado.** `git diff` sobre
  `apps/admin/app/(admin)/financeiro/`, `packages/ui` e `packages/contracts`
  volta **vazio**. Nenhum achado deste relatório foi lido do working tree.
- **A contagem de testes atravessou a mutação.** 972/972 antes e 972/972 depois,
  com o `hidden` presente na segunda rodada — o que é sinal para o **B308**, não
  para este gate, e está anotado aqui só para quem for lê-lo não achar que veio
  daqui.

O cálculo de contraste está em `…/scratchpad/contrast.mjs` e `c2.mjs`:
`color-mix(in srgb, A p%, B)` resolvido como mistura linear dos canais sRGB
codificados (que é o que a especificação define), e a razão pela fórmula da WCAG
2.1 sobre os tokens lidos de `packages/ui/src/styles/theme.css`.

---

## 8. Achados, resumidos para o dono decidir

| ID | Sev | Uma linha | Dono |
|---|---|---|---|
| **B309** | 🟡 | O conserto do B271 pôs maiúscula no meio de frase nos 8 usos de `nomeDoMes` | produto + `frontend-developer` |
| **B310** | 🟡 | O mês CORRENTE é anunciado como "já fechado" — e é o valor padrão do campo | produto + `frontend-developer` |
| **B311** | 🟡 | Cinco entradas de mês produzem a mesma tela vazia; ausência de aviso lê-se como "nada muda" | `frontend-developer` |
| **B312** | 🟡 | No celular o Tab desce ao "Preço" e volta para cima no botão de apagar (SC 1.3.2/2.4.3) | `design-mobile` |
| **B313** | 🟡 | `vigente` usa a variante que o DS reserva para "Rascunho"; a cor está na linha revogada | `design`/`packages/ui` |
| **B314** | 🟡 | Os dois alertas da D70 a 1,10:1 do fundo, ícone preto — e o `Alert` não tem a variante `warning` que o B275 propôs | `design`/`packages/ui` |
| **B315** | 🟡 | Campo permanentemente `disabled` exibindo dado a 2,48:1, com asterisco de obrigatório | `design-mobile`/`packages/ui` |
| **B316** | 🔵 | Regra FUTURA no topo do "Histórico" sem selo, idêntica a uma regra vencida | `frontend-developer` + produto |
| **B317** | 🔵 | Até 3 `role="alert"` assertivos no mesmo diálogo, dois refeitos a cada digitação | `frontend-developer` |
| **B318** | 🔵 | B272(b) e B273 fechados dizendo "aberto"; B271 fechado pela metade | `docs-writer` |

**Ainda abertos das rodadas anteriores, reconferidos e confirmados abertos:**
B262, B263, B264, B265, B266, B267, B268, B270, B274, B275, B277, B278(a)(b).

**Fechados desde `3d1e41c`:** B260, B261, B269, B272(a)(b), B273, B276, B302.

**Zero 🔴 em aberto.** O B307 pode fechar: o veredito do sprint 12 está
reassinado sobre a árvore entregue.
