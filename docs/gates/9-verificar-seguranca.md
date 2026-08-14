# Gate `verificar-seguranca:piso` — Sprint 9 (Financeiro da Zyma)

- **Data**: 2026-08-13
- **Auditor**: `security-auditor` (skill `verificar-seguranca`, modo auditar)
- **Escopo**: SPEC-ADMIN-OPERACAO sprint `id: 9` · D68 · `DESIGN-ADMIN.md §A7`
- **Árvore**: branch `dev`, `bc087b8` + trabalho não commitado do sprint 9
- **⚠️ Árvore VIVA durante a auditoria**: outros dois gates (features e design)
  escreveram nos mesmos arquivos enquanto eu auditava — os três diálogos da aba
  ganharam `required`/`loading` e quatro suítes novas apareceram
  (`financeiro-aba`, `financeiro-lista`, `financeiro-acoes`,
  `company-ledger-sabotagem`). **Todos os cinco achados foram REVERIFICADOS
  contra o estado final** da árvore, depois dessas mudanças; a seção 7 diz o que
  mudou e o que não mudou. Números de linha podem seguir andando
- **Banco exercido**: DEV (`ep-falling-mouse-ac8j4kxb`) — somente leitura de catálogo
- **Veredito**: 🟢 **PASSA** — **zero 🔴**. Dois 🟡 e dois 🔵, nenhum bloqueia o
  release; os dois 🟡 bloqueiam o `done` do sprint por serem critério literal da
  D68 e da feature 9.2.

---

## 0. O piso ESCALA? Não — e o porquê

A `gates_razao` do sprint condiciona a escalação a uma coisa só: *"se a decisão
da P-de-RBAC fizer esta aba ter visibilidade restrita, o piso ESCALA para full —
controle de acesso novo é área 1"*.

**Verificado**: a D68 (`visibilidade`) manteve a aba visível a todo `AdminUser`, e
o código honra isso — `apps/admin/app/(admin)/_components/admin-nav.tsx:101-106`
é uma entrada de navegação incondicional, sem gate de papel, e
`apps/admin/lib/actions/finance.ts` não introduz nenhuma checagem de autorização
além do `requireAdminContext()` que todas as outras abas já usam. **Não há
controle de acesso novo** → a área 1 não é tocada → o piso vale.

As outras três portas de escalação também estão fechadas, e conferi cada uma:

| Porta de escalação | Estado | Prova |
|---|---|---|
| PHI / dado clínico | ausente | `check-admin-access.mjs` verde; os dois models novos entram no `MODELS_PERMITIDOS` (linhas 117-118) e nenhum campo clínico é lido |
| Dado de pagamento de terceiro | ausente | as colunas guardadas são id de fatura, valor, moeda, duas datas e modo — sem `customer`, sem cartão, sem nome de clínica |
| Dado pessoal (LGPD) | marginal | `PartnerPayout.partner` é nome de sócio (não de paciente, não de cliente), e é a única coluna de pessoa em todo o sprint |

### ⚠️ A condição de reescalação, que ainda não disparou

Quando a feature 9.2 ganhar um chamador de verdade (hoje não tem — ver **B141**),
o código passará a **buscar faturas na conta Stripe**. Isso traz duas coisas que
não existem hoje na árvore:

1. **Ampliação de escopo de chave de produção** — `Invoices: Read` na restricted
   key, somada à `subscriptions.write` já pendente (AGENTS.md, pendências
   estruturais; D68 `consequencia_registrada`);
2. **Dados de faturamento das clínicas em trânsito** pelo painel.

**Recomendação registrada**: o gate deste sprint deve ser **rerodado** no PR que
escrever esse chamador. Não é escalação hoje — é escalação agendada, e fica
documentada aqui para não ser esquecida quando o Stripe de produção destravar.

---

## 1. Migration `20260813000000_company_ledger` — o REVOKE ALL

### Concordo com o desenho: sem RLS, a parede é o GRANT

Concordo, e a razão é estrutural, não estilística. RLS é um mecanismo de
**particionamento por linha**; ele precisa de um discriminante na linha para
comparar com o contexto da sessão. `CompanyLedgerEntry` e `PartnerPayout` não têm
`tenantId` porque não há tenant a isolar — o dado é da empresa. Uma policy aqui
teria de ser `USING (true)` ou `USING (false)`, e nenhuma das duas é controle de
acesso: a primeira não restringe nada, a segunda é o GRANT escrito no lugar
errado, com o agravante de ser silenciosamente contornável por `BYPASSRLS` (que
é exatamente o que o `zyma_admin` tem). **O privilégio de tabela é o mecanismo
certo para "este papel não toca nesta tabela", e é o que a migration usou.**

