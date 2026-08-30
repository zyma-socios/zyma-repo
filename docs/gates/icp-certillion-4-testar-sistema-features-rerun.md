# Gate `testar-sistema:features` — sprint 4 da `SPEC-ICP-CERTILLION` (2ª rodada)

- **Data**: 29/08/2026
- **Alvo**: branch `feat/icp-s4-assinar-de-verdade`, **HEAD `437b3d6`**, árvore limpa
- **Rodada anterior**: `docs/gates/icp-certillion-4-testar-sistema-features.md`
  (HEAD `31181c2`, 🔴 REPROVA)
- **Veredito**: 🟢 **APROVA — DELIMITADO**
- **Placar**: **21 🟢 · 0 🔴 · 5 🟡 · 2 ⏸️ = 28**
  (rodada 1: 20 🟢 · 2 🔴 · 4 🟡 · 2 ⏸️)

> ⚠️ **O que este 🟢 afirma e o que ele NÃO afirma.**
> **Afirma**: nenhum dos 28 criteria tem caso taggeado vermelho no HEAD; o
> defeito que reprovou a 1ª rodada (a bomba-relógio) está fechado com o
> mecanismo conferido; e **24 das 25 sabotagens que apliquei mataram exatamente
> o criterion que prometiam**.
> **NÃO afirma** que o sprint está completo: **AC-4.1.1 foi executado pela
> METADE** (o rollback nunca rodou), **cinco criteria têm cláusula sem cobertura
> nenhuma**, e **as 26 travas novas de banco não rodam no CI**. Um `done` que
> ignore isso é delimitado, não completo.

---

## 0. O estado das duas árvores — e a regra desta rodada foi cumprida

| Momento | Árvore principal | Meu worktree |
|---|---|---|
| Início | limpa, `437b3d6` | criado `--detach` em `437b3d6` |
| Fim | **`437b3d6`, `git status` só com `.md` de gates irmãos** | limpo, `437b3d6`, zero `.gatebak` |

⛔ **Nenhuma linha minha entrou na árvore principal.** Toda mutação rodou em
`.claude/worktrees/g4-feat-r2` (ignorado por `.git/info/exclude:7`). Os únicos
arquivos novos na principal ao fim são relatórios de **outros** gates
(`...conserta-design-ruim-rerun.md`, `...testar-sistema-falhas-rerun.md`,
`...verificar-seguranca-full-rerun.md`) — dentro de `docs/gates/`, como a regra
manda. Não os toquei.

### ✅ A armadilha da junção foi consertada ANTES de qualquer medição

A lição da 1ª rodada (`node_modules` junçado não isola `@repo/*`) foi aplicada:
`node_modules` de `.`, `apps/web`, `packages/{core,db,contracts,ui}` foram
recriados como diretórios REAIS com junções para a principal, **exceto `@repo`**,
que aponta para os pacotes do worktree.

```
$ node -e "console.log(require.resolve('@repo/core/package.json'))"   # de apps/web
C:\Users\fabio\dev\medicine\.claude\worktrees\g4-feat-r2\packages\core\package.json
```

**Prova de que o isolamento vale**: a sabotagem **S10** (`loteSegueApos` →
`false`, em `packages/core`) matou **5 casos**. Na 1ª rodada essa mesma mutação
ficou **inerte**, com a suíte 74/74 verde, e quase virou um 🔴 falso.

### ☠️ E o instrumento mordeu de novo — registro para não custar um 🔴 falso

A primeira execução do `eslint` no worktree deu **exit 2**:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@eslint/js' imported from
  ...\g4-feat-r2\packages\eslint-config\next.js
```

Não é defeito do código: eu não tinha montado o `node_modules` de
`packages/eslint-config`. Montado, o mesmo comando saiu **exit 0, saída vazia**.
**Um gate apressado teria reprovado o AC-4.2.5 sobre o próprio instrumento.**
Fica a nota para quem repetir a receita do worktree: `eslint-config` também
precisa de `node_modules`.

---

## 1. A linha de base — e um vermelho que a medição do sprint não enxerga

| Suíte | Comando | Coletados | Resultado | Exit |
|---|---|---|---|---|
| `apps/web` (padrão, **sem** flag) | `npx vitest run` | 138 arq / **2122** | 2031 passam, **91 skipped**, 0 falham | **0** |
| `apps/web` **com `RUN_DB_TESTS=1`** | `RUN_DB_TESTS=1 npx vitest run` | 138 arq / **2122** | 2120 passam, 1 skipped, **1 FALHA** | **1** |
| Os 8 arquivos do sprint, `RUN_DB_TESTS=1` | `npx vitest run <8 arquivos>` | **161** | 161 passam | **0** |
| `@repo/core` | `npx vitest run` | **971** | 0 falham | 0 |
| `@repo/contracts` | `npx vitest run` | **611** | 0 falham | 0 |
| `@repo/db` (arquivo do sprint) | `RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts` | **10** | 0 falham | 0 |

✅ Os **161 casos do sprint** passam, incluindo as 26 travas novas de banco. A
medição do dono (web 2031, 128 arquivos, 0 falhas) confere — e é a do comando
**sem** a flag.

### 🔴 B425 na prática: a flag muda o veredito, e há um vermelho embaixo dela

```
$ RUN_DB_TESTS=1 npx vitest run                     # apps/web, HEAD 437b3d6, árvore PRISTINA
 FAIL  test/assistant-ferramentas.db.test.ts > as ferramentas do assistente contra o banco de dev
       > as 10 ferramentas do papel rodam contra o schema vivo sem estourar
   → expected [ 'buscar_ajuda', …(16) ] to have a length of 10 but got 17

 Test Files  1 failed | 137 passed (138)
      Tests  1 failed | 2120 passed | 1 skipped (2122)
