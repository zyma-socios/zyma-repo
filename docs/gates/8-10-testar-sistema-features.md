# Sprints 8 e 10 · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Branch / commit** | `feat/admin-s8-suspensao` · `d74303b` |
| **Veredito** | 🔴 **reprova** — o sprint 8 passa (a rodada de correção de 11/08 fecha os critérios dele, verificado por execução e por sonda no catálogo); o **sprint 10 reprova** por **B91** e **B90**, os dois reproduzidos em teste |
| **Escopo** | Sprint 8 (features 8.1–8.4, suspensão de clínica) e Sprint 10 (features 10.1–10.3, linha do tempo do cliente) — construídos na MESMA branch |

**Por sprint:**

| Sprint | Veredito | Por quê |
|---|---|---|
| 8 — Suspensão de clínica | 🟢 **passa** | Os 4 achados 🔴 da rodada de 10/08 estão fechados e provados por execução. Seguem abertos só os dois já registrados e conhecidos: **B80** (permissão da chave do Stripe — configuração, não código) e a segunda metade do **B83** (tela de reconciliação — feature, precisa de decisão de escopo) |
| 10 — Linha do tempo do cliente | 🔴 **reprova** | **B91** 🔴 — a compra de assento, que é o pedido literal que originou o sprint, **nunca vira evento**: `syncSeatQuantity` grava a nossa cópia antes de o webhook chegar, e o diff enxerga dois estados iguais. **B90** 🟡 — a paginação perde evento em silêncio quando duas linhas empatam no instante em cima da borda da página, o que o critério "nenhum teto silencioso" proíbe. **B92** 🟡 — a aba afirma uma data de início do registro que já não é verdade |

---

## ⚠️ Duas ressalvas de método, antes dos números

**1. Os números são POR PACOTE, não por turbo.** O `pnpm` está quebrado nesta
máquina, então `turbo test` não roda. Cada suíte foi executada pelo bin local do
próprio pacote (`./node_modules/.bin/vitest run`) e o `tsc` por
`node ../../node_modules/typescript/bin/tsc --noEmit`. O total é soma manual.

**2. A árvore se moveu DURANTE o gate — de novo.** Exatamente o que a
`observacao_de_processo` do sprint 8 registrou em 10/08. Enquanto este gate
rodava, outro agente escreveu na mesma working tree:

- `apps/admin/test/timeline-paginacao-sabotagem.test.ts` apareceu (23 testes,
  gate `testar-sistema:falhas` do sprint 10) — e ele **acha o mesmo defeito de
  paginação que o B90**, por outro caminho. Dois gates independentes chegando ao
  mesmo lugar é sinal, não coincidência; a **sobreposição precisa ser
  reconciliada antes do PR**, como aconteceu com os três arquivos de suspensão;
- `_components/timeline.tsx` ganhou um `aria-label` na `<nav>` (gate de
  acessibilidade). **Nenhuma linha de código de produção foi tocada por ESTE
  gate** — o portão duro do `qa-tester` foi respeitado.

Os números abaixo são do snapshot das **17h41**, já com os arquivos do outro
gate dentro (`timeline-paginacao-sabotagem.test.ts`,
`webhook-memoria-sabotagem.test.ts` e as edições em
`suspensao-sabotagem.test.ts`). **A árvore continuou se movendo depois disso** —
não adianta perseguir o alvo; o que este relatório garante é que, naquele
instante, os ÚNICOS vermelhos eram os 4 que este gate escreveu de propósito.

---

## Números

| Pacote | Testes | Estado |
|---|---|---|
| `apps/admin` | 696 (34 arquivos) | **694 verdes, 2 vermelhos** — os 2 são a reprodução do B90, vermelha de propósito |
| `apps/web` | 417 (37 arquivos) | **409 verdes, 2 vermelhos, 6 skipped** — os 2 são a reprodução do B91; os 6 skipped precisam de banco |
| `packages/contracts` | 316 | verdes |
| `packages/ui` | 77 | verdes |
| `packages/db` | 130 | 26 verdes, 104 skipped (precisam de banco) |
| `tsc --noEmit` | admin e web | **limpo nos dois** |
| `check-admin-access.mjs` | — | ✓ `@repo/db` só no helper, models no allowlist, sem SQL cru |
| `check-clinical-access.mjs` | — | ✓ nenhuma leitura fora de `clinical-access.ts` |
| `check-grants-vs-code.mjs` | — | ✓ 19 alvos concedidos (o B86 continua fechado) |
| `check-app-write-grants.mts` | — | ✓ contra o banco DEV real |

