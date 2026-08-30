# Gate `testar-sistema:features` — sprint 4 da `SPEC-ICP-CERTILLION`

- **Data**: 29/08/2026
- **Alvo**: branch `feat/icp-s4-assinar-de-verdade`, **HEAD `31181c2`**
- **Veredito**: 🔴 **REPROVA**
- **Escopo**: as features 4.1, 4.2 e 4.3 e os **28 acceptance criteria**
  `@spec:AC-4.x.y`. Caso positivo por caso positivo, e se o verde dos testes
  existentes significa o que aparenta.

> ⚠️ **O que este 🔴 NÃO diz.** Ele **não** é sobre a implementação. Das **13
> sabotagens** que apliquei, **13 mataram exatamente o criterion que prometiam**
> — resultado incomumente forte para este repositório. A reprovação vem de
> **suíte vermelha no HEAD** (5 casos, dois deles taggeados) e de **quatro
> cláusulas de criterion sem cobertura nenhuma**. Nenhum defeito de produto foi
> encontrado.

---

## 0. Estado da árvore (a regra do `AGENTS.md`, e ela mordeu nesta rodada)

| Momento | Árvore principal | Meu worktree |
|---|---|---|
| Início (12:22) | limpa, `31181c2` | não existia |
| Fim | **suja por outro gate** (ver abaixo) | limpa, `31181c2`, hashes conferidos |

🔴 **DOIS OUTROS GATES ESCREVERAM NA ÁRVORE PRINCIPAL DURANTE ESTA RODADA.** É
o cenário exato do **B212/B213**, e desta vez ele **invalidou uma medição
minha** (§4).

- Às **12:25** apareceu `apps/web/test/icp-s4-bancada.gate.test.tsx` +
  `apps/web/test-results/` — bancada do gate `conserta-design-ruim`, que depois
  se limpou e publicou `docs/gates/icp-certillion-4-conserta-design-ruim.md`.
- A partir das **~12:40** a árvore principal passou a oscilar entre limpa e
  modificada, com mutações vivas de uma **campanha de discriminação**:
  `retomada: tentativa.transactionId !== null` → `retomada: false`,
  `const expirada = decorridoMs >= input.timeoutMs` → `const expirada = false`,
  e `packages/core/src/assinatura/falha.ts` mutado.
- Existe também o worktree `.claude/worktrees/gate4-falhas` em `31181c2`
  (gate `testar-sistema:falhas`).
- 🐛 **Lixo na raiz do repositório**: `AppData/Local/Temp/.../web-baseline.json`
  — arquivo escrito por um agente irmão com caminho relativo, dentro do repo.
  **Não apaguei**: pode ser baseline de gate em voo. Alguém precisa remover.

✅ **Como isolei**: `git worktree add --detach .claude/worktrees/gate4-features
31181c2`, com `node_modules` por junção. **Toda sabotagem rodou lá; a árvore
principal não recebeu uma linha minha.**

⚠️ **A armadilha da junção, e ela é reaproveitável**: `node_modules` junçado faz
`@repo/*` resolver para a **árvore PRINCIPAL** (os symlinks de workspace do pnpm
são **absolutos**: `@repo/core -> /c/Users/fabio/dev/medicine/packages/core`).
Medido:

```
$ node -e "require.resolve('@repo/core/package.json')"   # de dentro do worktree
C:\Users\fabio\dev\medicine\packages\core\package.json   # ← árvore PRINCIPAL
```

Consequência: sabotagem em `packages/*` do worktree é **inerte**, e a suíte do
worktree consome os pacotes que o outro gate está mutando. Consertado
substituindo `apps/web/node_modules` por diretório real com junções para a
principal **exceto `@repo`**, que aponta para os pacotes do worktree. Depois
disso:

```
@repo/core/package.json -> ...\worktrees\gate4-features\packages\core\package.json
```

✅ **Prova de que o isolamento passou a valer**: refiz a linha de base com
`packages/core/src/assinatura/falha.ts` **mutado pelo outro gate na principal**
e o resultado saiu **idêntico** (114 coletados, 5 vermelhos).

---

## 1. O instrumento antes do código

**Casos COLETADOS** (não só o número de falhas):

