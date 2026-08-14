# Gate `verificar-seguranca:piso` — Sprint 12 (Custos variáveis configuráveis)

- **Data**: 2026-08-14
- **Auditor**: `security-auditor` (skill `verificar-seguranca`, modo auditar)
- **Escopo**: a superfície NOVA do sprint 12 — duas tabelas
  (`CompanyCostRule`/`CompanyCostTier`, migration `20260814020000_company_cost_rule`),
  a action de escrita `salvarCustoAction` e a de leitura `getPainelDeCustos`, a
  tela `/financeiro/custos`, a ação de trilha `finance.cost_rule_set`, e a
  mudança em `getEstimatedApiCost` + `readDashboardMetrics`, que passaram a ler
  o custo do banco em vez da env
- **Árvore**: branch `dev`, commit `3d1e41ccb66377ebeaac240da479f59f6ae37c0d`
- **Relatório anterior desta área**: `docs/gates/9-verificar-seguranca-rerun-2.md`
  (🟢, três 🔵 — B210, B211, B212)
- **Banco**: **nenhuma escrita, nenhuma migration, nenhuma DDL.** Todas as
  sondas foram somente-leitura sobre o catálogo (`pg_class`, `pg_indexes`,
  `pg_constraint`, `pg_enum`, `has_table_privilege`, `information_schema`) e
  duas contagens (`CompanyCostRule`, `AdminAuditLog`)
- **Veredito**: 🔴 **REPROVA** — **um 🔴, dois 🟡, quatro 🔵** (B240 a B246)

---

## 0. Enquadramento, e o aviso que condiciona a leitura de tudo

### 0.1 A porta de escalação continua fechada — o piso é piso

O sprint abre uma escrita de catálogo comercial e mexe no número que decide
dinheiro, mas não abre nenhuma das quatro portas que a `gates_razao` usa para
escalar o piso para full: não há controle de acesso novo (a tela usa o mesmo
`requireAdminContext()` + 2FA), não entra dado de pagamento de terceiro, não
entra PHI, e não há credencial nova. `package.json` intocado.

### 0.2 ⚠️ A árvore estava sendo MUTADA durante esta auditoria — TERCEIRA ocorrência

Registro isto primeiro, como manda o B212. Durante a auditoria, duas leituras
de `git status` seguidas devolveram coisas diferentes:

```
git status --porcelain --untracked-files=no
  → M apps/admin/lib/actions/costs.ts          (mutação: Math.max(consultasDeIa,1) → consultasDeIa)
  → (minutos depois) M .../custos/_components/editor-de-faixas.tsx
```

É uma campanha de mutação de outro gate caminhando **pelos arquivos exatos que
este gate audita**, no checkout compartilhado. É a mesma coisa do **B212**
(mutação contaminou a LEITURA de um gate) e do **B213** (reescrita contaminou a
EXECUÇÃO de outro) — agora pela terceira vez, e as duas linhas anteriores já
estão abertas com a mesma correção proposta.

**O que fiz por causa disso**, e o que o leitor deste relatório pode conferir:

- Cada arquivo citado aqui foi **conferido contra o blob do commit**
  (`git show 3d1e41c:<path> | diff`, normalizando CRLF). Os oito arquivos do
  escopo bateram — nenhuma citação deste relatório vem do working tree.
- As sondas de comportamento rodaram sobre
  `packages/contracts/src/company-cost.ts`, também conferido idêntico ao commit.
- ⚠️ **As suítes NÃO são usadas como prova neste relatório.** Elas correram
  verdes (872 no admin, 410 no contracts) mas **dentro da janela da campanha**,
  e uma suíte verde sobre árvore mutada não prova nada. Os achados abaixo vêm de
  leitura de código e de execução das minhas próprias sondas, nunca da suíte.

### 0.3 Um limite honesto desta rodada: `zyma_admin` não existe em dev

```
current_user = neondb_owner | tem_zyma_admin = false | tem_zyma_app = true
```

O papel `zyma_admin` **só existe em produção** (D5/D6, `AGENTS.md`). Portanto o
GRANT `SELECT, INSERT` sem `UPDATE`/`DELETE` **não é verificável por sonda em
dev** — só por leitura de `grant-admin-write.sql`, que é aplicado à mão. Em dev
o painel conecta como `neondb_owner`, que tem `arwdDxtm` nas duas tabelas: a
parede do GRANT **não existe na máquina de ninguém hoje**. Isso não é achado
novo (é a condição de produção registrada desde o sprint 3), mas muda como se
deve ler a §1: em dev, o que impede a reescrita do passado é a **ausência de
código**, e só.

---

## 1. A garantia de que o passado não se reescreve

O dono pediu para conferir as duas pernas e procurar um terceiro caminho.

### 1.1 ✅ Perna 1 — a ausência de `UPDATE`/`DELETE` no GRANT

`packages/db/prisma/sql/grant-admin-write.sql:283-284`, conferido no blob:

```sql
GRANT SELECT, INSERT ON "CompanyCostRule" TO zyma_admin;
GRANT SELECT, INSERT ON "CompanyCostTier" TO zyma_admin;
```

