# Sprint 8 · `acessibilidade`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | `design-review` (Claude Code), modo auditar → construir |
| **Veredito** | 🟢 passou — 1 🔴 e 1 🟡 **medidos e corrigidos** neste gate; 2 🟡 designados (mexem em desenho ou em `packages/ui`); 4 🔵 |
| **Escopo** | As 4 superfícies novas da feature 8.4 + os primitivos de `packages/ui` que elas compõem |
| **Régua** | WCAG 2.1 AA |
| **Ordem** | Este gate rodou **antes** do `conserta-design-ruim`, como o pack exige — o contraste é medido aqui e citado lá |

## Superfícies auditadas

1. `apps/admin/app/(admin)/clientes/[tenantId]/_components/suspension-dialog.tsx`
2. `apps/admin/app/(admin)/clientes/[tenantId]/_components/client-detail.tsx`
3. `apps/admin/app/(admin)/clientes/_components/clients-table.tsx`
4. `apps/web/app/clinica-suspensa/page.tsx`

Primitivos alcançados: `dialog.tsx`, `use-restore-focus.ts`, `button.tsx`,
`select.tsx`, `label.tsx`, `input.tsx`, `alert.tsx`, `badge.tsx`, `table.tsx`,
`theme.css`.

## ⚠️ Restrições do ambiente — declaradas

- **Não há sessão.** O painel exige 2FA TOTP e não tem self-signup; o `apps/web`
  exige clínica suspensa de verdade. **Nenhuma das quatro telas pode ser aberta
  em navegador nesta máquina.** Logo: sem axe DevTools, sem percurso real de
  teclado, sem leitor de tela, sem geometria medida em pixel.
- **A auditoria de 375px real é impossível** e a substituição está declarada
  achado a achado: medição **no código** (classes de alvo, contagem de
  caracteres, escala tipográfica) e **sondas em jsdom** que renderizam o
  componente de verdade e leem o DOM resultante.
- **`pnpm` quebrado.** Tudo rodou por bin local: `./node_modules/.bin/eslint`,
  `./node_modules/.bin/vitest run`, `node ../../node_modules/typescript/bin/tsc
  --noEmit`.
- **O script de contraste** (`dev-pack/skills/conserta-design-ruim/scripts/contrast_check.py`,
  fora deste repo) rodou com `PYTHONIOENCODING=utf-8` (ele quebra no Windows com
  `UnicodeEncodeError`). `--css` só lê `#hex`, então **todo `color-mix()` foi
  composto à mão** antes de medir — as composições estão na tabela abaixo.
- **`--input-border` não foi remedido**: os quatro cruzamentos estão em
  `docs/gates/5-acessibilidade.md` (B66) e valem sem alteração.

## Método

Varredura na ordem da skill — **semântica → teclado/foco → formulários →
imagens → contraste (script) → ARIA suspeito** — e, onde a leitura não bastava,
**sonda descartável em jsdom**: o componente real renderizado, o DOM interrogado,
a sonda apagada. Foi assim que os dois achados corrigidos deixaram de ser
suspeita e viraram medida.

---

## 🔴 Falhas — bloqueiam uso · **1, CORRIGIDA**

### 🔴 1 — a troca de etapa mantinha o foco no botão, e o botão virava "Suspender agora"

**Onde**: `suspension-dialog.tsx`, `DialogFooter` do `SuspendDialog`.

**Valor MEDIDO** (sonda em jsdom, componente real):

```
MESMO NÓ DOM?          true
FOCO DEPOIS:           BUTTON "Suspender agora"
É O BOTÃO CONFIRMAR?   true
```

As duas etapas renderizam o mesmo par de `<Button>` na mesma posição do
`DialogFooter`. O React reconcilia por posição e tipo e **reaproveita o nó
`<button>`** — o elemento de "Revisar" e o de "Suspender agora" são o mesmo
objeto DOM, e ele **continua com o foco** depois da troca.

**Por que importa** — WCAG 2.4.3 (Focus Order) e 3.2.2 (On Input):

- **Teclado**: Enter em "Revisar" deixa o foco sobre um botão que passou a se
  chamar "Suspender agora". Tecla segurada (repeat de `keydown` → `click`)
  confirma a suspensão **sem que a etapa 2 tenha sido lida**. A confirmação em
  duas etapas, que é a mitigação inteira desta tela, colapsa.
- **Leitor de tela**: o nome acessível do elemento focado muda sozinho, e os
  três efeitos — que entram **acima** do ponto de foco — nunca são anunciados.
  Medido: **0** elementos `[aria-live]`, `[role=status]` ou `[role=alert]` no
  diálogo na etapa 2.

