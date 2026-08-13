# Sprints 8 + 10 · `acessibilidade`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Branch** | `feat/admin-s8-suspensao` (dois sprints na mesma branch) |
| **Alvo** | WCAG 2.1 nível AA (com os critérios de 2.2 que o projeto já persegue: 2.4.11, 2.5.8) |
| **Veredito** | 🟡 **PASSA COM RESSALVA — 0 🔴, 2 🟡 (1 já corrigido), 3 🔵** |
| **Escopo** | Sprint 8 (8.4): diálogo de suspensão em duas etapas, selo na lista e no detalhe · Sprint 10 (10.3): aba "Histórico" com a linha do tempo |

> ## ✅ UMA CORREÇÃO APLICADA — e é só esta
>
> O mandato deste gate permite corrigir o que está **objetivamente quebrado**
> (contraste abaixo de AA, `aria` errado, foco perdido). **Uma** coisa se
> enquadrou:
>
> | # | Arquivo | Mudança | Muda pixel? |
> |---|---|---|---|
> | A11Y-1 | `timeline.tsx:323` | `aria-label="Paginação do histórico"` no `<nav>` de paginação | **Não** |
>
> Detalhe e justificativa em **B107**, abaixo. Suíte reconferida depois da
> mudança: `timeline-acoes` + `suspensao-confirmacao` = **10 testes verdes**.
>
> **Tudo o mais foi apenas reportado.** Nenhum achado de design foi tocado — ver
> `docs/gates/8-10-conserta-design-ruim.md`.

> ## ⚠️ O QUE NÃO DEU PARA VERIFICAR
>
> O painel exige 2FA TOTP sem autocadastro. **Sem sessão autenticada, as telas
> não abrem em navegador.** Portanto:
>
> - **NÃO rodei axe DevTools** nem qualquer varredura em página real.
> - **NÃO percorri a tela com teclado de verdade**, nem com NVDA/VoiceOver.
> - **NÃO medi foco visível renderizado** nem obstrução por sticky (SC 2.4.11).
>
> O que substituiu: leitura de código, `contrast_check.py` sobre os pares reais
> de token, e **sondas em jsdom** que renderizam o componente real e computam
> nome acessível com `dom-accessibility-api` — a mesma engine que o
> `getByRole({ name })` do Testing Library usa. **Onde a medição foi por sonda,
> está dito.** Recomendo a passada com axe + teclado + leitor de tela assim que
> houver sessão; análise estática não pega tudo.

---

## Pilar 5 — Cor e contraste: ✅ **PASSA AA nos dois temas**

14 pares medidos com `scripts/contrast_check.py`. **Nenhuma reprovação.**

### Tema claro (sobre `--surface` #ffffff, que é o fundo do Card da aba)

| Par | Uso | Razão | Exigido | |
|---|---|---|---|---|
| `--text` × surface | título do evento | 17,08:1 | 4,5 | ✅ |
| `--text-2` × surface | detalhe do evento | 9,35:1 | 4,5 | ✅ |
| `--muted` × surface | hora, aviso de início, ícone neutro | **5,63:1** | 4,5 | ✅ |
| `--primary` × surface | links de paginação, ícone "bom" | 6,74:1 | 4,5 | ✅ |
| `--danger` × surface | ícone "grave" | 6,46:1 | 3,0 (não-texto) | ✅ |
| `--warning` × surface | ícone "atenção" | **3,25:1** | 3,0 (não-texto) | ✅ margem fina |
| `--text-2` × `--surface-2` | caixa dos três efeitos (diálogo) | 8,48:1 | 4,5 | ✅ |
| `--text` × `--surface-2` | negrito dentro da caixa | 15,49:1 | 4,5 | ✅ |
| Badge `neutral` (selo de fonte) | `--text-2` × mix(muted 18%) | 7,31:1 | 4,5 | ✅ |
| Badge `danger` (selo "Suspensa") | `--danger` × mix(danger 12%) | 5,28:1 | 4,5 | ✅ |

### Tema escuro (sobre `--surface` #181d19) — **íntegro nos quatro tons**

| Par | Uso | Razão | |
|---|---|---|---|
| `--text` × surface | título | 13,78:1 | ✅ |
| `--text-2` × surface | detalhe | 10,04:1 | ✅ |
| `--muted` × surface | hora, aviso, ícone **neutro** | 7,52:1 | ✅ |
| `--primary` × surface | links, ícone **bom** | 10,32:1 | ✅ |
| `--danger` × surface | ícone **grave** | 10,07:1 | ✅ |
| `--warning` × surface | ícone **atenção** | 9,97:1 | ✅ |
| Badge `neutral` / `danger` | selo de fonte / "Suspensa" | 7,10:1 / 7,79:1 | ✅ |

