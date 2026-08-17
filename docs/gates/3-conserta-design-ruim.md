# Gate `conserta-design-ruim` — Sprint 3 da **SPEC-PRE-PENTEST** (A franquia de IA como feature, e o retry do scribe)

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `3-` é
> da `SPEC-PRE-PENTEST` — que **também tem sprint 3**, e é este. A
> `SPEC-ADMIN-OPERACAO` tem o seu próprio, e os dois não se misturam.

- **Data**: 2026-08-17
- **Skill**: `conserta-design-ruim` (mobile-first, contraste, fidelidade ao DS)
- **Árvore**: branch `feat/pre-pentest-s3-franquia-e-retry`, sobre `4826b1d`
- **Modo**: full — o `gates_razao` do sprint diz *"os dois de design porque
  nascem três superfícies novas de tela"*
- **Superfícies auditadas** (as três declaradas, mais uma que ninguém declarou):
  1. **Caixa de bloqueio explicado** — `apps/web/components/scribe/session-client.tsx`, `MethodChooser`
  2. **Aviso de proximidade (75%)** — mesmo arquivo, logo abaixo
  3. **Cartão de FALHOU por franquia** — mesmo arquivo, via `ErrorCard tone="notice"`
  4. ⚠️ **`apps/web/app/(app)/encontros/[sessionId]/page.tsx`** — o celular que
     chega pelo QR e bate no bloqueio. **Não estava na lista de superfícies
     novas**, e anunciava o mesmo fato das outras três sem nenhum sinal de tom.
- **Veredito**: 🟢 **PASSA nas quatro**, depois de **7 correções de polish
  aplicadas por mim** (§3). Antes delas, três das quatro reprovavam. **Zero 🔴.**
  Duas coisas ficaram fora de alcance e estão declaradas no §6 — uma delas é o
  uso com a mão, que nenhum número deste relatório substitui.

---

## 1. Nota metodológica — e a armadilha que se confirmou

Contraste **não** foi lido do código-fonte nem calculado dos hex do
`theme.css`. Foi medido numa **bancada montada dentro da página real do
`next dev`** (`/entrar`, que carrega o `globals.css` compilado), com a marcação
das quatro superfícies reproduzida classe a classe a partir do fonte, e a cor
resolvida por **pintura em canvas 1×1** — o navegador compõe, eu leio o pixel.

**Por que pintar em vez de parsear a string**: a armadilha registrada na
memória deste projeto se confirmou aqui, medida. O `border-warning/40` do
Tailwind v4 **não** compila para `rgba()`:

```
border-warning/40  →  oklab(0.826705 -0.00131336 0.168965 / 0.4)
border-primary/40  →  oklab(0.46073 -0.0950903 0.0288458 / 0.4)
```

Cálculo em cima dessa string crua não dá erro — dá **número errado**, e é assim
que sai 🟡 falso (ou 🟢 falso). A pintura em canvas resolve `oklab()`,
`color(srgb …)` e `color-mix()` sem eu ter de implementar nenhum dos três, e o
`alpha` é composto pelo próprio navegador contra o fundo efetivo (subo a árvore
de ancestrais até achar opacidade 1).

### 1.1 ☠️ A bancada mentiu uma vez, e o que a pegou

**A primeira rodada de re-medição deste gate produziu números falsos**: tudo
`21:1`, claro e escuro **idênticos**, fontes de 16px/18,72px/13,33px. O motivo:
a aba estava em `/login`, que é **404** e não carrega o `globals.css` — nenhuma
classe do Tailwind aplicada, tudo caindo no padrão do navegador. Os números
pareciam plausíveis item a item; só o **conjunto** denunciou (contraste máximo em
tudo, e dois temas com o mesmo valor é impossível).

É o mesmo defeito de bancada que o `2-testar-sistema-features.md` §2.1
documentou no sprint 2, por outra causa.

**O que passou a existir**: uma **sentinela por rodada**, que aborta a medição
se a folha não estiver viva — confere que `--warning-strong` resolve, que
`bg-surface-warning` não é transparente e que `text-small` mede 14px. As duas
rodadas finais (claro e escuro) passaram pela sentinela antes de qualquer
número ser lido.

