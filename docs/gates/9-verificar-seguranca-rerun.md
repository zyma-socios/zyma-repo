# Gate `verificar-seguranca:piso` — Sprint 9, **RERODADA** (feature 9.2 ligada)

- **Data**: 2026-08-13 → **2026-08-14** (a rerodada começou logo após o commit,
  às 23h50, e atravessou a meia-noite — os achados novos entram no `BUGS.md`
  com data **14/08**)
- **Auditor**: `security-auditor` (skill `verificar-seguranca`, modo auditar)
- **Escopo**: a **superfície NOVA** do commit `df0b9b1` — a server action de
  importação, o componente cliente que a dispara, e os consertos que os três
  gates do sprint 9 aplicaram. O que a rodada anterior já provou **não foi
  refeito** (ver §0.2)
- **Árvore**: branch `dev`, commit `df0b9b1dcd6fcdb3ada6d5561e6b1519f5b4514d`
- **Relatório anterior**: `docs/gates/9-verificar-seguranca.md` (🟢, dois 🟡 e
  dois 🔵) — esta rerodada é a que **aquele relatório exigiu**, no item (2) da
  correção do B141
- **Banco**: nenhum comando executado. Toda prova é por execução em memória
  (Vitest, dublês) ou leitura de código. Nada foi escrito em banco nenhum
- **Veredito**: 🔴 **REPROVA** — **dois 🔴** (B172, B173) e **dois 🔵** (B174,
  B175). Nenhum é explorável de fora nem expõe dado pessoal, clínico ou
  credencial; os dois bloqueiam o `done` do sprint e os dois têm conserto curto
- ⚠️ **Convergência com o `evaluator`**, que rodou na mesma árvore e na mesma
  noite: o achado da classificação do erro de permissão do Stripe foi encontrado
  pelos **dois gates de forma independente e com a mesma prova**. Ele abriu como
  B180 e cedeu o número; o ID canônico é o **B172**. Pelo eixo de segurança
  isolado eu o classifiquei 🟡 (falha fechado, não vaza); vale o **🔴** dele,
  porque reprova um acceptance criterion literal da 9.2 — entre duas leituras da
  mesma evidência prevalece a mais grave. Registro a divergência em vez de
  achatá-la

---

## 0. Por que esta rerodada existe, e o que ela cobre

### 0.1 A condição de reescalação disparou

