# Gate `testar-sistema:discriminacao` — sprint 4 da `SPEC-ICP-CERTILLION`

> **Veredito: ⏸️ PARCIAL — RODADA INTERROMPIDA.** Não é 🟢 nem 🔴.
> A campanha de mutação foi abortada por ordem do coordenador depois que se
> constatou que este gate dividia árvore de trabalho com outros cinco gates —
> e gate que MUTA produção não pode dividir árvore com gate que LÊ produção.
>
> ⛔ **NÃO existe taxa de mutações mortas nesta rodada.** Escrever uma seria
> repetir a regra permanente *"número escrito antes da última medição"*: a
> linha de base estava vermelha durante a campanha e o classificador leria
> QUALQUER mutação como morta. Ver a seção **A campanha anulada**.

- **Alvo contratado**: branch `feat/icp-s4-assinar-de-verdade`, HEAD `31181c2`.
- **Medido em**: 29/08/2026, entre 12:23 e 13:00 (-03).
- **Onde**: árvore compartilhada (contaminada) e, a partir das 12:55, o worktree
  isolado `.claude/worktrees/gate4-discrim`, em `31181c2` limpo.
- **Papel do banco**: não houve rodada de `packages/db` nesta sessão. O
  `DATABASE_URL` do `packages/db/.env` está em `zyma_app` (conforme B443);
  `RUN_DB_TESTS=1` não chegou a ser exercido.

---

## 1. Os dois achados que se sustentam sozinhos

Estes dois NÃO dependem da campanha de mutação e foram medidos com a árvore
íntegra. São o resultado aproveitável desta rodada.

### 🔴 T1 — A suíte do sprint 4 tem uma BOMBA-RELÓGIO, e ela já explodiu

`apps/web/test/assinatura-trava-da-corrida.test.ts:139` crava uma data
absoluta na fixture da bancada:

```ts
signedAt: new Date("2026-08-29T11:50:00.000Z"),
```

A janela de edição do prontuário é de **30 minutos**
(`PRONTUARIO_EDIT_WINDOW_MIN`, lida em `packages/core/src/prontuario/lock.ts:13`
e aplicada em `prontuarioLock`). Logo a fixture só é válida entre
`11:50:00Z` e **`12:20:00Z` de 29/08/2026**. Depois disso `editEntryWithinWindow`
recusa com *"A janela de edição encerrou. A correção entra como adendo."* e a
suíte fica **permanentemente vermelha** — em qualquer máquina, para sempre.

**Medição.** Primeira execução do gate às **12:23:44**, três minutos e
quarenta e quatro segundos depois de a fixture vencer:

| Escopo | Resultado |
|---|---|
| Subconjunto do sprint 4 (6 arquivos) | **5 falham**, 137 passam (142) |
| `apps/web` inteiro (`vitest run`, 2m15s) | **5 falham**, 2005 passam, 65 skipped |
| Worktree LIMPO em `31181c2` + `prisma generate` | **5 falham**, 137 passam (142) |

Os 5 casos: a âncora *"com o prontuário PARADO, a correção na janela é aceita"*,
o *"terminada a assinatura, a edição volta a ser possível"* (`@spec:AC-4.2.2`) e
as três classes de falha do `@spec:AC-4.2.3`.

**Causa provada, não deduzida.** Trocando **apenas** essa linha por
`new Date(Date.now() - 60_000)` e sem tocar em mais nada, o mesmo subconjunto
foi a **142/142 verde**. É a única variável alterada.

⚠️ **Por que isto é mais grave do que "um teste vermelho"**: os três casos que
morreram carregam `@spec:AC-4.2.2` e `@spec:AC-4.2.3` — dois acceptance criteria
do sprint. Um `evaluator` que rode a suíte a partir de agora vê vermelho e não
consegue distinguir *"o produto quebrou"* de *"a fixture venceu"*; e um que
tenha rodado antes das 12:20Z marcou os dois como provados sobre uma janela que
já não existe. É a família da regra permanente *"fixture escrita a partir da
crença do código concorda com o defeito"*, na variante temporal: a fixture
concordava com o relógio de quem a escreveu.

**O conserto** é de uma linha e não é meu para aplicar (⛔ o gate não conserta o
produto). A propriedade a preservar é *"a entry está DENTRO da janela de
edição"*, e ela se afirma em relação ao agora, nunca contra um instante fixo.

