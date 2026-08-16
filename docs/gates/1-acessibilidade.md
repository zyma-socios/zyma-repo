# Gate `acessibilidade` — Sprint 1 da **SPEC-PRE-PENTEST** (As duas corridas do suporte)

> ⚠️ Pasta compartilhada: os arquivos `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`.
> Este `1-` é da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `acessibilidade` (WCAG 2.1 AA)
- **Árvore**: branch `dev`, sobre `550e063`, com as mudanças deste sprint
- **Superfície**: `apps/admin/app/(admin)/suporte/[ticketId]/_components/ticket-actions.tsx`
  — o cabeçalho de ações do chamado. É a **única** superfície de tela que o
  sprint toca (o B65 é servidor).
- **Por que o gate existe neste sprint**: o `gates_razao` diz — *"`acessibilidade`
  porque os critérios 4 e 5 são de foco"*.
- **Veredito**: 🟢 **PASSA no que dá para medir sem sessão**, com **duas coisas
  declaradas fora de alcance** (§3) e uma delas materialmente relevante para o
  próprio critério 4.

---

## 1. O que a mudança fez pela acessibilidade

O B64 **é** um defeito de acessibilidade, não um bug com efeito colateral nela.
Um `AlertDialog` que abre sem levar o foco junto deixa o teclado parado atrás do
overlay: quem navega sem mouse não alcança "Cancelar" nem "Fechar chamado", e o
único caminho é `Esc` — se souber que o diálogo está lá. WCAG 2.4.3 (Focus
Order) e, na prática, 2.1.1 (Keyboard).

A cura mudou a **causa**: fechar deixou de ser um valor de `Select` e virou uma
ação com `AlertDialogTrigger` próprio. Sem o popover do `Select` desmontando no
mesmo commit, existe **um** `FocusScope` em jogo, e o Radix faz o que sempre
soube — leva o foco para dentro na abertura e o devolve ao gatilho no
fechamento, com o `useRestoreFocusOnClose` (B36) por cima.

Ganho colateral que vale nomear: o gatilho agora **anuncia o que faz**
(`aria-haspopup="dialog"` vem do próprio `Trigger`). Antes, a única pista de que
escolher "Fechado" abriria uma confirmação era a confirmação aparecer.

---

## 2. Sondas executadas

Em `apps/admin/test/suporte-fechar-dialogo-foco.test.tsx` (17 casos, todos
verdes). As de acessibilidade propriamente:

| Sonda | O que responde | Resultado |
|---|---|---|
| nome acessível do botão é "Fechar chamado", e o `svg` é `aria-hidden` | 4.1.2 — nome, e o ícone não vira ruído antes do verbo | ✅ |
| o gatilho tem `aria-haspopup="dialog"` | o papel é anunciado antes do clique | ✅ |
| o diálogo é `alertdialog` com nome "Fechar este chamado?" | 4.1.2 | ✅ |
| `aria-describedby` aponta para um nó que EXISTE e contém a explicação | descrição pendurada em id inexistente some sem aviso | ✅ |
| **primeira** abertura por mouse leva o foco para dentro | 2.4.3 — o caso que a mitigação antiga não cobria | ✅ (ver §3.1) |
| **primeira** abertura por `Enter` no gatilho leva o foco para dentro | 2.1.1 | ✅ |
| `Esc` fecha e devolve o foco ao gatilho, sem aplicar nada | 2.1.2 (sem armadilha de teclado) | ✅ |
| cancelar devolve o foco ao gatilho, nunca ao `<body>` | 2.4.3 | ✅ |
| **depois de fechar**, com o gatilho removido pela própria ação, o foco vai ao seletor de estado | 2.4.3 no único caminho em que não há a quem voltar | ✅ |
| os dois `combobox` continuam com `aria-labelledby` | a mudança não derrubou os rótulos vizinhos | ✅ |

**Alvo de toque**: o botão nasceu com `h-11` no celular e `h-10` no desktop — o
piso de 44px do DS (§4.1, regra 4), a mesma régua do `CouponDeactivate`. Os
botões do rodapé do diálogo receberam o mesmo tratamento (`h-11 sm:h-10`), que
eles não tinham: alturas diferentes empilhadas no mobile ficam tortas e o
"Cancelar" ficava **abaixo** do piso de toque. É correção de acessibilidade
entrando de carona, e está declarada aqui em vez de escondida no diff.

---

## 3. ⚠️ O que ficou FORA — e a parte que importa para o critério 4

### 3.1 O jsdom não enxerga o defeito que este gate curou

Medição de 17/08/2026, com o componente **antigo** montado e o diálogo aberto
pelo caminho antigo: em jsdom o foco foi para **"Cancelar", dentro do diálogo**.
No navegador com teclado, a medição registrada no próprio código dizia o
contrário — 0 de 4 aberturas entravam no diálogo.

Portanto: as sondas de foco acima **provam a regressão daqui para a frente** e
satisfazem o observável que o critério 4 pede, mas **não** demonstram que o
defeito existia — elas teriam passado no código quebrado. Quem sustenta o
critério 4 é a mudança de causa (um `FocusScope` em vez de dois) somada à
medição de navegador que o código antigo já carregava escrita.

Isto está dito também no `1-testar-sistema-features.md` §4. Está nos dois de
propósito: é a ressalva que alguém precisa encontrar de qualquer lado que abra.

### 3.2 O que exige sessão autenticada, e continua não medido

O painel vive atrás de `requireAdminContext()` com 2FA e não há sessão nesta
máquina — a mesma fronteira do `12-acessibilidade.md` e do
`custos-gate-a11y.test.tsx`:

- **leitor de tela real** (NVDA/VoiceOver) na tela do chamado;
- **foco visível renderizado** — o anel existe no `buttonVariants` e não foi
  medido em pixel nesta tela;
- **contraste medido** do botão novo. Ele usa `variant="secondary"` do DS
  (borda e texto em `--primary` sobre transparente), a mesma combinação que o
  `CouponDeactivate` já usa no painel e que passou pelos gates dos sprints 12 e
  14. Herdado, **não remedido**;
- **zoom a 200%** e **375px real** no cabeçalho com três controles em vez de
  dois. O `flex-wrap` e o `w-full sm:w-auto` cuidam disso por construção, mas
  construção não é medição.

⚠️ O **B63** (`aria-hidden-focus` do `Select` do Radix) segue **aberto e fora
deste sprint** por decisão do dono: ele vai para o sprint 6 (pentest), onde dá
para rodar axe contra o painel autenticado. Nada aqui o corrige nem o piora — o
`Select` de estado continua sendo um `Select` do Radix.

---

## 4. Suítes

`admin`: 1167 → **1184**. `check-types` e `lint` verdes.
