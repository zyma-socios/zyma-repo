# Gate `acessibilidade` — Sprint 3 da `SPEC-ICP-CERTILLION`

> Rodado em **26/08/2026, das 17:37 às 17:58 (-03)**, modo **full**, passada
> completa (WCAG 2.1 AA). Branch `dev`. Executado pelo `design-review`.
> Norma: **ISO-A11Y v1.0**. Superfície: **pública e anônima** — é a única tela
> do produto que fala com quem não é cliente.
>
> ⛔ **O veredito NÃO vale contra um commit**: o sprint 3 inteiro está
> **fora de commit** (`HEAD` = `45a538a`, que só traz o *prompt* do sprint).
> Vale contra a **árvore de trabalho**, e os três arquivos ficam identificados
> por hash para que a próxima sessão consiga dizer se mediu o mesmo objeto:
>
> | arquivo | md5 no FIM do gate (17:58) |
> |---|---|
> | `app/(public)/verificar/[protocolo]/page.tsx` | `e75616090ea4a0f017e0196e5e304d4c` |
> | `app/(public)/verificar/not-found.tsx` | `d1a202bbb19a333b5c969cfc6cfe3662` |
> | `app/(public)/error.tsx` | `d008ca48e0b4fa1f86e0b0298fc4fb5c` |
>
> `git status` no **início** (17:39) e no **fim** (17:58): mesmos 9 modificados
> e mesmos não-rastreados, **menos** os artefatos de bancada dos dois gates
> (todos apagados) e **mais** o relatório do `conserta-design-ruim`.

## 🔴 O OUTRO GATE REESCREVEU OS TRÊS ARQUIVOS NO MEIO DA MINHA MEDIÇÃO

Isto vem antes do veredito porque muda o que os números abaixo significam.

| hora | o que aconteceu |
|---|---|
| 17:39 | hash inicial dos 3 arquivos gravado · começo das medições |
| 17:39–17:53 | axe, contraste, estrutura, teclado, zoom, 375/320px |
| **17:53** | **hash dos 3 arquivos DIFERENTE** — o `conserta-design-ruim` escreveu na mesma árvore |
| 17:53 | reli os 3 arquivos e **comparei a mudança** antes de continuar |
| 17:54–17:56 | meus 3 consertos, aplicados **por cima** dos deles |
| 17:56–17:58 | **varredura final refeita inteira**, nos 5 estados × 2 temas |

**O que eles mudaram**: `self-start` na `className` do `ZymaLogo`, nos três
arquivos, com o comentário da medição de geometria ao lado. **Nada mais** —
nenhuma marcação, nenhum ARIA, nenhum texto, nenhum token de cor.

**Consequência para este relatório**: as medições de 17:39–17:53 continuam
válidas (nenhum achado meu dependia da caixa do SVG), mas **eu não me apoiei
nisso** — a tabela de veredito da seção "O que foi medido" é a da **varredura
final**, feita depois dos dois conjuntos de mudanças. ⛔ **Não desfiz nada
deles**, e o script de bancada deles (`sonda-design-icp3.mts`) foi apagado por
eles, não por mim.

⚠️ **E o navegador também é árvore compartilhada.** Às 17:44 eu estava medindo
o Badge e o resultado voltou com `url: .../sonda-design-icp3-valido` — a outra
sessão tinha navegado a mesma aba embaixo de mim. **A medição do Badge daquele
momento foi descartada** e tudo passou a rodar em abas próprias (`tab-1`,
`tab-2`, `tab-3`, todas fechadas ao fim). Registro porque a regra do
`AGENTS.md` fala em árvore de arquivo e este é o **mesmo mecanismo numa
superfície que a regra não nomeia**.

## Veredito

🟢 **PASSA**, com **1 🔴 CORRIGIDO**, **1 🟡 CORRIGIDO**, **1 🟡 reportado com
dono** e **4 🔵** — e três coisas que este ambiente **não consegue** provar,
nomeadas no fim.

- 🔴 **1 corrigido** — os **dois estados de falha** (404 e erro) serviam a
  página com o título **"Zyma | Menos tela, mais paciente"**. WCAG **2.4.2,
  nível A**.
- 🟡 **1 corrigido** — `<header>` dentro de `<main>` expõe um marco **`banner`
  aninhado** na árvore real do Chrome, e **o axe não vê isso**.
- 🟡 **1 reportado** — "Tentar novamente" **perde o foco para o `<body>`** e não
  anuncia nada quando a tentativa falha de novo. Dono: `frontend-developer`.
- 🔵 **4 reportados** — o `digest` lido como número · o `—` sozinho no `dd` ·
  Badge sem ícone · caixa alta em "MODO DE TESTE".

**AC-3.3.6 ("375px verificado e passada de acessibilidade")**: a metade de
acessibilidade está **provada aqui**, com as exceções nomeadas na última seção;
a metade de 375px está em `icp-certillion-3-conserta-design-ruim.md`.

