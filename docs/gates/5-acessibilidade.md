# Sprint 5 · `acessibilidade`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | quem rodou o sprint 5 (Claude Code), modo auditar → construir |
| **Veredito** | 🟢 passou — 3 achados 🔴/🟡 medidos e **corrigidos** neste sprint, 3 🔵 designados |
| **Escopo** | As 7 telas do `apps/admin` + os componentes de `packages/ui` tocados + o sino do `apps/web` (B52) |
| **Régua** | WCAG 2.1 AA |

## O que foi exercido

Varredura na ordem que a skill manda: **semântica → teclado/foco →
formulários → imagens → contraste (script) → ARIA suspeito**. O contraste foi
medido **uma vez, aqui** — a Fase 5 (`conserta-design-ruim`) cita estes
números em vez de remedir, para os dois relatórios não discordarem por
arredondamento.

**Ferramenta:** `dev-pack/skills/conserta-design-ruim/scripts/contrast_check.py`
(o script não existe neste repo). Três coisas sobre ele que apareceram na
prática e não estão documentadas:

- `--fix` aceita um 4º argumento com a razão alvo. Sem ele o padrão é **4.5**,
  que é piso de TEXTO — errado para borda de componente, cujo piso é **3.0**.
- `--fix` **quebra no Windows** com `UnicodeEncodeError` (usa `→`, e o console
  é cp1252). Rode com `PYTHONIOENCODING=utf-8`.
- `--css` só entende `#hex`. **Conferido neste tema:** `theme.css` tem 65
  hexadecimais e **zero** `oklch()`/`hsl()` — mas `--table-zebra` é
  `color-mix()` e `--ring` é `rgba()`, e o modo `--css` não os lê. Os dois
  foram compostos à mão para medir.

## Achados 🔴 / 🟡 — corrigidos

### B66 🟡 — `--input-border` reprovava a 1.4.11 sobre `--bg`, no tema claro