| Suíte | Comando | Coletados | Resultado | Exit |
|---|---|---|---|---|
| 3 arquivos do sprint | `npx vitest run <3 arquivos>` | **114** | 5 falham | **1** |
| `apps/web` inteira | `npx vitest run` | **2075** (65 skipped) | 5 falham | **1** |
| `@repo/core` | `npx vitest run` | **970** | 0 falham | 0 |
| `@repo/contracts` | `npx vitest run` | **611** | 0 falham | 0 |
| `@repo/db` (só o arquivo do sprint) | `RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts` | **10** | 0 falham | 0 |

🔴 **Os 5 vermelhos de `apps/web` são exatamente os 5 do sprint.** Nenhuma
regressão em outro lugar.

**B425 conferida**: com `RUN_DB_TESTS=1` rodaram **10 casos**, não 0 skipped —
não passou por vácuo. Papel conferido **antes**: `DATABASE_URL` =
`postgresql://zyma_app@ep-falling-mouse…` (dev, RLS). ⛔ O `neondb_owner` da
`DIRECT_URL` **não** foi usado (B443).

**Tags por ARQUIVO** (B424 — a tag `@spec:` não tem namespace; o `grep` global
casa 33 arquivos de outras SPECs, então a conferência foi **por arquivo**):

| Arquivo | Criteria que carrega |
|---|---|
| `packages/db/test/signature-attempt.rls.test.ts` | AC-4.1.1, AC-4.1.4, AC-4.1.5 |
| `apps/web/lib/actions/__tests__/signature-idempotencia.test.ts` | AC-4.1.2, AC-4.1.3, AC-4.1.4, AC-4.1.6 |
| `apps/web/test/assinatura-trava-da-corrida.test.ts` | AC-4.2.2, 4.2.3, 4.2.4, 4.2.6, 4.2.7, 4.2.8, 4.2.9 |
| `apps/web/test/assinatura-lote.test.tsx` | AC-4.3.1 a AC-4.3.12 |

`node scripts/check-spec-tags.mjs` → exit **0**. **Nenhum criterion executável
sem tag**, exceto AC-4.2.5 (é comando, não teste) — correto.

---

## 2. 🔴 ACHADO 1 — a suíte está VERMELHA no HEAD, por uma **bomba-relógio**

```
$ npx vitest run test/assinatura-trava-da-corrida.test.ts
 Test Files  1 failed (1)
      Tests  5 failed | 19 passed (24)
VITEST_EXIT=1
```

Os cinco, todos com a mesma asserção:

```
AssertionError: A janela de edição encerrou. A correção entra como adendo.:
expected false to be true
```

| Caso | Tag |
|---|---|
| ÂNCORA: com o prontuário PARADO, a correção na janela é aceita | (âncora, sem tag) |
| terminada a assinatura, a edição volta a ser possível | **AC-4.2.2** |
| erro do provedor — e a edição volta a ser aceita | **AC-4.2.3** |
| erro CRU de rede — e a edição volta a ser aceita | **AC-4.2.3** |
| exceção depois da assinatura (o download) — e a edição volta a ser aceita | **AC-4.2.3** |

### O mecanismo, fechado

A fixture crava um **instante absoluto de relógio de parede**
(`assinatura-trava-da-corrida.test.ts:139`):

```ts
signedAt: new Date("2026-08-29T11:50:00.000Z"),
```

`prontuarioLock` compara com `new Date()` e `EDIT_WINDOW_MS =
PRONTUARIO_EDIT_WINDOW_MIN * 60_000` = **30 min**. A janela fechou às
**12:20:00Z**; medido agora: **15:25Z** — **3h05 depois**. A frase da falha só
nasce em `apps/web/lib/actions/prontuario.ts:265`, o ramo dos 30 minutos.

### Experimento controlado (E1) — o cuidado de não acusar o código

Trocando **só** a fixture por `new Date(Date.now() - 60_000)`:

```
 Test Files  1 passed (1)
      Tests  24 passed (24)          VITEST_EXIT=0
```

✅ **O código de produção está certo.** O defeito é da trava: ela **passa
apenas para quem rodar antes de 09:20 (hora local) de 29/08/2026** e **falha
para sempre depois disso**. É a família de *fixture escrita a partir da crença*
do `AGENTS.md`, na variante temporal (**B402**): o valor semeado envelhece e a
suíte deixa de discordar do que quer que o código faça.

🔎 **Corroboração independente**: a campanha do outro gate, na árvore
principal, aplicou **exatamente a mesma correção** (`signedAt: new
Date(Date.now() - 60_000)`) — outro agente esbarrou na mesma bomba e teve de
neutralizá-la para conseguir medir.

