# Gate `testar-sistema:discriminacao` — sprint 4 da `SPEC-ICP-CERTILLION` (3ª rodada)

> ## 🟢 VEREDITO: APROVADO
>
> A 2ª rodada reprovou **pelo lugar**, não pela taxa: as garantias que dão nome
> ao sprint viviam atrás de `RUN_DB_TESTS=1`, e o `ci.yml` não ligava a flag. O
> lugar mudou, e eu **medi a mudança** — não li o `ci.yml` e acreditei.
>
> | Medida | 2ª rodada | **3ª rodada (866e54e)** |
> |---|---|---|
> | Mutações semânticas | 51 | **67** (51 + 16 novas) |
> | **Mortas COMO O CI RODA HOJE** | **26 / 51 — 51,0%** | **64 / 67 — 95,5%** |
> | Mortas com o banco ligado | 40 / 51 — 78,4% | *(a distinção deixou de existir)* |
> | Sobreviventes | 11 | **3** |
> | Vermelhos de **ASSERÇÃO** | 206 | **314** |
> | Vermelhos de **EXPLOSÃO** | 8 | **27** |
> | Âncoras anti-vácuo mortas | 7 / 8 (A01 em vácuo) | **8 / 8** |
> | Sondas de refatoração que sobreviveram | — | **4 / 4** |
> | Rodadas de vitest auditadas | 142 | **144** |
>
> ☠️ **A DIVISÃO DA 2ª RODADA DEIXOU DE EXISTIR, e este é o achado central.**
> Em `866e54e` o job `testes` roda `web` **com `RUN_DB_TESTS=1`** e ganhou um job
> de `@repo/db`. Logo `webdb` e `db` passaram a estar **dentro** do CI, e não há
> mais dois números para dar — há **um**: **95,5%**.
>
> 📏 **A prova de que a mudança pegou, medida e não deduzida**: o comando
> `pnpm --filter web test` fecha hoje em **2159 casos com 1 skipped**. Na 2ª
> rodada o mesmo comando fechava com **91 skipped**. **90 casos que não
> executavam passaram a executar** — e é exatamente onde moram a trava do ato
> cobrado, o destrave condicional ao dono (F3) e o `SignatureProofLostError`.

- **Alvo**: `866e54e`, worktree exclusiva `.claude/worktrees/g4-disc3` (detached).
- **Medido em**: 29/08/2026. Árvore principal **não tocada**, salvo este arquivo.
- **Banco**: papel **`zyma_app`**, `rolsuper or rolbypassrls = false`,
  **PostgreSQL 17.11** — a mesma major do `postgres:17` do runner (B425 · B443).

---

## 1. 🔴 ACHADO NOMEADO — a suíte que parece verde porque não roda

> **Este é o achado mais importante do relatório depois do número, e ele não é
> sobre o código do sprint: é sobre o instrumento com que todo mundo mede.**

`apps/web/test/setup.ts` **não carrega dotenv**. O de `packages/db` carrega
(`process.loadEnvFile()`); o do `apps/web` não tem nada.

A consequência, medida na primeira linha de base desta rodada:

```
[webdb] total=39  passed=0  failed=0  success=False      ← DATABASE_URL ausente
[webdb] total=39  passed=39 failed=0  success=True       ← com a variável exportada
```

Sem `DATABASE_URL` no ambiente do processo, o `describe.skipIf` desliga os 39
casos e eles são marcados **`skipped`** — a rodada **não fica vermelha**, fica
*silenciosa*. Se eu tivesse medido em cima daquilo, **toda mutação guardada por
banco teria contado como SOBREVIVENTE** — as 5 da trava do ato cobrado, as 4 da
prova da cobrança, as 5 do resumo do lote. Eu teria reprovado o sprint inteiro
por um buraco que não existe, com 144 rodadas de evidência aparentemente sólida
por baixo.

**A distinção que precisa ficar escrita:**

