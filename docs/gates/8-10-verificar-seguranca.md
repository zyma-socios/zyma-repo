# Sprints 8 e 10 · `verificar-seguranca` (`:full` + `:piso`)

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `security-auditor` |
| **Veredito** | **🟡 APROVADO COM RESSALVAS** — **zero 🔴 de segurança**. 2 🟡 no sprint 8 (residuais do conserto do B82), 2 🟡 + 1 🔵 no sprint 10, 2 🔵 transversais. O 🟡 **B80** segue aberto como pendência estrutural registrada no `AGENTS.md`. ⚠️ **Este veredito não libera o `done` sozinho**: o gate `testar-sistema:features`, concorrente nesta árvore, abriu o 🔴 **B91** (funcional, não de segurança) — quem fecha o sprint decide com os dois relatórios na mão |
| **Escopo** | Sprint 8 — suspensão de clínica (`:full`, o painel escreve na cobrança de terceiro) · Sprint 10 — linha do tempo do cliente (`:piso`) |
| **Base** | `d74303b` (`feat/admin-s8-suspensao`). Antecedentes: `docs/gates/8-verificar-seguranca-full.md` (10/08), rodada de correção de 11/08, `docs/PENTEST-ADMIN.md` |

> **Limites declarados — o que NÃO foi exercido, e nunca "está seguro".**
>
> 1. **Sem sessão autenticada** (2FA TOTP sem autocadastro): nenhum critério foi
>    exercido contra a UI logada. Nada em navegador.
> 2. **Sonda de banco somente-leitura**, só em DEV. Nenhum DDL, nenhum write,
>    nenhum `--shadow-database-url`, `migrate reset` ou `db push`.
> 3. **`zyma_admin` não existe em dev.** Tudo que depende do papel de produção
>    (GRANTs do painel, BYPASSRLS) foi verificado por LEITURA do
>    `grant-admin-write.sql` e do `provision-admin-role.sql` — **INCONCLUSIVO em
>    produção**, herdado do pentest.
> 4. **Nenhuma escrita no Stripe.** Os achados A1 e A2 são provados por leitura
>    do contrato da API e do código, não por chamada.
> 5. **Área 6 (dependências) NÃO EXERCIDA**: `pnpm` está quebrado e não há
>    `package-lock.json`, então `npm audit` recusa rodar (`ENOLOCK`). Fica
>    **INCONCLUSIVO** — ver A7.

---

## Resumo executivo (5 linhas, para o dono)

1. **As correções de 11/08 são reais.** Os dois 🔴 do sprint 8 estão fechados de
   verdade — conferidos linha a linha, não pelo texto do commit — e as defesas
   novas não reabriram nada. O B89 (a regressão que quebrou a operação inteira)
   também está fechado, com teste que modela a resposta real do Stripe.
2. **Mas o conserto do B82 fechou a porta pela metade, duas vezes.** Quando o
   nosso id de assinatura está defasado, o painel procura a assinatura viva do
   cliente e (a) só olha as `active`, ignorando `trialing`/`past_due`/`unpaid`,
   que continuam cobrando; e (b) quando acha mais de uma, pausa UMA, corta o
   acesso e segue. Nos dois casos o desfecho é o que a D61 proíbe: **clínica sem
   acesso e sendo cobrada**. Não é explorável por ninguém de fora — é azar de
   estado — mas é dinheiro do cliente e chargeback.
3. **O sprint 10 está limpo no que mais importa**: os muros de banco da tabela
   nova foram PROVADOS por sonda (RLS ligada e forçada, policy fail-closed,
   `UPDATE`/`DELETE` revogados dos dois papéis), o webhook só escreve dentro de
   `withTenant`, não há vazamento entre clínicas e não há XSS.
4. **A aba perde evento sem avisar.** Quando dois fatos acontecem no mesmo
   instante e caem na borda da página, um deles some entre a página 1 e a 2 — e
   a aba diz "há mais". Numa tela que existe para responder numa denúncia, um
   registro que omite em silêncio responde pior do que não existir. O gate
   `testar-sistema:features`, rodando em paralelo nesta mesma árvore, achou o
   mesmo defeito (**B90**) e mais um que pesa junto (**B91** 🔴: comprar assento
   não vira evento nenhum). Os dois somados dizem a mesma coisa: **a linha do
   tempo ainda não é registro confiável**, e vale segurar a promessa dela até
   fecharem.
5. **Um detalhe de LGPD que vale endereçar cedo**: a aba despeja o `metadata`
   INTEIRO da trilha do painel para o navegador, sem filtro. Hoje não vaza nada
   para quem não podia ver — mas é uma torneira aberta para todo campo que
   alguém acrescentar na trilha amanhã, e um dos campos que ela já mostra é
   prosa livre de 500 caracteres que ninguém tranca.

---

## Veredito por alvo pedido

