# Gate `conserta-design-ruim` — sprint 4 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026 · sprint **4, "O chat de verdade"** · foco em **375px**
> ⚠️ **Não confundir com `docs/gates/4-conserta-design-ruim.md`**, da
> `SPEC-ADMIN-OPERACAO`.

Superfície: o FAB e o painel do chat
([`assistant-fab.tsx`](../../apps/web/components/dashboard/assistant-fab.tsx)) e
os componentes de `components/assistant/`.

⚠️ **Auditoria por MEDIÇÃO no código e nos tokens, não no olho.** O browser
desta máquina não renderiza página autenticada com `loading.tsx`, e a área
`(app)` tem — a conferência visual a 375px continua sendo do dono, e está dito
no próprio teste de geometria do sprint. O que dá para medir sem tela foi
medido: régua do Tailwind (1 unidade = 0,25rem = 4px), tokens do
`packages/ui/src/styles/theme.css`, e o `contrast_check.py` nos pares reais.

## Baseline de branding

| | claro | escuro |
|---|---|---|
| `--primary` | `#006948` | `#5ee0a4` |
| `--on-primary` | `#ffffff` | `#00382a` |
| `--surface` / `--surface-2` | `#ffffff` / `#f1f5ef` | `#181d19` / `#222823` |
| `--text` / `--text-2` / `--muted` | `#181d1a` / `#3f4943` / `#5b6b63` | `#e3e8e4` / `#bfc9c1` / `#9fb0a6` |
| `--sec-container` | `#adedd3` | `#0b513d` |

Escala de espaçamento: base 4px. Botão de ícone do design system:
`icon: "size-11"` = **44px** ([`packages/ui/src/button.tsx:35`](../../packages/ui/src/button.tsx:35)).

## Resumo

**2 🔴 · 1 🟡 · 2 🔵.** O painel é bem construído onde costuma falhar — o
contraste passa AA em todos os pares (a maioria em AAA), a animação usa só
`opacity`/`transform` com `prefers-reduced-motion` respeitado, e a geometria do
painel foi calculada, não chutada. As duas falhas são de **borda inferior no
celular**: o botão flutuante ignora a safe area que a própria tab bar respeita,
e os dois botões de ícone foram escritos à mão abaixo do tamanho que o design
system já define.

## 🔴 Falhas

### 🔴 1 — o FAB fica POR CIMA da tab bar em todo iPhone com home indicator

**Medido:**

| elemento | classe | altura real |
|---|---|---|
| tab bar | `fixed inset-x-0 bottom-0 … pb-[env(safe-area-inset-bottom)]`, itens `h-14` | **56px + inset** |
| FAB | `fixed bottom-20 … size-14` | ocupa de **80px** a 136px |

[`app-shell.tsx:1071`](../../apps/web/components/dashboard/app-shell.tsx:1071)
aplica `pb-[env(safe-area-inset-bottom)]` na tab bar. Num iPhone 14 o
`safe-area-inset-bottom` é **34px**, então a barra ocupa **90px** — e o FAB
começa em **80px**.

☠️ **Sobreposição de 10px**, no canto superior direito da barra, que é onde mora
o 5º item da grade de 5 colunas. O FAB é `right-4`, exatamente ali.

**Por que passou pelo AC-4.3.6**: o critério fala do **painel**, e o painel está
certo (144px > 90px, sobra folga). O caso extra que o teste acrescentou sobre o
FAB afirma `80 > 56` — verdadeiro, e medindo a **tab bar sem a safe area**, que
o mesmo arquivo citado aplica três linhas acima. A constante
`ALTURA_DA_TAB_BAR = 56` é derivada do `h-14` e ignora o `pb-[env(...)]`.

**Correção APLICADA em 22/08/2026:**

```
- className="fixed bottom-20 right-4 …"
+ className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 …"
```

E o mesmo no painel (`bottom-36` → `calc(9rem+env(safe-area-inset-bottom))`):
os dois somam a **mesma** safe area, então a folga de 8px entre eles é a mesma
em qualquer aparelho.

☠️ **O teste mudou junto, e essa é a metade que importa.** A `bottomEmPx`
antiga lia `bottom-20` e comparava contra uma `ALTURA_DA_TAB_BAR = 56` —
números certos, barra errada. Agora:

- `basesEmPx` só reconhece `bottom-[calc(Nrem+env(safe-area-inset-bottom))]`, e
  um caso novo exige **duas** ocorrências. Um `bottom-20` de volta devolve uma
  lista de um item e reprova;
