# Gate `acessibilidade` — Sprint 4 da `SPEC-ICP-CERTILLION` (3ª rodada)

> Rodado em **29/08/2026**, pelo agente `design-review`.
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `866e54e`** no início e no
> fim · `git status` limpo antes e depois.
>
> ⛔ **SOMENTE LEITURA.** Nenhum arquivo fora de `docs/gates/` foi tocado.
>
> **Norma**: ISO-A11Y v1.0 · WCAG 2.1 AA · superfície `dash` (NR-03) ·
> `docs/design-system-app.md` §4.1.
> **Superfícies**: `SignaturePanel` (feature 4.3) e `DocumentsPanel`.

---

## Veredito

🟢 **PASSA — e o 🟡 que a 2ª rodada abriu está FECHADO.**

Os três botões `"Assinar"` que eram indistinguíveis por voz agora têm nomes
distintos, **com o texto visível na frente** — o critério que o `aria-label`
poderia ter quebrado e não quebrou. Zero violação de `axe` em **Chrome real**,
em **6 estados**, com defeito plantado e visto.

| | |
|---|---|
| ✅ **`axe` WCAG 2.1 AA, Chrome real, 6 estados** | `[]` em todos · **21 regras passando** · 🎯 âncora plantada: `button-name ×4` e `×1` |
| ✅ 🟡 **da 2ª rodada FECHADO** | 3 nomes distintos, **0 duplicados** entre os 6 botões do painel |
| ✅ **WCAG 2.5.3 (*Label in Name*) respeitado** | nos **6** botões o texto visível está contido **e no COMEÇO** do nome acessível |
| ✅ **A hora na frente melhorou o anúncio** | a diferença saiu do **caractere 51 de 54** para o **caractere 1** |
| ✅ **`for`/`id` sobreviveu** | 🎯 âncora de UM nó: arrancar o `for` apaga o nome **só daquele** |
| ✅ **Resgate de foco resgata e NÃO sequestra** | 4 cenários re-medidos com o componente VIVO — e o "não sequestra" da 2ª rodada era vácuo; refiz |
| 🟡 **NOVO — e corrige um número MEU** | durante o `loading` o botão de lote fica **SEM NOME ACESSÍVEL** em Chrome. A 2ª rodada chamou isto de 🔵 medindo `textContent`, que não é o nome |
| 🟡 **Inalterado** | `[aria-live]` antes do clique: **0** · `role="status"` antes do clique: **0** |
| 🟡 **Inalterado, classe ABERTA** | `packages/ui/src/checkbox.tsx` segue `size-5`; **15 call-sites em 12 arquivos, 1 com `toque-44`** |
| 🔵 **Inalterado** | `<label>` órfão com 1 pendente · contador "N de M" não anunciado |

⚠️ **A nota que atravessa os dois gates, e desta vez é boa**: o conserto que a
2ª rodada recomendou (hora na frente) fechou o 🔴 do gate vizinho **e** o custo
de leitura daqui, com a mesma linha. É o mesmo conserto para os dois problemas,
como estava previsto.

---

## 1 · A âncora do instrumento — ANTES de aceitar qualquer zero

☠️ O prompt avisa que **o `axe` em jsdom já devolveu ZERO sobre defeito montado
neste repo** (B401/B63). Por isso: (a) o `axe` desta rodada rodou em **Chrome de
verdade**, sobre a marcação de produção servida por HTTP com a folha compilada e
a Inter real; (b) nenhum `[]` foi aceito sem que o mesmo instrumento, na **mesma
árvore viva**, visse um defeito plantado.

### 1.1 · `axe-core` 4.12.1 em Chrome, com o defeito plantado

| Caso | O que foi feito na árvore VIVA | Saída do axe |
|---|---|---|
| **A0** | nada — 4 artefatos pendentes, rótulos com a hora na FRENTE | `[]` · **21 regras passam** |
| **A1** 🎯 | `removeAttribute("for")` nos **4** rótulos | **`button-name [critical] ×4`** |
| **A2** 🎯 | `botaoDeLote.innerHTML = ""` | **`button-name [critical] ×1`** |
| **A3** | atributos devolvidos | `[]` · 21 regras |

