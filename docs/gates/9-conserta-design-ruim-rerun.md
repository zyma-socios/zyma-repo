# Sprint 9 · `conserta-design-ruim` — RERODADA

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🔴 **REPROVA — 1 🔴, 8 🟡, 1 🔵.** Dos onze consertos encomendados, **oito fecharam**, um fechou por outra mão, **dois passaram pela metade** — e um deles abriu o 🔴 desta rodada. **1 correção aplicada** (B202) |
| **Encomendado contra** | `dev` @ `bd4bcb8` |
| **Terminado contra** | `dev` @ `f01a208` — **a árvore avançou no meio da rodada** (ver o quadro de convivência) |
| **Escopo** | `apps/admin/app/(admin)/financeiro/` + o que a D69 acrescentou · `PageHeader`, `KpiCard/KpiGrid` e `Button`/`Tabs` como régua |
| **Régua** | `docs/DESIGN-ADMIN.md §A7` · `docs/design-system-app.md` + `theme.css` · `padroes-ui` · WCAG 2.1 AA |
| **Relatórios anteriores** | `9-conserta-design-ruim.md` (11 achados) · `9-acessibilidade.md` (3 aplicados, 7 abertos) |

---

> ## ✅ O QUE MUDOU DESDE A RODADA ANTERIOR: **A TELA FOI ABERTA E MEDIDA**
>
> O relatório de 13/08 disse, na cara, que a auditoria estava pela metade porque
> o painel vive atrás de `requireAdminContext()` com 2FA e não havia sessão. Esta
> rodada **não** repetiu isso.
>
> Foi montada uma sonda com **o CSS compilado do próprio `apps/admin`**
> (`.next/static/chunks/00-jxz410liix.css`) e **as fontes Inter reais do
> `next/font`** do repositório, servida em `localhost` e medida no navegador em
> **320 / 360 / 375 / 640 px**. As classes que faltavam no bundle de 13/08
> (`min-h-40/56/96`, `sm:h-10`, `sm:h-8`, `sm:col-auto`, `sm:inline`) foram
> acrescentadas à mão com os valores canônicos do Tailwind, e **só elas**.
>
> **Consequência direta:** a estimativa de glifos que o relatório anterior marcou
> como o seu único ponto fraco (B151, *"≈180px, e a largura dos glifos é
> estimada"*) agora tem número medido — **177,0px** — e a conclusão inverteu de
> "provavelmente estoura" para "estoura, e o conserto encurtou o rótulo errado".
>
> **Não verificado, e ninguém deve fingir que foi:** captura de tela (o painel do
> navegador não estava sendo exibido, então não compõe quadros), teclado virtual
> sobre o diálogo, `dvh` real no Safari iOS, e leitor de tela.

---

> ## ⚠️ QUADRO DE CONVIVÊNCIA — A ÁRVORE MUDOU DEBAIXO DESTE GATE
>
> | | |
> |---|---|
> | `git log` no início | `bd4bcb8` |
> | `git log` no fim | `f01a208` — *"abas, busca e paginação nas movimentações do mês"* |
> | Arquivos que o novo commit mexeu | `movimentacoes.tsx` **(novo, 274 linhas)** · `lista-de-repasses.tsx` **(novo)** · `painel-financeiro.tsx` (176 linhas) · `importar-receita-button.tsx` · `lista-de-lancamentos.tsx` · `packages/ui/pagination.tsx` |
>
> Além do commit, **duas mutações de outra sessão foram flagradas em voo** e
> revertidas segundos depois: `{null /* MUTACAO M1 */}` no lugar de
> `<ImportarReceitaButton />` em `acoes.tsx`, e `kind: "CUSTO"` fixo no lugar de
> `kind: eReceita ? …` em `lancamento-dialog.tsx`. Nenhuma das duas entrou neste
> relatório como achado — são a campanha de mutação do `testar-sistema:features`.
>
> **Cada achado abaixo diz contra qual commit vale.** Onde o novo commit fechou
> ou mudou o achado, está dito.
>
> ### 📌 Correção de atribuição no `BUGS.md`
>
> O **B213**, aberto pelo `testar-sistema:features` nesta mesma noite, atribui a
> reescrita das abas à *"rerodada do `conserta-design-ruim`"*. **Não foi este
> gate.** Esta rodada não escreveu uma linha de `movimentacoes.tsx`,
> `lista-de-repasses.tsx` ou `pagination.tsx`, e não tocou no rótulo do botão da
> 9.2 nem na frase de resultado da importação. A única escrita desta rodada está
> listada em "Correções aplicadas", e é uma linha. O diagnóstico de PROCESSO do
> B213 continua correto e este gate o subscreve — só o autor está trocado.

---

## 1. Os onze consertos, um a um

| Achado | O que foi aplicado | Veredito |
|---|---|---|
| **B150** 🔴 | `KpiCard`/`KpiGrid`, `Indicador` apagado | ✅ **FECHADO.** Zero ocorrência de `Indicador`; `KpiGrid columns={3}`; a Margem usa `semComparacao` de verdade, com o ícone `Info` que ela traz; o rótulo herdou o `uppercase` e o painel voltou a ter **um** vocabulário. Efeito colateral herdado do componente compartilhado: **B205** |
| **B151** | Três ações no slot `actions`; "Lançar custo" → "Lançar" | ⚠️ **METADE.** A parte 1 (ações fora do `<div>` solto) fechou e está certa. A parte 2 **não**: o rótulo que encolheu foi o que já sobrava 65,1px, e o que não cabia — "Registrar repasse", 177,0px numa coluna de 167,5px — **não foi tocado** (**B201**). E a mudança de casa **criou** o 🔴 desta rodada (**B200**) |
| **B152** | `min-w-0` + `ml-auto text-right`, "nos cinco lugares" | ⚠️ **QUATRO DE CINCO.** A linha "Resultado" perdeu o `justify-between` e **não ganhou nada no lugar**: o total do relatório virou o único valor fora da coluna de dinheiro, 42px à esquerda dela (medido). Regressão do próprio conserto — **B202, corrigido nesta rodada** |
| **B153** | `h-11 sm:h-10` / `h-11 sm:h-8` | ⚠️ **SETE DE OITO em `bd4bcb8`**: o `ImportarReceitaButton` ficou com 40px ao lado de dois irmãos de 44px, na mesma faixa. **Fechado em `f01a208`**, por outra mão. Os oito alvos estão hoje ≥44px |
| **B154** | 2º card, faixa de ações, `min-h-*` | ❌ **NÃO FECHA — ver B203.** `min-h-*` num `<div>` **vazio** é idêntico a `h-*` (não há filho para esticar): a troca não mudou um pixel. Os números seguem curtos, e desde `f01a208` o esqueleto descreve dois cards que viraram um |
| **B156** | "Cancelar" nos três rodapés | ✅ **FECHADO.** Os três têm; o `DialogFooter` é `flex-col-reverse` no mobile, então os dois botões esticam à largura do diálogo com 44px de altura. A raiz (o X dentro do scroller) segue intocada **de propósito**, e o "Cancelar" a torna inofensiva aqui |
| **B164** | Valida no envio, erro por campo | ✅ **FECHADO** nos três. Nenhum envio nasce `disabled`; a guarda `if (isPending) return;` cobre a reentrância |
| **B165** | `focarPrimeiroErro` | ✅ **FECHADO** nos três, com `ORDEM` visual explícita, `requestAnimationFrame` e o `Alert` recebendo `ref` + `tabIndex={-1}` para o caso sem campo culpado |
| **B166** | `aria-busy` no lugar de `disabled`; `GATILHO_PENDENTE` exportado | ⚠️ **METADE.** O foco e a borda voltaram, a duplicata sumiu, a constante está exportada com o porquê. Mas ela age em `[&>span]` e `[&>svg]` — e um `<input>` **não tem filho**. Os sete campos ficaram com `aria-busy` e **zero** sinal visual de "salvando" (**B204**) |
| **B167** | `aria-label` no estorno | ✅ **FECHADO.** Categoria + valor + data, montados do mesmo dado da linha |
| **B168 / B169** | `htmlFor` no `Select`; `aria-live` no esqueleto | ✅ **FECHADOS.** `Label htmlFor={catId}` + `SelectTrigger id` (o clique no rótulo abre o seletor); `role="status" aria-live="polite"` num `<span class="sr-only">` |

**Placar: 8 fechados · 1 fechado por outra mão · 2 pela metade · 1 que não fecha.**

---

## 2. 🔴

### B200 — o título da página é desenhado POR CIMA do botão "Lançar" entre 640px e 668px

**Onde:** `page.tsx:70-74` + `_components/acoes.tsx:32` + `_components/page-header.tsx:140`.

**Medido, em `bd4bcb8`, viewport 640px:**

| | |
|---|---|
| `<h1>Financeiro</h1>` | `left 24 → right 178` (154,0px) |
| Botão "Lançar" | `left 100,5 → right 202,9` |
| **Sobreposição** | **77,5 × 34,5 px** — mesma faixa vertical, `top 32` nos dois |
| Coluna do título | **60,5px** |
| Descrição | **210px de altura** (≈10 linhas numa coluna de 60px) |

**Em `f01a208`** o rótulo da 9.2 encolheu para "Buscar receita" e a faixa caiu de
515,5px para 451,0px. **O defeito não sumiu, encolheu:** a sobreposição é de
**13,0 × 34,5 px** e a faixa quebrada passou a ser **640px ≤ largura < 669px** —
que inclui **667px, o iPhone SE/6/7/8 deitado**.

**A mecânica, e é por isso que nenhuma classe da tela resolve:**

1. O slot de ações do `PageHeader` é `flex w-full shrink-0 … sm:w-auto`.
   `shrink-0` significa que ele **nunca cede** largura.
2. `FinanceiroAcoes` vira `sm:flex` **sem `flex-wrap`**, com três botões
   `whitespace-nowrap` — largura mínima 451,0px, inegociável.
3. Sobra para o título `largura − 48 − 16 − 451 = largura − 515`. O `<h1>` é item
   de um flex **sem `min-w-0`**, então `break-words` não age e ele estoura a
   própria coluna em vez de quebrar.

**Quatro consertos foram testados na sonda, no navegador, a 640px:**

| Tentativa | Coluna do título | Sobrepõe? |
|---|---|---|
| `+ sm:flex-wrap sm:justify-end` na faixa | 60,5px | **sim** |
| `sm:contents` na faixa | 60,5px | **sim** |
| Só tirar `shrink-0` do `PageHeader` | 60,5px | **sim** |
| **Tirar `shrink-0` + deixar a faixa quebrar** | **280,2px** | **não** ✅ |

**Só o quarto funciona, e ele mexe no `PageHeader` — que serve outras seis
telas.** Por isso **não foi aplicado**: sai do polish e entra em decisão de
componente compartilhado.

**Correção proposta (1 linha, para o dono do código decidir):** tirar `shrink-0`
do slot de ações do `PageHeader` e acrescentar `sm:flex-wrap` a
`FinanceiroAcoes` — com regressão conferida nas outras cinco telas que usam
`actions`. Alternativa sem tocar no compartilhado: encurtar dois rótulos (ver
B201), o que derruba a faixa para ≈388px e resolve a mesma aritmética.

**Dono designado:** `frontend-developer` (é mudança de layout, não de acabamento).

---

## 3. 🟡

### B201 — "Registrar repasse" não cabe na coluna, e o conserto encurtou o rótulo que sobrava

**Onde:** `repasse-dialog.tsx:152-160` dentro de `acoes.tsx:32`. **Vale nos dois commits.**

**Medido em 375px** (`main px-4` → 343px; `grid-cols-2 gap-2` → colunas de 167,5px):

| Botão | Texto | Ícone | `gap` | `px-4` | Borda | **Precisa** | Coluna | **Folga** |
|---|---|---|---|---|---|---|---|---|
| "Lançar" | 46,4 | 16 | 8 | 32 | 0 | **102,4** | 167,5 | **+65,1** |
| "Registrar repasse" | 119,0 | 16 | 8 | 32 | 2 | **177,0** | 167,5 | **−9,5** |

O `Button` é `whitespace-nowrap` **e** `justify-center`, então o excesso não
corta nem rola: **come o `px-4` pelos dois lados.**

| Largura | Coluna | Padding lateral efetivo |
|---|---|---|
| 375px | 167,5 | **12,3px** (era 16) |
| 360px | 160,0 | **8,5px** — quase metade do token |
| 320px | 140,0 | **o rótulo cruza a borda do botão** |

E o `grid-cols-2` é `minmax(0, 1fr)`: a coluna **não cresce**.

**O que torna isto um achado de rodada, e não uma repetição:** o conserto do B151
encurtou **"Lançar custo" → "Lançar"** — o botão que já tinha 65,1px de folga — e
deixou intacto o único que não cabia. A tela ficou com o rótulo mais vago no
lugar mais largo e o mais longo no lugar mais apertado.

**Correção proposta:** "Repasse" (fecha 375, 360 e 320 de uma vez), ou uma coluna
só abaixo de `sm`. **Não aplicada: é copy, e copy é do produto.**

### B202 — o total do relatório saiu da coluna de dinheiro · **CORRIGIDO NESTA RODADA**

**Onde:** `relatorio-card.tsx:52-64`. Regressão introduzida pelo conserto do B152.

O conserto trocou `justify-between` por `min-w-0` + `ml-auto text-right` em
quatro dos cinco lugares. No quinto — a linha **Resultado** — ele **removeu o
`justify-between` e não pôs o `ml-auto`**. Resultado medido em 375px:

| Linha | Borda direita do valor |
|---|---|
| "Entrou" | **334px** |
| "Saiu" | **334px** |
| **"Resultado"** | **292px** — 42px à esquerda da coluna |

O `justify-between` antigo pelo menos alinhava à direita **quando cabia**. O
estado depois do conserto é pior que o estado antes: o total — o número que a
pessoa veio ver, em `text-h3` — ficou colado no rótulo, **sempre**, nas duas
larguras e nos dois temas. Numa tela cujo trabalho é comparar números entre
linhas, é o pior lugar possível para quebrar a coluna.

**Aplicado:** `min-w-0` no `<dt>` e `ml-auto text-right` no `<dd>` — a mesma
receita das outras quatro linhas. Verificado na sonda: desalinhamento **42px →
0px**.

### B203 — o esqueleto não ficou mais parecido; ele só trocou o nome da propriedade

**Onde:** `loading.tsx`.

**(a) `min-h-*` não faz o que o docblock diz que faz.** O comentário justifica a
troca com *"a altura real depende de quantas categorias e ressalvas o mês tem, e
chutar número exato erra sempre para algum lado"*. Mas os `<Skeleton>` são
**divs vazios**: sem filho, `min-height` **é** a altura. `min-h-40` e `h-40`
renderizam o mesmo pixel. A troca não mudou nada — é o mesmo chute com outro
nome.

**(b) O chute continua curto.** Medido em 375px:

| Faixa | Esqueleto | Real | Δ |
|---|---|---|---|
| Cabeçalho | 168,0 | 192,5 | **−24,5** |
| Navegação de mês | 100,0 | 100,0 | **0** ✅ |
| KPIs (3 empilhados) | 512,0 | 585,4 | **−73,4** |
| Relatórios (2 empilhados) | 784,0 | 851,6 | **−67,6** |

**≈165px de salto para baixo**, a cada clique de mês (`force-dynamic`), antes
mesmo das listas.

**(c) Desde `f01a208` a estrutura está errada de novo.** O esqueleto desenha
**dois** cards no pé (`min-h-56` + `min-h-40`); a tela tem **um** card de abas de
**558px**. E desenha a navegação antiga (`flex-wrap` com dois blocos de `w-32`)
quando a real virou uma barra `justify-between` de três posições. É o defeito
original do B154, reintroduzido pelo commit seguinte.

**(d) Uma ironia útil:** o esqueleto desenha a faixa de ações com **três `h-11`**
— a altura **certa**, que a tela real não tinha em `bd4bcb8` (o botão da 9.2
estava com 40px). Quando o esqueleto e a tela discordam, vale conferir qual dos
dois está errado.

**Correção proposta:** o esqueleto passa a ser feito das **cascas reais**
(`<Card>` com `CardHeader`/`CardContent` e `<Skeleton>` só nos textos), em vez de
retângulos de altura adivinhada — aí ele acompanha a tela de graça. Enquanto
isso não vem, `min-h-44 sm:min-h-40` nos KPIs e um card só no pé. **Não
aplicada: é reescrita do arquivo, não acabamento.**

### B204 — os sete campos do formulário perderam o sinal visual de "salvando"

**Onde:** `pendente.tsx:29`, aplicado em `lancamento-dialog.tsx:257`; e os campos
em `:288-406`, `repasse-dialog.tsx:189-276`, `lista-de-lancamentos.tsx`.

`GATILHO_PENDENTE` é `aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70`
— nasceu para o `SelectTrigger`, que **tem** um `<span>` dentro. Um `<input>` é
elemento vazio: não tem `[&>span]` nem `[&>svg]` para atenuar. E o
`GATILHO_PENDENTE` sequer está nos `<Input>`; eles levam só `aria-busy={isPending}`,
e nem o `Input` nem o `Button` de `packages/ui` têm regra de estilo para
`aria-busy`.

Saldo do conserto do B166: **quem usa leitor de tela ganhou** (o `aria-busy` é
anunciado e o foco parou de cair, que era o 🔴). **Quem enxerga perdeu**: antes o
`disabled:opacity-40` dizia "estou salvando" — feio, com a borda a 1,50:1, mas
dizia. Agora os sete campos ficam **idênticos** durante a espera, e o único sinal
é o spinner do botão de envio, que no mobile está abaixo da dobra num formulário
de sete campos.

**Correção proposta:** uma regra `aria-busy` no `Input` de `packages/ui` que
atenue **o texto e o cursor, nunca a borda** (`aria-busy:text-muted
aria-busy:cursor-progress`), com o mesmo docblock do `pendente.tsx`. **Não
aplicada: é o componente compartilhado, e é escolha de tratamento visual.**

### B205 — a faixa de KPIs vira três colunas de 187px entre 640px e 767px

**Onde:** `kpi-card.tsx:177-182` (`KPI_GRID[3] = "grid-cols-1 sm:grid-cols-3"`),
consumido por `painel-financeiro.tsx`.

Medido a **640px**: colunas de **186,7px**, cards de **251,6px de altura** — três
torres estreitas de texto. O próprio docblock do componente registra a régua, na
variante de 4 colunas: *"1 por linha no celular de propósito: o card tem delta +
linha extra e NÃO cabe na variante compacta em ~165px"*. 186,7px é o mesmo
problema com 20px a mais, e os cards do Financeiro têm **exatamente** o que a
nota descreve — nota do `semComparacao` com ícone, e `hint` de duas linhas.

Não é defeito criado pelo B150 — é a consequência de reusar o componente certo, e
é melhor que o `Indicador` privado. Mas passou a aparecer nesta tela porque é
aqui que os três cards têm nota longa.

**Correção proposta:** `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` no `KPI_GRID[3]`,
conferindo as outras telas que o usam. **Não aplicada: componente compartilhado.**

### B206 — a D69 batizou a mesma data de dois jeitos, e a tela mostra o errado

**Onde:** formulário em `lancamento-dialog.tsx:361-363` e `:395-396`; leitura em
`lista-de-lancamentos.tsx:121` e `:128`.

Com `CONTRATO_DIRETO` escolhido, o formulário chama os campos de **"Data do
recebimento (caixa)"** e **"Data do serviço (competência)"** — e está certo: é
dinheiro que entra. A lista, que foi escrita quando todo lançamento manual era
custo, imprime a mesma data como:

```
+ R$ 24.000,00
Contrato anual fechado por fora, pago em boleto
pago em 14/08/2026 · consumido em 14/02/2027 · Clínica São Lucas
```

**"pago em"** e **"consumido em"** ao lado de um `+` verde, num painel em que o
sujeito implícito é a Zyma. Quem digitou "recebimento" lê "pago" na linha
seguinte. E o `supplier` — rotulado "Cliente" no formulário — cai no mesmo slot
sem rótulo em que os fornecedores aparecem.

**A D69 não criou o problema sozinha:** as receitas importadas do Stripe já
liam "pago em". Mas eram um dado de máquina que ninguém digitava; agora os sócios
digitam um rótulo e leem outro, no mesmo mês, na mesma tela.

**Correção proposta:** a linha de datas olha `l.kind` — "recebido em"/"prestado
em" para RECEITA, "pago em"/"consumido em" para CUSTO; e o `supplier` ganha
prefixo ("cliente:" / "fornecedor:"). **Não aplicada: é copy e é regra de
produto.**

### B207 — a maior seção da página ficou sem título · *superfície nova (`f01a208`)*

**Onde:** `movimentacoes.tsx:150-256`.

A reescrita trocou dois `<Card>` com `CardTitle as="h2"` — *"Lançamentos do mês"*
e *"Repasses registrados"* — por um card único com abas. Os dois `<h2>`
**sumiram** e não foram substituídos: `TabsTrigger` é `<button>`, não cabeçalho.
O card de 558px que ocupa o pé da página **não tem título nenhum**, e a árvore de
cabeçalhos ficou `h1` → `h2` (relatórios) → `h3` ("Por categoria") → nada.

Consequências: quem navega por cabeçalhos não alcança a maior seção da tela; e a
frase que explicava por que a lista não é redundante com o quadro por categoria
(*"Três recargas no mesmo mês são três linhas"*) perdeu o título que a
ancorava — virou legenda de coisa nenhuma.

O `<Pagination>` também ficou **fora** do `<Tabs>`, então não pertence ao painel
que pagina.

**Correção proposta:** `CardHeader` com `CardTitle as="h2"` ("Movimentações do
mês") acima da barra de abas, e o `Pagination` dentro de cada `TabsContent`.

### B208 — a barra de abas estoura a largura útil do card no celular · *superfície nova (`f01a208`)*

**Onde:** `movimentacoes.tsx:154-169`.

`TabsList` é `inline-flex` e `TabsTrigger` é `whitespace-nowrap`; os dois selos de
contagem são `Badge` (`px-2.5`, `text-xs`, `whitespace-nowrap`). Medido em 375px,
card de 343px com `p-6` → **295px úteis**:

| Contagem em "Lançamentos" | `TabsList` | Sobra |
|---|---|---|
| `3` | 287,3 | +7,7 |
| `128` | **299,9** | **−4,9** |
| `1.284` | **311,7** | **−16,7** |

A partir de **três dígitos** a barra invade o `padding` direito do card e deixa de
alinhar com a lista abaixo. Em **360px** (a largura Android mais comum) o card tem
280px úteis e ela estoura **já com um dígito**. Não gera rolagem horizontal na
página — o excesso é absorvido pelo padding —, mas a régua da barra e a da lista
deixam de coincidir, que é a coisa que abas existem para fazer.

E a contagem é `lancamentos.length`, o mês **inteiro**: quatro dígitos é cenário
real num mês movimentado.

**Correção proposta:** `TabsList` com `w-full` e `TabsTrigger` com `flex-1
min-w-0`, ou os selos só a partir do `sm`.

---

## 4. 🔵

### B209 — quatro acabamentos, nenhum bloqueante

1. **`max-h-[90dvh] overflow-y-auto` ainda duplicado no call-site** —
   `lancamento-dialog.tsx:232` e `repasse-dialog.tsx:162`. As duas classes já
   estão na base do `DialogContent` (`packages/ui/dialog.tsx:42`); o `cn`
   deduplica e o resultado é **byte a byte o mesmo**. Era o B157, e ele nunca
   entrou na lista aprovada. Custo: a próxima pessoa achar que a tela precisou
   sobrepor o primitivo e não mexer nele por medo.
2. **`sm:col-auto` é classe morta** — `acoes.tsx:35`. Do `sm` para cima o pai
   vira `flex`, e propriedade de grid não se aplica a item de flex.
3. **Indentação quebrada** — `lista-de-lancamentos.tsx`, a linha
   `l.source === "MANUAL" && (` está na **coluna 0**, no meio de um bloco
   indentado a 8. Resíduo visível de edição apressada.
4. **Dois textos da D69, e uma mensagem que não combina com o rótulo:**
   "Lançar" é verbo sem objeto numa faixa com "Registrar repasse" e "Buscar
   receita" (sugestão: "Novo lançamento") · o `placeholder` do Motivo em receita
   diz *"…pago em boleto"*, quando quem pagou foi o cliente · e
   `dataSchema("Data do pagamento (caixa)")`
   (`company-ledger.ts:105-106`) devolve uma mensagem que **nomeia um campo que a
   tela não mostra** quando a categoria é receita — hoje quase inalcançável,
   porque a validação do cliente pega data vazia antes, mas o docblock declara
   que toda mensagem daquele arquivo **é texto de interface**.

---

## 5. Contraste dos elementos novos — MEDIDO, tudo passa

Cores lidas do DOM renderizado (`getComputedStyle`), nos dois temas, e o par que
importa é `--surface` — que é o fundo tanto do `Card` quanto do `DialogContent`.

| Elemento novo | Claro | Escuro | Mín. | |
|---|---|---|---|---|
| Erro por campo (`text-xs text-danger`) | **6,46:1** | **10,07:1** | 4,5 | ✅ |
| "Entra como RECEITA/CUSTO" (`text-xs text-muted`) | **5,63:1** | **7,52:1** | 4,5 | ✅ |
| `*` do `<Label required>` (`text-danger`) | **6,46:1** | **10,07:1** | 4,5 | ✅ |
| `hint` do `KpiCard` (`text-small text-muted`) | **5,63:1** | **7,52:1** | 4,5 | ✅ |

**Nenhuma cor crua** nos arquivos novos e alterados. Único valor arbitrário
continua sendo `max-h-[90dvh]`, e ele é redundante (B209.1).

---

## 6. O que passou, e vale registrar

- **O 🔴 da rodada anterior fechou de verdade.** `KpiCard`/`KpiGrid` no lugar do
  `Indicador`, `semComparacao` usada como prop e não reimplementada, e o painel
  voltou a ter um vocabulário só. É o achado mais caro da lista anterior e é o
  mais bem resolvido.
- **A navegação de mês de `f01a208` é um ganho medido.** Barra de três posições,
  mês abreviado no celular e por extenso do `sm` para cima: em 375px as setas
  ficam nas bordas (43,7px e 45,8px de largura, 44px de altura), com 72px de
  respiro dos dois lados do mês. **Zero quebra de linha** — que era o defeito que
  a substituiu. E o `aria-label` diz o mês por extenso mesmo quando a tela mostra
  "jul.".
- **Alvos de toque: 8 de 8** ≥44px hoje, incluindo o que faltava.
- **Rodapé de diálogo no mobile:** `flex-col-reverse` estica os dois botões à
  largura do diálogo, ambos com 44px.
- **A densidade de 12px melhorou sem ninguém pedir:** o `hint` do `KpiCard` é
  `text-small` (14px), onde o `Indicador` privado usava `text-xs`. Três notas da
  faixa de KPIs subiram de tamanho — encosta no B158.
- **A busca de `movimentacoes.tsx` varre o texto VISÍVEL** (rótulo da categoria,
  motivo, contraparte, valor formatado) e normaliza acento. Buscar em campo
  invisível é o antipadrão clássico, e ele foi evitado com o motivo escrito.
- **`tabular-nums`, `+`/`−`, `line-through` + selo + motivo, "sobrou"/"faltou"** —
  cor segue sem ser canal único em lugar nenhum.

---

## 7. Correções aplicadas nesta rodada

| ID | Arquivo | Mudança |
|---|---|---|
| **B202** | `_components/relatorio-card.tsx` | `min-w-0` no `<dt>` "Resultado" e `ml-auto text-right` no `<dd>` — a mesma receita das outras quatro linhas. Verificado na sonda: 42px de desalinhamento → **0**. Só classes; nenhum comportamento muda |

Nada mais foi tocado. Os outros nove achados **mudam layout, componente
compartilhado ou copy**, e o portão da skill manda emitir e não aplicar.

---

## 8. Achados, resumidos para o dono decidir

| ID | Sev | Uma linha | Dono |
|---|---|---|---|
| **B200** | 🔴 | `<h1>` desenhado por cima do botão "Lançar" entre 640 e 668px — tirar `shrink-0` do `PageHeader` e deixar a faixa quebrar | `frontend-developer` |
| **B201** | 🟡 | "Registrar repasse" precisa de 177px numa coluna de 167,5px; encurtar para "Repasse" | produto (copy) |
| **B202** | 🟡 | Total do relatório fora da coluna de dinheiro | ✅ **corrigido** |
| **B203** | 🟡 | Esqueleto: `min-h` em div vazio é `h`; −165px de altura e estrutura defasada | `frontend-developer` |
| **B204** | 🟡 | Sete campos sem sinal visual de "salvando" — regra `aria-busy` no `Input` | `design-mobile` / `packages/ui` |
| **B205** | 🟡 | `KpiGrid columns={3}` dá colunas de 187px entre 640 e 767px | `frontend-developer` |
| **B206** | 🟡 | Linha de receita lê "pago em"/"consumido em" contra "recebimento"/"serviço" do formulário | produto (copy) |
| **B207** | 🟡 | Card de movimentações sem `<h2>`: a maior seção da página perdeu o título | `frontend-developer` |
| **B208** | 🟡 | `TabsList` estoura a largura útil do card a partir de 3 dígitos na contagem | `frontend-developer` |
| **B209** | 🔵 | Quatro acabamentos (classe duplicada, classe morta, indentação, três textos) | `frontend-developer` |

**Ainda abertos das rodadas anteriores, e não reavaliados aqui:** B158
(densidade de 12px, dívida do DS), B159 (fundo do selo `warning` a 1,17:1,
conserto no `badge.tsx`), B160 (o mês seguinte não acaba nunca), B170 (regiões
sem nome).

---

## 9. Como reproduzir as medidas

A sonda está em
`…/scratchpad/probe/` (`index.html` = `bd4bcb8`, `head.html` = `f01a208`), com
`app.css` copiado de `apps/admin/.next/static/chunks/00-jxz410liix.css` e as
Inter de `apps/admin/.next/dev/static/media/`. Servida por um `http` de node em
`localhost:4478` e medida com `getBoundingClientRect`, `Range` sobre os nós de
texto e `getComputedStyle` em 320 / 360 / 375 / 640px.

**A sonda não é a tela.** Ela reproduz as classes reais sobre o CSS e a fonte
reais, e por isso as larguras e alturas batem — mas quem quiser conferir com
sessão autenticada deve refazer as quatro medidas do B200, B201, B203 e B208, que
são as que sustentam os vereditos.
