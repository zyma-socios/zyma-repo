# Gate `testar-sistema:discriminacao` — sprint 4 da `SPEC-ICP-CERTILLION` (re-rodada)

> ## 🔴 VEREDITO: REPROVADO
>
> **Não pela taxa** — a taxa é boa. Pelo **lugar** onde os sobreviventes estão e
> por **onde a malha que os mata não roda**.
>
> | Medida | Valor |
> |---|---|
> | Mutações aplicadas | **51** (+ 8 âncoras anti-vácuo) |
> | Mortas **como o CI roda hoje** | **26 / 51 — 51,0%** |
> | Mortas **com `RUN_DB_TESTS=1`** (só local) | **40 / 51 — 78,4%** |
> | Sobreviventes finais, com tudo ligado | **11** |
> | Vermelhos de **ASSERÇÃO** | **206** |
> | Vermelhos de **EXPLOSÃO** | **8** (6 de `TypeError`, 2 de `beforeAll` derrubado) |
> | Rodadas de vitest auditadas | 142 |
>
> ☠️ **A razão da reprovação, em uma frase**: as garantias que dão nome ao
> sprint — *"assinar de verdade, **sem pagar duas vezes**"* — são guardadas
> **exclusivamente** por 36 casos que vivem atrás de `RUN_DB_TESTS=1`, e o
> `.github/workflows/ci.yml` **não liga essa flag**. Em PR nenhum, hoje,
> qualquer uma das 11 mutações abaixo passaria verde: anular a trava do ato
> cobrado, tornar o destrave incondicional de novo (o defeito F3), apagar a
> gravação independente do `transactionId`, matar o `SignatureProofLostError`.
> **Teste que não roda no CI não existe** — e aqui o que não roda é justamente
> o que separa uma assinatura ICP-Brasil cobrada de duas.

- **Alvo**: `437b3d6`, worktree exclusiva `.claude/worktrees/g4-discrim2` (detached).
- **Medido em**: 29/08/2026, 14:48–16:10 (-03). Árvore principal **não tocada**,
  salvo este arquivo.
- **Banco**: papel **`zyma_app`** (`DATABASE_URL`), conferido por
  `select current_user` antes de qualquer teste. ⛔ `DIRECT_URL` é
  `neondb_owner` e **nenhuma migration foi rodada** (B443).

---

## 1. O instrumento, conferido ANTES de medir — e o erro que ele me poupou

A rodada anterior morreu por instrumento. Esta gastou o primeiro terço do tempo
provando o instrumento, e **valeu três vezes**.

### 1.1 O isolamento da worktree — provado por EXECUÇÃO, não por leitura

A worktree nasceu **sem `node_modules`** (nada juncionado). Um `pnpm install`
limpo (11,6 s) produziu symlinks **relativos** que resolvem para dentro dela:

```
apps/web/node_modules/@repo/core -> ../../../../packages/core
  realpath = .../worktrees/g4-discrim2/packages/core
```

⚠️ Ler o symlink não é prova. **A prova é a execução**: plantei
`throw new Error("ANCORA-ISOLAMENTO-CORE")` em `loteSegueApos`
(`packages/core`) e rodei a suíte do `apps/web` **da worktree**:

| | resultado |
|---|---|
| com a mutação em `packages/core` | **9 casos falham + 52 erros** |
| restaurado | **74/74 verde** |

`@repo/core` resolve para a fonte de lá. Mutação em `packages/core` **alcança**
o `apps/web`. O `prisma generate` também gerou dentro da worktree.

### 1.2 A linha de base — e o `exit code 0` que quase me enganou de novo

A primeira rodada completa do `apps/web` voltou com **`[exited with code 0]`**.
☠️ Esse zero é do **wrapper de background**, não do vitest. O JSON dizia
`success: false`, **2 falhas**. Ler o zero teria repetido, na forma exata, o
erro que anulou a campanha anterior.