Tirando os 4 vermelhos que este gate escreveu para provar os dois achados, a
malha inteira está verde.

---

## O que este gate EXERCEU

### Sonda no catálogo do banco DEV (read-only, só `pg_catalog`)

Os critérios de banco do 8.1 e do 10.1 dizem "conferida por sonda". Foi rodada
uma sonda **exclusivamente de leitura** (`SELECT` em `pg_class`, `pg_policy`,
`pg_indexes`, `pg_enum`, `pg_roles`, `_prisma_migrations`). Nada foi criado,
alterado ou apagado, e nenhum comando com `--shadow-database-url`,
`migrate reset` ou `db push` foi executado.

| Item | `TenantSuspension` (8.1) | `SubscriptionEvent` (10.1) |
|---|---|---|
| Tabela existe | ✓ | ✓ |
| RLS `ENABLED` | ✓ | ✓ |
| RLS `FORCED` | ✓ | ✓ |
| Policies | ✓ exatamente 1 (`tenant_isolation`, `ALL`) | ✓ exatamente 1 (`tenant_isolation`, `ALL`) |
| Índice exigido | ✓ `UNIQUE … (tenantId) WHERE reactivatedAt IS NULL` — **parcial, como a `restricao_de_modelo` manda** | ✓ `(tenantId, occurredAt)` composto |
| Enum | ✓ `SuspensionReason` com **6/6** valores | ✓ `SubscriptionEventKind` com **7/7** valores |
| `zyma_app` | ✓ SELECT e **mais nada** | ✓ SELECT + INSERT, **sem UPDATE/DELETE** (append-only pelo banco) |

**A migration do sprint 10 está aplicada em DEV — e a data importa (ver B92):**
`20260811000000_subscription_event` foi aplicada em **13/08/2026 20:11 UTC**, não
em 11/08. E, pela rotina do AGENTS.md, **aplicar em dev não aplica em produção** —
o `migrate:prod` é passo manual e não há como verificá-lo daqui sem conectar em
produção, o que este gate não faz.

**Um susto que se resolveu:** a sonda achou DUAS linhas de
`20260810000000_tenant_suspension` em `_prisma_migrations`, a primeira com
`finished_at = null` e erro `42704` (o `zyma_admin` que não existe em dev, o
tropeço já registrado no próprio arquivo da migration). Ela tem
`rolled_back_at` preenchido — **alguém rodou `migrate resolve --rolled-back`
corretamente**, então o `migrate deploy` não fica travado com `P3009`. Nada a
fazer; fica registrado porque a próxima pessoa que olhar aquela tabela vai levar
o mesmo susto.

### Sprint 8 — os critérios que a rodada de correção precisava fechar

Este gate não repetiu o inventário de 10/08; ele foi atrás do que a rodada de
11/08 alegou ter consertado, e do que o pedido deste gate destacou.

**As duas portas que nunca fecham (8.2, D65).** É o ponto onde o B87 morava.

- A varredura de alcance (`app-context-suspensao.test.ts`) agora exige
  **exatamente seis** arquivos, e a página `ajustes/cobranca/page.tsx` está entre
  eles com `allowSuspendedTenant: true` **de verdade** (conferido no fonte, não
  só pela presença da string);
- `suspensao-porta-do-export.regressao.test.ts` (5 testes) está **verde** — o
  laço entre `/clinica-suspensa` e `/ajustes/cobranca` está desfeito;
- a tela `/clinica-suspensa` oferece **as duas** saídas: "Ir para a exportação →"
  (`/ajustes/cobranca`) e "Falar com o suporte →" (`/suporte`);
- ⚠️ **uma fragilidade que sobrou no teste, não no código:** o teste de
  regressão afirma `fonte.includes("allowSuspendedTenant")`. Ele passaria com
  `allowSuspendedTenant: false`. O valor está certo hoje; a trava não o
  fiscaliza. Está na lista de cobertura que falta, abaixo.

