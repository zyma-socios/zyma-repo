# Sprint 8 · `testar-sistema:falhas`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | `qa-tester` |
| **Veredito** | 🔴 **reprovado** — os 10 cenários obrigatórios passam, mas a sabotagem alcançou o desfecho que a D61 proíbe (B78, executado) |
| **Escopo** | Sprint 8 — Suspensão de clínica, feature 8.3 (a ação em dois sistemas) |
| **Árvore** | `feat/admin-s8-suspensao`, avaliado em `8451bf7` |
| **Artefato** | `apps/admin/test/suspensao-sabotagem.test.ts` — 52 testes, novo |

## Por que este gate existe neste sprint

A `gates_razao` da SPEC não deixa margem: *"o caso central deste sprint é o
Stripe fora NO MEIO da operação — não é extra, é o cenário principal"*.
Suspender acontece na cobrança de um terceiro **e** no nosso banco, e transação
distribuída não existe. O que existe é **ordem** e **idempotência**, e as duas
só se provam sabotando.

A regra que todo cenário abaixo verifica, em uma linha:

> **A clínica nunca pode ficar sem acesso E sendo cobrada.**
>
> `suspender` → Stripe primeiro, banco depois → falha do banco: pausada, acesso intacto
> `reativar` → banco primeiro, Stripe depois → falha do Stripe: acesso de volta, ainda pausada

## O que é dublê e o que é real

A fronteira decide o que o relatório pode afirmar.

- **REAIS**: `lib/actions/suspension.ts`, `lib/stripe-admin.ts` (classificação do
  erro e as duas escritas), `lib/business-data-access.ts` (tradução
  `P2002` → `TenantAlreadySuspendedError`, o CAS do `updateMany`, a atomicidade
  com a trilha), `lib/admin-audit.ts`, `lib/observability.ts` (`capturarFalha`
  de verdade) e `lib/rate-limit.ts`.
- **DUBLÊS**: SDK do `stripe`, `@repo/db`, `@sentry/nextjs`, enviador de e-mail
  e contexto de sessão.

Três propriedades tornam o dublê **prova**, e não cenário:

1. **A conta Stripe falsa honra a `idempotencyKey`** — mesma chave devolve a
   resposta guardada **sem executar**, como o Stripe faz por 24h. Sem isso o
   cenário 4 passaria por acidente e o B78 seria indemonstrável.
2. **O índice único parcial é reserva, não varredura no commit** — o `create`
   trava o `tenantId` no ato (como o Postgres trava a segunda inserção antes de
   a primeira commitar) e a reserva é desfeita no rollback. Sem isso, dois
   `Promise.all` simultâneos criariam duas linhas e o teste de duplo-submit
   mediria a ordem do event loop.
3. **A transação desfaz de verdade** — `$transaction` trabalha sobre uma cópia e
   só publica se o callback resolver.

Nenhuma chamada de rede, nenhum recurso criado em conta nenhuma, nenhum banco
tocado — **nem o de dev**.

## Os 10 cenários obrigatórios

