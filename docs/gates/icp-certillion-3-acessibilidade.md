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

---
---

# 2ª RODADA — reteste após a troca de `Badge` por `Alert`

> Rodado em **26/08/2026, das 18:14 às 18:33 (-03)**, modo **full**, branch
> `dev`. Executado pelo `design-review`. Norma: **ISO-A11Y v1.0**.
>
> ✅ **Agora o veredito ANCORA EM COMMIT.** A 1ª rodada não podia; esta pode.
>
> | | |
> |---|---|
> | commit base | **`c47214a`** (`feat(icp): o farmaceutico confere a receita sem ter conta -- sprint 3`) |
> | árvore no início | limpa (`git status` vazio) |
> | árvore no fim | **1 arquivo modificado por mim** + 1 não-rastreado do outro gate |

## O que mudou desde a 1ª rodada — conferido por hash, não por relato

| arquivo | md5 na 1ª rodada | md5 AGORA | mudou? |
|---|---|---|---|
| `verificar/[protocolo]/page.tsx` | `e756160…` | `081bafc…` | **sim, 3×** (ver abaixo) |
| `verificar/not-found.tsx` | `d1a202b…` | `d1a202b…` | **não** — meu conserto A1 intacto |
| `(public)/error.tsx` | `d008ca4…` | `d008ca4…` | **não** — meu conserto A1 intacto |
| `packages/contracts/src/signature.ts` | — | `3c6066e…` | sim (copy do `semAssinatura`) |
| `packages/ui/src/alert.tsx` | — | `b4e7381…` | não tocado por ninguém |

⚠️ **Os dois arquivos que eu consertei na 1ª rodada estão byte a byte iguais.**
Os `<title>` do 404 e do erro e o `<header>`→`<div>` **não foram desfeitos** —
e os três títulos foram remedidos no navegador, em carga limpa (seção final).

## 🔴 O OUTRO GATE REESCREVEU A PÁGINA DE NOVO, NO MEIO DESTA MEDIÇÃO

Segunda vez, mesmo mecanismo da 1ª rodada. Registro a linha do tempo porque ela
muda o que os números significam:

| hora | o que aconteceu |
|---|---|
| 18:14 | md5 inicial · `page.tsx` = `36cc3c4…` (= o commit `c47214a`) |
| 18:15–18:25 | bancada, autoteste de cor, axe, accname, contraste, teclado |
| **18:26** | **`page.tsx` = `9a0c6e5…`** — o `conserta-design-ruim` escreveu por baixo |
| 18:26 | **li o `git diff` antes de continuar** e reclassifiquei o que precisava ser refeito |
| 18:27–18:29 | remedi tudo que depende de tamanho de fonte · achei o **B-A11Y-1** |
| 18:29 | meu conserto, aplicado **por cima** do deles |
| 18:30–18:32 | **varredura final inteira**, 5 estados × 2 temas |

**O que eles mudaram** (`git diff`, não leitura de olho):

```diff
- <h1 className="text-base font-medium text-text-2">
+ <h1 className="text-body font-medium text-text-2">

- <AlertTitle as="h2" id="situacao" className="text-lg font-semibold">
+ <AlertTitle as="h2" id="situacao" className="text-h3">
```

Nenhum ARIA, nenhum papel, nenhum ícone, nenhuma cor. **Mas mudou TAMANHO DE
FONTE** — 18px → 20px no veredito —, e tamanho de fonte move duas coisas que são
minhas: o piso de contraste (a regra de "texto grande") e o refluxo a 200%. Por
isso **refiz** as duas famílias de medição sobre a versão nova. E foi refazendo
que apareceu o único achado novo desta rodada.

⛔ **Não desfiz nada deles.** A subida para `text-h3` é a escala nomeada do DS e
está certa; o que eu fiz foi segurar a borda que ela descobriu.

## Veredito

# 🟢 PASSA

Contra o commit **`c47214a`** mais **1 linha minha** e 2 do outro gate.

- 🟡 **1 NOVO, corrigido** — **B-A11Y-1**: a 320px com texto a 200%, o veredito
  estourava a caixa e **a página inteira ganhava rolagem horizontal**. Causado
  pela subida 18px→20px feita 20 minutos antes. Corrigido com `break-words`.
- 🟢 **As 4 perguntas do prompt: respondidas, todas com medição.** `role="presentation"`
  está **certo** e **não** custou o nome da região · o ícone `aria-hidden` está
  **certo** · a hierarquia h1→h2→h2 **continua válida** · os três estados do
  `Alert` **passam** nos dois temas.
- ✅ **Os 2 consertos da 1ª rodada continuam de pé** (md5 idêntico + remedidos).
- 🟡 **A3 segue aberta e sem mudança**, reproduzida hoje. Dono: `frontend-developer`.
- 🔵 **A4, A5, A7 seguem abertas** · **A6 caducou** (o Badge não existe mais).

**T-A11Y-01…05 (ISO-A11Y v1.0)**: 01 ✅ · 02 ✅ · 03 ✅ · 04 n/a (sem componente
interativo na superfície; o único botão é o da tela de erro, e é a A3) · 05 ✅
com a ressalva de sempre (não consigo LIGAR a preferência).

