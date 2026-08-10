# Sprint 8 · `verificar-seguranca:full`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | `security-auditor` |
| **Veredito** | **🔴 REPROVADO** — 2 achados 🔴 abertos, sobre `8451bf7` (`feat/admin-s8-suspensao`) |
| **Escopo** | Sprint 8 — Suspensão de clínica (features 8.1 a 8.4, D61–D66) |
| **Nível** | `full` — o painel passou a **escrever na cobrança de um terceiro** (regra 2 do `AGENTS.md`) |
| **Base** | `docs/PENTEST-ADMIN.md` (sprint 6) é referenciado, não repetido |

> **Limite declarado.** Não há sessão autenticada no painel (2FA TOTP
> obrigatório), então **nenhum critério foi exercido dinamicamente contra a UI
> logada**. As sondas de banco em DEV foram **somente-leitura**. Nenhuma escrita
> foi feita no Stripe. O que depende dessas duas coisas está marcado
> **INCONCLUSIVO** — nunca "seguro".

---

## Resumo executivo (5 linhas, para o dono)

1. O desenho está certo e é melhor que a média do projeto: a **ordem** entre
   Stripe e banco está implementada exatamente como a D61 manda, nos dois
   sentidos, e os muros de banco foram provados por sonda.
2. **Mas o painel não consegue suspender ninguém em produção**: a chave restrita
   do Stripe não tem permissão de escrita em `Subscription`. Falha do lado
   seguro, e só aparece em produção.
3. **Dois caminhos produzem "clínica sem acesso E sendo cobrada"** — o desfecho
   que a D61 existe para proibir. Um deles depende só de repetir o mesmo pedido.
4. **Suspender não corta o acesso às rotas de API**: a clínica suspensa continua
   cunhando token de transcrição (custo de IA real, sem cobrança). É a repetição
   literal de um furo já corrigido antes na mesma função.
5. A D64 ("qualquer admin suspende, porque é reversível num clique") **envelheceu
   com a D61** e precisa de decisão sua — dinheiro não volta num clique.

---

## Veredito por alvo pedido

| # | Alvo | Veredito |
|---|---|---|
| 1 | Chave restrita do Stripe | **CONFIRMADO** — 🟡 A1, bloqueia o deploy |
| 2 | Ordem entre os dois sistemas | **CORRETA** — mas 🔴 A2 e 🟡 A5 produzem o estado proibido por outra via |
| 3 | Trilha só com código | **QUASE** — 🟡 A4: `caseRef` aceita dado pessoal |
| 4 | Muros de banco | **PROVADO em DEV** · **INCONCLUSIVO em produção** (herdado do pentest) |
| 5 | Reuso da view da D59 | **RESPEITA a D59** — com duas condições (🔵 A8) |
| 6 | A D64 envelheceu? | **SIM** — 🟡 A6, decisão do dono, o gate não a toma |
| 7 | Vazamento no e-mail da clínica | **LIMPO** — nenhum achado |

---

## 🔴 A2 — A chave de idempotência é escolhida pelo cliente, e o replay dela corta o acesso **sem** pausar a cobrança

**Onde.** `packages/contracts/src/suspension.ts:123` (`CarimboSchema`),
`packages/contracts/src/suspension.ts:145-151` (`suspensionIdempotencyKey`),
`apps/admin/lib/actions/suspension.ts:127`,
`apps/admin/lib/stripe-admin.ts:1065-1082`.

**O mecanismo.** A chave enviada ao Stripe é
`tenant-pausar-<tenantId>-<criadoEm>`, e `criadoEm` vem **do cliente**. O
servidor só valida que é um ISO 8601 (`z.string().datetime()`) — não valida
**frescor** nem amarra o carimbo a uma tentativa específica. O Stripe retém
chaves de idempotência por **24 h** e, ao receber a mesma chave com o mesmo
corpo, **repete a resposta original sem executar a operação**.

**Prova conceitual.** Com uma sessão de admin:

1. Suspender a clínica X às 10:00 com carimbo `C` → o Stripe pausa de verdade,
   a suspensão é gravada.