**Segunda contaminação, pega do mesmo jeito**: a primeira medição de geometria
devolveu o botão em `y=1346` porque o conteúdo da página de login continuava no
DOM **acima** da bancada. Isolados os irmãos (`display:none`) e conferido que o
topo da bancada é `0`, o valor real é `y=679`.

### 1.2 O que é reprodução e o que é reconstrução

A bancada **reconstrói** a marcação; ela não é o componente rodando. Antes de
usar qualquer número, conferi que as **10 strings de classe** que sustentam as
medições estão byte a byte no arquivo atual (`p-6 text-center sm:p-12`,
`w-full sm:w-auto`, `leading-snug`, `underline underline-offset-4`,
`aria-hidden strokeWidth={1.5}`, `border-2 border-primary/40`,
`text-[0.625rem]`, `grid gap-4 sm:grid-cols-2 lg:grid-cols-4`,
`size-12 text-warning-strong`, `variant="warning" role="note"`) e que a ordem
condicional dos cartões está nas linhas 732–733.

⚠️ **Um detalhe que muda número**: o `AlertTitle` traz `leading-none` do DS e o
call-site passa `leading-snug`. Como `cn()` é `tailwind-merge`, **`leading-snug`
substitui** `leading-none`. Na bancada as duas classes coexistiriam e a cascata
decidiria — o que daria entrelinha errada. A bancada usa só `leading-snug`,
replicando o que o `cn()` produz.

### 1.3 ⚠️ Re-medido depois de o código mudar

O `session-client.tsx` mudou **depois** da minha auditoria: o coder aceitou o
meu achado 🟡 #8 e o `toast.error` da franquia virou `toast.warning` (helper
`avisarRecusa`). Como a mudança está no arquivo que sustenta 20 dos 21
cruzamentos, **refiz a medição inteira** em vez de reciclar os números da
primeira passada — `medido_em: 2026-08-17T16:10:47Z`.

Resultado: os 20 cruzamentos anteriores **reproduziram valor por valor**
(o helper não toca marcação), e o 21º melhorou de procedência — ver §2.1.

---

## 2. Contraste — 21 cruzamentos, dois temas, medidos

Requisito: **4,5:1** para texto (WCAG 1.4.3) e **3:1** para elemento não-textual
(1.4.11). Nenhum texto das quatro superfícies é "texto grande" no sentido da
norma, exceto o título de 30px da superfície 3 — que passa pela régua estrita
de qualquer forma.

| # | Cruzamento | Claro | Escuro | Exige | |
|---|---|---|---|---|---|
| 1 | S1/S2 descrição × fundo da caixa (14px/400) | **5,34** | **8,14** | 4,5 | ✅ |
| 2 | S1 título `h3` × fundo da caixa (14px/600) | **5,34** | **8,14** | 4,5 | ✅ |
| 3 | S1 ícone `Ban` × fundo da caixa | **5,34** | **8,14** | 3 | ✅ |
| 4 | S1 link "faça upgrade" × fundo da caixa | **6,09** | **8,43** | 4,5 | ✅ |
| 5 | S1 borda `warning/40` × fundo da página | 1,51 | 2,67 | 3 | ⚠️ §5.3 |
| 6 | S1 fundo tingido × fundo da página | 1,05 | 1,37 | 3 | ⚠️ §5.4 |
| 7 | S2 descrição × fundo da caixa | **5,34** | **8,14** | 4,5 | ✅ |
| 8 | S2 título `h3` × fundo da caixa | **5,34** | **8,14** | 4,5 | ✅ |
| 9 | S2 ícone `TriangleAlert` × fundo da caixa | **5,34** | **8,14** | 3 | ✅ |
| 10 | S3 ícone `Ban` 48px × superfície do cartão | **5,91** | **9,97** | 3 | ✅ |
| 11 | S3 título 30px/700 × superfície | **17,08** | **13,78** | 4,5 | ✅ |
| 12 | S3 descrição × superfície | **9,35** | **10,04** | 4,5 | ✅ |
| 13 | S3 borda notice × fundo da página | 1,51 | 2,67 | 3 | ⚠️ §5.3 |
| 14 | S3 rótulo do botão primário × fundo do botão | **6,74** | **7,93** | 4,5 | ✅ |
| 15 | Cartão bloqueado "Indisponível…" (12px) × superfície | **9,35** | **10,04** | 4,5 | ✅ |
| 16 | Pill "Recomendado" (10px/700) × fundo da pill | **7,30** | **7,21** | 4,5 | ✅ |
| 17 | Cartão do manual: texto × superfície | **9,35** | **10,04** | 4,5 | ✅ |
| 18 | Cartão do manual: rótulo do botão primário | **6,74** | **7,93** | 4,5 | ✅ |
| 19 | Borda de destaque `primary/40` × fundo da página | 1,91 | 2,76 | 3 | ⚠️ §5.3 |
| 20 | S1 link × **texto ao redor** (1.4.1) | 1,14 | 1,04 | 3 | 🟡 §3.3 |
| 21 | `page.tsx` ícone `Ban` × `--bg` | **5,62** | **11,17** | 3 | ✅ |

