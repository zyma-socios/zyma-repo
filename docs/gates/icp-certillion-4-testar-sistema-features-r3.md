# 🟢 APROVA — DELIMITADO · Gate `testar-sistema:features` — sprint 4 da `SPEC-ICP-CERTILLION` (3ª rodada, FINAL)

- **Data**: 30/08/2026
- **Alvo**: branch `feat/icp-s4-assinar-de-verdade`, **HEAD `a4e8b1e`**, árvore limpa
- **Rodadas anteriores**: r1 (`31181c2`, 🔴) · r2 (`437b3d6`, 🟢 delimitado —
  `icp-certillion-4-testar-sistema-features-rerun.md`)
- **Placar**: **24 🟢 · 0 🔴 · 3 🟡 · 2 ⏸️ = 29** (r2: 21 🟢 · 5 🟡 · 2 ⏸️ = 28 —
  o 29º é o `AC-4.3.14`, nascido da divisão do `AC-4.3.3`)
- **Nota não herdada**: todos os 29 foram remedidos contra ESTE HEAD; nenhuma
  linha abaixo repousa em execução da r2 sem remedição.

> **O que este 🟢 delimita — exatamente isto, nada mais:**
> 1. **AC-4.1.1 continua pela metade**: o ROLLBACK (`antes → depois → antes`)
>    nunca foi executado em lugar NENHUM — nem nesta máquina (sem Docker, sem
>    podman, sem Postgres local: medido), nem no CI novo, porque **o CI novo tem
>    ZERO execuções** (o `origin` só tem `dev` e `main`; esta branch nunca subiu).
>    O `migrate deploy` literal rodou (exit 0), mas idempotente sobre banco já
>    migrado — não é deploy-do-zero.
> 2. **AC-4.2.9**: a cláusula *"expirada a janela, a seguinte passa"* segue sem
>    teste — `apps/web/lib/rate-limit.ts` não tem arquivo de teste e nenhum caso
>    desliza a janela.
> 3. **AC-4.3.5**: zero eventos de teclado disparados (`grep` vazio); o que está
>    provado é a estrutura, não a operação.
> 4. **AC-4.2.1** ⏸️ (D78 em voo) e **AC-4.3.13** ⏸️ (dispensado pelo dono em
>    29/08 SEM execução — risco aceito, não teste que passou).
> 5. **A redação do AC-4.2.4 ainda enuncia o N4-irmão dela** (ver §4) — proposta
>    de reescrita à SPEC, mesma cirurgia que o AC-4.2.3 recebeu.
>
> Fora disso: os 29 criteria têm todos os casos tagueados VERDES neste HEAD, as
> travas novas **discriminam** (7 sabotagens minhas, 17 mortes, TODAS por
> asserção nomeada, zero por explosão), e **os 4 🟡 estruturais da r2 fecharam 2,
> ficaram 2** (§5).

---

## 0. Regra da rodada cumprida — e as duas árvores

⛔ **Nenhuma linha minha fora de `docs/gates/`.** Toda mutação rodou no MEU
worktree (`.claude/worktrees/g4-feat-r2`, reapontado de `437b3d6` para
`a4e8b1e` com `git checkout --detach` — nenhum arquivo de dependência mudou no
delta, então o `node_modules` remontado na r2 continua válido). Ao fim:
worktree `git status` **vazio** em `a4e8b1e`; principal `a4e8b1e` com apenas os
`.md` dos gates irmãos em `docs/gates/`. O worktree do gate `discriminacao`
(`g4-disc6`) não foi tocado.

✅ Isolamento reconfirmado antes de medir:
`require.resolve('@repo/core/package.json')` de `apps/web` →
`...\g4-feat-r2\packages\core\package.json` (o worktree, não a principal).

### ☠️ O guard da B425 mordeu — e mordeu CERTO (evidência colhida por acidente)

Primeira execução com `RUN_DB_TESTS=1` sem `DATABASE_URL` exportada no shell:

```
Error: RUN_DB_TESTS=1 sem DATABASE_URL: os testes de banco ficariam `skipped`
       e a rodada pareceria verde. …  ⛔ nunca a DIRECT_URL do `neondb_owner`
 Test Files  141 failed (141) · Tests no tests          VITEST_EXIT=1
```

É o conserto do commit `bb393e9` funcionando: **141 arquivos vermelhos e ALTOS**
onde antes seria verde-com-skip. O instrumento desta rodada: `DATABASE_URL` do
papel **`zyma_app`** exportada de `packages/db/.env` (conferido:
`current_user = zyma_app`), nunca a `DIRECT_URL`.

---

## 1. A linha de base neste HEAD — âncora anti-vácuo em contagens COLETADAS