| Onde | De onde vem `DATABASE_URL` | O que acontece se faltar |
|---|---|---|
| **No CI** | do bloco `env:` do job `testes` (`ci.yml`) | não falta — o job a declara |
| **Local** | de **nenhum lugar automático** | 39 casos viram `skipped`, suíte "verde" |

⚠️ `apps/web/.env.local` **existe e tem a variável certa** — e não adianta: o
runner do `apps/web` não o lê. Quem roda `pnpm --filter web test` na própria
máquina, sem `export`, mede uma suíte que não testa banco nenhum **e não é
avisado disso**.

☠️ **É a explicação de por que a lacuna do CI ficou invisível tanto tempo.** O
sinal de "faltam testes de banco no CI" e o sinal de "faltam testes de banco na
minha máquina" são o **mesmo silêncio**. Ninguém vê um vermelho; todo mundo vê
verde. A 2ª rodada só achou a lacuna porque foi ler o `ci.yml`, não porque
alguma suíte reclamou.

**Proposta** (não apliquei — não conserto produção): `apps/web/test/setup.ts`
ganhar o mesmo `process.loadEnvFile?.()` que `packages/db/test/setup.ts` já tem,
**ou** o `skipIf` passar a falhar alto quando `RUN_DB_TESTS=1` está ligado e
`DATABASE_URL` não está — *pedir banco e não ter banco é erro, não é motivo de
pular*.

---

## 2. O instrumento, conferido ANTES de medir

### 2.1 Isolamento da worktree — por EXECUÇÃO, não por leitura

A worktree nasceu **sem `node_modules`**. `pnpm install --frozen-lockfile`
(12,9 s) + `db:generate` produziram symlinks **relativos**:

```
apps/web/node_modules/@repo/core -> ../../../../packages/core
  realpath = .../worktrees/g4-disc3/packages/core
```

⚠️ Ler o symlink não é prova. **A prova é a execução**: `throw` plantado em
`loteSegueApos` (`packages/core/src/assinatura/falha.ts`), suíte do `apps/web`
rodada **da worktree**:

| | resultado |
|---|---|
| com a mutação em `packages/core` | **9 casos falham** |
| restaurado | **74/74 verde** |

Mutação em `packages/core` **alcança** o `apps/web` daqui. O `node_modules`
juncionado que a ordem alertava **não existe nesta worktree**.

### 2.2 Determinismo, antes do número

Duas linhas de base completas dos quatro escopos, idênticas:

| escopo | b1 | b2 |
|---|---|---|
| web (22 arquivos) | 323/323 · 28 s | 323/323 · 32 s |
| webdb (3 arquivos) | 39/39 · 41 s | 39/39 · 43 s |
| core (5 arquivos) | 75/75 · 4 s | 75/75 · 4 s |
| db (1 arquivo) | 10/10 · 12 s | 10/10 · 13 s |

**447 casos, zero flaky.** Só depois disto a campanha valeu.

### 2.3 As âncoras que o `5149bc0`/`291666a` moveram

Das 57 âncoras herdadas, **3 deixaram de casar** — e isso é sinal de vida, não
defeito: `M21` (o `SIGNATURE_TIMEOUT_MS` virou `TRAVA_DA_EDICAO_MS`), `M22`/`M23`
(a hora foi para a frente). Re-derivadas contra o código de hoje. As 77 âncoras
finais casam **exatamente uma vez** cada, conferido antes de aplicar qualquer
uma.

### 2.4 O vermelho de base que é instrumento, não defeito

`packages/db/test/verificacao-publica.rls.test.ts` reprova pela **própria
guarda** quando o endpoint tem `-pooler` — e o `DATABASE_URL` de dev tem. Ele
aparece como **1 vermelho na linha de base do `db`** (262/263) e o classificador
diferencial o ignora, porque ele está vermelho **antes** de qualquer mutação. No
CI o endpoint é `localhost:5432`, sem pooler. **Instrumento, não defeito** —
conforme declarado na ordem.

### 2.5 O que eu NÃO consegui reproduzir, declarado