> ⚠️ **A regra que acende é `button-name`**, não `aria-toggle-field-name` — o
> `Checkbox` do Radix **é** um `<button role="checkbox">` e o axe o classifica
> pelo elemento. Confirmado de novo nesta rodada, como o prompt mandou conferir.

**Os 6 estados** (mesmo `runOnly` `wcag2a/2aa/21a/21aa`):

| Estado | Violações | Regras que passam |
|---|---|---|
| repouso (4 pendentes) | `[]` | 21 |
| lote em curso | `[]` | 21 |
| lote abortado (com o resumo real) | `[]` | 21 |
| pior caso (3× `Pedido de exame`) | `[]` | 21 |
| painel de documentos | `[]` | 16 |
| 1 pendente (AC-4.3.12) | `[]` | 11 |

### 1.2 · A árvore de acessibilidade do próprio Chrome

O instrumento que decide o NOME. Estado de repouso, 375px:

```
button   "Reconectar certificado"
button   "Assinar selecionados (4)"
checkbox "Prontuário"                                    → button "Assinar prontuário"
checkbox "14:42 · Receita de Maria Aparecida dos Santos Oliveira"
                                                         → button "Assinar 14:42 · Receita de Maria Aparecida dos Santos Oliveira"
checkbox "16:15 · Receita de Maria Aparecida dos Santos Oliveira"
                                                         → button "Assinar 16:15 · Receita de Maria Aparecida dos Santos Oliveira"
checkbox "16:15 · Atestado de Maria Aparecida dos Santos Oliveira"
                                                         → button "Assinar 16:15 · Atestado de Maria Aparecida dos Santos Oliveira"
```

**10 paradas de tabulação, em ordem de DOM.**

### ☠️ 1.3 · A vez em que os instrumentos discordaram, e como resolvi

No estado *lote em curso*, a **árvore do Chrome** mostra o botão de lote **sem
nome**; o **`axe`**, no mesmo nó e no mesmo instante, **aprova** `button-name`.
Um dos dois está errado, e publicar qualquer um dos dois sem resolver seria a
asserção sobre o objeto errado.

O que eu fiz, em ordem:

1. 🎯 **Sonda plantada**: `aria-label="SONDA-PLANTADA-123"` no mesmo botão → a
   árvore passou a mostrar `button "SONDA-PLANTADA-123"`. **A árvore lê nome
   quando há nome.**
2. Tirei o `aria-hidden` do span do rótulo → o nome **não** voltou.
3. Tirei o `visibility:hidden` → o nome **não** voltou. ⚠️ **Aqui o instrumento
   ficou suspeito**: duas mutações que deveriam mudar o nome e não mudaram
   cheiram a árvore velha.
4. **Recarreguei a página e li UMA vez, sem mutação nenhuma** → o botão continua
   **sem nome**.
5. **A comparação controlada que fecha**: na página *individual* — mesma
   página, mesmo componente, mesmo estado de `loading` (`aria-busy="true"`,
   spinner, span do rótulo em `visibility:hidden`) — o **botão do item**, que
   tem `aria-label`, aparece com o nome **completo**. A única diferença entre os
   dois é o `aria-label`.

**Conclusão**: a árvore do Chrome está certa e o `axe` é que diverge. O ponto 5
é o que decide, porque não depende de eu confiar na árvore em absoluto: dentro
da **mesma leitura**, ela nomeia um e não nomeia o outro, e a variável isolada é
conhecida. Ver §2.1.

⚠️ **Registro para a próxima rodada**: a árvore do Chrome **não recomputa nome
após mutação de estilo**. Se for medir nome, **recarregue e leia uma vez**.

---

## 2 · Achados

### 🟡 2.1 · NOVO — o botão de lote fica SEM NOME ACESSÍVEL durante o lote

**Onde**: `packages/ui/src/button.tsx` (a variante `loading`), acionada por
`signature-panel.tsx:781` (`loading={loteEmCurso}`).

