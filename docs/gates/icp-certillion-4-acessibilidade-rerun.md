# Gate `acessibilidade` — Sprint 4 da `SPEC-ICP-CERTILLION` (2ª rodada)

> Rodado em **29/08/2026**, pelo agente `design-review`.
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `437b3d6`** no início e no
> fim · **árvore limpa** — ao contrário da 1ª rodada, nenhum agente escreveu
> nesta árvore durante a medição (os outros gates estão em `git worktree`
> próprios, `.claude/worktrees/gate4-discrim` e `g4-discrim2`).
>
> ⛔ **Somente leitura**: nenhum arquivo fora de `docs/gates/` foi tocado.
> Toda a bancada mora no scratchpad da sessão.
>
> **Norma**: ISO-A11Y v1.0 · WCAG 2.1 AA · superfície `dash` (NR-03) ·
> `docs/design-system-app.md` §4.1.
> **Superfícies**: `SignaturePanel` (feature 4.3) **e** `DocumentsPanel`, que o
> commit `eb40010` passou a tocar.

---

## Veredito: 🟢 **PASSA — sem reserva de método desta vez**

As propriedades que este gate afere seguem de pé **depois** das mudanças de
rótulo, e a bancada agora mediu uma árvore parada. **Zero violação de `axe` em
Chrome real, em 4 estados, com âncora.** Zero 🔴.

⚠️ **Um achado 🟡 NOVO**, criado pelo próprio conserto do rótulo: o desempate
chegou ao **checkbox** e ao **botão de download**, mas **não ao botão de ação
por item** — a lista tem **três botões com o nome acessível idêntico
"Assinar"**, e cada um deles é uma assinatura ICP-Brasil cobrada.

⚠️ **E a conclusão que atravessa os dois gates**: o `eb40010` **consertou o lado
acessível do defeito e não o lado visível**. Quem usa leitor de tela passou a
distinguir dois artefatos iguais; quem olha a tela, não (medido no gate
`conserta-design-ruim` desta mesma rodada). É bom para este gate e é o 🔴 do
outro.

| | |
|---|---|
| ✅ **`axe` WCAG 2.1 AA, Chrome real, 4 estados** | `[]` em todos · 15/16/11 regras passando · **âncora plantada e vista** |
| ✅ **Associação rótulo↔checkbox sobreviveu ao texto novo** | árvore do Chrome nomeia os 4; arrancar o `for` de UM apaga o nome **só daquele** |
| ✅ **Resgate de foco resgata e NÃO sequestra** | 3 cenários medidos, incluindo o que faltava na 1ª rodada |
| ✅ **Alvo de toque** | 44×44 (extremos) / 44×40 (meio) · âncora: sem a classe, 21×21 |
| 🟡 **NOVO** | 3 botões com nome acessível `"Assinar"` na mesma lista |
| 🟡 **Inalterado** | região viva nasce junto com o texto — `[aria-live]` antes do clique: **0** |
| 🟡 **Inalterado** | `role="status"` do resumo idem: **0** antes do clique |
| 🟡 **Inalterado, classe ABERTA** | `packages/ui/src/checkbox.tsx` segue `size-5`; **13 call-sites em produto, 1 com `toque-44`** |
| 🔵 **Inalterado** | `<label>` órfão com 1 pendente · nome do botão de lote vira "Carregando…" · contador não anunciado |

---

## 1. A âncora do instrumento — ANTES de aceitar qualquer zero

☠️ O prompt avisa que **o `axe` em jsdom já devolveu ZERO sobre defeito montado
neste repo** (B401/B63). Por isso: (a) o `axe` desta rodada rodou em **Chrome de
verdade**, sobre a marcação real servida por HTTP; (b) nenhum `[]` foi aceito
sem que o mesmo instrumento, na **mesma árvore viva**, visse um defeito plantado.

### 1.1 · `axe-core` 4.12.1 em Chrome, sobre a marcação de produção

| Caso | O que foi feito na árvore VIVA | Saída do axe |
|---|---|---|
| **A0** | nada — 4 artefatos pendentes, rótulos NOVOS (com ` · HH:mm`) | `[]` · **16 regras passam** |
| **A1** 🎯 | `removeAttribute("for")` nos **4** rótulos | **`button-name [critical] ×4`** |
| **A2** 🎯 | `botaoDeLote.innerHTML = ""` | **`button-name [critical] ×1`** |
| **A3** | atributos devolvidos | `[]` |