⛔ **Não há Docker nem `psql` nesta máquina.** Não subi um `postgres:17`
descartável: medi contra o **Neon de dev** (PostgreSQL 17.11, papel `zyma_app`,
sem BYPASSRLS). O que isso **não** prova: que o `migrate:deploy` do CI produz um
banco equivalente do zero. O que eu pude conferir por **leitura do SQL**, e
declaro como raciocínio e não como medição: a `20260721000001_app_role_grants`
faz `ALTER DEFAULT PRIVILEGES … TO zyma_app` **sem cláusula `FOR ROLE`**, então
ela se aplica ao papel que está migrando — no CI, o `postgres`, que cria **todas**
as tabelas seguintes na mesma execução. Não há buraco de grant só-no-CI para a
`SignatureAttempt`. **Isso é análise, não medição** — e a única forma de virar
medição é o CI rodar.

### 2.6 O subconjunto, e por que os sobreviventes foram re-medidos no CI cheio

Os escopos da campanha são **subconjuntos** (22 arquivos no `web`). Kill achado
no subconjunto é kill de verdade; **sobrevivente no subconjunto não é
sobrevivente do CI**. Os 3 finais foram re-medidos contra o comando literal
`pnpm --filter web test` (**2159 casos**): **zero vermelhos novos** nos três.
São sobreviventes do CI, não do meu recorte.

---

## 3. Os 3 sobreviventes — e o que cada um é de verdade

### 🟡 M15 — a linha que se contradiz (o único achado real)

`cobrada: tentativa.transactionId !== null` → `false`
(`apps/web/lib/signature-attempt.ts:647`)

Sobrevivente **também na 2ª rodada**, e continua vivo. O que ele produz, rastreado
até o efeito:

1. Numa **retomada pura** (a linha já tem `transactionId`, só falta baixar) que
   falhe no download, `estado.cobrada` passa a nascer `false`.
2. O `catch` grava `manterAssinada: estado.cobrada` → `false`.
3. `registrarErro` então aplica `{ status: "ERRO" }`.

⚠️ **E aqui eu corrijo para BAIXO a minha própria suspeita inicial**: fui ver se
isso produzia segunda cobrança, e **não produz**. O `registrarErro` só escreve
`transactionId` quando ele é *truthy*, então a prova **não é apagada** — e a
próxima execução continua entrando pelo ramo `transactionId !== null`, que **só
baixa**. Não há segunda assinatura ICP aqui.

O que há é uma linha que **afirma duas coisas incompatíveis**: `transactionId`
preenchido (assinatura real, paga) com `status: "ERRO"`. O próprio código chama
esse estado pelo nome, três linhas acima: *"`transactionId` sem `ASSINADA` seria
uma linha que se contradiz"*. E ela é lida: `lerResumoDoLote` conta por `status`,
então o médico veria **"falhou"** sobre um documento que está assinado e pago.

**Teste que falta**: uma retomada pura que falha no download mantém a linha
`ASSINADA`. É a única asserção que separa "crédito gasto virou tentativa
perdida" de "crédito gasto continua registrado".

### 🔵 N10 — o separador do rótulo, sem trava

``` `${hora} · ${title}` ``` → ``` `${hora}${title}` ``` (`rotulo-de-artefato.ts`)

`14:42Receita de Maria` em vez de `14:42 · Receita de Maria`. **O desempate
continua funcionando** — os dois rótulos seguem distintos na tela, e é isso que
a trava cobra. Ninguém afirma o separador.

É legibilidade, não correção, e o custo de errar é zero em dinheiro. Registro
como **🔵 e não como lacuna**: uma asserção sobre o separador seria trava de
formatação, e a regra da casa é não travar o formatador. **Decisão do dono se
vale escrever** — eu não escreveria.

### ⚪ N17 — mutante EQUIVALENTE, não é lacuna

`OR: alvos.map(a => ({ targetKind: a.kind, targetId: a.id }))` →
`({ targetId: a.id })`

Sobrevive porque **é equivalente**: os `targetId` são identificadores únicos, e
a chave do agregado — `` `${l.targetKind}|${l.targetId}` `` — **continua
carregando o kind**. Uma linha de outro `targetKind` que entrasse pelo `where`
afrouxado cairia num balde que nenhum alvo lê.

