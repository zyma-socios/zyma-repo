# Sprint 12 · `conserta-design-ruim`

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `design-review` (Claude Code) |
| **Veredito** | 🔴 **REPROVA — 1 🔴, 6 🟡, 3 🔵. 1 correção aplicada (B272a).** O 🔴 é o editor de faixas abaixo de 345px: o campo de preço não mostra o próprio valor |
| **Escopo** | `apps/admin/app/(admin)/financeiro/custos/` + a navegação de mês de `_components/painel-financeiro.tsx` |
| **Commit** | `dev` @ `3d1e41c` |
| **Régua** | `docs/DESIGN-ADMIN.md §A7` · `docs/design-system-app.md` + `theme.css` · `padroes-ui` · WCAG 2.1 AA (medido no gate irmão) |
| **Ordem** | Rodou DEPOIS do `acessibilidade` — todo contraste citado aqui foi medido lá |
| **Relatórios anteriores** | `12-acessibilidade.md` · `9-conserta-design-ruim-rerun.md` · `9-acessibilidade.md` |

---

> ## O MÉTODO, E O QUE FICOU SEM MEDIR
>
> Mesma sonda da rodada anterior, e ela funcionou de novo: **o CSS compilado do
> próprio `apps/admin`** e **as fontes Inter reais do `next/font`**, servidos em
> `localhost:4479`, com a marcação copiada dos arquivos do commit. Medida em
> **320 / 360 / 375 / 640px** e, onde o achado exigia precisão, com varredura de
> largura de 4 em 4 px.
>
> **Melhoria em relação a agosto/13:** nenhuma classe precisou ser acrescentada à
> mão. As 35 classes do escopo foram conferidas uma a uma contra o bundle e todas
> estavam lá — inclusive `w-[calc(100vw-2rem)]`, `sm:grid-cols-3` e `sm:h-9`.
>
> **Ficou sem medir, e ninguém deve fingir o contrário:** captura de tela (o
> painel do navegador não estava sendo exibido — foi tentado e devolveu
> *"the Browser pane is not displayed, so the page is not compositing frames"*),
> teclado virtual sobre o diálogo, `dvh` real no Safari iOS, e leitor de tela.
> **Nenhum achado abaixo depende de ter visto a tela** — todos são geometria,
> `getComputedStyle` ou contraste calculado.

---

## 1. A pergunta do briefing, respondida primeiro: **a navegação de mês NÃO transbordou**

Foi este gate que mediu o transbordo anterior; a conta foi refeita com o quarto
elemento. **A barra aguenta.**

### 375px — `main px-4` → linha de 343px

| Elemento | Largura |
|---|---|
| seta "← jul." | 43,7 |
| "Agosto de 2026" | 109,4 |
| "set. →" | 45,8 |
| botão de custos (só ícone) | 44,0 |
| gaps (`gap-2` × 3) | 24 |
| **soma** | **266,9** |
| **sobra** | **+76,1** · altura da linha **44px**, **zero quebra** |

### 320px — linha de 288px → **sobra +21,1**, sem quebra. Botão ainda colado na borda direita.

### 640px — `sm:px-6` → linha de 592px, e é aqui que aperta

No `sm` os três rótulos viram nome por extenso **e** o botão ganha o rótulo
"Custos variáveis" (160px). Mês corrente = agosto:

| | |
|---|---|
| soma | **567,3** |
| sobra | **+24,7** ✅ |

**Pior caso possível de nome de mês** — janeiro, que tem "dezembro de 2025" à
esquerda e "fevereiro de 2026" à direita (24 caracteres de nome contra 21 de
agosto):

| | |
|---|---|
| soma | **592,1** |
| sobra | **−0,1** |

**O que acontece no déficit, medido:** os `<span>` dos meses **não** têm
`whitespace-nowrap`, então o rótulo quebra em duas linhas dentro do link — que
tem `min-h-11` e absorve as duas linhas de 21px sem crescer. **A linha continua
com 44px e nada transborda**; o que se degrada é o rótulo virar "dezembro de /
2025" empilhado.

