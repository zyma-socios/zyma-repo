# Gate `conserta-design-ruim` — Sprint 4 da `SPEC-ICP-CERTILLION` (2ª rodada)

> Rodado em **29/08/2026**, pelo agente `design-review`.
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `437b3d6`** no início e no
> fim · **árvore limpa o tempo todo** (`git status` no fim só mostra o relatório
> de outro gate, `icp-certillion-4-verificar-seguranca-full-rerun.md`).
>
> ⛔ **Esta rodada NÃO ESCREVEU UMA LINHA no repositório fora de
> `docs/gates/`.** Nenhum conserto foi aplicado — por ordem do prompt, todo
> achado vem com o conserto descrito (arquivo, linha, o que trocar) e nada
> executado. Toda a bancada mora no scratchpad da sessão.
>
> Superfície: a **feature 4.3** (lote de assinaturas no `SignaturePanel`) **e**
> o `DocumentsPanel`, que o commit `eb40010` passou a cobrir.

---

## Veredito

🔴 **REPROVA — o achado 🔴 da 1ª rodada CONTINUA ABERTO na tela.**

O conserto do `eb40010` está certo no dado e **chega ao nome acessível**, mas
**não chega ao pixel**: a hora que desempata é a **primeira coisa que o
`truncate` come**. Em nenhum viewport medido duas receitas do mesmo paciente
com nome longo ficam distinguíveis a olho.

| | |
|---|---|
| 🔴 **1 aberto (o mesmo, por outra porta)** | duas receitas do mesmo paciente renderizam **exatamente o mesmo texto visível** a 375px, a 320px **e a 1280px**. O desempate existe na string e no leitor de tela; **não existe na tela**. |
| 🟡 **2 abertos, herdados e re-medidos** | região do lote separa a **1,18:1** (claro) / **1,32:1** (escuro) · rótulo do item que falhou encolhe **98px (49%)**. |
| 🟡 **1 novo** | durante o lote **todo rótulo da lista cai para 2,05:1** (`opacity: .4` do `peer-disabled` do `Label`) — o médico não consegue ler o que está sendo assinado enquanto está sendo assinado. |
| 🔵 **3** | resumo a 193px do caminho de retentar (inalterado) · dois botões de alturas diferentes (32/40, pré-existente) · toque efetivo de 40px vertical nas linhas do meio. |
| ✅ **Contraste de texto: ZERO reprovações** | **23 nós** medidos por estado, nos **dois temas**, em 6 estados de página. Nenhuma reprovação de 1.4.3. |
| ✅ **Os 2 consertos da 1ª rodada seguem de pé** | "Falhou" em `--danger`: **6,46:1** claro / **10,07:1** escuro, contra 5,63/7,52 do "Assinado" · a frase diz **"1 falhou"**. Re-medidos nesta rodada, não copiados. |
| ✅ **375 e 320px sem rolagem horizontal** | 0px nos dois, em 8 páginas. |

**Por que continua 🔴 e não vira 🟡.** A régua não mudou: um controle de seleção
precisa identificar o que seleciona, e aqui errar a caixa custa **uma assinatura
ICP-Brasil cobrada** sobre um PDF imutável. O que mudou foi só o **portador do
empate**: antes as strings eram iguais na origem; agora elas são diferentes na
origem e **iguais na renderização**. Para o médico que olha a tela, o efeito é o
mesmo — e é a tela que ele usa para decidir.

⚠️ **Crédito onde é devido, e ele é real.** O `eb40010` fez três coisas que
valem: (1) o **nome acessível** dos dois checkboxes agora é distinto — medido na
árvore do Chrome; (2) o `aria-label` dos dois botões de download também; (3) a
função é **uma só** (`lib/rotulo-de-artefato.ts`), usada pelos dois painéis, o
que fecha a classe em vez da instância. **O que faltou foi um passo de
geometria** — e é exatamente o passo que o prompt desta rodada mandou conferir.