VITEST_EXIT=1
```

⛔ **NÃO é do sprint 4, e não reprova este gate.** É da `SPEC-ASSISTENTE-IA`, e
está vermelho desde antes desta branch:

```
$ git log -1 --format="%h %ad %s" --date=short -- apps/web/test/assistant-ferramentas.db.test.ts
4f0b99f 2026-08-22 feat(assistente): a proposta de escrita e a confirmacao com gate duplo (5.2)

$ git diff --name-only dev...HEAD -- apps/web/lib/assistant apps/web/test/assistant-ferramentas.db.test.ts
(vazio — esta branch não tocou nem o registry nem o teste)
```

O caso afirma **10** ferramentas; o registry vivo entrega **17**. É asserção
caducada, da mesma família da bomba-relógio: a fixture envelheceu e ninguém viu,
**porque nada roda com a flag** — nem o CI, nem o comando padrão. 🐛 Vira bug
próprio (proposta: **B4xx — a contagem de ferramentas do assistente caducou**),
com dono no épico do assistente.

### 🔴 As travas novas de banco NÃO estão no CI

`.github/workflows/ci.yml` roda `pnpm --filter web test` **sem** `RUN_DB_TESTS=1`
(linha 160) e deixa `@repo/db` **fora do job de testes de propósito** (comentário
das linhas 165-170). Consequência medida:

| Trava | Casos | Roda no CI? |
|---|---|---|
| `apps/web/test/assinatura-concorrencia.db.test.ts` | 19 | ❌ skipped |
| `apps/web/test/assinatura-trava-da-corrida.db.test.ts` | 7 | ❌ skipped |
| `packages/db/test/signature-attempt.rls.test.ts` | 10 | ❌ nem roda |

**36 casos** — entre eles os únicos que provam *"o mesmo alvo cobra UMA vez"* —
ficam fora da rede que guarda `dev`. E o comentário do CI está **defasado**:
ele diz que *"o único teste que fala com banco de verdade"* em `apps/web` é
`plan-change-aplicacao.db.test.ts`; hoje são **10 arquivos `*.db.test.ts`** ali.

### Cobertura de tag — conferida **por ARQUIVO** (B424)

O `grep` global de `@spec:AC-4.[123].` casa **25 arquivos**, a maioria de outras
SPECs (assistente, admin). Por arquivo, o que é do sprint 4:

| Arquivo | Criteria (nº de casos) |
|---|---|
| `packages/db/test/signature-attempt.rls.test.ts` | 4.1.1 (3) · 4.1.4 (2) · 4.1.5 (4) |
| `apps/web/lib/actions/__tests__/signature-idempotencia.test.ts` | 4.1.2 (2) · 4.1.3 (2) · 4.1.4 (2) · 4.1.6 (4) |
| `apps/web/test/assinatura-concorrencia.db.test.ts` 🆕 | 4.1.2 (1) · 4.1.3 (1) · 4.1.6 (5) · 4.2.4 (2) · 4.2.7 (8) |
| `apps/web/test/assinatura-trava-da-corrida.db.test.ts` 🆕 | 4.2.2 (1) · 4.2.3 (3) · 4.2.4 (1) |
| `apps/web/test/assinatura-trava-da-corrida.test.ts` | 4.2.2 (3) · 4.2.3 (6) · 4.2.4 (2) · 4.2.6 (2) · 4.2.7 (1) · 4.2.8 (3) · 4.2.9 (3) |
| `apps/web/test/assinatura-lote.test.tsx` | 4.3.1 a 4.3.12 (74) |
| `apps/web/test/signature-quota.test.ts` 🆕 | 4.3.10 (10) |
| `apps/web/test/assinatura-botao-individual.test.tsx` 🆕 | **nenhuma** (4 casos sem tag) |
| `apps/web/test/rotulo-de-artefato.test.tsx` 🆕 | **nenhuma** (7 casos sem tag) |

Os cinco guards da raiz, no worktree:

```
check-disabled-code       exit 0   (864 arquivos)
check-fuso                exit 0   (6 exceções nomeadas)
check-provider-error-body exit 0   (20 adapters)
check-spec-tags           exit 0
check-clinical-access     exit 0
```

---

## 2. As cinco perguntas deste gate, respondidas

### 2.1 🟢 O Achado 1 está fechado — e o mecanismo foi conferido, não o carimbo

```ts
// apps/web/test/assinatura-trava-da-corrida.test.ts:153
signedAt: new Date(Date.now() - 60_000),
```

O arquivo roda **24/24 verdes**, e a **âncora anti-vácuo vive**
(`assinatura-trava-da-corrida.test.ts:453`, *"ÂNCORA: com o prontuário PARADO, a
correção na janela é aceita"*). O comentário acima da linha 141 explica o
episódio e — detalhe fino — **escreve as tags sem prefixo de propósito**, para
não fazer o `check-spec-tags` reprovar a raiz (foi o que o `437b3d6` consertou).

⚠️ **Sobra um instante absoluto no arquivo**, em `assinatura-trava-da-corrida.test.ts:259`
(`updatedAt: new Date("2026-08-29T12:00:00.000Z")` na linha falsa de
`SignatureAttempt`). **Não é bomba**: esse valor nunca é confrontado com
`Date.now()` dentro de uma janela — vira o `signedAt` de uma retomada, e nada o
compara com o relógio. Fica o registro para quem for varrer a família.

### 2.2 Os quatro 🟡 de cláusula sem cobertura: **CONFIRMADOS, os quatro**

O coder não os tocou, e a medição concorda.

| 🟡 | Medição no HEAD `437b3d6` | Veredito |
|---|---|---|
| `lerResumoDoLote` nunca exercitado (AC-4.3.3) | 3 arquivos o mencionam e **os 3 fazem `vi.doMock`** (`assinatura-lote.test.tsx:213`, `assinatura-botao-individual.test.tsx:82`, `rotulo-de-artefato.test.tsx:119`). A implementação de `apps/web/lib/actions/signature.ts:533` **não tem um único teste**. | **segue 🟡** |
| `comDeadline`/`SignatureDeadlineError` (AC-4.2.4) | Ocorrências em teste: **zero**. A única é `test/helpers/dublar-retomada.ts:61`, que **substitui** a classe por um dublê — não a exercita. | **segue 🟡** |
| A janela do rate limit nunca desliza (AC-4.2.9) | `apps/web/lib/rate-limit.ts` **não tem arquivo de teste nenhum** (`ls apps/web/test/*rate*` → vazio). Os 3 casos de AC-4.2.9 cobrem 20/21ª, o lote de 4 e a retomada — nenhum faz a janela expirar. | **segue 🟡** |
| AC-4.3.5 sem evento de teclado | `grep -n "keyDown\|keyUp\|keyPress\|userEvent" apps/web/test/assinatura-lote.test.tsx` → **zero linhas**. Os 3 casos provam associação `htmlFor`, clique no rótulo e ausência de `tabindex` positivo — a ESTRUTURA que torna o teclado possível. | **segue 🟡** |

E o **AC-4.3.3 ganhou prova experimental** nesta rodada — ver S11, §3.

### 2.3 As travas novas provam o que a tag promete? **Sim — com uma nuance**

| Trava nova | Casos | Sabotagem | Mortos | Veredito |
|---|---|---|---|---|
| `signature-quota.test.ts` | 10 | **S1** (`{ok:false, restante:0}` — a M31) | **9 de 10** | ✅ mata |
| `assinatura-concorrencia.db.test.ts` | 19 | **S2** (trava do ato cobrado neutralizada) | 4 (a grade inteira) | ✅ mata |
| " | " | **S7** (`SignatureProofLostError` → erro cru) | 1 | ✅ mata |
| " | " | **S12** (retomada deixa de pular a assinatura) | 6 | ✅ mata |
| " | " | **S18** (envelope vaza `String(error)`) | 2 de 5 classes | ✅ mata onde vaza |
| `assinatura-trava-da-corrida.db.test.ts` | 7 | **S3** (destrave incondicional) | 1 | ✅ mata |
| " | " | **S4** (sem o `OR` da expiração) | 2 | ✅ mata |
| " | " | **S5** (`roubada` sempre `false`) | 1 | ✅ mata |
| " | " | **S23** (a trava deixa de serializar) | 4 | ✅ mata |
| `assinatura-botao-individual.test.tsx` | 4 | **S6** (`loading` do botão individual → `false`) | 2 de 4 | ✅ mata |

**`signature-quota.test.ts` mata a M31, sim — e ela era invisível para todo o resto.**

```
$ npx vitest run test/signature-quota.test.ts test/assinatura-lote.test.tsx
  # com  return { ok: false, restante: 0 };  em lib/signature-quota.ts
  Tests  9 failed | 75 passed (84)      VITEST_EXIT=1
```

Os 9 mortos são os 9 tamanhos de lote (`0,1,2,3,4,5,20,21,1000`), com a frase
*"a 4.3 recusou um lote: teto inventado antes da Q2"*. O 10º sobrevive **por
desenho** — ele afirma sobre as CHAVES (`["ok","restante"]`), e a mutação não
acrescenta chave. 🔴 **E `assinatura-lote.test.tsx` ficou 74/74 VERDE sob a
mesma mutação** — é a prova de que o dublê era exatamente o buraco que o T2
apontou, e de que este arquivo é a única coisa entre a M31 e o médico.

⚠️ **A nuance, e ela é um achado novo — ver §4/A2**: os 4 casos de
`assinatura-botao-individual.test.tsx` e os 7 de `rotulo-de-artefato.test.tsx`
**não carregam tag `@spec:` nenhuma**. Eles discriminam (S6 e S9 provam), mas
não prometem criterion nenhum: o `check-spec-tags` não tem o que conferir e o
`evaluator` não os alcança por criterion.

### 2.4 A grade de concorrência **é grade**, e a medição prova

`assinatura-concorrencia.db.test.ts:289-296` monta o produto cartesiano
completo:

```ts
const GRADE = [
  { kind: "DOCUMENT",   simultaneas: 2 },
  { kind: "DOCUMENT",   simultaneas: 3 },
  { kind: "PRONTUARIO", simultaneas: 2 },
  { kind: "PRONTUARIO", simultaneas: 3 },
];
```

**Não é cruz**: cruz seria variar um eixo por vez a partir de um ponto-base
(faltaria `PRONTUARIO × 3`). As 4 células existem. E a sabotagem S2 mostra que
elas **medem coisas diferentes**, o que uma cruz disfarçada não conseguiria:

```
→ 🔴 MAIS DE UMA COBRANÇA no mesmo alvo: expected 2 to be 1   (DOCUMENT × 2)
→ 🔴 MAIS DE UMA COBRANÇA no mesmo alvo: expected 3 to be 1   (DOCUMENT × 3)
→ 🔴 MAIS DE UMA COBRANÇA no mesmo alvo: expected 2 to be 1   (PRONTUARIO × 2)
→ 🔴 MAIS DE UMA COBRANÇA no mesmo alvo: expected 3 to be 1   (PRONTUARIO × 3)
```

Os **3 simultâneos cobraram 3 vezes** — as três execuções chegaram mesmo a
disputar. E a **âncora anti-vácuo** de cada célula
(`expect(quantosChegaram()).toBe(caso.simultaneas)`) impede o caso de passar por
"não houve corrida nenhuma".

✅ **O eixo `targetKind` está COMPLETO**, e conferi no schema em vez de supor:
`packages/db/prisma/schema.prisma:699-700` declara `targetKind` como `String` com
o domínio documentado *"`DOCUMENT` | `PRONTUARIO`"* — os "3 tipos de documento"
do AC-4.1.4 são três `targetId` diferentes sob o mesmo `kind`, não três kinds.
A grade cobre 2 de 2, não 2 de 4.

⚠️ **O que a grade NÃO varre**: o eixo *"onde a corrida acontece"*. Todas as
células disputam na barreira do `abrir`. Uma segunda execução que chegasse
**depois** do upload da primeira (janela real, o upload leva segundos) percorre
outro caminho. Não é defeito — é limite declarado, e vale como proposta de
ampliação (§5).

### 2.5 AC-4.1.1 — o que falta, e o que é seguro rodar num banco compartilhado

**O que ESTÁ provado** (medido por mim, sob o papel `zyma_app`):

```
$ npx prisma migrate status          # packages/db
  62 migrations found · Database schema is up to date!        EXIT=0

$ RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts
  Tests  10 passed (10)                                       EXIT=0

  papel = zyma_app
  colunas signingStartedAt = ProntuarioEntry(YES) · SignatureAttempt(YES)
  rls = SignatureAttempt: relrowsecurity=true, relforcerowsecurity=true
  policies = tenant_isolation (polcmd '*' = ALL)
  índices = pkey · (tenantId,createdAt) · (transactionId) ·
            UNIQUE (tenantId,targetKind,targetId,sourceSha256)
  migrations do sprint = 20260828120000 (03:00:20Z) · 20260829130000 (17:11:03Z)
```

**O que FALTA para fechar** — e a segunda migration acrescentou dois itens:

1. 🔴 **O rollback nunca foi executado.** O criterion cobra *"colunas conferidas
   antes → depois → antes"*. Hoje só o estado **depois** está provado.
2. 🟡 **`prisma migrate deploy` também não foi executado** neste gate. O criterion
   o cobra; `migrate status` é uma leitura, não é o mesmo comando.
3. 🟡 **A trava de schema ignora a coluna da migration NOVA.** O caso de AC-4.1.1
   confere `ProntuarioEntry.signingStartedAt`
   (`signature-attempt.rls.test.ts:137`) e **nenhum caso confere
   `SignatureAttempt.signingStartedAt`** — a coluna que a `20260829130000` criou.
   Eu a medi por sonda fora da suíte; a SUÍTE não a cobre. Três linhas fecham.

**O que é seguro rodar num banco de dev compartilhado, com cinco gates em voo:**

| Operação | Seguro? | Por quê |
|---|---|---|
| `prisma migrate status` | ✅ | leitura pura |
| `prisma migrate deploy` com o schema já em dia | ✅ | idempotente — devolve "No pending migrations" e não emite DDL |
| Sondas de `information_schema`/`pg_class`/`pg_policy` sob `zyma_app` | ✅ | leitura pura |
| `ALTER TABLE "SignatureAttempt" DROP COLUMN "signingStartedAt"` | ⛔ **NÃO** | derruba coluna que os outros gates estão gravando; a `assinatura-concorrencia.db.test.ts` deles quebra no meio |
| `ALTER TABLE "ProntuarioEntry" DROP COLUMN "signingStartedAt"` | ⛔ **NÃO** | idem, e ainda é a trava da corrida do prontuário |

🔴 **A metade do rollback não se fecha aqui.** Ela exige **banco descartável**
(um branch do Neon, ou um Postgres local), rodando `migrate deploy` →
`\d SignatureAttempt` → `DROP COLUMN` (as duas colunas, as duas migrations) →
`\d` de novo. Aditiva como é, o risco é baixo — mas *"aditiva"* é uma leitura
do SQL, não uma execução, e é execução que o criterion cobra. **Enquanto isso
não acontecer, o AC-4.1.1 é 🟡 e o `done` do sprint é delimitado.**

---

## 3. As 25 sabotagens — **24 mataram o alvo, 1 não matou nada (e isso era a pergunta)**

Todas no worktree isolado, aplicadas com verificação de ocorrência única,
restauradas com sha256 conferido e `git status` vazio ao fim de cada uma.

| # | Mutação | Onde | Mortos | Alvo |
|---|---|---|---|---|
| **S1** | `podeAssinar` → `{ok:false, restante:0}` (M31) | `lib/signature-quota.ts` | **9** | AC-4.3.10 |
| **S2** | trava do ato cobrado sem o predicado (`OR`) | `lib/signature-attempt.ts` | **4** | AC-4.2.7 (a grade) |
| **S3** | `liberarTravaDaAssinatura` incondicional (desfaz o F3) | `lib/trava-da-assinatura.ts` | **1** | AC-4.2.3 |
| **S4** | `tomarTravaDaAssinatura` sem o `OR` da expiração | idem | **2** | AC-4.2.4 |
| **S5** | `roubada` → sempre `false` | idem | **1** | AC-4.2.4 |
| **S6** | botão individual sem `loading` | `signature-panel.tsx` | **2** | (sem tag — F7) |
| **S7** | `SignatureProofLostError` → `throw error` | `lib/signature-attempt.ts` | **1** | AC-4.2.7 |
| **S8** | `signingStartedAt: false` na projeção clínica | `lib/clinical-access.ts` | **2** | AC-4.2.2 · AC-4.2.4 |
| **S9** | rótulo sem a hora de emissão | `lib/rotulo-de-artefato.ts` | **7** | (sem tag) + AC-4.3.5 |
| **S10** | `loteSegueApos` → `false` | **`@repo/core`** | **5** | AC-4.3.9 |
| **S11** | `lerResumoDoLote`: `BAIXADA` → `ASSINADA` | `lib/actions/signature.ts` | **0** 🔴 | AC-4.3.3 |
| **S12** | retomada deixa de pular a assinatura | `lib/signature-attempt.ts` | **10** | AC-4.1.2 · 4.2.7 · 4.2.9 |
| **S13** | sobe o documento sempre | idem | **3** | AC-4.1.3 |
| **S14** | `contentHash` auditado corrompido nos DOIS caminhos | `lib/actions/signature.ts` | **2** | AC-4.2.6 |
| **S15** | apaga a checagem de franquia do lote | `signature-panel.tsx` | **3** | AC-4.3.10 |
| **S16** | apaga a trava `loteRodando` | idem | **1** | AC-4.3.1 |
| **S17** | apaga o `beforeunload` | idem | **1** | AC-4.3.4 |
| **S18** | envelope de erro passa a carregar `String(error)` | `lib/signature-attempt.ts` | **3** | AC-4.1.6 |
| **S19** | frase do 212 vira texto genérico | `lib/actions/signature.ts` | **2** | AC-4.2.8 |
| **S20** | botão de lote aparece com 1 pendente | `signature-panel.tsx` | **1** | AC-4.3.12 |
| **S21** | erro no item limpa a seleção | idem | **2** | AC-4.3.2 |
| **S22** | sucesso não tira o item da seleção | idem | **2** | AC-4.3.11 |
| **S23** | a trava do prontuário deixa de serializar | `lib/trava-da-assinatura.ts` | **4** | AC-4.2.2 |
| **S24** | destrave do prontuário vira no-op | idem | **1** ⚠️ | AC-4.2.3 (ver abaixo) |
| **S25** | apaga o `break` do lote | `signature-panel.tsx` | **28** | AC-4.3.7 · AC-4.3.8 |

### 🔴 S11 — a sabotagem que NÃO matou nada, e era o ponto

```
# lib/actions/signature.ts:568  →  if (status === "ASSINADA") assinados += 1;
$ RUN_DB_TESTS=1 npx vitest run                     # apps/web INTEIRO
  Tests  1 failed | 2120 passed | 1 skipped (2122)
```

**Exatamente o mesmo resultado da árvore pristina** — a única falha é a do
assistente (§1). Trocar o balde que decide se a tela escreve *"4 de 4"* ou
*"0 de 4"* **não acende uma única luz na suíte inteira**. É a confirmação
experimental do 🟡 do AC-4.3.3: o painel prova que **lê** o servidor; nada prova
que o servidor lê o `SignatureAttempt` direito. E a consequência é a que o
próprio docblock do coder descreve: ler "4 de 4" sobre 3 faz o médico **entregar
receita que não saiu**; ler "3 de 4" sobre 4 o faz **assinar de novo**, e
repetir CRIA cobrança.

### ⚠️ S24 — o dublê de jsdom NÃO enxerga o conserto do F3

Com `liberarTravaDaAssinatura` virando no-op, morreu **1** caso — e ele está no
arquivo de **banco**. Os **6 casos de AC-4.2.3** de
`assinatura-trava-da-corrida.test.ts` ficaram **verdes**. O mecanismo:

```ts
// apps/web/test/assinatura-trava-da-corrida.test.ts:218-225 — o dublê do Prisma
updateMany: async ({ where, data }: {
  where: { id: string; OR?: { signingStartedAt: null | { lte: Date } }[] };
  ...
}) => {
  if (where.id !== mundo.entry.id) return { count: 0 };
  if (where.OR) { /* … aplica o predicado da TOMADA … */ }
  mundo.entry.signingStartedAt = data.signingStartedAt;   // ← ignora where.signingStartedAt