**Consequências:**
1. `pnpm --filter web test` sai **exit 1** — e o CI roda os testes de web em PR
   e push (`docs/CI-CD.md`).
2. **AC-4.2.2 e AC-4.2.3 têm caso taggeado VERMELHO** → não podem ser dados
   como provados.
3. ☠️ **A âncora anti-vácuo do arquivo morreu junto.** O próprio docblock dela
   diz que sem ela *"todo caso de recusa passaria por VÁCUO"*. Hoje o arquivo
   roda **sem âncora viva**.

> ✅ Uma ressalva justa: a metade da RECUSA de AC-4.2.2 continua verde **e
> discrimina** — a sabotagem E3 a mata com
> `expected 'a janela de edição encerrou…' to contain 'assinad'`.

---

## 3. As sabotagens — 13 aplicadas, 13 mataram o alvo

Todas no worktree isolado, restauradas com `git status` vazio e **sha256
conferido**. Classificação **asserção × explosão** separada, como o
`AGENTS.md` exige.

| # | Mutação | Vermelhos | Classe |
|---|---|---|---|
| E1 | fixture com instante absoluto → relativo | 5 → **0** (prova o §2) | — |
| E2 | apaga o `break` de `!loteSegueApos` | **28**: AC-4.3.7 ×20, 4.3.8 ×5, 4.3.2, 4.3.11, 4.3.3 | asserção (0 explosão) |
| E2b | rejeição da promessa deixa de abortar (D76) | **5**: AC-4.3.7 | asserção |
| E3 | tira `signingStartedAt` de `CLINICAL_ACCESS_METADATA_ONLY` | **+2**: AC-4.2.2, AC-4.2.4 | asserção |
| E4 | resumo passa a vir de contador do cliente | **2**: AC-4.3.3 | asserção |
| E5 | **apaga** a checagem de franquia | **3**: AC-4.3.10 ×2, AC-4.3.1 | asserção |
| E6 | corrompe o `contentHash` auditado nos DOIS caminhos | **2**: AC-4.2.6 | asserção |
| E7 | retomada deixa de pular a assinatura | **6**: AC-4.1.2, 4.1.4, 4.2.7, 4.2.9 + 2 sem tag | asserção |
| E8 | apaga a trava do segundo acionamento | **1**: AC-4.3.1 (`got 8`) | asserção |
| E9 | apaga o aviso de saída | **1**: AC-4.3.4 | asserção |
| E10 | quebra a associação `htmlFor` do rótulo | **2**: AC-4.3.5 | query (`getByRole`) |
| E11 | sobe o documento de novo sempre | **1**: AC-4.1.3 | asserção |
| E12 | envelope passa a carregar `error.message` cru | **1**: AC-4.1.6 | asserção |
| E13 | `loteSegueApos` → sempre `false` | **5**: AC-4.3.9 | asserção |

### Onde a grade do lote é honesta — e onde ela é cega **por construção**

A grade da 4.3 monta o produto cartesiano que a `nota_de_dominio_do_lote` cobra:
**7 classes × 8 pontos {posição × quantidade}**. Pontos:
`(1,2) (2,2) (1,3) (2,3) (3,3) (1,4) (2,4) (4,4)`.

⚠️ Nos **3 pontos em que `posição === quantidade`** o caso **não consegue**
detectar um lote que não aborta — parar no último item e seguir até o último
item produzem a **mesma contagem**. Medido: E2 matou **5 de 8** pontos por
classe, nunca 8. Não é defeito (esses pontos cobrem a posição "último"), mas
**quem contar "40 casos de AC-4.3.7" está contando 15 que não discriminam**.

### E13 — a medição que quase virou 🔴 falso

Na **primeira** tentativa, `loteSegueApos → false` deixou a suíte **74/74
VERDE**, e eu estava a um passo de reportar *"AC-4.3.9 não é provado"*. **A
mutação era inerte**: `@repo/core` resolvia para a árvore principal (§0).
Corrigido o instrumento, a mesma mutação mata **5 casos de AC-4.3.9**.

> ☠️ **Confira o INSTRUMENTO antes de acusar o código** — a regra dominante
> deste repositório, e ela pegou a mim, num gate cujo trabalho é justamente
> esse. Registro aqui para a próxima sessão não repetir: **worktree com
> `node_modules` junçado NÃO isola `@repo/*`**.

---

## 4. Criterion por criterion

Legenda: 🟢 provado com execução · 🟡 provado só em parte (cláusula sem
cobertura) · 🔴 caso taggeado vermelho · ⏸️ `:manual`.