| Suíte | Comando | Coletados | Resultado | Exit |
|---|---|---|---|---|
| `apps/web` INTEIRO | `RUN_DB_TESTS=1 npx vitest run` (papel `zyma_app`) | 141 arq / **2185** | **2184 passam, 1 skipped, 0 falham** | **0** |
| Os 14 arquivos do sprint | idem, arquivos listados no §7 | **285** | 285 passam | 0 |
| `@repo/core` | `npx vitest run` | 74 arq / **973** | 0 falham | 0 |
| `@repo/contracts` | `npx vitest run` | 28 arq / **611** | 0 falham | 0 |
| `@repo/db` | `RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts` | **10** | 0 falham | 0 |

Bate com a medição do dono (web 2184, 141 arquivos, 1 skipped). O **1 skipped**
está identificado e não é do sprint: `paciente-e-acervo-responde.test.tsx:1369`,
um `it.skipIf(...)` por desenho, de outra SPEC.

✅ **O vermelho pré-existente da r2 sumiu**: `assistant-ferramentas.db.test.ts`
(10 vs 17 ferramentas) foi corrigido no delta e a suíte com flag agora é 0-falha
— na r2 este mesmo comando saía exit 1.

Guards e lint (worktree, todos exit 0): `check-disabled-code` (868 arquivos) ·
`check-fuso` (6 exceções nomeadas) · `check-provider-error-body` (20 adapters) ·
`check-spec-tags` · `check-clinical-access` · `npx eslint --max-warnings 0 .`
(saída vazia).

### ✅ Os 36 casos de banco ENTRARAM no CI — como código; execuções: ZERO

`.github/workflows/ci.yml` neste HEAD (commit `866e54e`): serviço `postgres:17`
descartável, `RUN_DB_TESTS=1` no `env` do job, `DATABASE_URL` do `zyma_app`
(com âncora que reprova papel com SUPERUSER/BYPASSRLS), `migrate:deploy` pelo
script do pacote, e `@repo/db` no job de testes. Fecha o item 2 da minha r2 —
**no papel**. ⚠️ **Nenhuma execução aconteceu**: `git ls-remote --heads origin`
devolve só `dev` e `main`. O primeiro push é quem vai estrear o job, e até lá
"os 36 rodam no CI" é frase sobre um arquivo, não sobre uma rodada.

### Cobertura de tag — POR ARQUIVO (B424; o grep global casa 27 arquivos, maioria do assistente)

| Arquivo (casos coletados) | Tags de sprint 4 (ocorrências) |
|---|---|
| `packages/db/test/signature-attempt.rls.test.ts` (10) | 4.1.1×3 · 4.1.4×3 · 4.1.5×4 |
| `apps/web/lib/actions/__tests__/signature-idempotencia.test.ts` (23) | 4.1.2×2 · 4.1.3×2 · 4.1.4×2 · 4.1.6×4 |
| `apps/web/test/assinatura-concorrencia.db.test.ts` (23) | 4.1.2×1 · 4.1.3×1 · 4.1.6×1 · 4.2.4×1 · 4.2.7×7 |
| `apps/web/test/assinatura-trava-da-corrida.test.ts` (**50**) | 4.2.2×6 · 4.2.3×13 · 4.2.4×3 · 4.2.6×4 · 4.2.7×2 · 4.2.8×3 · 4.2.9×3 |
| `apps/web/test/assinatura-trava-da-corrida.db.test.ts` (7) | 4.2.2×1 · 4.2.3×3 · 4.2.4×1 |
| `apps/web/test/assinatura-tetos-das-travas.test.ts` (8) 🆕 | 4.2.2×1 · 4.2.3×2 · 4.2.4×2 |
| `apps/web/test/assinatura-lote.test.tsx` (74) | 4.3.1 a 4.3.12 (20 tags) |
| `apps/web/test/signature-quota.test.ts` (10) | 4.3.10×2 |
| `apps/web/test/assinatura-resumo-do-lote.db.test.ts` (9) 🆕 | **4.3.14×9** |
| `apps/web/test/pdf-assinado-carrega-o-prontuario.test.ts` (5) 🆕 | 4.1.4×1 (o caso N6); os 4 do N5 **sem tag DE PROPÓSITO** — criterion inexistente, decisão do dono pendente (docblock do arquivo) |
| `apps/web/test/assinatura-botao-individual.test.tsx` (4) | **nenhuma** (A2 da r2 persiste) |
| `apps/web/test/rotulo-de-artefato.test.tsx` (11) | **nenhuma** (idem — cresceu de 7 para 11 casos, segue sem criterion) |
| `assinatura-painel-conexao` (27) · `assinatura-superficie-responde` (29) · `verificacao-pdf-imutavel` (5) | sem tag de sprint 4 (travas de gates anteriores; rodam verdes) |

---

## 2. As sabotagens desta rodada — 7 mutações, 17 mortes, todas por ASSERÇÃO

