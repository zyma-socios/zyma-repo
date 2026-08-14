# Gate `verificar-seguranca:piso` — Sprint 9, **RERODADA 2** (D69 ligada)

- **Data**: 2026-08-14
- **Auditor**: `security-auditor` (skill `verificar-seguranca`, modo auditar)
- **Escopo**: (1) confirmar os dois 🔴 da rerodada anterior; (2) a **superfície
  NOVA** da **D69** — receita de contrato fechado fora do Stripe, lançável à
  mão em `CONTRATO_DIRETO`; a migration de enum; o `packages/ui/src/alert.tsx`
  compartilhado; e reintrodução (padrão B42/B124)
- **Árvore**: branch `dev`, commit `bd4bcb8f6bbddbbc787d63a0ca6272f42def7e8a`
- **Relatório anterior**: `docs/gates/9-verificar-seguranca-rerun.md` (🔴, por
  B172 e B173). O que ele já provou **não foi refeito** — ver §0.2
- **Banco**: **nenhuma escrita, nenhuma migration.** As duas sondas foram
  somente-leitura (`has_table_privilege`, `to_regclass`, `pg_enum`, `pg_class`)
- **Veredito**: 🟢 **APROVA** — **zero 🔴, zero 🟡, três 🔵** (B210, B211, B212).
  Os quatro achados da rerodada anterior (B172, B173, B174, B175) estão
  **fechados e retestados**

---

## 0. Enquadramento

### 0.1 A porta de escalação continua fechada

A D69 abre um **caminho de escrita de RECEITA que não existia**, mas não abre
nenhuma das quatro portas que a `gates_razao` usa para escalar o piso para full:
não há controle de acesso novo (a D68 manteve a aba visível a todo `AdminUser`),
não entra dado de pagamento de terceiro, não entra PHI, e não há credencial
nova. O piso continua sendo piso.

### 0.2 O que NÃO foi reauditado

Tudo o que as duas rodadas anteriores provaram e que o `bd4bcb8` não toca:
`requireAdminContext()` fora do try/catch nas cinco actions · o `stripeCustomerId`
morrendo na fronteira · a não-exposição da chave/`requestId`/stack na mensagem de
erro · os tetos e namespaces · a bateria de 42 entradas hostis em
`centavosDeTexto` · o índice único parcial de `externalRef`.

### 0.3 ⚠️ A árvore estava sendo MUTADA durante esta auditoria — e isso quase virou achado falso

Registro isto primeiro porque ele condiciona a leitura de todo o resto.

Ao ler `lancamento-dialog.tsx` pelo sistema de arquivos, a linha 200 veio assim:

```
kind: "CUSTO", // MUTACAO M5 — a natureza deixa de vir da categoria
```

Isso **reprovaria a D69 inteira**: com a natureza fixada em `CUSTO`, escolher
"Contrato fechado fora do Stripe" produziria `CUSTO + CONTRATO_DIRETO`, que o
primeiro `.refine` recusa — a receita de contrato direto seria inlançável.

**Não é o que está no commit.** Conferido por três caminhos independentes:

```
git status --porcelain --untracked-files=no   → (vazio: árvore limpa)
git diff bd4bcb8 --stat -- .                  → (vazio: idêntica ao commit)
git show bd4bcb8:…/lancamento-dialog.tsx      → kind: eReceita ? "RECEITA" : "CUSTO"
grep -rn "MUTACAO" apps packages              → nenhuma ocorrência em código-fonte
```

Ou seja: o `qa-tester`, que roda **na mesma árvore neste momento**, injetou uma
mutação, rodou a suíte e reverteu — e a minha leitura caiu dentro dessa janela.
A partir daí **reauditei tudo contra o blob do commit** (`git show bd4bcb8:…`),
não contra o working tree.

Isto vira o **B212**. O risco não é o susto: é o simétrico. Uma mutação que
*mascare* um defeito real durante a janela de leitura de outro gate produz um
relatório verde sobre código vermelho, e nada no processo detectaria.

---

## 1. Parte 1 — os dois 🔴, conferidos

### 1.1 ✅ B172 — fechado, e a classe está coberta para o que o Stripe produz

O conserto está onde o prompt descreve (`stripe-admin.ts:185`), dentro do
`case "invalid_request_error"`, antes do `return`:

```ts
if (e.statusCode === 401 || e.statusCode === 403) return "auth";
return e.statusCode === 404 ? "not_found" : "invalid";
```