### Feature 4.1 — `SignatureAttempt` (6)

| # | Veredito | Evidência |
|---|---|---|
| AC-4.1.1 | 🟢 | `RUN_DB_TESTS=1` → 10/10, exit 0. RLS `relrowsecurity` **e** `relforcerowsecurity` = `t`; policy `tenant_isolation` com `polcmd = '*'` (ALL, não só SELECT); `signingStartedAt` existe e é `is_nullable = YES`. `prisma migrate status` → *"Database schema is up to date"*, exit 0. ⚠️ **A metade do ROLLBACK do criterion NÃO foi executada** — ver §5. |
| AC-4.1.2 | 🟢 | 2 casos + âncora (`{subir:1, assinar:1, baixar:1}`). E7 mata: `assinar expected 1 to be +0`. Assere na **contagem do port**, não no retorno. |
| AC-4.1.3 | 🟢 | 2 casos; o 2º confere que o hash usado é o **guardado** (`vistos == ["dh_1"]`). E11 mata: `subir expected 1 to be +0`. |
| AC-4.1.4 | 🟢 | Domínio varrido nos **4 `targetKind`** nos DOIS arquivos. No banco: `upsert` ×3 → count 1, e `create` duplicado → **`P2002`**, que prova que a garantia é do **índice**, não do nosso `upsert`. E7 mata. |
| AC-4.1.5 | 🟢 | 4 casos com **âncora que EXIGE conteúdo** (`daClinicaA.length === ALVOS.length`) — a regra do "RLS não dá 403, dá zero". Duas portas + escrita cross-tenant barrada por **SQLSTATE `42501`** (não pela classe do erro do Prisma). A cláusula da FK composta é **sem objeto**: o model é polimórfico e **não tem FK** (schema conferido). |
| AC-4.1.6 | 🟢 | Varredura sobre **todo** o `CERTILLION_STATUS` (âncora: `>= 17` códigos + `exercitados === CODIGOS.length`), com o **adapter real** contra `fetch` dublê — não fixture de erro escrita à mão. Chaves comparadas **inteiras** (chave extra reprova). E12 mata pelo ramo do erro cru: `not to contain 'CERTILLION_CLIENT_SECRET'`. |

### Feature 4.2 — as actions (9)

| # | Veredito | Evidência |
|---|---|---|
| AC-4.2.1 | ⏸️ | `:manual`, travado pela **D78** (certificado de teste em voo). Não executável. |
| AC-4.2.2 | 🔴 | **Caso taggeado VERMELHO no HEAD** (§2). A metade da recusa passa e E3 prova que discrimina; a metade da liberação está vermelha. |
| AC-4.2.3 | 🔴 | **3 de 6 casos taggeados VERMELHOS no HEAD** (§2). Os 3 que leem a **coluna** (`signingStartedAt` volta a nulo nas 3 classes de falha) passam — a letra do criterion. Os 3 que provam pela **action** estão vermelhos. |
| AC-4.2.4 | 🟡 | Os 2 casos passam e E3 mata um deles (`o estouro do teto não foi registrado`). ⚠️ **Mas a cláusula *"assinatura que trava e não volta expira por `SIGNATURE_TIMEOUT_MS`"* não tem teste nenhum**: `SignatureDeadlineError`/`comDeadline` têm **zero ocorrências** em toda a suíte (medido por grep). O que está provado é o **roubo do carimbo vencido**, não a corrida do `Promise.race`. |
| AC-4.2.5 | 🟢 | `node scripts/check-clinical-access.mjs` → *"nenhuma leitura fora de lib/clinical-access.ts"*, exit 0; `npx eslint --max-warnings 0` → **exit 0, saída vazia**. Rodado na árvore isolada (a principal tinha arquivo de outro gate). |
| AC-4.2.6 | 🟢 | Hash comparado com SHA-256 calculado **na bancada** (fonte independente) e `not.toBe(entry.contentHash)` — a crença errada explicitamente excluída. **Os dois caminhos** (`signProntuario` e `signDocument`). E6 mata os dois. |
| AC-4.2.7 | 🟢 | 1 caso: download falha → 2ª volta sucede, `cobranças === 1` e `baixar === 2` (a 2ª volta fez trabalho, não passou reto). E7 mata: `expected 2 to be 1`. |
| AC-4.2.8 | 🟢 | Frase comparada com a **constante** `mensagemSemCreditoNoPsc` do `@repo/contracts`, não com literal digitado; `not.toContain("suporte da zyma")`. Alerta medido no **canal** (`log.assinatura`), sem nome de paciente e com o PSC. **Âncora**: sem o 212, zero alertas. Erro construído a partir do `nucleo` da própria bancada (o furo do `vi.resetModules()` + `instanceof`, declarado). |
| AC-4.2.9 | 🟡 | 20 passam / a 21ª é recusada **sem cobrar** (`cobranças === 20`), com conteúdo diferente por volta — senão a idempotência da 4.1 faria o caso medir 1 onde espera 20. Lote de 4 = **12 idas / 4 atos**, e a retentativa cabe. ⚠️ **A cláusula *"expirada a janela, a seguinte passa"* não tem teste em lugar nenhum** — medido: **zero** ocorrências de `windowMs` em teste de `apps/web`, e não existe teste de `lib/rate-limit.ts`. |

