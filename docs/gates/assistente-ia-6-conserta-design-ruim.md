# Gate `conserta-design-ruim` — Sprint 6 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado. Alvo: o `<AskAboutButton>` nos quatro
> lugares onde ele entra, com foco no **`AC-6.1.5`** — *"o botão é ícone com
> rótulo acessível, dentro do cabeçalho do cartão, e não acrescenta linha.
> **Medido a 375px**"*.
> ⛔ Prefixo `assistente-ia-6-` obrigatório.

## Veredito

🟢 **PASSA** — **2 achados 🔴 encontrados e CORRIGIDOS**, os dois pela MEDIÇÃO e
nenhum pela leitura do código. Contraste 🟢 em ambos os temas.

☠️ **OS DOIS ACHADOS ERAM REPROVAÇÕES DO `AC-6.1.5`.** A implementação que
chegou a este gate acrescentava linha em **dois** dos quatro lugares, e os
comentários que eu mesmo tinha escrito no código **afirmavam o contrário**. É a
diferença entre medir e estimar, e o critério exige a primeira exatamente por
isso.

## Como a medição foi feita (e o que ela não é)

⚠️ **A página autenticada não renderiza neste ambiente** — a área `(app)` tem
`loading.tsx` e a sessão não existe aqui. A saída foi a bancada que esta base já
usa: **dev server de pé, folha de estilo COMPILADA carregada, e a marcação real
dos componentes injetada e medida por `getBoundingClientRect()`** no viewport de
**375×812**.

⚠️ **Limite declarado da bancada, e ele mordeu**: só existem na folha compilada
as classes que o app **já usa**. Duas variantes candidatas (`!absolute`,
`size-6`) não existiam lá e mediram errado na primeira tentativa; foram refeitas
com estilo inline. Quem repetir esta medição precisa saber disso.

⛔ **Não há print neste relatório**: o painel do navegador não estava visível na
sessão, e a captura falha nesse estado. As medições numéricas abaixo são a
evidência — e para *"não acrescenta linha"* elas provam mais que uma imagem.

## ☠️ Achado 🔴-1 — no cartão do financeiro o botão acrescentava UMA LINHA

**Onde**: `apps/web/components/dashboard/metric-card.tsx`, no cartão
"Recebido no período" (`finance-tabs.tsx`), dentro do `MetricGrid columns={5}`
— que a 375px é `grid-cols-2`, ou seja **165,5px de cartão**.

**Medido**:

| conteúdo do cabeçalho | linhas do rótulo | cabeçalho |
|---|---|---|
| rótulo + hint (antes do sprint) | **2** | 42px |
| rótulo + hint + **ação** (o que chegou ao gate) | **3** ⛔ | 63px |

O rótulo caía de 115,5px para **84,1px** de largura e quebrava numa terceira
linha. O número descia 21px.

☠️ **E o teste que eu tinha escrito para o `AC-6.1.5` passava.** Ele afirmava
que o botão ocupa a mesma caixa de 32px do ícone decorativo — verdade, e
irrelevante aqui: **o cartão do financeiro não tem ícone**, então o botão era
adição líquida. O teste media a relação certa no cartão errado.

**Duas saídas medidas e RECUSADAS:**

- **botão `absolute` no canto**: devolve as 2 linhas, mas fica **por cima do
  rótulo** — sobreposição confirmada por `getClientRects()`, não estimada.
  Trocaria um defeito por um pior.