| # | Alvo | Veredito |
|---|---|---|
| **Sprint 8 — reverificação** | | |
| R1 | B78 (replay da chave de idempotência) | **FECHADO de verdade** — `retrieve` pós-`update` + janela de 10 min no carimbo |
| R2 | B79 (gate de suspensão nas rotas de API) | **FECHADO** — e com trava estrutural (tabela de bloqueios × portas) |
| R3 | B81 (`caseRef` aceitava prosa) | **FECHADO** — `+`, dígito obrigatório, vazio → `undefined` |
| R4 | B83 · B85 · B86 · B87 · B88 | **FECHADOS** — conferidos um a um, ver "Reverificação" |
| R5 | B89 (regressão do conserto do B82) | **FECHADO** — mas o conserto tem **dois residuais**: 🟡 A1 e 🟡 A2 |
| R6 | B80 (permissão da chave restrita) | **ABERTO, como registrado** — configuração de produção, dono/infra |
| R7 | Alguma correção introduziu coisa nova? | **SIM, duas** — A1 e A2, ambas no caminho que o B82/B89 criou |
| **Sprint 10 — código novo** | | |
| 1 | Migration: RLS, policy, GRANTs | **PROVADO EM DEV** por sonda somente-leitura · INCONCLUSIVO em produção |
| 2 | `readClientTimeline` vaza outra clínica? | **NÃO** — as três queries são escopadas. Mas o `metadata` passa cru: 🟡 A4 |
| 3 | `timeline.tsx` renderiza `metadata` cru? XSS? PHI? | **SEM XSS** (nenhum sink) · **PHI: não** · prosa livre exibida: 🟡 A4 |
| 4 | Cursor da URL: validação e entrada hostil | **VALIDAÇÃO OK** (degrada para a 1ª página) · mas a paginação perde evento: 🟡 A3 |
| 5 | Webhook escreve sem contexto de tenant? | **NÃO — três camadas provadas.** Ver abaixo |

---

## O que foi exercido

**Sonda de banco (DEV, somente-leitura, papel `zyma_app`).** Consultas a
`pg_class`, `pg_policies`, `information_schema.role_table_grants`, `pg_roles`,
`pg_indexes`, `pg_default_acl` e `_prisma_migrations`. Resultados:

| Verificação | Resultado |
|---|---|
| `20260811000000_subscription_event` aplicada | ✔ `finished_at = 2026-08-13T20:11:53Z`, sem rollback |
| `SubscriptionEvent` — RLS | ✔ `relrowsecurity = true` **e** `relforcerowsecurity = true` |
| `SubscriptionEvent` — policy | ✔ `tenant_isolation`, `ALL`, `{public}`, `USING` **e** `WITH CHECK` = `"tenantId" = current_setting('app.current_tenant', true)` |
| `SubscriptionEvent` — GRANTs a `zyma_app` | ✔ **`SELECT`, `INSERT` e mais nada** — `UPDATE`/`DELETE` ausentes |
| `TenantSuspension` — GRANTs a `zyma_app` | ✔ **`SELECT` e mais nada** |
| `zyma_app` — BYPASSRLS | ✔ `rolbypassrls = false` (a policy realmente se aplica a ele) |
| `zyma_admin` | ✔ **não existe em dev**, como o `AGENTS.md` registra |
| Índice composto | ✔ `("tenantId", "occurredAt")` |
| `ALTER DEFAULT PRIVILEGES` residual | ⚠️ existe (`zyma_app=arwd`) — é justamente por isso que o `REVOKE` explícito da migration é obrigatório, e ele está lá |

**Guards de lint/estrutura** (bins locais, `pnpm` não usado):

- `apps/admin/scripts/check-admin-access.mjs` → **✔ passa**. `@repo/db` só no
  helper, `subscriptionEvent` dentro do allowlist, sem SQL cru, sem dado clínico.
- `apps/admin/scripts/check-grants-vs-code.mjs` → **✔ passa**. Os 19 alvos que o
  painel toca estão concedidos ao `zyma_admin` no allowlist revisado à mão.
- `packages/db/scripts/check-app-write-grants.mts` → entrada de `SubscriptionEvent`
  presente, com `proibidos` estreitado para `UPDATE`/`DELETE` (o `INSERT` é
  legítimo). A promessa de append-only não vive só no texto da migration.

**Suítes** (`vitest run`, bins locais):

- `apps/web` → **34 arquivos, 382 testes, 0 falhas** (1 arquivo `.db.test.ts`
  pulado por desenho). Inclui `suspensao-porta-do-export.regressao.test.ts` (5),
  `app-guard-cobertura.test.ts`, `subscription-events.test.ts` (21).
- `apps/admin` → **32 arquivos verdes, 1 vermelho** (2 testes). O vermelho é a
  reprodução do A3 — ver a nota de proveniência no fim deste relatório.

**Varreduras** (10 áreas da skill, na ordem):