---

## ☠️ DUAS ARMADILHAS DE MEDIÇÃO EM QUE EU CAÍ E CONSERTEI — leia antes dos números

Isto vem antes dos resultados porque, sem isto, dois números deste relatório
teriam saído errados e **com cara de certos**.

### 1. A aba de fundo tem viewport 0×0 — e o axe fica CEGO sem avisar

Rodei a primeira leva de axe numa aba de fundo. Resultado:

```
color-contrast -> 14 nodes INCOMPLETE, 0 passes
   "h1 :: Unable to determine contrast ratio"
   "#situacao :: background color could not be determined…"
```

Ia escrever que a marcação nova cegou o axe. **Antes disso, medi o viewport:**

```
innerWidth = 0 · innerHeight = 0 · elementsFromPoint(x,y) = []
```

A aba de fundo **não tem viewport de layout**. Com 0×0 o axe não resolve
sobreposição nem fundo, e devolve `incomplete` para **todo texto da página** —
sem uma linha de erro.

**Controle que fecha a questão**: rodei o mesmo axe no **404**, que é
`d1a202b…`, **byte a byte o mesmo arquivo da 1ª rodada**. Ele também deu
`passes: 0`. Um arquivo que não mudou não pode ter regredido → a culpa é do
ambiente. Depois forcei `1280×900` e o mesmo 404 devolveu **3 passes, 1
incomplete, 0 violações** — exatamente o que a 1ª rodada tinha registrado.

| configuração | axe `color-contrast` |
|---|---|
| aba de fundo, viewport 0×0 | 0 passes · **14 incomplete** ← **inútil** |
| viewport 1280×900 | **3 passes · 1 incomplete · 0 violações** ← vale |

⚠️ **Regra que fica**: neste ambiente, **axe sem viewport explícito é lixo
silencioso**. Todo número de axe deste relatório foi tirado com viewport fixado.
E a medição de contraste da minha bancada deu **exatamente o mesmo valor nas
duas configurações** — porque ela lê `getComputedStyle` + canvas, que não
dependem de layout. É por isso que ela é a fonte do contraste, e o axe é
corroboração.

### 2. O canvas pode não parsear a cor — e `fillStyle` falha em SILÊNCIO

O prompt avisou: *"eu errei isso hoje, calculei luminância sobre a string
`oklab(...)`"*. A bancada não faz conta sobre string: ela **pinta a pilha de
cores num canvas 1×1 e lê os bytes sRGB**. Mas `fillStyle = <inválido>` é um
**no-op** — sobra a cor anterior e sai um número plausível e errado.

Por isso cada pintura tem uma **sentinela**: escreve `#123456`, escreve a cor
real, e se `fillStyle` ainda for `#123456`, **devolve erro em vez de número**.
E o autoteste roda antes de tudo:

```
#ff0000                                  => 255,0,0     ✅
color-mix(in srgb,#fff 50%,#000)         => 128,128,128 ✅
oklab(0.5 0 0)                           => 99,99,99    ✅
oklch(0.7 0.15 145)                      => 91,182,97   ✅
color(srgb 1 0 0)                        => 255,0,0     ✅
10% vermelho sobre branco                => 248,232,232 ✅ (confere: 255×.9+186×.1 = 248,1)
"nao-e-cor-nenhuma-xyz"                  => ERRO        ✅ ← o controle que importa
```

**Os 7 passam, incluindo o que EXIGE falhar.** Sem o último, os outros seis não
provariam nada.

---

## As 4 perguntas do prompt

### 1. `role="presentation"` custou o nome acessível da região? **NÃO.**

☠️ **A primeira ferramenta que usei mentiu, e eu quase reportei a mentira.** O
leitor de árvore da ferramenta devolveu:

```
region [ref_5]          ← SEM nome
 presentation [ref_6]
  heading "Sem validade jurídica"
```

Parecia que a região tinha perdido o nome. **Antes de escrever isso, injetei um
controle de 4 seções** e mandei ler de novo:

| controle | o que o leitor de árvore mostrou |
|---|---|
| `<section aria-labelledby=…>` com alvo existente | `region` **sem nome** |
| `<section aria-label="CTRL ARIALABEL">` | `region "CTRL ARIALABEL"` |
| `<section>` **sem nome nenhum** | `region` ← **e isto não devia ser `region`** |
| `<section aria-labelledby="quebrado">` | `region` |

**Duas conclusões**: aquele leitor **não resolve `aria-labelledby`**, e chama
`<section>` de `region` **mesmo sem nome** — então "apareceu como region" não
prova nada e "não mostrou nome" também não. Ferramenta descartada para esta
pergunta.

**Medido de novo com uma implementação real de accname** (`axe.commons.text.accessibleTextVirtual`
+ `axe.commons.aria.getRole`, axe 4.12.1), **com os mesmos controles junto**:

| elemento | papel | nome acessível |
|---|---|---|
| `section[aria-labelledby="situacao"]` | **`region`** | **"Assinatura ICP-Brasil"** ✅ |
| `section[aria-labelledby="identificacao"]` | **`region`** | "Identificação do documento" ✅ |
| `div role="presentation"` | **`presentation`** | (papel aplicado, não ignorado) ✅ |
| `h2#situacao` | **`heading`** | "Assinatura ICP-Brasil" ✅ |
| **CONTROLE** `<section>` sem nome | **`null`** | ← **sabe dar negativo** |
| **CONTROLE** `aria-labelledby` quebrado | **`null`** | ← **sabe dar negativo** |

Os dois controles voltam **sem papel de região**, que é a regra certa do HTML-AAM
(`<section>` só vira `region` com nome acessível). **A medição discrimina** — não
é um carimbo que diz "sim" para tudo.

**Então a escolha está certa, e por três razões medidas:**

1. **O nome da região sobreviveu** — e ficou *melhor*: antes era "Situação da
   assinatura" (um rótulo genérico), agora é **o próprio veredito**. Quem navega
   por marcos ouve "Assinatura ICP-Brasil, região" em vez de um título de seção.
2. **`role="presentation"` não vaza para os filhos.** A regra de *children
   presentational* vale para papéis como `button`/`img` — **não** para
   `presentation` num `<div>`. O `h2` continua `heading`, a descrição continua
   exposta. Medido acima.
3. **O papel não foi ignorado.** O navegador descarta `presentation` quando o
   elemento é focável ou tem atributo ARIA global; este `<div>` **não é nenhum
   dos dois** (medido: sem `tabindex`, sem `aria-*`). E o axe com
   **best-practice ligado** não acusou `presentation-role-conflict` em nenhuma
   das 10 passadas.

⚠️ **E o raciocínio do comentário está certo**: `role="alert"` é região viva
assertiva. Esta página é `force-dynamic` e chega por navegação inteira — o
veredito vem **no primeiro byte**, e conteúdo presente na carga **não é
reanunciado** por NVDA/JAWS/VoiceOver. Manter `alert` seria uma promessa que o
mecanismo não cumpre, exatamente o defeito que o sprint 2 resolveu tirando a
promessa. **É a mesma decisão, tomada antes do defeito nascer.**

⚠️ **Uma ressalva pequena, 🔵**: região e título têm agora **o mesmo texto**, então
quem entra na região ouve "Assinatura ICP-Brasil" duas vezes (uma como marco, uma
como título). É o padrão consagrado de `section` rotulada pelo próprio heading, e
o custo é uma repetição curta. **Não recomendo mexer.**

### 2. O ícone: `aria-hidden` está certo? **SIM.**

Medido no DOM servido: `<svg class="lucide lucide-shield-off" aria-hidden="true">`
— o `aria-hidden` do JSX vira `"true"` de verdade, nos três ícones.

**Está certo porque a informação não depende dele.** WCAG **1.4.1 (Uso de Cor)**
e **1.1.1**: o estado chega por **texto**, em dois lugares independentes:

1. o `AlertTitle`, que é `<h2>` — *"Sem validade jurídica"*;
2. a `AlertDescription`, logo abaixo, com a **instrução de conduta** junto.

O ícone é o **terceiro** canal, redundante com os dois primeiros. Dar-lhe texto
alternativo faria o leitor anunciar o estado **três vezes** na mesma caixa.

⚠️ **O estado 🔴 não precisa de tratamento especial**, e isso é medição, não
opinião: a frase do `semValidade` já é a mais explícita das três — diz o estado
*e* manda não aceitar. Um `aria-label` no ícone não acrescentaria informação, só
duplicaria.

⚠️ **Se um dia o texto sair da caixa e sobrar só o ícone, isto vira 🔴 na hora.**
Fica registrado como a condição que sustenta o `aria-hidden`.

**Contraste do ícone contra o fundo do Alert** (não é exigido para ícone
decorativo — medi mesmo assim, porque ele é o que o olho pega primeiro):

| estado | claro | escuro | piso 1.4.11 |
|---|---|---|---|
| `success` (ShieldCheck) | **5,69** | **6,82** | 3 ✅ |
| `destructive` (ShieldOff) | **5,16** | **9,52** | 3 ✅ |
| `default` (FileText) | **15,49** | **12,13** | 3 ✅ |

### 3. Hierarquia de títulos: o `h1` menor que o `h2` é problema? **Não semântico. É escolha de design, e é defensável.**

Medido nos três estados, nos dois temas:

```
H1  16px / 500  VISÍVEL   "Verificação de documento"
H2  20px / 600  VISÍVEL   "<o veredito>"              ← AlertTitle
H2  16px / 400  sr-only   "Identificação do documento"
```

- **Ordem `h1 → h2 → h2`, sem salto de nível.** `heading-order` ✅ e
  `page-has-heading-one` ✅ nas 10 passadas do axe.
- **WCAG 1.3.1 fala de estrutura PROGRAMÁTICA**, e ela está correta: o `h1` é o
  `h1`, os `h2` são `h2`. **A WCAG não exige que o tamanho visual siga o nível.**
  Não há critério AA violado — nem AAA.