**Resposta direta à pergunta 3 do dono: o dark mode está íntegro nos quatro
tons** — todos acima de 7,5:1, ou seja, passam até AAA como texto. O único ponto
de atenção do tema **claro** é `--warning` a 3,25:1: passa como elemento
não-textual (é ícone), mas com 0,25 de folga. Se algum dia esse token pintar
**texto** sobre superfície clara, reprova — e é exatamente por isso que o tema já
tem `--warning-strong` separado.

**Sobre o aviso de 11/08/2026 (pergunta 4):** `text-xs text-muted` = 12px a
**5,63:1** no claro e **7,52:1** no escuro. **Legível e conforme.** A ressalva
que tenho sobre ele é de hierarquia visual, não de acessibilidade — está em
B108, no relatório de design.

---

## Pilar 1 — Estrutura e semântica: ✅ com um reparo (aplicado)

**Hierarquia de headings íntegra**, medida em jsdom:
`h1` (`PageHeader`, nome da clínica) → `h2` (`Section`, "Histórico", via
`CardTitle as="h2"`) → `h3` (o dia, `timeline.tsx:314`). Nenhum nível pulado.

Listas reais (`<ul>`/`<li>`), agrupamento em `<section>`, `<dl>/<dt>/<dd>` nos
campos do detalhe. Nada de div-soup.

### 🟡 B107 · `<nav>` de paginação sem nome acessível — **CORRIGIDO**

**Medido em jsdom, antes da correção:**

```
NAVS: 1
  nav aria-label= null  aria-labelledby= null
```

O detalhe do cliente tem **três** landmarks de navegação: a principal do painel
(`admin-nav.tsx:110`, `aria-label="Navegação principal"`), o breadcrumb
(`breadcrumb.tsx:14`, `aria-label="breadcrumb"`) e esta. Sem nome, o leitor de
tela anuncia "navegação" e a lista de landmarks fica com uma entrada anônima.

**O que torna isto objetivo e não opinião:** o irmão
`planos/_components/coupons-pagination.tsx:78-82` usa a **mesma marcação, byte a
byte** (`flex flex-wrap items-center justify-between gap-3`) **com**
`aria-label="Paginação de cupons"`. E `padroes-ui/dados-e-tabelas.md` §2 lista no
Piso, marcado **[norma]**: *"Paginação: `<nav aria-label>`, `aria-current="page"`"*.
O rótulo se perdeu na cópia.

**Correção aplicada** (`timeline.tsx:323`) — `aria-label="Paginação do
histórico"`, com o porquê escrito no lugar. **Zero mudança visual.**

---

## Pilar 2 — Teclado e foco: ✅ o diálogo está correto

O tratamento de foco na troca de etapa, aplicado no gate do sprint 8, **está de
pé e bem documentado** (`suspension-dialog.tsx:98-131`): a troca move o foco para
o corpo da etapa, com `etapaAnterior` guardando o caso de reabertura para não
roubar o foco que o Radix acabou de posicionar.

**Ordem de foco na etapa 2, medida em jsdom:**

```
DIV     tabindex=-1  nome=""                (corpo da etapa — destino do foco programático)
BUTTON  role=checkbox                       nome="Li os três efeitos acima e quero suspender Cl…"
BUTTON                                      nome="Voltar"
BUTTON                                      nome="Suspender agora"
BUTTON                                      nome="Fechar"
```

Ordem lógica, coerente com a visual. `tabIndex={-1}` +
`focus-visible:outline-none` no corpo é o molde certo: foco programático não casa
`:focus-visible`, então não aparece anel espúrio.

### A hipótese que eu tinha e que a medição derrubou

Registro porque quase virou um 🔴 falso. A caixa da etapa 2 é um
`<label>` **envolvendo** um `Checkbox` do Radix, que renderiza
`<button role="checkbox">` — e `<label>` não nomeia `<button>` pela via de
`aria-labelledby`. Suspeitei de caixa **sem nome acessível** (SC 4.1.2) e de
texto do rótulo que não alterna a caixa.

**Medido — as duas suspeitas são falsas:**

```
CHECKBOX tag=BUTTON role=checkbox
CHECKBOX NOME ACESSÍVEL = "Li os três efeitos acima e quero suspender Clínica São Lucas."
CHECKBOX aria-describedby = "efeitos-da-suspensao"
LABEL envolve? true
ANTES aria-checked=false → clique no TEXTO → DEPOIS aria-checked=true
Botão confirmar disabled DEPOIS do clique no texto = false
```

`<button>` é elemento *labelable* pelo HTML, então o `<label>` implícito nomeia
**e** alterna. **Nada a corrigir.** O `aria-describedby` apontando para a lista
dos três efeitos é acerto: quem usa leitor de tela ouve a caixa **e** os efeitos
que ela está confirmando.

---

## Pilar 3 — Formulários: ✅