**Valor esperado**: ao trocar de etapa, o foco vai para o conteúdo novo; o
controle destrutivo não herda o foco do controle anterior.

**Correção — APLICADA**: o corpo de cada etapa recebeu `tabIndex={-1}` +
`focus-visible:outline-none` (o mesmo molde do `<main>` do skip link do painel —
foco programático não casa `:focus-visible`, então não aparece anel) e um efeito
move o foco para lá quando `etapa` muda. Um ref `etapaAnterior` impede que
reabrir o diálogo (que devolve a etapa para 1) conte como troca e roube o foco
que o Radix acabou de posicionar.

Verificado depois da correção, na mesma sonda:

```
etapa2 — foco no confirmar?  false
etapa2 — foco lê:            "Clínica X será suspensa por Violação dos Termos de Uso."
etapa1 — foco lê:            "Motivo*Violação dos Termos de UsoReferên…"
foco após Esc:               "Suspender clínica"        ← B75 intacto
ao reabrir, foco em:         BUTTON "Escolha o motivo"  ← Radix, não roubado
```

> ⚠️ **Metade deste achado NÃO é de acessibilidade e continua aberta.** O foco
> resolve o teclado. O **ponteiro** não: os dois botões ficam alinhados à direita
> nas duas etapas, então o cursor que clicou "Revisar" está dentro de "Suspender
> agora", e um duplo-clique confirma. Fechar isso exige mexer no desenho do
> rodapé — está como 🔴 nº 2 em `docs/gates/8-conserta-design-ruim.md`, sem
> correção aplicada, esperando o dono.

---

## 🟡 Achados — degradam a experiência

### 🟡 1 — o Select de motivo não dizia que era obrigatório · **CORRIGIDO**

**Onde**: `suspension-dialog.tsx`, campo "Motivo".

**Valor MEDIDO**: `<Label htmlFor="motivo-suspensao" required>` desenha o `*`,
mas o gatilho do Radix vinha com `aria-required: null`.

**Por que importa** — WCAG 3.3.2 (Labels or Instructions): o `*` era um sinal
**exclusivamente visual**. Quem usa leitor de tela não tinha como saber que o
campo é obrigatório. O botão "Revisar" já ficava desabilitado sem motivo, mas
"controle desabilitado" não é a mesma informação que "campo obrigatório".

**Valor esperado**: `aria-required="true"` no gatilho.

**Correção — APLICADA**: `required` no `<Select>` (o Root do Radix é quem emite o
atributo no gatilho). Medido depois: `aria-required agora: true`.

### 🟡 2 — `/clinica-suspensa` não tem `<h1>`, e o outline começa em `<h5>`

**Onde**: `apps/web/app/clinica-suspensa/page.tsx:71-91`.

**Valor MEDIDO**: `AlertTitle` de `packages/ui/src/alert.tsx:39` renderiza
`<h5>` fixo. O outline da página é **h5 → h2**. Não há `<h1>`.