| # | Cenário | Esperado (SPEC 8.3) | Observado | Veredito |
|---|---|---|---|---|
| 1 | Stripe fora (timeout **e** 5xx) ao suspender | Banco intocado, clínica ativa | `bad_gateway`; zero linhas em `TenantSuspension`; zero `tenant.suspended`; zero `tenant.suspension_partial`; reserva do índice liberada; `pause_collection` continua nulo; nenhum e-mail sai; mensagem diz "NÃO foi suspensa / continua com acesso" e não vaza `ETIMEDOUT` nem `request-id` | ✅ |
| 2 | Stripe OK + banco falhando | `tenant.suspension_partial` com os dois ids, Sentry, tela com o estado REAL | Pausa efetiva confirmada (`behavior: void`); `ok: false, code: internal`; `tenant.suspension_partial` com `targetTenantId` **e** `metadata.stripeSubId`; `tenant.suspended` **ausente**; Sentry 1×; mensagem diz "a cobrança **FOI** pausada … resolver à mão"; `tenantId` liberado, retry funciona | ✅ |
| 3 | A trilha do parcial também falhando | Sobra `console.error` nomeando a inconsistência | `INCONSISTÊNCIA CRÍTICA` no log, com `suspension_partial`, o `tenantId` e o `stripeSubId`; banco totalmente vazio; a tela continua dizendo que a cobrança foi pausada | ✅ |
| 4 | Duplo-submit, mesmo carimbo | Uma pausa, uma linha, 409 de negócio | Sequencial e **simultâneo** (`Promise.all`): exatamente 1 sucesso + 1 `conflict`; 1 linha; 1 pausa efetiva + 1 replay; **não** é `internal` e **não** aciona o Sentry (duplo-submit é caminho normal) | ✅ |
| 5 | Confirmação nova depois de reativar | O Stripe não engole como duplicata | suspender→reativar→suspender com carimbos distintos: 2 pausas efetivas, zero replays, 2 linhas no histórico e 1 aberta. Prova direta: a chave carrega o carimbo, e `pausar` ≠ `retomar` | ✅ |
| 6 | Assinatura inexistente no Stripe (`not_found`) | Não é falha; metadata registra que seguiu sem pausa | `ok: true`, `cobrancaPausada: false`, `metadata.cobrancaPausada = false`; o Stripe **é** chamado (não é atalho preventivo); e-mail da clínica diz "não havia assinatura ativa para pausar" e nunca afirma pausa | ✅ (ressalva em B82, já aberto) |
| 7 | `stripeSubId` nulo (onboarding/INCOMPLETE) | Suspende sem chamar o Stripe | Zero chamadas ao SDK, nas duas variantes (coluna nula e `Subscription` inexistente); reativar também não chama | ✅ |
| 8 | Reativar com o Stripe fora | Acesso volta, erro honesto sobre os dois lados | `bad_gateway` com a suspensão **fechada** no banco e `tenant.reactivated` gravada; assinatura segue pausada; Sentry 1×; mensagem cita "acesso foi devolvido", "cobrança continua pausada" e "painel do Stripe" | ✅ |
| 9 | Reativar o que não está suspenso | 409 pelo CAS, nunca em silêncio | `conflict` com zero chamadas ao Stripe e zero trilha; duplo-submit de reativar retoma uma vez só; segunda tentativa não escreve trilha | ✅ |
| 10 | E-mail falhando | Não derruba a suspensão | Falha da clínica, dos admins, das duas, e do resolvedor de destinatários: `ok: true` nos quatro, com a suspensão de pé nos dois sistemas; os dois `try/catch` são independentes (um não engole o outro); `CONTA_DE_TESTE` avisa admin e não avisa clínica | ✅ |

### Extras que a lista não pedia e o arquivo cobre

- **A ordem, observada e não presumida**: um log cronológico dos dois sistemas
  prova `stripe.update` antes de `db.create` ao suspender, e `db.updateMany`
  antes de `stripe.update` ao reativar.
- **`behavior: "void"` na pausa e string vazia (`""`) na retomada** — com
  asserção explícita de que não é `keep_as_draft` (faturaria o período pausado)
  nem `null` (que o SDK lê como "não mexa neste campo": passaria sem erro e sem
  efeito).
- **Atomicidade nos dois sentidos**: trilha falhando ⇒ nada é gravado. Na
  reativação, o rollback mantém a suspensão **aberta** e a cobrança pausada —
  coerente com o acesso ainda cortado.
- **Borda**: motivo fora do enum, `caseRef` com prosa, carimbo não-ISO e clínica
  inexistente morrem **antes** de qualquer sistema ser tocado; o teto de escrita
  responde 429 sem tocar em nenhum dos dois.