**A pergunta que o dono fez** — *sobrou outra combinação de `rawType`/`type`/
`statusCode` que um 403 real possa produzir e ainda escape?* — tem resposta em
duas partes, e as duas são por prova.

**(a) O que o SDK pode produzir.** `generateV1Error`
(`stripe@22.3.1/cjs/Error.js:6-27`) despacha **só pelo `statusCode`**:

```js
if (statusCode === 401) return new StripeAuthenticationError(rawStripeError);
if (statusCode === 403) return new StripePermissionError(rawStripeError);
```

E o construtor de `StripeError` faz `this.statusCode = raw.statusCode`,
`this.rawType = raw.type`, `this.code = raw.code`. Consequência forte: **um erro
não pode SER um `StripePermissionError` sem `statusCode === 403`** — o status é a
chave de despacho, não um enfeite. O cenário "403 que chega sem `statusCode`" é
**impossível por construção**, não improvável.

**(b) A matriz, executada contra a função real** (sonda temporária sobre
`listarFaturasPagas`, com o SDK dublado, apagada ao fim):

```
  NOMEIA   | 403 canonico do SDK (type+rawType+status)
  NOMEIA   | 403 sem rawType (a forma do dublê antigo)
  NOMEIA   | 403 sem type
  NOMEIA   | 403 so com statusCode
  generico | 403 + code=resource_missing
  generico | 403 + code=resource_already_exists
  generico | 403 + rawType=api_error
  generico | 403 + rawType=idempotency_error
  NOMEIA   | 401 canonico / rawType=authentication_error / sem rawType
  generico | 404, 400, 429, 500, rede caiu        ← contraprova, tem de ser genérico
```

As quatro primeiras linhas são a forma canônica mais três variantes degradadas:
**todas nomeiam** `invoices.read`. O 401 idem, nas três formas. E a contraprova
segura: erro que não é de permissão **não** ganha o texto da permissão — um
aviso que aparece sempre deixa de ser aviso.

**As quatro linhas `generico` são o resíduo, e viram o B210 🔵.** Elas exigem um
403 cujo *corpo JSON* carregue um `code`, ou um `type` diferente de
`invalid_request_error` — e a resposta de chave restrita sem permissão do Stripe
v1 é `{"type":"invalid_request_error"}` sem `code`. **Não reabre o B172**: não é
alcançável pelo Stripe real neste endpoint. É 🔵 porque é a *mesma forma* de
armadilha que o B172 era — uma checagem correta morando abaixo de um `return`
anterior.

**A trava.** `financeiro-faturas-stripe.test.ts` monta o erro com os três campos
que o SDK publica, e o dublê incompleto de `suspensao-acoes.test.ts` (que omitia
o `rawType` e por isso passava sobre código bugado) foi corrigido — conferido no
diff. Suíte inteira: **848 testes do admin, 382 do contracts, verdes**.

### 1.2 ✅ B173 — fechado, a trilha entra na transação de verdade

`business-data-access.ts:3206-3246`: `prisma.$transaction(async (tx) => { … })`,
com `createMany` e `recordAdminAudit(…, tx)` dentro. O segundo argumento
posicional é aceito — confirmado na assinatura (`admin-audit.ts:206-209`):

```ts
export async function recordAdminAudit(
  input: RecordAdminAuditInput,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  await db.adminAuditLog.create({ … });
}
```

Não é coincidência de tipo: o docblock da função já previa esse uso (*"`db`
opcional é o cliente de transação: passá-lo faz a linha de auditoria commitar
JUNTO da mutação"*), e é o mesmo padrão das três irmãs (`criarLancamento:3305`,
`estornarLancamento:3360`, `registrarRepasse:3390`). A invariante 8 do
`AGENTS.md` volta a valer para as **quatro** escritas do Financeiro.

Trava presente e verde: `it("trilha que falha DESFAZ a importação — receita não
entra sem autor")`.

### 1.3 ✅ B174 e B175 — fechados de passagem

- **B174**: segundo `.refine` no `PeriodoSchema` (`>= 2000`), com os três casos
  (`0050-03`, `0099-12`, `0000-01`) travados **mais** a prova de que
  `intervaloDoPeriodo("0050-03")` continua devolvendo 1950 — que é por que a
  validação tem de morar na borda.
- **B175**: as três travas entraram (selo fail-closed com valores que não são
  `live`, teto da importação barrando antes do Stripe, trilha que falha).

---

## 2. Parte 2 — a superfície NOVA (D69)

### 2.1 ✅ A regra sobrevive a payload fora da tela