---

## Baseline usado

`docs/design-system-app.md` + `packages/ui/src/styles/theme.css`, lidos:

- **§1.1 mapa de status** — `Falhou → danger` (`#ba1a1a` claro / `#ffb4ab`
  escuro; medidos `rgb(186,26,26)` e `rgb(255,180,171)` ✅).
- **§4 / §4.1** — texto ≥ 4,5:1 · componente ≥ 3:1 · **alvo de toque ≥ 44px**
  (regra 4, "vale para ícone de ação em lista") · cor nunca sozinha.
- **§2.1 botão** — `sm 32 · md 40 · lg 44`; em ação de toque, `lg`/`icon`.
- **§1.8 breakpoints** — 375 / 768 / 1024 / 1440 (320px fica 🔵, é abaixo do
  menor declarado).

**Conformidade de token — passa.** O diff do `eb40010` não acrescenta nenhum
hardcode de cor, espaçamento ou fonte: a mudança é de conteúdo de string
(`rotuloDeArtefato`) e de `aria-label`. Conferido por `git show eb40010`.

---

## Como foi medido — e as três correções de instrumento

☠️ *"Trava de geometria lida do FONTE aprova a geometria errada"*. **Nenhum
número aqui vem de refazer conta a partir de classe.**

1. **Dev server do `apps/web` de pé** (`preview_start`, name `web`, porta 3000).
2. **Folha COMPILADA** baixada dele — **109.574 bytes**,
   `/_next/static/chunks/[root-of-the-server]__19xvtoa._.css`. ⛔ não o fonte.
3. 🆕 **A FONTE REAL.** Os 7 `.woff2` do `next/font` foram baixados do dev
   server e servidos ao lado, e o `<body>` recebeu a classe que o `layout.tsx`
   dá (`inter_5901b7c6-module__ec5Qua__variable`). Conferido no navegador:
   `document.fonts.check('12px Inter') === true` e `font-family` resolvida
   `Inter, "Inter Fallback", …`. **Sem isto, toda medição de truncamento é
   ficção** — a largura do texto é o que decide este relatório inteiro.
4. **Marcação REAL de produção**, despejada por uma bancada que renderiza
   `SignaturePanel` e `DocumentsPanel` de verdade com dublês. Os estados *em
   curso*, *abortado* e *concluído* saem de **dirigir o handler** (clicar e
   prender a promessa), não de marcação montada à mão.
   ⛔ **O arquivo da bancada mora no scratchpad, não no repo** — o `vi.doMock`
   não alcança de fora da raiz, então os dublês entram por `resolve.alias` de
   um `vitest.config` próprio.
5. **Cadeia de containers REAL**, lida do fonte:
   `app-shell.tsx:126 → Sidebar (hidden lg:flex, 0px a 375) → :143 → main :154
   px-4 → :165 max-w-[1200px] → revisao/page.tsx:200 .relative →
   review-client.tsx:356 → :403 grid lg:grid-cols-[1fr_20rem] → :581 aside
   min-w-0`.
6. Servido por **HTTP** (`127.0.0.1:8900`) — `file://` invalida o
   `getComputedStyle`.
7. **375, 320 e 1280px**, com `document.documentElement.clientWidth` conferido
   antes de cada leitura, e `document.getAnimations().length === 0` no momento
   de ler cor (lastro B420).

### Aferição do instrumento — as três provas