**A marcação que o `Button` produz enquanto carrega:**

```html
<button aria-disabled="true" aria-busy="true">        <!-- disabled real: false -->
  <span aria-hidden="true" class="invisible …">Assinar selecionados (4)</span>
  <span class="absolute inset-0 …">
    <svg aria-hidden … class="animate-spin motion-reduce:animate-none">
    <span role="status" class="sr-only">Carregando…</span>
  </span>
</button>
```

O rótulo está escondido **duas vezes** (`aria-hidden` **e**
`visibility: hidden`, medido: `getComputedStyle(...).visibility === "hidden"`),
e o que sobra não nomeia o botão em Chrome.

| botão, no MESMO estado de `loading` | tem `aria-label`? | nome na árvore do Chrome |
|---|---|---|
| **lote** (`Assinar selecionados`) | não | **(vazio)** ⚠️ |
| **item** (`Assinar 14:42 · Receita…`) | **sim** | `Assinar 14:42 · Receita de Maria Aparecida dos Santos Oliveira` ✅ |

☠️ **Isto CORRIGE um número meu.** A 2ª rodada registrou este item como 🔵
dizendo que *"o nome do botão vira `Assinar selecionados (3)Carregando…`"* — eu
tinha lido **`textContent`**, que não é o nome acessível. O `textContent`
continua sendo esse; o **nome** é vazio. Era asserção sobre o objeto errado, a
classe de erro dominante deste repositório, e eu a cometi na rodada passada.

⚠️ **E é a mesma frase que descreve o achado e o crédito.** O `aria-label` que
esta sprint pôs nos três botões do item por causa de *voz* também os **imuniza**
contra esta perda de nome. Não foi por isso que ele foi escrito, mas é o que ele
faz — e é a evidência de que a solução está certa por mais de um motivo.

**Escopo**: `packages/ui/src/button.tsx` é do app inteiro, e o defeito é
**anterior** a esta sprint — não veio do `5149bc0`. Não bloqueia a 4.3.

**Correção proposta** (não apliquei): no `button.tsx`, quando `loading`, dar ao
`<button>` um `aria-label` derivado do próprio `children`, **ou** trocar o
`invisible` por `opacity-0` (que **não** remove da computação de nome) e manter
o `aria-hidden` só no ícone. **Dono**: `frontend-developer` + `design`, em
mudança própria com gate próprio.

⚠️ **E um aviso para quem for conferir**: o `axe` **aprova** este botão. "axe
verde" aqui não significa "tem nome em Chrome".

### 🟡 2.2 · INALTERADO — a região viva nasce junto com o texto

**Onde**: `signature-panel.tsx:872`, o `<span aria-live="polite">` por item, e
`:969`, o `<p role="status">` do resumo.

**Re-medido em Chrome, nesta rodada:**

| | antes do clique | durante o lote | lote abortado |
|---|---|---|---|
| `[aria-live]` na região do painel | **0** | 1 | 2 |
| `p[role="status"]` do resumo | **0** | 0 | 1 |

Região viva **inserida junto com o conteúdo** não é anunciada de forma
confiável; ela precisa **pré-existir** vazia. **Nada mudou** — e a conta
continua: até 4 regiões vivas independentes num lote de 4, quando o desenho
certo é **uma** consolidada.

⛔ **Não consertei**, pela mesma razão das rodadas anteriores: o conserto certo
exige **texto novo de anúncio** ("Assinando Receita, 2 de 4"), que é copy de
produto. **Dono**: `frontend-developer` + `product-manager`.
**Como conferir depois**: contar `[aria-live]` **antes** do clique — tem de ser
≥ 1, não 0.

### 🟡 2.3 · INALTERADO, classe ABERTA — `Checkbox` de 20px em `packages/ui`

**A instância continua consertada**, com a âncora refeita nesta rodada a
375×812, com `elementFromPoint` de 1 em 1px:

| checkbox | com `toque-44` | 🎯 sem a classe |
|---|---|---|
| Prontuário (1º) | **44 × 44** | 20 × 20 |
| Receita 14:42 (2º) | **44 × 40** | 20 × 20 |
| Receita 16:15 (3º) | **44 × 40** | 20 × 20 |
| Atestado (4º) | **44 × 44** | 20 × 20 |

Caixa visível: **20 × 20**. A divisa entre alvos vizinhos cai **exatamente no
meio** — nenhum toque cai no alvo errado, e não há zona morta.

**A CLASSE CONTINUA ABERTA.** Recontado no repo hoje — e o número **mudou** em
relação ao que a 2ª rodada publicou:

- `packages/ui/src/checkbox.tsx:16` → **`size-5`** (20px), inalterado;
- **15 call-sites de `<Checkbox>` em código de produto, em 12 arquivos** (a 2ª
  rodada disse 13; `signature-panel.tsx` sozinho tem 3);
- **exatamente 1 deles carrega `toque-44`** — `signature-panel.tsx:835`.

**Dono**: `frontend-developer` + `design-mobile`, em mudança própria com gate
próprio — mexer no `Checkbox` mexe em 12 telas.

### 🔵 2.4 · INALTERADO — `<label>` órfão quando há 1 pendente

Medido: com 1 artefato pendente, **0** `[role=checkbox]` (correto, AC-4.3.12) e
**1** `<label>` sem `for`. Inofensivo para leitor de tela (vira texto), mas é o
elemento errado.

### 🔵 2.5 · INALTERADO — o contador "N de M selecionados" não é anunciado

Marcar anuncia o estado do próprio checkbox; o novo total só existe em dois
textos silenciosos. Cai junto com o §2.2 se a região consolidada for feita.

---

## 3 · As perguntas do prompt, respondidas com medição

### 3.1 · "Os três `Assinar` ficaram distintos, e o texto visível vem primeiro?"

**Sim para as duas metades — e a segunda é a que o `aria-label` poderia ter
quebrado.**

WCAG **2.5.3 (*Label in Name*)** exige que o texto **visível** esteja contido no
nome acessível; para comando de voz funcionar bem, ele precisa vir no
**começo**. Medido nos 6 botões do painel:

| botão | texto visível | nome acessível | contido | **começa com** |
|---|---|---|---|---|
| Reconectar certificado | `Reconectar certificado` | idem | ✅ | ✅ |
| lote | `Assinar selecionados (4)` | idem | ✅ | ✅ |
| prontuário | `Assinar prontuário` | idem | ✅ | ✅ |
| item 1 | `Assinar` | `Assinar 14:42 · Receita de Maria…` | ✅ | ✅ |
| item 2 | `Assinar` | `Assinar 16:15 · Receita de Maria…` | ✅ | ✅ |
| item 3 | `Assinar` | `Assinar 16:15 · Atestado de Maria…` | ✅ | ✅ |

**Nomes duplicados: 0.** Quem diz *"Assinar"* por voz continua casando com os
três, e o rotor de botões passa a distinguir qual é qual — que era exatamente o
achado da 2ª rodada.

⚠️ **E o `aria-label` acompanha o texto quando ele muda.** No estado de erro o
botão visível vira `Tentar de novo` e o nome acessível vira
`"Tentar de novo 16:15 · Receita de Maria Aparecida dos Santos Oliveira"` —
medido na árvore do Chrome. Um `aria-label` fixo em `"Assinar …"` teria
**quebrado** 2.5.3 nesse estado, e não quebrou.

⛔ **O prontuário fica de fora de propósito** e está certo: é único na lista e o
texto visível já o identifica.

### 3.2 · "O rótulo com hora na frente muda o anúncio? Melhorou para quem ouve?"

**Melhorou, e o número é este:**

| | 2ª rodada (hora no fim) | agora (hora na frente) |
|---|---|---|
| nome acessível | `Receita de Maria Aparecida dos Santos Oliveira · 14:42` | `14:42 · Receita de Maria Aparecida dos Santos Oliveira` |
| comprimento | 54 caracteres | 54 caracteres |
| **onde os dois começam a diferir** | **caractere 51 de 54** (94%) | **caractere 1** |
| botão de download (`aria-label`) | diferia no caractere 58 de 61 | difere no caractere **8** de 61 |