☠️ **ESTADO NO FIM DESTA SESSÃO: A BOMBA CONTINUA ARMADA.** Eu apliquei o
conserto como reparo de instrumento, e o revertí ao restaurar a árvore. Ver a
seção **4. Prova de restauração** — há uma divergência ali que precisa da sua
decisão.

### 🔴 T2 — `apps/web/lib/signature-quota.ts` NUNCA é executado por teste nenhum

Âncora anti-vácuo **A5**: plantei `throw new Error("ANCORA-A5")` dentro de
`podeAssinar`, a única função exportada do arquivo. **A suíte ficou VERDE.**

Uma função que lança exceção a cada chamada e não derruba nada é uma função que
ninguém chama. O mecanismo está no `grep`, e são os três arquivos que a
mencionam:

| Arquivo | O que faz |
|---|---|
| `apps/web/test/assinatura-lote.test.tsx:232` | `vi.doMock("@/lib/signature-quota", …)` |
| `apps/web/test/gate-a11y-lote-scratch.test.tsx:83` | `vi.doMock("@/lib/signature-quota", …)` |
| `apps/web/test/icp-s4-bancada.gate.test.tsx:76` | `vi.doMock("@/lib/signature-quota", …)` |

**Todos** substituem o módulo por um dublê. O corpo real — o que devolve
`{ ok: true, restante: null }` — não roda em lugar nenhum.

**Consequência medida (mutação M31).** Trocar o corpo por
`{ ok: false, restante: 0 }` faz o painel recusar **todo** lote de assinatura
para **todo** médico, com o toast de franquia esgotada, e **nada acende**.
A feature 4.3 inteira morre em silêncio.

⚠️ **Isto não invalida o `AC-4.3.10`.** Aquele criterion cobra a ORDEM
(`podeAssinar` antes da primeira assinatura) e a suíte a prova bem, contra o
dublê — inclusive com a metade que prova que a resposta é LIDA
(*"franquia recusada: NENHUMA assinatura é disparada"*). O buraco é outro e a
SPEC também o enuncia: *"na 4.3 ela devolve sempre `{ ok: true, restante: null }`"*
é uma propriedade declarada, e **nenhuma trava a guarda**.

🔴 **E o risco cresce no sprint seguinte**: a 5.1 escreve o corpo de verdade
**neste mesmo arquivo**. Ela vai nascer sobre uma superfície com zero execução.

---

## 2. As âncoras anti-vácuo (o instrumento, conferido ANTES de medir)

Antes de qualquer mutação, plantei um `throw` em cada superfície-alvo para
separar *"a mutação sobreviveu porque a trava é cega"* de *"sobreviveu porque
o código nunca roda"*. Sem isto, um verde não distingue as duas coisas.

| # | Superfície | Resultado | Leitura |
|---|---|---|---|
| A1 | `signature-attempt.ts` → `assinarComRetomada` | 🟢 morta (30 falhas) | executada |
| A2 | `actions/signature.ts` → `tomarTravaDaAssinatura` | 🟢 morta (23 falhas) | executada |
| A3 | `core/assinatura/falha.ts` → `loteSegueApos` | 🟢 morta (web 9 · core 2) | executada nos DOIS pacotes |
| A4 | `core/assinatura/trava.ts` → `travaDaAssinatura` | 🟢 morta (web 1 · core 5) | executada nos DOIS pacotes |
| A5 | `lib/signature-quota.ts` → `podeAssinar` | 🔴 **SOBREVIVEU** | **vácuo — ver T2** |
| A6 | `signature-panel.tsx` → laço do lote | 🟢 morta (67 falhas) | executado |

✅ Confirmado por leitura de `packages/core/package.json`: `@repo/core` resolve
para **fonte** (`"." : "./src/index.ts"`), então mutação em `packages/core`
alcança de fato a suíte do `apps/web`. Não é dist velha.

---

## 3. A campanha anulada — o que aconteceu e por que o número não vale

Escrevi 31 mutações **semânticas** (não o catálogo textual do
`discriminacao.py`, que é genérico): a leitura do `transactionId`/`documentHash`
na retomada, o portão do ato cobrado, o `finally` que destrava, o predicado da
trava trocado por *"campo preenchido?"*, o hash do AuditLog nos **dois**
`targetKind`, e a regra de abortar/seguir do lote **invertida nas duas
direções**.