⚠️ **E a dimensão está coberta pelos dois lados**: `N16` (tirar o kind da
**chave**) morre com **8** vermelhos e `N18` (tirar o kind da **leitura**) morre
com **8**. O `targetKind` é load-bearing nesses dois lugares e tem trava nos
dois. **Não conto N17 como buraco** — conto como mutante equivalente, que é
resultado honesto de campanha, não dívida.

> **Somando com honestidade**: dos 3 sobreviventes, **1 é lacuna real e 🟡**,
> 1 é cosmético e 1 é equivalente. Contra 11 na rodada anterior, dos quais
> nenhum era equivalente.

---

## 4. As alegações do coder — conferidas uma a uma

⛔ **Não confiei: refiz.** A coluna "medido" é minha, por nome de caso.

| # | alegado | medido | onde | veredito |
|---|---|---|---|---|
| **M03** | 2 (um por `targetKind`) | **2** no `.db.test.ts` (+5 no `web`) | `assinatura-concorrencia.db.test.ts` | ✅ **exato** |
| **M06** | 4 | 5 | `tetos-das-travas` (2) + `trava-da-corrida` (3) | ✅ mata mais |
| **M07** | 7 | **9** | 5 no `web` + 4 no `webdb` | ✅ mata mais |
| **M08** | 1 | **1** | `assinatura-concorrencia.db.test.ts` | ✅ exato |
| **M42** | 3 | **3** | `assinatura-resumo-do-lote.db.test.ts` | ✅ exato |
| **M43** | 5 | **5** | idem | ✅ exato |
| **M44** | 1 | **1** | idem | ✅ exato |
| **M45** | 4 | **4** | idem | ✅ exato |
| **M46** | 2 | **2** | idem | ✅ exato |
| **M47** | 3 (um por tipo) | **3** | `assinatura-trava-da-corrida.test.ts` | ✅ exato |
| **M48** | 1 | **1** | idem | ✅ exato |

⚠️ **Uma armadilha que quase me fez conferir a coisa errada**: o **M03** morre
**também no escopo `web`**, com 5 vermelhos em três arquivos que **não são** o
teste novo. Se eu tivesse parado no primeiro vermelho, teria escrito "M03 morto"
sem nunca ter executado o caso que o coder escreveu. Fui buscá-lo no `webdb` de
propósito — e lá estão os **2**, com os nomes completos:

```
🔴 em DOCUMENT,   o destrave de A não libera a trava de B — e o terceiro é recusado @spec:AC-4.2.7
🔴 em PRONTUARIO, o destrave de A não libera a trava de B — e o terceiro é recusado @spec:AC-4.2.7
```

**A grade sobre `targetKind` é real e responde célula a célula.**

---

## 5. Os quatro julgamentos que a ordem pediu

### ✅ 1. M03 — morre nos dois `targetKind`

**Confirmado por mutação** (§4), e a construção resiste à leitura: a asserção é
sobre a **propriedade** (*o terceiro processo não cobra*), nunca sobre a coluna
`signingStartedAt` — ler a coluna aprovaria qualquer conserto que a mantivesse e
deixasse de barrar a cobrança. Tem **âncora do lado oposto** (destrave legítimo →
o terceiro assina), sem a qual "o terceiro foi recusado" seria verdade por prisão
e não por proteção. E o `sourceSha256` é o **do PDF real** — com um sha inventado
a terceira execução abriria outra linha e o caso passaria sem tocar a trava.

### ✅ 2. M07 — a fixture parou de derivar do valor sob teste

**Confirmado.** `envelhecerCarimbo` usa `Date.now() - 24 * 60 * 60_000` — **24 h
literais**. O `vencido()` de `assinatura-trava-da-corrida.db.test.ts`, que era
`Date.now() - TETO - 5_000`, virou literal também.

