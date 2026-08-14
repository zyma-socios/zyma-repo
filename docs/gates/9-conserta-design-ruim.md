# Sprint 9 · `conserta-design-ruim`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🔴 **REPROVA — 1 🔴, 6 🟡, 4 🔵** (um dos 🟡 é convergente com o **B131** do gate de features). Relatório emitido, **zero correção de design aplicada** |
| **Escopo** | `apps/admin/app/(admin)/financeiro/` — `page.tsx`, `loading.tsx` e os cinco componentes; mais o 6º item de `_components/admin-nav.tsx` |
| **Régua** | `docs/DESIGN-ADMIN.md §A7` (produto) · `docs/BLUEPRINT-ADMIN-S5.md` + o desenho do sprint 5 (herança) · `docs/design-system-app.md` + `theme.css` (tokens) · `padroes-ui` |
| **Ordem** | `padroes-ui` lida primeiro · `acessibilidade` rodou ANTES (o contraste é medido lá e citado aqui) · mobile antes do desktop |

> ## 🔒 PORTÃO DURO — NENHUMA CORREÇÃO DE DESIGN FOI APLICADA
>
> A skill manda emitir o relatório e **não** aplicar correção sem aprovação do
> dono. **Este relatório para aqui.** Nenhum dos 11 achados abaixo foi corrigido.
>
> As **três** correções que existem no branch são de **acessibilidade**, estão
> listadas em `docs/gates/9-acessibilidade.md` (B161, B162, B163) e nenhuma delas
> muda o layout: são `loading` em vez de `disabled` no envio, `required` nos
> campos obrigatórios, e o anel de foco padrão do painel nos links de mês.

> ## ⚠️ ESTA AUDITORIA ESTÁ PELA METADE, E A SKILL MANDA DIZER ISSO
>
> A skill exige auditar em **~375px antes do desktop**. **Não foi possível abrir
> a tela.** O painel vive atrás de `requireAdminContext()` com 2FA TOTP
> obrigatório e sem autocadastro — não há sessão nesta máquina.
>
> O que substituiu: **aritmética de largura** sobre as classes reais (contagem de
> caracteres × métrica da escala do DS), **leitura de código** contra os padrões
> que o próprio painel já escreveu, e **sondas em jsdom** que montam o componente
> de verdade. Cada achado diz qual dos três o sustenta, e onde a estimativa
> depende de métrica de fonte isso está dito na cara.
>
> **Não verificado, e ninguém deve fingir que foi:** o resultado renderizado em
> 375px, o comportamento do teclado virtual sobre o diálogo, o `dvh` real no
> Safari iOS, e a aparência dos dois temas lado a lado.

---

## O eixo desta rodada: a tela nasce DENTRO do desenho do sprint 5

A SPEC é literal — *"Aba Financeiro no painel, **dentro do desenho que o sprint 5
estabeleceu** (densidade, cards no mobile, drawer)"*. O que passou e o que não:

| Herança do sprint 5 | |
|---|---|
| Drawer no mobile absorve o 6º item sem ajuste | ✅ — e o `admin-nav.tsx` documenta que era exatamente o argumento do B50/B57 |
| Só tokens, zero cor crua | ✅ — `grep` por hex/rgb/hsl volta vazio |
| `tabular-nums` em toda coluna de dinheiro e data | ✅ — 9 de 9 |
| `Card`, `Badge`, `Dialog`, `Input`, `Label` de `packages/ui` | ✅ |
| Estados completos (carregando, vazio, erro) | ✅ — `loading.tsx`, dois vazios nomeados, `Alert` + `RetryButton` |
| **Faixa de indicadores** | ❌ **reinventou o `KpiCard`/`KpiGrid` do sprint 5** (B150) |
| **Ações primárias no `PageHeader`** | ❌ ficaram num `<div>` solto (B151) |
| **Piso de toque de 44px (DS §4.1)** | ❌ em quatro controles (B153) |
| **"Cancelar" no rodapé do diálogo** | ❌ ausente nos três (B156) |

---

## 🔴

### B150 — a tela refez o card de KPI que o sprint 5 extraiu justamente para ser reusado

**Onde:** `_components/painel-financeiro.tsx:196-223` (`Indicador`) e a grade de
`:65`.