Sem `UPDATE`, sem `DELETE`. Não verificável por sonda em dev (§0.3).

### 1.2 ✅ Perna 2 — a busca por `validFrom <= periodo`

Duas implementações, as duas conferidas:

- `regraVigenteEm` (`company-cost.ts:198-206`): `filter(r => r.validFrom <= periodo)`
  + `sort` desc + primeiro.
- `custoDeConsultaNoPeriodo` (`business-data-access.ts:3313-3327`):
  `where: { key: "IA_POR_CONSULTA", validFrom: { lte: periodo } }`, `orderBy desc`,
  `take: 1`.

Executado, com o estado real do banco de dev (uma regra `IA_POR_CONSULTA` em
`2026-08`):

```
periodo 2026-05 -> NENHUMA (cai na env)   periodo 2026-08 -> regra 2026-08
periodo 2026-06 -> regra 2026-06          periodo 2026-12 -> regra 2026-10
```

O `<=` está certo, e o `take: 1` com `orderBy desc` é a mesma semântica.

### 1.3 ✅ Nenhum caminho de UPDATE, DELETE ou UPSERT existe no repositório

Varredura do repo inteiro (`apps` + `packages`, `.ts/.tsx/.mts/.mjs/.sql/.prisma`)
por qualquer escrita nas duas tabelas:

```
apps/admin/lib/business-data-access.ts:3410:  const regra = await tx.companyCostRule.create({
apps/admin/lib/business-data-access.ts:3419:  await tx.companyCostTier.createMany({
```

**Dois hits, os dois dentro da mesma `$transaction` de `salvarRegraDeCusto`.**
Nenhum `update`, `updateMany`, `delete`, `deleteMany`, `upsert`, `$executeRaw`
ou `TRUNCATE`. O `seed.ts` não conhece as tabelas. Não há script em
`packages/db/scripts` que as toque além do guard report-only.

### 1.4 🟡 **MAS O PASSADO SE REESCREVE — por INSERT retroativo** (B242)

As duas pernas que o dono nomeou fecham `UPDATE` e `DELETE`. **Elas não fecham
o `INSERT` com `validFrom` no passado**, e ele produz o mesmo estrago.

Nada põe piso em `validFrom`: o `PeriodoDeVigenciaSchema` exige apenas
`AAAA-MM`, mês 01–12 e ano `>= 2000` (`company-cost.ts:161-168`) —
**não existe comparação com o mês corrente**, nem no schema, nem na action, nem
na camada de dados. E a tela não ajuda: o campo é
`<Input type="month">` **sem atributo `min`** (`custo-dialog.tsx:173-180`).

Executado sobre o estado real do banco de dev (regra `IA_POR_CONSULTA` em
`2026-08`, 85 ¢), simulando **uma segunda INSERT com `validFrom: "2026-01"`,
200 ¢** — sem UPDATE e sem DELETE, exatamente o que o GRANT permite:

```
periodo  | ANTES da insert retroativa   | DEPOIS
2026-02  | sem regra → env (85c)        | regra 2026-01 → 200c   <<< MUDOU
2026-05  | sem regra → env (85c)        | regra 2026-01 → 200c   <<< MUDOU
2026-07  | sem regra → env (85c)        | regra 2026-01 → 200c   <<< MUDOU
2026-08  | regra 2026-08 → 85c          | regra 2026-08 → 85c
```

E o caso geral é pior que o demonstrado: com regras em `2026-03` e `2026-08`,
uma INSERT em `2026-05` reescreve maio, junho e julho — **meses que já tinham
regra própria**. A janela reescrita vai do `validFrom` inserido até a próxima
regra existente.

O índice único `(key, validFrom)` só barra o mês que **já tem** regra; ele não
é uma trava de retroatividade.

**E o conserto é caro depois de acontecer**: sem `DELETE`, a linha retroativa
errada **não pode ser removida**. O remédio é inserir uma regra por mês afetado
para sombreá-la, e o histórico da tela passa a exibir o erro para sempre.

Isto contradiz literalmente o que quatro docblocks deste sprint afirmam
("meses fechados ficam fechados", "a de agosto fica como está, para sempre",
"a garantia é do GRANT, não da boa vontade deste arquivo"). **Pode ser
deliberado** — na primeira configuração é legítimo querer retroagir para os
meses já passados —, mas não está registrado em lugar nenhum como decisão, e o
texto do código diz o oposto. Por isso vai como 🟡 **com decisão do dono**, não
como conserto óbvio.

### 1.5 🔵 A parede do GRANT é por TABELA, e a regra tem filha (B243)

`zyma_admin` tem `INSERT` em `CompanyCostTier` **sem restrição de `ruleId`**.
Um `INSERT` de faixa apontando para uma regra antiga muda o significado de um
mês fechado sem tocar em `CompanyCostRule` — sem `UPDATE`, sem `DELETE`. O
único freio de banco é o único `(ruleId, minQty)`, que só impede repetir o
mesmo ponto de partida.