> ⚠️ **A regra que acende é `button-name`, não `aria-toggle-field-name`** — o
> `Checkbox` do Radix **é** um `<button role="checkbox">`, e o axe o classifica
> pelo elemento. Confirmado de novo nesta rodada; quem procurar o id "de
> checkbox" vai concluir que o instrumento é cego quando ele está funcionando.

**Nos demais estados** (mesmo `runOnly` `wcag2a/2aa/21a/21aa`):

| Estado | Violações | Regras que passaram |
|---|---|---|
| repouso (4 pendentes) | `[]` | 16 |
| lote em curso (item 2 assinando) | `[]` | 16 |
| lote concluído (com o resumo) | `[]` | 15 |
| painel de documentos | `[]` | 11 |

### 1.2 · A árvore de acessibilidade do próprio Chrome — o instrumento que decide o NOME

```
checkbox "Prontuário"
checkbox "Receita de Maria Aparecida dos Santos Oliveira · 14:42"
checkbox "Receita de Maria Aparecida dos Santos Oliveira · 16:15"
checkbox "Atestado de Maria Aparecida dos Santos Oliveira · 16:15"
```

🎯 **Âncora**: `for` arrancado de **UM** rótulo (o da Receita das 14:42):

```
checkbox "Prontuário"                                     ← nomeado
checkbox                                                  ← o nome SUMIU, e só neste
checkbox "Receita de Maria Aparecida dos Santos Oliveira · 16:15"
checkbox "Atestado de Maria Aparecida dos Santos Oliveira · 16:15"
```

**Resposta à pergunta 2 do prompt**: o `for`/`id` **continua ligando** rótulo e
checkbox depois da mudança de texto, e o separador `·` (U+00B7) não atrapalha em
nada — o `for` casa por `id`, e os ids não mudaram
(`assinar-DOCUMENT|doc_1`…). Medido, não deduzido.

### ☠️ 1.3 · A vez em que o instrumento mentiu nesta rodada

`axe.commons.text.accessibleTextVirtual` devolveu **`""` para os quatro
checkboxes** — o que, se eu tivesse publicado, seria um 🔴 de WCAG 4.1.2 sobre
controles que **têm** nome. A prova de que é o instrumento e não o código:
o **mesmo axe** passa a regra `button-name` nos mesmos nós, e a **árvore do
Chrome** imprime os quatro nomes. Uso da API fora do ciclo de `setup/teardown`
do axe é hipótese provável; o que importa é que **a impossibilidade denuncia o
instrumento** (mesma família da B420 e do `:focus` da 1ª rodada). **Nenhum
número daquela leitura foi usado.**

---

## 2. Achados

### 🟡 2.1 · NOVO — três botões com o nome acessível `"Assinar"` na mesma lista

**Onde**: `apps/web/components/scribe/signature-panel.tsx:876-895`, o botão por
item.

**Medido** na árvore do Chrome, 375px, cenário *duas receitas do mesmo paciente
+ atestado*:

```
button "Reconectar certificado"
button "Assinar selecionados (4)"
checkbox "Prontuário"                                        → button "Assinar prontuário"
checkbox "Receita … · 14:42"                                 → button "Assinar"   ⚠️
checkbox "Receita … · 16:15"                                 → button "Assinar"   ⚠️
checkbox "Atestado … · 16:15"                                → button "Assinar"   ⚠️
```

Contagem: `{"Assinar": 3}` botões com nome idêntico.

**Por que importa, e por que é 🟡 e não 🔵.** O `eb40010` levou o desempate a
duas superfícies (`<label>` do checkbox e `aria-label` do download) e **deixou a
terceira de fora** — que é justamente a que **executa** o gasto. Quem navega por
lista de botões num leitor de tela (`Insert+F7` no NVDA, rotor no VoiceOver) vê
três entradas iguais e não tem como saber qual aciona qual documento. O checkbox
ao lado está nomeado; o botão, não.

⚠️ **Não é violação de 4.1.2** (os botões têm nome) nem de 2.4.6 ao pé da letra;
é o mesmo raciocínio que o próprio commit aplicou ao download — *"dois botões
'Baixar Receita de Maria…' são indistinguíveis por voz"*. A frase vale igual
aqui, e não foi aplicada.

**Correção proposta**: `aria-label={\`${item.rotulo === "Prontuário" ? "Assinar
prontuário" : \`Assinar ${item.rotulo}\`}\`}` no botão do item
(`signature-panel.tsx:876`), mantendo o texto visível curto — exatamente o
padrão que o `documents-panel.tsx:280` já usa. **Não apliquei** (rodada somente
leitura). **Dono**: `frontend-developer`.