As duas falhas estavam em `nucleo-clinico-do-encontro-responde.tsx`, **fora do
sprint 4**: uma estourou o teto em **31,2 s** contra os 30 s do `testTimeout`, e
a seguinte quebrou com *"Found multiple elements"* — a contaminação em cascata
que o próprio `vitest.config.ts` documenta (**B418**). **Provado como
instrumento**: o mesmo arquivo isolado deu **57/57 verde em 13,1 s**; e a
rodada final, com a máquina livre, deu **2031/2031**. Não é defeito.

### 1.3 Determinismo, antes do número

*"Suíte que alterna de contagem não é flake até prova"* — então provei o
contrário: **4 rodadas da base do escopo**, todas `299/299`, 18–20 s,
**zero casos flaky**. Só depois disso a campanha valeu.

E foi bom ter feito, porque o cruzamento pegou uma inflação: a **M13** apareceu
com **10 vermelhos novos** na 1ª rodada e **1** na 2ª. As outras 9 eram
contenção de CPU minha, rodando `grep` ao lado. **25 das 26 mortes da leva 1
são reproduzíveis exatamente** (r1 = r2). O número que este relatório usa é o
**estável**, nunca o bruto.

### 1.4 ☠️ O falso sobrevivente que o meu próprio classificador produziu

A mutação **D02** (tirar o `set_config` do tenant de dentro do `withTenant`)
apareceu como **SOBREVIVENTE**. Isso seria um achado gravíssimo — RLS sem guc
passando batido. **Fui conferir o instrumento antes de acusar o código.**

Rodando à mão, o que acontece é outra coisa: a mutação derruba o `beforeAll`
(a escrita é barrada pelo `WITH CHECK` do RLS), e o vitest então marca os 10
casos como **`skipped`**, não `failed`:

```
success: False | suites falhas: 2 | testes falhos: 0 | pending: 10
```

Meu classificador contava `assertionResults` com `status == "failed"` — e
**skip não é failed**. A suíte ficou vermelha; eu é que estava cego.

✅ **Corrigido e re-auditado sobre as 142 rodadas gravadas**: só **D02 e D03**
tinham esse formato. Ambas viram **MORTAS** (classe EXPLOSÃO, falha de
`beforeAll`). Nenhum outro sobrevivente deste relatório tem essa origem — todas
as demais rodadas correram inteiras, com a contagem de casos íntegra e
`pending = 0`.

### 1.5 As âncoras anti-vácuo

Antes de interpretar sobrevivente, é preciso saber se o código **roda**.

| Âncora | Superfície | Resultado |
|---|---|---|
| A02 | `assinarComRetomada` | 🟢 morta (30) |
| A03 | `tomarTravaDaCobranca` (repositório **real**) | 🟢 morta (11) |
| A04 | `tomarTravaDaAssinatura` | 🟢 morta (24) |
| A05 | `liberarTravaDaAssinatura` | 🟢 morta (23) |
| A06 | `rotuloDeArtefato` | 🟢 morta (102) |
| A07 | `signDocument` | 🟢 morta (12) |
| A08 | `signProntuario` | 🟢 morta (24) |
| **A01** | **`lerResumoDoLote`** | 🔴 **SOBREVIVEU — vácuo** |

---

## 2. Os 11 sobreviventes, um a um

Estes sobrevivem **mesmo com `RUN_DB_TESTS=1` e o banco de verdade**. Não é
"falta rodar a suíte certa": é trava que não existe.

### 🔴 Grupo A — a trava do ato cobrado, o que sobra dela

**M03 · `liberarTravaDaCobranca` sem a cláusula do dono**
`where: { id, signingStartedAt: carimbo }` → `where: { id }`.
☠️ **É o defeito F3 restaurado, na trava da COBRANÇA** — e ele passa. O comentário
do código chama essa cláusula de *"CONDICIONAL AO DONO (F3)"*, mas nada a
prova. Contraste que fecha o argumento: a **M17**, a MESMA mutação na trava da
ENTRY (`trava-da-assinatura.ts`), **morre** sob a suíte de banco. Uma das duas
travas tem o caso da sequência A-rouba-B-apaga; a outra herdou o docblock e não
o teste.
**Custo real**: A desiste, o `finally` dele apaga o carimbo de B, e um terceiro
processo toma a trava sobre um artefato cuja assinatura está em voo — segunda
cobrança ICP-Brasil, sobre PDF que não se reescreve nem se apaga.