Um reparo de precisão ao doc-comment: a migration diz que o REVOKE é a parede
"porque nem leitura o runtime da clínica deve ter". Correto — mas vale registrar
que o REVOKE também é a parede **mais forte** disponível aqui, porque RLS não
protegeria contra o papel do painel de forma alguma. Não é um segundo-melhor.

### Prova por sonda no catálogo de dev

Sonda somente-leitura, sem DDL e sem DML, conectada como o próprio `zyma_app`
(`current_user = zyma_app`).

**(a) O ACL das duas tabelas — só o dono, mais ninguém:**

```
relname             | relacl
CompanyLedgerEntry  | {neondb_owner=arwdDxtm/neondb_owner}
PartnerPayout       | {neondb_owner=arwdDxtm/neondb_owner}
```

**(b) `has_table_privilege` do `zyma_app` — falso em tudo, inclusive nos dois que
passam despercebidos (`REFERENCES` e `TRIGGER`):**

```
relname             | sel   ins   upd   del   refs  trg
CompanyLedgerEntry  | false false false false false false
PartnerPayout       | false false false false false false
```

**(c) Privilégio por COLUNA — vazio.** `REVOKE ALL` de tabela não apaga GRANT de
coluna concedido antes, então conferi `information_schema.column_privileges`
separadamente: **zero linhas** para as duas tabelas fora do owner. Não sobrou
nada por baixo.

**(d) A prova que importa — negação em tempo de query, com o código do erro:**

```
RECUSADO | SELECT count(*) FROM "CompanyLedgerEntry"
         -> Code: `42501`. Message: `ERROR: permission denied for table CompanyLedgerEntry`
RECUSADO | INSERT INTO "CompanyLedgerEntry" DEFAULT VALUES
         -> Code: `42501`. Message: `ERROR: permission denied for table CompanyLedgerEntry`
RECUSADO | SELECT count(*) FROM "PartnerPayout"        -> 42501 permission denied
RECUSADO | INSERT INTO "PartnerPayout" DEFAULT VALUES  -> 42501 permission denied
OK       | SELECT count(*) FROM "Announcement"          <- controle: a irmã que MANTEVE SELECT
RECUSADO | INSERT INTO "Announcement" DEFAULT VALUES    <- controle: e não escreve
```

O `Announcement` no meio não é enfeite: é o controle negativo que separa "o
REVOKE pegou" de "a sonda está quebrada". Ele lê e não escreve, exatamente como
as seis ocorrências anteriores da armadilha; as duas novas não fazem nem uma
coisa nem outra — é a primeira vez neste projeto, e está provado.

**(e) Contagem global, que fecha o argumento:** de **63** tabelas em `public`, o
`zyma_app` tem SELECT em **61**. As duas exceções são exatamente estas.

### O `ALTER DEFAULT PRIVILEGES` de `20260721000001` reabriu alguma coisa?

**Não.** A cláusula continua armada e visível em `pg_default_acl`:

```
concedido_por | schema | tipo | acl
neondb_owner  | public | r    | {zyma_app=arwd/neondb_owner}
neondb_owner  | public | S    | {zyma_app=rU/neondb_owner}
```

Ou seja: as duas tabelas **nasceram** com `arwd` para o `zyma_app` — a sétima
mordida aconteceu, como o doc-comment previu. O que a migration fez foi correr
atrás na mesma transação: o `REVOKE ALL` está **depois** do `CREATE TABLE` no
mesmo arquivo, então o default foi concedido e revogado antes de o `COMMIT`
soltar qualquer coisa. O estado final, provado em (a)-(d), é ACL limpo.

A cláusula continua sendo dívida para a **próxima** tabela, e o guard que a cobra
já foi estendido: `packages/db/scripts/check-app-write-grants.mts:104-114` carrega
as duas com `semLeitura: true`. Não abro achado — a classe já está registrada e
instrumentada.

### O resto da migration, conferido item a item

- **RLS**: `relrowsecurity = false`, `relforcerowsecurity = false`, `pg_policies`
  vazio para as duas. Como desenhado.
