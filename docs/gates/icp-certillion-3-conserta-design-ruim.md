# Gate `conserta-design-ruim` — Sprint 3 da `SPEC-ICP-CERTILLION`

> Rodado em **26/08/2026**, modo **full**, pelo agente `design-review`.
> Branch `dev`.
>
> ⚠️ **NÃO HÁ COMMIT PARA AVALIAR.** O trabalho do sprint 3 está inteiro na
> **árvore de trabalho**: `apps/web/app/(public)/` e `apps/web/lib/pdf-medical.ts`
> são **untracked**, e `packages/contracts/src/signature.ts` está **modificado**.
> O `HEAD` (`45a538a`, *"o prompt do sprint 3"*) **não contém uma linha** da
> superfície auditada. O veredito abaixo vale contra a ÁRVORE em 26/08/2026 —
> e isso é uma fraqueza da prova, não um detalhe: qualquer edição posterior o
> invalida. O sprint 2 pôde dizer "vale contra `32d05f7`"; este não pode.
>
> `git status` no **início**: 9 modificados + 8 untracked (o sprint + os 4 gates
> anteriores). No **fim**: os mesmos, mais **3 arquivos tocados por mim**
> (lista em "O que foi corrigido"). Nenhum arquivo de bancada sobrou.
>
> ⚠️ **O gate `acessibilidade` rodava EM PARALELO no mesmo dev server** — os
> `sonda-a11y-icp3-*` no log e em `packages/db/scripts/` são dele, não meus.
> Reusei a porta 3000 como mandado e usei prefixo próprio (`sonda-design-icp3`).
> Não toquei em nada com prefixo `a11y`.
>
> 🔴 **E ele EDITOU OS TRÊS ARQUIVOS enquanto eu escrevia este relatório** —
> `<header>` virou `<div>` em `page.tsx`, e `not-found.tsx` e `error.tsx`
> ganharam `<title>` próprio. Por isso **rodei uma 2ª rodada de medição inteira**
> em vez de publicar o que já estava escrito: um dos meus achados (o `<title>`
> do 404 e do erro) **deixou de existir** no meio da sessão, e publicá-lo teria
> sido exatamente o *"número escrito antes da última medição"* que o `AGENTS.md`
> proíbe. **Todos os números abaixo são da 2ª rodada**, contra a árvore com as
> edições do gate de acessibilidade já dentro.
>
> Escopo: `verificar/[protocolo]/page.tsx` · `verificar/not-found.tsx` ·
> `(public)/error.tsx` · `COPY_VERIFICACAO` em `packages/contracts/src/signature.ts`.

## Veredito

🔴 **REPROVA — 2 achados 🔴 abertos, os dois na razão de existir da feature.**

- 🔴 **2 abertos, com dono designado (`design` + dono do produto)** — a situação
  da assinatura **não tem hierarquia nenhuma** (o selo 🔴 é geometricamente
  IDÊNTICO ao ✅), e o estado ⚪ **não diz ao farmacêutico o que fazer** apesar
  de ser o estado padrão de todo documento recém-emitido.
- 🟡 **1 corrigido** — o logo da Zyma caía **139,4px fora** do alinhamento da
  página, nas três telas.
- 🟡 **2 reportados, NÃO corrigidos** — os três selos abaixo do piso de 1,28 no
  tema claro (componente compartilhado); o `Badge` esticado a 343px (entrelaçado
  com o 🔴 1: mexer agora atropelaria a decisão de `design`).
- 🔵 **3 reportados** — `gap` divergente na família, ausência de `loading.tsx`,
  e a copy do selo ✅.
- ⚪ **1 achado que morreu durante a sessão** — o `<title>` do 404 e do erro,
  achado na 1ª rodada e **corrigido pelo gate `acessibilidade`** antes de eu
  publicar. Registrado abaixo como resolvido, com o número novo medido, porque
  achado que some sem explicação vira dúvida na próxima sessão.

**Por que 🔴 e não 🟡 com ressalva.** A pergunta que este gate recebeu foi
literal: *"o estado 🔴 é inequívoco a um metro de distância, ou parece só mais um
selo?"*. A resposta **medida** é que ele não só parece — ele **é**: mesma caixa
(343×20px), mesma fonte (12px/600), mesma posição (y=132,8), e uma área tingida
com **menos** separação do fundo que a do estado ✅ (1,45:1 contra 1,70:1 no
escuro). A D68 pôs esse selo como a defesa contra receita de teste circulando.
Uma defesa que se distingue da aprovação **só pelo matiz, a 12px**, não é defesa.

⚠️ **Os dois 🔴 são decisão de DIREÇÃO, e por regra do meu papel eu não os
executo**: exigem trocar o bloco de selo por um tratamento de alerta (DS §2.9) e
escrever uma frase de produto sobre aceitar ou não um documento — a segunda tem
consequência legal. Reportados com a correção proposta e o número ao lado.

**AC-3.2.6 e AC-3.3.6 ("375px verificado")**: a metade de 375px está **provada e
medida** por este relatório, nas três telas, mais 320px de folga. A metade de
acessibilidade do AC-3.3.6 é do gate `acessibilidade`, que rodou em paralelo.

## Como foi medido — e por que não de outro jeito

☠️ *"Trava de geometria lida do FONTE aprova a geometria errada"* — regra
permanente do `AGENTS.md`, com três reincidências. **Nenhum número deste
relatório vem de recalcular classe do arquivo.** Todos vêm de
`getBoundingClientRect()` e `getComputedStyle()` contra a **folha compilada** do
dev server (`preview_start`, name `web`, porta 3000 reusada), com viewport
emulado a 375×812 e a 320×800.

Este achado é a prova de que a régua é necessária: o logo tem
`className="h-7 w-auto"`. Lido do fonte, "altura 28, largura automática" **está
certo** — e a conta que qualquer um faria (viewBox 300×110 → ~76px de largura)
dá o número certo pelo motivo errado. Na tela a caixa media **343px**, porque o
`flex-col` pai estica o filho, e o `preserveAspectRatio` padrão então
**centraliza a arte dentro da caixa esticada**. Só a medição vê isso.

**A bancada de cor teve DOIS cuidados, e o primeiro pegou um erro meu:**

1. **Conversão de espaço de cor.** Os fundos dos selos vêm de `color-mix()` e o
   Chrome os devolve como `color(srgb 0.967529 0.892235 0.892235)`. Calcular
   contraste sobre essa string dá 🟡 falso — armadilha registrada no projeto.
   A bancada pinta **toda** cor num canvas 1×1 e lê o pixel, o que normaliza
   `oklab()`, `color(srgb …)`, `color-mix()` e `rgba()` de uma vez.
   **Aferida antes de usar**: branco×preto = **21,00** exato; `rgba(0,0,0,0)`
   devolve alfa **0**; as três notações resolvem.

2. **Transição morta antes de ler cor.** Lição da **B420** (🟡 falso de 3,40:1
   que era 8,43:1 com as transições mortas). Injetei
   `*{transition:none!important;animation:none!important}` e **conferi**:
   `getAnimations().length` somava **0** em toda a página no momento da leitura.

### ☠️ O erro que a própria bancada quase me fez publicar

A **primeira** versão do conversor pré-pintava o pixel de preto antes de aplicar
a cor, para depois ler o alfa. Com isso `rgba(0,0,0,0)` (transparente) voltava
como **preto opaco** — e a primeira leitura do fundo da página deu
`rgb(0,0,0)`, preto puro, em vez do token `--bg`. Isso teria virado um achado
🔴 falso do tipo mais caro: *"a rota pública não aplica o token de fundo"*.
Refeita sem o pré-preenchimento, a medição dá **#0c100e**, que é exatamente
`--bg` do tema escuro. **Nenhum número da v1 sobreviveu neste relatório.**

### Como o estado de ERRO foi medido de verdade

Não existe caminho de exceção alcançável na rota de verificação sem mexer na
lógica dela — e mexer na lógica não é papel deste gate. Byte nulo no protocolo
(`/verificar/a%00b`) dá **404**, não erro.