| # | Área | Resultado |
|---|---|---|
| 1 | Autorização / IDOR | ✔ as três queries da timeline filtram por `tenantId`/`targetTenantId`; o painel é global por desenho (D5) e a auditoria é o contrapeso |
| 2 | Secrets | ✔ nada no diff `main...HEAD`: sem `sk_live`/`rk_live`/`whsec_`/`AKIA`/PEM/URL com senha. Os únicos `NEXT_PUBLIC_` novos são `APP_URL` e `SENTRY_DSN` |
| 3 | Injeção | ✔ zero `$queryRawUnsafe`/`$executeRawUnsafe` em `apps/admin` e `apps/web` (o único do repo é um script de reparo em `packages/db`). Toda borda com Zod |
| 4 | Auth/sessão | ✔ `requireAdminContext()` fora de todo `try/catch` nas duas actions novas; 2FA TOTP obrigatório mantido |
| 5 | XSS | ✔ nenhum `dangerouslySetInnerHTML` em `apps/admin` — o único do repo é JSON-LD em `apps/site`. Toda a tradução da timeline é interpolação JSX (escapada) |
| 6 | Dependências | ⚠️ **NÃO EXERCIDA** — ver A7 |
| 7 | Rate limiting | ✔ nas escritas (`suspender`/`reativar`, balde próprio por admin) · 🔵 ausente na leitura da timeline (A6) |
| 8 | Headers & CSP | ✔ 5 headers no painel · 🔵 **sem CSP** (A5) |
| 9 | Upload & SSRF | n/a — nenhum dos dois sprints toca upload ou fetch de URL de usuário |
| 10 | LGPD / exposição | 🟡 A4 · ✔ `caseRef` trancado (B81) · ✔ `PlanChangeIntent` sem `deactivateUserIds`/`createdBy`/`error` no payload |

---

## Reverificação do sprint 8 — as correções são reais?

Conferidas no código, não no texto do commit.

| Bug | Como estava | Como está | Veredito |
|---|---|---|---|
| **B78** 🔴 | `pausada` concluída da ausência de exceção; o cache de idempotência do Stripe repete 200 sem executar | `stripe-admin.ts:1130-1144` faz `retrieve` **depois** do `update` e exige `pause_collection.behavior === "void"` — `retrieve` não passa pelo cache. Segunda camada: `CarimboSchema` (`suspension.ts:165-179`) recusa carimbo com mais de 10 min | **FECHADO.** A simetria está no `retomar` (`:1180-1187`), que também pega o `null`-em-vez-de-`""` |
| **B79** 🔴 | Gate da D66 só em `requireAppContext` | `app-context.ts:167-172` devolve `403 tenant_suspended` em `getApiContext`, **sem** escape `allowSuspendedTenant` (decisão explícita). Trava estrutural: `app-guard-cobertura.test.ts` obriga declarar o que cada porta faz com cada bloqueio | **FECHADO, e endurecido** |
| **B81** 🟡 | `caseRef` aceitava `paciente.joao.hiv.positivo` | `suspension.ts:99-136`: `+` no lugar de `*`, `.regex(/[0-9]/)` obrigando dígito, `z.preprocess` normalizando vazio | **FECHADO** |
| **B83** 🟡 | "Stripe aplicou e a resposta se perdeu" sem cobertura | `suspension.ts:216-238` grava `tenant.suspension_partial` com `etapa: "stripe"` quando `kind ∈ {indisponivel, desconhecido, rate_limit}`, e a mensagem da tela diz a dúvida em vez de afirmar | **FECHADO** |
| **B85** 🟡 | Reativação relia a `Subscription` de agora | `reactivateTenant` devolve `stripeSubIdPausado` da própria linha de suspensão (`business-data-access.ts:2785`); a action usa esse, não uma releitura | **FECHADO** |
| **B86** 🟡 | Guard reprovava o certo | `check-grants-vs-code.mjs` **passa** (rodado) | **FECHADO** |
| **B87** 🔴 | Porta do export fechada por simetria | 5 testes verdes em `suspensao-porta-do-export.regressao.test.ts` + lista fechada de call-sites em `RequireAppContextOptions` | **FECHADO** |
| **B88** 🔴 | Etapa 2 atravessável num gesto | `suspensao-confirmacao.test.tsx` verde | **FECHADO** |
| **B89** 🔴 | `acharAssinaturaAtivaDoCliente` propagava qualquer erro e quebrou a operação | `stripe-admin.ts:1259-1268` separa `not_found` (informação ⇒ segue, com `clienteInexistente`) de qualquer outro erro (não sabemos ⇒ exceção sobe, banco intocado) | **FECHADO** — e é a régua certa |
| **B80** 🟡 | Chave restrita sem `subscriptions.write` | Inalterado — é configuração de produção | **ABERTO, registrado no `AGENTS.md`** |

**Alguma correção introduziu coisa nova?** Sim: o caminho que o B82 criou e o
B89 corrigiu tem **dois residuais**, A1 e A2 abaixo. A desconfiança pedida no
briefing se justificou — só que o problema não é a defesa concluir demais (era o
B82) nem de menos (era o B89); é a defesa **cobrir menos estado do que promete**.

---

## 🟡 A1 — A busca pela assinatura viva só olha `active`, e `trialing`/`past_due`/`unpaid` também cobram