Quem usa leitor de tela precisava ouvir **51 dos 54 caracteres** para saber qual
linha era qual, quatro vezes seguidas num lote de 4. Agora a primeira palavra
resolve. **É o mesmo conserto que fechou o 🔴 do gate vizinho.**

⛔ **O que eu NÃO posso afirmar, e não vou**: se `14:42` sai como "quatorze e
quarenta e dois" ou "um quatro dois pontos quatro dois", e se o `·` (U+00B7) é
falado. Depende do leitor, do idioma e do **nível de pontuação** configurado, e
afirmar sem NVDA/VoiceOver na mão seria exatamente a asserção sobre o objeto
errado que o `AGENTS.md` registra como a minha classe dominante — e que eu
cometi no §2.1 da rodada passada. **Fica com o AC-4.3.13 `:manual`.**

### 3.3 · "A associação `for`/`id` sobreviveu à nova ordem?"

**Sim — medido, não deduzido, com âncora de UM nó.**

Arranquei o `for` de **um só** rótulo (o da Receita das 14:42) e reli a árvore
do Chrome:

```
checkbox "Prontuário"                                          ← nomeado
checkbox                                                       ← o nome SUMIU, e só neste
checkbox "16:15 · Receita de Maria Aparecida dos Santos Oliveira"
checkbox "16:15 · Atestado de Maria Aparecida dos Santos Oliveira"
```

Devolvido o atributo, o nome voltou. Os ids não mudaram
(`assinar-PRONTUARIO|entry_1`, `assinar-DOCUMENT|doc_N`) e o `·` mora no
**conteúdo** do `<label>`, não no atributo — a ordem do texto não toca a
associação.

### 3.4 · "O resgate de foco continua resgatando e não sequestrando?"

**Sim — 4 cenários, re-medidos com o componente VIVO.**

| cenário | resultado |
|---|---|
| foco perdido no `<body>` → lote termina | **foco vai para o resumo** |
| foco **no botão de lote** que fica `disabled` → lote termina | **foco vai para o resumo** |
| foco que o médico moveu para **outro controle**, e um **SEGUNDO lote inteiro** termina | **fica onde estava** (`Reconectar certificado`) |
| o resumo entra na ordem de tabulação? | **não** — `tabindex="-1"` |

☠️ **O terceiro caso da 2ª rodada era VÁCUO e eu o refiz.** Como estava escrito,
ele punha o foco num controle e conferia o foco no mesmo controle, **sem nenhum
resumo aparecendo no meio** — passaria mesmo que o resgate roubasse o foco. A
versão desta rodada roda um **segundo lote do começo ao fim**, com âncora de que
o resumo realmente reapareceu (`expect(resumo().textContent).toMatch(/assinados/)`)
antes de afirmar que o foco não se moveu.

A guarda do código (`signature-panel.tsx:245-254`) olha `document.activeElement`
e o atributo `disabled` — é o que a torna verificável.

⛔ **Continua sem medição**: `:focus-visible` no resumo. `document.hasFocus()` é
**false** nesta aba, e ali `:focus-visible` não casa nem em elemento que
`document.activeElement` aponta — a **impossibilidade** que denuncia o
instrumento. Não repito a medição de outra rodada como se fosse minha.

### 3.5 · "Os seus 🟡 antigos mudaram?"

**Não, nenhum dos dois** — e os dois foram re-medidos, não copiados:

- `[aria-live]` **antes do clique = 0** e `p[role="status"]` **antes do clique =
  0**, em Chrome (§2.2);
- `packages/ui/src/checkbox.tsx` = **`size-5`**; **15** call-sites em 12
  arquivos, **1** com `toque-44` (§2.3). ⚠️ A contagem subiu de 13 para 15
  porque eu contei errado na rodada passada, não porque alguém acrescentou.

---