| Prova | Esperado | Medido |
|---|---|---|
| branco × preto | 21,00 | **21,00** |
| `rgba(0,0,0,0)` → alfa (sem pré-pintura) | 0 | **0** |
| `oklab(0.7 0.1 0.1)` | resolve | `rgb(229,127,78)` |
| `color(srgb 0.967 …)` | resolve | `rgb(247,228,228)` |
| `color-mix(in srgb, #b8860b 10%, #fff)` | resolve | `rgb(248,243,231)` |
| `--bg` na folha aplicada | `#f7faf5` | `rgb(247,250,245)` ✅ |
| 🎯 cor baixa PLANTADA num rótulo | acusa | 9,35 → **1,50** → 9,35 |
| 🎯 `opacity:.4` PLANTADA num checkbox | compõe | 6,74 → **1,94** |
| 🎯 desempate PLANTADO no INÍCIO do rótulo | vira distinguível | iguais → **diferentes** → iguais |

A última linha é a que sustenta o 🔴: **o medidor de truncamento VÊ diferença
quando ela existe**. Ele diz "iguais" sobre o rótulo entregue e "diferentes"
sobre o mesmo rótulo com a hora na frente. Não é cegueira do instrumento.

### ☠️ Os TRÊS erros que a bancada quase publicou

1. **O fundo do texto começava no PAI.** O primeiro varrimento reprovou o botão
   de lote a **1,10:1** — branco sobre `rgb(241,245,239)`. Errado: um `<button>`
   pinta o próprio fundo sob o próprio texto. Corrigido (a pilha começa no
   elemento), o mesmo nó mede **6,74:1**. **Seria um 🔴 falso.**
2. **O `Range` cortava 1 caractere por arredondamento sub-pixel** mesmo quando
   nada estava truncado — e isso me fez, na primeira passada, escrever que
   `Atestado de Ana Lima · 14:42` perdia a hora. Não perde: `scrollWidth ===
   clientWidth`. A verdade sobre truncamento é `scrollWidth > clientWidth`; só
   aí vale calcular prefixo. **Todos os números da tabela do limiar foram
   refeitos** depois disso.
3. **`opacity` não estava composta** na primeira leitura dos controles
   desabilitados — o erro que a 1ª rodada registrou, reproduzido aqui de
   propósito como âncora (6,74 → 1,94).

### ⛔ O que NÃO foi medido, e por quê

- **Screenshot.** O painel do navegador não compõe frames neste ambiente. Todo
  julgamento é geometria e cor medidas.
- **`:focus-visible`.** `document.hasFocus()` é **false** nesta aba (a pane não
  recebe foco do sistema), e ali `:focus-visible` não casa nem em elemento que
  `document.activeElement` aponta — a **impossibilidade** que denuncia o
  instrumento. Fica com o AC-4.3.13 `:manual`.
- **A tela autenticada servindo.** Não há sessão; a bancada é a forma que o
  `AGENTS.md` prescreve.

---

## 🔴 Falhas — bloqueiam entrega

### 🔴 1 · O desempate existe na string, NÃO na tela — e some justamente onde o médico decide

**Onde**: `apps/web/lib/rotulo-de-artefato.ts:47` (o sufixo vai no FIM) ×
`apps/web/components/scribe/signature-panel.tsx:846`
(`className="min-w-0 truncate text-xs …"`) e
`apps/web/components/scribe/documents-panel.tsx:274` (mesmo `truncate`).

**Medido a 375px**, cenário *duas receitas do mesmo paciente*
(`Maria Aparecida dos Santos Oliveira`, 35 caracteres — o nome que a própria
docstring do conserto usa como exemplo):

| | linha 2 | linha 3 |
|---|---|---|
| texto na string | `… Oliveira · **14:42**` | `… Oliveira · **16:15**` |
| **texto VISÍVEL** | `Receita de Maria Aparecida dos S…` | `Receita de Maria Aparecida dos S…` |
| largura visível | 198px | 198px |
| largura necessária | 310px | 307px |
| checkbox | `20×20`, `checked` | `20×20`, `checked` |
| botão | `Assinar`, 32px | `Assinar`, 32px |
| altura da linha | 32px | 32px |
| cor / fonte | `rgb(63,73,67)` · 12px/400 Inter | idem |