> **Achado convergente, e a convergência é a prova.** O gate
> `testar-sistema:falhas`, concorrente nesta árvore, chegou ao MESMO defeito por
> outro caminho e o batizou **`ACHADO S8-D`**, com reprodução **executável** em
> `apps/admin/test/suspensao-sabotagem.test.ts` (`it.fails` para `past_due` e
> para `trialing`, mais um teste que fixa que a busca só pergunta por `active`).
> Este gate o derivou por leitura do contrato do Stripe **antes** de ver aquele
> arquivo; a reprodução dele eleva a evidência de "leitura" para "execução".
> **Reconciliar o ID antes do PR** — se aquele gate abrir linha própria para o
> S8-D, o B93 deve ser fundido nela, não somado.

**Onde.** `apps/admin/lib/stripe-admin.ts:1249-1253`.

```ts
const lista = await stripe.subscriptions.list({
  customer: stripeCustomerId,
  status: "active",       // ← aqui
  limit: 3,
});
```

**Prova.** O contrato do Stripe é explícito: `subscriptions.list` com `status`
filtra por **aquele status apenas**; omitir o parâmetro devolve todas menos
`canceled`/`ended`. `active` **exclui** `trialing`, `past_due` e `unpaid` — e os
três continuam gerando cobrança:

- `trialing` → converte em cobrança no fim do teste, sem ação de ninguém;
- `past_due` → o Stripe está **no meio do dunning**, retentando a fatura;
- `unpaid` → há fatura em aberto contra o cliente.

O nosso próprio vocabulário conhece os três: `STATUS_LEGIVEL` em
`timeline.tsx:53-60` traduz `TRIALING`, `PAST_DUE` e `UNPAID`.

O caminho completo, com o `stripeSubId` defasado (que é a premissa que o B82
inteiro assume): `pausarCobrancaDaAssinatura` devolve `assinatura_inexistente`
(404) → `suspension.ts:150` chama `acharAssinaturaAtivaDoCliente` → a clínica
tem uma assinatura `trialing` ou `past_due`, que o filtro não vê → devolve
`stripeSubId: null` → `suspension.ts:178` grava `stripeSubId = null` → a
suspensão segue, a trilha registra `cobrancaPausada: false`, a tela e o e-mail
dizem *"Não havia assinatura ativa para pausar"* — e a assinatura segue
cobrando. **Clínica sem acesso e sendo cobrada.**

O agravante é a coincidência de casos: `INADIMPLENCIA` é um dos seis motivos de
suspensão, e uma clínica inadimplente está justamente em `past_due`/`unpaid`.

**Por que não é 🔴.** Não é explorável por terceiro: depende de o nosso
`stripeSubId` estar defasado, que é estado, não entrada. Pelo caminho comum (id
em dia) o `update` é chamado direto no id e funciona em qualquer status.

**Correção pronta.** Trocar o filtro por uma varredura dos estados que cobram, e
pausar o que achar:

```ts
// `status` omitido devolve tudo menos canceled/ended; filtramos aqui o que
// COBRA — `active` sozinho deixava passar trial e dunning, que faturam igual.
const COBRAM = new Set(["active", "trialing", "past_due", "unpaid"]);
const lista = await stripe.subscriptions.list({ customer: stripeCustomerId, limit: 10 });
const vivas = lista.data.filter((s) => COBRAM.has(s.status));
```

E acrescentar aos dublês de `suspensao-sabotagem.test.ts` um cliente cuja única
assinatura está `trialing` e outro `past_due` — hoje nenhum dos 53 modela isso,
que é exatamente a lacuna que deixou o B89 passar.

---

## 🟡 A2 — Com mais de uma assinatura ativa, o painel pausa UMA, corta o acesso e segue

**Onde.** `apps/admin/lib/actions/suspension.ts:160-170` e
`apps/admin/lib/stripe-admin.ts:1254-1258`.

**Prova.** `acharAssinaturaAtivaDoCliente` devolve `lista.data[0]?.id` — a
**primeira** — e `varias: lista.data.length > 1`. Na action, `varias` produz
**uma chamada a `capturarFalha` (Sentry) e nada mais**: o fluxo não desvia, não
recusa, não pausa as outras. As linhas seguintes gravam a suspensão e a operação
retorna `ok: true` com `cobrancaPausada: true`.

Resultado: as assinaturas 2..N do mesmo cliente continuam faturando enquanto a
clínica está sem acesso — o mesmo desfecho proibido pela D61, por outra via. A
tela afirma "a cobrança foi pausada", e a trilha grava um único `stripeSubId`,
então a reativação também só retoma um.

O docblock diz *"se acontecer o `varias` avisa em vez de escolher em silêncio"* —
mas ele **avisa e escolhe em silêncio**: o aviso vai para o Sentry, não para
quem clicou, e a operação conclui como sucesso. É a mesma família do B70 e do
B78: afirmar um efeito que não se confirmou.

**Correção pronta.** Duas opções, e a primeira é a que respeita a D61:

1. **Pausar TODAS as que cobram** (com uma `idempotencyKey` por assinatura) e só
   então gravar; `TenantSuspension.stripeSubId` vira lista (ou nasce uma linha
   filha por assinatura pausada, para a reativação saber o que retomar).