### Feature 4.3 — o lote (13)

| # | Veredito | Evidência |
|---|---|---|
| AC-4.3.1 | 🟢 | Dois cliques **no mesmo tick** (antes de qualquer re-render) → 4 assinaturas e `franquiaPara == [4]`. Afirma sobre o **EFEITO**, nunca sobre `disabled` — como o criterion manda. E8 mata: `to have a length of 4 but got 8`. |
| AC-4.3.2 | 🟢 | Após abortar no 2º: 3 checkboxes seguem marcados. E2 mata. |
| AC-4.3.3 | 🟡 | O caso que **separa as duas fontes** existe e é decisivo: servidor diz 3, actions responderam `ok` 4 vezes, a tela escreve **"3 de 4"**. E4 mata com `expected '4 de 4 assinados' to contain '3 de 4'`. ⚠️ **Mas o lado SERVIDOR não tem teste nenhum**: `lerResumoDoLote` — quem de fato lê `SignatureAttempt` — é **sempre dublê**. O mapeamento `BAIXADA → assinados` / `ASSINADA → falharam` / ausente → `naoTentados` **nunca foi exercitado**. Ver §5. |
| AC-4.3.4 | 🟢 | Lote **preso no 2º item** (sem prender, o evento cairia sobre o painel em repouso e passaria por vácuo), com **âncora** de que o lote está mesmo no meio. Metade oposta: terminado, o aviso **não** dispara mais. E9 mata. Furo do `beforeunload` em jsdom declarado. |
| AC-4.3.5 | 🟡 | Rótulo associado (`getByRole("checkbox", { name })`), clique no rótulo alterna, e nenhum `tabindex` positivo. E10 mata as 2 primeiras. ⚠️ **Nenhum evento de TECLADO é disparado** — nem Espaço no checkbox, nem Enter/Espaço no botão do lote. O criterion diz *"marcar, desmarcar e **disparar o lote**"*. O que está provado é a **estrutura** que torna o teclado possível. |
| AC-4.3.6 | 🟢 | Âncora sem falha: 4 assinaturas **na ordem exibida**, prontuário primeiro; e a tela escreve "4 de 4". |
| AC-4.3.7 | 🟢 | 5 classes × 8 pontos. Além da contagem, assere o **PREFIXO** da ordem (um lote que pulasse o item que falhou teria a mesma contagem). E2 mata 20; E2b mata 5. ⚠️ 15 dos 40 casos não discriminam (ver §3). |
| AC-4.3.8 | 🟢 | 8 casos; E2 mata 5. |
| AC-4.3.9 | 🟢 | 8 casos; **E13 mata 5** — depois de corrigido o instrumento (§3). |
| AC-4.3.10 | 🟢 | Ordem (`chamadas[0] === "franquia"`) **e** pelo lote inteiro (`[4]`), **e** a metade que prova que a resposta é LIDA (franquia recusada → zero assinaturas). E5 mata as duas. |
| AC-4.3.11 | 🟢 | 2ª rodada não reenvia o assinado e **recomeça pelo que falhou**. E2 mata. |
| AC-4.3.12 | 🟢 | As duas direções: com 1 pendente não há botão (com âncora de que o painel montou), com 2 há. |
| AC-4.3.13 | ⏸️ | `:manual` — 375px + acessibilidade em navegador real. |

**Placar: 20 🟢 · 2 🔴 · 4 🟡 · 2 ⏸️ = 28.**

---

## 5. O que precisa ser feito (por ordem de custo de ignorar)