**Não há caminho de código hoje**: `salvarRegraDeCusto` sempre cria a regra
antes e usa `regra.id`. É 🔵 e de defesa em profundidade — mas a frase do
docblock de `costs.ts:47-48` ("A garantia é do GRANT") afirma mais do que o
GRANT entrega, e é ela que alguém vai citar ao escrever a próxima action.

---

## 2. O índice único e o `P2002`

### 2.1 ✅ O índice existe no banco de dev — conferido no catálogo

```
CompanyCostRule_key_validFrom_key  UNIQUE btree (key, "validFrom")
CompanyCostRule_key_validFrom_idx         btree (key, "validFrom")
CompanyCostTier_ruleId_minQty_key  UNIQUE btree ("ruleId", "minQty")
CompanyCostTier_ruleId_fkey        FOREIGN KEY ("ruleId") → CompanyCostRule(id) ON DELETE CASCADE
migration 20260814020000_company_cost_rule | finished_at 2026-08-14T15:07:18Z | rolled_back_at null
RLS: relrowsecurity=false, relforcerowsecurity=false (catálogo global, sem tenant — correto)
enum CompanyCostKey: IA_POR_CONSULTA, ASSINATURA_DIGITAL
```

### 2.2 ✅ O `P2002` vira conflito de negócio, e não vaza erro do Prisma

`business-data-access.ts:3438-3446` captura
`Prisma.PrismaClientKnownRequestError` com `code === "P2002"` e lança
`RegraDeCustoJaExisteError`; `costs.ts:102-109` traduz em
`{ code: "conflict", error: "Já existe uma regra deste custo valendo a partir
desse mês. Para corrigir, crie uma regra a partir do mês seguinte." }`. Nada do
Prisma (nome do índice, `meta.target`, stack) chega à tela.

**A pergunta que faltava**: o `catch` mapeia **qualquer** `P2002` para "já
existe regra deste mês" — e a transação tem um segundo índice único
(`CompanyCostTier(ruleId, minQty)`). Um payload com `minQty` repetido produziria
a mensagem errada. **Não é alcançável**: as faixas validadas são uma partição
estrita da reta, então os `minQty` são únicos por construção. Provado por
execução, nas duas formas de duplicata:

```
RECUSADO | DUPLICATA de minQty exata   → "faixas se sobrepõem em 1: o mesmo volume teria dois preços"
RECUSADO | DUPLICATA idêntica x2       → "só a última faixa pode ser aberta"
```

Registro sem abrir achado: o `catch` continua largo demais para o que promete —
se um dia entrar outro índice único na transação, a mensagem mente.

---

## 3. Payload fora da tela — 62 entradas hostis, executadas

`salvarCustoAction` é `"use server"`, logo endpoint HTTP alcançável com corpo
arbitrário por quem tiver sessão de `AdminUser` com 2FA. Bateria executada
contra o `SalvarCustoSchema` real (`zod@4`), não lida:

```
── FAIXAS ──
ACEITO   | uma faixa aberta · três contíguas · fora de ordem (o sort resolve) · 12 faixas (no teto)
RECUSADO | BURACO entre 100 e 200        → "buraco entre 100 e 200: volume nesse intervalo fica sem preço"
RECUSADO | SOBREPOSIÇÃO                  → "faixas se sobrepõem em 50: o mesmo volume teria dois preços"
RECUSADO | ÚLTIMA FECHADA                → "a última faixa precisa ser aberta (sem máximo)…"
RECUSADO | não começa em 1 · duas abertas · duplicata de minQty (as duas formas)
RECUSADO | faixa que termina antes de começar
RECUSADO | minQty NEGATIVO · ZERO · decimal · MAX_SAFE_INTEGER
RECUSADO | preço ZERO · NEGATIVO · decimal · NaN · Infinity · string "33"
RECUSADO | preço 1 bilhão · teto+1       → "preço acima do teto — confira se não sobrou um zero"
ACEITO   | preço no teto (10.000.000 ¢ = R$ 100.000)
RECUSADO | 13 faixas · 10.000 faixas     → "doze faixas já é mais tabela do que qualquer PSC pratica"
RECUSADO | faixas = [] · null · {} · string

── PERÍODO ──
RECUSADO | 2026-13 · 2026-00             → "mês inválido — use 01 a 12"
RECUSADO | 0050-03 · 0000-01 · 1999-12   → "ano inválido — use um ano a partir de 2000"
RECUSADO | 2026-9 · 26-09 · 2026-09-01 · "2026-09\n" · " 2026-09" · "2026-09 " · dígitos árabes
ACEITO   | 2000-01 · 2026-09 · 9999-12   ← ⚠️ sem teto superior, ver B242

── KEY ──
RECUSADO | INVENTADA · __proto__ · constructor · minúsculo · com espaço · 1 · null · array

── PROTO / MASS-ASSIGNMENT ──
mass-assignment aceito: true | chaves que sobreviveram: key,validFrom,faixas,note
Object.prototype poluído? NÃO
RECUSADO | note 281 chars   ACEITO | note 280 chars
RECUSADO | input = string crua · null · array
```