`criarLancamentoAction` é `"use server"`, portanto endpoint HTTP alcançável com
corpo arbitrário por quem tiver sessão de `AdminUser` com 2FA. A defesa é o par
de `.refine` do `CriarLancamentoSchema`. **Executada, não lida** (sonda sobre o
schema real, `zod@4.4.3`):

```
RECUSADO | RECEITA + ASSINATURA (o alvo)        → "receita de assinatura não se lança à mão…"
RECUSADO | CUSTO   + CONTRATO_DIRETO (o alvo 2) → "a categoria não combina com a natureza…"
ACEITO   | RECEITA + CONTRATO_DIRETO            ← o caminho que a D69 abriu
ACEITO   | CUSTO   + IA_RECARGA
RECUSADO | RECEITA + IA_RECARGA
RECUSADO | RECEITA + __proto__ / constructor / toString
RECUSADO | RECEITA + "assinatura" (minúsculo) / "ASSINATURA " (espaço)
RECUSADO | category como array / kind como array
```

Os dois payloads que o dono pediu para eu tentar são **recusados**, e o par de
`.refine` é suficiente **porque a checagem de enum roda antes dele**: `category`
só chega aos mapas já reduzida ao enum, então não há chave hostil a explorar.

**E o caminho que não passa pelo `.refine`?** Existe — é a importação do Stripe,
que grava `ASSINATURA` direto na camada de dados. Ele **não é uma porta**, por
duas razões que valem juntas:

1. A categoria lá é **literal**, não vem de entrada:
   `category: "ASSINATURA" as const` (`business-data-access.ts:3210`). A única
   entrada externa daquele caminho é a lista de faturas do Stripe, reduzida a
   cinco campos tipados.
2. Os campos que distinguem uma linha importada de uma digitada — `source`,
   `externalRef`, `stripeMode`, `createdByAdminId` — **não são atribuíveis pelo
   cliente**. Prova de mass-assignment:

```
mass-assignment → aceito: true | chaves que sobreviveram: kind,category,amountCents,competenceDate,cashDate
```

Enviei `source:"STRIPE"`, `externalRef:"in_forjada"`, `stripeMode:"live"`,
`createdByAdminId:"outro"` e `id` junto: o Zod **descartou os cinco** (objeto
strip por padrão), e mesmo que não descartasse, `finance.ts:102-111` enumera à
mão os sete campos que repassa, e `criarLancamento` carimba `source: "MANUAL"`
sem aceitar `externalRef` nem `stripeMode`. **Defesa dupla, independente.**
Consequência prática: uma receita digitada **não tem como se passar por receita
importada** — o selo "do Stripe" e o selo de modo de teste não são forjáveis pela
action.

Payload com `__proto__` como chave: aceito e **inócuo** (`Object.prototype`
intacto — o `JSON.parse` não promove a chave e o Zod só lê as declaradas).

### 2.2 ✅ `CATEGORIA_DE_RECEITA_MANUAL` é exaustivo, e falha fechado no que não conhece

```
categorias no enum Zod: 9 | chaves em CATEGORIA_DE_RECEITA_MANUAL: 9 | em CATEGORIA_E_RECEITA: 9
categorias MANUAL=true mas RECEITA=false (deveria ser vazio): []
mapa consultado com categoria desconhecida → undefined
```

O `Record<LedgerCategory, boolean>` obriga o TypeScript a listar tudo, e os três
conjuntos batem. **Não há caminho em runtime com categoria fora do enum** na
escrita: o `LedgerCategorySchema` é o primeiro portão e o `.refine` só roda
depois dele.

E o cenário do futuro está coberto por acidente feliz: se alguém acrescentar um
valor ao enum e **esquecer** o mapa, a consulta devolve `undefined`, e
`v.kind !== "RECEITA" || undefined` é **falso** — a categoria nova nasce
**recusada para receita**, não liberada. A polaridade está do lado certo.

O enum do Postgres e o do Zod estão sincronizados (sonda somente-leitura):

```
LedgerCategory: ASSINATURA, IA_RECARGA, ICP_BRY, INFRAESTRUTURA, DOMINIO,
                FERRAMENTA, IMPOSTO, OUTRO, CONTRATO_DIRETO
```

(A ordem difere da do Zod — o `ADD VALUE` anexa no fim. Irrelevante: nada no
código depende de `enumsortorder`; a ordem do seletor sai de
`LedgerCategorySchema.options`.)