**O quê:** `app/(admin)/_components/kpi-card.tsx` exporta `KpiCard` e
`KpiGrid columns={3}`. O docblock dele diz, com todas as letras, que foi
*"extraído de `(admin)/page.tsx`, onde era local e não podia ser reusado, e agora
servindo também a faixa de métricas do detalhe do cliente"*. A tela nova ignorou
os dois e escreveu um `Indicador` privado. As divergências ficam **visíveis lado
a lado no mesmo painel**:

| | `KpiCard` (Início, detalhe do cliente) | `Indicador` (Financeiro) |
|---|---|---|
| Superfície | `shadow-soft` | `Card` de `packages/ui` — **sem sombra** |
| Rótulo | `text-overline uppercase text-text-2` | `text-overline text-muted`, **sem `uppercase`** |
| Anel do ícone | `size-9` (36px) | `p-2` sobre `size-4` (32px) |
| Ícone | `size-5`, `strokeWidth 1.75` | `size-4`, `strokeWidth 1.5` |
| Linha extra | `text-xs text-muted` **com ícone `Info`** | `text-xs text-text-2`, sem ícone |
| Semântica do rótulo | `<span>` | `<h2>` de 12px |

O token `text-overline` dá letter-spacing mas **não** caixa alta, então na
prática o Início mostra "GANHOS (MRR)" e o Financeiro mostra "Margem", um em cima
do outro na mesma navegação.

**E o pior é o desperdício:** o card "Margem" mostra `"—"` com a nota *"Sem
receita no mês — margem não existe…"*. Isso é **exatamente** a prop
`semComparacao` do `KpiCard`, que existe porque *"nenhum número é inventado"* —
a mesma decisão, reimplementada à mão e sem o ícone `Info` que a acompanha.

**Régua:** `AGENTS.md`, mapa de documentação, coluna *Nunca*: **"criar variante de
componente que já existe em `packages/ui`"** — e o `_components/` do shell do
admin é o mesmo caso. É o "segundo vocabulário visual" no sentido literal.

**Correção proposta (1 linha):** trocar `Indicador` + a grade por
`<KpiGrid columns={3}>` com três `<KpiCard>`, e a Margem como
`value="—" valueMuted semComparacao="Sem receita no mês…"`.

---

## 🟡

### B151 — as duas ações da tela ficam fora do `PageHeader`, e a grade de 2 colunas provavelmente estoura em 375px

**Onde:** `painel-financeiro.tsx:59-62` e `page.tsx:41-44`.

**O quê, parte 1 (certo):** `PageHeader` tem um slot `actions` e o docblock dele
carrega a decisão: *"Uma ação primária por tela (`padroes-ui`)… No mobile as
ações descem para uma linha própria de largura total"*. Todas as outras telas do
painel usam (`avisos`, `clientes/[tenantId]`, `suporte/[ticketId]`, `page.tsx`).
Aqui os dois botões foram para um `<div>` solto, ao lado da navegação de mês —
o cabeçalho fica com título e descrição e nada mais, e a linha de baixo acumula
navegação **e** ação.

**O quê, parte 2 (aritmética, com a incerteza dita):** a classe
`grid w-full grid-cols-2 gap-3` foi copiada do `client-detail.tsx` — que a adotou
*"depois da conferência do dono em 375px"*, com rótulos curtos. Aqui os rótulos
são longos. Em 375px: `main` tem `px-4`, sobram 343px; duas colunas de
`(343 − 12) / 2` = **165,5px**, e `grid-cols-2` é `minmax(0, 1fr)` — a coluna
**não cresce**. "Registrar repasse" em `size="md"` (`text-sm`, 14px, semibold)
soma ≈124px de glifos + 16 do ícone + 8 do `gap` + 32 do `px-4` ≈ **180px**, e o
`Button` carrega `whitespace-nowrap`: o rótulo transborda a coluna em ~15px.
⚠️ **A largura dos glifos é estimada** (Inter 14px, ~7,3px de avanço médio) — é o
único achado deste relatório cuja conclusão depende de métrica de fonte. A
direção, porém, não depende: o rótulo mais longo da tela está na coluna mais
apertada da tela.

**Correção proposta:** mover os dois para `PageHeader actions` e deixar a grade
em uma coluna abaixo de `sm` (ou encurtar para "Repasse").

### B152 — a coluna de dinheiro muda de alinhamento linha a linha em 375px