**Dois instrumentos independentes concordam** — `Range` por caractere e
`canvas.measureText` com a fonte resolvida — e os dois foram ancorados contra um
desempate plantado no início do rótulo, que eles **acusam** como diferente.

**E não é um problema só de 375px:**

| viewport | largura do rótulo | precisa | as duas receitas |
|---|---|---|---|
| 320px | 143px | 310px | **idênticas** |
| 375px | 198px | 310px | **idênticas** |
| **1280px** (aside `20rem`) | **175px** | 310px | **idênticas** |

⚠️ **O desktop é PIOR que o celular** (175px contra 198px): a coluna lateral é
fixa em `20rem`, e a 375px o `grid` colapsa e o painel ganha a largura inteira.
Não existe viewport em que este rótulo caiba.

**Onde a hora sobrevive** — o limiar, medido varrendo nomes reais:

| rótulo | precisa | hora visível a 375px? |
|---|---|---|
| `Receita de Ana Lima · 14:42` (8 ch) | 157px | ✅ |
| `Receita de João Silva · 14:42` (10 ch) | 163px | ✅ |
| `Receita de Maria Souza · 14:42` (11 ch) | 175px | ✅ |
| `Receita de Carlos Eduardo · 14:42` (14 ch) | 192px | ✅ |
| `Receita de Ana Paula Ferreira · 14:42` (18 ch) | 208px | ❌ |
| `Receita de José Carlos de Almeida · 14:42` (22 ch) | 239px | ❌ |
| `Atestado de Carlos Eduardo · 14:42` (14 ch) | 200px | ❌ |
| **`Pedido de exame de Ana Lima · 14:42`** (8 ch) | **213px** | ❌ |

**O `Pedido de exame` NUNCA mostra a hora a 375px** — nem com o nome mais curto
da tabela. O tipo de documento já consome o orçamento sozinho.

**Na tela real (os dois painéis juntos, 375px): 6 rótulos, 4 deles duplicados.**
Medido na página que junta `SignaturePanel` + `DocumentsPanel`:

```
Prontuário
Receita de Maria Aparecida dos Sa…        ← painel de assinatura
Receita de Maria Aparecida dos Sa…        ← IDÊNTICO
Atestado de Maria Aparecida dos …
Receita de Maria Aparecida dos Santos Oliveira   ← painel de documentos
Receita de Maria Aparecida dos Santos Oliveira   ← IDÊNTICO
```

⚠️ **E a assimetria que o conserto criou é digna de nota**: quem usa **leitor de
tela recebe o desempate** (o nome acessível dos checkboxes e dos botões de
download é distinto — medido na árvore do Chrome, na seção do gate
`acessibilidade`); quem **olha a tela, não**. O conserto atravessou a fronteira
do acessível e parou antes da fronteira do visível.

**Não há rede de segurança**: `[title]` na região do painel = **0**. Nenhum
tooltip devolve o texto cortado.

**Correções propostas — as duas medidas, nenhuma aplicada:**

| proposta | onde | efeito medido | custo medido |
|---|---|---|---|
| **A — hora NA FRENTE** `` `${hora} · ${title}` `` | `lib/rotulo-de-artefato.ts:47` (uma linha) | visíveis viram `14:42 · Receita de Maria Aparecida` × `16:15 · Receita de Maria Aparecida` — **distinguíveis** | **0px** de altura, 0 de layout |
| **B — deixar quebrar** (tirar `truncate`, `whitespace-normal`) | `signature-panel.tsx:846` e `documents-panel.tsx:274` | **texto inteiro visível**, hora inclusa | +0px no caso comum (a linha já tem 32px por causa do botão); **+32px** no card no pior caso (`Pedido de exame` + nome de 35 ch, 3 linhas) |