**M07 · `TRAVA_DO_ATO_COBRADO_MS` para o lado grande**
`10 * 60_000` → `10 * 60_000 * 1000` (≈ 116 dias).
A trava da relação existe e é boa — `expect(TRAVA_DO_ATO_COBRADO_MS).toBeGreaterThan(SIGNATURE_TIMEOUT_MS)` mata a M06 (o lado pequeno).
⚠️ Mas ela guarda **uma direção só**. Com a constante inflada, o artefato que
teve um processo morto no meio fica **inassinável por meses**, e o único teste
que fala do assunto continua verde. O caso *"carimbo abandonado não prende o
artefato para sempre"* usa `Date.now() - TRAVA_DO_ATO_COBRADO_MS - 60_000`:
envelhece **em função da própria constante**, então acompanha a mutação e nunca
discorda. É a família *"o esperado recalculado como o código calcula"*.

**M08 · o `finally` libera a trava mesmo com a prova perdida**
`if (carimboDaTrava && !provaPerdida)` → `if (carimboDaTrava)`.
O docblock diz que este é *"o único caso em que a trava NÃO é liberada: um
carimbo de pé é a última coisa que segura uma segunda cobrança sobre uma
assinatura que já existe"*. **Nenhum teste afirma isso.** O ramo é alcançado
(M09/M12 morrem ali), mas o que ninguém verifica é o **estado da trava depois**.

**M15 · `cobrada: tentativa.transactionId !== null` → `false`**
O `catch` deixa de saber que a linha já estava cobrada. Sobrevive porque a
propriedade é observada só pela via do `manterAssinada` (M13, que morre) — o
campo em si nunca é lido por asserção.

### 🔴 Grupo B — o resumo do lote (AC-4.3.3): cinco mutações e um vácuo

`lerResumoDoLote` é **dublado nos três arquivos que o citam**
(`assinatura-lote.test.tsx`, `assinatura-botao-individual.test.tsx`,
`rotulo-de-artefato.test.tsx`) e **executado por nenhum**. A âncora **A01**
provou: `throw` no corpo, suíte **verde**.

| # | mutação | o que o médico veria |
|---|---|---|
| **M42** | `status === "BAIXADA"` → `status !== undefined` | tentativa **falhada** conta como assinada |
| **M43** | `naoTentados` e `falharam` trocados | lote abortado reporta erro onde não houve tentativa |
| **M44** | remove `userId: ctx.userId` do `where` | conta o que a **colega** assinou no mesmo minuto (viola a **D58**) |
| **M45** | acrescenta `take: 1` | com 4 alvos, 3 viram "não tentado" |
| **M46** | `if (!maisRecente.has(...))` → sempre `set` | o resumo passa a refletir a tentativa mais **velha** |

⚠️ **Isto não invalida o AC-4.3.3.** O criterion cobra que *"o número exibido é
lido do que `SignatureAttempt` registrou"*, e a suíte prova bem que o painel
**pede ao servidor** e **exibe o que voltou** — inclusive no caso do lote que
abortou no meio. O que ninguém prova é que **o servidor conta certo**. São duas
propriedades e só a primeira tem trava.

### 🔴 Grupo C — o perfil ICP por tipo de documento

**M47** · `SIGNATURE_PROFILE_BY_KIND[doc.kind]` → `SIGNATURE_PROFILE_BY_KIND.PRONTUARIO`
**M48** · o inverso, no `signProntuario`.

☠️ **Não é vácuo** — A07/A08 provam que as duas actions executam (12 e 24
mortes). É **trava cega**: `RECEITA`, `ATESTADO` e `PEDIDO_EXAME` passam a ser
assinados com o perfil do prontuário e **nada acende**. A dimensão
`targetKind` da varredura de domínio está coberta para o **rótulo** e para a
**contagem do lote**, e **não** para a escolha do perfil ICP — que é a única
consequência de `kind` que chega ao provedor.

---

## 3. O que MORREU — e morreu bem