**Por que importa** — WCAG 1.3.1 (Info and Relationships) e 2.4.6 (Headings and
Labels): a frase que É o assunto da página ("*Clínica X está com o acesso
suspenso*") é o heading de menor peso do documento, e quem navega por headings
não tem ponto de entrada. É uma página de beco: sem nav, sem skip link, sem
`AppShell` — o heading é a única estrutura que ela tem.

**Valor esperado**: `<h1>` como título do aviso; nível 2 para "O que continua
disponível".

**Correção proposta — NÃO APLICADA**: `AlertTitle` renderiza `<h5>` sem
possibilidade de troca. O conserto certo é uma prop `as` no primitivo (default
`h5`, zero mudança visual) e `as="h1"` aqui. **Não apliquei** porque `AlertTitle`
é compartilhado pelos três apps e alterar a API do DS numa auditoria é escopo que
não me pertence. **Dono: `frontend-developer`.**

### 🟡 3 — alvo de toque de 40px nos rodapés dos dois diálogos

**Onde**: `suspension-dialog.tsx` — os 4 botões de rodapé (`Cancelar`,
`Revisar`, `Voltar`, `Suspender agora`, `Cancelar`, `Reativar agora`) e os 2
gatilhos no `PageHeader`, todos `size="md"`.

**Valor MEDIDO**: `button.tsx:33` → `md: "h-10 px-4 text-sm"` = **40px**.

**Valor esperado**: **44px** no mobile — régua do projeto (AGENTS.md §6, DS §2.1)
e WCAG 2.5.5 (AAA).

> ⚠️ **Isto NÃO reprova a SC 2.5.8**: o piso dela é **24px**, e é piso de
> **ponteiro**, não de toque. Registro aqui para o número não ser citado errado
> depois; a régua que reprova é a do projeto.

**O que passou** e mostra que o padrão existe: `Input` e `SelectTrigger` são
`h-11` (44px), o botão de fechar do `Dialog` é `size-11`, e os dois links de
`/clinica-suspensa` têm `min-h-11`. Só o rodapé dos diálogos ficou de fora.

**Correção proposta — NÃO APLICADA** (altura é desenho): `className="h-11 sm:h-10"`,
exatamente como `planos/_components/coupon-deactivate.tsx:174` já faz, com o
comentário de lá — *"`h-11` no celular nos DOIS: o piso de toque vale para a ação
destrutiva (DS §2.1)"*. Detalhado como 🟡 nº 4 em
`docs/gates/8-conserta-design-ruim.md`. **Dono: o dono do desenho.**

---

## 🔵 Recomendações

| # | Onde | O quê |
|---|---|---|
| 🔵 1 | `suspension-dialog.tsx` — `motivo-suspensao`, `caseref-suspensao`, `caseref-ajuda` | Ids **fixos** em vez de `useId()`. Hoje há uma instância por página, então não há colisão e nada reprova. Mas o irmão de pasta (`entitlement-editor.tsx`) usa `useId()` para os quatro campos dele, e o dia em que esta tela tiver dois diálogos (ou um `<SuspensionDialog>` numa lista) nascem ids duplicados — e `<label for>` duplicado aponta silenciosamente para o primeiro |
| 🔵 2 | `suspension-dialog.tsx`, etapa 2 | **Não há região viva** (medido: 0). Com a correção do 🔴 1 isso deixou de ser problema — o corpo focado é lido inteiro — e por isso **não acrescentei uma**: `aria-live` somado a foco movido faz o leitor anunciar o mesmo texto duas vezes. Fica registrado para quem mexer no foco depois não achar que faltou |
| 🔵 3 | `suspension-dialog.tsx` | É `Dialog` (`role="dialog"`), não `AlertDialog` (`role="alertdialog"`). O precedente destrutivo do painel — `coupon-deactivate.tsx`, ação **menos** grave — usa `AlertDialog`. Muda o anúncio de abertura e tira o fechamento por clique fora |
| 🔵 4 | `apps/admin/test/` | As três suítes novas do sprint (`suspensao-acoes`, `suspensao-banco`, `suspensao-sabotagem`) são de action, banco e sabotagem. **Não há teste de tela** para o diálogo de duas etapas — o carimbo `criadoEm`, o `Voltar` e agora o foco não têm trava. O molde existe pronto em `cupons-editor.test.tsx` (46 testes, mesma mecânica de duas etapas + relógio falso) |

---

## Contraste — MEDIDO, não estimado

Ferramenta: `contrast_check.py` com `PYTHONIOENCODING=utf-8`. Os `color-mix()`
foram compostos à mão porque `--css` só lê `#hex`.

**Composições usadas** (interpolação em sRGB, como o `in srgb` do CSS manda):

| Token | Claro | Escuro |
|---|---|---|
| `Badge variant="danger"` bg = `color-mix(--danger 12%, --surface)` | `#f7e4e4` | `#342f2b` |
| `--table-zebra` = `color-mix(--surface-2 75%, --surface)` | `#f4f8f3` | `#202520` |
| `Alert destructive` bg = `bg-danger/10` sobre `--surface` | `#f8e8e8` | `#2f2c28` |

### Texto — o que a 1.4.3 alcança. **Todos passam AA.**

| Par | Claro | Escuro |
|---|---|---|
| texto do selo (`--danger`) × fundo do selo | **5,28:1 ✅** | **7,79:1 ✅** |
| texto do erro (`--danger`) × `Alert destructive` | **5,45:1 ✅** | **8,18:1 ✅** |
| `--muted` × `--surface` (ajuda do campo, copy de `/clinica-suspensa`) | **5,63:1 ✅** | **7,52:1 ✅** |
| `--primary` × `--surface` (links de `/clinica-suspensa`) | **6,74:1 ✅** | **10,32:1 ✅** |

### Presença da pílula — o que a 1.4.11 **não** alcança

A 1.4.11 não cobre decoração de rótulo: o texto carrega a informação e ele passa.
Estes números medem se a pílula **se vê**, e o B53 (sprint 5) já estabeleceu o
piso desta base.

| Fundo do selo `danger` contra… | Claro | Escuro | Piso do B53 (claro) |
|---|---|---|---|
| `--surface` (card do mobile, diálogo, linha ímpar) | 1,22:1 | 1,29:1 | 1,28 |
| `--table-zebra` (linha par da tabela) | **1,14:1** | 1,18:1 | **1,19** |
| `--bg` (o hero do `PageHeader`) | 1,16:1 | 1,45:1 | — |

O cruzamento contra a zebra fica **abaixo** do piso que o B53 fixou. Não é falha
WCAG e por isso está no relatório de design (🟡 nº 7), não aqui.

**Dark mode**: íntegro nos três selos e nos dois diálogos. A `danger` no escuro
tem mais presença que no claro (1,29 × 1,22), e o texto sobra
(7,79:1 contra 5,28:1).

---

## O que PASSOU — nomeado, para não se perder na próxima revisão

- **Foco devolvido ao gatilho** ao fechar. Medido nos dois caminhos (Esc e
  botão): `foco após Esc: "Suspender clínica"`. O mecanismo do **B75**
  (`use-restore-focus.ts`, captura na fase de render) continua valendo, e a
  correção do 🔴 1 não o desfez.
- **Nome acessível dos dois campos**, medido com `computeAccessibleName`
  (`dom-accessibility-api`, o mesmo motor do `getByRole` do Testing Library):
  combobox = **"Motivo"**, input = **"Referência do caso (opcional)"**.
  ⚠️ O `<Label htmlFor>` apontando para o **gatilho do Radix** funciona — chequei
  porque o padrão do irmão de pasta é outro (`aria-labelledby`), e a divergência
  parecia defeito. Não é.
- **`aria-describedby="caseref-ajuda"`** presente e resolvendo para o parágrafo
  de ajuda.
- **Erro do servidor é anunciado**: `Alert` tem `role="alert"`
  (`alert.tsx:27`), e ele é **inserido** no DOM quando o erro chega — que é
  exatamente o caso em que `role="alert"` dispara.
- **Estado de pendência não tira o foco**: os botões usam `loading`, e
  `button.tsx:79` converte isso em `aria-disabled` + `aria-busy` + `role="status"`
  com "Carregando…", **nunca** `disabled`. O precedente registrado em
  `sort-select.tsx` (`disabled` no gatilho do Radix joga o foco no `<body>`)
  **não se repete aqui**: nenhum `Select` deste diálogo recebe `disabled` — ao
  contrário de `entitlement-editor.tsx:202,225`, que recebe.
- **`lang="pt-BR"`** (`apps/web/app/layout.tsx:62`) e **um único `<main>`** em
  `/clinica-suspensa` — a página fica fora do grupo `(app)`, então não há
  concorrência de landmark.
- **`prefers-reduced-motion`** resolvido na raiz (`theme.css:422`), com a nota do
  `0.01ms` em vez de `none` para o Radix não ficar com conteúdo órfão na tela.
- **Ícones decorativos**: todos os 5 `lucide` das quatro superfícies têm
  `aria-hidden`. As iniciais do avatar do hero também.
- **Alvos de 44px** onde já estavam certos: `Input` e `SelectTrigger` (`h-11`),
  fechar do diálogo (`size-11`), os dois links de `/clinica-suspensa`
  (`min-h-11`).

## O que este relatório NÃO cobre

- **axe DevTools num navegador real**, nas 4 telas, nos dois temas.
- **Percurso real de teclado** feito por uma pessoa, em 375px e em desktop.
- **Leitor de tela (NVDA/VoiceOver)** no fluxo que importa: abrir, escolher o
  motivo, revisar, voltar, confirmar.
- **Geometria em pixel real** — jsdom não calcula layout. O selo do hero em
  375px é estimativa por contagem de caractere; ver 🟡 nº 6 do relatório de
  design.

## Verificação executada

| | |
|---|---|
| `./node_modules/.bin/eslint "app/(admin)/clientes"` | limpo |
| `node ../../node_modules/typescript/bin/tsc --noEmit` (admin) | 0 erros |
| `./node_modules/.bin/vitest run` (admin) | **629/629 verdes**, 29 arquivos |
| `./node_modules/.bin/vitest run test/app-context-suspensao.test.ts` (web) | 10/10 verdes |

## Correções aplicadas neste gate

| Arquivo | O quê |
|---|---|
| `apps/admin/app/(admin)/clientes/[tenantId]/_components/suspension-dialog.tsx` | Foco movido para o corpo da etapa ao trocar de etapa (🔴 1), com `etapaAnterior` guardando a reabertura. Comentário no arquivo explica a medição e o porquê |
| `apps/admin/app/(admin)/clientes/[tenantId]/_components/suspension-dialog.tsx` | `required` no `<Select>` de motivo → `aria-required="true"` (🟡 1) |

**Nenhuma delas muda um pixel.** Nenhuma correção de design foi aplicada — essas
estão no outro relatório, esperando o dono.