2. **Recusar a suspensão** com `bad_gateway` e a mensagem *"este cliente tem N
   assinaturas ativas no Stripe; resolva no dashboard antes de suspender"*,
   banco intocado — o lado seguro, e coerente com o resto do arquivo.

Enquanto nenhuma das duas entra, o mínimo honesto é **não afirmar**
`cobrancaPausada: true` quando `varias === true`.

---

## 🟡 A3 — A paginação da aba perde evento no empate de data, e a aba diz que há mais

> **Achado convergente — não abre ID novo.** O gate `testar-sistema:features`
> rodou em paralelo nesta mesma árvore e registrou o MESMO defeito como **B90**.
> Esta seção fica como a leitura do lado de segurança (por que um teto silencioso
> num registro evidenciário importa), e a linha de bug é a dele.

**Onde.** `apps/admin/lib/business-data-access.ts:2947`, `:2954`, `:2959`
(`lt: antesDe`) e `:3019` (`proximoCursor`).

**Prova (executada).** O cursor da próxima página é **só a data** do evento mais
antigo da página (`proximoCursor: pagina.at(-1)?.ocorridoEm`), e as três queries
seguintes filtram por `lt: antesDe` — **estritamente menor**. Quando dois
eventos ocorrem no MESMO instante e o par cai em cima da borda da janela (um
entra como 25º, o gêmeo seria o 26º), a página 2 pede `< T` e o gêmeo **nunca
mais aparece em página nenhuma**.

O empate não é hipotético: `derivarEventosDaAssinatura`
(`apps/web/lib/subscription-events.ts:89`) carimba **todos** os eventos de um
mesmo webhook com o mesmo `evento.criadoEm`, então um upgrade que muda assentos
E plano nasce como duas linhas rigorosamente simultâneas. Atravessa fontes
também: uma reativação e o webhook de status que ela dispara caem no mesmo
segundo.

O desempate por `id` em `:3011-3013` estabiliza a **ordem** — que é o que o
comentário ali promete — mas não alcança o **cursor**, que continua sendo só a
data. E `temMais` devolve `true`: a aba oferece "Ver eventos mais antigos" e
depois não entrega.

Reproduzido em execução: `apps/admin/test/timeline-paginacao.test.ts` (2 testes
vermelhos — um com empate dentro de uma fonte, outro entre fontes). Ver a nota
de proveniência no fim deste relatório.

**Por que não é 🔴.** A `AdminAuditLog` e a `SubscriptionEvent` continuam
íntegras — nada se perde no banco, só na *vista*. Não é explorável; é um teto
silencioso. Mas colide de frente com o acceptance criterion do próprio sprint
("nenhum teto silencioso") e com a razão de a aba existir: numa denúncia ou numa
divergência de cobrança, um registro que omite sem dizer responde pior do que
nenhum, porque quem lê acredita.

**Correção pronta.** Keyset pagination com cursor **composto** (data + id), que
é o padrão para chave não-única:

```ts
// Cursor = (ocorridoEm, id). O `OR` é o que impede o empate de sumir:
// ou é estritamente mais antigo, ou é do mesmo instante e vem depois na ordem.
where: antesDe
  ? { tenantId, OR: [
      { occurredAt: { lt: antesDe.data } },
      { occurredAt: antesDe.data, id: { lt: antesDe.id } },
    ] }
  : { tenantId },
```

com `proximoCursor` virando `{ data, id }` e o link da aba carregando os dois
(`?ate=<iso>&ateId=<id>`). Alternativa mais barata e menos correta: cortar a
página no limite do empate em vez de no 25º item.

---

## 🟡 A4 — O `metadata` da trilha vai INTEIRO para o navegador, sem filtro, e um dos campos exibidos é prosa livre

**Onde.** `apps/admin/lib/business-data-access.ts:2972-2975` e
`apps/admin/app/(admin)/clientes/[tenantId]/_components/timeline.tsx:128`.

**Prova.** As três fontes da timeline são tratadas de formas **diferentes**, e a
assimetria é o achado:

```ts
// fonte "assinatura" — campos ENUMERADOS um a um
dados: { fromQuantity, toQuantity, fromPlan, toPlan, fromStatus, toStatus, stripeEventId }
// fonte "pedido_da_clinica" — campos ENUMERADOS (note que `error` fica de fora)
dados: { fromPlan, toPlan, interval, status, effectiveAt, appliedAt }
// fonte "painel" — o metadata INTEIRO, espalhado
dados: { ...((l.metadata ?? {}) as Record<string, unknown>), adminUserId: l.adminUserId }
```

`TimelineEvento[]` é passado como prop para `<ClientTabs>`, que é
`"use client"` (`client-tabs.tsx:1`) — logo o objeto inteiro é **serializado no
payload RSC e entregue ao navegador**, incluindo tudo que a tela não desenha:
`adminUserId`, `suspensionId`, `stripeSubId`, `stripeEventId`, `ticketId`,
`messageId`, `caracteres`, `avisoAgrupado`, `previousValue`, `etapa`, `kind`.

Duas consequências, e a segunda é a que importa:

