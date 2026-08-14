# Sprint 9 · `acessibilidade`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🟡 **APROVA COM RESSALVA — 3 correções aplicadas (1 🔴, 2 🟡), 4 🟡 e 3 🔵 abertos.** Nenhum critério AA fica reprovado em aberto |
| **Escopo** | `apps/admin/app/(admin)/financeiro/` — `page.tsx`, `loading.tsx` e os cinco componentes; mais o 6º item de `_components/admin-nav.tsx` |
| **Régua** | WCAG 2.1 AA (+ SC 2.5.8 da 2.2), `docs/design-system-app.md`, `packages/ui/src/styles/theme.css` |
| **Ordem** | Este gate rodou ANTES do `conserta-design-ruim`: o contraste é medido aqui e citado lá |

> ## ⚠️ O QUE NÃO FOI VERIFICADO, E POR QUÊ
>
> **Nada foi aberto em navegador.** O painel vive atrás de `requireAdminContext()`
> com 2FA TOTP obrigatório e sem autocadastro — não há sessão autenticada nesta
> máquina. Portanto **não** foram exercidos: leitor de tela real (NVDA/VoiceOver),
> ordem de tabulação ponta a ponta na página montada, foco visível renderizado,
> zoom a 200%/400%, e o comportamento do `<input type="date">` nativo.
>
> O que substituiu: **medição de contraste** com o `contrast_check.py` da skill
> sobre os pares REAIS (token × token, incluindo os `color-mix` resolvidos à mão),
> **leitura de código** contra os padrões já escritos no próprio painel, e **16
> sondas em jsdom** que montam o componente de verdade e interrogam o DOM
> (`apps/admin/test/financeiro-gate-a11y.test.tsx`, 16/16 verdes).
>
> Cada achado abaixo diz qual dos três o sustenta.

---

## 1. Contraste — MEDIDO, não estimado

21 pares reais, nos dois temas. Os `color-mix` dos selos foram resolvidos canal a
canal antes de medir (`--warning 15% + --surface`, `--muted 18% + --surface`,
`--danger 10% + --surface`), porque o par que importa é o que o olho recebe, não
o token que o código escreve.

**Alerta que motivou a rodada:** a suspeita era que o selo `variant="warning"`
("modo de teste") tivesse o mesmo defeito da rodada anterior — o anel de fundo
puxando o texto para baixo da AA. **Não tem.** O par foi medido e passa nos dois
temas, com folga.

### Tema claro (texto sobre `--surface` = `#ffffff`, card)

| Par | Razão | Mín. | |
|---|---|---|---|
| resultado "sobrou" `text-primary` | **6,74:1** | 4,5 | ✅ |
| resultado "faltou" `text-danger` | **6,46:1** | 4,5 | ✅ |
| ressalva grave `text-warning-strong` (12px) | **5,91:1** | 4,5 | ✅ |
| "Estornado: motivo" `text-warning-strong` (12px) | **5,91:1** | 4,5 | ✅ |
| datas, ajudas, ressalva leve `text-muted` (12px) | **5,63:1** | 4,5 | ✅ |
| nota do indicador `text-text-2` (12px) | **9,35:1** | 4,5 | ✅ |
| valor do indicador `text-text` | **17,08:1** | 4,5 | ✅ |
| receita "+ R$" `text-primary` | **6,74:1** | 4,5 | ✅ |
| link de mês `text-primary` × `--bg` | **6,41:1** | 4,5 | ✅ |
| **selo "modo de teste": texto × fundo do selo** | **5,06:1** | 4,5 | ✅ |
| selo neutro ("do Stripe"/"estornado"): texto × fundo | **7,31:1** | 4,5 | ✅ |
| ícone do indicador × `bg-surface-2` | 6,12:1 | 3,0¹ | ✅ |
| `Alert` destrutivo: texto × fundo do alerta | **5,45:1** | 4,5 | ✅ |

### Tema escuro (texto sobre `--surface` = `#181d19`)

