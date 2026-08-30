# Gate `acessibilidade` — sprint 4 da `SPEC-ICP-CERTILLION`, feature 4.3

**Superfície**: o lote de assinaturas do `SignaturePanel`
(`apps/web/components/scribe/signature-panel.tsx`) — checkbox por artefato
pendente, botão único "Assinar selecionados (N)", progresso por item, aviso ao
sair e resumo final.

**Norma**: ISO-A11Y v1.0 · WCAG 2.1 AA · superfície `dash` (NR-03) ·
`docs/design-system-app.md` §4.1.

**Data**: 29/08/2026 · **Branch**: `feat/icp-s4-assinar-de-verdade`

---

## Veredito: 🟢 — **com uma reserva de método que o `evaluator` PRECISA ler**

As propriedades de acessibilidade que este gate afere estão de pé, **e duas
foram consertadas aqui** (foco perdido no fim do lote; alvo de toque de 20px).
Zero 🔴 em aberto.

> ⚠️ **A RESERVA: este gate NÃO mediu o HEAD `31181c2` limpo.** O prompt dizia
> "árvore limpa". Ela não estava, e **não parou de mudar durante a medição** —
> outro agente está rodando **mutação de código de produção nesta mesma árvore
> de trabalho**. Detalhe, evidência e o que isso invalida (e o que **não**
> invalida) na seção **[Bloqueio de método](#bloqueio-de-método)**. Leia antes
> de aceitar qualquer número de suíte desta sessão — os meus inclusive.

---

## 1. A âncora do instrumento (o que este gate mediu ANTES de acusar o código)

O prompt avisa que **o `axe` em jsdom já devolveu ZERO sobre defeito montado
neste repo**. Então nenhum zero foi aceito sem antes plantar um defeito
conhecido e exigir que o instrumento o visse. Foram **três instrumentos**, cada
um ancorado, e **três deles mentiram pelo menos uma vez** — as mentiras estão
documentadas porque cada uma teria virado um 🔴 falso.

### 1.1 · `axe-core` 4.12.1 em jsdom, sobre o componente MONTADO

Componente real, renderizado com `@testing-library/react`, actions dublê,
`color-contrast` desligado (jsdom não aplica CSS externo),
`runOnly: wcag2a/wcag2aa/wcag21a/wcag21aa`.

| Caso | O que foi feito na árvore VIVA | Saída do axe |
|---|---|---|
| **A0** | nada — 4 artefatos pendentes | `[]` |
| **A1** 🎯 | `label[for]` → `removeAttribute("for")` nos 4 rótulos | `button-name [critical] Buttons must have discernible text (4x)` |
| **A2** 🎯 | `botaoDeLote.textContent = ""` | `button-name [critical] (1x)` |
| **A3** 🎯 | `id="colidido"` nos 4 checkboxes | `button-name [critical] (4x)` |

**A âncora está demonstrada**: o instrumento vê o defeito clássico do sprint 2
(campo sem rótulo associado), vê nos **4** nós, e o `[]` do A0 é o mesmo
instrumento na mesma árvore. Sem A1/A2/A3, o `[]` do A0 não valeria nada.

> ⚠️ **A regra que acende é `button-name`, não `aria-toggle-field-name`** — o
> `Checkbox` do Radix É um `<button role="checkbox">`, e o axe o classifica pelo
> elemento. Quem esperar o id da regra "de checkbox" vai concluir que o
> instrumento é cego quando ele está funcionando.

### 1.2 · `axe-core` 4.12.1 em **Chrome de verdade**, sobre a marcação real

A marcação renderizada foi extraída do jsdom nos três estados e servida a um
Chrome real (jsdom não decide o que é do navegador — regra permanente do
`AGENTS.md`).

| Estado | Violações | Regras que passaram |
|---|---|---|
| repouso (4 pendentes) | `[]` | 15 |
| lote em curso (item 2 assinando) | `[]` | — |
| lote concluído (com o resumo) | `[]` | 14 |

### 1.3 · A árvore de acessibilidade do próprio Chrome — **o instrumento que decide o rótulo**

Esta é a medição que fecha "checkbox com rótulo associado", porque nenhuma das
outras responde à pergunta de verdade (*o navegador dá NOME a este controle?*).

```
checkbox "Prontuário"       ← label[for] → button[role=checkbox]
label    "Prontuário"
checkbox "Receita"
checkbox "Atestado"
checkbox "Pedido de exame"
```

🎯 **Âncora**: `for` arrancado de **UM** rótulo (o da Receita), na página viva:

```
checkbox "Prontuário"        ← continua nomeado
checkbox                     ← o nome SUMIU, e só neste
checkbox "Atestado"
checkbox "Pedido de exame"
```

O nome sumiu exatamente no nó sabotado e em nenhum outro. **`<label for>` nomeia
o `button[role="checkbox"]` do Radix no Chrome — medido, não deduzido do
vendor.**

### 1.4 ☠️ As três vezes em que o instrumento mentiu

Registradas porque cada uma estava a um passo de virar achado.

**(a) O leitor de árvore não honra `aria-hidden`, e reporta "sem nome" um botão
que TEM nome.** Ele mostrava o botão de lote em `loading` como `button` sem
nome. Sonda com quatro controles de controle (`sonda-leitor.html`):

| Botão | O leitor diz | `axe` `accessibleTextVirtual` | `button-name` acende? |
|---|---|---|---|
| `<button>CONTROLE simples</button>` | `button "CONTROLE simples"` | `"CONTROLE simples"` | não |
| `<button><span aria-hidden>X</span><span class="sr-only">Carregando…</span></button>` | `button` **sem nome**, filho `generic "X"` | `"Carregando…"` | **não** |
| `<button aria-label="…">` | nomeado | ok | não |
| `<button><span aria-hidden>SO ARIA HIDDEN</span></button>` | `button` sem nome | `""` | **sim** |

O leitor imprime o conteúdo `aria-hidden` como filho — logo o "sem nome" dele é
**artefato**. Quem vale para nome acessível aqui é o `axe`. Sem esta sonda eu
teria aberto um 🔴 de WCAG 4.1.2 sobre o botão de lote.

**(b) O canal de teclado do navegador entregava ZERO eventos.** `Space` no
checkbox não produzia clique — e **um `<button>` de CONTROLE recém-criado também
não**, e nem `Tab` movia o foco: `window.__ev` ficava `[]`. A causa é a aba não
ter foco do sistema; um clique real de mouse na página acorda o canal
(`isTrusted: true` a partir daí). **Sem o botão de controle, o relatório diria
"o checkbox não é operável por teclado" — 🔴 falso sobre AC-4.3.5.**

**(c) `:focus` não casa num elemento que `document.activeElement` aponta.**
Medido: `focado: true` **e** `casaFocus: false` — uma impossibilidade, logo é o
instrumento (a aba estava sem foco do sistema). Esta quase virou um comentário
MENTIROSO dentro do código de produção: cheguei a trocar `focus-visible:` por
`focus:` "porque foi medido". Com `document.hasFocus() === true`, `:focus` **e**
`:focus-visible` casam, e a troca foi revertida. **O sinal de que é o instrumento
é a impossibilidade, não a suspeita** — mesma família da B420.

**(d) jsdom mantém o foco em elemento `disabled`** (divergência já registrada no
`AGENTS.md`, lastro B401/B63) — reconfirmada aqui, e é ela que escondia o 🔴 §2.1:

| | jsdom | Chrome |
|---|---|---|
| foco no botão → `disabled = true` | continua no botão (`ativoEhBody: false`) | **`<body>` (perdido)** |
| foco no botão → botão removido da árvore | continua no botão | **`<body>` (perdido)** |

---

## 2. Achados

### 🔴 2.1 · O foco se perde no fim do lote — **CORRIGIDO, com as duas medições**

**Onde**: `signature-panel.tsx`, o botão "Assinar selecionados (N)".

**O que**: quem dispara o lote pelo teclado fica com o foco NO botão. Ao
terminar, ele desaparece de baixo do foco por **dois caminhos independentes**, e
os dois chegam ao `<body>` em Chrome (medição §1.4d):

1. `disabled={marcados.length === 0}` — quando o último item assina, a seleção
   esvazia e o botão focado vira `disabled` **de verdade**;
2. `router.refresh()` traz tudo assinado → `pendentes` cai abaixo de 2 → a região
   inteira do lote (`pendentes.length >= 2 && …`) sai da árvore.

**Por que é 🔴 e não 🟡**: é operação que **gasta dinheiro e é irreversível**
(sem sandbox na Certillion, R2; PDF que não se reescreve, invariante 6). O médico
que navega por teclado ou usa leitor de tela termina o lote jogado no topo do
documento, e o resumo — a única frase que diz o que foi assinado e quanto
faltou — fica abaixo, sem foco. Mapeamento: **WCAG 2.4.3 Focus Order (A)**; a
letra da SC fala de ordem, e a falha de prática que a literatura mapeia nela é
justamente perder o foco ao remover/desabilitar o elemento focado.
⚠️ **Agravante interno**: `packages/ui/src/button.tsx` documenta EXATAMENTE este
defeito como a razão de o `loading` usar `aria-disabled` ("acontecia em TODO
salvamento do app", Épico 25) — e o lote o reintroduz pela outra porta, passando
`disabled` de verdade.

**Correção aplicada** (`signature-panel.tsx`): efeito que **resgata, nunca
sequestra** — só move o foco quando ele JÁ se perdeu; o destino é o resumo, que
ganhou `tabIndex={-1}` e o par `focus-visible:` do DS §4.1 regra 3.

```tsx
const resumoRef = useRef<HTMLParagraphElement>(null);
useEffect(() => {
  if (!resumo) return;
  const ativo = document.activeElement;
  const perdido =
    !ativo || ativo === document.body || !ativo.isConnected ||
    (ativo instanceof HTMLElement && ativo.hasAttribute("disabled"));
  if (perdido) resumoRef.current?.focus();
}, [resumo]);
```

A guarda olha **também** o atributo `disabled` de propósito: é o que torna o
conserto verificável em jsdom, onde o navegador não tira o foco sozinho.

| | ANTES | DEPOIS |
|---|---|---|
| Chrome — foco após `disabled` no botão focado | `BODY (perdido)` | `RESUMO (resgatado)` |
| Chrome — foco após a região sair da árvore | `BODY (perdido)` | `RESUMO (resgatado)` |
| jsdom — `document.activeElement` no fim do lote | o botão (divergência) | `<p role="status">` · `ativoEhOResumo: true` · texto `"4 de 4 assinados"` |
| Chrome — `:focus-visible` no resumo focado | — | `true` (o anel do DS aparece) |
| Chrome — paradas na tabulação | 9 | **9** (o resumo é `tabindex="-1"`, não entra) |
| `axe` (jsdom e Chrome, 3 estados) | `[]` | `[]` |

### 🟡 2.2 · A região viva do progresso **nasce junto com o texto** — não corrigida, dono designado

**Onde**: o `<span aria-live="polite">` do estado por item.

**Medido**: regiões com `[aria-live]` na tela **antes** do clique: **0**.
Durante: **1**, já com `"Assinando…"` dentro. O nó da região viva é criado no
mesmo instante em que ganha conteúdo — e região viva inserida junto com o
conteúdo não é anunciada de forma confiável; ela precisa **pré-existir** vazia.

**Consequência provável, item a item**: o **primeiro** estado de cada artefato
("Assinando…") nasce com o nó e tende a ser mudo; as mudanças seguintes no MESMO
nó ("Assinado" / "Falhou") são anúncio de verdade. O caso ruim é o item que vai
de `pendente` direto para `erro`: a região nasce com "Falhou" dentro e pode não
sair som nenhum — **mitigado** pelo toast do `sonner`, que tem região
persistente própria e é disparado em toda falha (`tratarFalhaDeAssinatura`).

**E a tagarelice**: são até **4 regiões vivas independentes** num lote de 4, uma
por linha. Mesmo funcionando, o desenho certo é **uma** região consolidada.

⛔ **Não consertei, e a razão é de escopo**: o conserto correto é uma região
`sr-only` única e persistente no cabeçalho do lote, e ela exige **texto novo de
anúncio** ("Assinando Receita, 2 de 4"). Texto é de PRODUTO, e este papel não
escreve copy. Esboço para quem for fazer:

```tsx
{/* persistente: existe desde que o cabeçalho do lote existe */}
<span aria-live="polite" className="sr-only">{anuncioDoLote}</span>
```
e o `<span>` visível de cada linha perde o `aria-live` (vira só pintura).

**Dono**: `frontend-developer` (copy do anúncio com `product-manager`).
**Como conferir depois**: contar `[aria-live]` **antes** do clique — tem de ser
≥ 1, não 0. Verificação final de que sai som é leitor de tela real (AC-4.3.13).

### 🟡 2.3 · O resumo (`role="status"`) tem o mesmo defeito de nascença

**Medido**: `[role="status"]` na tela **antes** do clique: **0**. O `<p>` do
resumo é criado já com a frase dentro.

**Atenuado pela correção §2.1**: o foco agora vai para ele, então o leitor de
tela o lê como elemento focado, independentemente do comportamento de região
viva. Mas quem **não** perdeu o foco (ex.: acionou por mouse e depois tabulou
para outro lugar) continua dependendo do anúncio de região viva.
**Dono**: `frontend-developer`, junto com §2.2 — é o mesmo conserto.

### 🟡 2.4 · Alvo de toque de 20px nos checkboxes — **instância CORRIGIDA, classe ABERTA**

**Medido em Chrome a 375×812** (viewport emulada), com `elementFromPoint`:

| | ANTES | DEPOIS |
|---|---|---|
| caixa visível | 20 × 20 | **20 × 20** (nenhum pixel mudou) |
| acerta a ±21px no eixo X | **não** | **sim** |
| acerta a ±21px no eixo Y | **não** | **sim** |
| acerta a +23px (fora dos 44) | não | não |
| alvo efetivo | 20 × 20 | **44 × 44** |

Viola `docs/design-system-app.md` §4.1 regra 4 ("alvo de toque ≥ 44px", vale para
ícone de ação em lista). **Não** é violação de WCAG 2.1 AA — 2.5.5 é AAA em 2.1 e
2.5.8 é 2.2; a régua aqui é o DS do próprio projeto.

**Correção aplicada**: `className="relative toque-44"` no `<Checkbox>` do painel.
`toque-44` é utilitário do próprio DS (`packages/ui/src/styles/theme.css`), feito
para isto: cresce a área por pseudo-elemento centrado sem mexer no desenho. A
alternativa (`size-11`) empurraria as quatro linhas do painel.
🎯 **Âncora da medição**: tirar a classe da árvore viva faz o acerto a ±21px
voltar a `false`; recolocar faz voltar a `true`.

⛔ **A CLASSE CONTINUA ABERTA, e este remendo não a fecha.** `packages/ui/src/checkbox.tsx`
é `size-5` (20px) e há **13 call-sites de `<Checkbox>` em código de produto** —
login, signup, onboarding, agenda, plano, estoque, consentimento WhatsApp,
consent-gate, admin (3) — **todos em 20px**. O DS é explícito: *"se o problema
está num componente de `packages/ui`, conserte lá"*. Consertar a instância não é
consertar a classe (regra permanente, lastro B433/B434/B435).
**Dono**: `frontend-developer` + `design-mobile`, em mudança própria com gate
próprio — mexer no `Checkbox` mexe em 13 telas.

### 🔵 2.5 · `<label>` órfão quando há 1 pendente

Com 1 artefato pendente o checkbox não é renderizado (AC-4.3.12, correto), mas o
`<Label>` continua com `htmlFor={undefined}`. **Medido**: 1 `<label>` sem `for` e
sem controle rotulável dentro. Inofensivo para leitor de tela (vira texto), mas é
o elemento errado. ⚠️ **Não troquei para `<span>` de propósito**: o `Label` traz
`text-[0.8125rem]` na base e a chamada traz `text-xs`; qual vence é a ordem da
folha COMPILADA, não a do `cn()` — trocar sem medir é a armadilha de geometria
lida do fonte. Quem trocar, mede a 375px antes.

### 🔵 2.6 · O nome acessível do botão de lote vira "Carregando…" enquanto assina

**Medido** (`axe.commons.text.accessibleTextVirtual`, Chrome): `"Carregando…"` —
**não** vazio, logo **não é falha de 4.1.2**. Mas a identidade some: quem está com
o foco nele ouve o botão trocar de "Assinar selecionados (3)" para "Carregando…".
Vem de `packages/ui/src/button.tsx` (rótulo embrulhado em `aria-hidden` +
`sr-only "Carregando…"`), afeta o app inteiro, é pré-existente.
⚠️ Ver §1.4a: o leitor de árvore diz que este botão **não tem nome**, e isso é
artefato. **Dono**: fila do `packages/ui`, não deste sprint.

### 🔵 2.7 · O contador "N de M selecionados" não é anunciado ao marcar/desmarcar

Marcar anuncia "marcado/desmarcado" (é o estado do próprio checkbox), mas o novo
total só aparece em dois textos silenciosos: o contador e o rótulo do botão. Quem
não tem o foco no botão não sabe quantos vão ser assinados. Cai junto com §2.2 se
a região consolidada for feita. **Dono**: `frontend-developer`.

---

## 3. O que PASSA, com a medição ao lado

| O que o gate afere | Veredito | Evidência |
|---|---|---|
| **Checkbox com rótulo associado** (o achado clássico do sprint 2) | ✅ | Árvore do Chrome: `checkbox "Prontuário" / "Receita" / "Atestado" / "Pedido de exame"`. Âncora §1.3: arrancado o `for` de UM, só aquele perde o nome |
| Clique no rótulo chega ao checkbox | ✅ | Chrome: `label.click()` → 1 evento `click` no `button[role=checkbox]` |
| **Ordem de tabulação previsível** (AC-4.3.5) | ✅ | Chrome, 9 paradas em ordem de DOM: `Reconectar` → `Assinar selecionados (4)` → (checkbox → botão) ×4. 3 `Tab` a partir do corpo caem no checkbox do prontuário |
| **Marcar/desmarcar por teclado** (AC-4.3.5) | ✅ | `Space` real no `button[role=checkbox]` focado dispara `click` — que é o que o Radix consome. Canal de teclado provado vivo antes (§1.4b) |
| **Disparar o lote por teclado** (AC-4.3.5) | ✅ | O botão é `<button type="button">` na tabulação, `tabIndex 0` |
| **Nada alcançável só por mouse** | ✅ | 0 nós `div/span/p/li` com `onclick` na árvore montada |
| **Foco DURANTE o lote** | ✅ | Chrome/jsdom: permanece no botão de lote — `aria-disabled="true"`, `aria-busy="true"`, `disabled` real **false**. É o comportamento certo, e é o que o `packages/ui/button.tsx` compra com `aria-disabled` |
| Checkboxes e botões individuais durante o lote | ✅ | `disabled` real → fora da tabulação; sobram 2 paradas. Trancar a seleção no meio do lote é deliberado |
| **Foco no FIM do lote** | ✅ **depois do conserto** | §2.1 |
| **B446 — a "desabilitação" é pintura?** | ✅ **não é** | O botão de lote é `type="button"` explícito; a trava real é o `ref` `loteRodando` **no handler**, não o atributo; e o `Button` ainda anula o `onClick` quando `carregando`. As três portas fechadas, e a que o B446 abre (`type="submit"`) nem existe aqui |
| **Aviso ao sair perceptível de forma não-visual** (AC-4.3.4) | ✅ | O diálogo do `beforeunload` é UI **do navegador**, anunciada pelo próprio navegador — não é superfície nossa. A metade que é nossa (`preventDefault()` + `returnValue`) já tem trava em `assinatura-lote.test.tsx` |
| **Reduced motion** | ✅ | `motion-reduce:animate-none` no spinner e `motion-reduce:active:scale-100` no botão, **mais** o corte global de `animation-duration`/`transition-duration` em `packages/ui/src/styles/theme.css:442` |
| `axe` WCAG 2.1 AA, 3 estados, 2 ambientes | ✅ `[]` | §1.1 e §1.2, com âncora |

### AC-4.3.13 (`:manual`) — o que dá para aferir sem olho humano, e o que não dá

O criterion pede *"375px verificado e passada de acessibilidade em navegador
real: checkbox com rótulo associado e navegação por teclado"*.

**Já aferido por máquina, e o dono não precisa refazer**: rótulo associado
(árvore do Chrome, com âncora) · ordem de tabulação a 375px · `Space` no
checkbox · clique no rótulo · alvo de toque efetivo 44×44 a 375×812 · `axe` sem
violação nos três estados · foco durante e depois do lote.

**Continua sendo passo humano, e não há como automatizar aqui**:
1. **Leitor de tela real** (NVDA/VoiceOver) — se o progresso por item sai som, e
   quanta tagarelice num lote de 4. É o que fecha §2.2 e §2.3; nenhum
   instrumento desta bancada responde isso, e afirmar que responde seria o
   vermelho de asserção.
2. **A folha COMPILADA a 375px** — esta bancada usou aproximação de CSS, então
   ela **não** responde contraste, truncamento do nome do documento (`truncate`
   com nome longo), nem se as quatro linhas cabem sem estouro lateral. Contraste
   é do gate `conserta-design-ruim`.
3. **Toque de dedo num aparelho real** — que o alvo de 44px seja alcançável sem
   acertar a linha vizinha (a distância entre centros medida é 48px, mas isso é
   geometria, não ergonomia).

---

## 4. Reprodução

```bash
# suíte da 4.3 (dublês; não toca banco nem rede)
cd apps/web && npx vitest run test/assinatura-lote.test.tsx
```

**Última medição, feita por último** (12:53, numa janela em que a mutação de
`falha.ts` já tinha sido revertida — `git status` conferido no mesmo comando):

```
test/assinatura-lote.test.tsx · assinatura-painel-conexao · assinatura-superficie-responde
assinatura-travas-de-decisao · encontro-que-navega-responde
→ 5 arquivos, 164/164 verdes
```

⛔ **Isto não é carimbo de suíte** — é uma foto de uma janela entre mutações de
outro agente (ver [Bloqueio de método](#bloqueio-de-método)). O que ela sustenta
é só isto: **o conserto do §2.1 e o do §2.4 não quebraram nada nos 164**.

A bancada deste gate é um arquivo temporário — **não ficou no repo** (não é
trava, é instrumento de medição). O que ela faz, em ordem:

1. monta o `SignaturePanel` com 4 pendentes e as actions dublê
   (`vi.doMock` de `@/lib/actions/signature`, `@/lib/signature-quota`,
   `next/navigation`, `sonner`);
2. roda `axe.run(container, { rules: { "color-contrast": { enabled: false } },
   runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa"] } })`
   — `axe-core` vem de `packages/ui`, alcançado por
   `createRequire(".../packages/ui/package.json")("axe-core")`;
3. planta A1/A2/A3 **na árvore viva** e reroda o axe;
4. despeja `container.innerHTML` nos três estados;
5. o HTML despejado é servido a um Chrome real
   (`python -m http.server`) para a árvore de acessibilidade, teclado,
   `elementFromPoint` a 375px e os experimentos de foco.

⚠️ **Se for refazer**: o canal de teclado do navegador só acorda depois de um
clique de mouse real na página, e `:focus` só casa com `document.hasFocus()`
verdadeiro. Confira os dois **com um controle** antes de acusar o código (§1.4).

---

## Bloqueio de método

**Este gate não mediu uma árvore parada, e o `evaluator` precisa saber
exatamente o quê.**

O prompt afirmava: *"Branch `feat/icp-s4-assinar-de-verdade`, HEAD `31181c2`,
árvore limpa"*. A árvore **não** estava limpa quando comecei, e mudou várias
vezes durante a sessão. As evidências, na ordem em que apareceram:

1. **Arquivos modificados que não são meus**, já no primeiro `git status`:
   `apps/web/lib/actions/signature.ts`, `apps/web/lib/signature-attempt.ts`,
   `apps/web/test/assinatura-trava-da-corrida.test.ts`.
2. **O conjunto mudou entre dois `git status` com segundos de diferença** —
   `signature.ts` saiu, `packages/core/src/assinatura/trava.ts` entrou, depois
   saiu e entrou `packages/core/src/assinatura/falha.ts`.
3. **`pnpm lint` deu TRÊS leituras diferentes em três minutos** sobre o mesmo
   comando: `signature.ts:801 'limite' não usado` → **limpo** → `signature.ts:1032
   'sourceSha256' não usado`. Nenhuma das três é defeito do HEAD: em `HEAD`,
   `limite` **é** usado (linha 806). ⚠️ **Eu quase reportei a primeira como
   achado pré-existente.**
4. **São MUTAÇÕES deliberadas**, não trabalho meio feito. O `git diff` mostra o
   dedo do gate `testar-sistema:discriminacao` rodando **em cima da mesma árvore
   de trabalho**:
   - `packages/core/src/assinatura/falha.ts` —
     `SignatureAuthExpiredError → "sessao_morta"` trocado por `"item_recusado"`;
   - `apps/web/lib/signature-attempt.ts` —
     `retomada: tentativa.transactionId !== null` trocado por `retomada: false`.
5. **Por isso a suíte da 4.3 está vermelha agora** — 5 casos do
   `AC-4.3.7` (abortar × seguir) caem sob a mutação de `falha.ts`. Não é
   regressão do painel: é o código de produção mutado por outro agente. Uma
   rodada anterior, numa janela entre mutações, deu **164/164 verdes** nos cinco
   arquivos de assinatura, incluindo os 74 do lote.
6. Um diretório **`AppData/` não rastreado apareceu dentro do repositório** —
   lixo de algum comando rodado com o diretório de trabalho errado. Não é meu (a
   minha bancada escreve fora do repo) e não mexi nele.
7. **O arquivo que eu audito tem edições que não são minhas**:
   `signature-panel.tsx` carrega, além do meu conserto, um `text-danger` no
   estado de erro e uma correção de concordância no resumo — do gate
   `conserta-design-ruim`, cujo relatório
   (`docs/gates/icp-certillion-4-conserta-design-ruim.md`) está lá, não
   rastreado.

**O que isso INVALIDA**: qualquer veredito de suíte, `pnpm lint` e `pnpm build`
tirado nesta sessão — os meus inclusive. **Não use os números de teste deste
relatório como carimbo de suíte.**

**O que isso NÃO invalida, e por quê**: as medições de acessibilidade. A bancada
monta o painel com **as actions dubladas** (`signature.ts` e
`signature-attempt.ts` nunca são carregados) e os cenários usados para foco,
rótulo, teclado e região viva são todos de **caminho feliz**, onde
`loteSegueApos` e `classificarFalhaDeAssinatura` — as duas funções mutadas —
**não são chamadas**. As duas edições alheias no painel são um token de cor e uma
concordância de plural: nenhuma toca rótulo, teclado, foco ou região viva.

**⚠️ E um erro meu, registrado para não se repetir**: para descobrir se o `lint`
vermelho era da base, rodei `git stash push -- apps/web/components/scribe/signature-panel.tsx`
e `git stash pop`. Com outro agente escrevendo no mesmo arquivo, isso podia ter
**engolido o trabalho dele**. Conferi por `git diff` depois e nada se perdeu, mas
**`stash` em árvore compartilhada é manobra que não se repete** — a saída certa
seria um `git worktree` separado.

**O que o `evaluator` deveria exigir antes de fechar o sprint**: uma janela em
que **um** agente por vez escreva nesta árvore, e o `pnpm lint` / `pnpm build` /
a suíte medidos aí. Enquanto houver mutação em voo, nenhum gate consegue
distinguir defeito de sabotagem — que é exatamente a confusão que a **B423**
custou.