☠️ **A semente da B442 está arrancada**: o valor esperado não é mais recalculado
pela constante que ele testa, então ele **não acompanha mais a mutação**. E o
literal só é seguro porque o teto **ganhou teto** —
`TETO_MAXIMO_DE_UMA_TRAVA_MS = 30 * 60_000`, com `toBeLessThanOrEqual`. As duas
peças se sustentam: sem o teto do teto, 24 h literais seriam um número solto.

Medido: **M07 morre com 9 vermelhos**, incluindo `carimbo VELHO (processo morto)
expira — a entry não fica presa`, que é justamente o caso que antes concordava
com a mutação.

### ✅ 3. M47/M48 — o mapa injetivo prova a PROPRIEDADE, não a forma

**Este era o julgamento mais difícil, e eu o resolvi com uma mutação nova em vez
de opinião.**

O argumento do coder: os 4 artefatos mapeiam para `AD_RB` (D51), então a mutação
é **identidade** e nenhuma asserção sobre o valor pode discordar; a bancada
injeta um mapa injetivo. A pergunta legítima é se isso prova a propriedade ou se
é a trava guardando a forma do conserto.

**Como decidi**: plantei a **N12** — `SIGNATURE_PROFILE_BY_KIND[doc.kind]` →
`"AD_RB"` **literal**. Essa mutação é, em produção, **indistinguível** do código
correto (todos os kinds valem `AD_RB`); ela só se separa se a trava de fato
exercer a *indexação por kind*.

**N12 morre com 2 vermelhos.** Logo a trava prende **a propriedade** — *o perfil
que chega ao provedor é o do artefato* —, e não o texto da expressão. Um conserto
que hardcodasse o perfil seria pego.

E a construção tem a âncora certa no lugar certo: o caso
`ÂNCORA: o mapa de PRODUÇÃO hoje não separa os kinds` afirma
`new Set(Object.values(SIGNATURE_PROFILE_BY_KIND)).size === 1`. **No dia em que a
D51 mudar, esse caso fica vermelho e alguém relê o bloco** — que é exatamente o
que impede o mapa injetivo de virar capricho esquecido. Sem ela, a primeira
pessoa a "simplificar" devolveria a trava à cegueira com a suíte verde.

✅ **Julgo procedente.** É dublê para tornar observável uma propriedade que a
D51 esconde — não é trava presa ao conserto.

### ✅ 4. M46 — um alvo por caso, e os sentidos não se cancelam mais

**Confirmado.** São **dois `it` independentes**, cada um com **um** alvo
(`ALVOS[0]`) e cada um afirmando o agregado inteiro:

- `falhou e depois deu certo` → `{assinados:1, falharam:0, naoTentados:0}`
- `deu certo e depois falhou` → `{assinados:0, falharam:1, naoTentados:0}`

Sob a mutação (o "primeiro vence" virando "último vence"), **cada um discorda
sozinho** — medido: **M46 morre com 2 vermelhos**, um por caso. O dominó em cruz
que fez a 1ª versão sobreviver está desfeito.

---

## 6. As 16 mutações NOVAS — sobre o que o último lote criou

| # | mutação | resultado |
|---|---|---|
| **N01** | alias → `120_000` (o `SIGNATURE_TIMEOUT_MS`) | 🟢 morta (4) — **a janela do N2 reabre e acende** |
| **N04** | alias → `40 min` (acima do teto do teto) | 🟢 morta (1) — o defeito oposto também acende |
| **N05** | `signature.deadline` → `signature.rate_limited` | 🟢 morta (2) |
| **N06** | remove `signature.prova_perdida` da lista | 🟢 morta (1) |
| **N07** | `assinaturaPodePousar = false` (o predicado não é consultado) | 🟢 morta (1) |
| **N08** | `if (!assinaturaPodePousar)` → `if (true)` (libera sempre) | 🟢 morta (1) |
| **N09** | **a hora volta para o SUFIXO** (o defeito real do `5149bc0`) | 🟢 morta (6) |
| **N10** | o separador some | 🔵 **sobrevive** (§3) |
| **N11** | rótulo cortado na origem — o TIPO some | 🟢 morta (7) |
| **N12** | perfil vira literal `"AD_RB"` | 🟢 morta (2) — §5.3 |
| **N13** | `orderBy` `desc` → `asc` | 🟢 morta (2) |
| **N14** | `orderBy` removido | 🟢 morta (1) |
| **N15** | `"BAIXADA"` → `"ASSINADA"` (status inexistente) | 🟢 morta (6) |
| **N16** | a **chave** do agregado perde `targetKind` | 🟢 morta (8) |
| **N17** | o **`where`** perde `targetKind` | ⚪ **equivalente** (§3) |
| **N18** | a **leitura** perde `targetKind` | 🟢 morta (8) |