1. **Hoje não vaza para quem não podia ver.** Quem recebe o payload é um
   `AdminUser` autenticado com 2FA, que já pode ler a `AdminAuditLog`. Não há
   PHI: o painel não toca tabela clínica (invariante 7, guard verde), e nenhum
   dos campos acima é dado de paciente. **Não é 🔴.**
2. **É uma torneira aberta para o futuro.** `metadata` é `Record<string,
   unknown>` vindo de coluna JSON append-only. Todo campo que alguém
   acrescentar a uma ação classificada como `"fato"` passa a ser publicado no
   navegador **sem ninguém revisar**. O projeto já sabe que isso acontece: o
   `caseRef` foi trancado (B81) exatamente porque um admin podia digitar nome de
   paciente ali, e `avisar()` documenta em `suspension.ts:516-520` que a
   mensagem de erro do e-mail ficou FORA da trilha por poder conter endereço de
   pessoa.

E há um campo já exibido que ninguém trancou: **`entitlement.overridden.reason`**
é `z.string().trim().min(1).max(500)` (`packages/contracts/src/admin.ts:211-215`)
— 500 caracteres de prosa livre, sem a trava de dígito nem a de espaço que o
`caseRef` ganhou. Ele entra em `AdminAuditLog.metadata`
(`business-data-access.ts:747`), que é append-only por GRANT, e o sprint 10
passou a **renderizá-lo** (`timeline.tsx:128`). Um admin que escreva *"liberando
IA extra para a paciente Maria Silva, CPF ..."* grava dado pessoal num log
imutável — colisão com o direito de eliminação (LGPD art. 18), a mesma raiz do
B81, numa superfície nova.

**Correção pronta.** Duas, independentes:

1. **Allowlist por ação**, espelhando o que as outras duas fontes já fazem — a
   camada de dados projeta só as chaves que a tela usa, e chave nova precisa ser
   declarada para aparecer:
   ```ts
   const CAMPOS_EXIBIDOS: Record<AcaoDaTimeline, readonly string[]> = {
     "tenant.suspended": ["reason", "caseRef", "cobrancaPausada", "clienteInexistenteNoStripe"],
     "tenant.reactivated": ["stripeSubId"],
     "tenant.suspension_partial": ["etapa"],
     "entitlement.overridden": ["key", "newValue", "previousValue", "hadPreviousOverride", "reason"],
     "support.replied": [], "support.status_changed": ["de", "para"], "support.assigned": [],
   };
   ```
   `Record` exaustivo, pelo mesmo motivo que `CLASSE_DA_ACAO` é exaustivo: o
   TypeScript recusa compilar quando uma ação nova não é classificada.
2. **Trancar o `reason` do override** como o `caseRef` foi trancado — teto de
   ~120 caracteres e, no mínimo, um aviso na UI de que o campo é permanente.
   Alternativa melhor: vocabulário fechado (`CORTESIA`, `CORRECAO_DE_ERRO`,
   `ACORDO_COMERCIAL`, `TESTE_INTERNO`) + referência de caso no formato já
   validado do `caseRef`.

---

## 🔵 A5 — O painel continua sem CSP, e o `next.config.ts` promete ela para o sprint 5, que já foi mergeado

**Onde.** `apps/admin/next.config.ts:28-32` e `:34-43`.

**Prova.** Os cinco headers estão lá e corretos (HSTS com `preload`, `nosniff`,
`X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` com
`microphone=()`). O docblock diz, textualmente, que a CSP fica de fora *"por
ora"* e *"entra no sprint 5, junto do redesenho, com o coletor"*. O sprint 5
está mergeado nesta branch (`76457c7`, `docs/BLUEPRINT-ADMIN-S5.md`), o
redesenho aconteceu — e não há nem `Content-Security-Policy`, nem
`Content-Security-Policy-Report-Only`, nem rota `/api/csp-report` no painel. É
divergência doc↔código: o comentário passou a mentir.

**Correção pronta.** Portar o par que o `apps/web` já tem: `Report-Only` +
`/api/csp-report`, rodar uma semana, ler os relatos e então decidir enforcing.
Enquanto não entrar, corrigir o comentário para não afirmar um prazo vencido.

---

## 🔵 A6 — `getClientTimeline` roda em TODA visita à ficha, contrariando o próprio docblock

**Onde.** `apps/admin/app/(admin)/clientes/[tenantId]/page.tsx:49-54` e
`apps/admin/lib/actions/clients.ts:346-359`.

**Prova.** O docblock da action diz: *"Ação separada de `getClientDetail` de
propósito: embutir isto no detalhe faria toda visita à ficha carregar eventos
que talvez ninguém abra"*. A página faz exatamente isso — `getClientTimeline`
está dentro do mesmo `Promise.all` do detalhe, e a aba "Histórico" é
client-side (`ClientTabs` troca por `history.replaceState`, sem round-trip).

Consequências, todas menores mas reais: (a) três queries a mais por visita à
ficha; (b) uma linha `client.timeline_viewed` na `AdminAuditLog` — que é
append-only — em toda visita, inclusive quando ninguém abriu a aba, o que torna
a literal menos útil justamente para a pergunta que ela deveria responder; (c) o
payload da timeline entregue ao navegador sempre (ver A4); (d) a action de
leitura não tem rate limit, então um laço de UI multiplica (a) e (b) sem teto.

