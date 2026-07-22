# Relatório — Épico 25: acessibilidade (WCAG 2.1 AA)

Branch `feat/acessibilidade`, base `dev` em `86f8bce`.

---

## Skills disponíveis (conferido no início)

| Skill | Disponível | Usada |
|---|---|---|
| `acessibilidade` (a sua) | **não** — não está instalada | — |
| `design:accessibility-review` (plugin) | sim | não invoquei como skill: a auditoria foi feita lendo o código-fonte dos dois apps contra a WCAG 2.1 AA, que é o que o prompt manda fazer na ausência da sua |

Segui WCAG 2.1 AA, como o prompt instrui.

---

## O achado que eu não teria encontrado sozinho

**O anel de foco do app inteiro tinha 1,26:1.**

O repositório fez a parte difícil certo: `focus-visible:outline-none` seguido de
`focus-visible:ring-[3px] focus-visible:ring-ring` em **116 lugares**, com
disciplina. O que ninguém tinha medido é a cor para onde o token apontava:

```css
--ring: rgba(0, 105, 72, 0.15);   /* compõe para rgb(210,228,219) → 1,26:1 */
--ring: rgba(94, 224, 164, 0.18); /* escuro → 1,51:1 */
```

A 15% de opacidade o anel **não existe** para quem enxerga pouco. O padrão
estava certo e o token estava errado — então uma linha por tema conserta os
116 lugares.

Escolhi com margem em vez do mínimo: `0,75` no claro (3,77:1 sobre o fundo,
3,90:1 sobre card) e `0,55` no escuro (4,15:1 / 4,01:1). O mínimo (0,65) dava
3,07:1, e "passa raspando" não é alvo quando o usuário é médico de 50+ com
baixa visão no celular.

> **Isto muda a aparência do foco em todo o app** — o anel deixa de ser um
> brilho quase invisível e passa a ser uma borda nítida. É mudança visível de
> design aprovado. Apliquei porque é reprovação direta de dois critérios AA
> (2.4.7 e 1.4.11) que este épico existe para consertar, mas se você achar
> forte demais, é uma linha por tema.

---

## Contraste — os dois pares corrigidos, medidos no navegador

| Par | Antes | Depois | Mínimo |
|---|---|---|---|
| `--input-border` claro sobre campo branco | 1,87:1 | **3,06:1** | 3:1 |
| `--input-border` escuro | 2,81:1 | **3,05:1** | 3:1 |
| `--ring` claro sobre `--bg` | 1,26:1 | **3,77:1** | 3:1 |
| `--ring` claro sobre card | 1,26:1 | **3,90:1** | 3:1 |
| `--ring` escuro sobre `--bg` | 1,51:1 | **4,15:1** | 3:1 |
| `--ring` escuro sobre card | 1,51:1 | **4,01:1** | 3:1 |

A borda de campo era a pendência conhecida desde o Épico 19 — o hex já estava
calculado no `RELATORIO-SITE-AJUSTES.md` e eu recalculei antes de aplicar.

**Como medi:** não confiei no relatório antigo nem só na conta em Node. Subi os
dois servidores, li `getComputedStyle` do token real e compus o alpha sobre o
fundo real, nos dois temas. Vale contar que **minha primeira medição no
navegador deu 1,04:1 e estava errada** — o Chrome serializa `rgba()` como hex
de 8 dígitos (`#5ee0a48c`) e meu parser lia dígitos soltos do hex. Corrigi o
parser; os números da tabela são os da segunda medição.

---

## P0 — o que impedia a tarefa

### 1. Anel de foco invisível — SISTÊMICO
Acima. `theme.css`, um token por tema.

### 2. O cartão do kanban achatava os próprios controles
`board.tsx:417` — os `attributes` do dnd-kit trazem `role="button"`. Pela regra
ARIA de filhos presentacionais, os descendentes podem ser achatados, e o
VoiceOver no iOS achata. Dentro do cartão estão **dois controles reais**: o
link do prontuário e o menu "Mover para" — que é justamente a alternativa
acessível ao arrastar.

O resultado era cruel: quem usa leitor de tela no celular ouvia *"Paciente
Maria Silva. Arraste para mudar de coluna, botão"* e não achava nem o link nem
o menu. O único caminho oferecido — arrastar — é o que um leitor de tela de
toque não faz.

Agora só o `role` é removido. `tabIndex`, `aria-roledescription` e
`aria-describedby` sobrevivem, porque é o `aria-describedby` que carrega as
instruções de teclado do dnd-kit.