**A janela é de 5px:** container ≤ 596px, ou seja **viewport de 640 a 644px**, e
só em janeiro. Acima de 645px o rótulo volta a uma linha. Nenhum aparelho comum
cai aí. **Fica registrado como 🔵 (B278) com o número, e não como defeito de
entrega** — a barra de três posições continua sendo o acerto que o sprint 9
elogiou, e o quarto elemento coube.

---

## 2. 🔴

### B269 — abaixo de 345px o campo de preço não mostra o próprio valor, e as três colunas da faixa viram uma escada de 113px

**Onde:** `custos/_components/editor-de-faixas.tsx:94-158`.

O bloco de cada faixa é `flex flex-wrap items-end gap-3 … p-3` com três colunas:
o "A partir de" (`w-28` = 112px fixos), o preço (`flex-1 min-w-0`) e o botão de
remover (40px). A aritmética é fechada: a coluna do preço recebe **o que sobrar**.

**Medido, com a largura do diálogo (`w-[calc(100vw-2rem)]`, `p-6`):**

| Viewport | Campo do preço | Interior útil (`px-3`) | "2,90" precisa de 34,3px | Rótulo |
|---|---|---|---|---|
| **320px** | **36,0** | **12,0** | **❌ não cabe** | **4 linhas** |
| **340px** | **56,0** | **32,0** | **❌ não cabe** | **4 linhas** |
| 345px | — | 34,3 | ✅ limite exato | 3 linhas |
| 360px | 76,0 | 52,0 | ✅ | 3 linhas |
| 375px | 91,0 | 67,0 | ✅ | 3 linhas |
| 440px | 156,0 | 132,0 | ✅ | 2 linhas |

**Abaixo de 345px de viewport o campo de moeda é mais estreito que o número que
ele guarda.** A 320px sobram **12px** de interior — não cabe "2,90", não cabe o
`placeholder` "0,33" (33,6px), e não cabe nenhum preço de quatro dígitos. O
`<Input>` não rola sozinho para o valor inteiro: a pessoa digita e vê um pedaço.

**E a segunda metade do achado vale em TODAS as larguras de celular.** `items-end`
alinha as três colunas pela BASE, e as colunas têm alturas muito diferentes,
porque o rótulo "Preço por documento assinado" precisa de **202,4px** numa coluna
de 91px e quebra em 3 linhas (4 a 320px). Medido a 375px, relativo ao topo do
bloco:

| Coluna | Topo | Base |
|---|---|---|
| preço | **13,0** | 170,6 |
| "A partir de" | **80,8** | 170,6 |
| botão de remover | **126,6** | 170,6 |

**Uma escada de 113,6px** (147,5px a 320px). Os dois campos de texto da MESMA
faixa ficam **32px desalinhados** na vertical (48px a 320px), e o botão de
remover flutua abaixo dos dois, alinhado a nada. Não é quebra de `flex-wrap` —
conferido: as três colunas compartilham a mesma base, é uma linha só de flex.
É o `items-end` operando sobre colunas de altura desigual.

**O agravante:** `ASSINATURA_DIGITAL` é o **único** custo com faixas
(`COBRA_POR_FAIXA`), e é justamente o que tem a unidade mais longa — *"por
documento assinado"*. O pior caso é o único caso real.

**Correção proposta** (para o dono; são três decisões, não uma classe):

1. Empilhar no celular — `flex-col sm:flex-row` no bloco da faixa — o que dá
   largura inteira aos dois campos e mata a escada de uma vez;
2. ou encurtar o rótulo para **"Preço"** e deixar a unidade só na ajuda abaixo,
   onde ela já está (*"R$ 2,90 por documento assinado"*) — o rótulo cai para
   ~48px e passa a caber numa linha;
3. e trocar `items-end` por `items-start` com os campos alinhados por uma grade,
   para os dois `<input>` ficarem na mesma altura em qualquer largura.