- **Índice único parcial** (o "único índice que protege dinheiro"), presente e
  literal:
  `CREATE UNIQUE INDEX "CompanyLedgerEntry_externalRef_key" ON public."CompanyLedgerEntry" USING btree ("externalRef") WHERE ("externalRef" IS NOT NULL)`
- **Índices de data**: `competenceDate`, `cashDate`, `(kind, competenceDate)`,
  `PartnerPayout(paidAt)` — todos presentes.
- **Enums**: `LedgerEntryKind {RECEITA,CUSTO}`, `LedgerCategory` com os 8 valores,
  `LedgerSource {MANUAL,STRIPE}` — casam com `packages/contracts/src/company-ledger.ts`.
- **Migration aplicada** em dev: `20260813000000_company_ledger`,
  `finished_at 2026-08-13T23:48:12Z`, `rolled_back_at null`, 1 passo.

### 🟢 Um acerto que merece nome: `CompanyLedgerEntry` não tem `updatedAt`

Não é detalhe de modelagem — é o que impede uma falha **invisível em dev**. Se o
model tivesse `@updatedAt`, o Prisma incluiria essa coluna em todo `UPDATE`; o
`estornarLancamento` passaria a escrever três colunas, o GRANT do painel só
concede duas, e em produção o estorno morreria com `42501` — enquanto em dev,
onde o painel conecta como owner, tudo continuaria verde. É a mesma classe que já
custou seis privilégios faltando no sprint 3. Aqui foi evitada por construção.

---

## 2. `grant-admin-write.sql` — o arquivo diz o que a intenção promete?

**Sim, literalmente** (`packages/db/prisma/sql/grant-admin-write.sql`, bloco final):

```sql
GRANT SELECT, INSERT ON "CompanyLedgerEntry" TO zyma_admin;
GRANT UPDATE ("voidedAt", "voidReason") ON "CompanyLedgerEntry" TO zyma_admin;
GRANT SELECT, INSERT ON "PartnerPayout" TO zyma_admin;
```

Livro-caixa append-only com estorno: sem DELETE em nenhuma das duas, e o UPDATE
restrito por coluna às duas do estorno. Valor, categoria, datas e autor ficam
imutáveis pelo banco.

### Nada no código depende de UPDATE/DELETE mais amplo — conferido operação a operação

Levantei **todas** as operações Prisma sobre os dois models na árvore (grep
repo-wide; só `apps/admin/lib/business-data-access.ts` toca neles):

| Local | Operação | SQL implícito | Privilégio exigido | Concedido? |
|---|---|---|---|---|
| `business-data-access.ts:3190` | `companyLedgerEntry.createMany({skipDuplicates})` | `INSERT … ON CONFLICT DO NOTHING` | INSERT | ✅ |
| `:3238` | `companyLedgerEntry.findFirst` | `SELECT` | SELECT | ✅ |
| `:3267` | `companyLedgerEntry.create({select:{id}})` | `INSERT … RETURNING id` | INSERT + SELECT | ✅ |
| `:3331` | `companyLedgerEntry.updateMany` | `UPDATE SET "voidedAt","voidReason" WHERE id … AND "voidedAt" IS NULL` | UPDATE(voidedAt,voidReason) + SELECT | ✅ |
| `:3439` | `companyLedgerEntry.findMany` | `SELECT` | SELECT | ✅ |
| `:3357` | `partnerPayout.create({select:{id}})` | `INSERT … RETURNING id` | INSERT + SELECT | ✅ |
| `:3482` | `partnerPayout.findMany` | `SELECT` | SELECT | ✅ |

**Zero `delete`, `deleteMany`, `upsert` ou `update` singular** nos dois models.
Três pontos finos que conferi por serem os que costumam furar:

- `skipDuplicates` do Prisma vira `ON CONFLICT DO NOTHING` **sem target**, que no
  Postgres exige apenas INSERT (o `DO UPDATE` é que exigiria SELECT+UPDATE).
- `updateMany` emite **um** `UPDATE`; o `update` singular é que faria `SELECT`
  antes. O uso do `updateMany` aqui é o compare-and-swap do estorno, e por
  tabela isso também evita uma ida a mais ao banco.
- O `RETURNING id` dos dois `create` precisa de SELECT — que existe.