## Em que ambiente cada coisa rodou — e por que é a primeira seção técnica

☠️ *"O axe em jsdom dá ZERO sobre defeito montado"* (**B401/B63**). Então:

| ambiente | o que rodou nele | força |
|---|---|---|
| **Chrome real, página SERVIDA pelo dev server** | tudo deste relatório | a mais forte disponível aqui |
| **`curl` no HTML servido** | títulos, `robots`, status HTTP | é o que o leitor de tela recebe **antes** do JS |
| **jsdom** | **nada** | — |

**Como a rota foi exercitada**: 4 documentos semeados no banco de dev com
prefixo `sonda-a11y-icp3-`, escritos **só com o papel `zyma_app`** via
`withTenant`, cobrindo os três estados de `situacaoDaVerificacao` mais o ramo do
médico ausente. Mais uma rota temporária de segmento estático
(`verificar/sonda-a11y-icp3-boom`) que lançava exceção de propósito — é a única
forma de montar o `error.tsx` de verdade, porque `not-found.tsx` cobre
`notFound()` e **não** cobre exceção.

**Limpeza, conferida — e conferida do jeito que este projeto exige.** ☠️ *"Papel
errado numa tabela com RLS não dá 403, dá ZERO"*: um `count` que volta 0 não
distingue "apaguei" de "não estou enxergando". Por isso a conferência tem um
**controle que EXIGE conteúdo**:

```
antes  : 0 <- esperado 0
com 1  : 1 <- esperado 1 (PROVA que o contador discrimina)
apagou : 1 | depois: 0 | pela rota publica: null
OK: LIMPEZA CONFIRMADA (o zero nao e artefato de RLS)
```

E a conferência final pela ponta de fora, que é a que o farmacêutico veria:

```
sonda-a11y-icp3-boom          -> 404
sonda-a11y-icp3-valido        -> 404
sonda-a11y-icp3-semvalidade   -> 404
sonda-a11y-icp3-semassinatura -> 404
sonda-a11y-icp3-medicoausente -> 404
```

Artefatos apagados: a rota temporária, `packages/db/scripts/sonda-a11y-*.mts`,
e os dois `.js` de bancada que estavam em `apps/web/public/brand/` (**`brand/` é
o único prefixo que o `proxy.ts` deixa passar sem sessão** — foi por isso que
eles moraram lá). `find` por `sonda-a11y` no fim: só sobra cache do
`.next/dev`, que é ignorado pelo git e morre no próximo build.

---

## O que foi MEDIDO

### axe-core 4.12.1 — Chrome real, `wcag2a+2aa+21a+21aa+22aa` **+ best-practice**

Varredura final (17:56–17:58), **depois** dos dois conjuntos de correção:

| estado | tema claro | tema escuro | regras aprovadas |
|---|---|---|---|
| sucesso (`valido`) | **0 violações** | **0 violações** | 32 |
| **sem validade** (mock) | **0 violações** | **0 violações** | 32 |
| sem assinatura | **0 violações** | **0 violações** | 32 |
| **404** (`not-found.tsx`) | **0 violações** | **0 violações** | 30 |
| **erro** (`error.tsx`) | **0 violações** | **0 violações** | 32 |

⚠️ **E zero violação NÃO é o veredito deste gate.** O 🔴 e o 🟡 que corrigi
**passaram limpos pelo axe** — um porque o axe não olha título de página como
violação, o outro porque **o modelo do axe está desatualizado** (achado A2). Os
dois foram achados à mão.

**O único `incomplete`, em todas as passadas:** `color-contrast` sobre o `<text>`
do logo (o axe não decide dentro de SVG). **Resolvido à mão**: 6,41:1 no claro e
11,56:1 no escuro, contra um piso de 3 (56px, peso 700). ✅

### Contraste — leitura de PIXEL, com as duas armadilhas do projeto desarmadas

⚠️ **`color-mix` computa para `color(srgb …)` aqui** — medido:
`color(srgb 0.967529 0.892235 0.892235)`. Conta feita sobre string dessa forma
sai errada. A bancada **pinta a cor num canvas 1×1 e lê os bytes sRGB**
(`getImageData`), que é a única leitura que resolve `color-mix`/`oklab`/
`color(srgb)`. Confirmado canal a canal: `0.1435×255 = 36,6 → 37`.

⚠️ **Transições mortas antes de ler** (`*{transition:none!important;
animation:none!important}`) e `getAnimations().length` conferido **elemento por
elemento**: `0` em todas as medições — lastro **B420**.

**Os três estados do `Badge`, que é o que o prompt pediu:**