Em vez de **injetar marcação** e medir uma aproximação, criei uma rota
descartável que lança de propósito, para o error boundary **real** de
`(public)/error.tsx` montar com a folha compilada e o `Button` real. Detalhe que
custou uma rodada: a primeira tentativa se chamava `__sonda-erro-design` e
**nunca virou rota** — pasta com `_` é *private folder* no App Router. E a
segunda, fora de `verificar/`, foi **redirecionada para `/login`** pelo
`proxy.ts` (o negative lookahead só libera `p/` e `verificar/`). A medição saiu
com a rota sob `verificar/`, devolvendo **500**. A rota foi **apagada** e a
remoção conferida (`404` depois).

### Os dados de teste, e a conferência que quase passou uma mentira

Semeei 4 documentos com prefixo `sonda-design-icp3` (um por situação, mais um de
texto longo), escrevendo **só pelo papel `zyma_app`** (`DATABASE_URL` do
`packages/db/.env`).

☠️ **A primeira limpeza reportou sucesso e não apagou nada.** O `DELETE` e o
`COUNT` rodaram pelo client base, **sem tenant**. `Document` tem FORCE RLS: sem
o GUC o predicado é `NULL`, o `DELETE` casa com **zero linhas** e o `COUNT`
devolve **zero** — a saída literal foi `apagados: 0 / RESTAM (tem que ser 0): 0`,
que **parece** confirmação de limpeza. É a regra do `AGENTS.md` em ato: *papel
errado numa tabela com RLS não dá 403, dá zero, sem erro*.

Quem desmentiu foi uma conferência por **outro mecanismo**: a rota pública ainda
devolvia **200** nos quatro protocolos. Refeita sob `withTenant`:
`apagados: 4`, e a rota passou a devolver **404** nos quatro. **É esse segundo
número que vale** — o primeiro era a RLS mentindo.

---

## 🔴 Achado 1 — o selo que decide se a receita vale é indistinguível do que diz que ela vale

**Onde**: `verificar/[protocolo]/page.tsx:139` (`<Badge variant={VARIANTE[situacao]}>`).

Medido a 375px, com a folha compilada, nos dois temas:

| | ✅ `success` | 🔴 `danger` | ⚪ `neutral` |
|---|---|---|---|
| caixa | **343×20px** | **343×20px** | **343×20px** |
| fonte | **12px / 600** | **12px / 600** | **12px / 600** |
| topo (y) | **132,8** | **132,8** | **132,8** |
| fundo do selo × página (escuro) | **1,70:1** | **1,45:1** | 1,57:1 |
| fundo do selo × página (claro) | 1,13:1 | **1,16:1** | 1,22:1 |

**São a mesma coisa.** Mesma caixa, mesma fonte, mesmo peso, mesma posição no
scroll. O que separa "aceite esta receita" de "NÃO aceite esta receita" é o
**matiz** — e, no escuro, o estado que precisa gritar tem **menos** área de
separação que o estado que aprova (1,45 contra 1,70).

**E a hierarquia da página está invertida.** Medido, do maior para o menor:

| elemento | fonte | cor | o farmacêutico precisa? |
|---|---|---|---|
| `h1` "Verificação de documento" | **24px / 700** | `--text` (15,44:1) | não — ele já sabe onde está |
| valores (`dd`): "Receita", "J. S.", data | 16px / 500 | `--text` (16,93:1) | sim, depois de decidir |
| **descrição da situação** | 16px / 400 | **`--text-2`** | **é a instrução** |
| **selo da situação** | **12px / 600** | tinta do matiz | **é a decisão** |

A frase que carrega a ordem — *"Não o aceite como receita, atestado ou pedido de
exame."* — é renderizada em **`--text-2`**, e a bancada provou que é
**exatamente a mesma cor** da nota de rodapé jurídica e dos rótulos de campo:
`#bfc9c1` nos três, no escuro (`iguais: true`). Nada nesta página é estilizado
segundo o quanto importa.

**Consequência**: de pé no balcão, a um metro, o que salta é o título da página
— a informação mais inútil da tela — ao dobro do tamanho do veredito.

**Correção proposta (NÃO aplicada — é direção, não polish)**: o bloco da
situação deixa de ser `Badge` e vira um **Alert/Banner** do DS §2.9 (*"avisos
persistentes"*), com ícone (`[&_svg]:size-3` já existe no `Badge`, e o DS §2.4
prevê ícone à esquerda), o selo em tamanho de título e a instrução em `--text`
com peso, não em `--text-2`. Dono: **`design`**.

---

## 🔴 Achado 2 — o estado ⚪ é o padrão de todo documento emitido, e não diz o que fazer

**Onde**: `COPY_VERIFICACAO.semAssinatura` (`packages/contracts/src/signature.ts:392-396`).

O texto é: *"Este documento foi emitido pela Zyma, mas ainda não recebeu
assinatura digital."* — e para aí. Nunca diz se pode ser aceito.

**Por que isso é 🔴 e não uma observação de copy**: eu supus que fosse um estado
de borda, fui ao código e **é o estado padrão**. Em
`apps/web/lib/actions/documents.ts`:

- linha **108**: o protocolo é gerado;
- linha **111**: o **PDF com o QR já impresso** é renderizado;
- linha **125**: o PDF vai para o storage;
- linhas **128-140**: a linha é criada **sem `signatureStatus`** → default
  `NAO_ASSINADO`.

Ou seja: **todo documento nasce com o QR impresso e sem assinatura.** O médico
que emite e imprime/envia na hora põe na mão do paciente um QR que cai em ⚪.
Não é hipótese — é a ordem do fluxo, e o comentário do próprio arquivo explica
por que ela não pode mudar (o PDF assinado é imutável, invariante 6).

**E a consequência para o farmacêutico é a mesma do 🔴.** O rodapé do próprio
PDF cita a **Resolução CFM nº 2.381/2024** (`apps/web/lib/pdf.ts:167`), sob a
qual receita eletrônica sem assinatura não é dispensável. Então ⚪ e 🔴
significam a mesma coisa na prática — *não dispense* — mas:

| | 🔴 `sem-validade` | ⚪ `sem-assinatura` |
|---|---|---|
| diz o que fazer? | **sim**: *"Não o aceite como receita, atestado ou pedido de exame."* | **não diz nada** |
| variante | `danger` | `neutral` (cinza) |
| separação do fundo (claro) | 1,16:1 | 1,22:1 |

Um cinza neutro com texto que não instrui lê como *"tudo bem, só um aviso"*.

**Correção proposta (NÃO aplicada)**: `semAssinatura.descricao` ganha a frase de
ação, no mesmo padrão da irmã. ⚠️ **Não escrevi a frase**: a redação afirma o que
o farmacêutico deve fazer diante da CFM 2.381/2024 e isso é decisão do **dono do
produto**, não minha. Se a decisão for que ⚪ também barra, a variante deve subir
de `neutral` para `warning` (a única do `Badge` já calibrada para aviso — 24%,
ver B159), e vira o mesmo item de direção do 🔴 1.

---

## 🟡 Achado 3 — o logo caía 139,4px fora do alinhamento, nas três telas (CORRIGIDO)

**Onde**: as três — `page.tsx:123`, `not-found.tsx:21`, `error.tsx:42`.

`<ZymaLogo className="h-7 w-auto text-primary" />` como filho direto de um
`flex flex-col`. O `align-items` resolve para `normal` (= *stretch*), o SVG não
tem `width`/`height` intrínsecos, então a **caixa** vira a largura toda; e o
`preserveAspectRatio` padrão (`xMidYMid meet`) então **centraliza a arte** dentro
dela. Resultado: logo boiando no meio, com o `h1` e a lista rentes à esquerda.

Medido a 375px, **antes**:

| | caixa do `<svg>` | tinta na tela | `h1` / `dt` |
|---|---|---|---|
| as três telas | x=16, **w=343** | **x=155,4** (w=58,7) | x=**16** |

**Desalinhamento: 139,4px.**

Que era acidente e não escolha, o próprio repositório prova: os outros dois
lugares que põem o `ZymaLogo` direto num `flex-col` **declaram** a intenção —
`auth-shell.tsx:23` usa `self-start`, e `share-access.tsx:39,87` usa
`self-center`. As três telas novas não declaram nada, e o resultado *parece*
`self-center` por acidente — mas centraliza **só o logo**, deixando todo o resto
à esquerda. Não é nenhum dos dois padrões: é a ausência dos dois.