Todas no worktree, uma por vez, ocorrência única conferida por script, restauro
com `git checkout --` e `git status` vazio entre cada uma. **Vermelho de
asserção × explosão**: as 17 mortes trazem a mensagem da propriedade violada;
nenhuma morreu por timeout, crash ou erro de coleta.

| # | Mutação (o defeito ressuscitado) | Onde | Mortos | Morte por |
|---|---|---|---|---|
| **SB1** | balde do resumo: `BAIXADA`→`ASSINADA` (a **S11/M42** que na r2 deixou 2122 casos idênticos à pristina) | `lerResumoDoLote` | **6 de 9** em `assinatura-resumo-do-lote.db` | asserção (`expected { assinados: +0, falharam: 4 } to deeply equal { assinados: 4 … }`) |
| **SB2** | `orderBy` `desc`→`asc` (a **M46** — resumo reflete a tentativa VELHA) | idem | **2** (exatamente os dois "MAIS RECENTE", um por sentido) | asserção |
| **SB3** | `userId` fora do `where` (quebra a **D58**) | idem | **1** (exatamente o caso da colega: `assinados: 2` vs `1`) | asserção |
| **SB4** | relógio de volta no render (desfaz o **N6**: remove `setCreationDate`/`setModificationDate`) | `lib/pdf.ts` | **1** (o caso dos MESMOS bytes; os 4 irmãos verdes) | asserção (`expected false to be true` no `equals`) |
| **SB5** | a trilha do órfão volta a mentir (**B474**: `textoAtestado` = texto de AGORA) | bloco do `signature_orphaned` | **5** (as 2 origens do órfão + os 2 N4-residual + 1) | asserção (*"a trilha nomeia um texto que não é o que a assinatura paga atesta"*) |
| **SB6** | derivação do domínio estreitada por nome (**Q13**: `startsWith("signature")`) | `test/helpers/classes-de-erro.ts` | **1** (a âncora de famílias: *"a varredura só enxerga a família signature"*) | asserção |
| **SB7** | deadline estoura SEM declarar a assinatura em voo (o **N2** de volta: remove o `aoEstourar`) | chamada do `comDeadline` em `signProntuario` | **1** (*"a EDIÇÃO passou a ser aceita com a assinatura ICP ainda em voo"*) | asserção |

### As três nuances que as mortes revelaram

1. **SB1 sobrevive no caso NOMEADO para ela.** O caso *"só `BAIXADA` conta como
   assinado"* ficou VERDE sob a troca `BAIXADA`↔`ASSINADA`: a fixture (1
   BAIXADA + 1 ASSINADA + 2 outras) produz o MESMO agregado `{1,3}` nos dois
   mundos — cancelamento de agregado, a mesma armadilha que o docblock do
   arquivo descreve para a M46. Não é buraco (6 irmãos matam), mas o caso
   promete no título o que não discrimina sozinho. Conserto barato: trocar um
   dos dois "outros" status ou asserir por alvo.
2. **SB6 não acende nada em `assinatura-tetos-das-travas.test.ts`** (8/8 verdes
   sob a mutação): a âncora de lá guarda encolhimento por MÓDULO, não por
   PREDICADO. Quem guarda o predicado é só a âncora do arquivo da varredura —
   que é onde o sweep mora, então o desenho fecha; fica o registro de que a
   promessa do docblock dos tetos ("reprova no dia em que a varredura encolher")
   vale para um dos dois jeitos de encolher.
3. **SB7 prova que o `comDeadline` real é EXERCITADO**: a bancada encurta
   `SIGNATURE_TIMEOUT_MS` para 30 ms trocando SÓ a constante (spread do módulo
   real) — o `Promise.race`, a rejeição com `SignatureDeadlineError` e o
   `aoEstourar` são os de produção. O 🟡 da r2 "deadline nunca exercitado"
   morreu de verdade, não por dublê.

---

## 3. Os 29 criteria, um a um, contra `a4e8b1e`

Legenda: 🟢 executado neste HEAD com discriminação demonstrada (minha sabotagem
nesta rodada, ou caso verde + mutação do gate `discriminacao` r5, que aprovou
com 95,5% de mortalidade — citado onde é ele a evidência) · 🟡 cláusula do
criterion sem cobertura · ⏸️ `:manual`.

### Feature 4.1 — `SignatureAttempt` (6)