### 🟡 2.2 · INALTERADO — a região viva nasce junto com o texto

**Onde**: `signature-panel.tsx:872`, o `<span aria-live="polite">` por item.

**Re-medido nesta rodada, nos dois ambientes:**

| | antes do clique | durante o lote |
|---|---|---|
| `[aria-live]` na região do painel (Chrome) | **0** | 2 |
| `[aria-live]` (jsdom) | **0** | 2, já com `"Assinado"` / `"Assinando…"` dentro |

Região viva **inserida junto com o conteúdo** não é anunciada de forma
confiável; ela precisa **pré-existir** vazia. **Nada mudou** — nem para melhor
nem para pior — e a conta continua: até **4 regiões vivas independentes** num
lote de 4, quando o desenho certo é **uma** consolidada.

⛔ **Não consertei**, e a razão é a mesma da 1ª rodada: o conserto certo exige
**texto novo de anúncio** ("Assinando Receita, 2 de 4"), que é copy de produto.
**Dono**: `frontend-developer` + `product-manager`.
**Como conferir depois**: contar `[aria-live]` **antes** do clique — tem de ser
≥ 1, não 0.

### 🟡 2.3 · INALTERADO — o `role="status"` do resumo tem o mesmo defeito de nascença

**Medido**: `[role="status"]` antes do clique = **0** (Chrome e jsdom). O `<p>`
é criado já com a frase dentro.
**Atenuado** pelo resgate de foco (§2.4): quem perdeu o foco vai parar nele e o
leitor o lê como elemento focado. Quem **não** perdeu continua dependendo do
anúncio de região viva. Mesmo conserto que o §2.2.

### 🟡 2.4 · INALTERADO, classe ABERTA — `Checkbox` de 20px em `packages/ui`

**A instância continua consertada** — e agora com a âncora refeita nesta rodada,
a 375×812, com `elementFromPoint` de 1 em 1px:

| checkbox | com `toque-44` | 🎯 sem a classe |
|---|---|---|
| Prontuário (1º) | **44 × 44** | 21 × 21 |
| Receita 14:42 (2º) | **44 × 40** | — |
| Receita 16:15 (3º) | **44 × 40** | — |
| Atestado (4º) | **44 × 44** | — |

Caixa visível: **20 × 20** (nenhum pixel mudou). Distância entre centros:
**44 / 40 / 40**, com a **divisa exatamente no meio** — nenhum toque cai no alvo
errado, e não há zona morta entre alvos vizinhos. Os 40px verticais das linhas
do meio são o preço da densidade.

**A CLASSE CONTINUA ABERTA, e este remendo não a fecha.** Medido no repo hoje:

- `packages/ui/src/checkbox.tsx:16` → **`size-5`** (20px);
- **13 call-sites de `<Checkbox>` em código de produto**, em 12 arquivos
  (login, signup, onboarding, agenda, plano ×2, estoque, consentimento
  WhatsApp, consent-gate, admin ×3, e este painel);
- **exatamente 1 deles carrega `toque-44`** — o `signature-panel.tsx`.

O DS §4.1 regra 4 é explícita, e o próprio DS manda consertar no componente.
**Dono**: `frontend-developer` + `design-mobile`, em mudança própria com gate
próprio — mexer no `Checkbox` mexe em 12 telas.

### 🔵 2.5 · INALTERADO — `<label>` órfão quando há 1 pendente

**Medido**: com 1 artefato pendente, 0 `[role=checkbox]` (correto, AC-4.3.12) e
**1 `<label>` sem `for`**. Inofensivo para leitor de tela (vira texto), mas é o
elemento errado.

🆕 **A dúvida que a 1ª rodada deixou em aberto está respondida**: ela dizia
*"o `Label` traz `text-[0.8125rem]` na base e a chamada traz `text-xs`; qual
vence é a ordem da folha COMPILADA"*. **Medido na folha compilada, a 375px:
`font-size: 12px`** — o `text-xs` da chamada vence. Trocar `<Label>` por
`<span className="min-w-0 truncate text-xs font-normal text-text-2">` **não muda
um pixel de tamanho**; o que se perde são as variantes `peer-disabled:` do
`Label` (`cursor-not-allowed` e `opacity-40`), que neste caso não têm peer.

### 🔵 2.6 · INALTERADO — o nome do botão de lote vira "Carregando…" enquanto assina