**Onde:** cinco lugares, todos com a mesma classe —
`relatorio-card.tsx:52` (Resultado), `:75` (Por categoria), `:120` (Entrou/Saiu),
`lista-de-lancamentos.tsx:67`, `painel-financeiro.tsx:163` (Repasses).

**O quê:** `flex flex-wrap … justify-between` com dois filhos. Enquanto os dois
cabem, o valor fica alinhado à direita. Quando **não** cabem, o valor desce para
uma linha só dele — e `justify-content: space-between` com **um** item na linha
põe o item no **início**. O valor pula da direita para a esquerda, e só nas
linhas de rótulo longo.

**Aritmética em 375px:** `main px-4` → 343px; `Card` com `p-6` → **295px** úteis.
Em "Por categoria", `"Crédito de assinatura ICP (BRy)"` são 31 caracteres a 14px
(≈217px) + 12 de `gap-x-3` + ≈80px de `"R$ 1.234,56"` = **309px > 295px**. Quebra.
`"Recarga de crédito de IA"` (24 car.) + um selo "do Stripe" já chega perto na
lista de lançamentos. Aqui a margem é confortável o bastante para a conclusão não
depender da métrica exata da fonte.

O `tabular-nums` está aplicado em **todos** os nove pontos de valor e data — a
figura tem largura fixa. O que dança não é o dígito, é a coluna. Numa tela cujo
único trabalho é comparar números entre linhas, isso é o ruído que o
`tabular-nums` foi posto ali para eliminar.

**Correção proposta:** trocar `justify-between` por `min-w-0` no rótulo +
`ml-auto text-right` no valor (ou uma grade de duas colunas), nos cinco lugares.

### B153 — quatro alvos de toque abaixo do piso de 44px, com a receita já escrita duas vezes no painel

| Controle | Onde | Altura | |
|---|---|---|---|
| "Lançar custo" | `lancamento-dialog.tsx:139` | `size="md"` = **40px** | ❌ |
| "Registrar repasse" | `repasse-dialog.tsx:96` | `size="md"` = **40px** | ❌ |
| "Estornar" | `lista-de-lancamentos.tsx:156` | `size="sm"` = **32px** | ❌ |
| Envio dos 3 diálogos | rodapés | `size="md"` = **40px** | ❌ |
| Links de mês | `painel-financeiro.tsx:189` | `min-h-11` = 44px | ✅ |
| "Fechar" do diálogo | `packages/ui/dialog.tsx` | `size-11` = 44px | ✅ |

**A régua é do projeto, não minha.** O `admin-nav.tsx` escreve: *"o piso de toque
(44/48px) não cede à densidade — 24px é piso de PONTEIRO (SC 2.5.8), outra
coisa"*. E a receita já existe, aplicada duas vezes:

- `coupon-editor.tsx:613-617` — *"`h-11` no celular: `size='md'` sozinho dá 40px,
  e este é o ponto de entrada da operação mais cara do painel — o alvo mais
  apertado da seção não pode ser justamente ele (DS §4.1)"* →
  `className="h-11 w-full sm:h-10 sm:w-auto"`;
- `announcement-actions.tsx:42-46` — *"44px no card, 32px na tabela… `size='sm'`
  dá 32, então a altura é forçada a `h-11` e volta a `sm:h-8` no desktop"*.

O Financeiro repete o mesmo call-site (gatilho de diálogo `w-full sm:w-auto`,
botão `sm` dentro de lista) **sem** a receita. Contra a norma externa (SC 2.5.8,
24px) tudo passa — está registrado no relatório de acessibilidade.

**Correção proposta:** `h-11 sm:h-10` nos quatro `size="md"`, `h-11 sm:h-8` no
"Estornar".

### B154 — o esqueleto de carregamento não é a tela, e ele aparece a cada mês

**Onde:** `loading.tsx`.

**O quê:** o docblock promete *"a estrutura espelha a real … para o layout não
'pular' quando o dado chega"*. Ela não espelha:

1. **Falta um card inteiro.** A tela real tem, depois dos dois relatórios,
   **duas** seções: "Lançamentos do mês" e "Repasses registrados". O esqueleto tem
   **uma** (`h-40`).
2. **Falta a faixa de ações do mobile.** O esqueleto reproduz só os três
   elementos da navegação de mês; em 375px a tela real tem, logo abaixo, a grade
   de dois botões — uma linha inteira que não existe no esqueleto.