```

O dublê aplica fielmente o predicado de quem **toma** a trava, e **ignora
silenciosamente** o predicado de quem a **libera** — que é precisamente a
cláusula que o F3 acrescentou. O tipo do `where` nem declara `signingStartedAt`.
É *"cópia de regra que diverge na primeira edição de um dos lados"*, a mesma
armadilha que o coder documentou no cabeçalho da trava nova de banco — só que
desta vez do lado do dublê.

⚠️ **AC-4.2.3 continua 🟢**, porque a trava de banco cobre o buraco (S3 e S24
matam lá). Mas a cobertura do destrave condicional **inteira** repousa sobre
**um caso de banco que o CI não roda**. Duas linhas no dublê fechariam isso.

---

## 4. Criterion por criterion, contra o HEAD `437b3d6`

Legenda: 🟢 provado com execução e sabotagem que discrimina · 🟡 provado só em
parte (cláusula do criterion sem cobertura) · 🔴 caso taggeado vermelho · ⏸️ `:manual`.

### Feature 4.1 — `SignatureAttempt` (6)

| # | Veredito | Evidência |
|---|---|---|
| **AC-4.1.1** | 🟡 | `migrate status` exit 0, 62 migrations, "up to date"; as 2 migrations do sprint aplicadas. RLS `relrowsecurity` **e** `relforcerowsecurity` = `true`; policy `tenant_isolation` `polcmd='*'`; unique de 4 colunas presente. `RUN_DB_TESTS=1` → 10/10, exit 0, papel `zyma_app`. 🔴 **A metade do ROLLBACK NÃO foi executada**, `migrate deploy` também não, e a coluna da migration nova (`SignatureAttempt.signingStartedAt`) **não tem asserção de schema na suíte** — só a do `ProntuarioEntry` tem. Ver §2.5. |
| **AC-4.1.2** | 🟢 | 3 casos (2 em memória + 1 contra o Postgres: *"processo MORTO depois do transactionId gravado"*). S12 mata: `expected 1 to be +0` no port de assinar. Assere na CONTAGEM do port, não no retorno. |
| **AC-4.1.3** | 🟢 | 3 casos, um deles contra o banco. S13 mata: `re-subiu o PDF: expected 2 to be 1`. |
| **AC-4.1.4** | 🟢 | Domínio varrido nos 4 alvos (`PRONTUARIO` + 3 documentos) nos dois arquivos; no banco, `upsert` ×3 → count 1 e `create` duplicado → **`P2002`**, que prova que a garantia é do ÍNDICE, não do nosso `upsert`. |
| **AC-4.1.5** | 🟢 | 4 casos com **âncora que EXIGE conteúdo** (`daClinicaA.length === ALVOS.length`) — a regra do "RLS não dá 403, dá zero". Duas portas + escrita cross-tenant barrada. A cláusula da FK composta é **sem objeto**, e agora está escrita no schema: `targetId` é polimórfico e não há FK (`schema.prisma:684-690`). |
| **AC-4.1.6** | 🟢 | 9 casos: 4 varrendo **todo** o `CERTILLION_STATUS` com o adapter real contra `fetch` dublê, + **5 classes de erro** contra o Postgres (`DomainError`, `Error` cru com PHI, PHI no `cause`, string lançada, objeto com corpo do provedor). Chaves comparadas INTEIRAS. Âncora anti-vácuo: `errorCode` truthy — sem ela um `errorDetail` nulo passaria nas cinco. S18 mata as 2 classes em que a mutação de fato vaza. |

### Feature 4.2 — as actions (9)

| # | Veredito | Evidência |
|---|---|---|
| **AC-4.2.1** | ⏸️ | `:manual`, travado pela **D78** (certificado de teste em voo). Não executável. |
| **AC-4.2.2** | 🟢 (era 🔴) | 4 casos, **todos verdes**. A metade da RECUSA vem da action exportada; a metade da LIBERAÇÃO voltou a viver com o conserto da fixture. S8 mata pela projeção; **S23 mata 4 casos** provando que a trava **serializa de verdade** — inclusive *"EM PARALELO de verdade: duas tomadas simultâneas — só UMA passa"*, contra o Postgres. |
| **AC-4.2.3** | 🟢 (era 🔴) | 9 casos verdes: 6 pela action (as 3 classes de falha × 2) e 3 contra o banco, incluindo a sequência completa do **F3** (A carimba → B rouba → A destrava → o carimbo de B sobrevive → um terceiro continua barrado). S3 mata o F3; S24 mata o "o dono continua destravando". ⚠️ **O dublê de jsdom não enxerga o predicado do destrave** (§3) — a cobertura dessa metade mora só na trava de banco. |
| **AC-4.2.4** | 🟡 | 5 casos verdes, e eles cobrem bem o **carimbo abandonado**: expira, é roubado, `roubada` manda registrar o estouro, e `TRAVA_DO_ATO_COBRADO_MS > SIGNATURE_TIMEOUT_MS` (a ORDEM, não o número). S4/S5/S8 matam. 🔴 **Mas a cláusula literal — *"assinatura que trava e não volta expira por `SIGNATURE_TIMEOUT_MS`"* — continua com ZERO teste**: `comDeadline` e `SignatureDeadlineError` não são exercitados em lugar nenhum. ⚠️ **E descobri que `comDeadline` só embrulha `signProntuario`** (`signature.ts:956`); **`signDocument` não tem deadline nenhum** — ver §5/A1. |
| **AC-4.2.5** | 🟢 | `node scripts/check-clinical-access.mjs` → *"nenhuma leitura fora de lib/clinical-access.ts"*, exit 0. `npx eslint --max-warnings 0` → **exit 0, saída vazia** (depois de consertar o instrumento, §0). |
| **AC-4.2.6** | 🟢 | 2 casos: o hash auditado é comparado com o SHA-256 calculado **na bancada** e com `not.toBe(entry.contentHash)` — a crença errada explicitamente excluída. S14 mata **os dois caminhos** (`signDocument` e `signProntuario`), com `expected 'recalculado-depois' to be '81fee41e…'`. |
| **AC-4.2.7** | 🟢 | 9 casos, 8 deles contra o Postgres: as 3 posições da retomada sequencial, a grade de concorrência (4 células), a recusa que não suja a linha da vencedora, e os 2 do **F4** (a prova da cobrança quando a confirmação não grava, e o banco INTEIRO fora do ar). S2 mata a grade; S7 mata a prova perdida; S12 mata 10. |
| **AC-4.2.8** | 🟢 | 3 casos. Frase comparada com a **constante** `mensagemSemCreditoNoPsc` do `@repo/contracts`, não com literal digitado; alerta medido no CANAL (`log.assinatura`), sem nome de paciente. **Âncora**: sem o 212, zero alertas. S19 mata. |
| **AC-4.2.9** | 🟡 | 3 casos verdes e bem construídos: 20 passam / a 21ª é recusada **sem cobrar**, com conteúdo diferente por volta (senão a idempotência da 4.1 mediria 1 onde espera 20); o lote de 4 = **12 idas / 4 atos** e a retentativa ainda cabe; a retomada não consome o teto. S12 mata (`expected 20 to be 1`). 🔴 **A cláusula *"expirada a janela, a seguinte passa"* segue sem teste**: `apps/web/lib/rate-limit.ts` não tem arquivo de teste nenhum. |

### Feature 4.3 — o lote (13)

| # | Veredito | Evidência |
|---|---|---|
| **AC-4.3.1** | 🟢 | 2 casos. Dois cliques **no mesmo tick** → 4 assinaturas, não 8. Afirma sobre o EFEITO, nunca sobre `disabled`. S16 mata: `to have a length of 4 but got 8`. |
| **AC-4.3.2** | 🟢 | 1 caso. S21 mata 2 (`expected +0 to be 3` na seleção sobrevivente). |
| **AC-4.3.3** | 🟡 | 3 casos, e o decisivo existe: servidor diz 3, actions responderam `ok` 4 vezes, a tela escreve **"3 de 4"**. Os outros dois cobrem o lote abortado e o pedido por TODOS os alvos. 🔴 **Mas o lado SERVIDOR não tem teste nenhum** — `lerResumoDoLote` é sempre dublê, e **S11 prova**: inverter o mapeamento dos baldes deixa a suíte INTEIRA (2122 casos) idêntica à pristina. |
| **AC-4.3.4** | 🟢 | 2 casos, com o lote **preso no 2º item** e âncora de que ele está mesmo no meio; a metade oposta (terminado, não avisa mais) também. S17 mata: *"sair no meio do lote não avisou"*. |
| **AC-4.3.5** | 🟡 | 3 casos: rótulo associado (`getByRole("checkbox", { name })`), clique no rótulo alterna, nenhum `tabindex` positivo. S9 mata 1 deles pelo rótulo. 🔴 **Nenhum evento de teclado é disparado** — o criterion diz *"marcar, desmarcar e **disparar o lote**"*, e o que está provado é a estrutura que torna o teclado possível. |
| **AC-4.3.6** | 🟢 | 2 casos: 4 assinaturas **na ordem exibida**, prontuário primeiro, e "4 de 4" lido do servidor. |
| **AC-4.3.7** | 🟢 | 40 casos = 5 classes × 8 pontos {posição × quantidade}. Além da contagem, assere o **PREFIXO** da ordem. S25 mata 25 deles. ⚠️ **3 dos 8 pontos são cegos por construção** (`posição === quantidade`): parar no último e seguir até o último dão a mesma contagem. **15 dos 40 casos não discriminam** — quem contar 40 está contando 25. Inalterado desde a 1ª rodada. |
| **AC-4.3.8** | 🟢 | 8 casos (cancelamento 400 USER_CANCELED). S25 mata. Mesmos 3 pontos cegos. |
| **AC-4.3.9** | 🟢 | 8 casos (713 → SEGUE). **S10 mata 5** — e desta vez com o instrumento isolado desde o início. Mesmos 3 pontos cegos. |
| **AC-4.3.10** | 🟢 | **12 casos agora** (2 no painel + 10 na trava nova). No painel: ORDEM (`chamadas[0] === "franquia"`), lote inteiro (`[4]`) e a metade que prova que a resposta é LIDA. Na trava nova: o corpo real de `podeAssinar` varrido em 9 tamanhos de lote + as chaves do objeto. S15 mata 3; S1 mata 9. |
| **AC-4.3.11** | 🟢 | 1 caso. S22 mata 2 (`to not include 'PRONTUARIO|entry_1'`). |
| **AC-4.3.12** | 🟢 | 2 casos, as duas direções (com 1 pendente não há botão, com 2 há). S20 mata. |
| **AC-4.3.13** | ⏸️ | `:manual` — 375px + acessibilidade em navegador real. |

**Placar final: 21 🟢 · 0 🔴 · 5 🟡 · 2 ⏸️ = 28.**

---

## 5. O que precisa ser feito (por ordem de custo de ignorar)

1. 🔴 **`lerResumoDoLote` sem teste** (AC-4.3.3). É o único ponto do sprint em
   que uma mutação real não acende **nada** em 2122 casos, e o número que ele
   produz decide se o médico **assina de novo** (repetir CRIA cobrança) ou
   **entrega receita que não saiu**. Pede caso contra o banco, ao lado de
   `assinatura-concorrencia.db.test.ts`, varrendo os três baldes
   (`BAIXADA` → assinados · `ASSINADA` → falharam · ausente → naoTentados) e o
   recorte por `userId`.
2. 🔴 **As 36 travas de banco não rodam no CI.** `assinatura-concorrencia.db`
   (19) e `assinatura-trava-da-corrida.db` (7) ficam skipped sem
   `RUN_DB_TESTS=1`; `packages/db` (10) nem entra no job. São exatamente as que
   provam *"o mesmo alvo cobra UMA vez"*. Decisão do dono: ou o CI ganha um Neon
   e a flag, ou fica escrito no `AGENTS.md` que essa garantia é local. **Skip
   verde é pior que ausência** — é a frase do próprio `ci.yml`.
3. 🔴 **Vermelho pré-existente sob `RUN_DB_TESTS=1`**:
   `apps/web/test/assistant-ferramentas.db.test.ts` afirma 10 ferramentas e o
   registry entrega 17. Não é do sprint 4 (arquivos intocados por esta branch);
   é da `SPEC-ASSISTENTE-IA` e está vermelho desde ~22/08. Vira bug com dono lá.
4. 🟡 **AC-4.1.1 pela metade**: falta `migrate deploy` + **rollback** num banco
   **descartável** (§2.5), e falta a asserção de schema da coluna que a
   `20260829130000` criou (`SignatureAttempt.signingStartedAt`) — hoje só a do
   `ProntuarioEntry` existe. As três linhas do teste podem entrar já; o rollback
   ⛔ **não** pode rodar no dev compartilhado.
5. 🟡 **O deadline nunca foi exercitado** (AC-4.2.4) — e o achado A1 abaixo
   aumenta o preço de deixar assim.
6. 🟡 **A janela do rate limit nunca desliza** (AC-4.2.9). `lib/rate-limit.ts`
   não tem teste nenhum. Um `windowMs` que nunca expirasse deixaria o médico
   travado por 5 min com a suíte verde. Dá-se com timer falso.
7. 🟡 **AC-4.3.5 sem teclado de verdade**. Ou dispara `keyDown` de Espaço no
   checkbox e Enter/Espaço no botão do lote, ou o criterion se declara coberto
   **só** pelo AC-4.3.13 (`:manual`) — hoje ele promete mais do que executa.
8. 🔵 **O dublê de `prontuarioEntry.updateMany` ignora `where.signingStartedAt`**
   (§3/S24). Duas linhas fecham, e fecham a cobertura do conserto do F3 no
   arquivo que roda no CI.
9. 🔵 **Duas travas novas sem tag `@spec:`**:
   `assinatura-botao-individual.test.tsx` (4 casos) e `rotulo-de-artefato.tsx`
   (7). Elas discriminam, mas nenhum criterion as reclama, e o `evaluator` não
   as alcança. Ou ganham tag, ou ganham criterion na SPEC.

---

## 6. Fora da SPEC — o que descobri e a SPEC não previa

### A1 · ⚠️ `comDeadline` só existe em `signProntuario`; `signDocument` não tem deadline

```
$ grep -n "comDeadline" apps/web/lib/actions/signature.ts
775:function comDeadline<T>(promessa: Promise<T>): Promise<T> {     # definição
956:  const { signedPdf, … } = await comDeadline(                   # signProntuario
```

`signDocument` (linha 577) chama `assinarComRetomada` **sem** o `Promise.race`.
A letra do AC-4.2.4 fala de *"a entry"*, então a assimetria não reprova o
criterion — mas o produto sente: o lote é **sequencial**, e um documento que
pendura trava o lote inteiro **para sempre**, sem resumo, com o aviso de
`beforeunload` ligado e a `TRAVA_DO_ATO_COBRADO_MS` (10 min) segurando o
artefato. A trava do ato cobrado impede a **segunda cobrança**; ela não devolve
a tela ao médico. **Proposta**: ou `signDocument` ganha o mesmo `comDeadline`, ou
a SPEC escreve por que ele não o tem.

### A2 · ⚠️ Trava sem tag é trava que o `evaluator` não vê

`assinatura-botao-individual.test.tsx` e `rotulo-de-artefato.test.tsx` nasceram
de achados de gate (F7 e o gate de design), discriminam bem (S6 e S9 provam) e
não carregam tag nenhuma. O `check-spec-tags` só reprova tag **órfã**, nunca
teste **sem** tag — então a lacuna é silenciosa nos dois sentidos.

### A3 · ⚠️ Nenhuma trava pega instante absoluto de relógio de parede

O comentário novo da fixture já diz: *"o `check-fuso` procura aritmética de fuso
à mão, não instante absoluto confrontado com `new Date()`"*. A bomba-relógio
custou 5 casos e a âncora de um arquivo, e a única defesa hoje é a disciplina de
quem escreve. Um guard que reprove `new Date("…")` literal em `**/*.test.*` (com
exceções nomeadas, como o `check-fuso` já faz) fecharia a classe.

### A4 · ⚠️ A grade de concorrência varre "quantos" e "qual alvo", não "quando"

Todas as 4 células disputam na barreira do `abrir`. A corrida que chega **depois
do upload** da primeira execução (a janela real, medida em segundos) percorre
outro ramo de `assinarComRetomada`. Vale como ponto novo da grade, não como
defeito.

### A5 · ⚠️ `worktree` isolado precisa de `packages/eslint-config/node_modules`

Complemento da lição da 1ª rodada. Sem ele, `eslint` sai **exit 2** por
`ERR_MODULE_NOT_FOUND` e o AC-4.2.5 vira 🔴 falso. Candidato a linha no bloco
**Não repetir** do `AGENTS.md`, junto com o `@repo/*` que já está lá.

---

## 7. Reprodução

```bash
# worktree isolado em 437b3d6, com @repo/* apontando para ele mesmo
# (node_modules real com junções para a principal, exceto @repo;
#  packages/eslint-config também precisa do seu node_modules)
cd .claude/worktrees/g4-feat-r2/apps/web

npx vitest run
#   128 passed | 10 skipped (138 arq) · 2031 passed | 91 skipped (2122)   exit 0

RUN_DB_TESTS=1 npx vitest run
#   1 failed | 137 passed (138)  ·  1 failed | 2120 passed | 1 skipped     exit 1
#   ↑ FAIL: test/assistant-ferramentas.db.test.ts (PRÉ-EXISTENTE, outra SPEC)

RUN_DB_TESTS=1 npx vitest run \
  test/assinatura-lote.test.tsx test/assinatura-trava-da-corrida.test.ts \
  test/assinatura-trava-da-corrida.db.test.ts test/assinatura-concorrencia.db.test.ts \
  test/signature-quota.test.ts test/assinatura-botao-individual.test.tsx \
  test/rotulo-de-artefato.test.tsx lib/actions/__tests__/signature-idempotencia.test.ts
#   8 passed (8) · 161 passed (161)                                        exit 0

node ../../scripts/check-clinical-access.mjs && npx eslint --max-warnings 0     # exit 0

cd ../../packages/core     && npx vitest run    #  74 arq ·  971 passed   exit 0
cd ../contracts            && npx vitest run    #  28 arq ·  611 passed   exit 0
cd ../db && RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts
#   10 passed (10)                              exit 0   [papel zyma_app]
npx prisma migrate status                       # "up to date", 62 migrations   exit 0

cd ../..   # raiz do worktree
for g in check-disabled-code check-fuso check-provider-error-body \
         check-spec-tags check-clinical-access; do node scripts/$g.mjs; done   # todos exit 0
```

**Árvore ao fim** — worktree: `git status` vazio, `HEAD 437b3d6`, zero
`.gatebak`. **Principal**: `437b3d6`, `git status` só com os `.md` de gates
irmãos em `docs/gates/`. **Nenhuma linha minha fora de `docs/gates/`.**