**26 mortas no escopo do CI** (180 vermelhos de asserção, 6 de explosão). O
padrão é limpo: **tudo que é função pura, contrato de `@repo/core` ou
orquestração do painel tem trava que discrimina.**

- **Abortar × seguir**: as três inversões (`M26` default invertido, `M27`
  sempre segue, `M28` sempre aborta) morrem em **20, 28 e 5** casos no `web`
  **e** no `core`. Trocar a classe do erro (`M29`–`M32`) morre nos dois lados.
  A regra de dinheiro do lote está bem presa.
- **O painel**: ignorar `loteSegueApos` (`M38`) mata 28; invertê-lo (`M39`)
  mata 33.
- **O desempate do rótulo**: tirá-lo (`M22`) mata 7; devolvê-lo para UTC
  (`M23`, a família **B9/B402**) mata 1; e as **duas superfícies** têm trava
  própria — `M40` (painel de assinatura) mata 2, `M41` (painel de documentos)
  mata 1. *Ponteiro, nunca cópia*, com prova.
- **A trava pura** (`travaDaAssinatura`): fronteira `>=` → `>` (`M33`), o
  `Math.max(0, …)` do relógio adiantado (`M34`), `travada: true` fixo (`M35`) —
  todas mortas. **M37** é a única morte por **EXPLOSÃO** da leva (6 vermelhos de
  `TypeError`), ao trocar `!input.signingStartedAt` por `=== undefined`.
- **O RLS** (`AC-4.1.5`): **D01** (guc deixa de ser transaction-local) morre por
  asserção; **D02** e **D03** derrubam o `beforeAll`. E a suíte tem a **âncora
  que exige conteúdo** (*"sob o PRÓPRIO tenant, as tentativas APARECEM"*) — a
  lição do `AGENTS.md` sobre RLS devolver zero linhas sem erro está aplicada.

### As 11 que só morrem com o banco ligado

`M01` `M02` `M04` `M05` — a trava do ato cobrado (4 vermelhos cada, exatamente
a grade `{DOCUMENT, PRONTUARIO} × {2, 3}`) · `M06` a relação dos tetos · `M09`
`M10` `M11` `M12` a prova da cobrança e o `SignatureProofLostError` · `M16` ·
`M17` o destrave condicional da entry.

**Esta lista é o gate.** A malha existe, é boa, e **o CI não a executa**.

---

## 4. As duas perguntas que o coordenador mandou responder

### ✅ T2 — CONFIRMADO, o coder está certo

`apps/web/test/signature-quota.test.ts` importa `podeAssinar` **de verdade**
(sem `vi.doMock`) e varre 9 tamanhos de lote (`0, 1, 2, 3, 4, 5, 20, 21, 1000`
— com o vizinho 20/21 do `rateLimit`, o que é bom desenho).

- **M24** (`{ ok: false, restante: 0 }`) mata **exatamente 9** casos. A alegação
  do coder bate número a número.
- **M25** (`{ ok: true, restante: 0 }`) mata **9** também — a asserção
  `toBeNull()` separa *"não sabemos"* de *"folga zero"*, que é o ponto inteiro
  do tipo.

O vácuo do T2 está fechado. A 5.1 nasce sobre superfície com execução.

### ✅ É GRADE, não cruz disfarçada

Conferi as duas, por leitura do código e pelas mortes:

**No lote** (`assinatura-lote.test.tsx`): **7 classes de falha** (249, 400, 301,
212, 600, 713 e a rejeição **sem código** da D76) × **8 pontos**
`{posição × quantidade}` gerados por `for quantidade of [2,3,4]` com
`Set([1, 2, quantidade])` = **56 células**, mais a âncora *"sem falha nenhuma,
assina TODOS na ordem exibida"*. A asserção de cada célula tem as **duas**
metades — a contagem **e** o prefixo exato da ordem (`ordem.slice(0, esperadas)`),
o que impede o lote que *pula* o item falho de passar pela contagem. Isso é
grade honesta, e responde a `nota_de_dominio_do_lote` (lastro **B442**).