**Registro sem abrir achado**, porque é enfraquecimento de tipo e não furo:
`criarLancamento` declara `category: string` e grava com `as never`
(`business-data-access.ts:3283, 3293`). O compilador **não** protege esse
parâmetro — quem segura é o Zod na borda e, atrás dele, o próprio enum do
Postgres (o Prisma recusa valor fora do enum antes de emitir SQL). Duas paredes
de pé; a de tipo, não.

### 2.3 ✅ A migration não mexe nos GRANTs — a tabela continua sem acesso nenhum

`20260814000000_ledger_contrato_direto/migration.sql` é **uma instrução**:

```sql
ALTER TYPE "LedgerCategory" ADD VALUE IF NOT EXISTS 'CONTRATO_DIRETO';
```

Sem `CREATE TABLE`, logo **sem o gatilho do `ALTER DEFAULT PRIVILEGES`** de
`20260721000001_app_role_grants` — que é a armadilha que já mordeu sete vezes
neste projeto. Confirmado por execução do guard oficial (report-only):

```
✓ CompanyLedgerEntry           sem acesso nenhum
✓ PartnerPayout                sem acesso nenhum
✓ PlanEntitlement / TenantEntitlementOverride / PlanPricing / Announcement
✓ support_reply_recipient / TenantSuspension / SubscriptionEvent
OK: nenhuma tabela de leitura está gravável por zyma_app.
```

E pelo catálogo cru, para não depender só do guard:

```
ACL CompanyLedgerEntry → {neondb_owner=arwdDxtm/neondb_owner}
ACL PartnerPayout      → {neondb_owner=arwdDxtm/neondb_owner}
```

Só o owner. `zyma_app` não aparece. Migration registrada como aplicada em dev
(`20260814000000_ledger_contrato_direto`, `rolled_back_at: null`).

O `typacl` do enum é o default (`PUBLIC USAGE`), como todo tipo do Postgres —
sem consequência, já que a role do app não alcança a tabela onde ele é usado.

⚠️ **Pendência de produção herdada** (a D69 já a registra): esta migration
**não** está em produção. `ADD VALUE` não é reversível — não existe `DROP VALUE`
em enum no Postgres.

### 2.4 ✅ `packages/ui/src/alert.tsx` — aditivo, não abriu nada

A mudança extrai `ref` das props e o repassa à `<div>`, com o tipo ampliado para
`{ ref?: React.Ref<HTMLDivElement> }`. Analisado como componente compartilhado
com `apps/web` (que serve dado clínico):

- **Nenhuma capacidade nova em runtime.** No React 19 `ref` já é prop comum de
  componente função: antes desta mudança um `ref` passado ao `Alert` cairia em
  `...props` e seria espalhado na mesma `<div>`. O que mudou de fato é o **tipo**
  (antes o TS recusava) e a explicitação. Não há novo caminho de dado.
- **Sem risco de duplicação**: `ref` é desestruturado, então não sobra em
  `...props` para ser espalhado duas vezes.
- **Nenhum consumidor fora do admin passa `ref`** — varridos `apps/web`,
  `apps/site` e `packages/ui`. A mudança é inerte para eles.
- **Sem `dangerouslySetInnerHTML`/`innerHTML`/`eval`** no arquivo nem em nenhum
  arquivo `.ts`/`.tsx` do commit (varredura no diff: zero ocorrências). O
  conteúdo do alerta é filho de JSX, escapado pelo React, e as mensagens que
  chegam ali vêm de string fixa ou do `issues[0].message` do Zod (texto do nosso
  próprio contrato).

Observação repassada ao gate de design, **não** de segurança: `{...props}` vem
**depois** de `role="alert"` no JSX, então um call-site pode sobrescrever o
`role`. É pré-existente, nenhum call-site faz isso, e é semântica de a11y, não
autorização.

### 2.5 ✅ Reintrodução (padrão B42/B124) — nenhum conserto desfez garantia anterior

| Garantia fechada antes | Estado em `bd4bcb8` |
|---|---|
| **B140** — selo de modo falha fechado (`!== "live"` avisa) | ✅ intacto (`lista-de-lancamentos.tsx:102-106`), agora **com** a trava dos cinco valores que faltava (B175) |
| **B141/B173** — importação atômica com a trilha | ✅ e é o conserto desta rodada |
| **B130/B174** — período recusa mês e ano impossíveis | ✅ os dois `.refine` presentes |
| **B143** — teto na leitura, antes do `safeParse` | ✅ `finance.ts:326` antes de `:330` |
| **B144** — `centavosDeTexto("0") === null` | ✅ `return total > 0 ? total : null` |
| **B161** — reentrância por `if (isPending) return`, sem `disabled` | ✅ mantido nos dois diálogos; o `EstornoDialog` **ganhou** o padrão (trocou `disabled` por validação no envio) |
| **Estorno só em `source === "MANUAL"`** | ✅ mantido — e agora ele alcança também a receita `CONTRATO_DIRETO`, que é o comportamento certo: ela é digitada, logo corrigível por estorno |
| **G1 — `@repo/db` só no helper** | ✅ `check-admin-access.mjs` verde |
| **Muros de escrita do `zyma_app`** | ✅ `check-app-write-grants.mts` verde, 9/9 |