3. **Alturas curtas.** `h-32` (128px) para um indicador cuja nota quebra em 2–3
   linhas de 12px em 375px (altura real ≈150–175px); `h-80` (320px) para um
   relatório com cinco categorias e duas ressalvas.

E `FinanceiroPage` é `force-dynamic`: este estado aparece a **cada** navegação de
mês, que é o gesto principal da tela. O salto não é do primeiro carregamento —
é de todo clique.

**Correção proposta:** acrescentar o segundo card e a faixa de ações, e trocar as
alturas fixas por `min-h-*`.

### B155 — "Por categoria" mistura receita e custo sem sinal, sem rótulo e sem cor · **duplicado de B131**

> ⚠️ **Achado convergente.** O gate `testar-sistema:features`, rodando na mesma
> árvore, chegou ao mesmo defeito pelo lado do contrato e registrou **B131**.
> Este parágrafo fica como a leitura de DESIGN do mesmo item; a linha do
> `BUGS.md` é a do B131, e **B155 não foi criado** (a regra do arquivo é não
> reciclar número, e menos ainda duplicá-lo).


**Onde:** `relatorio-card.tsx:68-84`.

**O quê:** `montarRelatorio` acumula **as duas naturezas** no mesmo `porCategoria`
com `totalCents` positivo (`packages/contracts/src/company-ledger.ts:262-270`).
No quadro do DRE isso vira:

```
Assinatura de cliente      R$ 1.200,00
Recarga de crédito de IA     R$ 600,00
```

Mesma tipografia, mesma cor, sem `+`/`−`. Quem lê **não tem como saber** o que
entrou e o que saiu — e é o mesmo card que, três linhas acima, teve o cuidado de
escrever "sobrou"/"faltou" no Resultado justamente para o sinal não depender de
cor. Verificado em jsdom: nenhum dos valores do quadro carrega `+` ou `−`.

**Correção proposta:** o mesmo `+`/`−` da lista de lançamentos (o dado existe:
`CATEGORIA_E_RECEITA[l.category]`), ou dois subgrupos rotulados.

### B156 — os diálogos não têm saída visível, e o "Fechar" rola para fora

**Onde:** `lancamento-dialog.tsx`, `repasse-dialog.tsx`,
`lista-de-lancamentos.tsx` (rodapés) + `packages/ui/dialog.tsx`.

**O quê:** duas coisas que sozinhas seriam 🔵 e juntas fecham a saída no mobile.

1. **Nenhum dos três rodapés tem "Cancelar".** O padrão do sprint 5
   (`announcement-editor.tsx:624-635`) põe `<Button variant="ghost">Cancelar</Button>`
   ao lado do envio. Verificado em jsdom: `queryByRole("button", { name: /cancelar/i })`
   volta `null` nos três.
2. **O "Fechar" do `DialogContent` é `absolute right-3 top-3` dentro do próprio
   contêiner de rolagem** (`overflow-y-auto` está na mesma caixa). Elemento
   absoluto num scroller **rola junto**: no formulário de lançar custo — seis
   campos, mais o sétimo quando a caixa das datas é desmarcada — quem chega ao
   rodapé em 375px não vê mais o X.

Sobra: `Esc` (não existe em celular), tocar no overlay (não é descoberto), ou
rolar de volta ao topo. **O item 2 é do primitivo compartilhado** e vale para
todo diálogo longo do monorepo — mas é aqui que ele passa a doer, porque este é
o formulário mais longo do painel.

**Correção proposta:** "Cancelar" nos três rodapés (fecha o achado sem tocar no
primitivo).

---

## 🔵

### B157 — `max-h-[90dvh] overflow-y-auto` repetido no call-site

`lancamento-dialog.tsx:144` e `repasse-dialog.tsx:101`. As duas classes **já
estão** na base do `DialogContent` (`packages/ui/dialog.tsx:42`). O `cn` deduplica
e o resultado é idêntico; o custo é a próxima pessoa achar que a tela precisou
sobrepor o primitivo e não mexer nele por medo.

### B158 — densidade de 12px, e uma escala que o DS não nomeia