- **E a intenção é boa**: o farmacêutico chegou por QR, já sabe onde está. O que
  ele precisa ler primeiro é o **veredito**, não o nome da tela. Dar o peso
  visual ao veredito e rebaixar o nome da página é a hierarquia da *informação*,
  não a da marcação — e as duas não precisam coincidir.
- **O `h2` sr-only da identificação continua ganhando o seu lugar**: sem ele a
  segunda `<section>` perde o papel de `region` (medido pelos controles acima).

⚠️ **O que eu conferiria com um humano**: com o `h1` a 16px/500 e cor `text-2`,
ele parece um rótulo, não um título. Ninguém perde informação — mas quem varre a
tela com a vista pode não registrar que aquilo é o título. É 🔵 e é do gate de
design, que foi quem escolheu a escala.

### 4. Contraste dos três estados do `Alert`, com conversão de espaço de cor

**Método**: pilha de fundos real (raiz → … → elemento) pintada num canvas e lida
em bytes sRGB — resolve `color-mix`, `oklab`, `oklch` e alfa **sem eu fazer conta
sobre string**. Autoteste de 7 casos acima, incluindo o que exige erro.
Transições mortas antes de ler; `getAnimations()` = **0** em todas as leituras.

⚠️ **Piso 4,5 e não 3 no veredito.** O `AlertTitle` é **20px/600** — não é "texto
grande" pela WCAG, que exige **≥24px**, *ou* ≥18,66px **com peso ≥700**. 600 não
é 700 e 20 não é 24. **Foi por 2 pontos de peso e 4px que ele não virou texto
grande** — e é a diferença entre um piso de 3 e um de 4,5. Passa nos dois, mas o
número que vale é 4,5.

**Os três estados, veredito (`AlertTitle`) e descrição:**

| variante | estado | título claro | título escuro | descrição clara | descrição escura | piso |
|---|---|---|---|---|---|---|
| `success` | Assinatura ICP-Brasil | **5,69** | **6,82** | 14,41 | 9,11 | 4,5 |
| `destructive` | Sem validade jurídica | **5,16** | **9,52** | 13,63 | 13,03 | 4,5 |
| `default` | Sem assinatura digital | **15,49** | **12,13** | 15,49 | 12,13 | 4,5 |

**Zero reprovação.** Pior caso: `destructive` no claro, **5,16:1** — 15% acima do
piso. ⚠️ É também o menor colchão da tela; quem escurecer o fundo do `danger/10`
ou clarear o `--danger` derruba primeiro este número.

**O resto da superfície, nos dois temas** (todos os 5 estados):

| alvo | px/peso | claro | escuro | piso |
|---|---|---|---|---|
| `h1` (`text-body`) | 16/500 | 8,88 | 11,26 | 4,5 ✅ |
| `dt` (rótulo) | 14/400 | 8,88 | 11,26 | 4,5 ✅ |
| `dd` (valor) | 16/500 | 16,22 | 15,44 | 4,5 ✅ |
| CRM inline | 16/500 | 8,88 | 11,26 | 4,5 ✅ |
| nota de rodapé | 14/400 | 8,88 | 11,26 | 4,5 ✅ |
| rótulo "Tentar novamente" | 16 | 6,74 | 7,93 | 4,5 ✅ |
| `<text>` do logo (SVG) | 56/700 | 6,41 | 11,56 | 3 ✅ |

**Menor fonte da superfície: 14px** — subiu, porque o selo de 12px do `Badge`
deixou de existir. ✅

**Não-textual, medido e NÃO reprovado — com a razão:**

| alvo | claro | escuro | |
|---|---|---|---|
| borda do `Alert` vs página | 1,12–2,07 | 1,48–2,67 | **não é 1.4.11** |
| fundo do `Alert` vs página | 1,05–1,19 | 1,19–1,70 | **não é 1.4.11** |

⚠️ **Por que não reprovo isso, dito com todas as letras**: a 1.4.11 cobre
*"informação visual necessária para identificar componentes de interface e seus
estados"*. O `Alert` **não é componente de interface** — não é focável, não é
operável, não tem estado. E a informação que ele carrega **não depende da borda
nem do fundo**: está no texto, medido acima. A borda é acabamento. Reprovar aqui
seria aplicar um critério a um objeto que ele não cobre — o erro que eu mais
cometo.
🔵 **Mas o número interessa ao gate de design** (o B53 fixou 1,28 como piso de
separação da pílula, e três destas leituras estão abaixo). **Cruzado com
`icp-certillion-3-conserta-design-ruim.md`. Dono: `design`.**

---

## 🟡 B-A11Y-1 — a 320px com texto a 200%, a PÁGINA ganhava rolagem horizontal · CORRIGIDO

**WCAG 1.4.4 (Redimensionar Texto, AA).** **Onde**: o `AlertTitle`.
**Nascido hoje às 18:26**, na mudança `text-lg` → `text-h3`.

**Medido**, viewport 320px, raiz 16px → 32px (texto a 200%):