| # | Veredito | Evidência nesta rodada |
|---|---|---|
| **AC-4.1.1** | 🟡 | **Executado**: `npx prisma migrate deploy` → *"62 migrations … No pending migrations"*, **exit 0** (idempotente — não é deploy-do-zero). Sonda literal sob `zyma_app`: `relrowsecurity=true` E `relforcerowsecurity=true` em `SignatureAttempt`; `signingStartedAt` presente em `ProntuarioEntry` E `SignatureAttempt`. `RUN_DB_TESTS=1` → 10/10 na suíte do db. **Falta, e não fechou**: (a) o ROLLBACK `antes→depois→antes` — zero execuções em qualquer bancada (esta máquina não tem Docker/podman/Postgres local; o Postgres do CI existe só como código, zero runs); (b) a suíte ainda só assere a coluna de `ProntuarioEntry` (`signature-attempt.rls.test.ts:137`) — a de `SignatureAttempt` (migration `20260829130000`) segue provada por sonda minha, não por trava (item 4 da r2, não atendido). |
| **AC-4.1.2** | 🟢 | 3 casos tagueados verdes (2 idempotência em memória + *"processo MORTO depois do transactionId gravado"* contra o Postgres). Asserção na CONTAGEM do port. Discriminação: gate `discriminacao` r5 (região da retomada, remedida após o degrau `6516a84`). |
| **AC-4.1.3** | 🟢 | 3 casos verdes (*"falha ENTRE upload e assinatura: a retentativa NÃO re-sobe"* contra o banco). Mesma forma de asserção. |
| **AC-4.1.4** | 🟢 **fortalecido** | 5 tags nos dois arquivos da r2 (4 alvos, `P2002` provando que a garantia é do índice) **+ o caso novo do N6**: dois renders reais separados por 1,1 s de tempo REAL → bytes idênticos, conteúdo diferente → bytes diferentes, âncora de >1000 bytes. **SB4 mata exatamente ele.** Sem o N6, a promessa "conteúdo igual reaproveita a linha" era falsa por relógio — este criterion agora tem a âncora que faltava. |
| **AC-4.1.5** | 🟢 | 4 casos verdes sob `zyma_app`, com âncora que EXIGE conteúdo (`daClinicaA.length === ALVOS.length` — RLS não dá 403, dá zero). Cláusula da FK composta segue sem objeto (`targetId` polimórfico, sem FK — declarado no schema). |
| **AC-4.1.6** | 🟢 | 9 casos verdes: todo o `CERTILLION_STATUS` com adapter real + 5 classes de erro contra o Postgres (*"o JSON gravado não contém PHI"* ×5), chaves comparadas inteiras, âncora `errorCode` truthy. |

### Feature 4.2 — as actions (9)

| # | Veredito | Evidência nesta rodada |
|---|---|---|
| **AC-4.2.1** | ⏸️ | `:manual`, **travado pela D78** — o certificado de teste segue EM VOO (registrado no próprio criterion e no CHECKLIST-LANCAMENTO/A6). Não executável; `done` que o ignorar é delimitado. Estado real: nada mudou desde a r2. |
| **AC-4.2.2** | 🟢 | 8 ocorrências de tag em 3 arquivos, todas verdes: recusa com assinatura em voo, volta ao terminar, raio de artefato (P15), varredura de 6 IDADES literais (`1s…599s`), e o caso do DEADLINE ponta-a-ponta (real, 30 ms). **SB7 mata o caso do deadline com a frase exata do N2.** A trava de banco (`…db.test.ts`, 7/7) inclui o paralelo de verdade. |
| **AC-4.2.3** | 🟢 — **e a resposta explícita que o `evaluator` pediu está no §4** | Contra a redação de HOJE: as duas metades × o domínio derivado dos exports estão executadas — 2 posições (`aoAssinar` lança = antes; `aoBaixar` lança = depois, posição PROVADA pelo `transactionId` da linha, não pela minha palavra) × (21 classes varridas por `import()` dinâmico dos DOIS módulos + 2 erros crus), assertindo carimbo E edição pela action. Âncoras: domínio não-vazio, >1 módulo, >1 família, e o caso da retomada pura (P10), da gravação que falha (P14), do caminho feliz que solta (P13), do F3. **SB6** mata o estreitamento da derivação; **SB5** mata a trilha do órfão mentirosa (5 casos tagueados 4.2.3); **SB7** mata o vizinho do domínio. Total de tags: 13 no arquivo puro + 3 no de banco + 2 nos tetos. |
| **AC-4.2.4** | 🟢 com **ressalva de redação** (§4) | Verdes: carimbo vencido é roubado + estouro no AuditLog; dentro do teto NÃO; **121 s NÃO roubado** (a janela do N2, literal de propósito); as DUAS direções do teto (`> SIGNATURE_TIMEOUT_MS` e `≤ 30 min` — o M07 fechado); o deadline agora EXERCITADO de verdade (SB7). A ressalva: a frase do criterion, lida em sequência, ainda descreve o destrave NO deadline — que é o defeito N2. Os testes provam o comportamento CONSERTADO. |
| **AC-4.2.5** | 🟢 | `npx eslint --max-warnings 0 .` → **exit 0, saída vazia**; `check-clinical-access` → *"nenhuma leitura fora de lib/clinical-access.ts"*, exit 0. |
| **AC-4.2.6** | 🟢 **fortalecido** | 4 tags agora (era 2): o hash da trilha = SHA-256 dos bytes ENVIADOS (prontuário e documento) **+ os 2 casos de perfil por kind** (cada artefato assinado com o perfil DELE). Verdes. |
| **AC-4.2.7** | 🟢 | 9 tags verdes contra o Postgres: 3 posições da retomada, a GRADE de concorrência (4 células: `{DOCUMENT,PRONTUARIO}×{2,3}` — remedida neste HEAD, 23/23 no arquivo), recusa que não suja a linha, F4 ×2 (banco fora do ar depois de cobrar), F3 no banco, **+ o caso novo**: *"o texto que VOLTA a uma versão já paga retoma, não cobra de novo"* — que é o produto do N6 aparecendo na cobrança. |
| **AC-4.2.8** | 🟢 | 3 casos verdes; a frase comparada com `mensagemSemCreditoNoPsc` importada de `@repo/contracts` (**o ponteiro do Q8 está certo no código**: a constante vive em `packages/contracts/src/signature.ts:268`, exatamente onde a redação corrigida diz); alerta no canal `log.assinatura`; âncora sem-212 → zero alertas. |
| **AC-4.2.9** | 🟡 | 3 casos verdes e bem construídos (20 passam/21ª recusada SEM cobrar com "aguarde" na frase; lote de 4 = 12 idas/4 atos; retomada não consome — 19 retomadas seguidas). 🔴 **A cláusula "expirada a janela, a seguinte passa" segue com ZERO teste**: nenhum arquivo testa `lib/rate-limit.ts`, nenhum caso avança o relógio além dos 5 min. Um `windowMs` que nunca expirasse deixaria o médico travado com a suíte verde. Inalterado desde a r2. |