| variante | selo | claro | escuro | piso |
|---|---|---|---|---|
| `success` | "Assinatura ICP-Brasil" | **5,69** | **6,82** | 4,5 |
| `danger` | "Sem validade jurídica" | **5,28** | **7,79** | 4,5 |
| `neutral` | "Sem assinatura digital" | **7,31** | **7,18** | 4,5 |

**Zero reprovação.** O pior caso é o `danger` no claro, **5,28:1** — 17% acima do
piso. ⚠️ O comentário do `badge.tsx` avisa que **24% é TETO** no `warning` porque
subir a pílula derruba o texto; o `danger` está a 12% e tem folga nos dois lados.

**Pílula contra a página** (não é requisito WCAG — o texto é que informa —, é a
régua de ritmo visual que o B53/B159 deixaram): 1,16 / 1,13 / 1,22 no claro e
1,45 / 1,70 / 1,57 no escuro. Todas **acima do 1,28** que o B53 fixou como o
mínimo para a pílula não sumir. ✅

**Todo o resto da superfície, nos dois temas:**

| alvo | px | claro | escuro | piso |
|---|---|---|---|---|
| `h1` | 24 | 16,22 | 15,44 | 3 |
| descrição da situação | 16 | 8,88 | 11,26 | 4,5 |
| `dt` (rótulo) | 14 | 8,88 | 11,26 | 4,5 |
| `dd` (valor) | 16 | 16,22 | 15,44 | 4,5 |
| CRM inline (`text-2` dentro do `dd`) | 16 | 8,88 | 11,26 | 4,5 |
| nota de rodapé | 14 | 8,88 | 11,26 | 4,5 |
| parágrafos do 404 | 16 | 8,88 | 11,26 | 4,5 |
| rótulo do botão "Tentar novamente" | 16 | 6,74 | 7,93 | 4,5 |
| `<code>` do digest | 14 | 8,88 | 11,26 | 4,5 |
| `<text>` do logo | 56 | 6,41 | 11,56 | 3 |

**Piso de fonte medido: 12px** (o selo do Badge), que é o piso que o próprio tema
declara. Nada abaixo. ✅

### Estrutura semântica — árvore de acessibilidade REAL do Chrome

**Depois** do conserto A2:

```
main
 img "Zyma"
 heading "Verificação de documento"          (h1)
 region  → heading "Situação da assinatura"      (h2, sr-only)
          "Sem validade jurídica"                (Badge)
          "Este documento foi assinado em MODO DE TESTE…"
 region  → heading "Identificação do documento"  (h2, sr-only)
          Tipo de documento / Receita
          Paciente / S. A. I.
          Profissional / Alice Admin · CRM …
          Emitido em / 26/08/2026
 "Esta página confirma a existência e a autoria do documento…"
region "Notificações alt+T"                  (o toaster do layout raiz)
```

- **`<main>` único**, `landmark-one-main` ✅, `region` (todo conteúdo em marco) ✅
- **Hierarquia `h1 → h2 → h2`**, sem salto. `heading-order` ✅,
  `page-has-heading-one` ✅
- `lang="pt-BR"` no `<html>` ✅ (layout raiz), em **todos** os 5 estados

**Os dois `h2` com `sr-only` — a pergunta do prompt. Eles AJUDAM.** Três razões
medidas, não impressão:

1. **Eles existem na árvore.** `sr-only` aqui é `position:absolute` + caixa 1×1,
   não `display:none` — medido, e o Chrome expõe os dois como `heading`.
2. **Sem eles o `<section>` não vira `region`.** `<section>` só ganha o papel
   quando tem nome acessível, e o nome vem do `aria-labelledby` que aponta para
   esses `h2`. Medido: os dois `id` **resolvem** ("Situação da assinatura",
   "Identificação do documento"). Tirar os `h2` derruba os dois marcos junto.
3. **É o único rótulo que o Badge tem.** Sem o `h2`, o texto "Sem validade
   jurídica" aparece solto entre o logo e uma lista, sem nada dizendo do que ele
   é a situação.

**A lista de definição — é a marcação certa?** **Sim.** São 4 fatos
independentes em par rótulo→valor, que é exatamente o caso de uso do `<dl>`.
Estrutura medida: `<dl>` → 4 × `<div>` → `<dt>` + `<dd>`, com o `<div>` de
agrupamento permitido desde a HTML 5.2. O par `Paciente` some inteiro (`<div>` e
tudo) quando `patientInitials` é nulo — medido no documento semeado sem
iniciais, e é o comportamento certo: rótulo sem valor é pior que ausência.

### Leitor de tela — a situação é anunciada, e não depende de cor

**WCAG 1.4.1 (Uso de Cor): cumprido.** A informação mais crítica da tela chega
por **texto** em dois lugares independentes:

1. o selo — `"Sem validade jurídica"` — é texto dentro do `<span>`, lido na
   ordem do documento;
2. a descrição, 16px, logo abaixo: *"Este documento foi assinado em MODO DE
   TESTE e não tem validade jurídica. Não o aceite como receita, atestado ou
   pedido de exame."*