**Todo texto e todo ícone das quatro superfícies passa AA nos dois temas, com
folga** — o menor valor de texto é 5,34:1 contra um piso de 4,5. Os cinco itens
marcados ⚠️/🟡 não são texto: quatro são borda/fundo (§5.3, §5.4) e um é o
cruzamento link×texto que virou correção (§3.3).

### 2.1 ⚠️ O cruzamento 21 mudou de procedência entre as duas passadas — declarado

Na **primeira passada** o cruzamento 21 no escuro **não** foi lido da folha: o
dev server já estava parado, e eu o **calculei a partir dos tokens**
(`#f0c000` × `#0c100e`, hex puro, sem `color-mix` no caminho), publicando
**11,17** com a etiqueta de "calculado, não medido".

Na **re-medição** ele foi lido da folha compilada e deu **11,17** — o cálculo
concordou até a segunda casa. O número deste relatório é o **medido**.

Registro a história em vez de apagá-la: número que troca de procedência sem
etiqueta é exactamente como esta base publica coisa falsa, e a coincidência dos
dois valores é a razão de eu poder afirmar o de agora — não uma desculpa para
ter afirmado o de antes.

### 2.2 O papel de cada token, conferido no call-site

O B122 é a aritmética de errar **qual** token vai em **qual** papel. Conferido:

| Papel | Token | Por que não o outro |
|---|---|---|
| Texto e ícone da caixa | `--warning-strong` | o `--warning` cru dá ~2,9:1 sobre a superfície tingida no claro e reprovaria |
| Superfície da caixa | `--surface-warning` | é o `color-mix` que o `theme.css:36` nomeou justamente para não ser repetido à mão |
| Borda | `--warning/40` | decoração de contorno, não portadora de estado (§5.3) |

**Zero hardcode de cor** nas quatro superfícies. O único hardcode encontrado é
de **tamanho de fonte**, pré-existente, no §5.1.

---

## 3. As 7 correções que eu apliquei

Todas de polish: nenhuma muda comportamento, nenhuma toca `lib/ai-quota.ts`,
`route.ts` do worker ou qualquer arquivo `*.test.*`. Cada uma tem o antes→depois
**medido**, não estimado.

### 3.1 🟡 A única ação possível estava 244px abaixo da dobra

O achado mais consequente do gate, e o mais invisível numa revisão de código:
em **375×812**, com a franquia esgotada, o `MethodChooser` renderiza a caixa de
aviso e **quatro cartões**, dos quais três não têm botão. O
"Digitar o prontuário" — **a única coisa clicável da tela** — ficava em
**y=1000**, contra uma dobra útil de **756px** (viewport menos a barra de
navegação inferior de 56px do `app-shell`).

A tela cumpria o critério 2 da SPEC no DOM e **o enterrava no pixel**: o médico
com paciente na sala rolava 1,3 tela passando por três cartões que repetem a
mesma frase para achar a saída.

**Correção**: com `aiBlocked`, o cartão do registro manual é o **primeiro** da
grade (reordenação real de DOM, não `order` de CSS — visual e leitura seguem
na mesma sequência, WCAG 1.3.2).

| | antes | depois |
|---|---|---|
| y do topo do botão | 1000 | **679** |
| base do botão × dobra (375×812) | 267px abaixo | **33px acima** ✅ |
| alvo de toque | 307×44 | 307×44 (inalterado) |