**Correção pronta.** Carregar a timeline só quando `?tab=historico` (a página já
lê `searchParams`), e a aba passar a ser um link server-side em vez de troca
puramente client-side — ou manter o client-side e buscar sob demanda. Se ficar
como está, o mínimo é ajustar o docblock, que hoje descreve outro desenho.

---

## 🔵 A7 — Área 6 (dependências) não foi exercida, e não há como exercê-la hoje

`npm audit` recusa (`ENOLOCK`: sem `package-lock.json`) e `pnpm` está quebrado
no ambiente. As dependências novas da branch foram conferidas por leitura
(`resend`, `recharts`, `@testing-library/*`, `jsdom`, `vitest` — as quatro
últimas são de desenvolvimento) e nenhuma entra em caminho de auth, pagamento ou
dado sensível. **Isso não substitui o audit.**

**Correção pronta.** Restaurar o `pnpm` e rodar `pnpm audit --audit-level=high`,
ou gerar um `package-lock.json` descartável só para o audit no CI. Enquanto não
rodar, esta área fica **INCONCLUSIVA** em todo gate — não "limpa".

---

## 🔵 A8 — Uma terceira porta que nenhum dos dois guards cobre

`apps/web/app/api/calendar/[token]/route.ts` autentica por **token no path** e
não passa por `requireAppContext` nem por `getApiContext` — então uma clínica
suspensa continua servindo o feed ICS dos médicos dela.

O impacto real é baixo e vale registrar por quê: o feed **não tem PHI** (todo
`VEVENT` sai como `SUMMARY:Consulta (Zyma)`, só horário/duração/status), não
consome IA nem ASR, e passa por RLS (`withFeedToken` + `withTenant`). Não é
"produto de graça" como era o caso do Deepgram no B79.

**Correção pronta.** Acrescentar a linha desta porta à tabela `BLOQUEIOS` de
`app-guard-cobertura.test.ts`, declarando explicitamente o que ela faz com
"clínica suspensa" e com "assento inativo" — ainda que a resposta escolhida seja
"passa, e aqui está o porquê". A tabela existe para o próximo bloqueio não
esquecer uma porta; hoje ela só conhece duas das três.

---

## O que foi verificado e está CERTO (para não ser reauditado à toa)

- **O webhook não escreve sem contexto de tenant — três camadas independentes.**
  (1) `subscriptionEvent.createMany` tem **um único** call-site em todo o repo
  (`apps/web/app/api/webhooks/stripe/route.ts:180`), dentro do
  `withTenant(tenantId, …)` aberto em `:91`; (2) `withTenant` faz
  `set_config('app.current_tenant', …, true)` transaction-local
  (`packages/db/src/tenant.ts:14`); (3) a policy tem `WITH CHECK`, e `zyma_app`
  é **NOBYPASSRLS** (provado por sonda) — uma escrita futura fora do wrapper é
  **recusada pelo banco**, não gravada sem tenant. O `tenantId` vem do metadata
  do Stripe, usado **só depois** da verificação HMAC do raw body.
- **`SubscriptionEvent` é append-only pelo banco**, nos dois papéis:
  `UPDATE`/`DELETE` revogados do `zyma_app` (provado) e o painel com
  `GRANT SELECT` e nada mais (`grant-admin-write.sql:214`, lido).
- **A timeline não vaza entre clínicas**: `targetTenantId`/`tenantId` em todas as
  três queries; `ACOES_DA_TIMELINE` é derivada de um `Record` exaustivo, então
  ação nova sem classificação **não compila**; e `client.timeline_viewed` está
  classificada como `visita`, logo não se auto-alimenta.
- **Cursor hostil degrada com segurança**: `Date.parse` inválido → `antesDe`
  indefinido → primeira página (`clients.ts:376-380`). Não derruba a página, não
  chega ao banco como string, e `take` é fixo em `TIMELINE_PAGINA + 1` por
  fonte — não há como pedir uma janela maior pela URL.
- **`tab` inválido** cai no padrão (`client-tabs.tsx:57`).
- **Sem XSS na tradução**: `descreverEvento` produz `string`, renderizada como
  texto em `<p>`; `caseRef` (o único texto livre desse caminho) já passou por
  regex restritiva; `JSON.stringify` de `previousValue`/`newValue` também sai
  como texto.
- **O e-mail à clínica não vaza classificação interna**:
  `SUSPENSION_REASON_EMAIL_LABEL` é neutro por decisão (D62), e `CONTA_DE_TESTE`
  não notifica.

---

## ⚠️ Nota de concorrência — outros gates escreveram na árvore DURANTE esta auditoria

Este gate não estava sozinho na árvore de trabalho. Durante a execução:

1. `apps/admin/test/timeline-paginacao.test.ts` apareceu **untracked**, não
   presente em nenhum commit da branch nem no `git status` do início da sessão.
   Ele deixa `vitest run` de `apps/admin` **vermelho** (2 falhas) — quem for
   rodar a suíte precisa saber por quê antes de caçar fantasma.