Quem não vê a cor recebe a frase inteira, **com a instrução de conduta junto**.
Um usuário com folha de estilo desligada também. A cor é reforço, nunca o canal.

**O `Badge` é `<span>` sem `role` — e isso está CERTO aqui.** Não é omissão:

- `role="status"`/`role="alert"` são **regiões vivas**, e região viva anuncia
  **mudança depois** do registro. Esta página é `force-dynamic` Server Component
  e o farmacêutico chega por navegação de página inteira — o selo vem **no
  primeiro byte**. Conteúdo presente na carga **não** é anunciado por
  NVDA/JAWS/VoiceOver. Seria uma promessa que o mecanismo não cumpre — o mesmo
  achado que o gate do sprint 2 levantou e o sprint 2 resolveu **tirando a
  promessa**, não o papel.
- É o mesmo raciocínio, aplicado antes de o defeito nascer. **Nada a fazer.**

### Teclado

| pergunta | medido |
|---|---|
| quantos focáveis na página de sucesso? | **zero** |
| no 404? | **zero** |
| no erro? | **um** — o botão "Tentar novamente", 180×44 |
| a ordem faz sentido? | trivialmente — há um só elemento |
| existe armadilha de foco? | não há o que prender |
| o logo é link? | **não** — e é deliberado (o docblock explica: link nenhum aqui pode terminar em `/login`) |

**Alvo de toque do botão: 180×44** — acima dos 24×24 da 2.5.8 (AA) e dos 44×44
da 2.5.5 (AAA). ✅

**Indicador de foco.** ⛔ **Não consegui disparar `Tab` nativo** — mesma
limitação que o gate do sprint 2 documentou, e desta vez com a prova exata:

```
document.activeElement === botão   →  true
botão.matches(':focus')            →  false     ← o DOCUMENTO não tem foco do SO
botão.matches(':focus-visible')    →  false
```

Então medi pela folha **compilada**, que é o que de fato vai rodar:

| o que | medido |
|---|---|
| a regra existe? | `.focus-visible\:ring-\[3px\]:focus-visible` → anel de 3px por `box-shadow` ✅ |
| a cor vem de onde? | `.focus-visible\:ring-ring:focus-visible` → `--tw-ring-color: var(--ring)` ✅ |
| `--ring` resolvido | `#5ee0a48c` (escuro) · `#006948bf` (claro) — **com alfa** |
| anel composto **contra a página** | **4,14:1** (escuro) · **3,79:1** (claro) |
| piso da 1.4.11 (não-textual) | 3 ✅ |

⚠️ O alfa é o detalhe que uma leitura de token perderia: `8c` = 55% e `bf` = 75%.
Sem compor sobre o fundo real, os dois números sairiam otimistas.

### Zoom 200% e reflow

Medido na página de sucesso, a 375px, subindo a raiz de 16px → **32px**:

| | resultado |
|---|---|
| rolagem horizontal | **não** (`scrollWidth 375 = clientWidth 375`) |
| elementos com conteúdo cortado | **zero** (fora os `sr-only`, que são cortados **por definição**) |
| `h1` | 24px → **48px** |
| selo do Badge | 12px → **24px** |
| altura do documento | 812 → **1677px** (reflui para baixo, que é o certo) |

⚠️ **Por que funciona**: `max-w-lg` é `32rem`, não pixel — o container cresce
junto com o texto. Medido: a 1280px com raiz de 32px o `main` foi para 1024px, e
com raiz de 16px voltou para 512px.

| largura | rolagem horizontal |
|---|---|
| **320px** (a 1.4.10) | **não** |
| **375px** (o AC-3.3.6) | **não** |
| 1280px | **não** |

WCAG **1.4.4** e **1.4.10** ✅ nos 5 estados.

### `prefers-reduced-motion`

| o que | medido |
|---|---|
| corte global existe? | **sim** — `theme.css:442`, `@media (prefers-reduced-motion: reduce)` zerando `animation-duration`, `transition-duration` e `scroll-behavior` |
| blocos de reduced-motion na folha compilada | **7** |
| animações vivas nas 5 telas × 2 temas | **0, em todas** |
| a única peça de movimento da superfície | `active:scale-[.98]` do `Button` — e ele já traz `motion-reduce:active:scale-100` ao lado |

**A superfície não tem o que reduzir**: nenhuma das cinco telas anima nada.
⚠️ **Limite honesto**: não liguei a preferência de verdade (este ambiente não
emula a media query). O que digo é que **medi zero animação em execução** nas dez
combinações e que a única transição declarada tem guarda própria — não que ouvi
o resultado com a preferência ativa.

### `lang`, títulos e o logo