## 4 · O que PASSA, com a medição ao lado

| O que o gate afere | Veredito | Evidência |
|---|---|---|
| Checkbox com rótulo associado | ✅ | árvore do Chrome, com âncora de 1 nó (§3.3) |
| **Nomes de botão distintos** (o 🟡 da 2ª rodada) | ✅ **fechado** | 0 duplicados entre 6 botões (§3.1) |
| **WCAG 2.5.3 *Label in Name*** | ✅ | visível contido **e no começo** nos 6; acompanha `Tentar de novo` |
| Rótulo novo não quebrou a associação | ✅ | os 4 nomes saem completos, com a hora |
| Ordem de tabulação previsível (AC-4.3.5) | ✅ | 10 paradas em ordem de DOM |
| Nada alcançável só por mouse | ✅ | `axe` `[]`; **0** `div/span/p/li` com handler de clique |
| Foco DURANTE o lote | ✅ | permanece no botão: `aria-disabled="true"`, `aria-busy="true"`, `disabled` real **false** |
| Foco no FIM do lote | ✅ | §3.4, 4 cenários |
| Alvo de toque | ✅ (instância) | 44×44 / 44×40 · 🎯 sem a classe: 20×20 |
| Reduced motion | ✅ estrutural | `motion-reduce:animate-none` no spinner + corte global em `theme.css:442`. ⚠️ a media query **não foi emulada** nesta rodada |
| `axe` WCAG 2.1 AA, 6 estados, Chrome real | ✅ `[]` | §1.1, com âncora |
| Contraste (é do gate vizinho) | ✅ 0 reprovações de texto | 7 estados × 2 temas — ver `icp-certillion-4-conserta-design-ruim-r3.md` |

### AC-4.3.13 (`:manual`) — o que já está aferido e o que não dá para automatizar

**Aferido por máquina, o dono não precisa refazer**: rótulo associado (com
âncora) · nomes acessíveis distintos para os artefatos iguais · 2.5.3 nos 6
botões · ordem de tabulação a 375px · alvo de toque efetivo · `axe` `[]` nos 6
estados · foco durante e depois do lote, incluindo o "não sequestra" com um
segundo lote inteiro.

**Continua sendo passo humano**:
1. **Leitor de tela real** — se o progresso por item sai som (§2.2), quanta
   tagarelice num lote de 4, e **como `14:42` e o `·` são falados** (§3.2).
2. **Toque de dedo em aparelho real** — a geometria está medida, a ergonomia não.
3. **`:focus-visible` com a aba em foco do sistema** (§3.4).
4. **`prefers-reduced-motion` acionado de verdade.**

---

## 5 · Reprodução

A bancada é descartável e **não ficou no repo** (mora no scratchpad). O que ela
faz, em ordem:

1. um `vitest.config` próprio com `root` em `apps/web` e os dublês entrando por
   `resolve.alias` — ⚠️ **`vi.doMock` não funciona de fora da raiz**, e ⚠️ o
   config **não pode `import` de `vitest/config`** de lá (o resolvedor de ESM
   não acha o pacote fora da árvore): objeto cru resolve;
2. renderiza `SignaturePanel` e `DocumentsPanel` de verdade e despeja
   `container.innerHTML` em 7 estados, **dirigindo o handler real** para *em
   curso*, *abortado* e *individual*;
3. embrulha cada despejo na **cadeia de containers real** e injeta a **folha
   compilada** (109.658 bytes) **mais os 7 `.woff2` do `next/font`**, servidos
   por HTTP em `127.0.0.1:8900`;
4. em Chrome: `axe.run` com âncora plantada, árvore de acessibilidade,
   `elementFromPoint` de 1 em 1px, contagem de `[aria-live]`.

⚠️ **Se for refazer, três armadilhas medidas nesta rodada:**
- as caixas **já nascem marcadas** — clicar nelas DESMARCA, e o lote nunca começa;
- para abortar o lote a falha tem de vir **sem `code`**: com `item_recusado` o
  `loteSegueApos` manda **seguir**;