**No banco** (`assinatura-concorrencia.db.test.ts`): `GRADE` explícita
`{DOCUMENT, PRONTUARIO} × {2, 3 simultâneas}` = 4 células, e as quatro
respondem — M01/M02/M04/M05 morrem com 4 vermelhos cada, uma por célula.

⚠️ **A ressalva, e ela é real**: os três tipos de documento (`RECEITA`,
`ATESTADO`, `PEDIDO_EXAME`) entram por `i % 3`, então aparecem — inclusive
carregando a falha, cada um em alguma célula. Mas `kind` só é **load-bearing**
em dois lugares: o rótulo (coberto) e `SIGNATURE_PROFILE_BY_KIND` (**M47/M48,
descoberto**). A grade varre a dimensão onde ela não decide nada e não varre a
única onde ela decide.

---

## 5. Saúde da suíte e veredito de arquitetura

| Faixa | Sinal | Leitura |
|---|---|---|
| 🟢 **Confortável** | `apps/web` completo: **2031 passam, 91 skipped, 75 s**. Escopos: web 299 (19 s), core 75 (3 s), webdb 26 (35 s), db 10 (11 s). | Muito abaixo dos 10 min. Paralelizar não é necessário. |
| 🟡 **Atenção** | `testTimeout` de 30 s com casos que já batem **31,2 s** sob carga. Duas falhas de contenção na base, zero com a máquina livre. | A margem do B418 **acabou**. O sintoma não é lentidão: é a suíte mentir, e contaminar o caso seguinte. Já custou 9 falsos vermelhos nesta rodada. |
| 🔴 **Agir** | **36 casos** do sprint 4 (26 em `apps/web/**.db.test.ts` + 10 em `packages/db`) **nunca rodam no CI**. O `ci.yml` não seta `RUN_DB_TESTS` e não tem job de `@repo/db`. | É o gate. Ver §6. |

⚠️ O comentário do `ci.yml` está **desatualizado e induz ao erro**: diz que o
único teste de banco é `plan-change-aplicacao.db.test.ts`. O sprint 4 acrescentou
outros dois arquivos, e ninguém atualizou a frase — então quem lê o CI conclui
que não há cobertura de banco faltando.

⛔ **Carga e p95 não são deste gate** e não os inventei: quem os mede é
`testar-sistema:carga`. Nenhum número de latência sai daqui.

---

## 6. O que fazer com cada sobrevivente

Pela regra da skill, sobrevivente tem duas saídas — teste que faltou, ou `D*`
registrado pelo dono. Nenhum fica no limbo.

**Teste que faltou** (o coder dono escreve; eu não conserto produção):

1. **M03** — o caso da trava roubada para `liberarTravaDaCobranca`, espelhando o
   que já existe para a trava da entry. É a mesma sequência A/B/terceiro.
2. **M07** — a relação precisa de **teto**, não só de piso. Um
   `toBeLessThan` contra um limite explícito, e o caso do carimbo abandonado
   com um valor **literal**, nunca derivado da constante.
3. **M08** — asserção sobre o **estado da trava depois** do ramo `provaPerdida`:
   o carimbo continua de pé.
4. **M42–M46** — `lerResumoDoLote` precisa de execução real. O caminho barato é
   um teste de banco no molde do `assinatura-concorrencia.db.test.ts`, com
   linhas em `BAIXADA`/`ERRO`/ausente e **duas** clínicas para prender a D58.
5. **M47/M48** — asserção de que o `profile` que chega ao port é o do `kind`,
   nos **três** tipos de documento e no prontuário.

**Decisão do dono** (`D*`): nenhuma. Todas as 11 guardam propriedade que a SPEC
já declara — não há aqui "guarda sem valor demonstrado".

**Proposta de atualização da SPEC** (descoberta fora do contrato):
o `AC-4.3.3` deveria separar *"o painel exibe o que o servidor mandou"* de
*"o servidor conta certo"*, porque hoje a frase única deixa a segunda metade
sem trava.

---

## 7. Prova de restauração

Nenhuma mutação minha sobrevive.