- a constante virou `PARTE_CONSTANTE_DA_TAB_BAR = 56`, com o nome dizendo que
  não é a altura inteira — o inset está nos dois lados da comparação e se
  cancela;
- entrou um caso para os 44px de alvo de toque.

**Mutação, para provar que as travas novas mordem**: desfeitas as duas
correções no componente, **4 casos morrem**, cada um nomeando o que sumiu
(`expected [ 144 ] to have a length of 2`, `expected undefined to be 80`).

⚠️ E o **docblock do componente foi corrigido junto**: ele afirmava
*"`bottom-20` do botão e `bottom-36` do painel, contra a barra de `h-14`"* —
literalmente a conta errada que produziu o defeito, escrita como se fosse a
razão do desenho.

### 🔴 2 — os dois botões de ícone são menores que o do próprio design system

| botão | classe | tamanho | mínimo |
|---|---|---|---|
| Fechar (`X`) | `size-9` | **36 × 36px** | 44 × 44px |
| Enviar (`Send`) | `size-10` | **40 × 40px** | 44 × 44px |

Os dois são `<button>` **crus**, com classes escritas à mão
([`assistant-fab.tsx:101`](../../apps/web/components/dashboard/assistant-fab.tsx:101)
e [`:174`](../../apps/web/components/dashboard/assistant-fab.tsx:174)). O
arquivo importa `Textarea` de `@repo/ui` — mas não o `Button`, cuja variante
`icon` já é **`size-11` = 44px**.

⚠️ **Não é o meu número contra o deles: é o número deles.** O design system
resolveu isso e os dois call-sites não usaram. E o botão de fechar é o réu
clássico das interfaces geradas por IA.

**Correção APLICADA em 22/08/2026 — e não foi a que este parágrafo sugeria.**

A sugestão original era trocar pelo `<Button variant="ghost" size="icon">`. Ao
aplicar, apareceu o dado que muda a decisão: `ghost` é `text-primary`, e o
botão de fechar é `text-muted` — a troca repintaria o X de **verde**, uma
mudança visual que ninguém pediu no meio de um conserto de gate.

E há um padrão melhor, que já é do repositório: o `Close` do
`packages/ui/dialog.tsx` e o "Fechar busca" do `app-shell.tsx` usam
**exatamente estas classes**, com `size-11`. As do assistente vieram de lá com
o tamanho trocado. Então a correção é a de uma unidade:

- fechar: `size-9` → **`size-11`** (44px)
- enviar: `size-10` → **`size-11`** (44px)

Zero mudança de cor, de hover ou de comportamento — só o alvo, que era o
defeito medido.

⚠️ **Nota de justiça sobre a régua**: sob **WCAG 2.1 AA**, que é o alvo
declarado do projeto, não há critério de tamanho mínimo de alvo (o 2.5.5 é AAA;
o mínimo de 24px é WCAG 2.2). Então isto **não reprova o gate de
acessibilidade** — reprova aqui, por divergir do design system e pela ergonomia
de polegar, que é o que esta skill mede.

## 🟡 Avisos

### 🟡 3 — o aviso de retenção usa 11px

`text-[0.6875rem]` = **11px** no aviso "as conversas se apagam depois de 30
dias" ([`:133`](../../apps/web/components/dashboard/assistant-fab.tsx:133)). O
piso desta skill para legenda é 12px.

⚠️ **É convenção estabelecida do projeto, não invenção deste sprint**: os
rótulos da tab bar usam exatamente o mesmo `text-[0.6875rem]`. Registro porque
este texto específico **não é rótulo, é informação com consequência** — é a
única linha que avisa que a conversa vai sumir, e o AC-4.1.10 existe justamente
para que a pessoa não descubra pela ausência. Um aviso desses no menor tamanho
da interface trabalha contra o próprio critério.

**Correção sugerida**: `text-xs` (12px) só neste elemento, mantendo
`text-text-2`. O contraste continua 9,35:1.

## 🔵 Recomendações

### 🔵 4 — comportamento com o teclado aberto não foi verificado

O painel é `fixed bottom-36` com `max-h-[60dvh]`. O `dvh` encolhe com o teclado
(é a escolha certa, e o teste do sprint explica por que não é `vh`), mas em iOS
elemento `fixed` se posiciona contra o layout viewport, não o visual — o campo
de digitação e o botão de enviar podem ficar atrás do teclado.