**A ordem entre os dois sistemas, nos dois sentidos (8.3).** Exercida por
execução em `suspensao-acoes.test.ts`, com log único onde Stripe e banco
escrevem na sequência real:

| Prova | Estado |
|---|---|
| SUSPENDER: Stripe **antes** do banco | ✓ |
| REATIVAR: banco **antes** do Stripe (ordem inversa) | ✓ |
| Pausa com `behavior: "void"`, nunca `keep_as_draft` | ✓ |
| Retomada com string vazia `""`, nunca `null` | ✓ |
| Nenhum dos dois CANCELA a assinatura | ✓ |
| Stripe fora ao suspender ⇒ banco intocado, clínica ativa | ✓ |
| Banco falha depois da pausa ⇒ `tenant.suspension_partial` com os dois ids + Sentry + tela com o estado real | ✓ |
| Timeout no `update` ⇒ `etapa: "stripe"` e `cobrancaPausada: "indeterminado"` (B83, primeira metade) | ✓ |
| Reativação retoma o `stripeSubId` da **linha** de suspensão, não da `Subscription` viva (B85) | ✓ |
| 404 no nosso id ⇒ pergunta pelo CLIENTE antes de concluir (B82), e cliente inexistente **não derruba** a operação (B89) | ✓ |
| Suspender duas vezes ⇒ 409 de negócio, mesma `idempotencyKey`, sem segunda pausa | ✓ |
| Carimbo novo (voltar e reconfirmar) ⇒ chave nova; pausar e retomar não dividem chave | ✓ |
| `caseRef` exige dígito e recusa narrativa; vazio vira ausência (B81) | ✓ |
| Nenhuma linha de trilha carrega texto que não seja código ou id (D62) | ✓ |
| Os dois e-mails diferem; `CONTA_DE_TESTE` não avisa a clínica | ✓ |
| B79 — `getApiContext` devolve **403 `tenant_suspended`**, e a tabela porta × bloqueio (`app-guard-cobertura.test.ts`) está verde | ✓ |
| B88 — a etapa 2 nasce com o botão `disabled` e só a caixa o habilita; voltar desmarca | ✓ (4 testes) |

Cobertura total sobre a suspensão: **140 testes** em quatro arquivos
(`suspensao-acoes` 55 · `suspensao-sabotagem` 53 · `suspensao-banco` 28 ·
`suspensao-confirmacao` 4), mais os do `apps/web`.

### Sprint 10 — o que passou e o que não passou

**Passou:**

- a **lista fechada de ações** faz o que promete. O `Record<AdminAuditAction,
  ClasseDaAcao>` sem chave opcional obriga o `tsc` a reprovar literal nova não
  classificada, e `timeline-acoes.test.ts` fecha o outro lado (nada terminado em
  `.viewed`/`.listed` pode ser fato). Contadas no fonte: **29 literais
  classificadas — 7 fato, 13 visita, 9 global** (a SPEC falava em 24 com 11
  leituras; a união cresceu desde então, e o exaustivo do TypeScript foi o que
  obrigou cada nova a ser classificada). **Nenhuma ação de leitura está marcada
  como fato**, inclusive a própria `client.timeline_viewed`, que a aba gera ao
  ser aberta e que se auto-poluiria;
- a **derivação por diff não grava quando nada muda** — 21 testes na função
  pura, incluindo os casos que mais enganam (`quantity` nulo ≠ zero assentos,
  `plan` ausente não apaga o plano, renovação só quando NADA mais mudou, ciclo
  andando para trás não é renovação);
- a **idempotência é herdada**: os `create` ficam dentro da mesma transação do
  `StripeEvent`, cujo id é PK, e o `existing` é lido dentro da transação antes do
  `upsert` — reentrega bate no unique e reverte tudo;
- o **`occurredAt` vem do `event.created` do Stripe**, não de `new Date()` — o
  Stripe reentrega por até três dias e datar pelo processamento poria um fato de
  terça no lugar de sexta.

**Não passou:** os três achados abaixo.

---

## Achados

### 🔴 B91 — a compra de assento não chega à linha do tempo (10.1)

O sprint nasceu de uma frase do dono: *"…ou se ela comprou um novo assento"*, e
a `restricao_de_modelo` explica que o `SubscriptionEvent` existe porque
`Subscription.quantity` é sobrescrito e o número anterior deixava de existir.