1. 🔴 **Consertar a bomba-relógio** (`assinatura-trava-da-corrida.test.ts:139`):
   `signedAt` **relativo** (`new Date(Date.now() - 60_000)`), nunca instante
   absoluto. Sem isso o sprint não fecha e o CI fica vermelho. Uma linha.
2. 🟡 **`lerResumoDoLote` sem teste** (AC-4.3.3). É a *regra permanente do
   dublê*: o painel prova que **lê** o servidor; nada prova que o servidor lê
   `SignatureAttempt` direito. O mapeamento dos três baldes decide a frase que
   faz o médico **assinar de novo** (repetir CRIA cobrança) ou **entregar
   receita que não saiu**. Pede caso contra o banco, ao lado do
   `signature-attempt.rls.test.ts`.
3. 🟡 **O deadline nunca foi exercitado** (AC-4.2.4). `comDeadline` +
   `SignatureDeadlineError` — o caminho em que **não se sabe se cobrou** — tem
   zero testes. Dá-se com timer falso; não precisa dos 120 s.
4. 🟡 **A janela do rate limit nunca desliza** (AC-4.2.9). Falta *"expirada a
   janela, a seguinte passa"*. Sem ele, um `windowMs` que nunca expirasse
   deixaria o médico travado por 5 min e a suíte verde.
5. 🟡 **AC-4.3.5 sem teclado de verdade**. Ou dispara `keyDown` de Espaço/Enter,
   ou o criterion se declara coberto **só** pelo AC-4.3.13 (`:manual`) — hoje
   ele promete mais do que executa.
6. 🔵 **AC-4.1.1 pela metade**: o `migrate deploy` + **rollback** (colunas
   antes → depois → antes) **não foi executado**. Razão declarada: derrubar
   colunas no banco de dev **compartilhado** enquanto outros dois gates rodam é
   risco que este gate não deve tomar sozinho, e o `AGENTS.md` manda tratar toda
   operação de banco como arriscada. O estado **atual** está provado
   (`migrate status` limpo + as 3 asserções de schema).
7. 🔵 **Higiene**: apagar `AppData/` da raiz do repo (§0) e decidir o destino
   dos worktrees `gate-feat-s2-r4`, `gate-r4b`, `gate3-r2` (órfãos) e
   `gate4-features` (meu — **deixado de pé de propósito**, com o
   `apps/web/node_modules` já isolado, para quem quiser refazer as medições).

---

## 6. Fora da SPEC — o que descobri e a SPEC não previa

- ⚠️ **A grade tem 3 pontos cegos por construção** (`posição === quantidade`).
  A `nota_de_dominio_do_lote` cobra a grade e ela foi entregue, mas **contar
  casos não é contar discriminação**. Vale escrever isso na nota, senão a
  próxima leitura conta 40 e acredita em 40.
- ⚠️ **Worktree com `node_modules` junçado não isola `@repo/*`** (§0/§3). Custou
  um 🔴 falso a um passo de ser publicado. É candidato a linha nova no bloco
  **Não repetir** do `AGENTS.md` — a regra dos gates em árvore isolada existe,
  mas **não diz que a junção vaza**.
- ⚠️ **Fixture com instante absoluto de relógio de parede** é uma variante nova
  da família *fixture que concorda com o defeito*: ela não concorda com o
  defeito, ela **caduca**. O sintoma (suíte que era verde e passa a vermelha
  sem ninguém tocar em nada) é caro de diagnosticar.

---

## 7. Reprodução

```bash
# árvore isolada em 31181c2, com @repo/* apontando para ela mesma
cd .claude/worktrees/gate4-features/apps/web

npx vitest run test/assinatura-lote.test.tsx \
               test/assinatura-trava-da-corrida.test.ts \
               lib/actions/__tests__/signature-idempotencia.test.ts
#   Tests  5 failed | 109 passed (114)      exit 1

npx vitest run                       #  5 failed | 2005 passed | 65 skipped (2075)  exit 1
node ../../scripts/check-clinical-access.mjs && npx eslint --max-warnings 0   # exit 0

cd ../../../../..   # raiz
cd packages/db && RUN_DB_TESTS=1 npx vitest run test/signature-attempt.rls.test.ts
#   Tests  10 passed (10)                   exit 0    [papel zyma_app]
```

**Árvore ao fim (worktree)**: `git status` vazio, `HEAD 31181c2`, sha256 de
todos os 7 arquivos tocados igual ao de antes das sabotagens.
**Árvore principal**: modificada por outro gate — **nenhuma linha minha**.