### Feature 4.3 — o lote (14)

| # | Veredito | Evidência nesta rodada |
|---|---|---|
| **AC-4.3.1** | 🟢 | 2 casos verdes (dois cliques no mesmo tick → 4, não 8; efeito, nunca `disabled`). Painel mudou +45 linhas desde a r2 — a discriminação desta região foi remedida pelo gate `discriminacao` (r5, aprovado). |
| **AC-4.3.2** | 🟢 | 1 caso verde (seleção sobrevive ao erro). |
| **AC-4.3.3** | 🟢 (**era 🟡**) | Contra a redação DIVIDIDA: a metade do painel — exibir o que `lerResumoDoLote` mandou, inclusive no lote abortado — tem os 3 casos verdes, incluindo o decisivo (servidor diz 3, actions disseram `ok` 4× → a tela escreve "3 de 4"). A metade do servidor agora é o AC-4.3.14, e FECHOU (abaixo). |
| **AC-4.3.4** | 🟢 | 2 casos verdes (aviso com o lote preso no 2º item, com âncora; terminado, sem aviso). |
| **AC-4.3.5** | 🟡 | 3 casos verdes de ESTRUTURA (rótulo associado, clique no rótulo, sem tabindex positivo). 🔴 `grep keyDown|keyUp|keyPress|userEvent` no arquivo → **0 linhas**: *"marcar, desmarcar e disparar o lote"* por teclado segue nunca disparado. Inalterado desde a r2 — e a dispensa do AC-4.3.13 tornou este 🟡 a única cobertura de teclado do sprint. |
| **AC-4.3.6** | 🟢 | 2 casos verdes (4 assinaturas na ordem exibida; "4 de 4" lido do servidor). |
| **AC-4.3.7** | 🟢 | A grade {posição×quantidade×classe} verde. ⚠️ Nota da r2 inalterada: 3 dos 8 pontos são cegos por construção (`posição === quantidade`) — 15 dos 40 casos da grade não discriminam; quem contar 40 está contando 25. |
| **AC-4.3.8** | 🟢 | Idem (400 USER_CANCELED aborta). |
| **AC-4.3.9** | 🟢 | Idem (713 segue; `SignatureDocumentRejectedError`). |
| **AC-4.3.10** | 🟢 | 12 casos verdes (2 painel: ORDEM da chamada + resposta LIDA; 10 na trava da quota: 9 tamanhos + chaves). A trava devolve `{ok:true, restante:null}` — nenhum teto inventado, como o ⛔ manda. |
| **AC-4.3.11** | 🟢 | 1 caso verde (assinado sai da seleção; port não é chamado para ele). |
| **AC-4.3.12** | 🟢 | 2 casos verdes (as duas direções do botão de lote). |
| **AC-4.3.13** | ⏸️ | 🙋 **Dispensado pelo dono em 29/08 SEM execução — risco aceito, não teste que passou**, e está registrado assim na SPEC. O que os 3 Chrome reais do gate `acessibilidade` cobriram está listado no criterion; o que NINGUÉM mediu segue sendo: leitor de tela real, dedo em aparelho, `:focus-visible` com foco do sistema, `prefers-reduced-motion` real. ⛔ Não escrevo que passou; escrevo que o dono aceitou não medir. |
| **AC-4.3.14** | 🟢 🆕 | **A metade que era vácuo virou a trava mais bem morta do sprint.** 9 casos contra o Postgres real (só a sessão dublada; `@repo/db` real — o `where`/`orderBy`/projeção rodam DENTRO do banco), cobrindo o domínio que o criterion enumera: os 3 baldes (`BAIXADA`=assinado · outro status=falha · sem linha=não tentado), a MAIS RECENTE nos DOIS sentidos (casos separados — e SB2 prova que junto elas se cancelavam), DOIS médicos na MESMA clínica (D58 — RLS não separa, o `userId` separa, e a âncora exige que a linha da colega EXISTA), o lote inteiro com soma fechando. **SB1: 6 mortes · SB2: 2 · SB3: 1 — todas por asserção.** Na r2, esta exata mutação SB1 deixava 2122 casos idênticos à pristina. |