- `Motivo`: `<Label htmlFor="motivo-suspensao" required>` + `Select required` no
  Root do Radix, que emite `aria-required="true"` no gatilho — o `*` do label
  deixou de ser sinal só visual (SC 3.3.2). Já era achado corrigido no gate 8.
- `Referência do caso`: `<Label htmlFor>` + `aria-describedby="caseref-ajuda"`
  ligando o texto de ajuda. `maxLength` do contrato.
- Erro de servidor: `<Alert variant="destructive">` — e `alert.tsx:24` põe
  **`role="alert"`** no elemento, então a falha é anunciada (SC 4.1.3). O ícone
  vem acompanhado de texto, nunca cor sozinha (SC 1.4.1).

---

## Pilar 7 — Componentes custom: ✅ (Radix, contrato honrado)

`Dialog`, `Select`, `Checkbox` e `Tabs` são primitives do Radix — foco preso,
`Esc` fecha, `DialogDescription` autoligada por `aria-describedby`, setas
navegando entre abas. O contrato continua sendo do projeto, e os testes de
`suspensao-confirmacao.test.tsx` exercitam teclado e ponteiro.

---

## 🟡 Aberto

### B104 · Gravidade como canal de cor — **não é falha de 1.4.1, mas quase**

Detalhado no relatório de design. Resumo da análise de conformidade, porque a
pergunta 1 do dono foi exatamente esta:

**SC 1.4.1 (Uso de cor, A): NÃO é violado.** Medi os pares ambíguos e a
informação está redundante no **texto** do título — "Comprou" × "Devolveu",
"→ ativa" × "→ com pagamento em atraso". Cor não é o único canal para a
informação de cada item.

**O que continua sendo defeito:** o `tom` serve para varrer a lista e achar o
que é grave, e *esse* canal é só cor. `--danger` (grave) e `--primary` (bom) têm
razão de **1,04:1 no claro** e **1,02:1 no escuro** entre si — mesma
luminosidade. Dois pares de eventos usam o mesmo ícone com toms opostos
(`UserPlus`, `RefreshCw`), então a forma não desempata. Para deuteranopia, a
coluna de ícones da timeline é cinza uniforme.

Fica como 🟡 de design (B104) e não como 🔴 de acessibilidade, porque a norma
está satisfeita. **Não corrigi**: escolher ícone por tom é decisão de desenho, e
o portão duro se aplica.

---

## 🔵 Recomendações

### Foco após paginar (SC 2.4.3 / pilar 8)
Os links de paginação são `<Link>` do App Router — navegação real. O foco vai
para o `<body>` e quem usa teclado recomeça do topo do documento para voltar à
lista. Não é falha de AA, mas é o padrão que a skill recomenda gerenciar. Vale
resolver junto com o resto do painel, não só aqui.

### `aria-current` na paginação
`padroes-ui` cita `aria-current="page"` no mesmo piso do `aria-label`. Aqui não
há números de página (é cursor), então não há "página atual" a marcar — registro
para constar que a ausência é adequada, não esquecimento.

### `<span />` vazio como espaçador (`timeline.tsx:332`)
Elemento vazio só para o `justify-between` funcionar. Inofensivo para leitor de
tela (sem conteúdo, sem role), mas `<div className="ml-auto">` no irmão diria a
mesma coisa sem nó fantasma.

---

## ⚠️ Fora do escopo deste gate: dois testes vermelhos

Ao rodar a suíte para conferir a correção, **`apps/admin/test/timeline-paginacao.test.ts`
falha em 2 de 5 testes** — perda silenciosa de evento na borda da paginação
quando dois eventos empatam no mesmo instante (o cursor é só a data, `lt`).

```
FAIL  empate NA BORDA: o evento gêmeo do 25º some entre as duas páginas
FAIL  empate na borda ENTRE FONTES diferentes some do mesmo jeito
```

O próprio arquivo documenta isso como *"🔴 O DEFEITO"* — são testes escritos
vermelhos de propósito. O arquivo está **não rastreado no git** (`?? apps/admin/test/timeline-paginacao.test.ts`).

**Não é achado de acessibilidade nem de design, e não o corrigi.** Mas um evento
de suspensão que desaparece da trilha é exatamente o que a aba existe para
impedir, então registrei como **B101 🔴** em `docs/BUGS.md`, sem dono designado
por mim — cabe a quem fez o sprint 10.

## Recomendação de fechamento

Do lado de acessibilidade, **nada bloqueia**: zero 🔴, contraste aprovado nos
dois temas, foco e semântica corretos, e o único reparo objetivo já aplicado.

A ressalva do veredito é de **cobertura, não de conformidade**: sem sessão
autenticada não houve axe, nem percurso de teclado real, nem leitor de tela.
Recomendo essa passada antes do go-live do painel.