- **Confirmação nova disparada com a primeira em voo** (carimbos diferentes,
  requisições sobrepostas): 2 escritas no Stripe, 1 linha. Inócuo — pausar o que
  já está pausado não tem efeito —, mas por acidente feliz, não por desenho.
  Fica sob teste para continuar assim.

## Achados

### 🔴 B78 — reproduzido, não mais teórico. **Bloqueia o `done`.**

O gate `verificar-seguranca:full` abriu o B78 por leitura. Aqui ele foi
**executado**, porque a conta falsa honra a `idempotencyKey` como o Stripe
honra. Sequência, toda dentro de um teste:

1. suspender com `criadoEm = T1` → pausa real;
2. reativar → cobrança de volta;
3. suspender **reusando `T1`** (aba parada na etapa 2, replay do payload da
   server action — o `criadoEm` vem do cliente e é validado só como ISO).

Observado: `subscriptions.update` cai no **replay**, nada é executado no Stripe,
`pausarCobrancaDaAssinatura` conclui "pausada" da **ausência de exceção** e
devolve `pausada: true`. A action grava a suspensão, responde `ok: true` com
`cobrancaPausada: true`, e a trilha — append-only, para sempre — registra a
mesma afirmação falsa.

**Resultado: clínica sem acesso E sendo cobrada.** É literalmente o desfecho que
a D61 existe para proibir, e o motivo pelo qual este gate não pode ser verde.

O contraste com o cenário 5 é o diagnóstico: lá o carimbo **novo** prova que a
chave funciona; aqui o carimbo **reusado** prova que ela não protege nada —
pausar já é idempotente por natureza, e a chave só consegue transformar um
sucesso real num sucesso de mentira. Fix na linha do B78: confirmar com
`subscriptions.retrieve` depois do update (leitura não passa pelo cache de
idempotência), ou nonce do servidor por tentativa.

Testes: `describe("B78 reproduzido: ...")` — um `it` documentando o estado
observado e dois `it.fails` descrevendo o comportamento correto.

### 🟡 B85 (novo) — a reativação retoma a assinatura **atual**, não a que pausou

Fora do roteiro da SPEC. `suspendTenant` grava em
`TenantSuspension.stripeSubId` exatamente qual assinatura foi pausada — o dado
existe e `readActiveSuspension` já o devolve. Mas `reactivateTenantAction`
chama `readSubscriptionForSuspension` de novo e retoma o que estiver em
`Subscription.stripeSubId` **naquele momento**.

Enquanto suspensa a clínica não mexe no próprio plano, mas o Stripe mexe:
`INADIMPLENCIA` é um dos seis motivos, e é justamente o caso em que a assinatura
pode ser cancelada durante a suspensão e a nossa cópia trocada ou zerada por
webhook. Duas variantes reproduzidas:

- **trocada** (`sub_antiga` → `sub_nova`): reativa `sub_nova`, e `sub_antiga` —
  a que nós pausamos com `void` — fica pausada para sempre;
- **zerada** (`stripeSubId` vira `null`): a reativação **não chama o Stripe**,
  devolve `ok: true` e nenhuma tela mostra nada, porque as telas leem o nosso
  banco e nele a clínica está ativa.

É o segundo modo caro que a `risco_razao` do sprint nomeia — *"pausar a cobrança
sem cortar acesso (produto de graça em silêncio)"*. Fix: ler o `stripeSubId` da
linha de suspensão que está sendo fechada, não da `Subscription` viva.

### 🟡 B86 (novo) — o guard de GRANT não lê GRANT por coluna, e reprova o lint

`apps/admin/scripts/check-grants-vs-code.mjs` reprova a branch:

```
⛔ O CÓDIGO DO PAINEL USA PRIVILÉGIO QUE O GRANT NEGA
FALTA  UPDATE ON "TenantSuspension"
       ← apps/admin/lib/business-data-access.ts:2723
```