13 usos de `text-xs` em 5 arquivos — a maior concentração do painel. Numa linha de
lançamento chegam a ser **três** linhas de 12px empilhadas (descrição · "pago
em… / consumido em… / fornecedor" · "Estornado: motivo"), mais a nota de cada
indicador. Em 375px, para três sócios que abrem isso no celular para fechar o mês.

Além disso, `text-xs` é a escala **padrão do Tailwind**, não um token do projeto:
a escala nomeada do `theme.css` desce até `--text-overline` (0,75rem) e o
docblock dela é explícito sobre não escolher tamanho fora dela. É convenção
herdada do painel inteiro, não invenção deste sprint — por isso 🔵, e por isso
vale como dívida do design system, não como defeito da tela.

### B159 — o selo "modo de teste" quase não tem forma

Fundo do selo × card: **1,17:1** no claro, **1,37:1** no escuro (medido, ver
`9-acessibilidade.md`). O texto passa AA com folga (5,06:1 / 7,25:1), então **não
é falha WCAG** — é o mesmo sintoma que o B53 corrigiu no selo neutro: pílula que
não se distingue do fundo lê como texto solto, e o selo perde a função de saltar.
Aqui morde mais que o normal porque a D68 pôs esse selo como a defesa contra
"receita de teste exibida sem aviso". O conserto é no `badge.tsx`
(`packages/ui`), fora do território deste sprint.

### B160 — o mês seguinte não acaba nunca

`painel-financeiro.tsx:55`: o link "próximo" é sempre renderizado. Dá para chegar
a dezembro de 2027 clicando, e a tela mostra um mês vazio sem dizer que ele está
no futuro. Empurra para o estado vazio genérico ("Nenhum lançamento neste mês")
uma informação que ele não carrega.

---

## O que passou, e vale registrar

- **Zero cor crua** (regra 6 do `AGENTS.md`) — `grep` por `#hex`/`rgb(`/`hsl(`
  volta vazio. Único valor arbitrário: `max-h-[90dvh]`, e é redundante (B157).
- **`tabular-nums` em 9 de 9** pontos de valor e data.
- **Dark mode íntegro nos quatro tons e nos selos** — 21 pares medidos, todos
  passam AA nos dois temas (tabela no relatório de acessibilidade).
- **Cor nunca é canal único** — "sobrou"/"faltou", `+`/`−`, `line-through` + selo
  + motivo no estornado, selos com texto.
- **Estados completos** — carregando (esqueleto, não spinner), dois vazios com
  frase própria, erro com `Alert` + `RetryButton`.
- **O 6º item de navegação entrou sem ajuste nenhum** — o drawer do sprint 5
  absorveu, como o `admin-nav.tsx` previa desde o B50/B57.
- **A grade responde em 375px**: `sm:grid-cols-3` nos indicadores e
  `lg:grid-cols-2` nos relatórios empilham. A quebra não é de grade — é de linha
  dentro do card (B152).
- **Os títulos dos relatórios são PERGUNTAS**, não siglas. Boa decisão de produto
  e boa decisão de UI: é a diferença entre as duas perguntas que explica por que
  os totais divergem.

---

## Achados, resumidos para o dono decidir

| ID | Sev | Uma linha |
|---|---|---|
| B150 | 🔴 | Usar `KpiGrid`/`KpiCard` do sprint 5 em vez do `Indicador` privado |
| B151 | 🟡 | Ações para o `PageHeader`; grade de 1 coluna abaixo de `sm` |
| B152 | 🟡 | `ml-auto text-right` no valor em vez de `justify-between`, em 5 lugares |
| B153 | 🟡 | `h-11 sm:h-10` nos quatro `size="md"`; `h-11 sm:h-8` no "Estornar" |
| B154 | 🟡 | Esqueleto ganha o 2º card, a faixa de ações e `min-h-*` |
| ~~B155~~ → **B131** | 🟡 | `+`/`−` nas linhas de "Por categoria" — já registrado pelo gate de features |
| B156 | 🟡 | "Cancelar" nos três rodapés de diálogo |
| B157 | 🔵 | Remover `max-h-[90dvh] overflow-y-auto` do call-site |
| B158 | 🔵 | Rever a densidade de 12px (dívida do DS, não só desta tela) |
| B159 | 🔵 | Fundo do selo `warning` a 1,17:1 — conserto no `badge.tsx` |
| B160 | 🔵 | Travar o link do mês seguinte no mês corrente |

**Nada disto entra sem o dono dizer.** As três correções de acessibilidade que já
estão no branch estão em `docs/gates/9-acessibilidade.md`.