⚠️ **Em 375×667 (iPhone SE) não ficou resolvido** — §6.1, com os dois números.

### 3.2 🟡 Hierarquia invertida no estado bloqueado

O cartão "Pelo celular" mantinha `border-2 border-primary/40` **e** o selo
"Recomendado" enquanto a própria tela declarava a opção indisponível; a única
ação viável era um botão `secondary`. **Correção**: com `aiBlocked` o selo e o
destaque saem do cartão morto e vão para o do manual, cujo botão passa a
`primary`. A regra do DS §2.1 ("um primário por tela/seção") continua valendo —
os outros três cartões não têm botão nenhum nesse estado.

### 3.3 🟡 Link identificado só por matiz sobre o âmbar

O link de upgrade **mudou de fundo neste sprint** (saiu do `Alert` cinza para o
âmbar) e ninguém remediu o par. Contra o **texto ao redor**: **1,14:1 no claro
e 1,04:1 no escuro** — mesma luminosidade, distinguidos só por matiz, e o
sublinhado só existia no `hover`. **No celular não há hover**, e esta é a tela
que se usa no celular.

Foi o achado que mais perto chegou de 🔴; ficou 🟡 porque o `font-semibold` é um
segundo sinal não-cromático sempre presente. **Correção**: sublinhado
permanente (`underline underline-offset-4`), que é o que o call-site de
referência do admin (`api-cost-block.tsx`) já fazia.

### 3.4 🟡 `p-12` incondicional no `ErrorCard`

48px de padding é medida de desktop. Em 375px o cartão tem 343px, então
sobravam **245px de coluna útil**: o título de 30px quebrava em **4 linhas** e a
ação primária, com `whitespace-nowrap`, media **318px dentro de uma área de
247px** — vazava a folga inteira e chegava a 12px da borda.

**Correção**: `p-6 sm:p-12` (24px é o padding de card do DS §1.3; do `sm` para
cima nada muda) + `w-full sm:w-auto` no botão.

| | antes | depois |
|---|---|---|
| padding | 48px | **24px** (≥`sm`: 48px) |
| coluna útil do texto | 245px | **293px** |
| linhas do título | 4 | **3** |
| altura do cartão | 456px | **374px** |
| largura do botão | 318px (não cabia) | **293px, cabe** ✅ |
| rolagem horizontal | não | não |

Beneficia de carona os outros três `ErrorCard` do arquivo (sem permissão,
processamento falhou, consulta descartada).

### 3.5 🟡 `leading-none` em título que quebra

O `AlertTitle` do DS traz `leading-none`, que serve título de uma linha. Em
375px o título da caixa quebra em **duas**, e a entrelinha de 14px para fonte de
14px encosta as linhas: **28px de altura**. **Remendo local** (`leading-snug`):
entrelinha **19,25px**, altura **39px**. A correção definitiva é no DS — §6.3.

### 3.6 🟡 Ícone decorativo sem `aria-hidden`

Detalhado no gate irmão (`3-acessibilidade.md` §2.1), com a contagem do
repositório.

### 3.7 🟡 A quarta superfície não tinha sinal de tom

`page.tsx` anunciava a franquia esgotada só em texto, enquanto as outras três
carregam o par âmbar + `Ban`. **Correção**: ícone `Ban` em `--warning-strong`
(cruzamento 21: 5,62:1 claro / 11,17:1 escuro).

---

## 4. O julgamento de design do coder: `warning`+`Ban` está CERTO

Registro a régua para que a próxima sessão **não re-decida** isto.