Comprar assento no produto é convidar ou promover um médico, e o caminho é
`syncSeatQuantity` (`apps/web/lib/billing.ts:166`), que faz **nesta ordem**:

1. `syncQuantity(...)` → `subscriptions.update` no Stripe, que **enfileira** o
   `customer.subscription.updated`;
2. `tx.subscription.update({ data: { quantity } })` — a nossa cópia, **já com o
   número novo**, commitada em milissegundos;
3. segundos depois (3,1 s medidos em dev, conforme o comentário do B69), o
   webhook chega e lê `existing.quantity` — **que já é o valor novo**.

O diff no passo 3 é **vazio**, e nenhum `SubscriptionEvent` nasce. A linha
"Comprou 1 assento — de 2 para 3" nunca aparece, e o número anterior não existe
em lugar nenhum: era exatamente o buraco que o model novo veio tapar.

O critério "webhook que não muda nada NÃO grava evento" está **literalmente
cumprido** — o defeito não é a derivação, é quem chega primeiro ao campo. Por
isso os 21 testes da função pura não pegaram: todos passam um `anterior` que
ainda é o estado antigo, que é o que aconteceria se o webhook fosse o único a
escrever. É a diferença entre testar a função e testar o caminho.

A mesma classe atinge `PLANO_ALTERADO` pela escrita otimista do B69
(`plan-change.ts:298`), com estrago menor: a fonte `PlanChangeIntent` ainda
mostra o **pedido** da clínica na aba. **Assento não tem fonte de reserva
nenhuma.**

**Reprodução:** `apps/web/test/subscription-events-escrita-local.test.ts`
(6 testes, 2 vermelhos de propósito). Os 4 verdes fixam as premissas antes da
acusação — que `syncSeatQuantity` escreve `quantity`, que escreve **depois** de
falar com o Stripe, e que o webhook é o **único** lugar que deriva evento.

---

### 🟡 B90 — a paginação da aba perde evento no empate de data (10.2)

`readClientTimeline` ordena o merge por data e **desempata por `id`** — e o
comentário no código nomeia o caso: *"dois eventos no mesmo milissegundo (um
webhook que carrega dois fatos)"*. O empate é conhecido e esperado:
`derivarEventosDaAssinatura` carimba **todos** os eventos de um mesmo webhook com
o mesmo `evento.criadoEm`, então um upgrade que muda assentos e plano nasce como
duas linhas rigorosamente simultâneas.

O cursor da página seguinte, porém, é **só a data** (`proximoCursor` = data do
mais antigo da página) e a query filtra por `lt: antesDe`. Quando o par empatado
cai **em cima da borda** — um entra como 25º, o gêmeo seria o 26º — a página 2
pede "estritamente anterior a T" e o gêmeo **nunca mais aparece**.

O desempate por `id` estabiliza a **ordem**, que era o sintoma visível; ele não
alcança o **cursor**. E `temMais` diz `true`: o operador clica em "Ver eventos
mais antigos" e o evento sumiu. É o teto silencioso que o critério proíbe, com o
agravante de a aba afirmar que há mais e depois não entregar.

**Reprodução:** `apps/admin/test/timeline-paginacao.test.ts` (4 testes, 2
vermelhos). Os verdes fixam a janela (25) e provam que **sem** empate na borda a
paginação funciona — o que localiza o defeito no empate e não na paginação em
geral. Medido: **30 de 31 eventos** visíveis nas duas páginas; some 1, sem aviso.
O segundo caso prova que o empate atravessa **fontes** (uma suspensão do painel e
um evento do Stripe no mesmo instante).

⚠️ O gate `testar-sistema:falhas` do sprint 10, rodando em paralelo, chegou ao
mesmo defeito por outro caminho
(`apps/admin/test/timeline-paginacao-sabotagem.test.ts`). **Reconciliar os dois
arquivos antes do PR.**

---

### 🟡 B92 — a aba afirma uma data de início que já não é verdade (10.3)

A `armadilha_de_retroatividade` do sprint está certa e o componente
`AvisoDeInicio` existe justamente por causa dela. Só que a data é **literal
escrita à mão** em `_components/timeline.tsx:368`:

> O registro do que a assinatura fez (assentos, plano, renovação) começou em
> **11/08/2026**.