**Não consigo medir isto sem aparelho**, e não vou afirmar que funciona nem que
quebra. Fica como item de conferência do dono, junto da visual a 375px.

### 🔵 5 — a marca aparece só no verde

Teste do logo trocado: se o `Sparkles` virasse o ícone de outro produto, nada
na interface pareceria errado. O estado vazio ("Posso começar por aqui:") e o
cabeçalho ("Sua copiloto aqui na clínica") são os dois lugares onde a voz da
D125 poderia se expressar visualmente e hoje não se expressa.

Não é falha — é oportunidade, e barata.

## O que está certo, medido

**Contraste — todos os pares passam AA, a maioria AAA:**

| par | claro | escuro |
|---|---|---|
| `on-primary` sobre `primary` (enviar, FAB) | 6,74:1 | 7,93:1 |
| `text-2` sobre `surface` (subtítulo, sugestões) | 9,35:1 | 10,04:1 |
| `muted` sobre `surface` (fechar) | 5,63:1 | 7,52:1 |
| `text` sobre `surface` (corpo) | 17,08:1 | 13,78:1 |
| `text-2` sobre `surface-2` (caixa de recusa) | 8,48:1 | 8,84:1 |
| `muted` sobre `surface-2` (fechar em hover) | 5,11:1 | 6,62:1 |
| `text-2` sobre o cabeçalho (`sec-container/40`) | 8,20:1 | — |

**Animação**: `opacity` + `y` + `scale`, 200ms `easeOut`. Só propriedades
compostas na GPU — nada de altura ou margem. `useReducedMotion` colapsa para
opacidade, e o `active:scale-95` tem `motion-reduce:active:scale-100`.

**Geometria do painel**: `bottom-36` (144px) fica acima do FAB (80 + 56 = 136)
com 8px de folga, e `max-h-[60dvh]` — `dvh` e não `vh`, com a razão escrita no
teste: no celular a barra do navegador entra e sai, e `vh` mede a viewport
grande.

**Espaçamento**: todos os valores na escala de 4px (`p-3`, `px-4`, `py-2`,
`gap-2`, `space-y-1.5` = 6px). Nenhum valor arbitrário além do
`focus-visible:ring-[3px]`, que é padrão do projeto inteiro.

## Veredito

**🔴 REPROVOU por 2 falhas** na borda inferior do celular — **as duas
corrigidas em 22/08/2026, com aprovação do dono**, junto do ajuste da trava do
AC-4.3.6 e do docblock que afirmava a geometria errada.

`web` 756 · `tsc` limpo · mutação mata 4 casos.

### A conferência visual, e o que ela prova (22/08/2026)

O dono conferiu as três telas — **Início**, **Agenda** e **Pacientes** — a 375px
e **passou**: layout são, o painel não cobre a tab bar, os alvos de toque
respiram.

☠️ **E isso NÃO prova que a 🔴 1 foi consertada.** A conferência foi no
**DevTools**, onde `env(safe-area-inset-bottom)` vale **zero** — e o defeito
existe exatamente porque esse inset é 34px num iPhone com home indicator. No
DevTools o FAB ficava em 80px contra uma barra de 56px **antes** do conserto
também: a sobreposição nunca apareceria ali.

⚠️ Então o que está provado é a **relação numérica** (pelo teste, que agora exige
o `env()` nos dois elementos) e a **sanidade do layout** (pelo dono). O que falta
é uma passada **em aparelho com home indicator**, olhando um ponto só:

> **o botão flutuante encosta no item "Mais opções" da barra de baixo?**

Esse é o 5º item da grade de 5 colunas, e o FAB é `right-4` — fica exatamente em
cima dele. Se não encostar, a 🔴 1 está fechada de verdade.

### ✅ CONFERIDA NO APARELHO em 22/08/2026 — a 🔴 1 está fechada

O dono aprovou a passada em celular. Com isso a 🔴 1 sai de "consertada pela
conta" para **consertada e vista**: o botão flutuante não encosta no item "Mais
opções" da barra de baixo, que era o ponto exato onde a sobreposição de 10px
cairia num aparelho com home indicator.

⚠️ **As duas conferências eram necessárias e mediam coisas diferentes**: o
DevTools mostrou que o layout está são a 375px; o aparelho é o único lugar onde
`env(safe-area-inset-bottom)` vale mais que zero e o defeito poderia aparecer.

⚠️ O 🟡 3 (aviso de retenção em 11px) e os dois 🔵 **não foram tocados** — não
estavam no pedido.