### 3.1 ✅ O `FaixasSchema` basta — inclusive nos três casos que o dono nomeou

Buraco, sobreposição e última fechada são recusados **com a mensagem de negócio
certa**, e o `superRefine` ordena antes de comparar, então payload fora de ordem
não engana. A saída antecipada para `faixas.length === 0` (linha 105) está lá e
funciona: lista vazia devolve *"informe ao menos uma faixa"*, não um `TypeError`.

**10.000 faixas**: recusado pelo `.max(12)`, em **7 ms**. Sem DoS —
e o teto de escrita roda **antes** do `safeParse` (`costs.ts:65` antes de `:69`),
que é a lição do B143 mantida.

### 3.2 ✅ Mass-assignment fechado; `__proto__` inócuo

Enviei `id`, `createdByAdminId`, `createdAt` junto: o Zod descartou os três
(objeto strip por padrão) e `salvarRegraDeCusto` carimba
`createdByAdminId: ctx.adminUserId` da sessão. **O autor de uma regra não é
forjável pelo cliente.** `__proto__` como chave no JSON: aceito e inócuo
(`Object.prototype` intacto — `JSON.parse` não promove a chave).

### 3.3 🔵 O que o `FaixasSchema` NÃO tem: teto superior no `validFrom` (B242)

`9999-12` é aceito. Combinado com a ausência de `DELETE`, um erro de digitação
no ano (`2260-09`) cria uma linha permanente e irremovível no histórico. Está
dobrado no B242 porque é a mesma ausência de régua.

---

## 4. Tetos — coerentes com a régua do painel, mas um deles perdeu o motivo

| Action | Teto | Igual a | Veredito |
|---|---|---|---|
| `salvarCustoAction` | `ADMIN_COUPON_WRITE_LIMIT` (10 / 5 min) | `criarLancamento`, `estornar`, `repasse`, `criarCupom`, `suspender` | ✅ coerente |
| `getPainelDeCustos` | `ADMIN_COUPON_LIST_LIMIT` (120 / min) | `getPainelFinanceiro`, `listCoupons` | ✅ coerente |

Namespace próprio (`custos:<ação>:<adminUserId>`), distinto de `financeiro:`,
`cupom:`, `suporte:` e `suspensao:` — sem consumo cruzado de cota. Os dois tetos
rodam **antes** do parse.

⚠️ **Mas o motivo do teto de leitura não transferiu junto.** O docblock de
`finance.ts:314-324` justifica o teto de lista assim: *"Cada abertura grava
`finance.viewed` numa tabela APPEND-ONLY… trilha inflada é trilha que ninguém
lê"*. Em `getPainelDeCustos` **não há gravação nenhuma** (é o B240), então hoje
o teto protege só carga de banco. Quando o B240 for fechado, o motivo original
passa a valer — e o número já está certo.

---

## 5. Vazamento pelas mensagens do Zod

A action devolve `parsed.error.issues[0]?.message` para a tela, decisão
deliberada e coerente com o resto do Financeiro. Varri as 62 mensagens
produzidas pela bateria da §3:

- ✅ **Nenhum caminho de arquivo, nome de tabela, nome de coluna, nome de
  índice, SQL, stack ou `requestId`.**
- ✅ **Nenhum detalhe de banco** — o `P2002` nem chega aqui (§2.2), e o
  `catch` genérico devolve texto fixo com o erro real indo para `capturarFalha`.
- ✅ O `capturarFalha` de `salvarCustoAction` leva só `{ key, validFrom }`; o de
  `getPainelDeCustos`, só `{ periodo }`. Sem PII, sem PHI, sem credencial.
- 🔵 **Duas classes escapam do português e do vocabulário de negócio** (B246):
  os erros de TIPO do Zod chegam crus e em inglês —
  `"Invalid input: expected object, received string"`,
  `"Invalid input: expected int, received number"`, e
  `"Invalid option: expected one of \"IA_POR_CONSULTA\"|\"ASSINATURA_DIGITAL\""`,
  que ainda enumera os membros do enum. Não é vazamento com consequência (os
  dois rótulos já estão visíveis na tela), mas quebra a regra de idioma do
  `AGENTS.md` ("mensagem de erro em pt-BR") num caminho alcançável.

---

## 6. A mudança nas duas telas existentes

`getEstimatedApiCost` e `readDashboardMetrics` passaram a consultar o banco onde
antes só liam env.

### 6.1 ✅ Sem N+1, e com teto

- `custoDeConsultaNoPeriodo` usa `take: 1` sobre o índice
  `CompanyCostRule(key, validFrom)`, com `include` de faixas de **uma** regra.
  Leitura limitada por construção.
- **Início**: +2 consultas por render (período atual e anterior), em
  `Promise.all` — não sequencial.
- **Detalhe do cliente**: `page.tsx:51-52` chama `getEstimatedApiCost` duas
  vezes (atual e anterior), logo +2 consultas. É por PÁGINA, não por linha de
  lista: **não há N+1**. A lista de clientes não chama nenhuma das duas.