A sonda mostra que `20260811000000_subscription_event` foi aplicada em **DEV** em
**13/08/2026** — dois dias depois. E, pela rotina do AGENTS.md, **migration em dev
não chega em produção sozinha**: o `migrate:prod` é passo manual, e o projeto já
teve duas migrations pendentes em produção por dias (B47 e o `searchKey` do
sprint 7). A data real de entrada em produção é, hoje, **desconhecida e futura**.

O efeito é pior que o silêncio que o aviso queria evitar: a aba afirma uma data
específica, então tudo que aconteceu entre a data afirmada e a data real de
corte é lido como **"não aconteceu nada"** — com a autoridade de uma frase que
diz exatamente onde o registro começa. O critério 10.3 pede que a aba diga "a
data de entrada"; ela diz uma data escolhida antes de a entrada acontecer.

**Não reproduzido em teste** de propósito: um teste que fixe a literal apenas
congelaria o valor errado. O conserto é de desenho (derivar a data do dado — por
exemplo o `MIN(occurredAt)` da tabela, ou uma constante alimentada pela data real
de aplicação), e a decisão de qual não é deste gate.

---

### 🔵 Higiene — `cobrancaRetomada = r.pausada`

`retomarCobrancaDaAssinatura` devolve `{ pausada: true }` quando a retomada deu
certo, porque reaproveita o tipo `PausaDeCobranca`. Em
`actions/suspension.ts:389` isso vira `cobrancaRetomada = r.pausada`, que lê
como o oposto do que significa. O comportamento está **certo** e coberto por
teste; o nome é uma armadilha para a próxima pessoa que ler o ramo de reativação
com pressa. Não vira linha em `BUGS.md`.

---

## Cobertura que FALTA (não é bug, é buraco)

Ordenado pelo que eu escreveria primeiro.

1. **`readClientTimeline` e `getClientTimeline` não têm um único teste.** É a
   função central do 10.2 e dois acceptance criteria dela estão **provados
   apenas por leitura de código**:
   - *"Eventos de OUTRA clínica nunca aparecem"* — o filtro por `tenantId` está
     nas três queries, mas nada reprova quem tirar um deles. É a prova de
     isolamento entre tenants, a mesma classe do IDOR;
   - *"A leitura da aba é auditada"* — `client.timeline_viewed` é gravada antes
     do `read`, sem teste. Vale notar que a auditoria está **antes** da leitura,
     então uma falha do `read` deixa a trilha dizendo que alguém viu o que não
     viu. Pode ser deliberado (fail-closed de auditoria, invariante 8 do
     AGENTS.md); não está escrito em lugar nenhum.
2. **A tela do 10.3 não tem teste nenhum.** `descreverEvento` é uma tradução com
   17 ramos e nenhum deles é exercido: agrupamento por dia no fuso de São Paulo
   (o projeto já carimbou hora errada em documento por causa disso — B9), o
   ramo `default` que mostra o código cru, e o estado vazio que distingue "nada
   aconteceu" de "não há mais nada antes deste ponto". É a função mais fácil de
   testar do sprint inteiro — pura, entra objeto, sai frase.
3. **O teste da porta do export aceita o valor errado.**
   `suspensao-porta-do-export.regressao.test.ts` verifica
   `includes("allowSuspendedTenant")`, então passaria com `: false`. A trava do
   B87 é mais frouxa do que o achado que a motivou.
4. **RLS nunca foi exercida sob papel `NOBYPASSRLS`**, nas duas tabelas novas —
   `zyma_admin` não existe em dev (confirmado pela sonda). O GRANT por coluna do
   8.1 e o `SELECT`-e-mais-nada do 10.1 só serão exercidos em produção. É o
   mesmo não-verificado do gate de 10/08, e continua de pé.
5. **Nada foi exercido em NAVEGADOR.** O painel exige 2FA TOTP sem autocadastro e
   não há sessão disponível. Tudo do **8.4** e do **10.3** que depende de olho
   humano — 375 px, dark mode, o selo nas duas listagens, a leitura das frases em
   sequência — segue **pendente, nunca aprovado**. Registrado com todas as letras
   porque o B87 do sprint 8 foi achado lendo o caminho, o que sugere que navegar
   acharia mais.