- a árvore do Chrome **não recomputa nome após mutação de estilo** — recarregue
  e leia uma vez.

⛔ **Este gate NÃO rodou a suíte e não carimba número de teste** — a árvore foi
medida por quem me chamou (`lint` 0 · `check-types` 0 · `test` 0, web **2055** ·
`build` 0). Repetir a contagem aqui só criaria um número concorrente.

---

## Entreguei

- `axe` 4.12.1 em **Chrome real**, **6 estados**, **com defeito plantado e
  visto** — `button-name ×4` e `×1`, como o prompt exigiu antes de qualquer zero.
- O 🟡 da 2ª rodada **medido como fechado**: 3 nomes distintos, 0 duplicados.
- **WCAG 2.5.3 conferido nos 6 botões** — o critério que o `aria-label` poderia
  ter quebrado —, incluindo o estado `Tentar de novo`.
- O ganho de anúncio **quantificado**: a diferença saiu do caractere 51 de 54
  para o caractere 1.
- `for`/`id` provado com **âncora de um nó**.
- Resgate de foco em **4 cenários**, com o componente vivo — e o cenário vácuo
  da rodada passada **refeito**.
- Os dois 🟡 herdados re-medidos (`[aria-live]` = 0 · `size-5` com 15
  call-sites).
- **1 achado 🟡 novo que corrige um número meu** da 2ª rodada, resolvido por
  comparação controlada quando dois instrumentos discordaram.

## Decisões que tomei sozinho

- **Dei 🟢 com o §2.1 em aberto.** Palpite: o botão sem nome está em
  `packages/ui/src/button.tsx`, é **anterior** a esta sprint e vale para o app
  inteiro — não é entrega da 4.3. Se o dono considerar que "o único botão que
  dispara N assinaturas fica sem nome justamente enquanto assina" bloqueia,
  sobe para 🔴 e o sprint não fecha por este gate.
- **Acreditei na árvore do Chrome contra o `axe`.** Palpite: quem alimenta o
  leitor de tela em Chrome é a árvore do Chrome, e a comparação controlada
  (mesma página, mesmo `loading`, só o `aria-label` de diferença) isola a
  variável. Se alguém medir com NVDA e o botão for anunciado, eu estou errado e
  o §2.1 cai.
- **Corrigi publicamente um número meu da 2ª rodada** em vez de deixar o 🔵
  quieto. Palpite: relatório que esconde erro próprio vale menos que o erro.
- **Não afirmei nada sobre pronúncia de `14:42` nem do `·`.** Palpite: sem
  leitor de tela na mão, isso é chute com cara de medição.
- **Não apliquei conserto nenhum.** Por ordem do prompt — e é o certo: a 1ª
  rodada apagou trabalho do gate vizinho por escrever no mesmo arquivo.

## Preciso que você faça

1. **Decidir o §2.1** (`packages/ui/src/button.tsx`): dar `aria-label` ao botão
   quando `loading`, ou trocar `invisible` por `opacity-0`. É mudança no
   componente base — atinge o app inteiro e precisa de gate próprio.
2. **Decidir a região viva consolidada (§2.2)** e **escrever a copy do anúncio**
   ("Assinando Receita, 2 de 4"). É o único 🟡 que atravessa três rodadas sem
   dono efetivo, e ele não é meu: é copy de produto.
3. **Decidir o `Checkbox` de `packages/ui` (§2.3)**: 20px hoje, 44px no seu DS,
   **15 call-sites em 12 telas**. Consertar lá, ou registrar como dívida com
   prazo?
4. **AC-4.3.13 `:manual` continua com você**: leitor de tela real (é o que fecha
   §2.2 e a pronúncia de `14:42`), toque de dedo em aparelho,
   `:focus-visible` com a aba em foco do sistema e `prefers-reduced-motion`
   acionado.
5. **Ler os dois relatórios juntos.** Nesta rodada eles concordam: o conserto do
   rótulo passou nos dois, e pelo mesmo motivo — o desempate chegou ao pixel
   **e** ao começo do nome acessível.