O coder escolheu `Alert variant="warning"` + ícone `Ban` em vez de
`danger`/`TriangleAlert`, invocando a D78 ("franquia esgotada é feature de
produto, não erro de sistema"). **Aprovado**, por quatro razões nesta ordem:

1. **Não há objeção de acessibilidade a nenhuma das duas escolhas**, porque o
   tom nunca é o único portador do significado: o título diz em texto o que
   aconteceu. A WCAG 1.4.1 está satisfeita nos dois casos — então a escolha é
   de produto, e aí a decisão registrada manda.
2. ⚠️ **O mapa "Falhou → danger" do DS não se aplica aqui.** Ele está no
   `design-system-app.md` §2.1 e governa o **badge de status do prontuário**
   (timeline, pill de estado) — não o cartão que **explica** um bloqueio. A
   sessão está em `FALHOU` no banco, mas a tela não está reportando defeito.
   Aplicar aquele mapa aqui seria ler a régua errada.
3. **O teste que separa os dois tons**: existe algo a investigar? Não. Há
   defeito a consertar? Não. `warning` = "atenção" (DS §1.1) é o papel exato.
   Vermelho de erro num bloqueio previsto e explicado manda o médico procurar
   defeito onde não há — que é o custo concreto, não estético.
4. **Ficou consistente nas três** — e era inconsistente numa **quarta** (§3.7) e
   num **quinto canal** (o toast, §4.1).

### 4.1 O quinto lugar, que era a única contradição — e foi consertado

O meu achado 🟡 #8: `mensagemDeRecusa` saía por `toast.error`. O sonner anuncia
esse canal como erro (`richColors` pinta de vermelho, o leitor de tela ouve
"erro"), então o mesmo fato era aviso em quatro lugares e **erro no quinto**.

**Aceito e consertado pelo coder** (`session-client.tsx:362`, helper
`avisarRecusa`): franquia sai por `toast.warning`, e `"Sessão não encontrada."`
continua em `toast.error`, porque é erro. ⚠️ **O mock de `sonner` foi ampliado
em vez de a asserção ser dobrada** — que é a razão pela qual eu **não** apliquei
esta correção sozinho: mudar o canal com o mock expondo só `{ success, error }`
derrubaria três casos do `qa-tester`, e teste que se dobra à implementação é
como esta base ganhou sete travas cegas.

⚠️ **O pixel do toast continua NÃO MEDIDO** — §6.2.

---

## 5. O que eu NÃO corrigi, e por quê (🔵 pré-existentes, medidos)

### 5.1 Hardcode de tamanho de fonte na pill "Recomendado"
`text-[0.625rem]` = **10px**, valor arbitrário fora da escala nomeada, e
**abaixo do piso de 12px** que o `theme.css` declara com estas palavras:
*"⚠️ 12px É O PISO, e ele não desce"*. Contraste está OK (7,30 / 7,21). É
pré-existente e fora do escopo do sprint; entra como dívida.

### 5.2 `text-xs`/`text-sm` em vez de `text-caption`/`text-small`
Os quatro cartões escolhem nível de texto pela escala **padrão do Tailwind**,
que é exactamente o que o docblock do `theme.css` proíbe e o que o **B158**
nomeou tokens para resolver. Pré-existente, não introduzido aqui.

### 5.3 As bordas translúcidas do DS não alcançam 3:1
`warning/40` 1,51 (claro) / 2,67 (escuro) · `primary/40` 1,91 / 2,76 ·
`danger/40` **2,07** (claro, medido para comparação). **Nenhuma é violação**: o
tom nunca é o único portador (há ícone com forma e título em texto), e a WCAG
1.4.11 cobre o que é necessário para *identificar* componente e estado. E é
receita do DS repetida em todo o app — **não é regressão deste sprint**, é
dívida do dono da paleta.

### 5.4 No claro, a caixa de aviso quase não se lê como caixa
`--surface-warning` fica a **1,05:1** do fundo da página (#f8f3e7 × #f7faf5) e a
borda a 1,51:1. Quem carrega o aviso no tema claro é a **cor do texto**, não a
caixa. Mexer nisso é recalibrar o token para todos os `Alert` do monorepo —
dívida do DS, não polish de call-site.

### 5.5 `isMobile` nasce `false`
No celular, o cartão monta o ramo de desktop no primeiro render e o `PairingQr`
**chega a pedir um token de pareamento** antes de o efeito trocar para "Gravar
neste aparelho". É comportamento, pré-existente, e não toquei.

### 5.6 O celular bloqueado é um beco sem saída
A superfície 4 não tem controle nenhum, só a instrução "volte ao computador".
Está **correto** (o aparelho não pareou, não tem acesso à action), mas quem está
com o celular na mão não tem o que tocar.

---

## 6. ⚠️ O que este gate NÃO cobriu

### 6.1 O iPhone SE continua com a ação abaixo da dobra
Em **375×667**, dobra útil de **611px**: o topo do botão fica **68px** abaixo
dela e a base **112px** — os dois números medidos, e eles medem coisas
diferentes (topo × base), o que importa dizer porque é o tipo de número que
troca de sentido em silêncio. Melhorou muito (era **389px** de topo antes da
correção), mas **não zerou**.

Zerar exige **colapsar os três cartões bloqueados** numa linha só, o que é
arquitetura de informação — não polish. Fica para o `design`/`frontend-developer`.
**Decisão do coordenador: aceitar assim neste sprint.**

### 6.2 O toast não foi medido em pixel — nem antes nem depois
Tentei **duas vezes**. O `AppToaster` está no layout raiz, mas na página
acessível sem sessão o `[data-sonner-toaster]` **não está no DOM** e a folha do
sonner tem **zero regras carregadas** (conferido varrendo
`document.styleSheets`). Além disso o `toastOptions.style` inline do
`AppToaster` disputa com o `richColors` por precedência, e essa disputa só se
resolve com o componente montado.

Então: a correção do §4.1 está certa **no canal** (verificável no código e no
que o leitor de tela anuncia) e **não verificada no pixel**. Não escrevo "passa"
no que não medi. Medir exige sessão autenticada no `apps/web`.

### 6.3 O `leading-none` do DS segue lá
Remendei os dois call-sites deste sprint. A correção de verdade é em
`packages/ui/src/alert.tsx` e vale para **todo** `Alert` com título longo do
monorepo — não fiz porque mexe em ~20 call-sites e obrigaria a rodar `ui` +
`admin` + `web`, fora do mandato deste gate.

### 6.4 O uso com a mão, num aparelho de verdade
**Eu medi geometria e cor. Não medi uso.** Abrir a tela de bloqueio num celular
real e confirmar que "Digitar o prontuário" é a primeira coisa que o dedo
encontra é passo humano, e ele não foi feito. O sprint 1 desta SPEC deixou uma
lacuna da mesma natureza (a medição de FOCO do B64, que o painel com 2FA
impediu) e ela está registrada; esta vai registrada junto.

### 6.5 Densidade em zoom de 200% e com fonte do sistema aumentada
Não medido. O público inclui médico de 50+ com baixa visão, e a tela de bloqueio
já é a mais alta do fluxo.

---

## 7. Suítes, no fecho do gate

Números do coordenador, medidos por ele depois das correções F1/F4 do coder:

| Pacote | Resultado |
|---|---|
| `web` | **50 Test Files (49 passed + 1 skipped)** · **526 tests (520 passed + 6 skipped)** |
| `@repo/core` | 578 |
| `@repo/contracts` | 488 |
| `admin` | 1204 |
| `@repo/db` | 26 (+104 skipped) |
| `@repo/ui` | 92 |

`check-types` e `lint` limpos · `pnpm lint` da raiz 7/7 · `check-fuso.mjs` ✓.

> ⚠️ **Errata (17/08/2026), acrescentada ao fechamento — a linha acima fica como
> foi escrita, mas está com o escopo errado.** "`check-types` limpo" valia para os
> pacotes rodados (`web`, `core`, `contracts`, `admin`), não para o monorepo:
> `pnpm check-types` na raiz dá **6 successful, 8 total**, com `site#check-types`
> reprovando por `TS2307: Cannot find module '@sentry/nextjs'` (symlink pendurado
> de um install de 04/08 — **anterior a este sprint**, e `apps/site` não tem uma
> linha tocada aqui). Registrado como **B371**.
> A afirmação sem escopo foi minha, não de quem rodou este gate. Ela fica visível
> em vez de apagada porque afirmação falsa corrigida em silêncio é o padrão
> B100/B70/B336, que esta SPEC existe para não repetir.

⚠️ **`Test Files` é a coluna que importa**, não a contagem de casos: no sprint 2
um transform quebrado fez 21 casos desaparecerem com o resumo verde. Nas minhas
três execuções durante a auditoria (12:35, 12:39, 12:42) `Test Files` **nunca
desceu** e não houve vermelho — a suíte cresceu de 46 para 49 arquivos porque o
`qa-tester` escrevia em paralelo, e o crescimento é dele, não meu.