☠️ **O N09 é o que fecha o círculo do `5149bc0`.** Ele reinstala, palavra por
palavra, o defeito que existia: o desempate presente na string e comido pelo
`truncate` antes de chegar à tela. Ele **morre com 6 vermelhos** — e morre porque
a trava agora corta no orçamento visível **antes** de comparar. A trava anterior,
que afirmava sobre `textContent`, aprovava isso.

E a trava **foi vista reprovando**: o arquivo tem dois casos `META` que usam a
**mesma** expressão `distintosNaTela` — com o desempate no sufixo ela devolve
`1` (pega o defeito), com ele no prefixo devolve `2`. Um helper que parasse de
cortar reprovaria ali, em vez de aprovar silenciosamente lá adiante.

### As 4 sondas de refatoração — nenhuma travou a FORMA

Mutações que **preservam o comportamento**. Aqui **morrer seria a má notícia**:
significaria trava presa ao formato do conserto em vez da propriedade.

| sonda | o que muda | resultado |
|---|---|---|
| **N02** | alias vira **cópia** com o mesmo valor (`10 * 60_000`) | ✅ sobrevive |
| **N03** | teto de edição **maior** (25 min), dentro do teto | ✅ sobrevive |
| **R01** | template literal → concatenação, saída idêntica | ✅ sobrevive |
| **R02** | `{...MAPA}[kind]` — mesma leitura, outra expressão | ✅ sobrevive |

**4/4 sobrevivem.** A malha do sprint 4 prende **propriedade**, não sintaxe.