---

## 4. A resposta explícita sobre o AC-4.2.3 reescrito — para o `evaluator` arbitrar

**Pergunta**: os testes tagueados provam o criterion COMO ESTÁ ESCRITO HOJE?

**Resposta: SIM, com prova de execução e de discriminação.** Cláusula por
cláusula da redação nova:

1. *"as duas metades"* — dois `it()` por posição: um assere o CARIMBO
   (`signingStartedAt === null` ⇔ `!cobrou`), outro assere a EDIÇÃO pela action
   (`editEntryWithinWindow` aceita ⇔ `!cobrou`, com a prova de que a recusa é
   real: o texto não gravou). ✅
2. *"sobre o domínio derivado dos exports"* — `varrerClassesDeErro()` importa
   dinamicamente `@repo/core` e `@/lib/signature-attempt`, filtra subclasses de
   `Error` com `code` estável (a base `DomainError` sai pelo predicado, não por
   nome), e o teste soma 2 erros CRUS que nenhum inventário veria. Âncoras
   contra o vácuo: domínio não-vazio por módulo, >1 módulo, >1 FAMÍLIA de
   `code` (o Q13). **SB6 mata a âncora quando a derivação estreita.** ✅
3. *"antes … toda falha destrava; depois … nenhuma falha destrava"* — as duas
   posições são PROVADAS, não declaradas: a âncora de posição confere
   `transactionId === null`/`!== null` na linha e `cobranças === 1`. ✅
4. E o "até o ICP pousar" tem os satélites: P10 (retomada pura que falha de
   novo NÃO destrava), P14 (nossa gravação falha depois da cobrança NÃO
   destrava), P13 (caminho feliz SOLTA — o defeito oposto), F3 no dublê e no
   banco, e a trilha do órfão (SB5). ✅

**Sobre a reescrita em si**: medi o que dá para medir deste lado — a redação
nova exige o comportamento que o conserto `00b4022` implementa, e a antiga
exigia o que o N4 mediu como defeito (download falho pós-cobrança destravando).
Nos meus termos: **não é afrouxamento; é a propriedade certa no lugar da
errada, com o domínio maior**. A arbitragem de legitimidade processual
(reescrever criterion pós-implementação) é do `evaluator` — o que este gate
atesta é que os testes provam a redação atual e que a redação antiga era
INTESTÁVEL sem aprovar o defeito.

### ⚠️ E o AC-4.2.4 precisa da MESMA cirurgia

A frase de hoje — *"assinatura que trava e não volta expira por
`SIGNATURE_TIMEOUT_MS`, **destrava a entry** e registra no AuditLog"* — lida em
sequência, descreve o destrave NO estouro do deadline. **Isso é o N2**: aos
120 s a espera acaba, mas a assinatura segue viva no fornecedor, e destravar
ali é aceitar edição com o PDF em voo (o produto hoje segura a entry até o teto
da COBRANÇA, 10 min — e o caso `estourado o DEADLINE, a edição continua
recusada` EXISTE e SB7 o mata). As três cláusulas são verdadeiras LIDAS
SEPARADAS (espera expira ✅ deadline exercitado · entry destrava ✅ quando o
carimbo passa do teto · AuditLog ✅ no roubo) — por isso o 🟢. Mas a leitura
sequencial enuncia o defeito, exatamente como a do AC-4.2.3 enunciava o N4.
**Proposta à SPEC**: *"a ESPERA expira por `SIGNATURE_TIMEOUT_MS` e o médico
recebe a resposta; a entry só destrava quando nenhuma assinatura paga puder
mais pousar (teto da cobrança); o estouro vai ao AuditLog"*.

---

## 5. Os 4 🟡 estruturais da r2 — fecharam 2, ficaram 2

