# Gate `testar-sistema:discriminacao` — sprint 4 da `SPEC-ICP-CERTILLION` (4ª rodada)

> ## 🔴 VEREDITO: REPROVA
>
> **Não pela taxa, e não pelo produto: pelo DOMÍNIO da propriedade nova.**
>
> O conserto do N4 declara, em tantas palavras, **três instantes** em que uma
> assinatura paga pode pousar sobre a entry. Eu mutei os três e medi: **a malha
> guarda um e meio**. Os dois descobertos reinstalam **exatamente o dano que o
> sprint existe para impedir** — assinatura ICP-Brasil paga atestando um texto
> que mudou depois dela, irreversível e sem segunda cobrança.
>
> ⚠️ **O código de hoje está CERTO nos quatro caminhos.** Escrevi cinco sondas
> descartáveis e **as cinco passam no código pristino**. O que não existe é a
> trava: uma regressão em dois dos três instantes passaria verde no CI inteiro.
> É reprovação de MALHA, não de produto — e o conserto é escrever teste, não
> mexer em `lib/`.
>
> | Medida | 3ª rodada (866e54e) | **4ª rodada (ab856aa)** |
> |---|---|---|
> | Escopo | o sprint inteiro | **a trava da entry e sua órbita** (remedição) |
> | Mutações semânticas de defeito | 67 | **25** |
> | **Mortas COMO O CI RODA HOJE** | 64/67 — 95,5% | **20/25 — 80,0%** |
> | Sobreviventes | 3 (1 real, 1 🔵, 1 ⚪) | **5** (4 reais, 1 ⚪) |
> | Vermelhos de **ASSERÇÃO** (campanha de defeito) | 314 | **63** |
> | Vermelhos de **EXPLOSÃO** (campanha de defeito) | 27 | **0** |
> | Âncoras anti-vácuo | 8/8 mortas | **7/7 mortas** |
> | Sondas de refatoração que sobreviveram | 4/4 | **5/6** (a 6ª morreu por erro MEU) |
> | Sondas descartáveis novas (verdes no pristino) | — | **5/5** |
> | Rodadas de vitest auditadas | 144 | **109** |
>
> 📏 **O M15 da 3ª rodada — o único sobrevivente real que ela deixou — está
> FECHADO.** Remedido no lugar novo: `M15a` morre com 3 e `M15b` com 8.

- **Alvo**: `ab856aa`, worktree exclusiva `.claude/worktrees/g4-disc4` (detached).
- **Medido em**: 29/08/2026. Árvore principal **não tocada**, salvo este arquivo.
  **`progress` não alterado.**
- **Banco**: papel **`zyma_app`** (B425 · B443). ⛔ `DIRECT_URL` do
  `neondb_owner` **não foi exportada** — ver §2.5, com o que isso custou medido.

---

## 0. O que eu REAPROVEITEI da 3ª rodada SEM remedir

A ordem delimitou: o 🟢 de 95,5% vale para o que o N4 não tocou. **Não refiz**,
e registro exatamente o que estou carregando por confiança na rodada anterior:

| Superfície reaproveitada | Mutações da r3 que a sustentam | Estado carregado |
|---|---|---|
| **Rótulo de artefato** | N09 (hora no sufixo, 6), N11 (tipo some, 7), A06 | 🟢 + o 🔵 **N10** (separador sem trava) **continua aberto** |
| **Resumo do lote** | M42–M46, N13–N16, N18, âncora A01 | 🟢 + o ⚪ **N17** (equivalente) segue como equivalente |
| **Franquia / teto por médico** | M06, os três casos do teto (20/21ª, lote de 4, retomada) | 🟢 |
| **Mapa de perfis por artefato** | M47/M48, N12 (perfil literal), R02 da r3 | 🟢 |
| **Tetos das travas** | M07, N01, N02, N03, N04 | 🟢 |

⛔ **DUAS mutações da 3ª rodada ficaram SEM OBJETO** e não podem mais ser
contadas por ninguém: **N05** (`signature.deadline` → `signature.rate_limited`)
e **N06** (remover `signature.prova_perdida` da lista) mutavam
`CODIGOS_COM_ASSINATURA_QUE_PODE_POUSAR`, que o N4 **apagou**. O 64/67 daquela
rodada vira, na aritmética honesta, **64/65 sobre o que ainda existe**.