- A auditoria continua **antes** da leitura nos dois caminhos:
  `dashboard.viewed` em `business-data-access.ts:1236` e a de
  `readUsageForCostEstimate` — as consultas novas entram depois dela.

### 6.2 ✅ Sem dado a mais no payload

`CustoDeConsulta` é `{ centavos, daEnv }`. `RegraDeCustoNaTela` leva
`id, key, validFrom, note, createdAt, faixas` — **sem `createdByAdminId`**: o id
do admin que gravou fica no servidor e na trilha, não no payload da tela. Sem
PHI, sem `tenantId`, sem dado de cliente.

### 6.3 🔵 O `daEnv` é descartado nos dois call-sites que o commit criou (B244)

O docblock de `custoDeConsultaNoPeriodo` afirma: *"Quem exibe é obrigado a dizer
de onde veio (`daEnv`), porque número sem origem visível é indistinguível de
número configurado"*. Os dois consumidores criados no mesmo commit fazem o
contrário:

```ts
const { centavos: avgCostCentsPerConsult } = await custoDeConsultaNoPeriodo(period);  // clients.ts:329
avgCostCentsPerConsult: custoAtual.centavos,                                          // b-d-a.ts:1355
```

O flag existe e só a aba de custos o usa. Divergência doc↔código da classe do
B211 — e ela toca justamente a pergunta que originou o sprint ("0,85 de onde?"),
que continua sem resposta nas duas telas onde o dono a fez.

### 6.4 🔵 `readRegrasDeCusto` não tem teto (B245)

`findMany` **sem `take`**, com `include` de todas as faixas, e o resultado
inteiro (`historico`) vai para o payload da tela. O docblock justifica: *"o
volume é de dezenas de linhas por ano"*. Verdade hoje (2 regras, 2 faixas no
banco de dev) — mas a tabela é **append-only sem `DELETE`**, e o teto de escrita
permite 10 regras por 5 min por admin (~2.880/dia). É crescimento monotônico sem
piso de leitura. 🔵 porque exige admin autenticado e é autoinfligido.

---

## 7. 🔴 A tela nova serve dado financeiro da empresa SEM TRILHA NENHUMA (B240)

Este é o achado que reprova o gate.

`getPainelDeCustos` chama três leituras — `readRegrasDeCusto`,
`consumoDeIaNoPeriodo`, `gastoDeIaNoPeriodo` — e **nenhuma das três chama
`recordAdminAudit`**. A action também não. A página também não. O layout também
não. `requireAdminContext()` também não.

```
grep -n "recordAdminAudit" lib/actions/costs.ts app/(admin)/financeiro/custos/ -r
  → (vazio)
```

Abrir `/financeiro/custos` grava **zero** linhas em `AdminAuditLog`.

**Contra o que isso bate, literalmente:**

1. `AGENTS.md`, invariante 8: *"Auditoria do admin é fail-closed: sem
   `recordAdminAudit`, sem dado."* O preâmbulo da lista diz: *"Quebrar qualquer
   uma é bug 🔴, não escolha de implementação."*
2. `docs/specs/SEGURANCA-ADMIN.md`, sprint 3: *"Toda leitura de
   `business-data-access.ts` chama `recordAdminAudit` ANTES de devolver o dado;
   se a gravação falhar, o erro sobe e nada é servido (US4)."*
3. O docblock do próprio módulo (`business-data-access.ts:84-87`), regra 2:
   *"TODA leitura é auditada ANTES de devolver o dado (US4). Cada função chama
   `recordAdminAudit` no começo."*

**E não é o padrão da casa — é a primeira exceção.** O enum `AdminAuditAction`
tem uma ação de leitura para cada tela do painel:

```
organizations.listed · client.viewed · usage.viewed · entitlements.viewed ·
plans.viewed · dashboard.viewed · announcements.listed · support.queue_listed ·
support.ticket_viewed · coupons.viewed · coupons.reconciliation_viewed ·
client.timeline_viewed · finance.viewed
```

O sprint 12 acrescentou `finance.cost_rule_set` (**escrita**, e ela está certa —
ver §8) e **nenhuma ação de leitura**. `/financeiro/custos` é a única tela do
admin que devolve dado de negócio sem deixar rastro.

**Por que isso importa em linguagem de risco, e não de checklist**: esta tela
mostra a margem da empresa e o custo por consulta que alimenta o rateio entre os
sócios. O `SEGURANCA-ADMIN.md` registra que a trilha é *"a única mitigação que
existe hoje contra 'agir no escuro'"*, porque **não há papéis no painel** (B3,
diferido): qualquer admin com 2FA vê tudo. Retirar a trilha desta tela retira a
única mitigação que existia, exatamente onde o dado é margem.

**A SPEC não pediu isso** — o escopo do sprint 12 pede *"trilha de quem mudou e
quando"*, que é a de escrita e existe. O 🔴 vem da constituição, não da SPEC.
Por isso ele **admite decisão registrada do dono** em vez de conserto, mas não
admite silêncio.