⚠️ **Uma consequência do N02/N03 que merece ficar escrita**: o docblock promete
que `TRAVA_DA_EDICAO_MS` é *"ALIAS, não cópia"*, mas o que a suíte guarda é a
**relação** (`≥ TRAVA_DO_ATO_COBRADO_MS` e `≤ TETO_MAXIMO`). Trocar o alias por
uma cópia de mesmo valor **passa**. Isso está **coerente com a propriedade que o
próprio arquivo declara** (*"igualdade é uma das formas de satisfazê-la; um teto
de edição MAIOR também satisfaz"*) — então **não é defeito**, e a promessa de
identidade é do comentário, não do contrato. Registro para ninguém "descobrir"
isso depois como se fosse buraco.

---

## 7. As âncoras anti-vácuo — 8/8, e o vácuo da 2ª rodada fechou

| Âncora | Superfície | 2ª rodada | **3ª rodada** |
|---|---|---|---|
| **A01** | **`lerResumoDoLote`** | 🔴 **VÁCUO** | 🟢 **morta (9)** — no `webdb` |
| A02 | `assinarComRetomada` | 🟢 (30) | 🟢 morta (36) |
| A03 | `tomarTravaDaCobranca` (repo real) | 🟢 (11) | 🟢 morta (17) |
| A04 | `tomarTravaDaAssinatura` | 🟢 (24) | 🟢 morta (28) |
| A05 | `liberarTravaDaAssinatura` | 🟢 (23) | 🟢 morta (25) |
| A06 | `rotuloDeArtefato` | 🟢 (102) | 🟢 morta (104) |
| A07 | `signDocument` | 🟢 (12) | 🟢 morta (15) |
| A08 | `signProntuario` | 🟢 (24) | 🟢 morta (28) |

☠️ **O A01 é a mudança mais importante desta tabela.** Na 2ª rodada um `throw` no
corpo de `lerResumoDoLote` deixava os 2122 casos **idênticos**: a função era
dublada nos três arquivos que a citavam e executada por nenhum. Hoje ela tem
execução real contra o Postgres, e o `throw` derruba **9 casos**. Foi o vácuo que
sustentava M42–M46 — e ele fechou.

---

## 8. Saúde da suíte e veredito de arquitetura

| Faixa | Sinal medido | Leitura |
|---|---|---|
| 🟢 **Confortável** | `pnpm --filter web test` **2159 casos em 128–140 s**; `@repo/core` **973 em 17 s**; `@repo/db` **263 em 22–26 s**. Soma ≈ **3 min**. | Muito abaixo dos 10 min. **Paralelizar não é necessário**, e o banco de CI custou ~40 s no `web` — barato pelo que comprou. |
| 🟡 **Atenção** | `testTimeout` de 30 s. Nesta rodada, com a máquina livre, **nenhum caso estourou** e **zero flaky em 144 rodadas**. A 2ª rodada viu 31,2 s sob contenção. | A margem existe mas é fina, e **só aparece sob carga**. Continua sendo decisão do dono (item aberto da rodada anterior); não é bloqueio deste gate. |
| 🟡 **Atenção** | `apps/web/test/setup.ts` sem dotenv (**§1**). | Suíte local mente por omissão. É o item de maior alcance deste relatório: atinge todo mundo que rodar a suíte, não só este sprint. |
| 🟢 **Resolvido** | Os **36 casos fora do CI** da 2ª rodada. Medido: **91 skipped → 1 skipped** no `pnpm --filter web test`. | A faixa 🔴 da rodada anterior **saiu**. Era o gate; deixou de ser. |

⛔ **Carga e p95 não são deste gate** e não os inventei: quem os mede é
`testar-sistema:carga`. Nenhum número de latência sai daqui.

⚠️ **O que este gate NÃO prova**, declarado: mutei o portão `packages/db/src/tenant.ts`
para exercitar o RLS (D01–D03, todas mortas), **não as migrations** — regra
permanente do projeto. Isso mede se o *guc* chega certo; **não** se a policy em si
está bem escrita. Essa pergunta continua sem resposta deste gate, como na 2ª rodada.

---

## 9. Prova de restauração

Nenhuma mutação minha sobreviveu à campanha.

```
$ git -C .claude/worktrees/g4-disc3 status --porcelain
(vazio)
$ git rev-parse --short HEAD
866e54e
$ grep -rn "ANCORA-A0\|ANCORA-ISOLAMENTO" apps/web/lib apps/web/components \
      packages/core/src packages/db/src
(vazio)

# e as três suítes do job `testes`, como o ci.yml as escreve:
$ pnpm --filter web       test   → 2159 total | 2158 passed | 1 skipped | 128 s ✅
$ pnpm --filter @repo/core test   →  973 total |  973 passed | 0 skipped |  18 s ✅
$ pnpm --filter @repo/db   test   →  263 total |  262 passed | 1 failed  |  22 s ⚠️
                                     └─ verificacao-publica.rls.test.ts, guarda de
                                        `-pooler` (§2.4). Idêntico à linha de base
                                        ANTES da campanha. No CI não há pooler.
```

A árvore principal `C:\Users\fabio\dev\medicine` **não foi tocada** — este
arquivo é a única escrita nela. **`progress` não foi alterado.**

---

## Entreguei

- Campanha de **67 mutações semânticas** (as 51 da 2ª rodada, com 3 âncoras
  re-derivadas, + **16 novas** sobre o que o último lote criou) + **8 âncoras
  anti-vácuo** + **4 sondas de refatoração**, em **144 rodadas de vitest**, com
  classificador **diferencial por nome de caso** — nunca por exit code.
- **O número único que a ordem pediu: 64/67 = 95,5% como o CI roda hoje** — e a
  demonstração de que a divisão da 2ª rodada deixou de existir, medida em
  `91 skipped → 1 skipped`.
- Vermelhos separados: **314 de asserção**, **27 de explosão**.
- Isolamento da worktree provado **por execução**; determinismo provado em 2
  linhas de base idênticas (447 casos, zero flaky) **antes** de qualquer número.
- 3 sobreviventes nomeados e **classificados por natureza** — 1 lacuna real (🟡),
  1 cosmético (🔵), 1 **mutante equivalente** —, cada um re-medido contra o
  comando **inteiro** do CI (2159 casos), não contra o meu recorte.
- As 11 alegações do coder conferidas uma a uma: **9 exatas, 2 matam mais** do
  que ele alegou. Nenhuma inflada.
- Os 4 julgamentos da ordem respondidos, o mais difícil (M47/M48) **decidido por
  mutação nova (N12), não por opinião**.
- Um achado nomeado de instrumento (**§1**) que vale além deste sprint.

## Decisões que tomei sozinho

- **Classifiquei o N17 como mutante EQUIVALENTE em vez de sobrevivente.** O
  palpite: `targetId` é único, e a chave do agregado ainda carrega o kind — então
  a mutação não muda comportamento. **Se eu estiver errado**, existe uma lacuna
  onde eu disse que não existe; o custo seria contar `PRONTUARIO` e `DOCUMENT` de
  mesmo id no mesmo balde. Mitigado por N16 e N18, que cobrem a dimensão pelos
  dois lados e **morrem com 8 vermelhos cada**.
- **Corrigi para BAIXO a severidade do M15.** Minha primeira leitura foi "segunda
  cobrança"; fui ler o `registrarErro` e ele **não apaga** o `transactionId`, então
  a retentativa continua entrando pelo ramo que só baixa. **Se eu estiver errado**,
  o M15 é 🔴 e não 🟡 — mas a direção do meu erro seria subestimar, e por isso
  deixei o mecanismo inteiro escrito no §3 para outro conferir sem refazer.
- **Rodei a campanha em escopo reduzido** e re-medi **só os sobreviventes** contra
  o CI cheio. O palpite: teste distante não mata mutação que o teste próximo não
  mata. **Se estiver errado, eu SUB-contaria mortes** — nunca super-contaria —, e
  a re-medição dos 3 fecha exatamente esse risco.
- **Medi contra o Neon de dev** (PG 17.11, `zyma_app`), não contra um
  `postgres:17` descartável: não há Docker nem `psql` nesta máquina. O que isso
  não prova está declarado no **§2.5**.
- **Não apliquei conserto nenhum** em produção — sobrevivente é achado, não tarefa
  minha. Não toquei em `progress`.

## Preciso que você faça

1. **Decidir o conserto do `apps/web/test/setup.ts` (§1)** — é o item de maior
   alcance daqui e não é do sprint 4: hoje qualquer pessoa que rode
   `pnpm --filter web test` sem `export DATABASE_URL` recebe **39 casos de banco
   pulados e uma suíte que parece verde**. As duas saídas são `loadEnvFile()` no
   setup **ou** falhar alto quando `RUN_DB_TESTS=1` e não há `DATABASE_URL`.
   Qual delas é sua.
2. **Mandar o coder dono escrever o teste do M15** — a retomada pura que falha no
   download mantém a linha `ASSINADA`. É a única lacuna real que sobrou, e o
   sintoma é o resumo do lote dizer *"falhou"* sobre documento assinado e pago.
3. **Decidir se o N10 vale trava** (🔵): o separador do rótulo não tem asserção.
   Eu **não** escreveria — travar separador é travar formatador —, mas a chamada
   é sua.
4. **Decidir sobre o `testTimeout` de 30 s** (faixa 🟡, item herdado da 2ª rodada,
   ainda aberto): nesta rodada não estourou com a máquina livre, mas a margem só
   aparece sob carga. Subir, ou reduzir o paralelismo no CI.
5. **Confirmar que o CI de verdade fica verde** — tudo aqui foi medido contra o
   Neon de dev. A equivalência do banco do runner é **análise minha** (§2.5), e a
   primeira execução real do job `testes` em PR é o que a transforma em fato.