| estado | `scrollWidth` da página | `clientWidth` | rolagem horizontal? |
|---|---|---|---|
| `valido` ("Assinatura ICP-Brasil") | **329** | 320 | **SIM** 🔴 |
| `semassinatura` ("Sem assinatura digital") | **323** | 320 | **SIM** 🔴 |
| `semvalidade` ("Sem validade jurídica") | 320 | 320 | não |

**A causa, isolada por medição** — congelei tudo e variei **só** o tamanho do `h2`:

| tamanho do `h2` | `h2` scroll/client | a página rola? |
|---|---|---|
| **`text-h3` (20px → 40px)** | 264 / 190 | **SIM** (329 > 320) |
| `text-lg` (18px → 36px) | 243 / 190 | não |
| `text-base` (16px → 32px) | 222 / 190 | não |

**É o degrau de 18→20px que atravessa a fronteira.** O token que estoura é
**"ICP-Brasil"** — sem ponto de quebra natural, mais largo que a coluna que sobra
depois do `pl-7` que o ícone reserva.

**Por que é 🟡 e não 🔴.** Fui checar antes de carimbar, e nas condições de teste
que cada critério define, **os dois passam**:

| critério | condição do próprio critério | resultado |
|---|---|---|
| **1.4.10 Reflow** | largura equivalente a 320px, texto normal | **passa** (320 = 320, nos 3 estados) |
| **1.4.4 Resize Text** | texto a 200%, sem perda de conteúdo | **passa** — nada é cortado |

A 375px + 200% o texto **transborda a própria caixa mas continua dentro do
Alert** (glifos até x=329, Alert até x=343) e **não sai da tela** — medido com
`Range.getClientRects()`, não com a caixa do bloco. `overflow` é `visible`: nada
é clipado.

**Então por que corrigi?** Porque **320px + texto a 200% é a combinação real de
quem tem baixa visão num telefone pequeno** — e nessa combinação a página passa a
rolar de lado. Nenhum SC exige as duas juntas; a pessoa não sabe disso.

**Correção aplicada — uma classe, zero comportamento, zero mudança de cor:**

```diff
- <AlertTitle as="h2" id="situacao" className="text-h3">
+ <AlertTitle as="h2" id="situacao" className="text-h3 break-words">
```

**Medido depois, nos três estados a 320px + 200%:**

| estado | scrollW / clientW | rolagem horizontal | perda de conteúdo |
|---|---|---|---|
| `valido` | **320 / 320** | **não** ✅ | nenhuma |
| `semvalidade` | **320 / 320** | **não** ✅ | nenhuma |
| `semassinatura` | **320 / 320** | **não** ✅ | nenhuma |

`h2.scrollWidth` caiu de **264 → 190**, igual ao `clientWidth`, com o texto
**intacto** (`"Assinatura ICP-Brasil"`).

⛔ **NÃO desfiz o `text-h3`.** A escala nomeada do DS é a decisão certa e é deles;
o que faltava era a classe que segura a borda que ela descobriu. O comentário no
código traz a tabela das três medições, para que a próxima pessoa saiba que
`break-words` ali **não é enfeite**.

🔵 **O que sobra e não corrigi**: a `AlertDescription` também transborda a própria
caixa a 320px+200% (sw 206–218 vs cw 190). **Não** causa rolagem de página
(medido depois do conserto: 320 = 320) e **não** perde conteúdo — fica dentro do
Alert. Não apliquei `break-words` nela porque não há defeito medido, e eu não
mexo no que não medi. **Dono: `design` / `frontend-developer`.**

---

## 🟡 A3 — "Tentar novamente" perde o foco · SEGUE ABERTA, sem mudança

Reproduzida hoje, com a falha ainda de pé:

| momento | `document.activeElement` | `<h1>` |
|---|---|---|
| antes do clique | `BUTTON:Tentar novamente` | Não foi possível carregar… |
| **depois do `reset()`** | **`BODY`** | Não foi possível carregar… |

Regiões vivas na página depois do `reset()`: **só o `aria-live="polite"` do
toaster do layout raiz**, que não anuncia nada aqui. Confirma os dois sintomas da
1ª rodada: **sem devolução de foco** e **sem anúncio**. Dono: `frontend-developer`.

⚠️ **Uma correção ao meu próprio número da 1ª rodada**: eu disse "**um** focável"
na tela de erro. O seletor amplo acha **dois** — o botão e a `<section>` do
toaster. Mas o toaster é **`tabindex="-1"`** (medido), então **não entra na ordem
de tabulação**. A ordem de tabulação real tem **um** elemento. O número da 1ª
rodada estava certo; o caminho até ele é que estava frouxo.

**Alvo de toque do botão: 180×44** — acima dos 24×24 da 2.5.8 (AA) ✅

---

## O estado dos achados da 1ª rodada