Nenhuma reintrodução. O único ponto em que a D69 **muda** uma garantia anterior é
deliberado e registrado: a porta de receita manual, que era fechada por completo,
passou a ser fechada **por categoria** — e a metade que importa (`ASSINATURA`)
continua fechada, provado em §2.1.

---

## 3. Achados

| ID | Sev | Onde | O quê |
|---|---|---|---|
| **B210** | 🔵 | `apps/admin/lib/stripe-admin.ts:139-207` | A checagem `statusCode === 401/403 → "auth"` do conserto do B172 continua **subordinada** aos dois `return` por `e.code` (`resource_already_exists`, `resource_missing`) e aos ramos `api_error`/`idempotency_error`/`rate_limit` do `switch`. Um 403 que trouxesse `code` ou outro `type` no corpo volta a sair genérico — e nos ramos `api_error`/`rate_limit` ainda **queima o backoff de leitura** (3 tentativas com jitter) antes de falhar. **Não reabre o B172**: provado pelo SDK que o Stripe v1 não produz essas combinações num 403 (`generateV1Error` despacha só por `statusCode`; a resposta de chave restrita é `type: invalid_request_error` sem `code`). É a mesma FORMA de armadilha que o B172 era |
| **B211** | 🔵 | `apps/admin/lib/actions/finance.ts:51-59` | O docblock do arquivo contradiz a D69 que o próprio arquivo implementa: *"Não lança RECEITA… deixar um humano digitar receita abriria a porta"*. `criarLancamentoAction` **lança** receita desde 14/08 (`CONTRATO_DIRETO`). É o texto que um agente lê antes de mexer neste arquivo, e ele instrui a "restaurar" uma porta que o dono abriu de propósito. Divergência doc↔código, que o `AGENTS.md` (regra 1) manda REPORTAR |
| **B212** | 🔵 | processo dos gates | Durante esta auditoria a árvore compartilhada continha, transitoriamente, uma mutação injetada por outro agente (`kind: "CUSTO", // MUTACAO M5` em `lancamento-dialog.tsx`) que **não** existe no commit auditado. Foi detectada e descartada (§0.3), mas o simétrico é o risco real: uma mutação que MASCARE um defeito durante a leitura de outro gate produz relatório verde sobre código vermelho, sem nada no processo detectar. Campanha de mutação precisa rodar em `git worktree` isolado, não no checkout compartilhado |

**Zero 🔴 e zero 🟡.** Nenhum dos três é explorável, nenhum expõe dado pessoal,
clínico ou credencial, e nenhum bloqueia o `done` do sprint.

---

## 4. As 10 áreas — cobertura desta rerodada