`apps/admin/scripts/check-grants-vs-code.mjs` roda verde
(*"os 22 alvos que o painel toca estão concedidos ao zyma_admin"*), mas registro a
limitação que o próprio guard documenta (linhas 157-159, B86): ele responde *"o
privilégio existe?"*, não *"existe PARA ESTA COLUNA?"*. A conferência de coluna
acima foi **manual**. Um `updateMany` futuro que acrescente uma terceira coluna
passa pelo guard e morre em produção. Não abro achado novo — é o B86, aberto.

### ⚠️ NÃO VERIFICADO (restrição do ambiente, registrado como tal)

- **`zyma_admin` não existe em dev.** Conferido:
  `pg_roles` traz `neondb_owner` e `zyma_app`, e mais nada. Logo, **os GRANTs
  acima nunca foram exercidos** — nem o UPDATE por coluna, nem a ausência de
  DELETE. A tabela de conferência é análise estática, não execução.
- **`grant-admin-write.sql` nunca foi aplicado em lugar nenhum** (afirmação do
  próprio cabeçalho do arquivo, e coerente com a ausência do papel em dev). Ele
  segue sendo pré-condição do primeiro deploy do painel — e o bloco do Financeiro
  entra junto, na mesma janela de corte.
- **Sem sessão autenticada** → nada foi exercido em navegador.

---

## 3. `apps/admin/lib/actions/finance.ts` — as quatro actions

### ✅ `requireAdminContext()` fora de todo `try/catch` — nas quatro

Linhas 69, 113, 155 e 220. Em todas, a chamada é a **primeira** instrução e está
acima do `try`. O motivo está certo no docblock (linha 54): ele sinaliza ausência
de sessão com `redirect()`, que no Next é uma exceção de controle — engoli-la num
`catch` transformaria "sem sessão" em "erro interno" e, pior, **continuaria a
execução**. Fail-closed preservado, e o gate F1 (2FA obrigatória) vem de brinde:
`admin-context.ts:60-63` barra `twoFactorEnabled !== true` com `=== true`, que
trata `false`, `null` e `undefined` de uma vez.

### ✅ Rate limit em todas as escritas — 3 de 3

`criarLancamentoAction` (l.70), `estornarLancamentoAction` (l.114) e
`registrarRepasseAction` (l.156), todas com `ADMIN_COUPON_WRITE_LIMIT` e chave em
namespace próprio (`financeiro:<acao>:<adminUserId>`, l.60) — o balde não se
mistura com o dos cupons. A chave é o **admin, nunca o IP**, que é a régua certa
para um painel com três pessoas possivelmente na mesma rede.

A leitura (`getPainelFinanceiro`) **não** tem teto — ver **B143** (🔵).

### ✅ Nenhuma devolve dado que não deveria

Os retornos de sucesso são `{entryId}`, `{estornado:true}`, `{payoutId}` e o
`PainelFinanceiro`. Os de erro são strings **fixas** — nenhum `error.message`,
nenhuma stack, nenhum detalhe de banco chega à tela. O que vaza vai só para o
Sentry via `capturarFalha`, que passa por `scrubContext`/`scrubText`.

Sobre o payload RSC (a classe do B95): o `select` de `readLancamentosDoPeriodo`
(l.3455-3469) é **explícito e enxuto**, e `createdByAdminId`/`createdAt` **ficam
de fora** — os dois campos que a tela não desenha. `readRepassesDoPeriodo`
idem. Cada campo que atravessa para o cliente (`ListaDeLancamentos` é
`"use client"`) é renderizado na tela. **Não há torneira aberta aqui** — é o
contraste exato com o `metadata` espalhado do B95.

### ⚠️ A mensagem do Zod que vai para a tela

A decisão de exibir `parsed.error.issues[0].message` é consciente e está
justificada (l.79-82). Testei o que de fato chega:

```
CriarLancamentoSchema.safeParse:
  amountCents: 1.5   -> "o valor é em centavos — sem decimal"                    ✅ pt-BR, regra de negócio
  amountCents: 0     -> "o valor é sempre positivo; quem dá o sinal é …"         ✅ pt-BR, regra de negócio
  kind/category      -> "a categoria não combina com a natureza do lançamento…"  ✅ pt-BR, regra de negócio
  RECEITA+ASSINATURA -> "receita de assinatura não se lança à mão: …"            ✅ pt-BR, regra de negócio
  category inválida  -> "Invalid option: expected one of \"ASSINATURA\"|…"       ⚠️ inglês, jargão
  competenceDate ""  -> "Invalid ISO datetime"                                   ⚠️ inglês, jargão
  description longa  -> "Too big: expected string to have <=280 characters"      ⚠️ inglês, jargão
```