**Medido** durante o lote: o botão sai da lista de nomes como
`"Assinar selecionados (3)Carregando…"` no `textContent`, com
`aria-disabled="true"`, `aria-busy="true"` e `disabled` real **false**. **Não é
falha de 4.1.2** (tem nome), mas a identidade some para quem está com o foco
nele. Vem de `packages/ui/src/button.tsx`, afeta o app inteiro, pré-existente.

### 🔵 2.7 · INALTERADO — o contador "N de M selecionados" não é anunciado

Marcar anuncia o estado do próprio checkbox; o novo total só existe em dois
textos silenciosos. Cai junto com o §2.2 se a região consolidada for feita.

---

## 3. As perguntas do prompt, respondidas com medição

### 3.1 · "O rótulo novo quebrou a associação `for`/`id`?"

**Não.** Árvore do Chrome nomeia os 4 checkboxes com o rótulo completo,
**incluindo a hora**; arrancar o `for` de um apaga o nome **só dele** (§1.2).
Os ids não mudaram (`assinar-PRONTUARIO|entry_1`, `assinar-DOCUMENT|doc_N`) e o
`·` mora no **conteúdo** do `<label>`, não no atributo.

### 3.2 · "Como a hora é anunciada? Ajuda ou atrapalha?"

**O que dá para medir, medido:**

| | valor |
|---|---|
| nome acessível | `Receita de Maria Aparecida dos Santos Oliveira · 14:42` |
| comprimento | **54 caracteres** |
| os dois nomes são distintos? | **sim** |
| **onde eles começam a diferir** | **caractere 51 de 54** (94% do nome) |
| separador | `·` U+00B7 MIDDLE DOT |
| botão de download (`aria-label`) | 61 caracteres, primeira diferença no **caractere 58 de 61** |

**A propriedade que importa está atendida**: os nomes **são** distintos, e
distinguir dois controles pelo nome é o que a WCAG cobra. **Ajuda.**

⚠️ **E o custo é mensurável**: para saber qual é qual, quem usa leitor de tela
precisa ouvir **51 dos 54 caracteres** — o desempate está no fim de uma frase
que se repete inteira em cada linha. Num lote de 4, são 4 leituras quase
idênticas até o último terço.

⛔ **O que eu NÃO posso afirmar, e não vou**: se `14:42` sai como "quatorze e
quarenta e dois" ou "um quatro dois pontos quatro dois", e se o `·` é falado.
Isso depende do leitor, do idioma e do **nível de pontuação** configurado — e
afirmar sem NVDA/VoiceOver na mão seria exatamente a asserção sobre o objeto
errado que o `AGENTS.md` registra como a minha classe de erro dominante.
**Fica com o AC-4.3.13 `:manual`.**
⚠️ **Nota que atravessa os dois gates**: mover a hora para a FRENTE do rótulo —
a proposta A do gate `conserta-design-ruim`, que conserta o 🔴 visual sem custo
de pixel — **também move o desempate do caractere 51 para o caractere 1** e
resolve este custo de leitura de brinde. É o mesmo conserto para os dois
problemas.

### 3.3 · "O `aria-label` do download ficou claro ou verboso?"

**Medido**: `"Baixar Receita de Maria Aparecida dos Santos Oliveira · 14:42"` —
**61 caracteres**, os dois botões com nomes distintos, `axe` `[]` no painel.

**Veredito: claro, e a verbosidade é o preço certo.** Dois botões chamados
`"Baixar Receita de Maria…"` seriam indistinguíveis por voz, que é o defeito que
o commit fechou. 61 caracteres é longo, mas nome de botão longo e único é melhor
que curto e ambíguo — e o texto **visível** continua sendo só o ícone.

⚠️ **Um número honesto ao lado**: o alvo efetivo do botão de download é
**44 × 38px**, e a fronteira de baixo é o **botão de download do documento
seguinte** (as áreas de 44px de linhas vizinhas se dividem no meio, com passo de
~30px). Baixar é reversível e não custa dinheiro, então fica como observação —
mas é **pré-existente**, não da 4.3.

### 3.4 · "O resgate de foco continua resgatando e não sequestrando?"

**Sim, nos três cenários** — e o terceiro é o que faltava na 1ª rodada.

| cenário | resultado |
|---|---|
| foco perdido no `<body>` → lote termina | **foco no resumo** (`<p role="status">`, `tabIndex -1`, texto `"3 de 3 assinados"`) |
| foco **no botão de lote** que vira `disabled` | **foco no resumo** |
| 🆕 foco que o médico moveu para **outro controle** durante o lote | **fica onde estava** (`Reconectar certificado`) — o resumo aparece e **não rouba** |