6. **`SubscriptionEvent` não tem teste de escrita.** A idempotência herdada da
   transação do `StripeEvent` é argumento de código, não execução: nenhum teste
   entrega o mesmo evento duas vezes e conta as linhas. Os 104 testes skipped do
   `packages/db` são os que precisariam de banco.

---

## Veredito de arquitetura (3 faixas)

**🟡 atenção — um gatilho, com dado e não com intuição.**

A leitura da aba dispara três queries em paralelo, cada uma buscando 26 linhas, e
funde no máximo 78 objetos em memória. Duas das três fontes têm índice que
atende a query exata:

| Fonte | Índice | Serve à query da aba? |
|---|---|---|
| `SubscriptionEvent` | `(tenantId, occurredAt)` | ✓ composto, exatamente a query |
| `PlanChangeIntent` | `(tenantId)` e `(tenantId, status)` | ✓ suficiente no volume atual |
| `AdminAuditLog` | `(targetTenantId)` e `(createdAt)` — **separados** | ⚠️ **não** |

A query da trilha é `WHERE targetTenantId = ? AND action IN (12 literais)
ORDER BY createdAt DESC LIMIT 26`. Com índices separados, o Postgres tende a
varrer todas as linhas daquele tenant, descartar por `action` e ordenar. **A
ironia é o mecanismo:** as ações descartadas são as **visitas**, que são
justamente as que mais crescem — cada abertura de ficha grava uma
`client.viewed`, e agora cada abertura da aba grava uma
`client.timeline_viewed`. Quanto mais o painel é usado, mais linhas são lidas e
jogadas fora por página de histórico.

- **Medido hoje:** `AdminAuditLog` tem **697 linhas** no banco de dev inteiro. A
  UM admin e nesse volume, isto é irrelevante — não há problema para resolver
  agora, e otimizar seria adivinhação.
- **O gatilho, declarado:** índice composto `(targetTenantId, createdAt DESC)`
  quando a `AdminAuditLog` passar de ~100 mil linhas **ou** quando a maior
  clínica passar de ~2 mil linhas próprias. Os dois são consultáveis com um
  `count`.
- **Nada em faixa "agir".** Nenhum outro sinal dos gatilhos de escala apareceu:
  p95 não foi medido (não há tráfego), conexões não são disputadas, e não há cold
  start novo — a aba é RSC na mesma rota que já existia.

Registro para o **sprint 9 (Financeiro)**, que a `nota_de_sequencia` do sprint 10
diz que vai olhar para os mesmos eventos: ele lerá `SubscriptionEvent` em
agregação por período, e não por tenant. Se for por período, o índice
`(tenantId, occurredAt)` **não serve** — vai precisar de um por `occurredAt`. É
mais barato saber disso antes de escrever a query do que depois.

Carga (Passo 3 da skill) **não foi rodada** e nem faz sentido rodar aqui: o
painel tem um operador, e a volumetria do PRD não descreve pico para uma tela de
backoffice. Fabricar um k6 contra isso produziria um número bonito e sem
significado.

---

## Reprodutibilidade

```
# suítes (pnpm quebrado — bin local de cada pacote)
cd apps/admin        && ./node_modules/.bin/vitest run
cd apps/web          && ./node_modules/.bin/vitest run
cd packages/contracts && ./node_modules/.bin/vitest run
cd packages/ui       && ./node_modules/.bin/vitest run
cd packages/db       && ./node_modules/.bin/vitest run

# typecheck
node ../../node_modules/typescript/bin/tsc --noEmit   # em apps/admin e apps/web

# guards
node scripts/check-clinical-access.mjs
node apps/admin/scripts/check-admin-access.mjs
node apps/admin/scripts/check-grants-vs-code.mjs
cd packages/db && node --env-file=.env --experimental-strip-types scripts/check-app-write-grants.mts

# as duas reproduções (vermelhas de propósito)
cd apps/admin && ./node_modules/.bin/vitest run test/timeline-paginacao.test.ts
cd apps/web   && ./node_modules/.bin/vitest run test/subscription-events-escrita-local.test.ts
```

A sonda de catálogo foi um script temporário, apagado depois de rodar — só
`SELECT` em `pg_catalog` e `_prisma_migrations`. Nenhum comando de schema, nenhum
`--shadow-database-url`, nenhum `reset`, nenhum `db push`. Produção não foi
tocada nem consultada.