| 🟡 da r2 | Estado REAL em `a4e8b1e` | Veredito |
|---|---|---|
| `lerResumoDoLote` nunca exercitado (AC-4.3.3) | **FECHOU — pelo AC-4.3.14.** 9 casos contra o Postgres; SB1/SB2/SB3 = 9 mortes por asserção. A mutação que na r2 era invisível para 2122 casos agora mata 6. | ✅ fechado |
| `comDeadline`/`SignatureDeadlineError` nunca exercitados (AC-4.2.4) | **FECHOU.** O caso do deadline roda o `comDeadline` REAL com `SIGNATURE_TIMEOUT_MS=30ms` (só a constante trocada, módulo real por spread); a rejeição com `SignatureDeadlineError` e o `aoEstourar` são de produção. SB7 discrimina. ⚠️ A1 da r2 PERSISTE: `signDocument` segue sem deadline nenhum (call site único do `comDeadline` é `signProntuario`, linha 1420) — documento pendurado ainda trava o lote sequencial para sempre. | ✅ fechado (com A1 vivo) |
| Janela do rate limit nunca desliza (AC-4.2.9) | `lib/rate-limit.ts` segue com ZERO arquivos de teste; nenhum caso expira a janela. | 🔴 segue aberto |
| Teclado do AC-4.3.5 | `grep` de eventos de teclado no arquivo do lote → 0 linhas. Estrutura provada, operação não. E com o AC-4.3.13 dispensado, NINGUÉM mediu teclado de verdade neste painel. | 🔴 segue aberto |

---

## 6. Veredito de arquitetura — 3 faixas, com o dado

**Confortável** — nenhum gatilho de escala acima de 50%:

- **Suíte**: web inteira com banco = **105 s** de parede (2185 casos); os 14
  arquivos do sprint = 39 s; o mais caro é `assinatura-concorrencia.db` (34,7 s,
  23 casos — latência do Neon `sa-east-1` remoto, ~1,5 s/caso de RTT, não CPU).
  No CI, com o Postgres LOCAL do runner, esse custo cai. Bem abaixo do teto de
  10 min da regra 5 do papel. **Zero flakes observados** em 4 execuções
  (2 completas + 2 do subset) com 3 gates disputando o mesmo banco de dev.
- **Banco**: `SignatureAttempt` tem os índices da leitura que o sprint criou
  (unique de 4 colunas + `(tenantId, createdAt)` + `transactionId`), e o
  `lerResumoDoLote` lê por eles; a grade de concorrência (3 simultâneos ×
  4 células) não esgotou o pooler nem com os gates irmãos rodando.
- **Volumetria**: o teto de produto é 20 assinaturas/médico/5 min — clínica
  pequena do PRD não chega perto; nenhum sinal de p95 em rota quente vem deste
  sprint.

Nada aqui pede decisão `A*`.

---

## 7. Reprodução

```bash
# Worktree próprio (NUNCA a árvore principal): .claude/worktrees/g4-feat-r2
# reapontado com: git checkout --detach a4e8b1e   (deps inalteradas no delta)
# @repo/* resolve para o worktree; packages/eslint-config tem node_modules (A5 da r2)

cd .claude/worktrees/g4-feat-r2/apps/web
export DATABASE_URL=$(grep '^DATABASE_URL=' ../../packages/db/.env | sed 's/^DATABASE_URL=//; s/"//g')   # papel zyma_app

RUN_DB_TESTS=1 npx vitest run
#   141 arq · 2184 passed | 1 skipped (2185)                              exit 0
#   (sem a DATABASE_URL exportada: 141 failed ALTO — o guard da B425)

RUN_DB_TESTS=1 npx vitest run test/assinatura-lote.test.tsx \
  test/assinatura-trava-da-corrida.test.ts test/assinatura-trava-da-corrida.db.test.ts \
  test/assinatura-concorrencia.db.test.ts test/signature-quota.test.ts \
  test/assinatura-botao-individual.test.tsx test/rotulo-de-artefato.test.tsx \
  lib/actions/__tests__/signature-idempotencia.test.ts \
  test/assinatura-resumo-do-lote.db.test.ts test/assinatura-tetos-das-travas.test.ts \
  test/pdf-assinado-carrega-o-prontuario.test.ts test/assinatura-painel-conexao.test.tsx \
  test/assinatura-superficie-responde.test.tsx test/verificacao-pdf-imutavel.test.ts
#   14 arq · 285 passed (285)                                             exit 0

npx eslint --max-warnings 0 .                                           # exit 0, vazio
cd ../..
for g in check-disabled-code check-fuso check-provider-error-body \
         check-spec-tags check-clinical-access; do node scripts/$g.mjs; done   # todos exit 0

cd packages/core      && npx vitest run     #  74 arq ·  973 passed      exit 0
cd ../contracts       && npx vitest run     #  28 arq ·  611 passed      exit 0
cd ../db && RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts   # 10/10
npx prisma migrate deploy                   # "No pending migrations"    exit 0
# sonda literal (zyma_app): relrowsecurity=t · relforcerowsecurity=t ·
#   signingStartedAt em ProntuarioEntry E SignatureAttempt
```