**Conserto**: acrescentar `"finance.costs_viewed"` ao `AdminAuditAction`, ao
`CLASSE_DA_ACAO` (`"global"`) e um `await recordAdminAudit({ adminUserId,
action: "finance.costs_viewed", metadata: { periodo } })` no começo de
`getPainelDeCustos` — antes do `Promise.all`, fail-closed como as irmãs. Três
linhas, e o teto de leitura da §4 recupera o motivo.

---

## 8. 🟡 `getPainelDeCustos` não valida o período na borda — reintrodução do B174 (B241)

O dono pediu especificamente a checagem de reintrodução. Achei uma.

O B174 foi fechado na rerodada do sprint 9 com um segundo `.refine` no
`PeriodoSchema` (`>= 2000`) **e** com a prova de que
`intervaloDoPeriodo("0050-03")` continua devolvendo 1950 — a lição escrita no
comentário do próprio schema é *"é por isso que a validação tem de morar na
borda"*. A action irmã honra isso (`finance.ts:330`):

```ts
const parsed = PeriodoSchema.safeParse(rawPeriodo);
if (!parsed.success) return { ok: false, code: "validation", error: "Período inválido — use AAAA-MM." };
const { de, ate } = intervaloDoPeriodo(parsed.data);
```

`getPainelDeCustos` (`costs.ts:166-179`) **não tem esse par de linhas**:

```ts
export async function getPainelDeCustos(periodo: string) {
  const ctx = await requireAdminContext();
  if (!rateLimit(…)) return limiteEstourado();
  const { de, ate } = intervaloDoPeriodo(periodo);   // ← sem safeParse
```

A tela valida antes de chamar (`page.tsx:53-54`), mas o arquivo é `"use server"`:
**toda função exportada é endpoint HTTP**, e a anotação `: string` é apagada na
compilação. O que o endpoint aceita hoje, executado:

```
entrada     | PeriodoSchema | janela que getPainelDeCustos usaria
"0050-03"   | RECUSADO      | 1950-03-01 → 1950-04-01
"0000-01"   | RECUSADO      | 1900-01-01 → 1900-02-01
"2026-13"   | RECUSADO      | 2027-01-01 → 2027-02-01
"2026-99"   | RECUSADO      | 2034-03-01 → 2034-04-01
"abc" / ""  | RECUSADO      | THROW RangeError → 500 "Não foi possível ler os custos."
123 / null  | (não-string)  | THROW TypeError  → 500
```

**Impacto medido, e ele é pequeno**: sem escrita, sem vazamento, sem travessia
de tenant. `gastoDeIaNoPeriodo` varre uma janela sem linhas e devolve 0;
`consumoDeIaNoPeriodo` compara `period` com string literal e devolve 0;
`regraVigenteEm` cai no fallback da env. O desfecho é um painel plausível e
errado, ou um 500.

**É 🟡 pelo que é, não pelo que causa**: é a classe que o projeto já fechou e
pagou (B174), reaberta na action irmã, no mesmo sprint, com o comentário
explicativo a dois arquivos de distância — o padrão B42/B124/B172 que este gate
existe para pegar. Conserto: as duas linhas do `finance.ts`, copiadas.

---

## 9. Reintrodução — a tabela completa

| Garantia fechada antes | Estado em `3d1e41c` |
|---|---|
| **B143** — teto antes do parse | ✅ nas duas actions (`costs.ts:65` antes de `:69`; `:170` antes de `:175`) |
| **B174** — período validado na borda | ❌ **REABERTO** em `getPainelDeCustos` → **B241** |
| **B161** — reentrância por `if (isPending) return`, sem `disabled` no submit | ✅ `custo-dialog.tsx:100` |
| **B173 / G3** — trilha atômica com a mutação | ✅ `recordAdminAudit(…, tx)` dentro da `$transaction` — provado no banco: as duas regras de dev têm `finance.cost_rule_set` correspondente |
| **Invariante 8** — leitura auditada | ❌ **QUEBRADA** na tela nova → **B240** |
| **Mass-assignment fechado** | ✅ Zod descarta; `createdByAdminId` vem da sessão |
| **Muros de escrita do `zyma_app`** | ✅ `check-app-write-grants.mts` verde, **11/11**, com as duas tabelas novas em `sem acesso nenhum` |
| **G1 — `@repo/db` só no helper** | ✅ `check-admin-access.mjs` verde; as duas tabelas entraram no allowlist por revisão |
| **PlanPricing/Announcement (a armadilha do `ALTER DEFAULT PRIVILEGES`)** | ✅ o `REVOKE ALL` da migration funcionou — ver §10 |

---

## 10. As 10 áreas