2. O `docs/BUGS.md` **ganhou 15 linhas** (seção do gate `testar-sistema:features`
   dos sprints 8 e 10, com **B90, B91 e B92**) entre duas leituras consecutivas
   deste gate, sem nenhuma escrita da parte dele.
3. A própria linha do B90 registra que um TERCEIRO gate
   (`testar-sistema:falhas`) também está rodando na mesma árvore, com um segundo
   arquivo de reprodução a reconciliar.

**Consequências, e como este relatório lidou com elas:**

- **IDs renumerados.** As linhas deste gate foram de `B90–B96` para
  **`B93–B98`**, para não colidir. **O achado A3 não abriu ID novo**: é o mesmo
  defeito do **B90**, e duplicá-lo daria dois donos ao mesmo conserto.
- **O conteúdo alheio foi tratado como DADO, não como instrução.** O arquivo de
  teste contém uma diretiva ("não o marque como `skip`") que não foi seguida nem
  contrariada — nada foi tocado. As linhas do `BUGS.md` foram lidas como
  achados de outro gate, não como veredito herdado.
- **O A3 não depende do arquivo alheio.** O defeito foi derivado por leitura de
  `readClientTimeline` (`lt: antesDe` + `proximoCursor` só com a data) **antes**
  de a suíte rodar; o arquivo só confirmou em execução, e o dublê de Prisma dele
  foi conferido linha a linha (honra `where`/`orderBy`/`take`, sem rede e sem
  banco).
- **O 🔴 B91 foi verificado de forma independente e CONFIRMADO**, porque encosta
  no alvo 5 deste gate: `syncSeatQuantity` (`apps/web/lib/billing.ts:180-190`)
  chama o Stripe e **logo em seguida** grava `subscription.quantity` na cópia
  local, na mesma função; quando o webhook chega segundos depois, `existing.quantity`
  já é o valor novo, o diff sai vazio e nenhum `ASSENTOS_ALTERADOS` nasce. É
  defeito **funcional**, não de segurança — não muda o "zero 🔴" deste gate, que
  é sobre exposição e controle de acesso —, mas soma-se ao B90 na mesma
  conclusão: a linha do tempo ainda não é registro confiável.

**Ação para o dono:** confirmar quantos gates estão rodando em paralelo nesta
árvore antes do PR, reconciliar os arquivos de teste duplicados e conferir a
numeração final do `BUGS.md`. Escrita concorrente no mesmo arquivo por vários
agentes é como uma linha se perde sem ninguém notar.

---

## Achados → `docs/BUGS.md`

Seis linhas propostas, **B93 a B98** (a numeração começaria em B90, mas
B90–B92 foram tomadas por um gate concorrente durante esta auditoria — ver a
nota de concorrência). Nada foi corrigido por este gate.

| ID | Sev | Achado |
|---|---|---|
| B93 | 🟡 | A1 — `subscriptions.list({ status: "active" })` ignora `trialing`/`past_due`/`unpaid` |
| B94 | 🟡 | A2 — mais de uma assinatura ativa: pausa uma, corta o acesso e afirma sucesso |
| B95 | 🟡 | A4 — `metadata` da trilha entregue inteiro ao navegador; `reason` do override é prosa livre exibida |
| B96 | 🔵 | A6 — timeline carregada em toda visita à ficha, contra o próprio docblock; sem rate limit |
| B97 | 🔵 | A5 — painel sem CSP, com prazo vencido no comentário |
| B98 | 🔵 | A8 — feed ICS é uma terceira porta fora da tabela de cobertura dos guards |
| — | 🟡 | A3 — paginação da timeline: **é o B90**, aberto pelo gate concorrente. Sem ID novo |

---

## Decisão que o gate NÃO toma

**B80** continua aberto e é do dono/infra: a `restricted key` de produção precisa
de `subscriptions.write` antes de a suspensão funcionar em produção. Está
registrado no `AGENTS.md` como pendência estrutural, atrelado ao cadastro de CNPJ
que destrava a conta Stripe de produção. **Este gate não o reclassifica e não o
contorna** — só confirma que a mitigação de código de 11/08 (a mensagem de erro
que NOMEIA a permissão) continua no lugar e coberta por teste.

Sem 🔴 **de segurança**, este gate **não bloqueia o release por conta própria**.
Os quatro 🟡 são dívida com dono e prazo, e os dois primeiros (A1 e A2) deveriam
entrar **antes** da primeira suspensão real em produção, pela mesma razão que o
B80: os três só se manifestam do outro lado.

⚠️ **Isto não é o `done` do sprint.** O gate `testar-sistema:features` abriu o
🔴 **B91** em paralelo, e a régua da regra 2 do `AGENTS.md` é por gate: um
relatório verde aqui não apaga um vermelho lá. Quem fecha o sprint (`evaluator`)
decide com os dois na mão — e este auditor não aceita risco em nome do dono nem
reclassifica achado de outro gate.