**Não vaza nada sensível** — nenhum caminho de arquivo, nenhum id interno, nenhum
detalhe de infraestrutura; os nomes de enum já viajam no bundle do cliente. Nesse
eixo, **passa**. No eixo de "só regra de negócio", **não passa**: três mensagens
técnicas em inglês são alcançáveis pela tela, e uma delas por um caminho trivial
(apagar a data). É o **B142**.

---

## 4. `importarReceitaDoStripe` — a receita

### ✅ Fatura de valor zero NÃO vira lançamento

`business-data-access.ts:3188`:

```ts
const comValor = faturas.filter((f) => f.amountPaidCents > 0);
```

O filtro é `> 0` (não `>= 0`, não `!== 0`), aplicado **antes** do `createMany`, e
o descarte é contabilizado na trilha (`semValor: faturas.length - comValor.length`,
l.3213) — não some em silêncio. Correto como escrito.

### ✅ Não existe caminho alternativo que crie receita

Varri a árvore inteira. `CompanyLedgerEntry` só é escrito em dois lugares, os dois
em `business-data-access.ts`: `importarReceitaDoStripe` (que fixa
`kind: "RECEITA"`, `source: "STRIPE"`) e `criarLancamento` (que fixa
`source: "MANUAL"` e recebe `kind` da action). Nenhuma referência em `apps/web`,
em webhook, em script ou em seed.

Resta a pergunta certa: **a action manual consegue produzir RECEITA?** Rodei a
matriz completa contra o schema real:

```
kind=RECEITA cat=ASSINATURA  -> recusado ("receita de assinatura não se lança à mão…")
kind=RECEITA cat=IA_RECARGA  -> recusado ("a categoria não combina com a natureza…")
kind=RECEITA cat=OUTRO       -> recusado ("a categoria não combina com a natureza…")
kind=CUSTO   cat=ASSINATURA  -> recusado ("a categoria não combina com a natureza…")
kind=CUSTO   cat=IA_RECARGA  -> aceito   (o caminho legítimo)
kind=CUSTO   cat=OUTRO       -> aceito   (o caminho legítimo)
```

Os dois `.refine()` se fecham em pinça: o primeiro só deixa `RECEITA` andar com
categoria de receita (só `ASSINATURA`), o segundo mata `RECEITA+ASSINATURA`.
**`RECEITA` é inalcançável pela mão humana** — não por o formulário não oferecer a
opção (isso é UI), mas pelo contrato, que é o que um cliente forjado enfrenta.
A tela nem sequer é a barreira: `CATEGORIAS_DE_CUSTO`
(`lancamento-dialog.tsx:53`) filtra por `CATEGORIA_E_RECEITA`, e o `kind` é
literal `"CUSTO"` no call-site (l.119). Defesa em duas camadas, a de baixo sendo
a que vale.

Nota de robustez (sem achado): `criarLancamento` na camada de dados **aceita**
`kind: "RECEITA"` na assinatura e faz `category: input.category as never`. Hoje
é seguro porque o único chamador valida antes, e um lançamento manual nunca leva
`externalRef` (logo, não duplica nada). Um `as never` a menos e um tipo
`LedgerCategory` no lugar de `string` deixariam a camada de dados sozinha de pé —
endurecimento opcional, não bug.

### ✅ O `externalRef` impede duplicar, e pelo mecanismo certo

O índice único parcial existe no banco (provado na seção 1) e o
`skipDuplicates: true` o aproveita. A escolha está certa e o docblock explica
por quê: a checagem em memória perderia a corrida entre dois cliques
simultâneos; a única barreira que não perde é a do banco. `inicioDaBuscaDeFaturas`
ainda recua um dia da borda, preferindo reprocessar (grátis, o índice barra) a
perder (receita que some sem ninguém notar). Desenho correto.

### 🟡 Mas nada disso jamais rodou: as duas funções são código morto

`importarReceitaDoStripe` e `inicioDaBuscaDeFaturas` **não têm um único
chamador** em toda a árvore. Não há action, não há rota, não há botão, não há
job. Ver **B141**.