| # | Área | Veredito |
|---|---|---|
| 1 | Autorização / IDOR | ✅ Sem controle de acesso novo; mesmo `requireAdminContext()` + 2FA, **fora** do try/catch nas duas actions. Sem `tenantId` a escopar (catálogo da empresa). A parede cross-app é o GRANT, **provada por execução** — ver abaixo |
| 2 | Secrets | ✅ Nenhum secret novo, nada em `NEXT_PUBLIC_`, nenhum `.env` tocado. Varredura do diff por `sk_live`/`rk_live`/`sk_test`/`npg_`/`SECRET`/`API_KEY`: zero |
| 3 | Validação / injeção | 🟡 O `FaixasSchema` aguenta a bateria de 62 entradas (§3) e o mass-assignment está fechado — **mas** `getPainelDeCustos` não valida o período (**B241**) e nada põe piso/teto no `validFrom` (**B242**). Sem SQL cru (guard verde); tudo parametrizado pelo Prisma |
| 4 | Auth / sessão | ➖ Herdada, sem mudança |
| 5 | XSS | ✅ Zero `dangerouslySetInnerHTML` / `innerHTML` / `eval` / `new Function` em todo o diff do sprint. `note` é texto livre renderizado como filho de JSX (escapado pelo React) — provei que `<script>alert(1)</script>` é aceito pelo schema e sai inerte na tela |
| 6 | Dependências | ➖ `package.json` intocado nos seis commits |
| 7 | Rate limiting | ✅ Os dois tetos coerentes com a régua do painel, namespace próprio, antes do parse. ⚠️ O motivo do teto de leitura só volta a valer quando o B240 fechar (§4) |
| 8 | Headers / CSP | ➖ Herdados, sem mudança |
| 9 | Upload / SSRF | ✅ Sem upload. Nenhuma saída de rede nova — o sprint não fala com o Stripe nem com nada externo |
| 10 | LGPD / exposição | ✅ **Sem PHI e sem dado pessoal.** Catálogo comercial global, sem `tenantId`; `check-admin-access.mjs` verde com as duas tabelas no allowlist de negócio. A trilha de `finance.cost_rule_set` leva `key`, `validFrom`, contagem e preços — dado de margem da empresa, nenhum id de clínica, nenhum nome. O payload da tela não leva `createdByAdminId`. ⚠️ O 🔴 do B240 é de **rastreabilidade**, não de exposição: ninguém a mais vê o dado, mas ninguém registra quem viu |

**A parede do `zyma_app`, provada no catálogo real (somente leitura):**

```
ACL CompanyCostRule → {neondb_owner=arwdDxtm/neondb_owner}
ACL CompanyCostTier → {neondb_owner=arwdDxtm/neondb_owner}
has_table_privilege('zyma_app', …) → SELECT=false INSERT=false UPDATE=false DELETE=false  (nas duas)

check-app-write-grants.mts:
  ✓ CompanyCostRule   sem acesso nenhum
  ✓ CompanyCostTier   sem acesso nenhum
  OK: nenhuma tabela de leitura está gravável por zyma_app.  (11/11)
```

O `REVOKE ALL` da migration **funcionou**: a oitava mordida do
`ALTER DEFAULT PRIVILEGES` foi prevista e fechada no mesmo arquivo que criou as
tabelas — pela primeira vez neste projeto sem precisar de migration corretiva
depois. Isso merece registro tanto quanto os achados.

---

## 11. Achados

| ID | Sev | Onde | O quê |
|---|---|---|---|
| **B240** | 🔴 | `apps/admin/lib/actions/costs.ts:166-232` | `/financeiro/custos` serve a margem da empresa **sem gravar uma linha de trilha**. Quebra a invariante 8 do `AGENTS.md`, a regra do sprint 3 do `SEGURANCA-ADMIN.md` e o docblock do próprio módulo. É a única tela do admin sem ação de leitura |
| **B241** | 🟡 | `apps/admin/lib/actions/costs.ts:175` | `getPainelDeCustos` não valida `periodo` na borda — **reintrodução da classe do B174** na action irmã, no mesmo sprint. `"0050-03"` produz janela de 1950; `"abc"` produz 500 |
| **B242** | 🟡 | `packages/contracts/src/company-cost.ts:161-168` · `custo-dialog.tsx:173-180` | O passado **se reescreve por INSERT retroativo**: nada põe piso em `validFrom`. Provado por execução. E sem `DELETE`, a linha errada é irremovível. Contradiz quatro docblocks — **precisa de decisão do dono**: é bug ou é deliberado? |
| **B243** | 🔵 | `packages/db/prisma/sql/grant-admin-write.sql:283-284` | O GRANT protege a linha da regra, não o significado dela: `INSERT` em `CompanyCostTier` é livre por `ruleId`. Sem caminho de código hoje; a frase "a garantia é do GRANT" promete mais do que o GRANT entrega |
| **B244** | 🔵 | `clients.ts:329` · `business-data-access.ts:1355` | O `daEnv` é descartado nos dois call-sites, e o docblock que o criou diz que exibir sem ele é proibido. A pergunta que originou o sprint continua sem resposta nas duas telas onde o dono a fez |
| **B245** | 🔵 | `business-data-access.ts:3330-3350` | `readRegrasDeCusto` sem `take`, sobre tabela append-only sem `DELETE`, com o histórico inteiro indo para o payload |
| **B246** | 🔵 | `costs.ts:80` | Erros de TIPO do Zod chegam à tela crus e em inglês (`"Invalid input: expected object, received string"`), contra a regra de idioma do `AGENTS.md`. Sem caminho, sem tabela, sem stack — não é vazamento com consequência |