2. Reativar às 11:00 → `pause_collection: ""`, a assinatura **volta a cobrar**.
3. Suspender X de novo às 12:00 **reenviando o mesmo `criadoEm` `C`** (basta
   repetir o payload da server action — é um endpoint HTTP; ou reconfirmar de
   uma aba deixada aberta na etapa 2, onde o carimbo foi cunhado em
   `suspension-dialog.tsx:110` e não é renovado no clique).
4. O Stripe reconhece a chave, **repete o 200 de 10:00 e não pausa nada**.
   `pausarCobrancaDaAssinatura` devolve `{ pausada: true }` — ela só olha a
   ausência de exceção (`stripe-admin.ts:1071-1076`).
5. A action segue para o banco, grava a suspensão, e a tela mostra **sucesso com
   "cobrança pausada"**.

**Resultado: clínica sem acesso e sendo cobrada, com a tela afirmando o
contrário.** É exatamente o desfecho que a D61 proíbe, e a única testemunha do
erro é a fatura que o cliente recebe.

**Por que o aparato de idempotência não deveria estar aqui.** O docblock do
arquivo justifica `idempotencyKey` explícita pelo caso do `prices.create`, que
**cria** um recurso novo a cada POST. `subscriptions.update` com
`pause_collection` é **setar estado**: aplicá-lo duas vezes tem o mesmo efeito
que aplicá-lo uma. A chave não protege contra nada nesta operação — e abre o
replay acima.

**Correção proposta** (as três, em ordem de importância):

1. **Verificar o estado real depois de escrever.** Após o `update`, um
   `stripe.subscriptions.retrieve(id)` (leitura — não passa pelo cache de
   idempotência) e afirmar `pause_collection?.behavior === "void"` antes de
   gravar no banco. É o único passo que pega o replay, e transforma
   `{ pausada: true }` de "não deu erro" em "está pausada".
2. **Tirar o carimbo do cliente da chave**: nonce gerado no servidor por
   tentativa. Pausar/retomar são naturalmente idempotentes, então um duplo-submit
   sem chave compartilhada é inofensivo — e a segunda suspensão já é barrada pelo
   índice parcial.
3. **Defesa em profundidade**: recusar `criadoEm` com mais de ~10 min
   (`.refine()` no `CarimboSchema`). Não substitui os dois acima.

**Reteste obrigatório**: repetir o roteiro de 1 a 5 em modo test e provar que o
passo 5 agora falha com `bad_gateway` e **banco intocado**.

---

## 🔴 A3 — A clínica suspensa continua entrando pela porta de API (e ela é a porta que custa dinheiro)

**Onde.** `apps/web/lib/app-context.ts:125-162` (`getApiContext`) — **não** lê
`tenantSuspension`. Compare com `requireAppContext:190-219`, que lê.

**O mecanismo.** O gate da D66 foi instalado em `requireAppContext` (páginas e
server actions). `getApiContext` é a porta **paralela** das rotas de API e
recebeu apenas as checagens de sessão, vínculo e assento. Suspender não revoga
sessão nenhuma, então o cookie de quem já estava logado continua valendo.

Consumidores hoje: `apps/web/app/api/deepgram/token/route.ts:21` e
`apps/web/app/api/consulta/[id]/stream/route.ts:20`.

**Por que o gate de assinatura não segura.** `pause_collection` **não altera o
`status` da assinatura no Stripe** — ela continua `active`. O webhook copia
`snapshot.status` (`apps/web/app/api/webhooks/stripe/route.ts:101`), então o
nosso `Subscription.status` permanece ativo e
`assertActiveSubscriptionApi` (`apps/web/lib/billing.ts:102-116`) deixa passar.
A suspensão **desliga a cobrança e mantém a capacidade paga ligada**.

**Prova conceitual.** Membro com papel de prontuário numa clínica suspensa, com
sessão já aberta: `POST /api/deepgram/token` → **200 com token efêmero do
Deepgram**. O docblock da própria rota registra que "a conexão WS, uma vez
aberta, persiste além da expiração do token". Transcrição rodando, ASR e IA
faturando contra o orçamento free-tier do `AGENTS.md`, e a clínica **não está
sendo cobrada** (a cobrança foi pausada com `void`).