> **O que já estava certo e não toquei:** o `KeyboardSensor` está ligado, os
> anúncios em pt-BR existem, e há um menu "Mover para" redundante. Essa parte
> foi bem feita.

### 3. `Button` derrubava o foco ao carregar — SISTÊMICO
`button.tsx:66` fazia `disabled={disabled || loading}`. Desabilitar o botão que
está com o foco tira o elemento da árvore de acessibilidade, e o navegador joga
o foco para o `<body>`. **Isso acontecia em todo salvamento do app.**

A pessoa aperta Enter em "Salvar", o foco some para o topo do documento, o
`sr-only` "Carregando…" nunca é lido, e ao terminar ela precisa tabular a
página inteira para voltar. Com leitor de tela, isso soa como o app ter se
reiniciado sozinho.

Agora `aria-disabled` (anuncia sem tirar o foco), clique neutralizado, e o
"Carregando…" ganhou `role="status"` para ser **anunciado**, não só existir.

---

## P1 corrigidos

**Erro de formulário nunca anunciado** — `form.tsx`, `role="alert"` no
`FormMessage`. O `aria-describedby` já fazia o **primeiro** erro ser lido
(o react-hook-form move o foco); o segundo em diante, e qualquer erro
assíncrono, ficavam mudos. Uma linha, todo formulário dos dois apps.

**Toasts sumiam em 4 segundos** — e em vários fluxos o toast é o **único** canal
de erro: paciente que não mudou de coluna, transação que não salvou, exportação
que falhou. Quatro segundos no topo da tela, acima de onde o polegar e os olhos
estão no celular, com 200% de zoom podendo nem entrar na viewport. A ação
falha, a tela volta ao que era, e a explicação já foi embora — a pessoa conclui
que o app está quebrado. Agora 8s, com `closeButton` e `richColors` (sucesso e
erro eram visualmente idênticos, o que também reprovava 1.4.1).

**Alvos de toque abaixo de 44px** — seis botões de ícone (32px) e dois chips
(36px). Entre eles, o pior: o gatilho "Mover para outra coluna" do kanban, que
é o **único** caminho não-arrastar, colado num link que navega para outra tela.
Num celular, arrastar exige segurar 250ms — então aquele botão de 32px *é* o
caminho móvel, e o toque errado abre o prontuário.

> **A correção não muda o desenho.** Subir para `size-11` engordaria o ícone em
> sete telas aprovadas. Criei `.toque-44`, que amplia a área por
> pseudo-elemento centrado: o círculo continua com 32px, o dedo acerta 44.

**Instruções de arrastar em inglês na agenda** — `agenda-client.tsx` tinha o
`KeyboardSensor` ligado mas nenhuma prop `accessibility`, então o dnd-kit
injetava *"Draggable item was picked up…"* numa região `aria-live` de um
documento `lang="pt-BR"`. Lido com fonética portuguesa, é ininteligível. O
kanban já fazia certo; a agenda ficou para trás.

**Sem skip link nos dois apps** — quem navega por teclado atravessava logo,
busca, três menus e até oito links da sidebar **a cada troca de página**.
Adicionado nos dois, com `tabIndex={-1}` no `<main>` para o foco mover de
verdade (sem isso o navegador só rola e o leitor continua no menu).

**"Montando…" da exportação era mudo** — o botão usava `disabled`, então herdava
o problema nº 3 e o rótulo trocava num elemento sem foco. Um export clínico leva
dezenas de segundos; silêncio nesse tempo faz a pessoa tocar de novo. Corrigido
para `loading` + região `role="status"`.

**Campo obrigatório sem marca visível** — `Label` ganhou `required`, que
renderiza o asterisco (`aria-hidden`, porque o `aria-required` já anuncia). É a
raiz; falta rosquear nos 16 call sites (ver pendências).

---

## Bloco 3 — a trava

`packages/ui/test/a11y.test.tsx` — 13 testes com **axe-core** sobre os
componentes base, rodando no `pnpm test` do turbo. Uma violação nova reprova o
build.

Dois dos testes são **negativos** (botão de ícone sem rótulo, input sem label) e
confirmam que o axe realmente acusa — sem eles a trava poderia estar passando
por não testar nada.

Regra desligada e por quê: `color-contrast`. O jsdom não aplica CSS externo,
então toda cor computada é transparente e a regra dispara falso positivo em
tudo. O contraste deste DS é auditado por token, com número calculado (tabela
acima).