**Árvores ao fim**: worktree `a4e8b1e`, `git status` vazio. Principal
`a4e8b1e`, apenas `.md` de gates em `docs/gates/`. `progress` da SPEC intocado.

---

## Entreguei

- Os 29 criteria remedidos contra `a4e8b1e`, um a um (§3), com comando, saída e
  exit code — prova: §7 reproduz tudo.
- Suíte inteira executada com banco e papel certos: web 2184/2185 exit 0, core
  973, contracts 611, db 10/10, guards 5×0, eslint 0 (§1).
- 7 sabotagens nas travas novas com restauro conferido: 17 mortes, todas por
  asserção, zero explosão (§2) — inclusive as três pedidas (render
  determinístico, resumo vs banco, trilha do órfão).
- Estado real dos 2 ⏸️ e do parcial: AC-4.2.1 travado pela D78; AC-4.3.13
  dispensado sem execução (risco aceito); AC-4.1.1 com rollback ainda
  não-executado em bancada nenhuma e CI com zero runs (§3, §1).
- Os 4 🟡 da r2 auditados: 2 fechados com prova experimental, 2 abertos (§5).
- Relatório em `docs/gates/icp-certillion-4-testar-sistema-features-r3.md` com
  veredito na primeira linha.

## Decisões que tomei sozinho

- **Reaproveitei o worktree da r2 em vez de criar outro**, após medir que NENHUM
  arquivo de dependência/config mudou no delta (`git diff --name-only` filtrado
  por `package.json|pnpm-lock|vitest.config|tsconfig` → vazio). Se o palpite
  estivesse errado, módulos faltantes teriam dado `ERR_MODULE_NOT_FOUND` — teria
  aparecido como explosão, não como verde falso; não apareceu.
- **Rodei `prisma migrate deploy` no banco de dev compartilhado** — coberto pela
  análise de segurança da r2 (idempotente com schema em dia, zero DDL); saiu
  "No pending migrations". Se estivesse errado, teria emitido DDL num banco com
  3 gates em voo; não emitiu.
- **Classifiquei o AC-4.2.4 como 🟢-com-ressalva e não 🔴**, lendo as três
  cláusulas como itens separados (cada uma provada) em vez de sequência causal
  (que enunciaria o N2). Se o `evaluator` adotar a leitura sequencial, o
  criterion vira 🔴 **de redação** — o comportamento do produto é o correto nos
  dois casos; o que muda é quem precisa agir (SPEC, não coder).
- **Citei o gate `discriminacao` r5 como evidência de discriminação** para as
  travas do painel que não mutei nesta rodada (mutei as 7 regiões novas; o
  painel mudou +45 linhas e foi remedido por aquele gate). Se aquele gate
  estiver errado, a discriminação de 4.3.1/4.3.2/4.3.4/4.3.11/4.3.12 repousa na
  minha sabotagem da r2 sobre um painel 45 linhas mais velho.
- **Não escrevi teste novo nenhum** (janela do rate limit, teclado, coluna
  nova): rodada FINAL de gate é medição, não implementação — escrever eu mesmo
  as travas que vou auditar contaminaria o veredito. Ficam como pendências
  nomeadas para o coder dono.

## Preciso que você faça

1. **Decidir o destino do rollback do AC-4.1.1** (é a única metade de criterion
   automatizável ainda sem execução): (a) dar push da branch e deixar o CI novo
   estrear — isso prova o deploy-do-zero mas NÃO o rollback; (b) mandar alguém
   rodar a receita da r2 §2.5 num branch descartável do Neon; ou (c) aceitar
   por decisão registrada que rollback de migration aditiva é leitura de SQL,
   não execução — aí o criterion precisa ser reescrito para dizer isso.
2. **Arbitrar a reescrita do AC-4.2.3** (§4 — minha medição diz: mais forte, não
   afrouxado) **e decidir se o AC-4.2.4 recebe a mesma cirurgia** (§4, proposta
   de texto pronta).
3. **Decidir sobre os dois 🟡 que sobraram**: a janela do rate limit e o teclado
   do 4.3.5 — viram teste agora (coder dono), ou dívida declarada na SPEC. O
   teclado pesa mais desde a dispensa do 4.3.13: hoje NINGUÉM mediu teclado
   neste painel, nem bancada nem navegador.
4. **Decidir se as travas sem tag ganham criterion**: os 4 casos do N5
   (`pdf-assinado…`, sem tag DE PROPÓSITO — o arquivo pede a decisão),
   `rotulo-de-artefato` (11 casos) e `botao-individual` (4). O `spec_audit` não
   as enxerga.
5. **AC-4.2.1 segue esperando a D78** (certificado do fornecedor) — quando
   chegar, é passo humano com validador externo, não gate meu.