| # | o que era | hoje |
|---|---|---|
| 🔴 **A1** | títulos de marketing no 404 e no erro | **CORRIGIDO E INTACTO** — md5 igual, títulos remedidos ✅ |
| 🟡 **A2** | `<header>` = `banner` aninhado | **CORRIGIDO E INTACTO** — `banner` ausente da árvore ✅ |
| 🟡 **A3** | foco vai para `BODY` no `reset()` | **ABERTA**, reproduzida · `frontend-developer` |
| 🔵 **A4** | `digest` lido como número de 10 dígitos | **ABERTA** · `frontend-developer` |
| 🔵 **A5** | `—` sozinho no `dd` do médico | **ABERTA** — medido hoje: `<dd class="font-medium">—</dd>` · `frontend-developer` |
| 🔵 **A6** | Badge sem ícone | **CADUCOU** — não há mais Badge, e o `Alert` **tem** ícone. Foi atendido |
| 🔵 **A7** | "MODO DE TESTE" em caixa alta | **ABERTA** — a copy do `semValidade` não mudou · dono do produto |

⚠️ **A copy que mudou foi a do `semAssinatura`**, e ela **melhorou para
acessibilidade cognitiva**: antes descrevia o estado, agora diz o que fazer
("*se estiver assinado à mão, confira a assinatura no documento em mãos*").
Ausência de orientação num balcão de farmácia lê-se como suspeita. **Sem achado.**
Ela **não** tem caixa alta — o A7 continua valendo só para o `semValidade`.

---

## Varredura FINAL — 18:30 às 18:32, depois do meu conserto

**axe-core 4.12.1**, Chrome real, viewport **1280×900 fixado**,
`wcag2a+2aa+21a+21aa+22aa` **+ best-practice**:

| estado | tema claro | tema escuro | regras aprovadas |
|---|---|---|---|
| sucesso (`valido`) | **0 violações** | **0 violações** | 32 |
| sem validade (mock) | **0 violações** | **0 violações** | 32 |
| sem assinatura | **0 violações** | **0 violações** | 32 |
| **404** | **0 violações** | **0 violações** | 30 |
| **erro** (`error.tsx`) | **0 violações** | **0 violações** | 32 |

Único `incomplete`, em todas as 10: `color-contrast` sobre o `<text>` do logo
(axe não decide dentro de SVG). Resolvido à mão: **6,41** claro / **11,56**
escuro, piso 3. ✅

⚠️ **E zero violação continua NÃO sendo o veredito.** O único achado desta rodada
(**B-A11Y-1**) passou **limpo** pelo axe nas 10 passadas — o axe não tem regra
para refluxo. Foi achado à mão, medindo.

**Conferências, medição por ÚLTIMO:**

| conferência | resultado |
|---|---|
| `tsc --noEmit` em `apps/web` | **exit 0** |
| `eslint --max-warnings 0` nos 3 arquivos | **exit 0** |
| axe, 5 estados × 2 temas | **0 violações** |
| títulos das 3 telas, carga limpa | os 3 corretos ✅ |
| nome acessível das 2 `region` | ambos resolvem, **com controles negativos** ✅ |
| `banner` na árvore | **ausente** ✅ |
| 320 / 375, raiz 16px e 32px | **zero rolagem horizontal**, zero perda ✅ |
| animações vivas / transições em `main` | **0 / 0** ✅ |
| console em aba virgem | só ruído pré-existente (CSP + DevTools), **zero aviso de hidratação** |
| sondas do banco | **4 → 0**, com controle que exige conteúdo |
| rota temporária e bancadas | apagadas — **404 nas 7 URLs** |

**Limpeza, com o controle que este projeto exige** — ☠️ *e ele PEGOU um falso
zero na primeira tentativa*: meu script usou `$queryRaw`, que roda **sem o GUC de
tenant**; a RLS devolveu zero linhas e ele concluiu "não há nada" sobre uma tabela
com 4 sondas. Reescrito para varrer **por tenant**:

```
antes  : 4
depois : 0 <- esperado 0
com 1  : 1 <- esperado 1 (PROVA que o contador discrimina)
final  : 0 <- esperado 0
OK: LIMPEZA CONFIRMADA (o zero nao e artefato de RLS)
```

E pela ponta de fora, que é o que o farmacêutico veria — as 4 sondas, a rota de
exceção e as 2 bancadas: **404 em todas as 7**.
`find` por `sonda-a11y`: só cache do `.next/dev`, ignorado pelo git.

---

## O que este gate NÃO conseguiu provar (inalterado desde a 1ª rodada)

| ⛔ | o que sei | o que não sei |
|---|---|---|
| **Leitor de tela real** | papéis, nomes acessíveis e ordem do DOM, medidos | como NVDA/JAWS **soam** — vale sobretudo para A4 e A7 |
| **`Tab` nativo** | a regra do anel existe na folha compilada e compõe 4,14 / 3,79 (piso 3) | se o anel **aparece** com `Tab` de verdade — `botão.matches(':focus')` é `false` mesmo com `activeElement` correto: o documento não tem foco do SO |
| **`prefers-reduced-motion` ligado** | `matchMedia` reporta `no-preference` e não emula · **0 animações e 0 transições declaradas** em `main`, nas 10 passadas | como fica com a preferência ativa — mas **não há o que reduzir** |
| **Celular real** | 320/375 emulados, sem rolagem | leitura do QR em aparelho (gap **G4**) |