✅ **N07 e N08 têm sucessores diretos, e eu os remedi nesta rodada** — são o
`P17` (a variável recebe `false`) e o `P02` (o destrave volta a ser
incondicional). Os dois morrem com 4. A propriedade migrou de lugar e continua
guardada.

---

## 1. 🔴 O ACHADO CENTRAL — três instantes declarados, um e meio guardados

O docblock de `signProntuario` enumera os instantes em que
`umaAssinaturaPagaPodePousar` vira verdade, e o de `AssinarComRetomadaInput.aoCobrar`
enumera os **dois** que fazem o fato subir. Mutei cada um isoladamente:

| Instante declarado pelo código | Mutação | Resultado |
|---|---|---|
| `tentarAssinar` cobrou nesta execução | `P11` (só ele fica mudo) | 🟢 **morre (3)** |
| **a linha JÁ tinha `transactionId` (retomada pura)** | **`P10`** (só ele fica mudo) | 🔴 **SOBREVIVE** |
| `aoEstourar` — a espera do `comDeadline` acabou | `P12` | 🟢 morre (1) |
| a gravação terminou ⇒ o fato deixa de valer | `P13` / `P14` | 🔴 **SOBREVIVEM** |

☠️ **`P10` é o achado.** Ele deixa o `set cobrada` funcionando para a cobrança
fresca e **muda para a retomada pura** — o call-site que o próprio docblock
chama de *"a linha que JÁ tinha `transactionId` nasce cobrada"*. As 337 travas
do meu escopo, e depois os **2116 casos do `apps/web` inteiro**, ficam idênticos.

**E eu não parei no sobrevivente.** Escrevi a sonda que faltava, para separar
*"mutante equivalente"* de *"buraco de trava"*:

```
[S1/P10] retomada PURA que falha de novo NÃO destrava a entry
  1. execução A cobra, o download falha  → a entry fica travada (âncora: cobranças=1)
  2. o carimbo VENCE (processo morto)    → a execução seguinte toma trava PRÓPRIA
  3. execução B é retomada PURA e o download falha de novo
  🔴 a entry continua travada?
```

| | pristino | sob `P10` |
|---|---|---|
| `[S1/P10]` | ✅ passa | 🔴 **reprova** |
| `[S1b/P10]` (a edição continua recusada) | ✅ passa | 🔴 **reprova** |

⚠️ **O passo 2 é o que torna o caso real, e quase me fez errar para menos.** Na
retomada que entra pelo ramo `!trava.tomada` o destrave **já é no-op** — o
conserto do F3 condiciona o `finally` ao carimbo desta execução. Se eu tivesse
medido só aquele caminho, teria escrito *"P10 é equivalente"*. É **depois do
vencimento do carimbo** (10 min), quando a execução nova estampa carimbo
próprio, que a janela abre. Aí sim: entry destravada, médico corrige a nota,
reassina, **e a assinatura paga da execução anterior pousa sobre o texto novo**.

`P13` e `P14` são a **outra** metade descoberta, e ela é a que o comentário do
código chama de contrato:

> *"a gravação acima pode falhar (o `putObject` do PDF assinado, o `update`, o
> `auditLog`) e nesses desfechos a trava CONTINUA de pé"* · *"A ordem entre esta
> linha e o bloco acima é o contrato: soltar antes de gravar é exatamente o
> defeito que o N4 mediu."*

**Não há um único caso em que a gravação falhe.** A bancada de
`assinatura-trava-da-corrida.test.ts` dubla `buildStorage` com
`putObject: async () => {}` — sem gancho de falha. O varrimento das 23 classes
injeta erro em `aoAssinar` e `aoBaixar`, **os dois dentro de
`assinarComRetomada`**; nenhum depois dele. Para medir, tive de acrescentar
`aoGravar` à minha cópia da bancada:

| | pristino | sob `P14` (solta antes de gravar) | sob `P13` (nunca solta) |
|---|---|---|---|
| `[S2/P14]` gravação falha ⇒ não destrava | ✅ passa | 🔴 **reprova** | ✅ passa |
| `[S3/P13]` sucesso ⇒ destrava | ✅ passa | ✅ passa | 🔴 **reprova** |

☠️ **Por que `[S3/P13]` não existia**: o caso que parece cobri-lo — *"terminada a
assinatura, a edição volta a ser possível"* — **faz a assinatura FALHAR** de
propósito (`aoAssinar` lança), para o prontuário não cair na trava dos 30 min do
`icpSignedAt`. Ele nunca observa uma assinatura **bem-sucedida**. Logo **nenhum
caso da suíte olha a trava da entry depois do caminho feliz**.

---

## 2. O instrumento, conferido ANTES de qualquer número

### 2.1 Isolamento da worktree — por EXECUÇÃO, não por leitura

A worktree nasceu **sem `node_modules`**. `pnpm install --frozen-lockfile`
(13,3 s) + `pnpm db:generate` produziram symlinks **relativos**:

```
apps/web/node_modules/@repo/core -> ../../../../packages/core
  realpath = .../worktrees/g4-disc4/packages/core
```

⚠️ Ler o symlink não é prova. **A prova é a execução**: `throw` plantado em
`loteSegueApos` (`packages/core/src/assinatura/falha.ts`), suíte rodada daqui:

| | resultado |
|---|---|
| com a mutação em `packages/core` | **9 casos falham** |
| restaurado | **298/298 verde** |

Mutação em `packages/core` **alcança** o `apps/web` desta worktree. O
`node_modules` juncionado que a ordem alertava **não existe aqui**.

### 2.2 Determinismo, antes do número

| escopo | b1 | b2 |
|---|---|---|
| `web` (17 arquivos de assinatura) | 298/298 | 298/298 |
| `webdb` (3 arquivos `.db.test.ts`) | 39/39 | 39/39 |

**337 casos, duas linhas de base idênticas, zero flaky.** Os 39 do `webdb`
**executaram** (não `skipped`) — o achado nomeado da 3ª rodada está consertado e
eu medi o conserto: com `RUN_DB_TESTS=1` e sem `DATABASE_URL`, o
`apps/web/test/setup.ts` agora **falha alto** em vez de emudecer.

### 2.3 O que a bancada dubla — e por que isso muda o que a campanha alcança

☠️ **Fato de instrumento que decide metade das leituras deste relatório**: a
bancada de `assinatura-trava-da-corrida.test.ts` dubla o **cliente Prisma**
(`vi.doMock("@repo/db")` com `signatureAttempt.upsert/update/findFirst/updateMany`),
**não o repositório**. Ou seja: o `temAssinaturaPagaPendente` **real**, com as
suas três cláusulas de `where`, **roda** nesse escopo — e é por isso que `P03`,
`P04` e `P16` morrem lá, sem banco.

⚠️ **O que isso NÃO prova**: o SQL. Nenhum teste chama
`temAssinaturaPagaPendente` contra o Postgres — nem
`assinatura-concorrencia.db.test.ts`, nem `assinatura-trava-da-corrida.db.test.ts`.
O **predicado** está provado; o **índice, a policy de RLS e o plano** da consulta
nova, não. Fica declarado, não suposto.

### 2.4 O domínio das classes de erro, MEDIDO e não lido do docblock

```
MEDIDO  modulos=2  core=18  nosso=3  inteiro=21  exportsDeErroNoCore=21
```

Confere com o que o helper promete: 21 exportados no `@repo/core`, **18**
visíveis à varredura (3 saem pelo PREDICADO, não por nome), 3 do nosso lado,
**+2 crus = 23 por posição**. A trava de inventário cresceu de 3 para 23, como
alegado.

### 2.5 ⛔ O que eu me RECUSEI a medir, e o que custou

`DIRECT_URL` aponta, nesta máquina, para o **`neondb_owner`** do Neon de dev.
A ordem proíbe, o `MEMORY` desta casa registra um banco apagado por uma URL
apontada para o lugar errado, e eu ia rodar **109 suítes com código mutado**.
**Não exportei.**