```
$ git -C .claude/worktrees/g4-discrim2 status --porcelain
(vazio)
$ git rev-parse --short HEAD
437b3d6
$ grep -rn "ANCORA-A0\|ANCORA-ISOLAMENTO" apps/web/lib apps/web/components \
      packages/core/src packages/db/src
(vazio)
$ pnpm exec vitest run          # apps/web, worktree
  Tests  2031 passed | 91 skipped (2122)   Duration 75.26s
```

A árvore principal `C:\Users\fabio\dev\medicine` **não foi tocada** — este
arquivo é a única escrita nela, conforme a ordem. `progress` não foi alterado.

---

## Entreguei

- Campanha de **51 mutações semânticas + 8 âncoras anti-vácuo**, em 142 rodadas
  de vitest, com classificador **diferencial** por nome de caso — não por exit
  code. Catálogo e resultados em
  `C:\Users\fabio\AppData\Local\Temp\claude\C--Users-fabio-dev-medicine\424ab58e-b98c-4c81-ba11-1c25063dadb8\scratchpad\g4\`.
- Isolamento da worktree provado por execução (mutação em `packages/core`
  derruba a suíte do `apps/web`), não por leitura de symlink.
- Determinismo provado (4 bases idênticas, zero flaky) **antes** de qualquer
  número, e re-confirmação de todas as 26 mortes da leva 1.
- Duas taxas separadas — **51,0% como o CI roda** e **78,4% com o banco ligado**
  — porque a distância entre elas **é** o achado.
- Vermelhos separados: **206 de asserção**, **8 de explosão**.
- 11 sobreviventes nomeados, cada um com o mecanismo e a consequência em
  dinheiro real.
- T2 confirmado (9 mortes, exatamente como alegado) e a varredura de domínio
  julgada **grade**, com a ressalva do perfil por `kind`.
- Um falso sobrevivente do meu próprio instrumento (D02) caçado e corrigido,
  com re-auditoria das 142 rodadas.

## Decisões que tomei sozinho

- **Rodei a campanha em escopo reduzido** (21 arquivos no `apps/web`, 5 no
  `core`) em vez da suíte inteira, para caber no relógio. O palpite: teste
  distante não mataria mutação que o teste próximo não mata. **Se estiver
  errado, eu SUB-contei mortes** (falso sobrevivente), nunca super-contei — e
  cada sobrevivente foi depois re-medido contra a suíte de banco. Mitigado, não
  eliminado.
- **Classifiquei estouro de teto (`STACK_TRACE_ERROR`) como não-morte** quando
  não se repetia entre duas rodadas. Se eu estiver errado, subestimei a taxa —
  a direção segura.
- **Não mutei migration nenhuma** para testar RLS (regra permanente do projeto);
  sabotei o portão `packages/db/src/tenant.ts`. Isso mede se o guc chega certo,
  **não** se a policy em si está bem escrita. Essa segunda pergunta continua sem
  resposta deste gate.
- **Não apliquei conserto nenhum** em produção — sobrevivente é achado, não
  tarefa minha.

## Preciso que você faça

1. **Decidir o destino dos 36 casos fora do CI** — e é decisão sua, não minha,
   porque custa dinheiro: ou entra um Postgres de CI (Neon branch efêmero ou
   serviço no runner) com `RUN_DB_TESTS=1` e um job de `@repo/db`, ou o sprint 4
   vai a produção com a trava do ato cobrado **sem rede de CI**. Não há terceira
   opção que eu possa escolher sozinho.
2. **Mandar o coder dono escrever os 5 testes da §6** — em especial o **M03**,
   que é o defeito F3 desguarnecido na trava que protege a **cobrança**.
3. **Aprovar a atualização do `AC-4.3.3`** na SPEC, separando "o painel exibe" de
   "o servidor conta".
4. **Decidir sobre o `testTimeout`** (faixa 🟡): 30 s já não tem margem. Subir,
   ou reduzir o paralelismo no CI — as duas trocam relógio por confiabilidade.
5. **Corrigir o comentário do `ci.yml`** (linhas ~151-155), que afirma existir um
   único teste de banco e por isso esconde a lacuna.