A rodada anterior registrou (§0, "A condição de reescalação, que ainda não
disparou"): quando a 9.2 ganhasse chamador, entrariam **ampliação de escopo da
chave restrita** e **dado de faturamento em trânsito**. O `df0b9b1` escreveu esse
chamador — `importarReceitaAction()` — mais um endpoint de escrita novo
(server action) e um componente cliente.

**O piso continua sendo piso.** A única porta de escalação que a `gates_razao`
prevê é *"se a decisão da P-de-RBAC fizer esta aba ter visibilidade restrita"*, e
a D68 (`visibilidade`) manteve a aba visível a todo `AdminUser`. A action nova
não introduz nenhuma checagem de autorização além do `requireAdminContext()` que
as outras quatro já usam. **Não há controle de acesso novo** → a área 1 não é
tocada. As outras três portas seguem fechadas, e reconferi as duas que a
superfície nova podia abrir:

| Porta | Estado | Prova |
|---|---|---|
| Dado de pagamento de terceiro | **ausente** | `listarFaturasPagas` traz `stripeCustomerId` na `FaturaPaga`, mas ele **morre na fronteira**: `importarReceitaDoStripe` não o aceita na assinatura de entrada, não o grava e não o devolve. Provado por sonda (§2) |
| PHI / dado clínico | ausente | `check-admin-access.mjs` roda **verde** nesta árvore (*"@repo/db só no helper, models dentro do allowlist, sem SQL cru nem dado clínico"*) |

### 0.2 O que NÃO foi reauditado (já provado na rodada anterior)

Migration e `REVOKE ALL` das duas tabelas · GRANT por coluna do estorno ·
ausência de caminho para RECEITA manual · o índice único parcial de
`externalRef` · a bateria de 42 entradas hostis em `centavosDeTexto` ·
`requireAdminContext` fora do try/catch nas quatro actions antigas. Nada no
`df0b9b1` toca `packages/db/`, `business-data-access.ts` nem
`grant-admin-write.sql` — o commit não altera uma linha desses três.

### 0.3 Reprodução

As provas de execução vieram de duas sondas temporárias, montadas sobre os
dublês que o próprio sprint já tem (`financeiro-acoes.test.ts`) e **apagadas ao
fim do gate** — o harness do projeto não foi poluído. O que cada uma provou está
citado abaixo com a saída literal. A receita para refazer está em cada achado do
`docs/BUGS.md`.

---

## 1. `importarReceitaAction()` — a superfície principal

### ✅ `requireAdminContext()` está fora do try/catch

`finance.ts:233`. É a **primeira** instrução da função e está acima do `try`, como
nas outras quatro (l.82, 126, 168, 312). O motivo continua correto: ele sinaliza
ausência de sessão com `redirect()`, que no Next é exceção de controle — engoli-la
num `catch` transformaria "sem sessão" em "erro interno" **e continuaria a
execução**. O gate de 2FA vem junto (`admin-context.ts`, `twoFactorEnabled === true`).

### ✅ A action não recebe entrada

`importarReceitaAction()` não tem parâmetro. Não há corpo a validar, e portanto
não há superfície de injeção pelo chamador — a única entrada externa da operação
é a **resposta do Stripe**, que é tipada pelo SDK e reduzida a seis campos em
`FaturaPaga`.

### ✅ A mensagem do Stripe NÃO vaza id de cliente, chave, `requestId`, stack nem caminho

Esta era a pergunta central do escopo, e a resposta é **não vaza** — provado
ponta a ponta, não por leitura. A sonda fabricou o erro com a **fábrica real do
SDK** (`Stripe.errors.StripeError.generate`, que é o `generateV1Error` do pacote
instalado, `stripe@22.3.1`), com um corpo carregando tudo o que não pode chegar à
tela:

```
mensagem do SDK: "The provided key 'rk_test_51Nx0**SEGREDOsuperSecreto' does not have
                  the required permissions for this endpoint. (customer cus_SEGREDO123)"
requestId: req_ABC123 · statusCode: 403
```

O que chega ao componente cliente:

```
[sonda 1a] chega à tela → "Falha ao ler a lista de faturas pagas no Stripe."
[sonda 1b] 401 →          "Falha ao ler a lista de faturas pagas no Stripe."
```

Sem `rk_test_`, sem `cus_`, sem `req_`, sem caminho de arquivo, sem stack. O
mecanismo é sólido por construção e não por sorte: `comoErroDoAdmin` **descarta**
a mensagem do SDK e cria um `StripeAdminError` com texto **fixo**, preservando o
original só em `cause` (que vai para o Sentry via `capturarFalha`, com
`scrubContext`). Todos os `StripeAdminError` alcançáveis por este caminho têm
mensagem literal — nenhum interpola dado.

### ⚠️ Mas o erro **também não diz a permissão que falta** — e deveria (B172)

O mesmo experimento provou o outro lado. O código tem um helper
(`comoErroDeLeituraDeFatura`, `stripe-admin.ts:211`) cujo propósito declarado é
nomear `invoices.read` para quem estiver de plantão. Ele é guardado por
`if (erro.kind !== "auth") return erro;` — e **`kind` nunca vira `"auth"`** para um
erro real de permissão do Stripe:

```
[sonda 1a] erro do SDK → {"type":"StripePermissionError","rawType":"invalid_request_error","statusCode":403}
[sonda 1c] kind → invalid | message → "Falha ao ler a lista de faturas pagas no Stripe."
```

Detalhe em §3. **Não é vazamento** — é a mitigação registrada no `AGENTS.md`
falhando em silêncio.

### ✅ O caminho de erro desconhecido não vaza detalhe

`finance.ts:269-274`: `capturarFalha` sem metadado do erro, e string fixa para a
tela. A sonda com `Error("ECONNRESET no socket 0x1f")` confirmou que nada do
texto original atravessa. **Mas a frase que ele devolve mente em um cenário** —
§4.

### ✅ Reentrância e CSRF

O botão usa `loading`, não `disabled`, e guarda a reentrância com
`if (isPending) return;` (`importar-receita-button.tsx:37`) — a mesma receita que
o B161 estabeleceu. Duplo clique é inofensivo de qualquer forma: quem impede a
duplicata é o índice único parcial no banco, não o teto nem a UI. Server action
do Next 16 carrega a checagem de origem embutida; nada novo aqui.

---

## 2. O dado de faturamento em trânsito — o que grava e o que devolve

### ✅ `stripeCustomerId` não é gravado nem devolvido

Provado por execução com uma fatura carregando `customer: "cus_SEGREDO123"`:

```
[sonda 1d] devolvido à tela → {"criados":1,"jaExistiam":0,"varreduraCompleta":true,"modo":"test"}
[sonda 1d] gravado no banco → {"kind":"RECEITA","category":"ASSINATURA","amountCents":12900,
                               "currency":"BRL","competenceDate":"…","cashDate":"…",
                               "source":"STRIPE","externalRef":"in_1","stripeMode":"test",
                               "createdByAdminId":"adm_1"}
```

A fronteira que segura é a **assinatura de entrada** de `importarReceitaDoStripe`
(`business-data-access.ts:3168-3180`): ela declara cinco campos e `stripeCustomerId`
não está entre eles. É a forma certa — não dá para gravar por engano o que a
função não aceita.

A trilha (`finance.revenue_imported`) guarda só contagens e o modo:
`{criados, faturasLidas, semValor, varreduraCompleta, modo}`. Nenhum id de fatura,
nenhum valor individual, nenhum cliente.

### ✅ `ReceitaSincronizada.modo` é aceitável de expor

`modo` é `"test"` ou `"live"`, derivado do **prefixo** da chave por
`stripeKeyMode()` — a chave em si nunca sai do servidor. O mesmo par já viaja ao
cliente desde o sprint 4 (`listCoupons` → `CouponModeBadge`), então não é classe
nova de exposição, e é exatamente o que a D68 **obriga** a mostrar (*"a tela é
OBRIGADA a dizer quando o número veio de modo de TESTE"*).

O uso no cliente é **fail-closed**, e isso importa mais que o campo:
`importar-receita-button.tsx:86` pergunta `feito.modo !== "live"` — só `live`
autoriza silêncio. Mesma polaridade do conserto do B140. Registro sem abrir
achado: o campo é tipado `string` e não `StripeKeyMode`, então o contrato não
impede um terceiro valor no futuro; como as duas pontas erram para o lado de
avisar, um valor inesperado produz aviso a mais, nunca a menos.

### ✅ Fatura de valor zero, moeda e duplicata

Sem mudança desde a rodada anterior (o arquivo não foi tocado): filtro `> 0`
antes do `createMany`, descarte contabilizado em `semValor`, `skipDuplicates`
aproveitando o índice único parcial. O `ignoradosPorMoeda` continua sendo exibido
com destaque grave.

---

## 3. A ampliação de escopo da chave restrita

### 3.1 O que precisa ser configurado no dashboard do Stripe (ação do dono)

Somando ao que o `AGENTS.md` já registra em **pendências estruturais** e ao
**B80**, a chave restrita de produção do painel (`STRIPE_ADMIN_RESTRICTED_KEY`)
precisa, **antes de o painel ver produção**:

| Permissão | Por quê | Quem chama |
|---|---|---|
| **Subscriptions: Write** | pausar/retomar cobrança na suspensão | `pausarCobrancaDaAssinatura` / `retomarCobrancaDaAssinatura` (sprint 8) |
| **Invoices: Read** ⟵ **novo neste sprint** | ler faturas PAGAS para saber quanto entrou (D68) | `listarFaturasPagas` (sprint 9) |

Duas confirmações no mesmo passo:

1. **`Invoices: Read` basta — não é preciso `Customers`.** `listarFaturasPagas`
   chama `stripe.invoices.list({status:"paid", created, limit})` **sem `expand`**,
   então o `customer` volta como string de id e nenhuma leitura de Customer
   acontece. Conferido no código (`stripe-admin.ts:1386-1391`) e coerente com o
   `stripeCustomerId` nunca sair da fronteira (§2).
2. **Confirmar que a chave não ganhou escrita em Invoices nem acesso a
   Customers/Charges/Payouts/Refunds** — o least-privilege da D8. O código não
   usa nenhum desses.

Depois de mexer, **atualizar `docs/specs/SEGURANCA-ADMIN.md` (seção "Condição de
produção NOVA — Stripe restricted key least-privilege")**, que hoje lista só
`Prices`, `Products` e `Subscription Schedules` e **passaria a mentir**, mais o
docblock de `apps/admin/lib/stripe-admin.ts`.

### 3.2 O código falha de forma SEGURA enquanto a permissão não existir? **Sim.**

Provado: com o 403 do Stripe, `importarReceitaAction` devolve `ok:false` e
`h.entradas` fica com **zero** linhas. A ordem é a certa — a leitura remota
acontece **antes** de qualquer escrita local, então a falta da permissão não
produz lançamento parcial nem lançamento nenhum. Fail-closed confirmado.

### 3.3 🟡 O que NÃO funciona: o erro não nomeia a permissão (B172)

`classificarErroStripe` (`stripe-admin.ts:139-181`) testa `e.rawType` num `switch`
**antes** de olhar `statusCode` e `type`. O SDK instalado transforma HTTP 403 em
`StripePermissionError` mas preserva `rawType = "invalid_request_error"` (a API v1
do Stripe não tem tipo próprio de permissão — permissão e parâmetro inválido
compartilham o mesmo `type`). Resultado: o `case "invalid_request_error"` casa
primeiro e devolve `"invalid"`; os dois ramos que existem para pegar isto —
`e.type === "StripePermissionError"` e `statusCode === 401/403` — ficam **abaixo
do switch e nunca são alcançados** para um erro que traga `rawType`.

Consequência: os **dois** helpers de permissão do arquivo são código morto na
prática.

```
[sonda 1a] importar → "Falha ao ler a lista de faturas pagas no Stripe."   (sem `invoices.read`)
[sonda 1e] pausar   → "Falha ao pausar a cobrança no Stripe."              (sem `subscriptions.write`)
```

A segunda linha é o **B80**, que afirma textualmente *"O erro do painel já nomeia
a permissão que falta"* — e não nomeia. O sprint 9 não criou o defeito: ele
**copiou o helper** e herdou a armadilha, que é o padrão B42/B124 desta base
(reusar a forma sem reexercer a garantia).

O 401 (chave inválida ou revogada) cai no mesmo buraco: o Stripe também responde
`invalid_request_error` para chave inválida.

**Isso não abre risco de dado** — falha fechado e não vaza. O que se perde é a
única mitigação que o projeto construiu para uma pendência que ele sabe que vai
morder no primeiro uso em produção. Por esse eixo eu classificaria 🟡; ficou 🔴
por convergir com o **B180 do `evaluator`**, que o reprova como acceptance
criterion literal da 9.2 (*"Chave sem permissão de ler fatura falha NOMEANDO a
permissão que falta"*) — ver a nota de convergência no cabeçalho.

---

## 4. 🔴 A importação grava sem trilha quando a auditoria falha (B173)

**Invariante 8 do `AGENTS.md`**: *"Auditoria do admin é fail-closed: sem
`recordAdminAudit`, sem dado."* O `AGENTS.md` é explícito sobre a severidade:
*"Quebrar qualquer uma é bug 🔴, não escolha de implementação."*

As outras três escritas do Financeiro honram a invariante pela transação:
`criarLancamento` (`:3266`), `estornarLancamento` (`:3330`) e `registrarRepasse`
(`:3356`) todas fazem `prisma.$transaction(async (tx) => { …; recordAdminAudit(…, tx) })`.
As leituras honram pela **ordem** (`readLancamentosDoPeriodo:3433` audita antes de
ler). `importarReceitaDoStripe` (`:3190-3217`) **não faz nem uma coisa nem outra**:
`createMany` fora de transação, `recordAdminAudit` depois, sem `tx`.

Enquanto a função era código morto (B141), isso não tinha consequência. O
`df0b9b1` ligou o botão. Sonda, com a mesma sabotagem que o sprint já usa
(`h.falhaAuditoria`):

```
[CONTROLE] lançamento manual + trilha que falha → r.ok=false, entradas=0   (desfaz, correto)
[ACHADO]   importação      + trilha que falha → entradas=2, trilha=0
           mensagem à tela → "Não foi possível importar a receita do Stripe.
                              Nenhum lançamento foi criado."
```

Duas linhas de RECEITA entraram no livro-caixa append-only, sem uma linha de
trilha, e **a tela afirma o contrário do estado do banco**. A frase não é
detalhe: ela é o que decide o que a pessoa faz em seguida.

E o encobrimento é de segunda ordem — o clique seguinte não revela nada:

```
[2º clique] → {"criados":0,"jaExistiam":1,…}   → "Nenhuma fatura nova — o relatório já estava em dia."
```

Ou seja: a receita **está** lançada, sem autor na trilha, e as duas telas que a
pessoa vê dizem que não está. Num livro que três sócios usam para decidir
repasse.

Registro o que **não** é: não é explorável por quem não tem sessão de `AdminUser`
com 2FA; não expõe dado pessoal, clínico ou credencial; o `createdByAdminId` da
própria linha preserva a autoria no registro (é a `AdminAuditLog` que fica cega).
E o `createMany` é uma instrução só — não há lançamento pela metade.

**Conserto** (três linhas, sem mudança de comportamento observável): envolver
`createMany` + `recordAdminAudit` em `prisma.$transaction` e passar o `tx`,
exatamente como as três irmãs. Mais a trava que falta (§6.2).

---

## 5. Os tetos novos são coerentes com a régua do painel?

### ✅ Leitura do painel — `ADMIN_COUPON_LIST_LIMIT` (120/min). Coerente.

É literalmente o teto que as outras listas do painel usam, e o raciocínio do B143
está certo no docblock: o custo aqui não é banco, é a linha `finance.viewed` numa
tabela append-only que ninguém pode limpar. O teto está **antes** do
`PeriodoSchema.safeParse` (`finance.ts:326` antes de `:330`), então uma enxurrada
de períodos malformados também é contida.

### ✅ Importação — `ADMIN_COUPON_RECONCILE_LIMIT` (12/min). Coerente, com a aritmética à vista.

A escolha merece conferência porque a importação é uma **escrita**, e toda outra
escrita do painel usa `ADMIN_COUPON_WRITE_LIMIT` (10 em 5 min). A régua real do
`rate-limit.ts` para leitura cara é a **cota Stripe compartilhada com o checkout
dos clientes**, e por esse critério o número casa:

| Operação | Teto | Páginas por chamada | Requests Stripe/min |
|---|---|---|---|
| Reconciliação de cupons (sprint 4) | 12/min | 5 × 2 lados = 10 | ≤ 120 |
| **Importar receita (sprint 9)** | **12/min** | **10** | **≤ 120** |

Mesma exposição da operação já aceita. E o teto **não** é a defesa contra
duplicata — o docblock diz isso explicitamente, e está certo: a defesa é o índice
único. Não abro achado.

### ✅ Namespace

`financeiro:importar:<adminUserId>` e `financeiro:painel:<adminUserId>`
(`finance.ts:73`) — baldes próprios, chave pelo **admin e nunca pelo IP**, como o
resto do painel.

---

## 6. Algum conserto reintroduziu algo já fechado?

### 6.1 Os seis consertos, conferidos um a um

| Conserto | Verificação |
|---|---|
| **B140** (selo fail-closed) | ✅ **Correto nos quatro ramos.** Sonda em jsdom: `stripeMode: null` → "origem não confirmada"; `"Test"` (desconhecido) → idem; `"live"` → nada; `MANUAL` com `stripeMode` sujo → nada (o `source` guarda). A polaridade agora casa com `CouponModeBadge` do sprint 4 |
| **B130** (mês do calendário) | ⚠️ Fecha o **mês** e deixa o **ano** — ver §6.3 (B174) |
| **B142** (mensagem de data em pt-BR) | ✅ `dataSchema("Data do consumo (competência)")` etc. Nomeia o campo, em português. Não vaza nada |
| **B143** (teto na leitura) | ✅ Aplicado, com o teto certo e na ordem certa (§5) |
| **B144** (`centavosDeTexto("0")`) | ✅ `return total > 0 ? total : null`. A prévia e o botão passam a contar a mesma história; o `CentavosSchema` no servidor continua sendo a defesa real |
| **B133** (fallback do período) | ✅ `page.tsx:47-49` aplica o fallback de verdade **e** a action continua validando por conta própria — a borda não delegou a guarda ao chamador |

### 6.2 🔵 O que o conserto do B140 **não** trouxe: a trava (B175)

A rodada anterior nomeou o buraco: *"Nenhum [teste] cobre `source: "STRIPE"` com
`stripeMode: null`, nem um valor desconhecido"*. O **código** foi consertado; o
**teste** não. `financeiro-lista.test.tsx` continua com exatamente dois casos —
`"test"` (l.189) e `"live"` (l.204). Reverter a polaridade hoje mantém a suíte
verde, que é o padrão do B124 na forma mais literal. Mesma coisa para a action
nova: sete testes, nenhum sobre o teto e nenhum sobre a trilha que falha (o
buraco por onde o B173 passou).

### 6.3 🔵 `PeriodoSchema`: o transbordo fechou pelo mês e ficou aberto pelo ano (B174)

O `refine` confere `mes >= 1 && mes <= 12` e ignora o ano. `\d{4}` aceita `0050`,
e `Date.UTC` mapeia ano 0–99 para 1900+:

```
[sonda 3] "0050-03" → aceito → janela 1950-03-01T00:00:00.000Z … 1950-04-01T00:00:00.000Z
[sonda 3b] "0000-01" → aceito → janela 1900-01-01T00:00:00.000Z
```

Mesma classe do B130 — silêncio do `Date.UTC` — no mesmo `refine`, no mesmo
commit. Impacto real é baixo (a janela não tem linha, a tela mostra vazio), mas a
trilha `finance.viewed` grava uma janela de 1950 e o rótulo do mês diverge do que
foi pedido. 🔵.

---

## 7. Achados

| ID | Sev | Onde | O quê |
|---|---|---|---|
| **B172** | 🔴 | `stripe-admin.ts:139-181, 211, 222` | `classificarErroStripe` decide pelo `rawType` antes do status: erro real de permissão do Stripe (403, `StripePermissionError`, `rawType: invalid_request_error`) vira `"invalid"`, nunca `"auth"` — e os dois helpers que nomeiam `invoices.read` e `subscriptions.write` ficam inalcançáveis. O B80 afirma que o erro nomeia a permissão; não nomeia. **Convergiu com o B180 do `evaluator`** (que cedeu o número); 🟡 pelo eixo de segurança, 🔴 pelo acceptance criterion |
| **B173** | 🔴 | `business-data-access.ts:3190-3217` | `importarReceitaDoStripe` grava o livro-caixa **fora** de transação com a trilha (as três irmãs usam `$transaction`): trilha que falha deixa a receita gravada, sem auditoria, e a tela diz "Nenhum lançamento foi criado". Quebra a invariante 8 do `AGENTS.md`. Inerte enquanto era código morto; o `df0b9b1` ligou o botão |
| **B174** | 🔵 | `packages/contracts/src/company-ledger.ts:177-183` | O `refine` do B130 confere o mês e não o ano: `0050-03` passa e a janela vira março de **1950** |
| **B175** | 🔵 | `financeiro-lista.test.tsx:176-209` · `financeiro-acoes.test.ts:660-754` | As travas que faltam: o ramo fail-closed do selo (`null`/desconhecido), o teto da importação e a trilha que falha na importação — os três ramos onde os achados moram |

Detalhamento, prova e correção pronta: `docs/BUGS.md`.

**Dois 🔴.** Nenhum dos dois é explorável de fora, e nenhum expõe dado pessoal,
clínico ou credencial: o B173 é quebra de invariante interna com efeito sobre o
registro do dinheiro; o B172 é a mitigação da pendência de credencial falhando em
silêncio. Os dois bloqueiam o `done` do sprint.

---

## 8. As 10 áreas — cobertura desta rerodada

| # | Área | Veredito |
|---|---|---|
| 1 | Autorização / IDOR | ✅ Sem controle de acesso novo (D68 manteve a aba aberta a todo `AdminUser`). `requireAdminContext()` fora do try/catch nas **cinco** actions, com gate de 2FA. Sem tenant a escopar: o dado é da empresa. A parede cross-app continua sendo o GRANT, provado na rodada anterior e não tocado por este commit |
| 2 | Secrets | ✅ Nenhum secret novo. `modo` carrega `"test"`/`"live"` derivado do prefixo, nunca a chave; provado que a mensagem de erro não devolve `rk_test_*`. Nada em `NEXT_PUBLIC_`. Nenhum `.env` tocado |
| 3 | Validação / injeção | ✅ A action nova **não recebe entrada**. `PeriodoSchema` agora roda também em `page.tsx`, antes da action, e a action continua validando por si (B133). Sem `$queryRaw*` (guard verde). ⚠️ Uma borda do período segue frouxa no ano (**B174**) |
| 4 | Auth / sessão | ✅ Herdada, sem mudança. F1 (2FA) reexigido no servidor |
| 5 | XSS | ✅ Zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` nos arquivos novos. O texto de erro do botão é filho de JSX (React escapa) e vem de string fixa |
| 6 | Dependências | ➖ Nenhuma dependência nova no commit (`package.json` intocado) |
| 7 | Rate limiting | ✅ 4/4 escritas com teto e namespace próprio; a leitura ganhou o dela (B143). Aritmética da coerência em §5. 🔵 sem trava de teste (**B175**) |
| 8 | Headers / CSP | ➖ Herdados, sem mudança |
| 9 | Upload / SSRF | ✅ A saída de rede **passou a existir** (`stripe.invoices.list`) e é para host fixo do SDK, sem URL de usuário em lugar nenhum. Sem upload |
| 10 | LGPD / exposição | ✅ Sem PHI. `stripeCustomerId` provado morrendo na fronteira: não grava, não devolve, não entra na trilha. A trilha da importação guarda só contagens e o modo. Único dado pessoal do sprint segue sendo `PartnerPayout.partner` (nome de sócio) |

---

## 9. Definition of done deste gate

- [x] 10 áreas percorridas, focadas na superfície nova
- [x] Cada achado com prova **executada** (sondas com o SDK real e com os dublês
      do próprio sprint), não com suspeita
- [x] A pergunta do vazamento respondida com experimento hostil — **não vaza**
- [x] O que precisa de configuração no Stripe registrado, com o que confirmar
      junto e os dois docs que passariam a mentir
- [x] Sondas temporárias apagadas; harness do projeto intocado
- [ ] **Dois 🔴 em aberto** (B172, B173) — precisam do conserto ou de decisão
      registrada do dono, com data e responsável
- [ ] Reteste dos fixes: pendente, os quatro achados estão abertos
- [x] Nenhuma correção aplicada por este gate (reporta; não conserta)

---

## 10. Resumo executivo (para o dono)

1. **O botão novo não vaza nada.** Tentei com um erro do Stripe carregando a
   chave, o id do cliente e o caminho do arquivo dentro da mensagem: o que chega
   à tela é uma frase fixa em português. Nem o id do cliente nem o valor pago por
   cliente são gravados aqui — só o total.
2. **🔴 Um problema para consertar antes de fechar o sprint.** (Este é meu; o
   item 3 abaixo é o outro 🔴, achado também pelo avaliador.) Se a gravação do
   "quem fez" falhar no meio da importação, a receita **fica** lançada e a tela
   diz que **nada** foi lançado — e clicar de novo diz "já está tudo em dia". As
   outras três operações do Financeiro já fazem certo (ou entra tudo, ou não
   entra nada); só a importação ficou de fora. Conserto de três linhas.
3. **🔴 Falta uma permissão no Stripe, e a mensagem de erro que ia te avisar não
   funciona.** Antes de produção a chave restrita precisa de **Invoices: Read**
   (a nova) e **Subscriptions: Write** (a que já estava pendente). O painel
   *deveria* dizer o nome da permissão quando o Stripe recusa — provei que ele
   não diz, nem para a receita nem para a suspensão. Isso vira meia hora de
   investigação errada no dia em que acontecer.
4. **Sem a permissão, nada quebra pela metade.** A importação falha antes de
   gravar qualquer coisa. O relatório fica sem receita, não com receita errada.
5. **Nada aqui é explorável de fora.** Ninguém sem sessão de admin com 2FA chega
   perto. Nenhum dado de paciente, de clínica ou senha foi exposto.