**Não aplicada: é layout e é copy — muda desenho de produto.**

**Dono designado:** `design-mobile` (o eixo mobile) + produto (o rótulo).

---

## 3. 🟡

### B270 — com cinco faixas o diálogo tem 1.593px e o "Salvar" fica 785px abaixo da dobra

**Onde:** o mesmo bloco, multiplicado.

Cada faixa mede **183,6px** de altura a 375px (217,5px a 320px). Medido com cinco
faixas — o cenário que o briefing pediu para exercer:

| | 375 × 812 |
|---|---|
| altura de uma faixa | 183,6 |
| editor inteiro (5 faixas + "Acrescentar") | **966,1** |
| conteúdo do diálogo | **1.593** |
| janela do diálogo (`max-h-[90dvh]`) | 729 |
| **rolagem interna** | **864px** |
| topo do rodapé ("Cancelar"/"Salvar") | y = 1.514 → **785px abaixo da dobra** |

A 320px o conteúdo vai a **1.818px** e a rolagem a **1.089px**.

São **864px de rolagem dentro de um modal** para chegar ao botão que salva —
mais de uma tela inteira. E o diálogo não tem rodapé fixo: o "Salvar" rola junto.
Some isso ao B263 do gate irmão (o erro é global e não diz qual faixa falta) e o
ciclo de correção fica: envia no rodapé → o foco vai para o alerta no topo → a
mensagem não diz qual preço → rola 864px procurando o campo vazio.

**Correção proposta:** o rodapé do diálogo vira `sticky bottom-0` com o fundo do
`DialogContent` (o primitivo já é `flex-col` com `overflow-y-auto`, então é uma
classe no `DialogFooter` do call-site); e, com o B269 resolvido, cada faixa cai
para ~100px e cinco faixas deixam de somar mil pixels.
**Não aplicada: mexe no rodapé do diálogo, que é padrão compartilhado.**

**Dono designado:** `frontend-developer`.

### B271 — `capitalize` maiúsculiza TODA palavra: a tela mostra "Desde Julho De 2026"

**Onde:** `custos/page.tsx:227` e `:267`. (A mesma classe existe em
`painel-financeiro.tsx:96, 100, 108` desde antes — ver a nota no fim do item.)

`text-transform: capitalize` do CSS maiúsculiza a inicial de **cada palavra**, não
a da frase. `nomeDoMes()` devolve `"julho de 2026"` do `Intl`. Resultado:

| Onde | Código | Renderiza |
|---|---|---|
| histórico (`:267`) | `capitalize` sobre `desde {nomeDoMes(…)}` | **"Desde Julho De 2026"** |
| faixa vigente (`:227`) | `<strong className="capitalize">` | **"Julho De 2026"** |
| card do topo (`:87`) | sem `capitalize` | "Consulta com IA em agosto de 2026" ✅ |

**Medido, não deduzido.** O elemento real do histórico na sonda tem **143,39px**;
o mesmo elemento com o texto literal "Desde Julho De 2026" e `text-transform:none`
tem **143,39px**; com "desde julho de 2026", **135,73px**. Bate no primeiro.

Três tratamentos diferentes do mesmo nome de mês na mesma página, e dois deles
produzem português errado. No histórico é pior porque o `capitalize` pega a
preposição da frase inteira, não só o mês.

**Correção proposta:** `first-letter:uppercase` onde a frase começa com o mês, ou
— melhor — capitalizar na origem, no `nomeDoMes()`, e apagar a classe dos três
lugares. **Não aplicada: é decisão de copy e alcança a tela vizinha do
Financeiro, que está fora do escopo deste gate.**

**Dono designado:** produto (copy) + `frontend-developer`.

### B272 — alvos de toque: dois de seis abaixo do piso de 44px do projeto · **um corrigido**