| item | medido |
|---|---|
| `lang` | `pt-BR` nos 5 estados ✅ |
| título do sucesso | `Verificação de documento \| Zyma` ✅ — sem duplicar o sufixo, como o comentário do arquivo promete |
| título do 404 | **era** `Zyma \| Menos tela, mais paciente` → **hoje** `Documento não encontrado \| Zyma` (achado A1) |
| título do erro | **era** `Zyma \| Menos tela, mais paciente` → **hoje** `Não foi possível carregar esta página \| Zyma` (achado A1) |
| `robots` | `noindex, nofollow, noarchive, nocache` no sucesso ✅ (a URL é o segredo) |

**O `ZymaLogo` com `title="Zyma"` — a pergunta do prompt. Está CERTO aqui, e não
é ruído.** Medido: `role="img"` + `aria-label="Zyma"`, nome acessível `"Zyma"`,
zero SVG sem tratamento na superfície inteira.

A razão é a natureza desta tela: o farmacêutico não tem conta, não tem contexto e
**precisa saber quem está atestando**. O logo é o único identificador de marca —
que é literalmente o caso que o docblock de `brand.tsx` descreve para passar
`title`. Deixá-lo decorativo (`aria-hidden`) faria a página começar em "Verificação
de documento" sem dizer de quem. ⚠️ **Uma ressalva pequena**: o Chrome mantém o
`<text>Zyma</text>` como nó filho do `img`. Pela regra de *children presentational*
do `role="img"` o leitor deve anunciar só o nome, mas se algum leitor duplicar,
o conserto é `aria-hidden` no `<text>` — vale para os três apps, não é deste sprint.

### Os três estados de dado, e um quarto

| documento semeado | situação | selo exibido | axe |
|---|---|---|---|
| `signatureAdapter: "certillion"` | `valido` | Assinatura ICP-Brasil | 0 |
| `signatureAdapter: "mock"` | `sem-validade` | Sem validade jurídica | 0 |
| `signatureStatus: NAO_ASSINADO` | `sem-assinatura` | Sem assinatura digital | 0 |
| `createdBy` inexistente + iniciais nulas | `valido` | (ver 🔵 A5) | 0 |

---

## 🔴 A1 — os DOIS estados de falha serviam a frase de marketing como título · CORRIGIDO

**WCAG 2.4.2 Página Intitulada — nível A.** (Conformidade AA exige todo o A.)

**Medido no HTML SERVIDO, por `curl`, antes do conserto:**

```
/verificar/<protocolo válido>   →  <title>Verificação de documento | Zyma</title>
/verificar/<inexistente>        →  <title>Zyma | Menos tela, mais paciente</title>
/verificar/<que lança exceção>  →  <title>Zyma | Menos tela, mais paciente</title>
```

E confirmado em carga limpa no navegador (`performance…type === "navigate"`),
porque a primeira leitura foi **contraditória** e eu não podia escolher a que me
convinha: o `document.title` do 404 dizia *"Verificação de documento | Zyma"*
enquanto o HTML dizia a frase de marketing. **Reconciliado**: são dois momentos
diferentes — o Next serve o título raiz e o React troca depois. Nos dois
momentos, **nenhum dizia que o documento não foi encontrado ou que houve erro**.

**Por que isso é 🔴 nesta tela e não noutra.** O `<title>` é o primeiro texto que
NVDA/JAWS/VoiceOver anunciam ao carregar uma página. O farmacêutico que escaneia
o QR errado, ou que pega a página no ar num momento ruim, ouvia:

> *"Zyma, menos tela, mais paciente"*

…e precisava navegar até o `<h1>` para descobrir que **deu errado**. É o slogan
do produto anunciado sobre uma tela de falha. Some a isso que é também o que fica
na aba, no histórico e no gerenciador de janelas: com três abas abertas, nenhuma
delas diz qual falhou. É a técnica de falha **F25** da própria WCAG (título que
não identifica o conteúdo).

**Por que ninguém tinha visto**: o axe **não tem regra** para "o título não
descreve a página" — `document-title` só exige que exista um, e existia. As duas
telas passavam com `violations: []` do começo ao fim.

**Por que o código não podia simplesmente exportar `metadata`** — e isto é o que
torna o achado fácil de repetir:

| arquivo | por que `export const metadata` não resolve |
|---|---|
| `not-found.tsx` | o Next só resolve `metadata` em `layout` e `page`; `not-found` não é nenhum dos dois |
| `error.tsx` | é **Client Component** por definição (`"use client"`), e Client Component não exporta `metadata` |

**Correção aplicada** — um elemento `<title>` renderizado no corpo, que o React
19 iça para o `<head>`. Marcação pura: zero lógica, zero acesso a dado, zero
mudança visual.

```diff
  <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-10">
+   <title>Documento não encontrado | Zyma</title>
```

```diff
  <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-10">
+   <title>Não foi possível carregar esta página | Zyma</title>
```

**Medido depois, em aba nova e navegação limpa:**