---

## 5. A tela — vazamento e o selo de modo de teste

### ✅ Vazamento para o navegador: não encontrei

- Nenhum `dangerouslySetInnerHTML`, `innerHTML`, `eval` ou `new Function` em
  `apps/admin/app/(admin)/financeiro/`, em `finance.ts` ou em `company-ledger.ts`.
  Todo texto de usuário (`description`, `supplier`, `voidReason`, `partner`,
  `note`) é filho de JSX — React escapa.
- O payload RSC carrega só o que a tela desenha (detalhado na seção 3).
- Os textos de erro exibidos vêm das strings fixas das actions ou do Zod.
- O `periodo` vem da URL e passa por `PeriodoSchema` (`/^\d{4}-\d{2}$/`) antes de
  virar `Date` — sem superfície de injeção, e o Prisma parametriza.

### 🟡 O selo de modo de teste está com a POLARIDADE INVERTIDA

Este é o achado principal do gate, e é exatamente o ponto que a D68 chamou de
*"o pior tipo de número errado — o que ninguém desconfia"*.

`lista-de-lancamentos.tsx:80`:

```tsx
{l.stripeMode === "test" ? <Badge variant="warning">modo de teste</Badge> : null}
```

O selo aparece por **casamento positivo com o valor perigoso**. Qualquer outra
coisa — `null`, `"Test"`, `"testing"`, valor truncado, linha gravada antes de a
coluna existir — não desenha aviso nenhum. E a linha continua exibindo o selo
`"do Stripe"` (l.74), então ela **se apresenta como receita real**.

O sprint 4, que a D68 mandou reusar, faz o **oposto**, de propósito e com o
raciocínio escrito (`stripe-admin.ts:265-272`): *"Uma chave que não casa com
nenhum prefixo conhecido … precisa cair para algum lado. … Erra-se para o lado
que faz conferir."* — `stripeKeyMode()` devolve `"live"` no default, e
`CouponModeBadge` (`coupon-mode-badge.tsx:56`) trata `live` no `if` e **tudo o
mais no `else`**. Fail-closed nas duas pontas.

O sprint 9 reimplementou o selo com um `Badge` solto em vez de reusar o
componente, e inverteu a polaridade no caminho. Ver **B140**.

### ⚠️ E o selo é inexercitável — e o teste que apareceu não fecha o buraco

- **Inexercitável**: `stripeMode` só é escrito por `importarReceitaDoStripe`, que
  não tem chamador (**B141**). Nenhuma linha do banco tem `stripeMode` hoje.
- **Testado nos dois ramos que alguém pensou, não no que falha.** Durante esta
  auditoria surgiu `apps/admin/test/financeiro-lista.test.tsx:176-209`, com dois
  casos: `stripeMode: "test"` → selo aparece; `stripeMode: "live"` → selo some.
  Os dois passam, e os dois estão certos. **Nenhum cobre `source: "STRIPE"` com
  `stripeMode: null`**, nem um valor desconhecido — que são exatamente os casos
  em que o `=== "test"` cala. É o padrão do B124 de novo: suíte verde que
  certifica os ramos previstos e deixa o defeito intacto no ramo não previsto.
  A prova de que a polaridade importa é o próprio teste `"live"`: com a correção
  fail-closed proposta ele **continua passando**, porque `"live"` segue sendo o
  único valor que cala.

### 🟢 O que a tela faz certo

- `ignoradosPorMoeda > 0` **é exibido** (`relatorio-card.tsx:106-112`), com
  destaque grave. A ressalva que o contrato exige não ficou só no comentário.
- `estornadosIgnorados` idem, e o lançamento estornado continua visível, riscado,
  com motivo.
- Margem `null` vira `—` com explicação, nunca `0%` nem `−100%`.
- O sinal do resultado está no **texto** ("sobrou"/"faltou"), não só na cor.

---

## 6. `centavosDeTexto` — ataque com entrada hostil

Bateria de 42 entradas contra a função real. Resumo do que importa:

| Classe de ataque | Entrada | Resultado |
|---|---|---|
| Confusão de separador (o bug que o docblock existe para matar) | `"1.234,56"` | `123456` ✅ |
| Ponto como decimal (armadilha do `parseFloat`) | `"1234.56"` | `null` ✅ |
| Formato anglo completo | `"1,234.56"` | `null` ✅ |
| Negativo | `"-50"` / `"-1.234,56"` | `null` ✅ |
| Notação científica | `"1e9"` | `null` ✅ |
| Hexadecimal | `"0x64"` | `null` ✅ |
| `Infinity` / `NaN` | idem | `null` ✅ |
| Dígitos não-ASCII (árabe-índico, fullwidth) | `"٥٠"`, `"５０"` | `null` ✅ |
| Overflow de inteiro seguro | `"99999999999999999999"` | `null` ✅ |
| Borda exata do `MAX_SAFE_INTEGER` | `"90071992547409,91"` → `9007199254740991` · `"…,92"` → `null` | ✅ |
| Injeção SQL | `"50; DROP TABLE \"CompanyLedgerEntry\";--"` | `null` ✅ |
| XSS | `"<img src=x onerror=alert(1)>"` | `null` ✅ |
| Poluição de protótipo | `"__proto__"` | `null` ✅ |
| Byte nulo / RTL override | `"50 "`, `"‮50"` | `null` ✅ |

**ReDoS**: o regex `^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$` não tem
quantificador aninhado ambíguo — cada iteração de `(\.\d{3})*` consome um ponto
literal e exatamente três dígitos. Medido com entrada adversarial:

```
"1" + ".234"×1.000  + "x"  (4.002 chars)   -> 0.01 ms
"1" + ".234"×10.000 + "x"  (40.002 chars)  -> 0.12 ms
"1" + ".234"×50.000 + "x"  (200.002 chars) -> 0.71 ms
"9"×100.000 + ","          (100.001 chars) -> 0.27 ms
```

Linear. **Sem ReDoS.**

**Não achei entrada que produza um número errado.** A única divergência é entre a
função e o próprio docblock, com `"0"` → `0` em vez de `null` — cosmético, barrado
no servidor, e está no **B144**.

Nota de escopo: a defesa real do valor **não é** esta função (ela roda no
cliente), e sim `CentavosSchema` no servidor (`int`, `positive`, `max
100_000_000`). Um cliente forjado pula `centavosDeTexto` inteiramente e ainda
assim não passa. A separação está certa.

---

## 7. Achados

| ID | Sev | Onde | O quê |
|---|---|---|---|
| **B140** | 🟡 | `lista-de-lancamentos.tsx:80` · `business-data-access.ts:3179` | Selo de modo de teste fail-**open**, invertendo a disciplina do sprint 4; sem teste |
| **B141** | 🟡 | `business-data-access.ts:3168,3237` | Feature 9.2 é código morto — `importarReceitaDoStripe` e `inicioDaBuscaDeFaturas` sem chamador |
| **B142** | 🔵 | `lancamento-dialog.tsx:63` · `repasse-dialog.tsx:81` · `company-ledger.ts:92` | Data em branco chega ao Zod e devolve mensagem técnica em inglês na tela |
| **B143** | 🔵 | `finance.ts:217` | `getPainelFinanceiro` sem rate limit, gravando `AdminAuditLog` a cada chamada |
| **B144** | 🔵 | `company-ledger.ts:330` | `centavosDeTexto("0")` devolve `0`, contrariando o próprio docblock |

Detalhamento, prova e correção pronta de cada um: `docs/BUGS.md`, seção do gate.

**Nenhum 🔴.** Nada aqui é explorável por quem não tem sessão de `AdminUser` com
2FA, e nada expõe dado pessoal, dado clínico ou credencial.

### Reverificação contra a árvore viva

Os outros dois gates alteraram os três diálogos e criaram quatro suítes enquanto
eu auditava. Reconferi os cinco achados **depois** dessas mudanças:

| Achado | Situação após as mudanças concorrentes |
|---|---|
| **B140** | **Intacto.** `lista-de-lancamentos.tsx:80` inalterado. O teste novo do selo cobre `"test"` e `"live"` e **não** cobre `null`/desconhecido — o buraco continua, agora com suíte verde por cima |
| **B141** | **Intacto.** Grep repo-wide refeito: `importarReceitaDoStripe` e `inicioDaBuscaDeFaturas` seguem sem chamador. `financeiro-acoes.test.ts:590` chega a afirmar `stripeMode === "test"`, mas contra um duplo de banco — não contra um caminho de produção |
| **B142** | **Intacto, e é o achado que mais se beneficiou da conferência.** O gate de a11y acrescentou `required` a vários campos — **mas não aos três `<input type="date">`**, e o `disabled` do submit continua guardando só `centavos === null` (`lancamento-dialog.tsx:304`). O caminho da data em branco segue aberto |
| **B143** | **Intacto.** `getPainelFinanceiro` continua sem teto |
| **B144** | **Intacto.** A suíte nova `company-ledger-sabotagem.test.ts` tem uma lista de 26 entradas hostis que `centavosDeTexto` deve rejeitar — e **`"0"` e `"0,00"` não estão nela** |