Medidos os seis alvos da superfície nova, a 375px. **Todos passam a SC 2.5.8
(24px) da norma externa** — o que segue é o piso do PROJETO, estabelecido no B153
("os oito alvos estão hoje ≥44px").

| Alvo | Largura × altura | 44px? |
|---|---|---|
| **entrada dos custos** (ícone só) | **40 × 44** → **44 × 44** | ✅ **corrigido** |
| **remover faixa** (ícone só) | **40 × 44** | ❌ **aberto** |
| seta "mês anterior" | 43,7 × 44 | ⚠️ −0,3px |
| seta "mês seguinte" | 45,8 × 44 | ✅ |
| "Definir" | 103,4 × 44 | ✅ |
| "Acrescentar faixa" | 153,4 × 44 | ✅ |

**A causa é a mesma nos dois primeiros:** `size="sm"` dá `px-3`, e com um filho
que é só o ícone de 16px a largura fecha em 12 + 16 + 12 = **40px**. Quem escreveu
cuidou da altura (`h-11`) e não do outro eixo — e alvo só de ícone é exatamente
onde o piso existe para valer, porque não há texto ao lado para perdoar a mira.

**B272a — aplicado:** `w-11 sm:w-auto` no botão de custos
(`painel-financeiro.tsx:134`). Verificado na sonda: **40 → 44px**, a linha continua
com 44px de altura, sem quebra, e o botão segue colado na borda direita (76,1px
de folga na linha, então alargar 4px não empurra nada). Só classes.

**B272b — NÃO aplicado:** o botão de remover faixa. Alargá-lo para 44px **rouba
4px da coluna do preço**, que o B269 já mostra estar abaixo do mínimo utilizável.
Os dois têm de ser resolvidos na mesma passada, senão o conserto de um piora o
outro. **Vai junto do B269, para o mesmo dono.**

A seta de −0,3px fica registrada e **não** vira conserto: a largura dela vem do
texto ("jul."), e fixá-la exigiria largura mínima que muda o ritmo da barra.

### B273 — "Diferença" mostra um percentual com sinal e não diz o sinal de quê

**Onde:** `page.tsx:124-132` e `packages/contracts/src/company-cost.ts:264-270`.

A conta é `(medido − estimado) / estimado × 100`. Então **"+18%" significa que o
custo real está 18% ACIMA da estimativa** — a notícia ruim. A tela imprime
`+18%` em `text-h3 tabular-nums text-text`, **sem palavra, sem cor e sem nota**.

