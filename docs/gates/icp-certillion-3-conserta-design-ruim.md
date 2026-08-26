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