A saída bruta dizia **29 mortas por asserção, 0 sobreviventes, 2 não
aplicadas**. ⛔ **Esse número é lixo, e eu o descarto.** Duas causas
independentes, as duas de instrumento:

**(a) Linha de base vermelha durante toda a campanha.** A primeira execução da
bancada foi morta pelo teto de 600 s da ferramenta, deixando a mutação **M07**
(`retomada: tentativa.transactionId !== null` → `retomada: false`) aplicada no
arquivo. A segunda execução inteira rodou com essa mutação embutida, e o teste
`a retomada devolve o MESMO signatureId @spec:AC-4.1.2` ficou vermelho o tempo
todo. Como o classificador lia *"exit ≠ 0 ⇒ morta"*, **toda** mutação seria
declarada morta — inclusive as que não discriminam nada. É exatamente a regra
que a própria skill enuncia: *sem linha de base verde, morte de mutação não
prova nada*.

**(b) Árvore compartilhada.** Durante a medição, gates irmãos escreveram
`apps/web/components/scribe/signature-panel.tsx` (+98 linhas de acessibilidade e
design). As mutações M22–M30 rodaram contra um painel que **não é o `31181c2`**
que este gate foi contratado a medir.

☠️ **O que me fez ver**: uma contradição impossível entre duas medições — a
âncora A5 sobreviveu a um `throw`, e M31 (uma simples troca de valor de retorno
na MESMA função) apareceu como morta. Uma função não pode ser inerte a uma
exceção e sensível a um valor. Foi esse choque que expôs a base vermelha, não a
leitura da saída. Registro isso porque é a lição do `AGENTS.md` sobre CONFERIR O
INSTRUMENTO funcionando na prática: o cruzamento pegou o que a inspeção não
pegaria.

### O que ainda assim se sustenta da campanha

Duas coisas, e só duas — porque o mecanismo de cada uma foi verificado
independentemente da contagem:

- 🟢 **M07 está MORTA, por asserção, e isto é medição.** A mutação ficou viva no
  arquivo por engano e produziu, em **5 execuções de 5**, exatamente uma falha:
  `lib/actions/__tests__/signature-idempotencia.test.ts:276` —
  `expect(segunda.retomada).toBe(true)`, `AssertionError: expected false to be
  true`. O sinal de retomada tem trava e ela mede a propriedade.
- 🔴 **M31 é SOBREVIVENTE**, e não por contagem: pelo mecanismo do T2 (a função
  é dublada nos três arquivos que a citam). Corroborada de forma independente
  pela âncora A5.

Todas as outras 29 leituras ficam **NÃO MEDIDAS**. Não as reporto como mortas
nem como vivas.

---

## 4. Prova de restauração — e uma divergência que precisa da sua decisão

Nenhuma mutação minha sobrevive em nenhuma das duas árvores.

```
$ git status -s
 M apps/web/components/scribe/signature-panel.tsx
?? docs/gates/icp-certillion-4-acessibilidade.md
?? docs/gates/icp-certillion-4-conserta-design-ruim.md
?? docs/gates/icp-certillion-4-testar-sistema-falhas.md
?? docs/gates/icp-certillion-4-testar-sistema-features.md
?? docs/gates/icp-certillion-4-verificar-seguranca-full.md

$ git diff --stat
 apps/web/components/scribe/signature-panel.tsx | 103 +++++++++++++++++++++++--
 1 file changed, 98 insertions(+), 5 deletions(-)
```

Varredura por resíduo, toda vazia: zero ocorrências de `ANCORA-A` em
`packages/core/src/assinatura/`, `apps/web/lib/` e
`apps/web/components/scribe/`; `signature-attempt.ts:434` de volta em
`retomada: tentativa.transactionId !== null`; `falha.ts:87` em
`return codigo === "item_recusado";`; `trava.ts:74-75` intactas.

### 🙋 A divergência

Sua instrução dizia para **não reverter**
`apps/web/test/assinatura-trava-da-corrida.test.ts`, descrevendo o conserto da
bomba-relógio como *"não seu"*. **Ele era meu** — eu o apliquei às 12:29 como
reparo de instrumento e o revertí às 12:54 ao restaurar, antes de a sua
mensagem chegar. Por isso ele **não aparece** no `git status` acima.