⚠️ **A proposta A é de UMA LINHA e não custa pixel nenhum** — é a que eu
recomendaria se a decisão fosse minha. Ela muda a leitura ("16:15 · Receita
de…"), o que é decisão de produto/copy, e por isso **não apliquei**.
⛔ **Continua valendo o que a 1ª rodada disse**: não desempatar por ordinal.

**Dono**: `design` arbitra A × B (é escolha de leitura) · `frontend-developer`
executa. **O conserto é nos DOIS painéis** — a função é uma só, mas o `truncate`
está nos dois arquivos.

---

## 🟡 Avisos

### 🟡 2 · NOVO — durante o lote, TODO rótulo cai para 2,05:1

**Onde**: `packages/ui/src/label.tsx:31` (`peer-disabled:opacity-40`) acionado
pelo `disabled={loteEmCurso}` do `<Checkbox>`
(`signature-panel.tsx:837`) — a fiação é da 4.3.

**Medido** (375px, cenário *lote em curso*, opacidade composta):

| nó | cor do token | `opacity` acumulada | razão real |
|---|---|---|---|
| rótulo do artefato (12px/400) | `rgb(63,73,67)` | **0,4** | **2,05:1** |
| botão do item (14px/600) | `rgb(0,79,53)` sobre `rgb(222,248,237)` | **0,4** | **2,06:1** |
| checkbox (borda) | — | 0,4 | **1,94:1** |

⚠️ **Não é reprovação de 1.4.3** e não vou vendê-la como tal: texto de componente
inativo é explicitamente isento. É achado de **legibilidade no pior momento**:
os 20–60 segundos em que o médico mais quer conferir *o que está sendo assinado
e cobrado* são exatamente os segundos em que a lista fica ilegível. E ele
**compõe com o 🔴 1**: se o desempate estivesse visível, aqui ele estaria a
2,05:1.

**Correção proposta**: aplicar o esmaecimento só aos **controles**, não ao
**texto identificador** — no `signature-panel.tsx:846`, neutralizar a variante
herdada com uma classe explícita (`peer-disabled:opacity-100`) e deixar a caixa
esmaecer sozinha. **Não corrigi**: mexe na semântica visual de "desabilitado" do
DS e vale para os 13 call-sites do `Label`. **Dono**: `design`.

### 🟡 3 · Herdado — a região do lote separa a 1,18:1 (INALTERADO)

**Onde**: `signature-panel.tsx:766`, `rounded-md border border-border bg-surface-2 p-3`.

**Re-medido nesta rodada** (contra `--surface`, com a folha compilada):

| tema | borda × fundo | preenchimento × fundo |
|---|---|---|
| claro | **1,18:1** (`rgb(228,239,232)` × `rgb(255,255,255)`) | 1,10:1 |
| escuro | **1,32:1** (`rgb(45,51,46)` × `rgb(24,29,25)`) | 1,14:1 |

Número idêntico ao da 1ª rodada — **nada mudou aqui**. Achado de hierarquia, não
de WCAG (1.4.11 cobre o necessário à compreensão; borda de agrupamento fica na
fronteira). **Dono**: `design`.

### 🟡 4 · Herdado e um pouco PIOR — o rótulo do item que falhou encolhe 98px

**Medido** (375px, cenário *abortado no 2º*):

| estado da linha | rótulo visível | precisa | o que aparece |
|---|---|---|---|
| pendente | **198px** | 307px | `Receita de Maria Aparecida dos Sa…` |
| **falhou** | **100px** | 310px | `Receita de Maria …` |

**Perda: 98px, 49% do rótulo** (1ª rodada: 94px / 46% — a hora no fim não muda o
mecanismo, mas o botão `Tentar de novo` mede 127px contra 75px do `Assinar`).

⚠️ **E o prontuário também trunca neste estado**: `Prontuário` precisa de 59px e
recebe 55px → sai `Prontuári…`. O botão `Assinar prontuário` (157px) e o estado
`Assinado` comem a linha.

⚠️ **Compõe com o 🔴 1**: com duas receitas iguais, uma falhando, **a única
pista de qual é qual passa a ser qual delas encolheu**.

**Não corrigi**: estabilizar largura exige coluna reservada para o estado ou copy
fixa de botão — decisão de layout. **Dono**: `design` / `frontend-developer`.

---

## 🔵 Recomendações

### 🔵 5 · O resumo continua a 193px do único caminho de retentar (INALTERADO)

**Medido** (375px, abortado): rodapé do botão "Assinar selecionados (N)" → topo
do `<p role="status">` = **193px**; card de **562px**; resumo a **561px** do
topo do viewport de 812 → **acima da dobra**, os dois cabem juntos.
A frase *"clique em assinar de novo"* continua apontando para cima, e no ponto
onde o médico lê **não há controle nenhum**. Resposta direta à pergunta 4 do
prompt: **não mudou**.
⚠️ Caveat honesto: isto mede o card isolado na coluna lateral. Na página real a
lateral vem **depois** da coluna de campos no empilhamento móvel; a distância
até o botão é a mesma, a posição na página não.

### 🔵 6 · Dois botões de alturas diferentes na mesma lista (PRÉ-EXISTENTE)

Re-medido: `Assinar prontuário` = **40px** (`md`) · `Assinar` = **32px** (`sm`),
lado a lado. Os dois abaixo do piso de 44px do DS §4.1. Anterior ao `56c409d`.

### 🔵 7 · O alvo de toque vertical das linhas do MEIO é 40px, não 44

**Medido** com `elementFromPoint` de 1 em 1px, 375px:

| checkbox | alvo efetivo | fronteira de baixo |
|---|---|---|
| Prontuário (1º) | **44 × 44** | o checkbox seguinte |
| Receita 14:42 (2º) | **44 × 40** | o checkbox seguinte |
| Receita 16:15 (3º) | **44 × 40** | o checkbox seguinte |
| Atestado (4º) | **44 × 44** | o card |

🎯 **Ancorado**: tirar `toque-44` da árvore viva derruba o alvo para **21 × 21**;
recolocar devolve 44. A distância entre centros é 44/40/40 e **a divisa cai
exatamente no meio** — não há zona morta nem sobreposição ambígua. O `toque-44`
do gate de acessibilidade funciona; os 40px verticais das linhas do meio são o
preço da densidade, e ficam 🔵 porque nenhum toque cai no alvo errado.

### 🔵 8 · A 320px o rótulo mostra 46% do que precisa

Medido: 143px de 310px (46%). **Sem rolagem horizontal em nenhum viewport**
(375: 0px · 320: 0px · 1280: 0px). 320px está abaixo do menor breakpoint do
DS §1.8 — registrado, não cobrado.

---

## O que PASSA, com o número ao lado

| O que | Veredito | Evidência |
|---|---|---|
| **Contraste de texto, 6 estados × 2 temas** | ✅ **0 reprovações** | 20–26 nós por estado (23 nos estados do lote). Repouso, abortado, concluído, misto, 1-pendente, documentos |
| **"Falhou" ≠ "Assinado"** (conserto da 1ª rodada) | ✅ mantido | `Falhou` `rgb(186,26,26)` **6,46:1** claro / `rgb(255,180,171)` **10,07:1** escuro · `Assinado` 5,63 / 7,52. A **palavra** continua sendo o portador (1.4.1) |
| **Concordância do resumo** (conserto da 1ª rodada) | ✅ mantido | `1 de 4 assinados · **1 falhou** · 2 não tentados — …` |
| **Selo × checkbox** | ✅ distinguíveis | Linha assinada: **sem checkbox**, com `Badge` "Assinado 29/08 14:42" a **7,3:1**. Linha pendente: checkbox 20×20 + botão. ⚠️ E o selo **carimba data e hora** — as linhas JÁ ASSINADAS têm desempate visível; são as **pendentes**, as que custam dinheiro, que não têm |
| **Sem rolagem horizontal** | ✅ | 0px a 320, 375 e 1280 |
| **Motion / reduced motion** | ✅ | `animate-spin motion-reduce:animate-none` no spinner; corte global de duração em `theme.css:442`. `document.getAnimations()` = 0 com as transições mortas |
| **Escala e tokens do diff** | ✅ | `eb40010` não acrescenta hardcode nenhum — é string e `aria-label` |
| **1 pendente sem checkbox** (AC-4.3.12) | ✅ | 0 `[role=checkbox]` na tela; o rótulo sai a 12px (medido: `text-xs` vence a base do `Label` na folha compilada) |

---

## O que eu corrigi

**NADA.** Por ordem explícita do prompt desta rodada, este gate foi **somente
leitura**. `git status` no fim não tem um arquivo meu; `git rev-parse HEAD`
continua `437b3d6`.

---

## Entreguei

- Auditoria **375px, 320px e 1280px** da 4.3 **e** do `DocumentsPanel`, em
  **8 páginas de estado**, com a folha compilada **e a fonte Inter real** do dev
  server.
- **Contraste medido em 6 estados × 2 temas**, opacidade composta camada a
  camada: **zero reprovações de texto**.
- **Limiar de truncamento medido** para 3 tipos de documento × 8 comprimentos de
  nome — a tabela que mostra onde o desempate sobrevive e onde não.
- Instrumento **ancorado quatro vezes** (cor plantada, opacidade plantada,
  desempate plantado, `toque-44` removido) e **três erros de instrumento
  corrigidos antes de publicar número**.
- Relatório 🔴🟡🔵 com **8 achados**, cada um com número medido e conserto
  descrito.

## Decisões que tomei sozinho

- **Mantive o veredito 🔴** mesmo com o conserto mergeado. Palpite: a propriedade
  que a 1ª rodada cobrou é *"o médico consegue distinguir os dois na tela"*, não
  *"as strings são diferentes"*. Se o dono julgar que o desempate no **nome
  acessível** já basta — porque quem usa a lista sabe a ordem, ou porque nomes
  longos são raros — **isto vira 🟡 e o sprint fecha**. A decisão é dele; eu não
  posso trocar a régua no meio.
- **Recomendei a proposta A (hora na frente) e não a B.** Palpite: custa 1 linha
  e 0 pixel. Se estiver errado e o dono achar que `16:15 · Receita de…` lê mal,
  a B resolve com o texto inteiro e custa até 32px de card.
- **Classifiquei o esmaecimento a 2,05:1 como 🟡 e não 🔴.** Palpite: 1.4.3 isenta
  componente inativo, então não é reprovação de norma. Se o dono ler "o médico
  não consegue conferir o que está pagando enquanto paga" como bloqueio, sobe.
- **Não medi com leitor de tela real nem com `:focus-visible`.** Palpite: a aba
  sem foco do sistema torna essas duas medidas mentirosas aqui, e publicar
  mentira é pior que declarar buraco.

## Preciso que você faça

1. **Escolher A ou B para o 🔴 1** — hora na frente (1 linha, 0 pixel, muda a
   leitura) ou deixar quebrar em duas linhas (texto inteiro, até +32px de card).
   Ou dizer que o desempate no leitor de tela basta e aceitar o risco na tela.
2. **Decidir o esmaecimento durante o lote (🟡 2)**: o rótulo do artefato deve
   esmaecer junto com a caixa, ou continuar legível?
3. **AC-4.3.13 continua `:manual` na sua mão**: `:focus-visible` real e toque de
   dedo em aparelho. Os 375px, 320px e 1280px eu provei; foco do sistema esta
   bancada não tem.
4. **Saber que o `Pedido de exame` nunca cabe** — mesmo com nome de 8 letras. Se
   a decisão for A, isso deixa de importar; se for "aceitar o risco", vale saber
   que o pior tipo é o mais comprido.