O privilégio **existe** (`grant-admin-write.sql:199`,
`GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension"`).
O regex do lado A (`:155`) casa o privilégio com `[A-Z,\s]+?`, que não aceita a
lista de colunas entre parênteses — a linha inteira é ignorada.

A ironia é o ponto: o critério 8.1 da SPEC **exige** que o GRANT seja por
coluna, e é exatamente essa sintaxe que o guard não enxerga. Consequência real
não é o falso positivo em si — é que `pnpm --filter admin lint` fica vermelho no
sprint que está correto, e a saída habitual ("ignora, é conhecido") é como o
próximo GRANT genuinamente ausente passa batido. Pré-existente a este gate
(nenhum arquivo de produção foi tocado aqui).

## Saúde da suite

- **Arquivo novo**: `apps/admin/test/suspensao-sabotagem.test.ts`, 52 testes.
  Quando este gate começou, `apps/admin/test/` não tinha **nada** de suspensão.
  Durante a execução, o gate irmão `testar-sistema:features` acrescentou
  `suspensao-acoes.test.ts` e `suspensao-banco.test.ts`; os três somam 120
  testes e rodam verdes juntos. A divisão de trabalho é limpa: aqueles cobrem o
  contrato (motivos, rótulos, máquina de estado), este cobre a sabotagem.
- **Suite do painel**: 29 arquivos, **637 testes**, ~7,5 s. Verde em 4 execuções
  consecutivas, e o arquivo novo verde em 12 execuções isoladas + 8 com
  `--sequence.shuffle`. `tsc --noEmit` limpo.
- **Um flake real foi caçado, não tolerado.** A primeiríssima execução do
  arquivo reprovou 7 testes e nunca mais reproduziu (nem a frio, apagando
  `node_modules/.vite`). A evidência apontava para trabalho assíncrono de um
  teste mexendo no estado do seguinte — chamadas ao Stripe e contadores que
  apareciam onde não podiam existir. Duas defesas entraram, em vez de "roda de
  novo que passa":
  1. **detector de vazamento** no `afterEach` — cede o event loop e falha o
     teste **culpado** se qualquer contador se mexer depois do fim dele;
  2. **`vi.setConfig({ testTimeout: 30_000 })`** — na primeira execução a
     resolução de `stripe`, `@repo/db` e do `@sentry/nextjs` importado
     dinamicamente por `capturarFalha` acontece dentro do primeiro teste que as
     usa; estourar o teto ali não reprova só aquele teste, deixa a chamada
     abandonada mexendo no estado compartilhado.
  O detector nunca disparou desde então.
- ⚠️ **Não existe CI.** Não há `.github/workflows/` no repositório: esta suite
  roda só na mão. Vale para o projeto inteiro, não para este sprint — mas a
  regra "teste roda no CI ou não existe" está descoberta, e é assunto da skill
  `configurar-ci-cd`, não deste gate.

## Como reproduzir

```
cd apps/admin && ./node_modules/.bin/vitest run test/suspensao-sabotagem.test.ts
```

Os `it.fails` são intencionais: descrevem o comportamento **correto** e hoje
reprovam. No dia em que B78 e B85 forem corrigidos eles passam a acusar
"esperava falhar e passou", obrigando quem corrigir a apagar o `.fails`. Um `it`
comum documentando o defeito envelheceria calado.

## Veredito

🔴 **Reprovado.** Os 10 cenários obrigatórios da SPEC passam, e a arquitetura da
ordem (Stripe→banco ao suspender, banco→Stripe ao reativar) está correta e agora
protegida por teste. O que bloqueia é o **B78 executado**: existe um caminho
alcançável em que a clínica fica sem acesso e sendo cobrada, com a trilha
afirmando o contrário. Some-se o B85, que produz o desfecho oposto (pausada para
sempre, de graça, em silêncio).

Nada foi corrigido em produção por este gate — o dono da correção é o
`fullstack-developer`, e as linhas propostas estão em `docs/BUGS.md`.