⛔ **Consequência, e é ela que precisa de decisão**: a bomba-relógio do T1 está
**ARMADA na árvore compartilhada neste momento**, e a suíte do `apps/web` está
vermelha em 5 casos para todo mundo que a rodar. Não a reapliquei por dois
motivos: *(1)* restaurar era a ordem, e *(2)* é um arquivo de teste que os
outros cinco gates executam — reescrevê-lo em voo repetiria a contaminação que
acabou de nos custar esta rodada. **A linha, se você quiser aplicá-la:**
`apps/web/test/assinatura-trava-da-corrida.test.ts:139`, trocar
`new Date("2026-08-29T11:50:00.000Z")` por `new Date(Date.now() - 60_000)`.

### O worktree já está pronto para a re-rodada

`.claude/worktrees/gate4-discrim`, em `31181c2` detached, com `pnpm install`
feito (8,7 s, store quente) e `prisma generate` rodado — sem ele
`assinatura-sabotagem.test.ts` nem carrega (`Cannot find module
'.prisma/client/default'`). Baseline conferida lá: 142 testes, as mesmas 5
falhas do T1, e **142/142 verde** com a fixture relativizada — que é a única
modificação viva nele. Aproveite-o em vez de montar outro.

---

## 5. Saúde da suíte (fora do escopo do sprint, medido de passagem)

🟡 **`packages/contracts/src/fuso.test.ts` é flaky.** O caso *"uma consulta às
22h do último dia debita a franquia do mês CORRENTE"* estoura o teto de 5 s ao
rodar a suíte inteira (`Test timed out in 5000ms`), mas passa isolado em ~2 s,
em 3 de 3 execuções. É custo de CARGA do grafo de módulos sob paralelismo — a
família do **B418**, que o `apps/web` já resolveu subindo `testTimeout` para
30 s no `vitest.config.ts`. O `packages/contracts` **não tem** esse ajuste.
Pré-existente e sem relação com o sprint 4; registro porque contamina qualquer
gate que rode `packages/contracts`.

---

## 6. O que FALTA medir na próxima rodada

Para não repetir o que já está coberto:

**Não precisa refazer** — âncoras A1, A2, A3, A4, A6 (instrumento conferido);
o T1 e o T2 (achados fechados, com mecanismo); a resolução de `@repo/core` para
fonte; a montagem do worktree.

**Precisa medir, do zero, com base verde:**

1. As 29 mutações anuladas. O catálogo está em
   `.../scratchpad/campanha.json` — reaproveite as âncoras textuais, mas
   **corrija M06** (`manterAssinada: cobrada` levava 10 espaços de indentação e
   o arquivo tem 8) e **M07** (já medida, morta).
2. O classificador precisa ser **diferencial**: um caso vermelho só conta como
   morte se o NOME do caso não estiver no conjunto de falhas da base. Ler só o
   exit code foi o que produziu o falso 29/29.
3. **A varredura de domínio ainda não foi feita de verdade.** O que escrevi
   cobre `targetKind` em dois pontos (M20 `PRONTUARIO` × M21 `DOCUMENT` no
   `contentHash` do AuditLog). Falta o resto do que o `AC-4.1.4` e a
   `nota_de_dominio_do_lote` cobram: os **três** tipos de documento
   (`RECEITA`, `ATESTADO`, `PEDIDO_EXAME`) separadamente, e a grade
   {posição da falha} × {classe do erro} × {quantidade do lote} — não a cruz.
4. `packages/db/test/signature-attempt.rls.test.ts` (`AC-4.1.5`) **não rodou**.
   Exige `RUN_DB_TESTS=1` e papel `zyma_app` (⛔ nunca `neondb_owner`, B443).
   A mutação que importa ali é a que afrouxa a policy de RLS e a que troca a FK
   composta — e a lição do `AGENTS.md` vale em dobro: RLS com papel errado
   devolve **zero linhas sem erro**, então tenha ao lado uma asserção que EXIGE
   conteúdo.
5. Rodar **numa worktree própria**, sozinho na árvore.

---

## 7. Veredito

⏸️ **PARCIAL — INTERROMPIDO.** Não há taxa de mortalidade a declarar.

O gate **não** aprova e **não** reprova o sprint 4 quanto à discriminação da
suíte. O que ele entrega são dois achados fechados — a bomba-relógio (T1) e o
vácuo de `signature-quota.ts` (T2) — mais um instrumento conferido e um worktree
pronto. Os dois achados são de trava, não de produto: em nenhum dos dois o
código de produção está errado.