- **apagar o `InfoHint`**: devolve as 2 linhas e perde a ajuda contextual que o
  Épico 16 pôs ali de propósito ("métrica com definição implícita não é
  auto-evidente").

**Correção aplicada** — quando o cartão tem `acao` **e** `hint`, o hint desce
para a linha do NÚMERO:

| | cabeçalho | linhas | cartão | topo do número |
|---|---|---|---|---|
| antes do sprint | 42px | 2 | 164px | 75px |
| depois da correção | 42px | 2 | 164px | 75px |

**Todas as dimensões idênticas** (`identico: true` na medição). Nada é perdido:
os dois affordances continuam na tela.

⚠️ **A regra mora no `MetricCard`, não em cada chamada** — a alternativa é cada
tela decidir por conta e três decidirem errado. **Mutação**: devolver o hint
incondicionalmente ao rótulo → vermelho; duplicá-lo no número → vermelho.

## ☠️ Achado 🔴-2 — em `/pacientes` o botão empurrava a fileira inteira

**Onde**: `patients-page-client.tsx`, no `actions` do `PageHeader`.

O bloco é `grid w-full grid-cols-2 … sm:flex`. Eu tinha posto o ícone **dentro**
dele — **três** filhos numa grade de **duas** colunas.

**Medido a 375px**:

| | altura da fileira |
|---|---|
| sem o botão | **48px** |
| com o botão dentro da grade | **104px** ⛔ |

O terceiro filho empurrava os dois botões grandes para uma segunda fileira: +56px,
uma linha nova inteira.

☠️ **O comentário que eu tinha escrito ali dizia** *"o ícone acompanha a linha…
nenhuma linha nova nos dois casos"* — **afirmação falsa sobre uma medição que
não tinha sido feita**. É a mesma classe da 1ª rodada do sprint 5, e por isso
está registrada no código, não só aqui.

**Correção**: o ícone virou **irmão** da grade, não filho. A grade volta a ter
dois filhos.

**Medido de novo**: **48px**, igual à referência, e sem transbordo horizontal.

## Os outros dois lugares — 🟢 sem achado

| lugar | sem o botão | com o botão | veredito |
|---|---|---|---|
| **agenda**, faixa 1 (`agenda-client.tsx`) | 40px | **40px** | 🟢 a fileira já era `flex` com duas ações |
| **painel**, cabeçalho da faixa de KPIs | — (não existia) | **32px**, `h2` em 1 linha | 🟢 ver a ressalva |

⚠️ **A ressalva do painel, dita**: aquele cabeçalho é **novo neste sprint** —
a faixa de KPIs não tinha nenhum. Ele acrescenta 32px + 12px de margem **à
PÁGINA**, não a um cartão. O `AC-6.1.5` mede o cartão, e os oito continuam com a
mesma altura. **É um desvio declarado do `page_structure`**, já registrado em
`gaps_conhecidos` da SPEC, e o motivo está lá: a `dashboard.kpis` é sobre a
faixa inteira e o primeiro cartão dela é um `<Link>` (botão dentro de link é
aninhamento interativo inválido).

## Passo 2 — Contraste (calculado, não estimado)

Todos com `scripts/contrast_check.py`. **Ícone é componente de UI: mínimo 3:1.**

| par | claro | escuro | mínimo | |
|---|---|---|---|---|
| ícone em repouso (`--muted` × `--surface`) | **5,63:1** | **7,52:1** | 3:1 | 🟢 |
| ícone em repouso sobre `--surface-2` | **5,11:1** | — | 3:1 | 🟢 |
| ícone no hover (`--on-sec-container` × `--sec-container`) | **7,30:1** | **7,21:1** | 3:1 | 🟢 AAA |
| **anel de foco** (`--ring` composto sobre `--surface`) | **3,93:1** | **4,00:1** | 3:1 | 🟢 |

⚠️ **O anel é `rgba()` e foi COMPOSTO à mão sobre cada superfície antes de
medir** — medir a cor com alfa direto daria um número que a tela não mostra.

☠️ **E eu errei este par na primeira passada**: usei o `--ring` do tema CLARO
contra o fundo ESCURO e cheguei a 1,96:1, que teria virado um 🔴 falso. O token
**é** redefinido no escuro (`theme.css:190`). Fica registrado porque é a
armadilha que a memória desta base já nomeia: **converter e conferir o token do
tema certo antes de calcular**.

**Não medido**: o quadrado de hover contra o fundo do cartão dá 1,33:1 (claro) e
1,84:1 (escuro). ⛔ **Isso NÃO é reprovação**: o hover não é o que identifica o
componente — o ícone está sempre visível a 5,63:1 —, e hover não existe no
toque. Quem carrega o estado para teclado é o anel de foco, medido acima.

## Passo 1 — mobile, o resto da varredura

- **Alvo de toque**: caixa de **32×32** com `::after` de `-6px` por lado →
  **44×44 CSS px** efetivos. Confirmado em runtime (`getComputedStyle(btn,
  '::after').top === '-6px'`), não lido da string de classe. Acima do piso legal
  de 24×24 (SC 2.5.8) e no valor da convergência Apple/Google.
- **Scroll horizontal**: ausente nas quatro medições.
- **Interação exclusiva de hover**: não há. O botão é um `<button>` com rótulo;
  o hover só muda cor.
- **Transições**: `transition-colors` apenas — cor, sem animar geometria. Nada
  de jank.
- **Densidade**: o botão não acrescenta ideia nova à dobra; ele ocupa espaço que
  já existia (o slot do ícone) em três dos quatro lugares.

## Passo 3 e 4 — espaçamento e branding

- **Escala**: `size-8` (32px), `gap-2` (8px), `-inset-1.5` (6px), `mb-3` (12px),
  `rounded-md`. Tudo na escala de 4 do projeto. Nenhum valor solto.
- **Cores**: só tokens (`--muted`, `--sec-container`, `--on-sec-container`,
  `--ring`). Nenhum hex cru.
- **Consistência**: o `size-8` do botão é o mesmo do slot de ícone do
  `MetricCard`; o anel de foco é o mesmo de todo elemento focável do app; o
  ícone é `Sparkles` do `lucide-react`, o mesmo do FAB — a assistente tem um
  glifo só, e é isso que faz o botão do cartão e o painel parecerem a mesma
  coisa.

## O que este gate NÃO fez

- ⛔ **Não conferiu no APARELHO.** A medição é do motor do Chromium a 375px, com
  a folha compilada — não é um iPhone na mão. `env(safe-area-inset-*)` não entra
  em nenhum dos quatro lugares (nenhum é fixo), então a diferença esperada é
  nula, mas isso é raciocínio e não medição.
- ⛔ **Não auditou as telas inteiras** — o escopo é o que o sprint acrescenta.
- ⛔ **Sem print.** Ver a ressalva no topo.

---

# 2ª rodada — 23/08/2026, depois da reprovação do `evaluator`

## Por que houve uma segunda rodada

☠️ **A 1ª rodada mediu UMA largura, e foi exatamente isso que deixou o defeito
passar.** O `evaluator` refez a medição em outras larguras e achou: a **360px**
— a largura de Android mais comum — o cartão do financeiro volta a **3 linhas**,
cabeçalho **63px**, os mesmos números do defeito 🔴-1 que esta rodada tinha
consertado a 375px. A margem lá era de ~7px de cartão, e 360 cai do lado errado
dela.

⚠️ **Ele também confirmou que a medição de 375px estava honesta**: refez a
bancada com o HTML que o React realmente produz (em vez da marcação injetada à
mão) e os números reproduziram **ao pixel** — 165,5px de cartão, cabeçalho 42px,
2 linhas, número em 75px. O problema não era a bancada. Era a **régua de uma
largura só**.

**Decisão do dono (23/08/2026)**: o `AC-6.1.5` foi **emendado para 360px**, e o
caso alternativo agora exige medição em **seis** larguras.

## A medição, agora em seis larguras

Cartão "Recebido no período", `MetricGrid columns={5}` (= `grid-cols-2` no
celular). **Linhas do rótulo**:

| viewport | cartão | sem botão | `p-6` (1ª rodada) | **`px-4` (correção)** |
|---|---|---|---|---|
| 320px | 138,0px | 2 | 3 ⛔ | **3** ⛔ declarado |
| 344px | 150,0px | 2 | 3 ⛔ | **2** ✅ |
| **360px** | **158,0px** | **2** | **3** ⛔ | **2** ✅ |
| 375px | 165,5px | 2 | 2 ✅ | **2** ✅ |
| 390px | 173,0px | 2 | 2 ✅ | **2** ✅ |
| 412px | 184,0px | 2 | 2 ✅ | **2** ✅ |

**Correção**: com `acao`, o respiro lateral do `MetricCard` cai de 24px para
16px **no celular** (`px-4 sm:px-6`). Do `sm` para cima nada muda, e **cartão sem
botão não muda em largura nenhuma** — as outras telas que usam `MetricCard` não
foram tocadas.

⚠️ **Confirmado em runtime que a classe compilou**: `paddingLeft === "16px"` lido
do elemento renderizado, não deduzido da string de classe. Este é justamente o
limite da bancada que a 1ª rodada declarou, e desta vez ele foi **checado** em
vez de assumido.

## ⛔ 320px fica de fora, e está DECLARADO

Medido: só `px-3` (12px) devolve as 2 linhas a 320px. **Não foi aplicado** — 12px
de respiro lateral num cartão é apertado demais para pagar por um viewport
**abaixo da régua que o dono fixou**. 320px é o iPhone SE de 1ª/2ª geração.
Quem quiser cobri-lo mexe no `metric-card.tsx` sabendo o preço; o número está no
comentário de lá.

## ⛔ Uma variante foi medida e RECUSADA

**Botão flutuante** (`float: right` dentro do rótulo, para o texto correr por
baixo dele a partir da 2ª linha): parece a solução clássica e é **pior**. A
primeira linha fica estreita demais e o rótulo vai a **3,52 linhas a 320px** e
**3 a 344px** — pior que a própria implementação que ela vinha substituir.

## Veredito da 2ª rodada

🟢 **PASSA na régua de 360px**, com 320px declarado fora. A correção é guardada
por dois casos em `metric-card.test.tsx` (as duas metades: `px-4` existe **e**
`sm:px-6` existe, senão o desktop encolheria junto).