O token foi calibrado no Épico 25 contra `--surface` (#ffffff), onde passa. As
barras de filtro e busca das listagens ficam sobre `--bg` (#f7faf5) — o
cruzamento que ninguém mediu na calibração.

**A recalibração reconferiu os QUATRO cruzamentos, não só o que reprovou** —
três passavam RASPANDO, e a folga inteira do tema era de **0,05**.

| Cruzamento | Antes | Depois |
|---|---|---|
| claro `--input-border` × `--bg` | **2,91 ❌** | **3,32 ✅** |
| claro `--input-border` × `--surface` | 3,06 ✅ | 3,49 ✅ |
| escuro `--input-border` × `--bg` | 3,42 ✅ | 3,71 ✅ |
| escuro `--input-border` × `--surface` | 3,05 ✅ | 3,31 ✅ |

`#5ba180 → #559677` (claro) e `#42715c → #457761` (escuro). **A folga mínima do
tema passou de 0,05 para 0,31.**

O escuro mudou sem estar reprovado, de propósito: 3,05 é o mínimo exato, e
deixar um dos dois temas sem folga faz o tema depender de ninguém nunca encostar
numa superfície. Este token também pinta a scrollbar do `apps/web`.

> **O ajuste preserva matiz e saturação** (feito em HSL, mexendo só na
> luminosidade). O `--fix` do script desloca os três canais RGB pelo mesmo
> passo: devolveria `#519776`, um verde mais frio e mais saturado. A cor é da
> marca — ela não desbota para passar num número. O valor do script foi ponto de
> partida, não resposta.

Corrigido em `packages/ui/src/styles/theme.css:52` e `:150`, com a medição
inteira no comentário. Comentário defasado que citava "3,06 / 3,05" atualizado
em `clientes/_components/sort-select.tsx`.

### B53 🔵→corrigido — a pílula `neutral` sumia contra a zebra

`badge.tsx` usava `bg-surface-2`, e `--table-zebra` é DERIVADO de `--surface-2`
(75% dele + 25% de `--surface`). Contra a listra: **1,03:1 (claro) / 1,04:1
(escuro)**. Como a coluna "Tipo" de `/avisos` usa `neutral` em 100% das linhas,
metade da tabela mostrava pílula e metade parecia texto solto.

**Não é falha WCAG** — o texto carrega a informação e a 1.4.11 não alcança
decoração de rótulo. É ritmo visual quebrado, que é pior de diagnosticar por não
acusar em ferramenta nenhuma.

| | claro | escuro |
|---|---|---|
| pílula × zebra | 1,03 → **1,19** | 1,04 → **1,29** |
| pílula × surface | 1,06 → **1,28** | 1,10 → **1,41** |
| texto (`text-2`) na pílula | **7,32:1** | **7,10:1** |

A correção põe `neutral` na MESMA construção das irmãs (`color-mix` de uma cor
semântica com a superfície) em vez de reusar um token que a zebra também usa.

**Hairline foi medida e descartada:** `--border` contra a zebra dá 1,10 (claro) e
1,21 (escuro) — acrescentaria um traço quase tão invisível quanto o problema.

### B52 🟡 — corpo de texto do sino fora da escala

O corpo da notificação da clínica estava em `text-xs` (**12px**). O menor corpo
do DS é `small`/**14px**; `overline`/12px é eyebrow em caixa alta. O §4.1 nomeia
o público como *"médico de 50+, alguns com baixa visão, no celular"*.

**A previsão do bug se cumpriu.** Ele avisava que meia correção é pior que
nenhuma — e foi o que aconteceu antes deste sprint: o `AnnouncementItem` (o aviso
de plataforma, logo abaixo no MESMO menu) já entrega o corpo em `text-small`, e a
notificação irmã ficou dois pixels menor. Divergência tipográfica a 40px de
distância.

Corrigido nos dois itens do menu numa passada só
(`apps/web/components/dashboard/app-shell.tsx`), incluindo o estado vazio. O
carimbo de tempo continua em `text-xs` de propósito: ali o papel É de metadado, e
o `AnnouncementItem` faz igual. `test/sino-avisos.test.tsx` continua verde (15
testes).

### 🟡 novo — o painel não tinha "Pular para o conteúdo"

O `apps/web` tem skip link desde o Épico 25; o `apps/admin` nunca teve. Quem
navega por teclado atravessava a nav inteira a cada troca de tela — 5 destinos
hoje, 6 com o Financeiro — e no mobile ainda passa antes pelo gatilho do menu.

Corrigido em `(admin)/layout.tsx`, com `id="conteudo"` + `tabIndex={-1}` no
`<main>`: sem o `tabIndex` o navegador rola até a âncora e deixa o foco onde
estava, e a tabulação seguinte volta para a nav — o pulo desfaz a si mesmo.

## Trava automatizada acrescentada

O `Sheet` (o drawer que substituiu a tira de navegação) entrou no lock de
`axe-core` de `packages/ui/test/a11y.test.tsx` — **14 casos, todos verdes**.
Radix exige `Title` no conteúdo; sem ele o diálogo se anuncia sem nome.

## Achados 🔵 designados (não corrigidos)

| # | Onde | O quê |
|---|---|---|
| 🔵 1 | `period-select.tsx`, `sort-select.tsx` | O rótulo do seletor é um `<label>` sem `for`, apontado por `aria-labelledby`. Funciona e não viola nada (axe não tem regra de "label órfã"), mas `<label>` sem controle associado é inerte — o elemento certo é `<span>`. Padrão herdado do sprint 1; trocar nos dois de uma vez |
| 🔵 2 | `(admin)/page.tsx` | Trocar o período re-renderiza os KPIs sem anúncio para leitor de tela. A rota não muda de path, então o route announcer do Next pode não disparar. Uma região viva na faixa de KPIs resolveria |
| 🔵 3 | `apps/admin` e `apps/site` | `tw-animate-css` só está instalado no `apps/web`: todo `data-[state=open]:animate-in` de `packages/ui` é letra morta nos outros dois. Não quebra nada — os componentes funcionam, só não animam. Corrigir exige `pnpm install`, **impossível nesta máquina** (`pnpm` com Permission denied) |

## Percurso de teclado simulado

`/clientes/[tenantId]`, do topo: skip link → (mobile) gatilho do menu → marca →
tema → breadcrumb "Clientes" → gatilho "Editar exceção" → as 4 abas (setas
navegam, Tab sai do grupo) → conteúdo da aba ativa → "Ver todas as capacidades".
Abrir "Editar exceção" prende o foco no diálogo; Esc fecha e **devolve o foco ao
gatilho** — pelo mecanismo do B75, que este sprint não desfez e que o `Sheet`
herdou por construção.

O que o leitor de tela anuncia no hero: *"Clínica São Lucas, título nível 1"* —
sem as iniciais do avatar, que ficaram `aria-hidden` porque são atalho visual
para o nome que vem logo em seguida.

## O que este relatório NÃO cobre

Análise estática e jsdom não pegam tudo, e é honesto dizer o que falta:

- **axe DevTools num navegador real**, nas 7 telas, nos dois temas. O lock de
  `axe-core` roda sobre componentes isolados em jsdom — ele não vê composição de
  página nem ordem de foco entre componentes.
- **Um percurso real de teclado**, feito por uma pessoa, em 375px e em desktop.
- **Leitor de tela (NVDA/VoiceOver)** nos fluxos críticos: abrir o drawer,
  trocar de aba no detalhe do cliente, e salvar uma exceção de entitlement.
- **Alvo de toque e reflow medidos em pixel real** — jsdom não calcula
  geometria. A conferência de 375px é da Fase 5.

Nada disso foi possível nesta sessão: o painel exige login com 2FA TOTP e não há
sessão disponível. A verificação que coube foi `next build` (7 rotas compilam),
517 testes do admin, 76 do `packages/ui` e o lock de axe.