---

## 8. As 10 áreas — cobertura

| # | Área | Veredito |
|---|---|---|
| 1 | Autorização / IDOR | ✅ Sem controle de acesso novo (D67/D68). `requireAdminContext` fora do try/catch nas 4 actions, com gate de 2FA. Não há id de tenant a escopar: o dado é global de propósito. A parede cross-app é o GRANT, provado |
| 2 | Secrets | ✅ Nenhum secret novo. `stripeMode` guarda `"test"`/`"live"`, nunca a chave. Nada em `NEXT_PUBLIC_`. Sem `.env` tocado pelo sprint |
| 3 | Validação / injeção | ✅ Zod em toda borda (4 actions). Sem `$queryRaw*` (guard `check-admin-access.mjs` verde). `periodo` da URL sob regex antes de virar `Date`. Fuzz de 42 entradas em `centavosDeTexto`, sem ReDoS |
| 4 | Auth / sessão | ✅ Herdada, sem mudança. F1-gate reexige 2FA no servidor |
| 5 | XSS | ✅ Zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` na aba. Texto livre (`description`, `supplier`, `voidReason`, `partner`, `note`) escapado por React |
| 6 | Dependências | ➖ Sem dependência nova no sprint. `pnpm` quebrado (restrição declarada) → `npm audit` não rodado; fora do delta deste sprint |
| 7 | Rate limiting | 🔵 3/3 escritas com teto e namespace próprio; a leitura sem — **B143** |
| 8 | Headers / CSP | ➖ Herdados, sem mudança no sprint |
| 9 | Upload / SSRF | ➖ Não aplicável: a aba não sobe arquivo nem busca URL de usuário. (A busca de faturas do Stripe seria a única saída de rede, e não existe — **B141**) |
| 10 | LGPD / exposição | ✅ Sem PHI. Sem dado de clínica. `select` explícito e enxuto, sem `createdByAdminId`/`createdAt` no payload do cliente. Único dado pessoal: `PartnerPayout.partner` (nome de sócio), que a trilha **não** grava — só `payoutId` e `amountCents` |

---

## 9. Definition of done deste gate

- [x] 10 áreas percorridas na ordem
- [x] Cada achado com prova executada, não com suspeita
- [x] Zero 🔴 → nenhum precisa de decisão do dono
- [x] Nenhuma correção aplicada — outros dois gates rodam na mesma árvore; este
      gate **reporta**
- [ ] Reteste dos fixes: pendente, os cinco achados estão abertos

## 10. Resumo executivo (para o dono)

1. **A parede do banco funciona, e está provada.** O runtime das clínicas não
   consegue nem *ler* a contabilidade da Zyma — testei e o banco recusou com
   "permission denied". Das 63 tabelas, essas duas são as únicas fechadas.
2. **Ninguém consegue digitar receita à mão.** Tentei pelos seis caminhos
   possíveis e todos foram recusados. O número de faturamento só pode vir do
   Stripe, que era o ponto da sua decisão.
3. **Mas a receita do Stripe ainda não entra por lugar nenhum** — o código foi
   escrito e não foi ligado a nenhum botão. Enquanto isso, a aba mostra custo e
   nunca mostra faturamento.
4. **O aviso de "modo de teste" está com a lógica ao contrário** do que o painel
   de cupons já fazia certo: em vez de avisar por padrão e calar quando tem
   certeza de que é dinheiro real, ele cala por padrão. Se o valor vier com
   qualquer variação inesperada, número de teste aparece sem aviso — que é
   exatamente o que você pediu para não acontecer.
5. **Nada aqui é explorável de fora.** Nenhum risco 🔴; nenhuma senha, dado de
   paciente ou dado de clínica exposto. Os quatro itens acima são para fechar
   antes do `done` do sprint, não para segurar o lançamento.