A nota explicativa do card existe, mas explica só o *medido* ("a recarga do mês
dividida pelas consultas do mês"). A "Diferença" — que é o número que o sprint
inteiro existe para produzir — sai sem direção.

**E o painel irmão faz o oposto, na mesma pasta:** o `RelatorioCard` do Financeiro
resolve exatamente isto com as palavras **"sobrou"/"faltou"**, e o gate de
acessibilidade do sprint 9 registrou essa escolha como o motivo de a tela passar
no SC 1.4.1. Aqui a mesma equipe escreveu um percentual com sinal cru.

Não é reprovação 1.4.1 — não há cor nenhuma para perder, então não é canal único.
É informação que a tela não dá: quem lê "+18%" tem 50% de chance de entender ao
contrário.

**Correção proposta:** a palavra junto do número — *"18% acima do estimado"* /
*"7% abaixo"* —, e considerar o mesmo par de tokens do resultado do DRE
(`text-danger` para acima, `text-primary` para abaixo), que já foi medido e passa.
**Não aplicada: é copy e é regra de leitura de produto.**

**Dono designado:** produto (copy).

### B274 — uma regra FUTURA aparece sob o título "Histórico", sem nada dizendo que ainda não vale

**Onde:** `page.tsx:261-285` + `apps/admin/lib/business-data-access.ts:3357`.

`readRegrasDeCusto()` faz `findMany` **sem filtro de período** e devolve todas as
regras da chave, `validFrom desc`. A tela joga a lista inteira num bloco
intitulado **"Histórico"**. O selo "vigente" só marca a que vale no mês aberto.

Consequência: o diálogo convida explicitamente a criar regra para o mês seguinte
(*"Já existe regra neste mês? Escolha o mês seguinte"*), e assim que alguém aceita
o convite, a regra futura passa a aparecer **no topo de uma lista chamada
"Histórico", sem selo nenhum** — indistinguível de uma regra antiga, olhando de
agosto para uma regra de outubro.

**Correção proposta:** um selo `neutral` "a partir de outubro" nas regras com
`validFrom > periodo`, ou separar em dois blocos ("Programado" / "Histórico").
**Não aplicada: cria vocabulário novo de produto.**

**Dono designado:** `frontend-developer` + produto.

### B275 — o aviso que o código chama de obrigatório é o bloco menos visível do card

**Onde:** `page.tsx:212-221`.

O docblock acima dele é categórico: *"A TELA É OBRIGADA A DIZER QUANDO O NÚMERO
VEM DA VARIÁVEL DE AMBIENTE […] um número sem origem visível é indistinguível de
um número configurado"*. O tratamento escolhido foi `<Alert>` na variante
**`default`**, que é `bg-surface-2` + `border-border`.

Medido, dentro de um `Card` que é `bg-surface`:

| | claro | escuro |
|---|---|---|
| fundo do alerta × card | **1,10:1** | **1,14:1** |
| borda do alerta × card | **1,18:1** | **1,32:1** |

Ou seja: a caixa **não tem forma**. O texto passa de sobra (15,49:1 / 12,13:1 —
medido no gate irmão), então não há falha WCAG; o que há é um aviso desenhado como
parágrafo, no card mais denso da tela, ocupando 139,8px a 375px sem nenhum sinal
de que é um aviso. É a mesma classe do **B159** e do **B53**: pílula/caixa sem
forma é ritmo visual quebrado, e é pior de diagnosticar por não acusar em
ferramenta nenhuma.

E a variante existe: `warning` usa `color-mix` de `--warning` com a superfície, e
o `--warning-strong` foi calibrado exatamente para texto sobre ela.

**Correção proposta:** `variant="warning"` (ou uma variante nova de aviso de
transição), conferindo o par texto × fundo antes de subir.
**Não aplicada: é escolha de tratamento visual e de peso semântico — o dono
decide se "ainda vem do `.env`" é aviso ou nota.**

**Dono designado:** `design` / `packages/ui`.

---

## 4. 🔵

### B276 — `text-overline` sem `uppercase` e com `--muted`: dois vocabulários para o mesmo rótulo

Medido no DOM: os rótulos "Estimado / Medido / Diferença" e o "Histórico" saem
com `text-transform: none` e cor `rgb(91,107,99)` (`--muted`). O `KpiCard` do
sprint 5 — o componente que o **B150** obrigou esta área a adotar justamente para
haver **um** vocabulário — escreve o rótulo como `text-overline uppercase
text-text-2` (`kpi-card.tsx:99`).

Então a mesma tipografia de rótulo aparece em duas gramáticas na mesma sessão do
usuário: caixa alta e `text-2` na faixa de KPIs do Financeiro, caixa normal e
`muted` um clique adiante. `text-overline` já carrega `letter-spacing: 0.08em` e
peso 600 — tracking de caixa alta aplicado a caixa baixa, que é o uso para o qual
ele não foi desenhado.

**Correção:** `uppercase` e `text-text-2` nos quatro rótulos, igualando ao
`KpiCard`. Não aplicada por ser mudança de aparência com dono de design system.

### B277 — "Voltar ao Financeiro" reintroduz a linha solta que o dono acabou de mandar tirar

**Onde:** `page.tsx:66-72`.

O commit `fe4cca2` existe porque o dono apontou que a entrada dos custos era
*"link solto ocupando uma faixa inteira da página — espaço vertical demais"*. A
correção foi certa e está medida acima. Mas a tela de destino abre com
exatamente a mesma construção na direção contrária: um `<Link>` com `min-h-11
self-start` sozinho numa linha, logo abaixo de um `PageHeader` cujo **breadcrumb
já tem "Financeiro" ligado a `/financeiro`**.

São dois links para o mesmo destino a menos de 60px um do outro, e o de baixo
custa uma faixa inteira de altura numa página que o mesmo dono já chamou de densa.

**Correção proposta:** apagar o link e confiar no breadcrumb (que é o padrão das
outras sub-rotas do painel), ou trocá-lo por um ícone de voltar dentro do
`PageHeader`. Não aplicada: é decisão de navegação.

### B278 — dois acabamentos medidos

1. **A janela de 5px da navegação de mês** — viewport de **640 a 644px**, e só no
   mês de janeiro, o rótulo do mês vizinho quebra em duas linhas dentro do link
   (a linha não cresce; `min-h-11` absorve). Números no §1. `whitespace-nowrap`
   nos dois `<span>` do `sm` fecharia, ao custo de o rótulo poder encostar no mês
   central. Registrado com a medida; **não** é defeito de entrega.
2. **`<input type="month">` não existe em Safari iOS nem em Firefox** —
   `custo-dialog.tsx:173-180`. Nesses navegadores o campo cai para texto livre, e
   o formulário é `noValidate`: a pessoa digita o que quiser e só a action recusa.
   A ajuda do campo (*"Escolha o mês seguinte"*) pressupõe um seletor que ali não
   existe. O `SalvarCustoSchema` protege o dado; o que falta é a tela funcionar
   sem o widget nativo. Fora do escopo de acabamento — vai para o dono do campo.

---

## 5. O que passou, e vale registrar

- **A navegação de mês com o quarto elemento coube** — em 320, 375 e 640px, com
  os números no §1. Foi a suspeita principal do briefing e ela não se confirmou:
  o botão é curto no celular de propósito, `ml-auto` o cola na borda (onde o
  polegar alcança) e sobram 76,1px a 375px.
- **Os padrões que os gates anteriores fecharam, e continuam fechados aqui:**
  "Cancelar" no rodapé (B156) ✅ · envio não nasce inerte (B164) ✅ ·
  `loading` em vez de `disabled` no botão de envio (B161) ✅ · `ml-auto text-right`
  na coluna de dinheiro (B152/B202) ✅ — **as faixas vigentes e o histórico usam
  `min-w-0` no rótulo e `ml-auto text-right` no valor, que é a receita exata do
  B202** · `tabular-nums` em todo número ✅.
- **O contraste não reprova em lugar nenhum** — 16 pares, dois temas, medidos do
  DOM renderizado. Tabelas completas em `12-acessibilidade.md §1`.
- **Nenhuma cor crua, nenhum espaçamento cru** nos três arquivos novos. O único
  valor arbitrário é `max-h-[90dvh]` no `DialogContent` do call-site — que é o
  **B209.1**, ainda aberto e ainda redundante com a base do primitivo.
- **As duas ausências do card do topo são distinguidas de propósito, e isso é
  acerto** — "Sem recarga neste mês — o crédito usado foi comprado antes" ≠ "Sem
  consulta neste mês" ≠ "Precisa dos dois lados". Nenhuma delas é R$ 0,00, e o
  docblock explica por quê. É o oposto do traço mudo, e as três frases passam de
  contraste a 12px (5,63:1 / 7,52:1).
- **O card não fica vazio com uma regra só** (pergunta do briefing): com
  `historico.length === 1` o bloco "Histórico" some, e sobram o cabeçalho, a
  linha "Vigente em … valendo desde …" e a tabela de faixas. O único caso de card
  quase vazio é `vemDaEnv` **sem** regra nenhuma — aí sobra só o aviso, o que é
  coerente com o estado.
- **O "até" derivado é a decisão de desenho mais forte do sprint** — tirar o
  campo em vez de validar o par fecha buraco e sobreposição por construção. O
  problema dele é de anúncio, não de conceito (B265, no gate irmão).

---

## 6. Achados, resumidos para o dono decidir

| ID | Sev | Uma linha | Dono |
|---|---|---|---|
| **B269** | 🔴 | Campo de preço com 12px de interior abaixo de 345px; escada de 113,6px entre as três colunas da faixa | `design-mobile` + produto |
| **B270** | 🟡 | 5 faixas = diálogo de 1.593px, 864px de rolagem, "Salvar" 785px abaixo da dobra | `frontend-developer` |
| **B271** | 🟡 | `capitalize` maiúsculiza toda palavra: "Desde Julho De 2026" | produto (copy) |
| **B272a** | 🟡 | Entrada dos custos com 40px de largura | ✅ **corrigido** |
| **B272b** | 🟡 | Botão de remover faixa com 40px — resolver junto do B269 | `design-mobile` |
| **B273** | 🟡 | "Diferença" imprime "+18%" sem dizer acima/abaixo do quê | produto (copy) |
| **B274** | 🟡 | Regra futura listada sob o título "Histórico", sem marcação | `frontend-developer` + produto |
| **B275** | 🟡 | O aviso da env tem fundo a 1,10:1 do card — caixa sem forma | `design` / `packages/ui` |
| **B276** | 🔵 | `text-overline` sem `uppercase` e com `--muted` diverge do `KpiCard` | `design` |
| **B277** | 🔵 | "Voltar ao Financeiro" duplica o breadcrumb e reintroduz a linha solta | `frontend-developer` |
| **B278** | 🔵 | Janela de 5px na navegação (640–644px, janeiro) · `type="month"` sem Safari iOS/Firefox | `frontend-developer` |

**Reintroduções confirmadas nesta tela** (o briefing pediu para caçar): o
`disabled={isPending}` do **B166/B204** e o `required` só de um lado do **B162**
voltaram — os dois estão no `12-acessibilidade.md` (B262 e B261), porque são
acessibilidade objetiva. Do lado do design, **nada que os gates 9 fecharam
voltou**: a coluna de dinheiro, o "Cancelar" e o `loading` estão todos mantidos.

**Ainda abertos das rodadas anteriores, não reavaliados aqui:** B200 (título sobre
o botão entre 640 e 668px), B201, B203, B204, B205, B206, B207, B208, B209, B158,
B159, B160, B170.

---

## 7. Correções aplicadas nesta rodada

| ID | Arquivo | Mudança |
|---|---|---|
| **B272a** | `_components/painel-financeiro.tsx` | `w-11 sm:w-auto` no botão de custos — 40 → **44px** de largura no celular, devolvendo o alvo ao piso do projeto. Verificado na sonda: linha ainda com 44px de altura, sem quebra, botão ainda na borda. Só classes |
| **B261** | `custos/_components/editor-de-faixas.tsx` | `required` nos dois campos — detalhada no `12-acessibilidade.md §3` |

Nada mais foi tocado. Os outros nove achados **mudam layout, componente
compartilhado ou copy**, e o portão da skill manda emitir e não aplicar.

`tsc --noEmit` limpo · `lint` limpo · **884/884** testes do admin verdes.

---

## 8. Como reproduzir as medidas

A sonda está em `…/scratchpad/probe12/`: `index.html` com a marcação dos três
arquivos do commit, `app.css` copiado de
`apps/admin/.next/dev/static/chunks/[root-of-the-server]__032a419._.css`, as Inter
de `apps/admin/.next/dev/static/media/`, servida por `node serve.js` em
`localhost:4479`. Medida com `getBoundingClientRect`, `Range` sobre os nós de
texto e `getComputedStyle`, em 320 / 340 / 360 / 375 / 390 / 440 / 640px.

As sondas de DOM (nome acessível, `describedby`, foco) estão em
`apps/admin/test/custos-gate-a11y.test.tsx` — 12/12.