**Agravante de história.** O comentário em `app-context.ts:139-151` descreve
este mesmo furo, com estas mesmas rotas, para o **assento inativo** ("cunhava
token do Deepgram na conta paga da clínica e lia o stream das consultas dele,
indefinidamente"). A correção do Épico 21 foi posta em `getApiContext`; o gate da
suspensão não foi. **Segunda ocorrência da mesma classe** — pela regra 5 do meu
papel, isto pede guard automático, não só o fix pontual.

**Por que os testes não pegaram.** `apps/web/test/app-context-suspensao.test.ts`
conta os call-sites de `allowSuspendedTenant` (teste de alcance, 18 testes
verdes). Ele prova que a **exceção** não vazou; não prova que o **gate** cobre
todas as portas. `app-guard-cobertura.test.ts:161` testa `getApiContext` só para
assento.

**Correção proposta.**

1. Ler a suspensão em `getApiContext`, na mesma rodada da membership, e devolver
   **403** (as rotas de API não redirecionam). Sem opção de escape: nenhuma das
   duas rotas de API é export nem chamado.
2. **O guard automático (regra 5):** estender
   `apps/web/test/app-guard-cobertura.test.ts` com uma tabela única — *para cada
   porta (`requireAppContext`, `getApiContext`) × cada bloqueio (assento,
   suspensão), a porta barra* — de modo que o próximo bloqueio nasça obrigado a
   preencher as duas colunas.

**Reteste obrigatório**: `POST /api/deepgram/token` com clínica suspensa deve
devolver 403.

---

## 🟡 A1 — A chave restrita do Stripe não cobre escrita em `Subscription` (CONFIRMADO — bloqueia o deploy)

**Onde.** `apps/admin/lib/stripe-admin.ts:30-36` (docblock da credencial),
`apps/admin/lib/stripe-admin.ts:1017-1027` (o aviso do próprio sprint),
`apps/admin/lib/env.ts:52-62`, `docs/specs/SEGURANCA-ADMIN.md:159-160`.

**Confirmação.** A `SEGURANCA-ADMIN.md` descreve a chave de produção como
restricted key com escrita **só** em `Prices`, `Products` e
`Subscription Schedules`. `Subscription Schedules` e `Subscriptions` são recursos
**diferentes** na matriz de permissões do Stripe.
`pausarCobrancaDaAssinatura` chama `stripe.subscriptions.update` —
`subscriptions.write`, que aquela lista **não cobre**.

E o `env.ts` **exige** `rk_` em produção (finding Y1, sprint 6). Ou seja: não há
como produção rodar com a `sk_test_` completa que mascara o problema em dev.

**Dimensão do risco.** O modo de falhar é **seguro, mas total**:

- 403 do Stripe → `classificarErroStripe` devolve `auth`
  (`stripe-admin.ts:174`) → a action devolve `bad_gateway` com *"A clínica NÃO
  foi suspensa e continua com acesso — nada foi alterado"*, banco intocado.
- Consequência: **nenhuma clínica pode ser suspensa em produção**. A feature
  nasce morta no ambiente onde importa, e só se descobre no primeiro caso real —
  provavelmente uma denúncia, que é a urgência que motivou o sprint.
- Risco derivado, e é o que me preocupa: operador bloqueado no meio de uma
  denúncia tende a resolver à mão (pausar no dashboard do Stripe + suspender por
  outro caminho), produzindo exatamente a divergência entre os dois sistemas que
  este sprint inteiro foi desenhado para evitar.

**O que precisa acontecer antes do deploy**, nesta ordem:

1. Acrescentar **`Subscriptions: write`** à restricted key de produção e
   atualizar a lista em `docs/specs/SEGURANCA-ADMIN.md:159-160` e no docblock de
   `stripe-admin.ts:30-36` — a doc afirma least-privilege e passaria a mentir.
2. **Verificação ativa**, porque "só quebra em produção" é a assinatura desta
   classe de defeito (mesma família dos GRANTs): um check de diagnóstico no
   painel que faça uma chamada inócua de escrita em modo test/uma leitura de
   permissão e diga se a key aguenta pausar — no espírito do diagnóstico de 2FA
   do sprint 3.
3. Confirmar no checklist de go-live que a chave **não** ganhou nada além disso
   (nada de `Customers`, nada de `Invoices`).

---

## 🟡 A4 — `caseRef` aceita dado pessoal e clínico dentro da trilha append-only

**Onde.** `packages/contracts/src/suspension.ts:99-108`.

A regex é `/^[A-Za-z0-9._/#-]*$/` com teto de 64. Ela barra **espaço**, e o
comentário conclui daí que "um protocolo cabe, uma narrativa não".

**Prova** (executada, `node -e` sobre a regex do arquivo):

| Entrada | Resultado |
|---|---|
| `CH-2026-0912` | aceito (uso pretendido) |
| `MARIA.DA.SILVA/CPF-12345678900` | **aceito** |
| `paciente.joao.hiv.positivo` | **aceito** |
| `CRM-SP-123456/denuncia-de-fraude-do-dr-silva` | **aceito** |
| `""` (string vazia) | **aceito** — o quantificador é `*`, não `+` |

Ponto separado por vírgula/ponto é prosa com outro separador. O valor entra em
`AdminAuditLog.metadata` em `business-data-access.ts:2668` e em
`actions/suspension.ts:185`, e a `AdminAuditLog` **não tem UPDATE nem DELETE**
por GRANT (`grant-admin-write.sql:206`) — é permanente por construção.

**Por que isto importa mais aqui do que pareceria.** A D62 fechou o vocabulário
do motivo justamente porque *"código fechado também resolve de graça o risco de
o admin escrever dado de paciente no motivo"*. O `caseRef` reabre esse risco pela
porta ao lado. E dado pessoal em log imutável colide de frente com o direito de
eliminação da LGPD (art. 18): não há como atender um pedido de exclusão sobre uma
tabela que ninguém pode apagar.

Não classifiquei 🔴 porque não há exposição a terceiro nem exploração externa —
depende de um admin digitar. Mas é um defeito de **minimização**, e a
consequência é irreversível.

**Correção proposta.** Trocar o campo livre por um par estruturado, que é o que
a intenção do comentário já descreve: `caseRefTipo` (`CHAMADO` | `OFICIO` |
`PROTOCOLO`) + `caseRefNumero` com `/^[A-Za-z0-9-]{1,32}$/` **e exigência de ao
menos um dígito**. Nome não vira número de protocolo. Enquanto isso não vier, o
mínimo é trocar `*` por `+` e exigir um dígito, e normalizar `""` para `null`
antes do metadata (`caseRef?.trim() || null`, não `caseRef ?? null`).

---

## 🟡 A5 — `not_found` do Stripe é lido como "não há cobrança", e pode ser "há outra cobrança"

**Onde.** `apps/admin/lib/stripe-admin.ts:1079`,
`apps/admin/lib/actions/suspension.ts:130-136`.

Quando o Stripe devolve 404 para o `stripeSubId`, o código conclui
`assinatura_inexistente`, zera o id e **segue suspendendo**. O comentário admite
as duas causas: *"cancelada, ou id defasado da nossa cópia"*.

**Prova conceitual.** As duas causas não têm a mesma consequência. Se o id está
**defasado** — webhook perdido, ou cliente que assinou de novo depois de um
cancelamento — existe no Stripe uma assinatura **ativa** que o 404 não menciona.
Nós cortamos o acesso e ela continua faturando: **sem acesso e cobrada**, de
novo. A inferência "404 no nosso id ⇒ não há cobrança em lugar nenhum" não se
sustenta, e é feita em silêncio.

**Correção proposta.** No ramo `not_found`, antes de concluir: listar as
assinaturas do **customer** (`subscriptions.list({ customer, status: "active" })`)
e (a) pausar o que achar, ou (b) recusar a suspensão com mensagem explícita
mandando o operador conferir o Stripe. Concluir "não há nada" sem olhar o cliente
é a única parte deste arquivo que adivinha.

---

## 🟡 A6 — A D64 envelheceu, e a decisão é do dono

**Onde.** D64 na `SPEC-ADMIN-OPERACAO.json`; DIV1; `apps/admin/lib/actions/suspension.ts:352-372`.

A D64 autoriza qualquer `AdminUser` a suspender, com um argumento explícito:
*"a régua da D54 é reversibilidade: suspensão se desfaz num clique"*. A própria
D64 já registra a ressalva de que a D61 mudou o peso disso. **O gate confirma que
mudou:** reverter no nosso lado devolve o acesso, mas não desfaz o que aconteceu
no Stripe — faturas anuladas com `void` durante a pausa **não voltam** na
reativação (é justamente o que `behavior: "void"` escolheu, e está certo). A
premissa "reversível num clique" é falsa para a metade financeira.

**E a mitigação que sobrou é frágil**, de três maneiras:

1. `readAdminUsersParaAviso(exceptAdminId)` devolve **lista vazia** quando só
   existe um admin, ou quando quem suspendeu é o único. Ninguém é avisado, e
   nada indica isso.
2. O envio inteiro está dentro de `try/catch` que só chama `capturarFalha`
   (`suspension.ts:370-372`) — Resend fora, ninguém sabe. A mitigação da D64
   **falha aberta**, e sem trilha própria (não há linha de auditoria para "aviso
   não saiu").
3. O e-mail é *posterior*: ele informa, não trava. Contra um admin comprometido
   — a hipótese que o próprio `admin-audit.ts:52-54` já levanta para os avisos —
   informar depois não impede nada.

**Não tomo esta decisão.** Registro a recomendação: **antecipar a DIV1 (RBAC)
antes de o sprint 8 ir a produção**, ou, se o dono preferir lançar sem, aceitar o
risco por escrito, com data e dono, como `D*` novo. Duas alternativas mais
baratas que o RBAC completo, se a pressa vencer: (a) restringir suspensão a uma
allowlist de `AdminUser.id` em env, e (b) tornar o aviso da D64 **fail-closed**
(se não houver a quem avisar, ou se o envio falhar, a suspensão não conclui).

Pelo prompt do sprint, **isto é ponto de parar e avisar** — está avisado aqui e
na linha de `docs/BUGS.md`.

---

## 🟡 A7 — Pausa órfã no Stripe não tem trilha nem reconciliação

**Onde.** `apps/admin/lib/actions/suspension.ts:137-151`.

`tenant.suspension_partial` cobre um caminho: Stripe pausou, **banco falhou**. O
caminho oposto não tem cobertura: o `subscriptions.update` **aplicou** e a
resposta se perdeu (timeout de 20 s, queda de conexão). Aí o `catch` devolve
`bad_gateway`, o banco fica intocado — e a assinatura fica **pausada no Stripe
sem nenhum registro nosso**. A clínica usa o produto de graça, por tempo
indeterminado, e nada em tela nenhuma sabe.

O projeto já tem o padrão certo para exatamente isto: a reconciliação de cupons
órfãos (`listStripeCouponsByOrigin`, sprint 4), que nasceu do mesmo raciocínio.

**Correção proposta.** (a) Gravar `tenant.suspension_partial` também neste ramo
(com `kind` do erro), já que a operação **pode** ter mudado a conta de cobrança;
e (b) acrescentar à reconciliação existente um lado que liste assinaturas com
`pause_collection` ativo **sem** `TenantSuspension` aberta correspondente.

---

## 🔵 A8 — `tenant-notice.ts` respeita a D59, com duas condições

**Veredito: RESPEITA a intenção da D59, não a contorna.** As razões, na ordem em
que a D59 as coloca:

| Exigência da D59/D63 | Estado em `packages/db/src/tenant-notice.ts` |
|---|---|
| Nada de `GRANT SELECT ON "user"` | Cumprido — `grant-admin-write.sql:160` continua sem ele; a leitura passa pela view |
| Objeto **estreito** | Cumprido — a view expõe `(id, email)` e nada mais (`20260807020000_..._view/migration.sql:67-70`) |
| Não virar porta genérica | Cumprido — assinatura fixa `(tenantId)`, sem parâmetro de tabela/coluna/filtro; os ids saem de `member` do próprio tenant, filtrados por `role contains "ADMIN"` |
| Minimização | Cumprido — só a gestão da clínica alvo, não todos os médicos |
| Leitura auditada com finalidade | **Cumprido por herança**: a leitura é efeito de um ato já auditado (`tenant.suspended`), e o e-mail **nunca é exibido no painel** — vai direto para o Resend |

Duas condições para o 🔵 não virar 🟡 depois:

1. A **dívida de nome já registrada no arquivo** (linhas 20-30) tem que ser paga
   junto com a onda 2 da D63: uma view com nome neutro, e as duas chamadas
   migrando juntas. Enquanto isso, o nome `support_reply_recipient` esconde um
   segundo consumidor de quem for auditar por grep.
2. A view não pode ganhar coluna. Um `SELECT *` sobre ela hoje traz dois campos;
   a D63 proíbe explicitamente que ela cresça sem revisão.

Confirmado também que `sendEmail` só loga o destinatário fora de produção
(`apps/admin/lib/email.ts:47-51`) — nenhum e-mail de usuário vai para log de
produção.

---

## 🔵 A9 — Achados menores

- **`check-types` do `apps/admin` está vermelho.**
  `node ../../node_modules/typescript/bin/tsc --noEmit` sai com **exit 2**: três
  `TS2578: Unused '@ts-expect-error' directive` em
  `apps/admin/test/zz-probe-suspensao.test.tsx:5,7,9`. Não é segurança, mas é um
  gate do sprint que não fecha.
- **Feed ICS não olha suspensão.** `apps/web/app/api/calendar/[token]/route.ts`
  continua servindo a agenda de uma clínica suspensa. **Sem PHI** (todo VEVENT
  sai como "Consulta — Zyma", só horário/duração/status) e é token rotacionável,
  então o impacto é metadado de agenda. Registro para a decisão ser consciente,
  não como bug.

---

## O que foi PROVADO verde

### Alvo 2 — a ordem, nos dois sentidos (leitura de código, completa)

| O que a D61 exige | Onde está implementado |
|---|---|
| Suspender: **Stripe → banco** | `actions/suspension.ts:117-163` — a chamada ao Stripe precede `suspendTenant`, e o `catch` do Stripe devolve antes de tocar o banco |
| Reativar: **banco → Stripe** | `actions/suspension.ts:239-282` — `reactivateTenant` primeiro, `retomarCobrancaDaAssinatura` depois |
| Meio-aplicado deixa **com acesso e sem cobrança** | Confirmado nos dois sentidos, pelo posicionamento dos `return` |
| `behavior: "void"`, nunca `keep_as_draft` | `stripe-admin.ts:1073` |
| Retomar com `""`, nunca `null` | `stripe-admin.ts:1100` |
| Falha do Stripe ao suspender ⇒ banco intocado | `actions/suspension.ts:137-151` |
| Falha do banco após o Stripe ⇒ `tenant.suspension_partial` + Sentry + tela com o estado real | `actions/suspension.ts:174-199` |

**A ordem em si não tem furo.** Os dois estados "sem acesso e cobrada" que
encontrei (🔴 A2, 🟡 A5) **não vêm da ordem** — vêm de a action **acreditar** que
o Stripe pausou quando ele não pausou. É um defeito de verificação, não de
sequência, e a correção 1 do A2 (ler de volta o estado) fecha os dois.

### Alvo 3 — a trilha

`tenant.suspended`, `tenant.suspension_partial` e `tenant.reactivated` são
literais do union tipado (`admin-audit.ts:143-145`). O metadata gravado nos três
caminhos contém **apenas**: `suspensionId` (cuid), `reason` (enum), `stripeSubId`
(id do Stripe), `cobrancaPausada` (booleano), `reactivatedAt` (ISO) e `caseRef`.
Nenhuma mensagem de erro, nenhum nome de admin, nenhum texto de formulário entra
na trilha. **O único vetor de texto livre é o `caseRef` — achado A4.**

### Alvo 4 — os muros de banco (sonda somente-leitura em DEV, `pg_catalog`)

| Exigido | Medido |
|---|---|
| Tabela + enum de 6 valores | ✅ os 6 labels, na ordem da SPEC |
| Índice único **parcial** | ✅ `TenantSuspension_tenant_aberta_unica ... WHERE ("reactivatedAt" IS NULL)` |
| RLS **enabled + forced** | ✅ `relrowsecurity=true`, `relforcerowsecurity=true` |
| 1 policy fail-closed | ✅ `tenant_isolation`, USING e WITH CHECK com `current_setting('app.current_tenant', true)` — sem GUC, NULL, nenhuma linha |
| `zyma_app` só SELECT | ✅ SELECT nas 9 colunas, **zero** INSERT/UPDATE/DELETE (`check-app-write-grants.mts` verde nas 6 tabelas) |
| Migration aplicada | ✅ `20260810000000_tenant_suspension`, `finished_at` preenchido (a tentativa revertida do GRANT também está no histórico, como a migration documenta) |
| Model no allowlist do guard | ✅ `check-admin-access.mjs:157` |

**UPDATE por coluna do `zyma_admin`: INCONCLUSIVO, e não por descuido.**
`zyma_admin` **não existe em DEV** (`pg_roles` confirma: só `zyma_app` e
`neondb_owner`), exatamente como o `AGENTS.md` registra. As duas linhas corretas
estão escritas em `grant-admin-write.sql:198-199` — `GRANT SELECT, INSERT` e
`GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId")`, sem DELETE. **Mas
arquivo não é banco.** Isto herda integralmente o inconclusivo de maior
alavancagem do `docs/PENTEST-ADMIN.md` ("os GRANTs foram aplicados?") e só fecha
com a sonda lá descrita rodada **em produção**, no corte.

### Alvo 7 — o e-mail da clínica

Lido linha a linha (`actions/suspension.ts:327-345`). Ele leva: nome da clínica,
o **rótulo neutro** de `SUSPENSION_REASON_EMAIL_LABEL`, o estado da cobrança, e
as duas saídas (exportar acervo, abrir chamado). **Não leva** a classificação
interna (`SUSPENSION_REASON_LABEL` fica só no e-mail dos admins), não leva
`caseRef`, não leva `tenantId`, não leva nada clínico. `CONTA_DE_TESTE` não
dispara e-mail para a clínica, pelo dado e não por `if`
(`SUSPENSION_REASON_NOTIFICA_CLINICA`). **Nenhum achado.**

### Testes de terceiros que rodei

| Suíte | Resultado |
|---|---|
| `apps/web/test/app-context-suspensao.test.ts` + `app-guard-cobertura.test.ts` | 18 passaram — provam o **alcance da exceção**, não a cobertura do gate (ver A3) |
| `apps/admin/test/zz-probe-suspensao.test.tsx` | 2 passaram — etapa 2 nomeia os três efeitos, inclusive o ramo `CONTA_DE_TESTE` |

---

## Áreas OWASP sem achado neste diff

Injeção (o único SQL cru é o `$queryRaw` parametrizado de `tenant-notice.ts:54`,
com `ANY($1)`), XSS (nenhum `dangerouslySetInnerHTML` na UI nova), rate limiting
(namespace próprio `suspensao:<acao>:<adminUserId>`, 10 escritas/5 min —
`ADMIN_COUPON_WRITE_LIMIT`; permanece a dívida conhecida de o balde ser um `Map`
em memória, por instância serverless, mesma classe do B38 e do 🟡 B do pentest),
upload e SSRF (fora do diff), secrets (nenhuma chave nova; `getAdminEnv` continua
lazy).

**`npm audit` não rodou**: `pnpm` está quebrado nesta máquina. Fica como
pendência de verificação, não como achado.

---

## Bloqueio

Pela regra 2 do `AGENTS.md`, **gate vermelho bloqueia o `done` do sprint 8**. Os
dois 🔴 (A2, A3) precisam de correção e reteste. O 🟡 A1 não bloqueia o `done` da
branch, mas **bloqueia o deploy** — a feature não funciona em produção sem ele. O
🟡 A6 precisa de decisão registrada do dono, com data, e não de correção técnica.

## Fonte

Auditoria feita sobre `8451bf7`, branch `feat/admin-s8-suspensao`, por leitura
de código dos sete arquivos do sprint, sonda somente-leitura no banco de DEV,
execução das suítes de teste existentes e `tsc --noEmit`. Sem sessão autenticada
no painel, sem escrita em banco, sem escrita no Stripe.