⚠️ **Observação fora do meu gate, registrada porque apareceu no console de toda
página**: a CSP declara `https://*.s3.*.amazonaws.com` em `img-src`, `media-src`,
`connect-src` e `frame-src`, e o Chrome **descarta as quatro** como fonte
inválida (curinga no meio do host não é permitido). Pré-existente, sem relação
com o sprint 3. **Dono: `security-auditor` / `infra-developer`.**

## O que foi corrigido nesta 2ª rodada

| arquivo | mudança | achado |
|---|---|---|
| `verificar/[protocolo]/page.tsx` | `className="text-h3"` → `"text-h3 break-words"` no `AlertTitle` (+ comentário com as 3 medições) | 🟡 B-A11Y-1 |

**Zero mudança de comportamento**, zero de lógica, zero de cor, zero de token.
A única classe adicionada só age quando uma palavra não cabe.

**md5 no FIM (18:32)** — para a próxima sessão saber se mediu o mesmo objeto:

| arquivo | md5 |
|---|---|
| `verificar/[protocolo]/page.tsx` | `081bafc198f4f028336e35b175c39247` |
| `verificar/not-found.tsx` | `d1a202bbb19a333b5c969cfc6cfe3662` |
| `(public)/error.tsx` | `d008ca48e0b4fa1f86e0b0298fc4fb5c` |
| `packages/contracts/src/signature.ts` | `3c6066eb2376b269353055f77fa86bca` |
| `packages/ui/src/alert.tsx` | `b4e73816b1da8b9cc1f22635b960c4a7` |

⚠️ **Este gate não rodou a suíte de testes** e não diz nada sobre verde/vermelho
dela. Vale o registro da 1ª rodada: a suíte do `apps/web` é não determinística.

---

# 3ª rodada — contra `39dbbf8`

> ⚠️ **Bloco colado pelo orquestrador.** O gate produziu o relatório integralmente; o
> harness dele proíbe gravar `.md`.

WCAG 2.1 AA. Tudo medido **SERVINDO** (Chrome real + `curl`), dev server na 3012.
**jsdom: nada.** axe-core 4.12.1, `wcag2a+2aa+21a+21aa+22aa + best-practice`.

## ☠️ O instrumento mentiu primeiro, e a âncora pegou

O primeiro dev server servia árvore de rotas **incompleta** por cache `.next/dev` de outra
sessão:
```
/verificar/<protocolo VÁLIDO>  ->  404   h1 = "Não encontramos esta página"  (404 da RAIZ)
```
Isso viraria um 🔴 espetacular e **falso**. Salvou a âncora de controle: `/login` e
`/api/health` **também** davam 404. Cache apagado, recalibrado:

| rota | antes | depois |
|---|---|---|
| `/login` · `/api/health` | 404 | **200** |
| `/verificar/<válido>` | 404 | **200** |
| `/verificar/<inexistente>` | 404 da raiz | **404 do `verificar/not-found.tsx`** |

A mesma trava pegou a limpeza do banco: `limpar` contou `antes: 0` enquanto a rota pública
dizia `AINDA VE` — a semeadura usou a org com paciente e a limpeza olhava a primeira org.

## Veredito: 🟢 **PASSA**

1 🔴 novo **corrigido** · 1 🟡 novo **corrigido** · 3 🟡 reportados · 1 🔵 ·
**B427 e B429 remedidas: as duas IGUAIS, nenhuma fechou por acidente, nenhuma piorou.**

**axe: 0 violações** em 8 combinações (3 estados × temas, 404, erro × temas, painel),
30–32 passes cada, 90–91 casos. Único `incomplete`: `color-contrast` no `<text>` do SVG.
⚠️ **Zero violação não é o veredito** — os cinco achados abaixo passaram limpos pelo axe.
O 🔴 passou porque o axe não mede reflow; o alvo de 20×20 porque `target-size` é 2.2.

## 🔴 A6 — a 200%, a tela de erro ROLA e o único controle sai da tela · **CORRIGIDO**

WCAG 1.4.4 e 1.4.10. Com a falha de pé, raiz 32px:

| largura | botão | documento | rolagem h |
|---|---|---|---|
| 375px | **360×88** | `scrollWidth 392 > 375` | **sim** |
| 320px | **360×88** | `scrollWidth 392 > 320` | **sim** — 72px fora da viewport |

Causa: `whitespace-nowrap` do `Button` + padding em `rem`, dobrando junto com o texto.
⚠️ A 2ª rodada afirmou *"1.4.4 e 1.4.10 ✅ nos 5 estados"* medindo o zoom **só na página de
sucesso** e generalizando.

**Corrigido** (`max-w-full whitespace-normal`): a 100% o botão fica **180×44, idêntico ao
antes**; a 200% `sw = cw` nas duas larguras, **sem rolagem**. Quem faz a troca é o
`tailwind-merge` do `cn()` — escrever a classe direto no DOM **não** vence a do componente.

## 🔴 A pergunta do prompt: o estado novo é anunciado? · **SIM**