| estado | `document.title` | `<h1>` |
|---|---|---|
| 404 | **Documento não encontrado \| Zyma** ✅ | Documento não encontrado |
| erro | **Não foi possível carregar esta página \| Zyma** ✅ | Não foi possível carregar esta página |
| sucesso (não tocado) | Verificação de documento \| Zyma ✅ | Verificação de documento |

⚠️ **O que o conserto NÃO alcança, dito sem maquiagem**: o `<title>` novo entra
depois da hidratação; o **HTML servido continua saindo com o título raiz**. Medi
os dois e a razão é diferente em cada arquivo — no `error.tsx` o corpo inteiro da
tela **não está no HTML servido** (o boundary de erro renderiza no cliente:
`grep` pelo `<h1>` no HTML do `/boom` não acha nada), e no `not-found.tsx` o
`<h1>` está no HTML mas o `<title>` içado não. A conformidade da 2.4.2 se avalia
na página **renderizada**, então o critério fecha; quem quiser fechar também o
primeiro byte precisa mexer no `layout.tsx` da raiz ou num `layout` próprio do
grupo `(public)`, o que é decisão de estrutura e não polish. **Registrado como
resíduo conhecido, com dono `frontend-developer`.**

⚠️ **Sufixo `| Zyma` escrito à mão**: o `template: "%s | Zyma"` do layout raiz
alcança o `metadata` da rota, **não** este elemento. Está no comentário ao lado
de cada um, porque a próxima pessoa que "limpar a duplicação" vai reintroduzir o
defeito.

## 🟡 A2 — `<header>` dentro de `<main>` vira marco `banner` ANINHADO · CORRIGIDO

**WCAG 1.3.1 (Informações e Relações)** + prática de marcos.

**O achado é uma DISCORDÂNCIA entre duas ferramentas, e a que estava errada é a
automática.**

| quem | o que disse sobre o `<header>` |
|---|---|
| **árvore de acessibilidade real do Chrome** | `main` → **`banner`** → `img "Zyma"` + `heading "Verificação de documento"` |
| **axe-core 4.12.1** | regra `landmark-banner-is-top-level` → **`inapplicable`** |

`inapplicable` quer dizer *"não há banner nesta página"*. Há.

**Quem está certo é o Chrome**, e a regra é do HTML-AAM: `<header>` vira `banner`
quando está "no escopo do `<body>`", e o escopo é definido pelo ancestral
**sectioning content** (`article`, `aside`, `nav`, `section`) ou **sectioning
root** (`body`, `blockquote`, `details`, `dialog`, `fieldset`, `figure`, `td`)
mais próximo. **`<main>` não é nenhum dos dois.** O axe carrega `main` na lista
de ancestrais que apagam o papel, e por isso não enxerga.

**O prejuízo concreto**: quem usa leitor de tela é treinado a **pular o banner**
— é o cabeçalho do site, é o que se repete em toda página. Aqui não existe
cabeçalho de site nenhum: pular esse marco leva junto o `<h1>`, que é **1 dos 4
blocos** da página e o único que diz o que ela é.

**Correção aplicada** — `<header>` → `<div>`. Duas palavras, **zero mudança
visual** (o `<header>` não tinha estilo próprio além do `flex flex-col gap-3`,
que veio junto), zero comportamento. A razão medida ficou no comentário, com os
dois modelos citados, para que ninguém "conserte de volta".

**Medido depois, na árvore real do Chrome:**

```
main
 img "Zyma"
 heading "Verificação de documento"
 region  "Situação da assinatura"
 region  "Identificação do documento"
 …
```

`banner` sumiu. As duas `region` continuam de pé e nomeadas. `landmark-one-main`,
`landmark-unique`, `landmark-no-duplicate-banner` e `region` seguem ✅.

⚠️ **O 404 e o erro nunca tiveram o problema** — os dois já colocavam o logo
direto em `main`, sem `<header>`. Medido nos dois: `landmarks: [main, section]`.
Se algum dia forem "padronizados" contra a página de sucesso, o defeito nasce lá.

## 🟡 A3 — "Tentar novamente" perde o foco e não anuncia nada · REPORTADO

**WCAG 2.4.3 (Ordem de Foco)** e **4.1.3 (Mensagens de Status, AA)**.
**Onde**: `apps/web/app/(public)/error.tsx`, o `<Button onClick={reset}>`.

**Medido, com a falha ainda de pé (que é o caso real: banco fora do ar não volta
em 200ms):**

| momento | `document.activeElement` | `<h1>` |
|---|---|---|
| antes do clique | `BUTTON:Tentar novamente` | Não foi possível carregar esta página |
| **depois do `reset()`** | **`BODY`** | Não foi possível carregar esta página |

O `reset()` remonta a subárvore: o botão é destruído e recriado, e o foco cai no
`<body>`. O farmacêutico que navega por teclado aperta o **único** controle da
tela e:

1. **volta para o começo do documento** — precisa tabular de novo até achar o
   botão;
2. **não recebe anúncio nenhum** de que a tentativa aconteceu e falhou;
3. e a tela fica **visualmente idêntica** — então nem quem enxerga sabe que algo
   ocorreu.

**Não corrigi, e a razão é a regra do meu papel**: as duas saídas mexem em
**comportamento**, não em marcação — (a) guardar uma `ref` e devolver o foco
depois do `reset`, ou (b) contar as tentativas em estado e anunciar o resultado
numa região viva `role="status"`. A escolha entre elas (e se as duas) é do dono
do código. **Dono: `frontend-developer`.**

⚠️ **Aqui a região viva SERIA legítima**, ao contrário do Badge da página de
sucesso: a segunda falha é uma mudança que acontece **depois** de a região estar
registrada, disparada por ação do usuário. É exatamente o caso que `role="status"`
existe para cobrir.

## 🔵 A4 — o `digest` é anunciado como um número de quatro bilhões

**Onde**: `error.tsx`, `<code className="font-mono">{error.digest}</code>`.

A copy manda **ditar** o código: *"Se o problema persistir, informe este código ao
suporte da clínica"*. O valor medido foi `4072466441` — dez dígitos, sem
separador e sem nada que diga ao leitor de tela para soletrar. Leitores de tela
leem uma cadeia de dígitos nua como **cardinal** ("quatro bilhões, setenta e dois
milhões…"), não dígito a dígito. Quem precisa transcrever não consegue.

⚠️ **Isto é inferência estrutural, não observação** — não há leitor de tela neste
ambiente. O que está **medido** é o valor (`4072466441`), a marcação (`<code>`
sem `aria-label`, sem `<abbr>`, sem agrupamento) e o contraste (8,88 / 11,26 ✅).

**Conserto sugerido, e é marcação**: `aria-label` com os dígitos separados por
espaço, mantendo o texto visual intacto — quem enxerga lê a cadeia, quem ouve
recebe dígito a dígito. **Dono: `frontend-developer`.** Não apliquei porque é 🔵
e porque a forma do `digest` do Next não é contrato meu.

## 🔵 A5 — o `—` sozinho no `dd` quando o médico não é encontrado

**Onde**: `[protocolo]/page.tsx` — `{medico?.name ?? "—"}`.

**Medido**, no documento semeado com `createdBy` inexistente: o `<dd>` contém
**um único caractere, U+2014** (travessão). Leitores de tela com pontuação em
nível baixo — o padrão — **pulam** o caractere. O usuário ouve *"Profissional"* e
o silêncio, e segue para *"Emitido em"*. WCAG **1.3.1**: o par existe, o valor
não chega.

**Quão real é o ramo**: exige `Document.createdBy` apontando para um `user` que
não existe mais. Raro — mas *quem assinou* é uma das duas coisas que o
farmacêutico veio conferir, e "não informado" é muito melhor que silêncio.

**Conserto sugerido** (marcação pura): `<span aria-hidden="true">—</span>` mais
um `<span className="sr-only">Não informado</span>`. **Dono:
`frontend-developer`.** Não apliquei: é 🔵 e reestrutura o JSX do `<dd>` num
arquivo que o outro gate estava editando na mesma janela.

## 🔵 A6 — o `Badge` distingue os três estados só por cor e texto

**Não é falha WCAG** e digo isso com a medição: a 1.4.1 está cumprida pelo texto
(achado detalhado acima), e o `badge.tsx` inclusive documenta a regra *"sempre cor
+ TEXTO"*.

A observação é outra: as variantes do `Badge` já suportam ícone
(`[&_svg]:size-3` está na base do `cva`), a página do paciente **usa** ícone +
texto na pílula de "Sem validade" — e aqui, na tela onde a mesma informação é
mais crítica, o selo é **só texto**. Um terceiro canal ajudaria quem lê rápido, na
farmácia, com o telefone na mão.

**É decisão de design, não de acessibilidade** — cruzado com
`icp-certillion-3-conserta-design-ruim.md`. **Dono: `design` / `frontend-developer`.**

⚠️ **Junto vai uma observação de geometria que é deles, não minha**: medido, o
Badge ocupa **343×20 a 375px** e **480×20 a 1280px** — largura cheia do
container, porque `inline-flex` dentro de `flex flex-col` é esticado pelo
`align-items: stretch`. É a **mesma causa** que eles acabaram de consertar no
logo com `self-start`, e a pílula ficou de fora. Não toquei: é o gate deles e
eles podem já estar nisso.

## 🔵 A7 — "MODO DE TESTE" em caixa alta

**Onde**: `COPY_VERIFICACAO.semValidade.descricao`, em `packages/contracts`.

Leitores de tela configurados para "falar maiúsculas" soletram
**M-O-D-O D-E T-E-S-T-E**. Há um trade-off real do outro lado: a caixa alta é a
ênfase que faz a frase saltar para quem enxerga, e esta é a frase que impede uma
receita de teste de ser dispensada.

**Nem corrijo nem recomendo corrigir sem decisão**: é copy, mora numa constante
compartilhada e o ganho visual é concreto. Fica registrado para que a escolha seja
consciente. **Dono: dono do produto / copy.** ⚠️ Não é maioria da configuração —
NVDA e VoiceOver leem palavra em caixa alta como palavra por padrão.

---

## O que este gate NÃO conseguiu provar

### ⛔ Leitor de tela real

Nada aqui foi **ouvido** em NVDA/JAWS/VoiceOver. Toda afirmação sobre anúncio é
**estrutural** — papéis, nomes acessíveis, ordem do DOM, momento do parse — e as
duas que dependem de comportamento de locução (**A4**, o digest lido como número,
e **A7**, a caixa alta) estão marcadas como inferência dentro do próprio achado.

**Como fechar**: alguém abre a página com NVDA e lê da primeira à última linha.
Vale especialmente para o `<dl>` e para o `<code>` do digest.

### ⛔ `Tab` NATIVO e o anel de foco em uso

Nenhum evento de tecla nativo chega à página neste ambiente, e desta vez a prova
é direta: `document.activeElement === botão` mas `botão.matches(':focus')` é
**`false`** — o documento não tem foco do sistema operacional, então `:focus` e
`:focus-visible` **nunca casam**, por mais que eu chame `.focus()`.

**O que sei**: a regra do anel existe na folha compilada, o token resolve, e o
anel composto passa a 1.4.11 nos dois temas (4,14 / 3,79).
**O que não sei**: se, com `Tab` de verdade, o anel aparece e é percebido.
**Teste de 10 segundos para um humano**: abrir a tela de erro, dar `Tab` uma vez,
confirmar que o botão fica visivelmente marcado.

### ⛔ `prefers-reduced-motion` ligado de verdade

Este ambiente não emula a media query. O que está medido: **0 animações em
execução** nas 5 telas × 2 temas, o corte global em `theme.css:442`, e a guarda
`motion-reduce:` na única peça de movimento (`active:scale` do `Button`). O risco
residual é baixo justamente porque não há o que reduzir — mas **não é o mesmo que
ter verificado**.

### ⛔ Celular real

O AC-3.3.6 e o AC-3.2.3 pedem 375px e o QR escaneado em aparelho de verdade. Aqui
375px é **viewport emulado**; a leitura do QR (gap **G4**) não tem como acontecer
neste ambiente. Passo humano, já registrado nos `passos_humanos` da SPEC.

---

## O que foi corrigido neste gate

| arquivo | mudança | achado |
|---|---|---|
| `app/(public)/verificar/not-found.tsx` | `<title>Documento não encontrado \| Zyma</title>` | 🔴 A1 |
| `app/(public)/error.tsx` | `<title>Não foi possível carregar esta página \| Zyma</title>` | 🔴 A1 |
| `app/(public)/verificar/[protocolo]/page.tsx` | `<header>` → `<div>` | 🟡 A2 |

**Zero mudança de comportamento**: nenhuma linha de lógica, de acesso a dado, de
`select`, de `withVerificationProtocol` ou de fluxo. **Zero mudança visual**
(conferido: o `main` a 1280px continua 512px, o logo continua 76×28 em x=16, os
contrastes do Badge não se moveram um centésimo).

**Verificado depois, nesta ordem — medição por ÚLTIMO** (lastro: *"número escrito
antes da última medição"*):

| conferência | resultado |
|---|---|
| `tsc --noEmit` em `apps/web` | **exit 0** |
| `eslint --max-warnings 0` nos 3 arquivos | **exit 0** |
| axe 4.12.1, 5 estados × 2 temas | **0 violações**, 30–32 regras aprovadas |
| títulos, em aba nova e navegação limpa | os 3 corretos |
| árvore do Chrome | `banner` ausente, 2 `region` nomeadas de pé |
| console em carga limpa | **nenhum aviso de hidratação** — o único ruído é o script sem-flash do `next-themes`, pré-existente (conferido em aba virgem, sem injeção minha) |
| 320 / 375 / 1280px e raiz a 32px | **zero rolagem horizontal** |
| sondas do banco | **4 apagadas, 0 restantes**, com controle que exige conteúdo |
| rota temporária e bancadas | apagadas — `/verificar/sonda-a11y-icp3-boom` → **404** |

⚠️ **Este gate não rodou a suíte de testes** e portanto não diz nada sobre
verde/vermelho dela. O gate do sprint 2 registrou que a suíte do `apps/web` é não
determinística; quem for fechar o sprint lê aquele relatório e o
`testar-sistema:features` deste.