⚠️ E `share-access.tsx` é justamente a tela que o `ui_referencia` da SPEC mandou
espelhar.

**CORRIGIDO** — `self-start` nas três (alinha com o `h1`, que é o padrão desta
página). Medido **depois**, nas três telas, **na 2ª rodada** — isto é, já com o
`<header>` trocado por `<div>` pelo gate `acessibilidade`, que mexeu exatamente
neste bloco:

| | caixa do `<svg>` | tinta na tela | `h1` |
|---|---|---|---|
| sucesso · 404 · erro | x=16, **w=76,4** | **x=22,1** | x=**16** |

Os 6,1px que restam são o `translate(8,15)` interno do próprio SVG — padding
dentro da arte, idêntico em todo uso do logo no produto. **`overflowX` = 0 nas
três, depois da correção.**

---

## Reportado, NÃO corrigido

### 🟡 R1 — no tema claro os três selos ficam abaixo do piso de 1,28 que o projeto fixou

O `Badge` monta o fundo com `color-mix(in srgb, <cor> N%, var(--surface))`.
`--surface` é **#ffffff**. Mas esta página **não tem `Card`** — o selo pousa
direto no `--bg` (**#f7faf5**). O componente foi calibrado para uma superfície
que aqui não existe.

Medido, fundo do selo × fundo da página, tema **claro**:

| variante | medido | piso do projeto |
|---|---|---|
| `success` | **1,13:1** | 1,28 (B53) |
| `danger` | **1,16:1** | 1,29 (B159) |
| `neutral` | **1,22:1** | 1,28 (B53) |

No tema **escuro** os três passam (1,70 / 1,45 / 1,57).

⛔ **Não é falha WCAG** — o texto passa AA em todos os seis pares (tabela
adiante), e a 1.4.11 não alcança decoração de rótulo. É o mesmo sintoma que a
B53 e a B159 corrigiram: pílula que não se distingue do fundo lê como texto
solto e perde a função de saltar.

**Não corrigi porque a correção não é minha**: `packages/ui/src/badge.tsx` é
componente compartilhado, e as porcentagens de mistura têm teto medido — a B159
registra que subir `warning` de 24% para 28% derruba o texto para 4,39 e
**reprova a AA**. Mexer nos mixes daqui afeta todas as telas do app. A saída
provável é estrutural (envolver o bloco num `Card`, que é o que a tela-espelho
`share-access.tsx` faz), e isso é a mesma decisão do 🔴 1. Dono: **`design`**.

### 🟡 R2 — o `Badge` está esticado a 343px pelo mesmo acidente do logo

`Badge` é `inline-flex` + `rounded-full` — desenhado para **abraçar** o texto, e
é assim que ele aparece em todo o resto do produto. Aqui, filho direto do
`flex-col` sem `self-*`, ele estica.

Medido a 375px: caixa **343px**, texto **123,9px** — sobram **219,1px** de tinta
vazia. Com `self-start`, a caixa vai a **143,9px** (medido, aplicando e
revertendo na página viva).

**Não corrigi de propósito.** É polish e caberia a mim, mas está entrelaçado com
o 🔴 1: encolher a área tingida **agora** reduziria a massa visual justamente do
estado que já é fraco demais, e atropelaria a decisão de `design` sobre trocar o
selo por um alerta. Fica registrado com o número e a correção pronta, para sair
junto com a decisão do 🔴 1.

### 🔵 R3 — a família tem `gap` divergente

Medido (`rowGap` computado do `<main>`):

| tela | `gap` | classe |
|---|---|---|
| sucesso | **24px** | `gap-6` |
| 404 | **16px** | `gap-4` |
| erro | **16px** | `gap-4` |

`padding` (16px), `max-width` (512px) e o `h1` (`text-h2`, 24px medido) batem nas
três. Só o `gap` diverge. Não corrigi porque não consigo ver o pixel neste
ambiente (o painel do navegador não compõe frames aqui) e porque em `error.tsx`
há um `mt-2` no botão que existe para compensar o `gap` menor — mexer no `gap`
sem enxergar o resultado troca um desalinhamento por outro. Direção (24 ou 16) é
1 linha por arquivo, para quem puder olhar.

### 🔵 R4 — não existe `loading.tsx` em `(public)`

O baseline `detalhe` da feature 3.3 pede, textualmente, *"estados de carregando,
vazio, erro e sucesso"*. Vazio (404), erro e sucesso existem e foram medidos.
**Carregando não existe**: `find` em `(public)` devolve zero `loading.tsx`,
enquanto `(app)` tem **cinco**.

A rota é `force-dynamic` e faz duas consultas ao banco. No dev server, em
localhost, o `application-code` mediu **276–436ms** por request. O leitor está em
rede móvel, de pé num balcão: até o servidor responder, ele olha uma tela em
branco sem nenhum sinal de que algo está acontecendo. Um `loading.tsx` com
skeleton (DS §2.9) é barato e é o padrão que o resto do app já segue.

### ⚪ R5 — o `<title>` do 404 e do erro · **RESOLVIDO durante a sessão, não por mim**

Achado na 1ª rodada, medido na aba:

| tela | 1ª rodada | 2ª rodada (agora) |
|---|---|---|
| sucesso | `Verificação de documento \| Zyma` ✅ | `Verificação de documento \| Zyma` ✅ |
| 404 | `Verificação de documento \| Zyma` — a aba afirmava a verificação numa tela que diz "não encontrado" | **`Documento não encontrado \| Zyma`** ✅ |
| erro | `Zyma \| Menos tela, mais paciente` — copy de marketing sobre uma tela de falha | **`Não foi possível carregar esta página \| Zyma`** ✅ |

O gate `acessibilidade` chegou ao mesmo defeito por outro caminho (WCAG 2.4.2,
Página Intitulada) e o corrigiu com `<title>` içado pelo React 19 — a saída que
contorna o fato de `not-found.tsx` e `error.tsx` não aceitarem `export const
metadata`. **Conferido por medição, não por leitura do diff**: recriei a rota que
lança e li `document.title` nas duas telas.

O do sucesso está certo desde o início e **confirma o comentário do arquivo**:
sem sufixo duplo, o `template` do layout raiz aplicou uma vez só.

### 🔵 R6 — copy: o selo ✅ responde com o nome de uma norma, não com um veredito

`COPY_VERIFICACAO.valido.selo` = **"Assinatura ICP-Brasil"**.

A pergunta que o farmacêutico tem é *"posso aceitar?"*. Os outros dois selos
respondem a ela ("Sem validade jurídica", "Sem assinatura digital"); este
responde com o **nome do padrão técnico**. Ele não está errado nem é ilegível
para o público — farmacêutico convive com ICP-Brasil —, mas é o único dos três
que exige uma inferência a mais, e é o que mais aparece.

Sugestão: que o selo dê o veredito e a norma vire credencial —
p. ex. *"Assinatura válida — ICP-Brasil"*. A descrição já está boa e não precisa
mudar. Dono: `design` / copy.

**O resto da copy está bem calibrado para leigo**, e vale registrar o que
funciona: `semValidade` é o melhor texto da tela porque **não para no
diagnóstico** — dá a ordem (*"Não o aceite como receita, atestado ou pedido de
exame."*). É por isso que "validade jurídica" comunica aqui: sozinha a expressão
seria abstrata; colada à instrução, ela decide. Os rótulos ("Tipo de documento",
"Paciente", "Profissional", "Emitido em") são planos e sem jargão, e a
`notaDeRodape` delimita com honestidade o que a página não faz.

---

## O que foi CORRIGIDO — arquivo por arquivo

| arquivo | mudança | natureza |
|---|---|---|
| `apps/web/app/(public)/verificar/[protocolo]/page.tsx` | `self-start` na classe do `ZymaLogo` + comentário com a medição | só CSS |
| `apps/web/app/(public)/verificar/not-found.tsx` | idem | só CSS |
| `apps/web/app/(public)/error.tsx` | idem | só CSS |

**Nada além disso foi tocado.** Nenhuma mudança de lógica, de dados ou da camada
de acesso; nenhum arquivo de `packages/`; nenhuma linha de comportamento.

**Conferido depois das três edições, e RECONFERIDO na 2ª rodada** — ou seja,
contra a árvore que já tem as minhas mudanças **e** as do gate `acessibilidade`:

- `npx tsc --noEmit` em `apps/web` → **exit 0**
- `npx eslint` nos três arquivos, `--max-warnings 0` → **exit 0**
- `npx vitest run test/verificacao-rota-publica.test.tsx` → **16/16 verdes**
- nenhuma trava lê essas classes (`grep` por `w-auto|ZymaLogo|self-start` em
  `apps/web/test/` e `packages/ui/test/` → vazio), então o verde não é
  circular: a suíte não sabe da mudança, ela só continua passando.

---

## Estado final medido — 375px e 320px

Nas três telas, **depois** das correções e **já com as edições do gate
`acessibilidade` dentro** (medido por último, como a regra manda):

| | 375px | 320px |
|---|---|---|
| `scrollWidth − clientWidth` | **0** | **0** |
| conteúdo cabe na dobra | **sim** (584px de 812) | **sim** (800 de 800) |
| menor fonte da página | **12px** (o selo) | 12px |
| selo quebrou linha? | **não** (h=20px) | **não** (h=20px, w=288) |
| nome de paciente longo (`M. A. de O. S.`) | 1 linha, 24px | 1 linha, 24px |

**Alvos de toque**: a página de sucesso e o 404 **não têm nenhum elemento
interativo** — não há alvo a medir, e isso é proposital (o farmacêutico não tem
conta). O único controle da superfície é o "Tentar novamente" de `error.tsx`:
**44,0px de altura** medidos, exatamente o piso do DS §4.1, contraste **7,93:1**.

**404 sem escapatória para o dashboard — confirmado**, que era o pedido
explícito: `document.querySelectorAll('main a')` → **0 links**,
`main button` → **0 botões**. O `error.tsx` também: **0 links**, e só o botão de
retry. Nenhum voltou.

**HTTP, conferido com `curl` sem cookie**: protocolo válido → **200**;
inexistente → **404**; rota de erro → **500**.

## Contraste — medido, com conversão de espaço de cor

Texto dos selos (WCAG AA exige **4,5:1** abaixo de 18pt — todos passam):

| variante | tema claro | tema escuro |
|---|---|---|
| `success` | **5,69:1** ✅ | **6,82:1** ✅ |
| `danger` | **5,28:1** ✅ | **7,79:1** ✅ |
| `neutral` | **7,31:1** ✅ | **7,18:1** ✅ |

Resto da tipografia:

| elemento | claro | escuro |
|---|---|---|
| `h1` | 16,22:1 ✅ | 15,44:1 ✅ |
| valores (`dd`) | 16,22:1 ✅ | 16,93:1 ✅ |
| descrição / rótulos / rodapé (`--text-2`) | 8,88:1 ✅ | 11,26:1 ✅ |
| botão "Tentar novamente" | — | 7,93:1 ✅ |
| `digest` (`<code>`) | — | 11,26:1 ✅ |

**Zero falha de AA em toda a superfície, nos dois temas.** O 🔴 1 e o R1 **não
são** achados de contraste de texto — são de hierarquia e de separação de
superfície, e estão marcados como tal de propósito para não gastar a confiança
nos números que de fato reprovam.

⚠️ **O tema importa mais aqui do que no resto do app**: esta é a única tela sem
alternador, e o `ThemeProvider` usa `defaultTheme="system"`. O tema é o que o
celular do farmacêutico disser — os dois foram medidos porque os dois vão
acontecer.

## Tokens do design system

**Nenhum hardcode de cor, espaçamento ou fonte** nos três arquivos nem na copy.
Tudo por token: `text-h2`, `text-text-2`, `text-primary`, `text-sm`,
`font-medium`, `gap-6`/`gap-4`/`gap-3`, `px-4`, `py-10`, `max-w-lg`, `h-7`.
Os valores caem todos na escala de 4px do DS §1.3. O `Badge` é o componente de
`packages/ui`, não uma variante nova — o `VARIANTE` do arquivo só mapeia
situação → variante existente.

Divergências de fidelidade (todas já contadas acima): o `Badge` esticado (R2), a
ausência de `Card`/`surface` que a tela-espelho usa (R1), e o logo sem
`self-*` (Achado 3, corrigido).

## Limites — o que este gate NÃO provou

- **Não vi um pixel.** O painel do navegador não compõe frames nesta sessão, e
  toda tentativa de `screenshot` expirou. Tudo aqui é geometria e cor **medidas
  numericamente** na página viva. Isso é mais confiável que olho para contraste
  e alinhamento, e **menos** confiável para julgar peso visual de conjunto — em
  particular a direção do R3 (`gap` 24 ou 16) merece um olho humano.
- **"A um metro de distância" é inferência, não medição.** O que medi foi
  tamanho de fonte, área e separação de fundo; a conclusão sobre legibilidade a
  distância deriva desses números, não de um teste com pessoa.
- **Nenhum dispositivo real.** 375px e 320px são viewport emulado. O QR em
  celular real segue sendo o passo humano `AC-3.2.3:manual`.
- **Não avaliei movimento**: não há animação nenhuma nas três telas, então
  `prefers-reduced-motion` não tem o que cortar aqui.
- **Não é gate de acessibilidade.** Teclado, ARIA, foco e leitor de tela são do
  relatório `icp-certillion-3-acessibilidade.md`, que rodou em paralelo.
- **O veredito vale contra a árvore de trabalho de 26/08/2026**, não contra um
  commit — ver o cabeçalho.

## Para quem vai agir

| item | dono | trava o `done`? |
|---|---|---|
| 🔴 1 hierarquia da situação | `design` | **sim** |
| 🔴 2 copy do estado ⚪ | `design` + dono do produto | **sim** |
| 🟡 R1 selos abaixo do piso no claro | `design` (componente compartilhado) | não |
| 🟡 R2 `Badge` esticado | sai junto com o 🔴 1 | não |
| 🔵 R3 `gap` da família | `frontend-developer` | não |
| 🔵 R4 `loading.tsx` | `frontend-developer` | não |
| 🔵 R6 copy do selo ✅ | `design` / copy | não |
| 🟡 logo desalinhado | **corrigido por mim** | — |
| ⚪ R5 `<title>` do 404/erro | **corrigido pelo gate `acessibilidade`** | — |


---
---

# 2ª RODADA — reteste contra o commit `c47214a`

> Rodada em **26/08/2026, 18:12–18:35**, pelo agente `design-review`.
> Branch `dev`. **Ancorada em `c47214a`** (*"o farmaceutico confere a receita
> sem ter conta -- sprint 3"*), com a árvore limpa no início.
>
> ✅ **A fraqueza de prova da 1ª rodada acabou.** Aquele relatório abriu dizendo
> "NÃO HÁ COMMIT PARA AVALIAR" e valia contra uma árvore de trabalho que
> qualquer edição invalidava. Agora existe sha, o trabalho está dentro dele, e
> este veredito ancora nele mais **uma** mudança minha, listada em "O que foi
> corrigido".
>
> ⚠️ **O gate `acessibilidade` retestava em paralelo, de novo.** Os
> `sonda-a11y-r2-*` (rota `verificar/sonda-a11y-r2-boom/`, dois `.js` em
> `public/brand/`, um script em `packages/db/scripts/`) são dele. **Não toquei
> em nenhum.** Conferi `git status` e os mtimes no início (18:12) e no fim
> (18:31): `error.tsx` (17:53), `not-found.tsx` (17:53) e `signature.ts`
> (18:05) **não mudaram durante a minha janela** — o único arquivo rastreado
> modificado no fim é o meu.
>
> Prefixo próprio nesta rodada: `sonda-design-icp3r2`.

## Veredito

🟢 **APROVA — os dois 🔴 fecharam, e fecharam por medição, não por troca de
componente.**

- 🔴 **2 → 0.** A hierarquia inverteu de verdade (números abaixo), e a copy do
  estado ⚪ passou a orientar.
- 🟡 **1 corrigido nesta rodada** — a escala tipográfica do veredito estava fora
  do design system, no elemento mais importante da tela.
- 🟡 **3 reportados, com dono** — o piso de contraste no tema claro (que **não**
  fechou e agora tem diagnóstico confirmado), o ícone abaixo do piso do DS §1.7,
  e o `CRM` duplicado.
- ⚪ **1 achado que a 1ª rodada dava por resolvido e está PARCIAL** — o
  `<title>` do 404 e do erro só existe **depois da hidratação**; o HTML servido
  ainda carrega a frase de marketing. Medido com `curl`, sem JS.
- 🔵 **3** — dois reenquadrados, um fechado por decisão (D67).

**Por que 🟢 e não 🟡 com ressalva.** A pergunta que reprovou na 1ª rodada era
se o estado 🔴 é inequívoco a um metro ou "só mais um selo". A resposta medida
mudou de lado: o veredito saiu de **12px/600 numa caixa de 343×20px** para
**20px/600 numa caixa de 343×147px com borda** — e é agora **a maior tipografia
da página** (medido: maior fonte HTML = 20px, e é o `h2` do veredito). O que
sobrou são 🟡 de superfície e de componente compartilhado, nenhum deles capaz de
fazer o farmacêutico ler o veredito errado.

## Como foi medido — e o erro de sequência que eu cometi

Mesma disciplina da 1ª rodada: `preview_start` (name `web`, porta 3000),
`getBoundingClientRect()`/`getComputedStyle()` na **folha compilada**, 375px e
320px, claro e escuro, transições mortas (`getAnimations().length` = 0 em toda
leitura). **Zero número recalculado do fonte.**

**A bancada de cor foi aferida antes de cada uso**: branco×preto = **21,00**
exato, `rgba(0,0,0,0)` devolve alfa **0**, e `oklab(…)`, `color(srgb …)` e
`color-mix(…)` resolvem para canais sRGB pintando num canvas 1×1 e lendo o
pixel. Isso não é zelo decorativo: ao medir o Alert, o `getComputedStyle`
devolveu literalmente `oklab(0.838303 0.0795822 0.0401248 / 0.1)` — calcular
luminância sobre esses três números como se fossem sRGB é exatamente o 1,09
falso que o dono relatou ter produzido. A bancada devolve **#25201e** e
**1,19:1** para o mesmo pixel.

☠️ **O erro de sequência foi meu, e ele quase publicou número velho.** Limpei os
documentos de sonda **antes** de fechar a tabela final, e três células (o
`sepBorda` do 🔴 escuro, o ✅ claro e o ⚪ claro) só existiam da medição
**pré-edição**. A tentação era publicar essas três com uma nota de rodapé
("cor não muda com tamanho de fonte") — que é verdade, mas é raciocínio, não
medição, e este gate existe justamente para não aceitar isso. **Re-semeei e
remedi as três.** As três bateram com as pré-edição (1,19/3,18 · 1,13/1,77 ·
1,05/1,12), o que confirma o raciocínio *depois* de medi-lo, na ordem certa.

**A bancada de iframe foi tentada e recusada pela aplicação.** Medir os três
estados num só contexto JS seria mais barato, mas `X-Frame-Options: DENY`
bloqueia — e está **certo** que bloqueie: uma página que carrega um veredito de
validade de receita não pode ser emoldurada dentro de outra. Voltei a navegar
por estado.

**A limpeza usou o controle que exige conteúdo.** `apagados: 4` e depois
`apagados: 3` (não o `0` mudo da 1ª rodada), e a conferência final por **outro
mecanismo**: a rota pública devolve **404** nos três protocolos e na rota de
erro descartável. `git status` no fim: só o meu arquivo.

⚠️ **Uma pegadinha de ambiente que a 1ª rodada não viu.** O `localStorage` da
aba tinha `theme: "dark"` gravado, e o `next-themes` faz isso **vencer** o
`prefers-color-scheme`. As primeiras leituras "claras" saíram escuras sem avisar
— o `document.documentElement.className` dizia `dark` enquanto o emulador dizia
claro. Só medi o tema claro depois de remover a chave; **devolvi `dark` ao
final**, para deixar o navegador como encontrei.

---

## Achado a achado

### 🔴 1 — a hierarquia da situação · **FECHADO**

A pergunta era se a inversão aconteceu ou se foi só troca de componente.
**Aconteceu.** Medido a 375px, com a folha compilada:

| | 1ª rodada (`Badge`) | 2ª rodada (`Alert`) |
|---|---|---|
| caixa do veredito | **343×20px**, idêntica nos 3 estados | **343×124,3 / 147 / 169,8px** |
| área tingida | **6.860px²** | **42.618 / 50.421 / 58.224px²** |
| fonte do veredito | **12px / 600** | **20px / 600** |
| borda | nenhuma | **1px**, 3,33:1 (✅) e 3,18:1 (🔴) no escuro |
| `h1` da página | **24px / 700** em `--text` | **16px / 500** em `--text-2` |
| veredito × `h1` | veredito é **metade** do `h1` | veredito é **1,25×** o `h1` |

**A prova de que não é troca de componente é a ordem tipográfica.** Medida na
página viva, a maior fonte HTML da tela é **20px e é o `h2` do veredito**; a
menor é 14px. Na 1ª rodada o veredito era o **menor** texto da página (12px) e o
título decorativo era o maior. A ordem não foi trocada de lugar — ela foi
invertida.

**E a frase que dá a ordem parou de ser cor de rótulo.** Era a queixa literal da
1ª rodada: a instrução saía em `--text-2`, *"exatamente a mesma cor da nota de
rodapé jurídica e dos rótulos de campo (`#bfc9c1` nos três)"*. Agora:

| | cor medida (escuro) | contraste |
|---|---|---|
| descrição da situação | **#e3e8e4** (`--text`) | 12,98:1 (🔴) · 12,13:1 (⚪) · 9,11:1 (✅) |
| rótulos `dt` / nota de rodapé | #bfc9c1 (`--text-2`) | 11,26:1 |

São cores **diferentes** agora. O `AlertDescription` recebe `className="text-text"`
no call-site, sobrepondo o `text-danger` que a variante `destructive` põe na
raiz — a instrução ganhou a tinta principal.

⚠️ **Uma perda a registrar honestamente**: a descrição **encolheu de 16px para
14px** (o `Alert` embute `text-sm`). Ela ganhou cor e ganhou vizinhança com o
veredito, mas perdeu 2px. Como é a frase que carrega a ordem
(*"Não o aceite como receita…"*), fica anotado — não como 🔴, porque está dentro
de uma caixa delimitada, logo abaixo de um título de 20px, e passa AA folgado;
mas é o único número desta tela que andou para trás.

**O `role="presentation"` não custou nada visualmente — medido, não afirmado.**
Troquei o atributo para `role="alert"` na página viva, re-medi, e devolvi:
geometria e cor saíram **byte a byte idênticas** (`identicos: true`,
`restaurado: true`). Papel de ARIA não é propriedade de renderização, e a
escolha está bem fundamentada: o veredito é conteúdo estático já rotulado pela
`section`, e região viva o reanunciaria. O `AlertTitle` deixou de ser `sr-only`
e virou o `h2` **visível** de 20px — não se perdeu rótulo, ganhou-se um.

### 🔴 2 — a copy do estado ⚪ · **FECHADO**

Texto novo, medido na tela:

> "A Zyma confirma que este documento foi emitido por este profissional, nesta
> data. Ele não recebeu assinatura digital — se estiver assinado à mão, confira
> a assinatura no documento em mãos."

**Como copy de balcão, ela orienta.** A queixa da 1ª rodada era literal: *"para
aí. Nunca diz se pode ser aceito"* — descrição sem instrução. A redação nova faz
as três coisas que faltavam:

1. **diz o que a Zyma garante** ("emitido por este profissional, nesta data") —
   o farmacêutico sai sabendo o que a página vale;
2. **diz o que falta** ("não recebeu assinatura digital");
3. **diz o que fazer** ("confira a assinatura no documento em mãos").

**A assimetria com o 🔴 é correta, não desleixo.** O 🔴 usa imperativo absoluto
(*"Não o aceite"*) porque é proibição; o ⚪ usa condicional (*"se estiver
assinado à mão, confira"*) porque a decisão depende do papel na mão — que é
exatamente a decisão que o dono tomou. Uma frase que mandasse dispensar seria
pior: a Zyma não pode atestar o que não vê.

**Manter `neutral` está coerente com a decisão.** Se o documento PODE ser aceito,
subir para `warning` diria o contrário do que se decidiu. A 1ª rodada
condicionou o `warning` a *"se a decisão for que ⚪ também barra"* — não foi, e a
variante corretamente não subiu.

🔵 Uma redundância sobrou: o selo já diz "Sem assinatura digital" e a primeira
oração da descrição repete "Ele não recebeu assinatura digital". Cabe encurtar.

### 🟡 R1 — o piso de contraste no tema claro · **NÃO FECHOU, e o diagnóstico está confirmado**

A 1ª rodada diagnosticou: *"a causa é a página não usar `Card`, então o
`color-mix` pousa em `--bg`"*. **O Alert não mudou isso, e a medição prova o
diagnóstico com o mesmo número:**

| variante | fill × página (claro) | 1ª rodada (`Badge`) | piso do projeto |
|---|---|---|---|
| `success` ✅ | **1,13:1** | **1,13:1** | 1,28 (B53) |
| `destructive` 🔴 | **1,19:1** | 1,16:1 | 1,29 (B159) |
| `default` ⚪ | **1,05:1** | 1,22:1 | 1,28 (B53) |

O `1,13` do ✅ é **o mesmo dígito por dígito**, e a razão está escrita no próprio
`alert.tsx`: a variante `success` foi criada no **B111** copiando a receita do
`badge.tsx` — `color-mix(in srgb, var(--mint) 18%, var(--surface))`. Trocar o
componente carregou o defeito junto, porque o defeito nunca esteve no
componente: está em pedir `--surface` numa página que não tem nenhuma.

**Mas o Alert acrescentou uma defesa que o Badge não tinha: a borda.**

| | borda × página (escuro) | borda × página (claro) |
|---|---|---|
| `success` ✅ | **3,33:1** ✅ | 1,77:1 |
| `destructive` 🔴 | **3,18:1** ✅ | 2,34:1 |
| `default` ⚪ | 1,48:1 | **1,12:1** |

No **escuro** os dois estados que decidem cruzam **3:1** — o limiar da WCAG
1.4.11 para elemento não textual. No **claro**, nenhum cruza. Ou seja: a caixa
existe como caixa no escuro e é fraca no claro, e no ⚪ claro ela praticamente
não se desenha (fill 1,05 + borda 1,12 sobre `#f7faf5`).

⛔ **Continua não sendo falha WCAG**: o texto passa AA nos seis pares (tabela
adiante) e a 1.4.11 não alcança container decorativo. E o veredito continua
legível por **cor + tamanho + ícone**, que é o que decide.

**Continuo não corrigindo, e a razão ficou mais forte, não mais fraca.**
`packages/ui/src/alert.tsx` é componente compartilhado; a B159 já registra que
mexer nos mixes derruba texto para 4,39 e reprova AA. A saída certa é
estrutural — envolver o bloco num `Card` (`--surface`), que é o que a
tela-espelho `share-access.tsx` faz e o que devolveria os três à calibragem
original de uma vez. Dono: **`design`**.

### 🟡 R2 — o `Badge` esticado a 343px · **FECHADO por remoção**

`grep` por `Badge` em `apps/web/app/(public)/`: **uma única ocorrência, e é
comentário**. O componente saiu da tela.

E vale dizer que os 343px **deixaram de ser defeito**: no `Badge` eram acidente
(pílula `inline-flex` esticada pelo `flex-col`, 219,1px de tinta vazia); no
`Alert` são o desenho — `w-full` é o que um aviso persistente deve ser. Mesmo
número, significado oposto.

### 🔵 R3 — o `gap` da família · **reenquadrado, e menor do que eu achava**

Medido de novo:

| tela | `gap` do `<main>` | o que o gap separa |
|---|---|---|
| sucesso | **24px** | 4 **blocos** (cabeçalho, situação, identificação, rodapé) |
| 404 | **16px** | 4 **elementos** soltos (logo, h1, p, p) |
| erro | **16px** | idem |

**A divergência é justificável e eu a tinha classificado mal.** 24px entre
blocos e 16px entre elementos irmãos é escala coerente (DS §1.3: `16 24`), não
descuido. O que de fato diverge é uma coisa só, e é menor: a distância
**logo → h1** mede **12px** no sucesso (`gap-3` do wrapper) e **16px** no 404 e
no erro. Medido: `logoBottom` 68 → `h1Top` 84 no erro; 68 → 80 no sucesso.

4px, nos mesmos dois elementos, em telas irmãs. Continua 🔵 e continua **não
corrigido pelo mesmo motivo da 1ª rodada, que persiste**: `screenshot` segue
expirando nesta sessão ("the Browser pane is not displayed, so the page is not
compositing frames"), e uniformizar espaçamento sem ver o resultado troca um
desalinhamento por outro. Direção para quem tiver olho: 1 linha.

⚠️ Registro uma diferença que **não** é defeito: o `h1` do sucesso é 16px/500
apagado, e o do 404/erro é 24px/700. Parece inconsistência de família e não é —
no sucesso o `h1` é rótulo (o veredito é a mensagem), no 404 e no erro **o `h1`
É a mensagem**. Tamanho seguindo importância é a regra que esta rodada veio
cobrar; ela está sendo obedecida nas três.

### 🔵 R4 — a ausência de `loading.tsx` · **FECHADO por decisão medida (D67)**

Eu havia pedido um `loading.tsx` citando o baseline "estados de carregando,
vazio, erro e sucesso". A **D67**, registrada no commit, responde com uma
medição que eu não tinha feito:

> "o segmento nao tem loading.tsx: com ele, o notFound() responde 200 com o
> corpo certo e so o cabecalho mentindo. Medido servindo."

**Confirmado no meu controle**: `/verificar/<inexistente>` devolve **404** hoje.
Um `loading.tsx` transformaria isso em 200 — e numa rota cujo trabalho é dizer
"este documento não existe", o **código de status** vale mais que o esqueleto.
A decisão está certa e o meu 🔵 estava errado. Fica fechado, com a razão à vista
para a próxima sessão não repropor.

### ⚪ R5 — o `<title>` do 404 e do erro · **PARCIAL, e isto é dado novo**

A 1ª rodada deu como resolvido pelo gate `acessibilidade`, medindo
`document.title` no DOM vivo. **No DOM vivo continua certo.** Mas medindo o
**HTML servido**, com `curl`, sem cookie e sem JS:

| tela | `<title>` **servido** | `document.title` **após hidratar** |
|---|---|---|
| sucesso | `Verificação de documento \| Zyma` ✅ | ✅ igual |
| 404 | 🔴 **`Zyma \| Menos tela, mais paciente`** | `Documento não encontrado \| Zyma` ✅ |
| erro | 🔴 **`Zyma \| Menos tela, mais paciente`** | `Não foi possível carregar esta página \| Zyma` ✅ |

Contado: **exatamente 1** `<title>` no HTML do 404, e é o de marketing; o texto
correto aparece no corpo, de onde o React 19 o iça para o `<head>` **na
hidratação**. A técnica funciona, mas só depois do JS.

⚠️ **Isto é do gate `acessibilidade` (WCAG 2.4.2), não meu** — reporto porque o
achado nasceu meu na 1ª rodada e porque aquele gate retestava em paralelo e pode
fechá-lo medindo só o DOM. **Não editei os arquivos dele.** Dono:
**`acessibilidade`**.

### 🔵 R6 — o selo ✅ responde com o nome da norma · **continua aberto**

`COPY_VERIFICACAO.valido.selo` segue "Assinatura ICP-Brasil". Inalterado, e a
observação da 1ª rodada continua valendo: é o único dos três selos que exige uma
inferência a mais para virar veredito. Ganhou relevância, aliás — agora ele é
20px/600, a maior tipografia da tela. Dono: `design` / copy.

---

## Achados NOVOS da 2ª rodada

### 🟡 N1 — o veredito estava fora da escala tipográfica do DS · **CORRIGIDO por mim**

O `AlertTitle` vinha `text-lg font-semibold` e o `h1`, `text-base font-medium`.
Ambos são degraus da escala **padrão do Tailwind**, não da escala **nomeada** do
projeto — e o `theme.css` proíbe isso pelo nome, no docblock da própria escala:

> "Nunca mais escolha `text-lg`/`text-sm` para definir um nível de título."

O docblock explica por quê: antes do Épico 16 "cada arquivo reinventava h2/h3 no
olho, e havia `<h2>` de 14px — menor que o body de 16px, hierarquia invertida".
Que é, palavra por palavra, o defeito que esta rodada veio reconferir.

`grep` em `apps/web/app`: **8** ocorrências de `text-lg`/`text-base` no app
inteiro, e **2 eram desta página** — as duas no bloco do veredito.

**Corrigido**: `text-lg font-semibold` → **`text-h3`** (o degrau nomeado:
20px/1.3/600, com o peso vindo do token) e `text-base font-medium` →
**`text-body font-medium`**. Ambos têm precedente farto no repositório
(`text-h3` em `pacientes/[id]`, `clinica-suspensa`, `ajustes`; `text-body` em
`sheet.tsx`, `table.tsx`, `board.tsx`).

**Medido depois, na folha compilada**: veredito **18px → 20px**, peso 600,
`line-height` 26px; `h1` 16px/500 (mesmo tamanho, agora por token). Ganhou 2px
justamente o elemento que a rodada inteira existe para destacar. Contraste
**inalterado** (9,48 escuro / 5,17 claro no 🔴) — controle que confirma que uma
troca de degrau tipográfico não mexeu em cor nenhuma.

### 🟡 N2 — o ícone que diferencia os estados está abaixo do piso do DS §1.7

O DS §1.7 fixa **Lucide, stroke 1.5, 20px inline / 24px máx**. O call-site acerta
o `strokeWidth={1.5}` e o `aria-hidden`. Mas o `Alert` força `[&>svg]:size-4` —
**16px medidos**, nos três estados, nos dois temas.

Importa aqui mais que em outras telas porque o ícone é **um dos três sinais que
separam aprovar de recusar** (`ShieldCheck` × `ShieldOff` × `FileText`), e os
dois primeiros são o *mesmo escudo* com um detalhe interno diferente. A 16px,
esse detalhe é o menor diferenciador da tela — abaixo do piso que o próprio DS
fixou para ícone inline.

**Não corrigi**: a regra está em `packages/ui/src/alert.tsx` e vale para todos os
alertas do produto. Dono: **`design`** (junto com o R1 — é o mesmo arquivo).

### 🟡 N3 — o farmacêutico lê "CRM CRM-SP 100004"

Medido no `<span>` do profissional: **`· CRM CRM-SP 100004`**.

A página monta `` `CRM ${medico.crm}` `` (page.tsx:134), mas o valor armazenado
**já traz o prefixo** — e isso não é acidente do banco de dev: o campo de perfil
**instrui o médico a digitar assim**, no `Label` e no `placeholder`
(`profile-client.tsx:212,216`):

> `Registro (ex.: CRM/SP 123456)` · placeholder `CRM/SP 123456`

Com `crmUf` preenchido a soma piora: `CRM ` + `CRM/SP 123456` + `/SP`.

⚠️ **Não corrigi, e a razão é que consertar só aqui seria pior**: `pdf.ts` faz a
mesma concatenação em 4 pontos (linhas 159, 290, 428), então **a página e o
papel dizem hoje a mesma coisa**. Ajustar a tela sozinha faria a verificação
discordar do documento na mão do farmacêutico — que é o único par que esta
feature existe para casar. O conserto é na convenção do dado (ou num formatador
compartilhado), não numa superfície. Dono: **`frontend-developer`** + dono do
produto.

### 🔵 N4 — redundância na descrição do ⚪

O selo diz "Sem assinatura digital" e a descrição reabre com "Ele não recebeu
assinatura digital". Cabe encurtar a segunda. Dono: copy.

---

## O que foi CORRIGIDO nesta rodada — arquivo por arquivo

| arquivo | mudança | natureza |
|---|---|---|
| `apps/web/app/(public)/verificar/[protocolo]/page.tsx` | `text-lg font-semibold` → `text-h3` no `AlertTitle`; `text-base` → `text-body` no `h1`; comentários com a razão e a medição | **só token de tipografia** |

**Nada além disso.** Nenhuma mudança de lógica, dados, acesso ou comportamento;
nenhum arquivo de `packages/`; nenhum arquivo do gate `acessibilidade`.

Conferido **depois** da edição:

- `npx tsc --noEmit` em `apps/web` → **exit 0**
- `npx eslint` no arquivo, `--max-warnings 0` → **exit 0**
- `npx vitest run test/verificacao-rota-publica.test.tsx` → **16/16 verdes**
- **o verde não é circular**: `grep` por `text-lg|text-base|text-h3|font-semibold`
  em `apps/web/test/` e `packages/ui/test/` não acha nenhuma asserção sobre as
  classes deste call-site (o que existe em `invariantes-do-ds.test.tsx` testa a
  prop `as` do `AlertTitle`, não as classes desta página). A suíte não sabe da
  mudança; ela só continua passando.

## Estado final medido — 375px, pós-edição, nos dois temas

**Tema ESCURO:**

| | ✅ `success` | 🔴 `destructive` | ⚪ `default` |
|---|---|---|---|
| caixa | 343×**124,3** | 343×**147** | 343×**169,8** |
| área | 42.618px² | 50.421px² | 58.224px² |
| fill × página | 1,70:1 | 1,19:1 | 1,27:1 |
| **borda × página** | **3,33:1** ✅ | **3,18:1** ✅ | 1,48:1 |
| veredito | 20px/600 `#5ee0a4` | 20px/600 `#ffb4ab` | 20px/600 `#e3e8e4` |
| contraste do veredito | **6,82** ✅ | **9,48** ✅ | **12,13** ✅ |
| contraste da descrição | **9,11** ✅ | **12,98** ✅ | **12,13** ✅ |

**Tema CLARO:**

| | ✅ `success` | 🔴 `destructive` | ⚪ `default` |
|---|---|---|---|
| fill × página | 1,13:1 | 1,19:1 | 1,05:1 |
| borda × página | 1,77:1 | 2,34:1 | 1,12:1 |
| veredito | 20px/600 `#006948` | 20px/600 `#ba1a1a` | 20px/600 `#181d1a` |
| contraste do veredito | **5,69** ✅ | **5,17** ✅ | **15,49** ✅ |
| contraste da descrição | **14,41** ✅ | **13,66** ✅ | **15,49** ✅ |

**Zero falha de AA em toda a superfície, nos dois temas** — como na 1ª rodada.

**Geometria e caber na tela:**

| | 375px | 320px |
|---|---|---|
| `scrollWidth − clientWidth` | **0** nas 3 telas | **0** |
| conteúdo cabe na dobra | **sim** (582–627 de 812) | **sim** (651–697 de 800) |
| **menor fonte da página** | **14px** (era 12px) | 14px |
| veredito quebrou linha? | **não** (1 linha, 26px) | **não** (1 linha, 254px de 288) |
| nome longo (`M. A. de O. S.`) | 1 linha | 1 linha |

O piso tipográfico da tela **subiu de 12px para 14px** ao sair o `Badge`.

**Alvos de toque**: sucesso e 404 seguem **sem nenhum elemento interativo** (0
links, 0 botões — medido), o que é proposital. O único controle é o "Tentar
novamente" do `error.tsx`: **44,0px** de altura, contraste **7,93:1** (escuro) e
**6,74:1** (claro).

**404 sem escapatória para o dashboard — reconfirmado**: `main a` → 0,
`main button` → 0.

**HTTP, com `curl` sem cookie**: protocolo válido → **200**; inexistente →
**404**; rota que lança → **500**.

**Logo**: o `self-start` da 1ª rodada continua de pé nas três telas — caixa
**76,4px**, x=**16**, alinhada ao `h1`. `overflowX` = 0.

## Tokens do design system

**Nenhum hardcode de cor, espaçamento ou fonte** nos arquivos auditados.
Depois da correção N1, **nenhum degrau fora da escala nomeada** também: a página
usa `text-h3`, `text-body`, `text-sm`, `text-text-2`, `text-primary`,
`gap-6`/`gap-4`/`gap-3`/`gap-0.5`, `px-4`, `py-10`, `max-w-lg`, `h-7`. Todos na
escala de 4px do DS §1.3.

Divergências de fidelidade que sobram, todas em componente compartilhado e já
contadas: o `color-mix` sobre `--surface` numa página sem `--surface` (R1), o
ícone a 16px contra os 20px do DS §1.7 (N2), e o `text-sm` que o `Alert` embute
na descrição.

## Limites — o que esta rodada NÃO provou

- **Continuo sem ver um pixel.** `screenshot` expira nesta sessão (o painel não
  compõe frames). Tudo aqui é geometria e cor medidas numericamente. Mais
  confiável que o olho para contraste e alinhamento; **menos** confiável para
  peso visual de conjunto — o R3 segue merecendo um olho humano.
- **"A um metro" continua sendo inferência.** Medi tamanho, área e separação; a
  conclusão sobre legibilidade a distância deriva dos números, não de um teste
  com pessoa.
- **Nenhum dispositivo real.** 375 e 320px são viewport emulado; o QR em celular
  segue sendo o passo humano `AC-3.2.3:manual`.
- **Não avaliei movimento**: não há animação nas três telas.
- **Não é gate de acessibilidade.** Teclado, ARIA, foco e leitor de tela são do
  relatório `icp-certillion-3-acessibilidade.md`. O R5 acima é a única
  intersecção, e está entregue àquele gate.
- **O veredito vale contra `c47214a` mais a única mudança listada acima.**

## Para quem vai agir

| item | dono | trava o `done`? |
|---|---|---|
| 🔴 1 hierarquia da situação | — | **FECHADO** |
| 🔴 2 copy do estado ⚪ | — | **FECHADO** |
| 🟡 N1 escala tipográfica do veredito | **corrigido por mim** | — |
| 🟡 R1 delimitação fraca no tema claro (`alert.tsx`) | `design` | não |
| 🟡 N2 ícone 16px vs 20px do DS §1.7 (`alert.tsx`) | `design` | não |
| 🟡 N3 `CRM` duplicado (tela **e** PDF) | `frontend-developer` + produto | não |
| ⚪ R5 `<title>` só após hidratar | **`acessibilidade`** | não (dele) |
| 🔵 R3 logo→h1 12px × 16px | `frontend-developer` | não |
| 🔵 R6 copy do selo ✅ | `design` / copy | não |
| 🔵 N4 redundância na copy do ⚪ | copy | não |
| 🔵 R4 `loading.tsx` | — | **FECHADO pela D67** |
| 🟡 R2 `Badge` esticado | — | **FECHADO por remoção** |

---

# 3ª rodada — contra `39dbbf8`

> ⚠️ **Bloco colado pelo orquestrador.** O gate produziu o relatório integralmente; o
> harness dele proíbe gravar `.md`.

Escopo: as **92 linhas em 3 arquivos** que o `evaluator` citou três vezes.

## Veredito: 🔴 **REPROVA — 1 achado 🔴, com dono e correção de uma linha**

O estado novo do painel **não mente**: *"Documento gerado (receita)."* é **verdade no
instante em que é escrito**. A outra metade reprova: o aviso **prescreve um caminho** —
*"baixe pela lista de documentos"* — e no estado exato em que ele é dado esse caminho
**não responde nada**.

## Como foi medido

Tudo por `getBoundingClientRect()`/`getComputedStyle()` na **folha compilada**, 375px e
320px, claro e escuro, transições mortas (`getAnimations().length = 0`). **Zero número
recalculado do fonte.** Conversor de cor por canvas 1×1 **aferido antes de cada uso**:
branco×preto = **21,00** exato.

☠️ **Erro de instrumento nº 1 — quase publiquei que a borda do `Alert` tinha caído.**
Compondo direto sobre a página dá 2,69:1; a 2ª rodada dizia 3,18. Mas `background-clip` é
`border-box`, então o fill vai por baixo da borda: composição correta dá **3,20:1**. Seria
🟡 falso de regressão.
☠️ **Erro nº 2 — quase publiquei alvo de toque quebrado.** O `inset` do `.toque-44::after`
sai `16px -28px -28px 16px`, que lido como caixa desloca o alvo. Conferido por
`elementFromPoint`: acerta a **±21px** e erra a 23px → **44×44 real e centrado**.

⚠️ **Não consegui a porta 3011** (o `next dev` recusa segundo lock no mesmo diretório).
Medi na 3012 com aba própria. A **primeira execução rodou na aba do outro agente** e
devolveu `h2: 0` sobre a tela de erro — que, publicado, seria 🟢 por vácuo.

## 🔴 1 — o aviso prescreve um caminho mudo

`documents-panel.tsx:118` → `download()` `:124` → `getDocumentUrl` `documents.ts:470`. O
presign roda **fora de qualquer `try`**; `{ ok:false }` só sai de permissão e "não
encontrado". Erro de storage **vira rejeição**, e o `onClick` descarta a promessa.

| | resultado |
|---|---|
| toasts no DOM | **0** |
| classe / texto / `disabled` do botão | **inalterados** |
| `unhandledrejection` | **1** |
| overlay do Next | só em **dev** |

**A falha é correlacionada**: o aviso nasce porque `getDownloadUrl` falhou. Mesma operação,
mesmo storage. ⚠️ Preço do beco: o médico conclui que não saiu nada e **emite a segunda
receita**.

## 🟡 2 — o toast do estado novo é idêntico ao de sucesso

375px escuro, os três na mesma tela: fundo **#181d19**, borda **#2d332e**, texto
**#e3e8e4**, contraste **13,78** — **iguais**. Causa provada por remoção no elemento vivo:
`data-rich-colors="true"` está lá, mas o `style` inline repõe `var(--surface)`. Removendo
só as três declarações: `success` → #001f0f/#59f3a6 (12,30 ✅), `warning` → #1d1f00/#f3cf58
(11,12 ✅).

☠️ **O docblock afirma o contrário do que acontece**: diz que `richColors` entrou *"porque
sucesso e erro são visualmente idênticos"*. O `style` entrou em **7902aab** e o
`richColors` em **5713a7c** — **o conserto foi escrito depois e nunca teve efeito.**

## 🟡 3 · 🟡 4 · 🔵

"esta **consulta**" no `error.tsx:88` colide com `ENCOUNTER_TYPE_LABEL.CONSULTA` = "Consulta
gravada", e o boundary cobre `/p/[token]`, aberto pelo **paciente** · duas frases com o
mesmo gatilho separadas pelo botão (y=221,6 · botão 293,6 · y=353,6) · fechar do toast
20×20 · item da lista 12px · `<ul>` sem rótulo · nada chamado "lista de documentos"
(`temFraseListaDeDocumentos: false`).

## Reconfirmação da 2ª rodada — medida de novo

375px escuro: caixas 343×**124,3** / **147** / **169,8**; veredito 20px/600 nos três, com
contraste **6,82** / **9,46** / **12,13** ✅. Claro: veredito **5,69 / 5,18 / 15,49** ✅.
Todos batem dentro do arredondamento.

| achado | estado |
|---|---|
| 🔴 1 hierarquia do veredito | **FECHADO** — veredito é a maior fonte HTML |
| 🔴 2 copy do estado ⚪ | **FECHADO** |
| 🟡 logo 139,4px fora | **CORRIGIDO** — x=16, alinhado ao `h1` |
| **B428** | **INALTERADA** — 1,13 / 1,18 / 1,05, os mesmos dígitos |

**`break-words`**: a 320px/200%, com a classe `scrollWidth 190 = clientWidth 190`; sem ela
**264 > 190** e a página rola 9px. **A classe é carga, não enfeite.**

## Limites

Não vi o painel real com sessão · o toast foi disparado por réplica · o R6 medido por
réplica do formato de `download()` · sem screenshot (só geometria numérica) · nenhum
dispositivo real.