| Par | Razão | Mín. | |
|---|---|---|---|
| resultado "sobrou" `text-primary` | **10,32:1** | 4,5 | ✅ |
| resultado "faltou" `text-danger` | **10,07:1** | 4,5 | ✅ |
| ressalva grave / "Estornado:" `text-warning-strong` | **9,97:1** | 4,5 | ✅ |
| datas, ajudas `text-muted` (12px) | **7,52:1** | 4,5 | ✅ |
| nota do indicador `text-text-2` (12px) | **10,04:1** | 4,5 | ✅ |
| valor do indicador `text-text` | **13,78:1** | 4,5 | ✅ |
| link de mês `text-primary` × `--bg` | **11,56:1** | 4,5 | ✅ |
| **selo "modo de teste": texto × fundo do selo** | **7,25:1** | 4,5 | ✅ |
| selo neutro: texto × fundo | **7,18:1** | 4,5 | ✅ |
| ícone do indicador × `bg-surface-2` | 9,08:1 | 3,0¹ | ✅ |
| `Alert` destrutivo: texto × fundo do alerta | **8,18:1** | 4,5 | ✅ |

¹ Os ícones são `aria-hidden` e sempre acompanhados do rótulo em texto —
decoração, fora do alcance da 1.4.11. Medidos mesmo assim, e passariam.

**Fora da 1.4.11, medidos e registrados como decoração** (o texto carrega a
informação em todos os três): fundo do selo warning × card **1,17:1** claro /
**1,37:1** escuro · fundo do selo neutro × card 1,28 / 1,40 · anel do ícone
(`bg-surface-2`) × card 1,10 / 1,14 · `divide-border` × card 1,18 / 1,32. O
primeiro está no relatório de design como 🔵 (**B159**) pelo mesmo motivo que o
B53 existiu: pílula que não tem forma é ritmo visual quebrado, não falha WCAG.

**Nenhuma cor crua na tela.** `grep` por `#hex`/`rgb(`/`hsl(` em
`app/(admin)/financeiro/` volta vazio (regra 6 do `AGENTS.md` ✅).

---

## 2. Cor não é canal único (SC 1.4.1) — passa, e há um lugar onde por pouco

| Onde | Canais |
|---|---|
| Resultado do DRE/DFC | cor **+ a palavra "sobrou"/"faltou"** ✅ (o que o gate foi checar) |
| Valor do lançamento | cor **+ "+"/"−"** no início do número ✅ |
| Lançamento estornado | `line-through` **+** selo "estornado" **+** o motivo em texto ✅ |
| "modo de teste" / "do Stripe" | selos com **texto**, nunca só tinta ✅ |
| Item ativo da navegação | fundo preenchido **+** peso **+** `aria-current="page"` ✅ |
| Ressalva grave × leve | cor **+ ícone + texto diferente** ✅ |

**O lugar que quase falha, e falha por outro motivo:** o quadro "Por categoria"
não usa cor nenhuma — e também não usa sinal nenhum. `montarRelatorio` joga
receita e custo no mesmo `porCategoria` com `totalCents` positivo nos dois
(`packages/contracts/src/company-ledger.ts:262-270`), então "Assinatura de
cliente R$ 1.200,00" e "Recarga de crédito de IA R$ 600,00" saem **idênticos**.
Não é 1.4.1 (não há canal de cor a perder); é informação que nunca existiu. Está
no relatório de design e, no `BUGS.md`, é o **B131** — o gate
`testar-sistema:features` chegou ao mesmo defeito pelo lado do contrato.

---

## 3. Correções APLICADAS neste gate

O portão do `conserta-design-ruim` proíbe mexer em design sem o dono. Estas três
são acessibilidade objetiva — foco perdido e estado de campo não anunciado — e
todas três **restauram um padrão que o próprio painel já tinha escrito**.

### 🔴 B161 — o foco caía no `<body>` ao enviar, nos três diálogos · **corrigido**

- **Onde:** `lancamento-dialog.tsx`, `repasse-dialog.tsx`, `lista-de-lancamentos.tsx` (rodapé de cada `<form>`).
- **O quê:** `<Button type="submit" disabled={isPending || …}>`. `disabled` num
  botão **que está com o foco** tira o elemento da árvore de acessibilidade e o
  navegador joga o foco no `<body>`: a pessoa aperta Enter em "Lançar", perde o
  lugar, o "Lançando…" nunca é lido, e ao terminar precisa tabular a página
  inteira para voltar. **WCAG 2.4.3.**