E em **Chrome**, os dois caminhos pelos quais o foco se perde continuam reais:

| | Chrome |
|---|---|
| foco no botão → `disabled = true` | `activeElement` = **`BODY`** |
| foco no botão → botão sai da árvore | `activeElement` = **`BODY`** |

⚠️ **A divisão de trabalho entre os instrumentos é deliberada**: o **Chrome**
prova que a perda acontece (jsdom mantém o foco em elemento `disabled`, estado
que navegador nenhum produz — lastro B401/B63); o **jsdom** prova que o resgate
roda, porque é onde o componente React está vivo. A guarda do código olha o
atributo `disabled` de propósito, e é isso que a torna verificável nos dois.

⛔ **O que continua sem medição**: `:focus-visible` no resumo. `document.hasFocus()`
é **false** nesta aba (a pane não recebe foco do sistema) e ali `:focus-visible`
não casa nem em elemento que `document.activeElement` aponta — a
**impossibilidade** que denuncia o instrumento. Não repito a medição da 1ª
rodada como se fosse minha.

### 3.5 · "Os seus 🟡 anteriores mudaram?"

**Não, nenhum dos dois.** `[aria-live]` antes do clique = **0** (§2.2);
`packages/ui/src/checkbox.tsx` = **`size-5`**, 13 call-sites, 1 com `toque-44`
(§2.4). Números re-medidos nesta rodada, não copiados.

---

## 4. O que PASSA, com a medição ao lado

| O que o gate afere | Veredito | Evidência |
|---|---|---|
| Checkbox com rótulo associado (o achado do sprint 2) | ✅ | Árvore do Chrome, com âncora de 1 nó (§1.2) |
| **Rótulo NOVO não quebrou nada** | ✅ | os 4 nomes saem completos, com a hora |
| Ordem de tabulação previsível (AC-4.3.5) | ✅ | 10 paradas em ordem de DOM: `Reconectar` → `Assinar selecionados (4)` → (checkbox → botão) ×4 |
| Nada alcançável só por mouse | ✅ | `axe` `[]`; nenhum `div/span/p/li` com handler de clique |
| Foco DURANTE o lote | ✅ | permanece no botão: `aria-disabled="true"`, `aria-busy="true"`, `disabled` real **false**; sobram **2 paradas** (o resto realmente desabilitado) |
| Foco no FIM do lote | ✅ | §3.4, três cenários |
| Alvo de toque | ✅ (instância) | 44×44 / 44×40, âncora 21×21 |
| Reduced motion | ✅ | `motion-reduce:animate-none` no spinner + corte global em `theme.css:442`; `document.getAnimations()` = 0 |
| `axe` WCAG 2.1 AA, 4 estados, Chrome real | ✅ `[]` | §1.1, com âncora |
| Contraste (é do gate vizinho) | ✅ 0 reprovações | 23 nós × 2 temas — ver `icp-certillion-4-conserta-design-ruim-rerun.md` |

### AC-4.3.13 (`:manual`) — o que já está aferido e o que não dá para automatizar

**Aferido por máquina, o dono não precisa refazer**: rótulo associado (com
âncora) · nomes acessíveis distintos para os dois artefatos iguais · ordem de
tabulação a 375px · alvo de toque efetivo · `axe` `[]` nos 4 estados · foco
durante e depois do lote, incluindo o "não sequestra".

**Continua sendo passo humano**:
1. **Leitor de tela real** — se o progresso por item sai som (§2.2/§2.3), quanta
   tagarelice num lote de 4, e **como `14:42` e o `·` são falados** (§3.2).
2. **Toque de dedo em aparelho real** — que o alvo de 44px seja alcançável sem
   acertar a linha vizinha; a geometria está medida, a ergonomia não.
3. **`:focus-visible` com a aba em foco do sistema** (§3.4).

---

## 5. Reprodução

```bash
# suíte da 4.3 (dublês; não toca banco nem rede)
cd apps/web && npx vitest run test/assinatura-lote.test.tsx
```

⛔ **Este gate NÃO rodou a suíte e não carimba número de teste** — a árvore
estava limpa e medida por quem me chamou (`lint` 0 · `check-types` 0 · `test` 0,
web 2031 · `build` 0). Repetir a contagem aqui só criaria um número concorrente.