| momento | Dialog | `main[aria-hidden]` | `section` do toaster | toasts | `activeElement` |
|---|---|---|---|---|---|
| antes | aberto | **`true`** | **`null`** | 0 | `TEXTAREA` |
| depois | fechado | `null` | `null` | **1** (`data-visible="true"`) | **`BUTTON:Gerar receita`** |

**A hipótese clássica está descartada, medida**: o Radix marca `aria-hidden` em `MAIN`, no
overlay e nos sentinelas — **não** no `<section>` do sonner. A região é válida
(`aria-live="polite" aria-relevant="additions text"`), dura 8s, é alcançável por Tab e por
`alt+T`, contraste **13,78:1**. O foco volta ao gatilho (B36).
⚠️ **Limite**: não há leitor de tela aqui. Provei que a marcação existe e que nenhum
ancestral a esconde — **não que ouvi o anúncio**.

## 🟡 A7 — o botão que dispensa o toast fala INGLÊS · **CORRIGIDO**

`aria-label="Close toast"` num documento `lang="pt-BR"`, no único controle que dispensa um
toast de 8s. O `AppToaster` já corrigira o `containerAriaLabel` **pelo mesmo motivo, com o
comentário ao lado** — e parou ali. Corrigido para `"Fechar notificação"`, confirmado
servindo.

## 🟡 A8 · A9 · A10 · 🔵 A11

Fechar do toast **20×20** (2.5.8 pede 24×24) · o `richColors` **não pinta** e o comentário
diz que sim — os dois toasts medem fundo, borda, texto e ícone **idênticos** ·
*"baixe pela lista"* repete a chamada que acabou de falhar, e `getDocumentUrl` sem
`try/catch` → **nenhum toast** (WCAG 4.1.3) · `AlertDescription` transborda a caixa a 200%
(`206 > 190`), sem sair da viewport e sem a página rolar.

## B427 e B429 — remedidas

**B427** — `<title>` no primeiro byte: `/verificar/<válido>` ✅; 404 e 500 saem com
**`Zyma | Menos tela, mais paciente`** ✗ (no DOM vivo estão corretos). O `error.tsx` mudou
37 linhas e **nenhuma tocou o mecanismo**: o `<title>` içado pelo React 19 continua no
corpo, o `metadata` continua impossível (Client Component). **Permanece aberta, mesma
causa, mesmo dono.**

**B429** — o foco some, reproduzida idêntica com a falha de pé:
```
t = 2018ms  focusin  BUTTON      ← o clique
t = 2037ms  focusout BUTTON      ← 19ms depois: o reset() destrói o botão
t = 2103ms  activeElement = BODY
```
**Agravante novo**: nem o `digest` muda (`4042031259` nas duas). **Não existe nenhum
sinal** — visual, textual ou anunciado — de que a segunda tentativa aconteceu e falhou.

## O que mais foi medido nas 92 linhas

`page.tsx`: `h1 → h2 → h2` sem salto, `role="presentation"` no Alert preservado,
**zero focáveis** nos três estados, `aria-labelledby` resolvendo. O `select` não mudou
entre `c47214a` e o HEAD. O `break-words` remedido a 320px/200%:
`scrollWidth 190 = clientWidth 190`.

Contraste (canvas 1×1, cadeia de fundos composta): `h1` 8,88/11,26 · `h2` do selo (pior
caso) **5,17**/9,48 · `AlertDescription` 13,66/12,98 · tela de erro 16,22/8,88/8,88/6,74 ·
anel de foco **3,79**/**4,14**.
⚠️ O `h2` a 20px/600 **não** é "texto grande" pela WCAG (precisa 24px, ou 18,66px+700) —
piso 4,5 corretamente aplicado.

`prefers-reduced-motion`: 7 blocos e 8 regras na folha compilada, mais a guarda própria do
sonner. ⚠️ Não emulei a preferência — a guarda existe nas duas camadas.

Alvos a 375px: erro 180×44 ✅ · diálogo 293×44 ✅ · fechar do diálogo 44×44 ✅ · **fechar do
toast 20×20** ✗.

⚠️ Com `error.message` proibido, o `digest` virou o **único** dado de diagnóstico, e
continua dez dígitos nus, que leitores de tela leem como cardinal em vez de dígito a
dígito — sobre uma copy que manda **ditar** o código.

## O que foi corrigido — exatamente isto

`error.tsx` (`max-w-full whitespace-normal` no botão do `reset`) e `app-toaster.tsx`
(`closeButtonAriaLabel`). Marcação; **zero mudança visual a 100%**. `eslint` exit 0,
`tsc --noEmit` exit 0.

**Bancadas apagadas e conferidas pela ponta de fora** (`curl`, sem sessão): as 4 rotas de
sonda → 404, o `axe` estático → 404, os 3 protocolos → 404, **controle positivo
`/login` → 200**. Banco limpo (`antes: 3, varrendo 26 orgs → apagou 3 → depois 0 → pela
rota pública: null`). Servidor da 3012 encerrado; nenhuma porta 30xx escutando.