- **Por que é regressão, não descuido:** este defeito foi fechado no Épico 25 e
  está documentado em `packages/ui/src/button.tsx` (que cita *"diálogos do
  financeiro"* entre os afetados) e em `announcement-actions.tsx:48-52`. Os
  **quinze** outros envios do painel usam `loading={isPending}`; estes três eram
  os únicos usando `disabled`.
- **Correção:** `loading={isPending}` + `disabled` só para a validade, mais uma
  guarda `if (isPending) return;` no `onSubmit` — que assume o único papel que o
  `disabled` tinha aqui (barrar reentrância) sem levar o foco junto. O
  comportamento observável não muda.

### 🟡 B162 — campo obrigatório não era anunciado como obrigatório · **corrigido**

- **Onde:** "Valor" (lançamento), "Sócio" e "Valor repassado" (repasse), "Por que
  está estornando?" (estorno).
- **O quê:** nenhum `required`, nenhum `aria-required`, nenhum `*`. O único sinal
  de que o campo é obrigatório era o botão de envio ficar inerte — e, como o
  `suspension-dialog.tsx:243-250` já registrou por escrito, *"controle
  desabilitado não é a mesma informação que campo obrigatório"*. **WCAG 3.3.2.**
- **Correção:** `<Label required>` (o `*`, `aria-hidden`, para quem enxerga) +
  `required` no campo (o `aria-required`, para quem não enxerga) — a mesma dupla
  usada em seis lugares do painel. Verificado em jsdom.

### 🟡 B163 — os links de mês eram os únicos controles sem o anel de foco do projeto · **corrigido**

- **Onde:** `painel-financeiro.tsx`, `LinkDeMes`.
- **O quê:** `hover:underline` sem `focus-visible:` equivalente e sem
  `focus-visible:ring-ring`. Sobrava o contorno padrão do navegador — que não é
  controlado por token nenhum, enquanto o `--ring` foi calibrado exatamente para
  isso (3,79:1 no claro, 4,01:1 no escuro, ver o docblock do `theme.css`). É a
  navegação principal da tela, e o padrão está em 20 outros lugares do painel.
- **Correção:** `rounded-sm focus-visible:underline focus-visible:outline-none
  focus-visible:ring-[3px] focus-visible:ring-ring`. Invisível em repouso.

---

## 4. Achados ABERTOS

### 🟡 B164 — envio desabilitado até o formulário ficar válido, sem dizer o que falta

Os três diálogos nascem com o botão inerte (`centavos === null`,
`socio.trim().length < 2`, `motivo.trim().length < 3`). Quem usa leitor de tela
encontra um botão que não responde e **nenhuma explicação** — é o antipadrão nº 2
da `padroes-ui`, e o padrão do sprint 5 (`announcement-editor.tsx:291-305`) faz o
oposto: deixa enviar, valida no envio e chama `focarPrimeiroErro`.
**Não corrigido: muda comportamento — decisão do dono.**

### 🟡 B165 — o erro do formulário é anunciado, mas o foco não vai até ele

O `Alert` de `packages/ui` tem `role="alert"` ✅, então o leitor de tela **fala**.
O problema é visual e de posição: a mensagem entra no **topo** de um formulário
de seis campos dentro de um `overflow-y-auto`; quem apertou "Lançar" está no
rodapé e não vê nada acontecer. `announcement-editor` resolve isso com
`focarPrimeiroErro`. **Não corrigido: muda comportamento.**

### 🟡 B166 — `disabled={isPending}` em sete campos e no `Select`

`announcement-editor.tsx:85-95` documenta a regra do painel e o motivo dela: o
`disabled` derruba o foco quando o menu do Radix fecha, e o `disabled:opacity-40`
leva a borda do campo a **1,50:1** (medido lá) — a borda é a única coisa que
identifica o campo no tema claro. A receita já existe e tem nome:
`GATILHO_PENDENTE` (`aria-busy` + opacidade só no conteúdo, nunca na caixa).
Campo desabilitado é *inativo* e fica fora da 1.4.11, então **não é reprovação
AA** — é divergência de um padrão que este painel escreveu e justificou.
**Não corrigido: a constante não é exportada, e replicá-la é decisão de código
do dono da tela.**

### 🟡 B167 — "Estornar" é o único nome acessível, repetido em toda linha

Numa lista de vinte lançamentos, a lista de botões do leitor de tela é vinte
vezes "Estornar" sem dizer **o quê**. O contexto existe no `<li>`, então a 2.4.6
é defensável — mas a correção é um `aria-label` com categoria, valor e data, e é
invisível. **Não corrigido: exige passar dados novos ao `EstornoDialog`, e há
outra corrida mexendo nesse arquivo.**

### 🔵 B168 — `<Label>` do "Categoria" sem `htmlFor`

`lancamento-dialog.tsx:161` usa `<Label id={…}>` amarrado por `aria-labelledby`
no `SelectTrigger`. O **nome acessível funciona** (verificado em jsdom:
`getByRole("combobox", { name: /categoria/i })` acha). O que se perde é o clique:
o rótulo não abre o seletor, e é um `<label>` sem controle associado no HTML.

### 🔵 B169 — o "Carregando o financeiro…" pode nunca ser lido

`loading.tsx:20-23`: `aria-busy` num `<div>` que não é live region (não faz nada
sozinho), e um `role="status"` que **já nasce com o texto dentro**. Região viva
anuncia MUDANÇA de conteúdo; conteúdo presente na montagem costuma passar em
silêncio. E a página é `force-dynamic`, então este estado aparece a **cada**
navegação de mês.

### 🔵 B170 — sem nome de região, e dois padrões de cabeçalho para a mesma faixa

A ordem de cabeçalhos está correta e sem salto (`h1` do `PageHeader` → `h2` nos
três indicadores → `h2` nos dois relatórios → `h3` "Por categoria" → `h2` nas
duas listas). O que falta é o landmark: o Início envolve a faixa de métricas em
`<section aria-label="Indicadores de …">` e aqui as quatro regiões da página não
têm nome. Junto disso, o indicador vira `<h2>` de **12px**
(`CardTitle as="h2" className="text-overline"`) enquanto o `KpiCard` do Início
usa `<span>` — duas gramáticas para a mesma coisa. A parte visual está no
relatório de design (**B150**).

---

## 5. O que foi exercido e PASSOU

- **Nome acessível em todos os campos dos três diálogos** — jsdom, incluindo o
  `Select` por `aria-labelledby` e a caixa das duas datas, cujo nome vem do
  `<label>` que a envolve (associação implícita com o `<button role="checkbox">`
  do Radix funciona — foi conferido, não presumido).
- **`aria-describedby` com alvo existente** em todos os campos que têm ajuda —
  jsdom varre cada id e confirma que o elemento existe. `describedby` órfão é
  silêncio, não ajuda.
- **Devolução do foco ao fechar o diálogo** — os três usam `<DialogTrigger>`, e o
  `DialogContent` compõe o mecanismo do B36/B75 (`use-restore-focus.ts`) com a
  captura na fase de RENDER. Leitura de código; o caminho está coberto pelo
  primitivo, não pela tela.
- **`Esc` fecha, foco fica preso no diálogo** — `DialogPrimitive` do Radix.
- **Ícones decorativos com `aria-hidden`** — todos, nos cinco componentes.
- **Campos com 44px de altura e `text-base`** (`Input`, `SelectTrigger`) — 16px é
  o que impede o iOS de dar zoom ao focar.
- **Alvo de toque contra a norma externa (SC 2.5.8, 24px):** tudo passa. O
  "Estornar" tem 32px e os gatilhos têm 40px; a caixa de seleção tem 20px mas o
  `<label>` que a envolve é o alvo, e a exceção de espaçamento se sustenta com o
  `gap-4` do formulário. **O piso de 44px do projeto é outra conversa e está no
  relatório de design (B153).**
- **`prefers-reduced-motion`** — o corte global do `theme.css` cobre tudo; a tela
  não anima nada por conta própria.
- **Semântica de lista e de definição** — `<ul>/<li>` nas duas listas, `<dl>` com
  `<dt>/<dd>` nos relatórios, `<nav aria-label="Mês do relatório">` nomeado.
- **Skip link e `<main id="conteudo" tabIndex={-1}>`** — herdados do layout.

---

## 6. Como reproduzir

```
cd apps/admin && ./node_modules/.bin/vitest run test/financeiro-gate-a11y.test.tsx
```

16/16 verdes. As suítes vizinhas do financeiro (`financeiro-painel`,
`financeiro-lista`, `financeiro-aba`) também passam com as correções aplicadas —
55 testes no total.

> **Nota de convivência:** `test/financeiro-acoes.test.ts` estava **vermelho e
> não rastreado** durante esta rodada, junto com erros de `tsc` no mesmo arquivo.
> Ele é de outra corrida em voo (features/segurança) e **não foi tocado** aqui;
> fora dele o `tsc --noEmit` do `apps/admin` está limpo.