O preço, medido: **6 arquivos do `apps/web`** e **5 do `@repo/db`** não coletam.

⚠️ **Isso NÃO contamina o veredito, e a razão é verificável, não confortável**:

- Os 6 do `apps/web` são de IA/assistente (`ai-spend-alert`, `assistant-escrita`,
  `assistant-escrita-sabotagem`, `assistant-franquia`, `assistant-marca-horario`,
  `assistant-ponta-a-ponta`). Medido: **0 referências** a `signature-attempt`,
  `actions/signature`, `signProntuario`, `assinarComRetomada` ou
  `temAssinaturaPagaPendente` em qualquer um deles.
- Os 5 do `@repo/db` **não podem** alcançar o código mutado: ele vive em
  `apps/web`, e `packages/db` não importa `apps/web` — é a fronteira de módulo do
  `docs/arquitetura-mvp.md`. Conferido: as únicas ocorrências de `apps/web` lá
  são **comentários**.
- E a classificação é **diferencial**: base e mutante veem o mesmo conjunto não
  coletado.

⛔ **O que continua sem resposta deste gate**: se o `migrate:deploy` do CI produz
um banco equivalente do zero, e se a consulta nova tem índice. Só o CI rodando
transforma isso em fato.

---

## 3. Os 5 sobreviventes, um a um — cada um com a sonda que o acendeu

Os quatro reais foram **re-medidos contra o comando inteiro do CI**
(`vitest run` no `apps/web`, **2116 casos**): **zero vermelhos novos** nos quatro.
São sobreviventes do CI, não do meu recorte.

### 🔴 P10 — a retomada pura nasce muda (§1)

`criarEstadoDaCobranca` vira campo simples e só `tentarAssinar` avisa à mão.
**Dano**: assinatura paga pousando sobre texto corrigido — o N4, pelo caminho da
retomada. **Teste que falta**: `[S1/P10]` e `[S1b/P10]` (§1), prontos.

☠️ E há uma leitura de projeto por trás: o `set` de `criarEstadoDaCobranca`
existe, segundo o próprio docblock, para que *"o terceiro ponto que alguém
acrescentar amanhã"* não nasça mudo. Medido — **`P09`, que troca o `set` por duas
chamadas à mão preservando o comportamento, SOBREVIVE**. O `set` é uma boa
defesa de projeto e **não tem trava nenhuma**; quem o remover num refactor não
acende nada. É decisão do dono se isso merece uma trava (eu escreveria a do
`P10`, que é sobre a propriedade, e não uma sobre a forma do `set`).

### 🔴 P14 — a janela entre a cobrança e a gravação (§1)

**Dano**: `putObject`/`update`/`auditLog` falham depois da cobrança, a entry
destrava, o médico edita e a retomada pousa a assinatura paga sobre o texto novo.
**Teste que falta**: `[S2/P14]`, e ele exige um gancho `aoGravar` na bancada
(o `buildStorage` dublado hoje não falha nunca).

### 🟡 P13 — ninguém olha a trava depois do caminho feliz (§1)

**Dano**: carimbo pendurado na entry depois de assinatura bem-sucedida. Menor,
porque quem recusa a edição a partir dali é o `icpSignedAt` — mas o carimbo
pendurado também é o que o `!trava.tomada` lê na próxima execução.
**Teste que falta**: `[S3/P13]`.

### 🟡 P15 — a cláusula `transactionId: { not: null }` não é afirmada

Removê-la faz `temAssinaturaPagaPendente` responder *"sim"* para **qualquer**
tentativa aberta, inclusive uma que nunca pagou — e a recusa da entry deixa de
acontecer.