**Honestidade sobre o alcance:** isso cobre os componentes base, não composição
de página, ordem de foco entre componentes, nem nada que dependa de geometria —
jsdom não calcula layout, então alvo de toque e reflow **não** são verificáveis
ali. Continua sendo auditoria humana.

`docs/design-system-app.md` §4.1 — sete regras fixadas, com o porquê de cada
uma, para o próximo componente já nascer certo.

---

## O que a auditoria checou e passou limpo

Vale registrar, para ninguém re-auditar:

- **Diálogos, dropdowns, popovers, selects, tabs, tooltips.** Tudo em
  `packages/ui` embrulha Radix e nenhum sobrescreve foco: armadilha, retorno ao
  gatilho e Esc vêm herdados. O `terms-gate` bloqueia Esc de propósito (gate
  legal) e ainda assim mantém a armadilha e o retorno.
- **`prefers-reduced-motion`.** Estava **genuinamente completo** — `reveal.tsx`
  e `hero-depth.tsx` desistem antes de armar e deixam o estado final como
  padrão, `product-preview.css` cobre as três animações em loop, e há
  `motion-reduce:` em ~40 lugares. Eu tinha acrescentado uma regra global
  achando que faltava; ela ficou como rede, não como correção — e o comentário
  no CSS diz isso.
- **Reflow a 320px.** As duas tabelas de largura mínima estão dentro de
  `overflow-x-auto` e são dados bidimensionais (exceção da 1.4.10); o financeiro
  ainda tem visão de cartões no mobile.
- **Gráfico de fluxo de caixa.** SVG `aria-hidden` com tabela `sr-only`
  equivalente, `scope` correto. Sobreviveu.
- **Hierarquia de títulos e `lang="pt-BR"`.** Um `<h1>` por página garantido por
  construção no `PageHeader`; `lang` nos dois apps.
- **Slots vazios da agenda com `tabIndex={-1}`.** Não é violação: tirar ~100
  meias-horas da ordem de tabulação é correto, e existe caminho equivalente pelo
  botão "Novo agendamento".
- **`Pagination`.** `min-h-11`, `aria-current`, `aria-label` por link,
  desabilitado como `<span aria-disabled>` em vez de âncora morta. É o modelo
  para o resto.

---

## Pendências — o que NÃO foi corrigido

**P1 que ficaram, com arquivo:linha:**

1. **Rosquear `required` nos 16 campos.** A raiz está pronta (`Label`), falta
   passar a prop: `appointment-dialog.tsx:206,216` · `stage-dialogs.tsx:72,131`
   · `transaction-dialogs.tsx:169,182,403,514,526,791` ·
   `finance-settings.tsx:459,574` · `team-client.tsx:481` ·
   `quick-links.tsx:180,193` · `share-access.tsx:69` · `contact-form.tsx:160`.
   Mecânico, mas são 16 arquivos e preferi não misturar com as correções
   sistêmicas.
2. **Busca mobile não move o foco** (`app-shell.tsx:539-569`): abre a sobreposição
   e o foco fica no botão coberto; Esc não fecha; os controles atrás continuam
   na ordem de tabulação.
3. **Financeiro usa três padrões de rótulo** — confirmado, mas menor do que a
   nota sugeria: 40+ dos ~46 campos usam o padrão certo. Os desvios são
   `finance-tabs.tsx:357-376` (label envolvente + `aria-label`, que sobrescreve
   o texto visível — risco de 2.5.3) e `:383,403,422` (só `aria-label`, sem
   rótulo visível).

**P2:**

4. `assistant-fab.tsx:58` é um diálogo feito à mão, sem `aria-modal`, sem
   armadilha de foco e sem Esc. Só não é P1 porque está atrás de
   `ASSISTANT_FAB=1` e é maquete assumida — **mas não pode subir assim.**

**Não verificado em tela:** o painel de preview não pinta (limitação conhecida
desde o Épico 16), então zoom a 200% e reflow a 320px foram avaliados lendo o
CSS, não olhando. O que eu **consegui** verificar de verdade no navegador: os
seis contrastes da tabela, o skip link (é o primeiro focável, recebe foco, sai
do `sr-only` ao focar, e move o foco para o `<main>`), e a regra `.toque-44`
chegando ao CSS servido.

**Nenhum teste com leitor de tela real** (NVDA/VoiceOver). Os achados de leitor
de tela vêm de leitura de código e da semântica ARIA, não de escuta.

`lint`, `check-types`, `test` e `build` verdes. Nada enviado ao `origin`.