A bancada é descartável e **não ficou no repo** (mora no scratchpad). O que ela
faz, em ordem:

1. um `vitest.config` próprio com `root` em `apps/web` e os dublês entrando por
   `resolve.alias` — ⚠️ **`vi.doMock` não funciona de fora da raiz**: o registro
   de mock resolve o id relativo ao arquivo de teste, o componente resolve o
   módulo verdadeiro, e o dublê fica no vácuo (`invariant expected app router to
   be mounted`);
2. renderiza `SignaturePanel` e `DocumentsPanel` de verdade e despeja
   `container.innerHTML` em 8 estados, dirigindo o handler real para os estados
   *em curso*, *abortado* e *concluído*;
3. embrulha cada despejo na **cadeia de containers real** e injeta a **folha
   compilada** (109.574 bytes) **mais os 7 `.woff2` do `next/font`** baixados do
   dev server, servidos por HTTP;
4. em Chrome: `axe.run` com âncora plantada, árvore de acessibilidade,
   `elementFromPoint` de 1 em 1px, contagem de `[aria-live]`.

⚠️ **Se for refazer**: `document.hasFocus()` é false na pane, então `:focus` e
`:focus-visible` mentem — confira a impossibilidade antes de acusar o código.

---

## Entreguei

- `axe` em **Chrome real**, 4 estados, **com defeito plantado e visto** —
  `button-name ×4` e `×1`, exatamente como o prompt pediu.
- Árvore de acessibilidade dos dois painéis, com **âncora de um nó** provando que
  `<label for>` nomeia o `button[role=checkbox]` do Radix.
- Resgate de foco medido em **três** cenários (resgata do body · resgata do botão
  desabilitado · **não sequestra** quem está em outro controle).
- Alvo de toque re-medido com âncora (44×44 / 44×40 × 21×21 sem a classe).
- Os dois 🟡 herdados re-medidos: `[aria-live]` = 0 · `size-5` com 13 call-sites
  e 1 com `toque-44`.
- **1 achado 🟡 novo**, criado pelo próprio conserto: 3 botões `"Assinar"` com o
  mesmo nome acessível.
- Um erro de instrumento declarado (§1.3) que teria virado 🔴 falso.

## Decisões que tomei sozinho

- **Dei 🟢 com um 🟡 novo em aberto.** Palpite: nome de botão duplicado não é
  violação de SC — é qualidade de nome, da mesma família do que o commit já
  consertou no download. Se o dono considerar que "três botões iguais que gastam
  dinheiro" bloqueia, sobe para 🔴 e o sprint não fecha por este gate.
- **Não repeti a medição de `:focus-visible` da 1ª rodada como minha.** Palpite:
  `document.hasFocus() === false` invalida a medida nesta sessão, e copiar
  número de outra sessão é carimbo, não medição.
- **Tratei o custo de leitura do nome (51º caractere de 54) como observação, não
  achado.** Palpite: a SC está atendida — os nomes SÃO distintos. Se o dono
  quiser tratar "ouvir 4 frases quase idênticas" como defeito, ele vira 🟡 e o
  conserto é o mesmo: hora na frente.
- **Não apliquei nenhum conserto.** Por ordem do prompt — e é o certo: a 1ª
  rodada apagou trabalho do gate vizinho por escrever no mesmo arquivo.

## Preciso que você faça

1. **Decidir sobre o 🟡 novo (§2.1)**: dar `aria-label` distinto aos botões
   `"Assinar"` de cada item, como o download já tem — ou aceitar três botões com
   o mesmo nome numa lista onde cada um custa uma assinatura.
2. **Decidir a região viva consolidada (§2.2/§2.3)** e **escrever a copy do
   anúncio** ("Assinando Receita, 2 de 4"). É o único 🟡 que atravessa dois
   sprints sem dono efetivo.
3. **Decidir o `Checkbox` de `packages/ui` (§2.4)**: 20px hoje, 44px no seu DS,
   12 telas atingidas. Consertar lá, ou registrar como dívida com prazo?
4. **AC-4.3.13 `:manual` continua com você**: leitor de tela real (é o que fecha
   §2.2, §2.3 e a pronúncia de `14:42`), toque de dedo em aparelho, e
   `:focus-visible` com a aba em foco do sistema.
5. **Ler os dois relatórios juntos.** O conserto do rótulo passou neste gate e
   reprovou no vizinho pelo mesmo motivo: ele chegou ao nome acessível e parou
   antes do pixel. A proposta "hora na frente" fecha os dois de uma vez.