☠️ **Aqui eu peguei um erro do MEU instrumento, e ele quase virou um veredito
errado.** Minha primeira sonda afirmava
`expect(segunda.error).toContain("já está sendo assinado agora")` — e **passava
sob a mutação**. Fui ver por quê: existem **duas** frases quase idênticas, a da
entry (*"Este **prontuário** já está sendo assinado agora…"*, em
`actions/signature.ts:888`) e a do ato cobrado (*"Este **item** já está sendo
assinado agora…"*, `packages/core/src/errors.ts:157`). Eu havia casado o trecho
**comum**, que é a asserção sobre o objeto errado. Apertei para
`"Este prontuário já está sendo assinado agora"` e remedi:

| | pristino | sob `P15` |
|---|---|---|
| `[S4/P15]` sonda **frouxa** | ✅ passa | ⚠️ **passa** (falso equivalente) |
| `[S4/P15]` sonda **apertada** | ✅ passa | 🔴 **reprova** |

**`P15` não é equivalente.** O dinheiro continua protegido — quem barra a
segunda cobrança é a trava do ato cobrado, defesa em profundidade que funcionou
nos dois escopos —, mas **muda qual trava recusa e o que o médico lê**. 🟡, e
teria virado ⚪ se eu tivesse acreditado na primeira medição.

### ⚪ P21 — mutante EQUIVALENTE, não é lacuna

`provaGravada: jaCobrada` → `false`. Sobrevive porque **é equivalente**:
`provaEmFuga = cobrada && transactionId !== null && !provaGravada`, e na retomada
pura `estado.transactionId` é `null` (só `tentarAssinar` o preenche) — logo
`provaEmFuga` é `false` dos dois jeitos. No caminho que cobra, `jaCobrada` já é
`false`. Nenhuma das 5 sondas acendeu. **Não conto como buraco.**

---

## 4. Os sete itens que a ordem mandou mutar — um a um

| # | O que a ordem pediu | Mutação | Medido |
|---|---|---|---|
| **1** | o `aoCobrar` **não subir** (2ª volta; coder mediu **3**) | `P01` | 🟢 **morre com 3** — ✅ **exato** |
| | idem, pelo outro lado (o `set` não avisa) | `P19` | 🟢 morre (3) |
| | idem, o aviso chega e não muda nada | `P17` | 🟢 morre (4) |
| **2** | o destrave **incondicional** (1ª volta; coder mediu **4**) | `P02` | 🟢 **morre com 4** — ✅ **exato** |
| | o defeito **oposto** (nunca destrava) | `P02b` | 🟢 morre (3) |
| **3** | `temAssinaturaPagaPendente` sempre `false` | `P03` | 🟢 morre (3) |
| | …e sempre `true` | `P04` | 🟢 morre (2) |
| | a action nem pergunta / pergunta e ignora | `P20`/`P20b` | 🟢 morre (3) / (2) |
| | o `targetKind` some do `where` | `P16` | 🟢 morre (3) |
| | o `transactionId: { not: null }` some | **`P15`** | 🔴 **SOBREVIVE** (§3) |
| **4** | o `catch` volta a **tocar** na variável | `P05` (zera) | 🟢 morre (4) |
| | a **2ª volta LITERAL** (lista de dois códigos no `catch`) | `P06` | 🟢 **morre com 5** |
| **5** | a derivação reduzida a **um módulo** | `P07` (só o nosso) | 🟢 morre (2) |
| | …e só o `@repo/core` | `P08` | 🟡 **morre com 1** — ver abaixo |
| | a varredura devolve **vazio** | `P07b` | 🟢 morre (3) |
| **6** | o `set cobrada` por **duas chamadas à mão** | `P09` (as duas avisam) | ⚪ **sobrevive** — a trava **não percebe** |
| | só `tentarAssinar` avisa | **`P10`** | 🔴 **SOBREVIVE** (§1) |
| | só a retomada pura avisa | `P11` | 🟢 morre (3) |
| | **nenhum** dos dois avisa | `P11b` | 🟢 morre (3) |
| **7** | sondas de refatoração devem **sobreviver** | §5 | **5 de 6** |

### 🟡 O `P08` e a margem de DUAS classes

`P08` morre com **um único vermelho**: `🔴 o domínio é o dos DOIS módulos`. A
âncora vizinha — *"a varredura enxerga classes de erro nos DOIS módulos"* — **não
acende**, e a razão é estrutural: ela **itera a própria constante que deveria
guardar** (`MODULOS_COM_ERRO_DE_ASSINATURA`). Encolher a lista encolhe o `for`, e
a exigência *"cada módulo listado devolve ≥ 3"* passa a ser verdade trivial.

Quem pegou o `P08` foi o `toBeGreaterThanOrEqual(20)` do caso irmão. **Medido: o
`@repo/core` sozinho devolve 18.** ⚠️ **A margem é de DUAS classes**: no dia em
que ele publicar mais duas classes de erro com `code` estável, tirar
`@/lib/signature-attempt` da derivação passará **nas três asserções** —
`20 > 3` ✅, `20 >= 20` ✅, âncora por módulo ✅ — e o domínio do sweep voltará a
ser parcial **sem nada acender**. É o mesmo defeito N4b, com contador regressivo.

**Proposta** (não apliquei — não conserto produção): a âncora afirmar sobre a
**relação**, não sobre a lista — *o domínio inteiro é estritamente maior que o de
`@repo/core` sozinho* —, que é a forma que não envelhece.

---

## 5. As sondas de refatoração — 5 de 6, e a 6ª foi erro MEU

Mutações que **preservam o comportamento**. Aqui **morrer é a má notícia**.

| sonda | o que muda | resultado |
|---|---|---|
| `P09` | o `set` vira campo + aviso manual nos dois pontos | ✅ sobrevive |
| `P18` | o aviso deixa de ser só-na-subida (avisa a cada `true`) | ✅ sobrevive |
| `R03` | a ORDEM no timer: `rejeitar` antes de `aoEstourar` | ✅ sobrevive |
| `R04` | a variável booleana vira objeto mutável (`{ pode: false }`) | ✅ sobrevive |
| `R05` | a pergunta da retomada vira `const` nomeada antes do `if` | ✅ sobrevive |
| `R02` | `findFirst + !== null` → `count > 0` | ⚠️ **MORREU — e não é trava presa à forma** |

☠️ **O `R02` é o segundo erro do meu próprio instrumento nesta rodada, e o
declaro em vez de contá-lo contra o código.** Ele morreu com **6 vermelhos de
EXPLOSÃO e zero de asserção** — assinatura de instrumento, não de trava. A causa:
a bancada dubla o cliente Prisma e **não implementa `signatureAttempt.count`**.
A sonda quebrou o dublê, não a propriedade. **Sonda inválida como escrita; não
conta como trava guardando sintaxe.** Fica registrada para ninguém "descobrir"
depois que a malha prende a forma da consulta — ela não prende.

**Descontado o `R02`, a malha prende propriedade e não sintaxe: 5/5.**

---

## 6. As âncoras anti-vácuo — 7/7, nenhuma superfície vazia

Um `throw` no CORPO. Suíte idêntica = a função não executa.

| Âncora | Superfície | Resultado |
|---|---|---|
| A01 | `temAssinaturaPagaPendente` (implementação **real**) | 🟢 morta (6 explosões) |
| A02 | `criarEstadoDaCobranca` | 🟢 morta (47 asserção + 19 explosão) |
| A03 | `comDeadline` | 🟢 morta (20) |
| A04 | `podePousarAPartirDeAgora` (o aviso É chamado) | 🟢 morta (11 + 1) |
| A05 | `varrerClassesDeErro` | 🟢 morta (8 explosões) |
| A06 | o ramo `!trava.tomada` da action | 🟢 morta (6 explosões) |
| A07 | o `finally` que decide o destrave | 🟢 morta (24 explosões) |

**Nenhuma das superfícies novas do N4 é vácuo.** O `A04` é o que fecha o
argumento do `P10`: o aviso **é** chamado — o que falta não é execução, é
**asserção sobre o instante da retomada**.

---

## 7. Saúde da suíte e veredito de arquitetura

| Faixa | Sinal medido | Leitura |
|---|---|---|
| 🟢 **Confortável** | `apps/web` **2116 casos em 125 s**; `@repo/core` **973 em 18 s**; `@repo/contracts` **611 em 7 s**; `@repo/db` **210 em 22 s**. Soma ≈ **3 min**. | Muito abaixo dos 10 min. **Paralelizar continua desnecessário.** |
| 🟢 **Resolvido** | O achado nomeado da 3ª rodada (`setup.ts` mudo). Medido: `RUN_DB_TESTS=1` sem `DATABASE_URL` **para a rodada** com mensagem que aponta o papel `zyma_app`. | A trava que ficava em silêncio virou trava que fala. Saiu da lista. |
| 🟡 **Atenção** | `testTimeout` de 30 s — **item herdado da 2ª rodada, ainda aberto**. Nesta rodada, 109 execuções, **zero estouros e zero flaky**. | A margem só aparece sob carga. Continua decisão do dono; não é bloqueio deste gate. |
| 🟡 **Atenção** | A margem de **2 classes** da trava de inventário (§4). | Trava com contador regressivo. Barata de consertar: afirmar a relação em vez do limiar. |
| 🟡 **Atenção** | **11 arquivos** (6 no `web`, 5 no `db`) exigem `DIRECT_URL` de papel owner para **colar**, não para asserção. | Quem mede fora do CI escolhe entre não medi-los e expor o owner. Provei que nenhum alcança o código deste sprint (§2.5), mas a estrutura é frágil. |
| 🟡 **Atenção** | `packages/db/test/verificacao-publica.rls.test.ts` reprova pela **própria guarda** de `-pooler`. Idêntico à 3ª rodada. | **Instrumento, não defeito** — no CI o endpoint é `localhost:5432`, sem pooler. |

⛔ **Carga e p95 não são deste gate** e não os inventei: quem os mede é
`testar-sistema:carga`. Nenhum número de latência sai daqui.

---

## 8. Prova de restauração

Nenhuma mutação minha, e nenhuma sonda minha, sobreviveu à campanha.

```
$ git -C .claude/worktrees/g4-disc4 status --porcelain
(vazio)
$ git -C .claude/worktrees/g4-disc4 rev-parse --short HEAD
ab856aa
$ grep -rn "ANCORA-VACUO\|ANCORA-ISOLAMENTO\|SONDAS r4\|aoGravar" apps/web packages
(vazio)
$ ls apps/web/test/sonda-r4.test.ts apps/web/test/sonda-dominio.test.ts
(nao existem)
```

Os dois drivers restauram com `git checkout -- .` **depois de cada mutação** e
conferem `git status --porcelain` no fim; os dois lotes fecharam com
`worktree limpa ao fim`. A árvore principal `C:\Users\fabio\dev\medicine` **não
foi tocada** — este arquivo é a única escrita nela.

---

## Entreguei

- Campanha de **25 mutações semânticas de defeito** sobre a trava da entry e sua
  órbita + **7 âncoras anti-vácuo** + **6 sondas de refatoração**, em **109
  rodadas de vitest**, com classificador **diferencial por nome de caso** — nunca
  por exit code.
- **O número único que a ordem pediu: 20/25 = 80,0% como o CI roda hoje**, com
  **63 vermelhos de asserção e 0 de explosão** na campanha de defeito (a
  separação está em cada linha da §4).
- **Os 7 itens da ordem medidos um a um** (§4), incluindo as duas alegações
  numéricas do coder — **3 para o `aoCobrar` e 4 para o destrave: exatas**.
- **4 lacunas reais nomeadas** (`P10` 🔴, `P14` 🔴, `P13` 🟡, `P15` 🟡) e
  **1 mutante equivalente** (`P21` ⚪) — cada lacuna **provada por sonda
  descartável** que passa no pristino e reprova sob a mutação, não por leitura.
- **5 sondas descartáveis** escritas, rodadas (5/5 verdes no pristino) e
  **removidas**; elas são o teste que falta, prontas para o coder dono.
- O **M15 da 3ª rodada remedido e FECHADO** (`M15a` 3, `M15b` 8).
- Isolamento provado **por execução** (9 falhas com `throw` em `packages/core`);
  determinismo em 2 linhas de base idênticas (337 casos, zero flaky) **antes** de
  qualquer número; os 4 sobreviventes re-medidos contra o comando **inteiro** do
  CI (2116 casos, zero vermelhos novos).
- **Dois erros do meu próprio instrumento, declarados e corrigidos**: a sonda
  frouxa do `P15` (que quase o classificou como equivalente) e a sonda `R02`
  inválida (morreu por buraco do dublê, não por trava presa à forma).

## Decisões que tomei sozinho

- **Não exportei `DIRECT_URL`** (papel `neondb_owner`), aceitando que 11 arquivos
  não coletassem. O palpite: nenhum deles alcança o código mutado. **Se eu
  estiver errado**, algum sobrevivente meu seria morto no CI e eu estaria
  reportando lacuna que não existe. Mitigado por prova, não por confiança: 0
  referências medidas nos 6 do `web` e fronteira de módulo nos 5 do `db` (§2.5).
- **Classifiquei o `P21` como EQUIVALENTE**, não como sobrevivente-lacuna. O
  palpite: `estado.transactionId` é `null` na retomada pura, então `provaEmFuga`
  não muda. **Se eu estiver errado**, existe uma lacuna onde eu disse que não
  existe; nenhuma das 5 sondas acendeu sobre ele.
- **Rodei a campanha em escopo reduzido** (337 casos) e re-medi **só os
  sobreviventes** contra o CI cheio. **Se estiver errado, eu SUB-contaria
  mortes** — nunca super-contaria —, e a re-medição dos 4 fecha esse risco.
- **Reprovei por DOMÍNIO e não por taxa.** 80,0% seria discutível sozinho; o que
  decide é que 2 dos 3 instantes que o próprio código declara não têm trava, e
  que os dois reinstalam o dano irreversível do N4. **Se eu estiver errado sobre
  a severidade**, o `P10` e o `P14` são 🟡 e não 🔴 — mas a direção do meu erro
  seria superestimar um risco de assinatura ICP irreversível, que é o lado certo
  para errar neste sprint.
- **Não apliquei conserto nenhum** em produção. Não toquei em `progress`. As
  sondas foram removidas.

## Preciso que você faça

1. **Mandar o coder dono escrever as 4 travas que faltam** — elas são a
   reprovação inteira, e as três primeiras são 🔴/🟡 do mesmo dano:
   `[S1]`+`[S1b]` (retomada pura que falha de novo não destrava · **`P10`**),
   `[S2]` (a gravação falha depois da cobrança e não destrava · **`P14`** — exige
   um gancho `aoGravar` na bancada), `[S3]` (o caminho FELIZ solta a trava ·
   **`P13`**) e `[S4]` (a recusa vem da trava da ENTRY, com a frase dela ·
   **`P15`**). O texto das cinco está na §1 e na §3; nenhuma precisa ser
   reinventada.
2. **Decidir sobre a margem de 2 classes da trava de inventário (§4)** — trocar o
   `toBeGreaterThanOrEqual(20)` por uma afirmação de **relação**, ou aceitar que
   a trava perde a pegada quando o `@repo/core` publicar mais duas classes de
   erro. É barato agora e invisível depois.
3. **Decidir se o `set` de `criarEstadoDaCobranca` merece trava própria** — hoje
   ele é uma boa defesa de projeto que **nada guarda** (`P09` sobrevive). Eu
   escreveria só a do `P10`, que é sobre a propriedade; travar o `set` seria
   travar a forma. A chamada é sua.
4. **Decidir se `temAssinaturaPagaPendente` ganha um caso contra o Postgres**
   (§2.3): hoje o predicado está provado contra o cliente dublado, e o índice, a
   policy e o plano da consulta nova não estão. É a mesma pergunta que o
   `signature-attempt.rls.test.ts` já responde para a outra coluna.
5. **Decidir sobre o `testTimeout` de 30 s** (🟡 herdado da 2ª rodada, **terceira
   rodada em aberto**): 109 execuções sem um estouro, mas a margem só aparece sob
   carga. Subir, ou reduzir o paralelismo no CI.
6. **Confirmar que o CI de verdade fica verde** — tudo aqui foi medido contra o
   Neon de dev, com 11 arquivos fora por recusa de credencial de owner. A
   equivalência do banco do runner continua **análise**, não medição; a primeira
   execução real do job `testes` em PR é o que a converte em fato.