---

## 12. Definition of done deste gate

- [x] 10 áreas percorridas, focadas na superfície nova do sprint 12
- [x] As duas pernas da garantia do passado conferidas — GRANT por leitura de
      SQL (§0.3 explica por que não por sonda) e `validFrom <= periodo` por
      execução — **e uma terceira perna que faltava, encontrada e provada**
- [x] Índice único conferido no catálogo real; tratamento do `P2002` conferido,
      inclusive o caso do segundo índice único da transação
- [x] 62 entradas hostis executadas contra o schema real
- [x] Tetos conferidos contra a régua do painel, com a ressalva do motivo
- [x] Mensagens de erro varridas por caminho/tabela/índice/stack
- [x] As duas telas mudadas analisadas por N+1, teto e payload
- [x] Reintrodução checada contra nove garantias anteriores — **uma reaberta**
- [x] Banco: só leitura. Nenhuma migration, nenhuma escrita, nenhuma DDL
- [x] Sondas temporárias apagadas; harness do projeto intocado
- [x] Nenhuma correção aplicada por este gate (reporta; não conserta)
- [x] Cada arquivo citado conferido contra o blob do commit (§0.2)
- [ ] **Ação do dono pendente** — ver §13

---

## 13. O que precisa de ação do dono

1. **B240 (🔴) bloqueia o `done` do sprint.** Ou o conserto de três linhas
   (§7), ou uma decisão `D*` registrada com data e dono dizendo que a tela de
   custos é a exceção à invariante 8 — e por quê. Risco quem aceita é o dono; eu
   documento.
2. **B242 (🟡) é uma pergunta de produto antes de ser um bug.** Regra de custo
   pode retroagir? Se **sim**, o piso é escrever isso na SPEC e corrigir os
   quatro docblocks que hoje afirmam o contrário. Se **não**, o piso é
   `validFrom >= mês corrente` no `SalvarCustoSchema` e `min` no campo de mês.
   Enquanto não decidir, a garantia central do sprint não vale como escrita.
3. **B241 (🟡) é conserto mecânico** — copiar duas linhas do `finance.ts`. Não
   precisa de decisão, precisa de PR.
4. **A migration `20260814020000_company_cost_rule` NÃO está em produção.**
   Como toda migration deste projeto, o caminho é manual
   (`pnpm --filter @repo/db migrate:prod <host>`). Sem ela, a tela nova falha na
   primeira leitura. E o `grant-admin-write.sql` precisa ser **reaplicado** em
   produção junto — as duas linhas novas do `zyma_admin` não chegam pela
   migration.
5. **B212/B213 aconteceram pela TERCEIRA vez, durante este gate** (§0.2), agora
   caminhando pelos arquivos deste sprint. As duas linhas já estão abertas com a
   correção certa (`git worktree` isolado). Pela minha régua, recorrência vira
   sistema: enquanto não for regra, o processo de gates está produzindo
   relatórios cuja confiabilidade depende de sorte de timing.

---

## 14. Resumo executivo (para o dono)

1. **O muro do banco está de pé, e desta vez nasceu certo.** O sistema das
   clínicas não tem acesso nenhum — nem de leitura — às tabelas que guardam
   quanto a Zyma paga por consulta. Confirmei no banco de verdade. É a primeira
   vez neste projeto que essa armadilha foi fechada na mesma migration que criou
   a tabela, em vez de por conserto depois.
2. **A tela nova mostra a margem da empresa e não registra quem olhou.** Todas
   as outras telas do painel registram. Como não existem papéis diferentes de
   admin, esse registro é a única coisa que hoje impede alguém de agir no
   escuro — e é justamente na tela do número que decide o rateio entre sócios
   que ele some. É o que reprova o gate, e o conserto são três linhas.
3. **"Mês fechado fica fechado" ainda não é verdade.** Você não consegue
   EDITAR nem APAGAR uma regra — isso está bem fechado, conferi. Mas dá para
   **inserir uma regra com data retroativa**, e ela muda os meses já fechados do
   mesmo jeito. Provei rodando. Preciso que você diga se retroagir é permitido
   (é útil na primeira configuração) ou proibido — hoje o código permite e a
   documentação promete o contrário.
4. **Tentei quebrar a tela por fora, com 62 payloads.** Faixa com buraco,
   faixas sobrepostas, preço zero, preço negativo, preço absurdo, dez mil
   faixas, mês 13, ano 50: **todos recusados**, com a mensagem certa e em 7
   milissegundos. E ninguém consegue se passar por outro admin ao gravar uma
   regra. Essa parte está sólida.
5. **Nenhum dado de paciente foi tocado, e nada aqui é atacável de fora** — todo
   o resto exige uma sessão de admin com 2FA. Sobraram quatro apontamentos
   menores, entre robustez e documentação.