| # | Área | Veredito |
|---|---|---|
| 1 | Autorização / IDOR | ✅ Sem controle de acesso novo. A D69 usa a action que já existia, com o mesmo `requireAdminContext()` + gate de 2FA, fora do try/catch. Sem tenant a escopar (dado da empresa). A parede cross-app é o GRANT, **reprovado por execução**: `zyma_app` sem acesso nenhum às duas tabelas |
| 2 | Secrets | ✅ Nenhum secret novo; nada em `NEXT_PUBLIC_`; nenhum `.env` tocado. Varredura do diff por `sk_live`/`rk_live`/`npg_`: só menção em texto de doc |
| 3 | Validação / injeção | ✅ O par de `.refine` provado por execução contra os dois payloads-alvo, mais enum hostil, `__proto__`, casing, espaço e arrays. Mass-assignment fechado em duas camadas. Sem `$queryRaw*` no admin (guard verde) |
| 4 | Auth / sessão | ➖ Herdada, sem mudança |
| 5 | XSS | ✅ Zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`/`new Function` em todo o diff. `alert.tsx` renderiza filhos de JSX |
| 6 | Dependências | ➖ Nenhuma dependência nova (`package.json` intocado) |
| 7 | Rate limiting | ✅ A receita manual reusa `criarLancamentoAction`, com o teto de escrita que já existia (`ADMIN_COUPON_WRITE_LIMIT`) e namespace próprio. Nenhuma superfície de teto nova |
| 8 | Headers / CSP | ➖ Herdados, sem mudança |
| 9 | Upload / SSRF | ✅ Sem upload. A única saída de rede continua sendo o SDK do Stripe, host fixo, sem URL de usuário |
| 10 | LGPD / exposição | ✅ Sem PHI. A trilha de `finance.entry_created` continua levando só `entryId`, `kind`, `category`, `amountCents` — **nem `description`, nem `supplier`**, e a `AdminAuditLog` é append-only. ⚠️ Registrado: com a D69 o campo `supplier` passa a guardar, na receita, **nome de cliente** (clínica) em vez de fornecedor. É dado de negócio, não clínico, mesma classe do `PartnerPayout.partner` já aceito, e ele **não** vai para a trilha |

---

## 5. Definition of done deste gate

- [x] 10 áreas percorridas, focadas na superfície nova da D69
- [x] Os dois 🔴 anteriores **retestados e fechados** (B172, B173), mais os dois
      🔵 (B174, B175)
- [x] A pergunta do dono sobre a exaustividade do B172 respondida por **matriz
      executada** + leitura do despacho do SDK, não por opinião
- [x] Cada achado com prova executada; nenhuma suspeita reportada como fato
- [x] Banco: só leitura (`has_table_privilege`, `pg_enum`, `pg_class`). Nenhuma
      migration rodada, nenhuma escrita
- [x] Suítes verdes: **848** testes do admin, **382** do contracts
- [x] Sondas temporárias apagadas; harness do projeto intocado
- [x] Nenhuma correção aplicada por este gate (reporta; não conserta)
- [ ] **Ação do dono pendente** — ver §6, itens 1 e 2 (nenhum bloqueia o sprint)

---

## 6. O que precisa de ação do dono

1. **`docs/specs/SEGURANCA-ADMIN.md:158-161` continua desatualizado** — herdado
   da rerodada anterior, não corrigido por este commit. Ele lista a restricted
   key com escrita só em `Prices`, `Products` e `Subscription Schedules`, e
   **não menciona `Invoices: Read`**, que a D68 acrescentou. O `AGENTS.md` já
   registra a permissão; a SPEC de segurança, não — e é ela que alguém vai ler
   ao configurar a chave de produção.
2. **A migration `20260814000000_ledger_contrato_direto` não está em produção.**
   Caminho manual (`migrate:prod`), como toda migration deste projeto. Sem ela,
   a aba grava `CONTRATO_DIRETO` num enum que não conhece o valor e o insert
   falha. **Não é reversível** depois de aplicada.
3. **B212 é decisão de processo, não de código**: campanha de mutação em árvore
   compartilhada com outros gates rodando. A correção é isolamento (`git
   worktree`), e ela custa menos que um relatório verde sobre código vermelho.

---

## 7. Resumo executivo (para o dono)

1. **Os dois problemas que travavam o sprint estão consertados, e eu confirmei
   os dois rodando, não lendo.** O erro do Stripe agora diz qual permissão falta
   — testei todas as formas que o Stripe consegue produzir para uma recusa de
   permissão, e todas dizem. E a importação de receita virou tudo-ou-nada: se o
   registro de "quem fez" falhar, a receita não entra.
2. **A porta nova de receita está do tamanho que você pediu.** Tentei gravar
   receita de assinatura à mão por fora da tela, direto no endpoint: **recusado**.
   Tentei o inverso (contrato direto como custo): **recusado**. E uma receita
   digitada **não consegue se disfarçar** de receita vinda do Stripe — os campos
   que dizem a origem não são preenchíveis por quem chama.
3. **O muro do banco continua de pé.** A tabela do financeiro da empresa segue
   sem acesso nenhum para o sistema das clínicas — confirmado no banco de
   verdade, em leitura. A mudança de categoria não mexeu em permissão nenhuma.
4. **Nada aqui é explorável de fora, e nenhum dado de paciente foi tocado.** Os
   três apontamentos que sobraram são de menor severidade: dois de robustez e
   documentação, e um de processo entre agentes.
5. **Duas coisas dependem de você**, nenhuma bloqueia o sprint: atualizar o doc
   de segurança que ainda não cita a permissão de ler faturas, e aplicar a
   migration nova em produção quando a hora chegar — ela não tem volta.
