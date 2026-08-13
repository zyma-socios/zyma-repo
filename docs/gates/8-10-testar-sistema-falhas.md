# Sprints 8 e 10 · `testar-sistema:falhas`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `qa-tester` |
| **Veredito** | 🔴 **reprovado** — a memória da assinatura (sprint 10) grava fatos que **não aconteceram** sob concorrência e sob reentrega fora de ordem; e a defesa do B82 (sprint 8) não enxerga a assinatura em cobrança do cliente inadimplente, que é o cliente mais provável desta feature |
| **Escopo** | Sprint 8 — suspensão (8.3) · Sprint 10 — linha do tempo (10.1 e 10.2). **Só cenário de FALHA**: dependência que cai, resposta que se perde, concorrência, dado sujo, ordem invertida. Features e segurança são outros dois gates, rodando em paralelo |
| **Árvore** | `feat/admin-s8-suspensao`, avaliado em `d74303b` |
| **Artefatos** | `apps/admin/test/suspensao-sabotagem.test.ts` (53 → **78** testes) · `apps/admin/test/timeline-paginacao-sabotagem.test.ts` (**23**, novo) · `apps/web/test/webhook-memoria-sabotagem.test.ts` (**23**, novo) |

## O que este gate perguntou

O sprint 8 já tinha malha de sabotagem (53 testes) e o sprint 10 nasceu com 21
testes da derivação. **Nenhum dos dois cobre o que este gate ataca**, e a razão
é a mesma nos dois casos: os testes existentes param na fronteira do módulo.

- Os 21 do sprint 10 testam a **função pura** `derivarEventosDaAssinatura`.
  Ela nunca vê de onde vem o `anterior`, nem quando o evento chega, nem o que
  acontece com a assinatura quando a memória falha — as três coisas moram
  **fora** dela, no route handler.
- Os 53 do sprint 8 sabotam o Stripe, mas com um dublê de `subscriptions.list`
  que **ignorava o filtro de `status`** e sem como falhar a *segunda* escrita ou
  a leitura de confirmação. Três buracos de instrumentação, três achados.

## O que é dublê e o que é real

| Suíte | REAL | DUBLÊ |
|---|---|---|
| `suspensao-sabotagem` | `actions/suspension.ts`, `stripe-admin.ts`, `business-data-access.ts`, `admin-audit.ts`, `observability.ts`, `rate-limit.ts` | SDK `stripe` (conta falsa com estado, cache de idempotência de 24h e filtro de `status`), `@repo/db`, Sentry, e-mail, sessão |
| `timeline-paginacao-sabotagem` | `business-data-access.ts#readClientTimeline`, `timeline-acoes.ts` | Prisma — `findMany` com `lt` **estrito**, `orderBy desc` e `take`, que é a semântica que o Prisma gera |
| `webhook-memoria-sabotagem` | `app/api/webhooks/stripe/route.ts` inteiro, `lib/subscription-events.ts` | Prisma (transação como **fila de operações**, não cópia-e-substitui — ver abaixo), adapter do Stripe, e-mail, Sentry |

Nenhuma rede. Nenhum banco, nem o de dev.

**A propriedade que faz o dublê do webhook ser prova:** a transação falsa aplica
**operações** no commit (inserção *apenda*, `upsert` é last-writer-wins na
linha) e as leituras vão ao estado já commitado. Uma cópia-e-substitui — que é o
atalho óbvio — faria a última transação **apagar as linhas que a outra
inseriu**, o que o Postgres não faz, e mediria a coisa errada exatamente no
cenário de concorrência.

## Achados

### 🟡 S8-D · a assinatura viva que o `status: "active"` não enxerga → **B112**

O conserto do B82 pergunta pelo CLIENTE quando o nosso `stripeSubId` dá 404. O
filtro é que é estreito: `acharAssinaturaAtivaDoCliente`
(`stripe-admin.ts:1249`) pede `status: "active"`, e no Stripe `past_due`,
`unpaid` e `trialing` são status **diferentes** de `active` — todos com cobrança
viva. `past_due` é a assinatura em régua de cobrança: o Stripe reemite a fatura
e cobra quando o cartão passar.

O cruzamento não é teórico: **`INADIMPLENCIA` é um dos seis motivos da D62**. A
clínica que mais provavelmente será suspensa é a que mais provavelmente está
`past_due` — o único caso em que este filtro erra é o caso mais comum da
feature.

Observado: suspensão devolve `ok: true` com `cobrancaPausada: false`, o acesso é
cortado, `pause_collection` continua `null` na conta e o e-mail afirma à clínica
que *"não havia assinatura ativa para pausar"*. **Sem acesso e sendo cobrada** —
a D61 pela terceira porta (B78 foi a primeira, B82 a segunda).

### 🟡 S8-E · a linha da dúvida aponta para a assinatura errada → **B113**

O B83 fez o ramo de falha do Stripe gravar `tenant.suspension_partial` com
`cobrancaPausada: "indeterminado"`. No caminho do B82 há **duas** assinaturas em
jogo, e quando a *segunda* escrita (a que pode ter aplicado) dá timeout, o
`catch` grava o `stripeSubId` que a variável carrega naquele momento: o
**defasado** (`actions/suspension.ts:222` — a atribuição em `:163` só acontece
depois do `await` que falhou). Quem for conferir abre no Stripe a assinatura que
não existe, conclui "não tem nada aqui" e fecha o caso. A viva fica pausada em
silêncio. O Sentry recebe o mesmo id errado.

O registro da dúvida **existe e funciona** — ele só nomeia a testemunha errada,
que é o modo de falhar mais caro para um registro de reconciliação: ele parece
completo.

### 🔵 S8-F · a leitura de confirmação não tem o backoff das outras leituras → **B114**

`comRetryDeLeitura` envolve **todas** as leituras de `stripe-admin.ts`, com o
argumento escrito no docblock (rate limit e indisponibilidade são transitórios).
O `retrieve` do conserto do B78 ficou de fora — e não é uma leitura qualquer: é
a que decide se uma **escrita já aplicada** será registrada. Medido: um 429 na
confirmação ⇒ `subscriptions.retrieve` chamado **1 vez**, pausa efetiva na conta
(`pause_collection: {behavior:"void"}`), **nenhuma** `TenantSuspension` gravada.

Do lado seguro (clínica com acesso) e a dúvida do B83 cobre o caso — por isso
🔵. O custo é produto de graça até alguém ler a trilha.

### 🔵 S8-G · a reativação afirma o que não conferiu → **B115**

A suspensão aprendeu a diferença entre "não aconteceu" e "não sei". A reativação
ficou na versão anterior desse raciocínio: no timeout do `update` de retomada
ela afirma *"a cobrança continua pausada no Stripe"* — fato que ninguém
conferiu, porque a informação que diria sim ou não é justamente a que se perdeu
— e **nenhuma** linha de dúvida é gravada (nem `suspension_partial`, nem
equivalente). Só o Sentry sabe. Assimetria com o lado gêmeo, mesma classe do B70
e do B83.

### 🟡 S10-B · dois workers, dois eventos, o mesmo `anterior` → **B116**

O `findUnique` que produz o `anterior` roda dentro da transação e **sem lock de
linha** (`route.ts:92`). Sob READ COMMITTED — o padrão do Postgres — duas
transações sobrepostas leem o mesmo estado antigo, cada uma calcula o diff
contra ele, e as duas commitam.

Medido com os dois workers entrelaçados de verdade (o worker A para entre o
`findUnique` e o `upsert`, B roda inteiro, A segue):

- linha do tempo: `[2 → 4]` **e** `[2 → 3]` — a clínica nunca esteve em 2 duas
  vezes. A cadeia de assentos fica descontínua, e a aba passa a descrever um
  caminho que não existiu;
- `Subscription.quantity` termina em **3** (o commit mais recente carrega o
  evento mais **velho**), e é esse número que o gate de acesso lê.

Mesma classe do **B65** (`lastMessageAt` do suporte), que segue aberto:
comparação em memória entre a leitura e a escrita.

### 🟡 S10-C · o evento atrasado conta a história ao contrário → **B117**

O snapshot de `customer.subscription.*` vem do **payload** do evento — estado
congelado no instante em que ele nasceu (só `invoice.*` e
`checkout.session.completed` releem o Stripe, `stripe-payment.ts:495`). O Stripe
reentrega por até três dias e **não garante ordem**.

Medido (terça 2→3, sexta 3→5, o de terça chegando depois): o evento atrasado é
datado corretamente pelo fato (`occurredAt` = terça — o cuidado do sprint 10
está certo) **e derivado contra o estado de sexta**. A aba passa a afirmar
`5 → 3` na terça e `3 → 5` na sexta: a clínica teria estado em 5 antes de estar
em 3. E a `Subscription` **retrocede** para 3, porque o payload velho sobrescreve
o novo. O mesmo vale para o status (um `ACTIVE` velho reabre um `PAST_DUE` novo).

A parte da `Subscription` é anterior ao sprint 10 e é prima do **B91**; o que o
sprint 10 acrescenta é que agora o erro fica **gravado para sempre** numa aba
append-only cuja razão de existir é servir de registro.

### 🔵 S10-D · a memória derruba a fonte da verdade → **B118**

`subscriptionEvent.createMany` está **dentro** da transação do `upsert`. Isso dá
idempotência de graça (o comentário do código explica, e está certo), mas
inverte a gravidade: a tabela nova — que só responde "o que aconteceu com esta
clínica" — passa a poder derrubar a sincronização da assinatura, que é o que o
gate de acesso lê. Medido: `createMany` explodindo ⇒ **500**, `upsert`
revertido, `StripeEvent` não gravado, assinatura dessincronizada até a
reentrega.

O caminho comum está protegido pela condição `eventos.length > 0` (evento sem
diff passa incólume pela mesma sabotagem — testado), e os GRANTs da tabela nova
têm guard próprio. Por isso 🔵: o estrago fica restrito a quem **mexeu** no
plano, que é justamente quem mais precisa que a assinatura esteja em dia.

### Convergência com os outros gates (nenhum ID novo)

- **Perda de evento no empate da paginação** — reproduzida aqui de forma
  independente (varredura completa: 25 de 26 eventos visíveis; vale também
  **entre fontes** e para o **fato atrasado que chega empatado com um cursor já
  servido**). Já aberta como **B90** pelo gate de features e **B101** pelo de
  UI. Não recebe ID novo; a execução daqui é evidência adicional.
- **B91** (assento comprado que não vira evento) é outro mecanismo do mesmo
  eixo — quem escreve primeiro no campo. Confirmado por leitura, não duplicado.

## O que a sabotagem NÃO conseguiu quebrar

Vale registrar o que resistiu, porque é o que o sprint acertou:

1. **A leitura de volta do B78 fecha o replay de idempotência.** `retrieve` não
   passa pelo cache, confirma `behavior === "void"` (e não só a presença do
   objeto — `keep_as_draft` também é pausa, e é a errada). Carimbo reusado ⇒
   suspensão **recusada**, uma pausa efetiva no ciclo, não duas.
2. **"Falhou" ≠ "não aconteceu" está registrado** — nos `kind` em que a dúvida
   existe (`indisponivel`, `rate_limit`, `desconhecido`) e **não** nos que são
   recusa antes de qualquer efeito (`auth`, `invalid`). A distinção é o achado
   do B83 funcionando; o que falta é o *id certo* (S8-E) e o lado da reativação
   (S8-G).
3. **Reentrega do webhook não duplica memória**, nem pelo fast path nem pela
   corrida: o `createMany` está dentro da transação que a PK reverte.
4. **Evento parcial não vira mudança.** `quantity` nula não grava perda de
   assento nem zera a coluna; `plan` nulo não apaga o plano. Bônus da leitura do
   contrato: `quantity` é `min(1).nullable()` no schema, então o `?` truthy do
   `upsert` (`route.ts:116`) **não** tem o bug de zero que aparentava ter.
5. **A ordem dos dois sistemas** (Stripe→banco ao suspender, banco→Stripe ao
   reativar) segue observada, não presumida.
6. **A paginação não repete evento** — o `lt` estrito acerta esse lado. É por
   isso que o conserto do B90 precisa ser cursor **composto** (data + id), e não
   trocar `lt` por `lte`: isso conserta a perda criando duplicata. Há teste para
   os dois lados.

## Carga e veredito de arquitetura

Não há teste de carga executável para esta superfície (o painel é uma conta de
operador; a volumetria do PRD é de clínicas, não de admins). O que **é**
mensurável é a forma da consulta contra os índices que existem — análise
estática, declarada como tal.

A aba faz **3 consultas por página**, cada uma com `take: 26`:

| Fonte | Consulta | Índice disponível | Leitura |
|---|---|---|---|
| `SubscriptionEvent` | `tenantId` + `occurredAt < T`, `ORDER BY occurredAt DESC` | `@@index([tenantId, occurredAt])` | ✅ varredura de índice exata |
| `PlanChangeIntent` | `tenantId` + `createdAt < T`, `ORDER BY createdAt DESC` | `@@index([tenantId])` | ordenação em memória sobre um conjunto pequeno (troca de plano é rara por clínica) |
| `AdminAuditLog` | `targetTenantId` + `action IN (…)` + `createdAt < T`, `ORDER BY createdAt DESC` | `@@index([targetTenantId])` e `@@index([createdAt])`, **separados** | ordenação sobre **todas** as linhas daquele tenant |

O detalhe que transforma isso num gatilho e não numa curiosidade: das ações da
trilha, **doze são de LEITURA**, e a mais frequente é escrita a cada abertura de
ficha (`client.viewed`, `business-data-access.ts:481`). A própria aba grava
`client.timeline_viewed` a cada página. Ou seja: **o conjunto que a consulta
precisa ordenar cresce com as visitas, não com os fatos** — e cada clique em
"ver mais antigos" acrescenta uma linha que a consulta seguinte terá de
descartar. O filtro `action IN` é aplicado *depois* de o índice de tenant
entregar as linhas.

- 🟢 **Confortável hoje.** Uma conta de admin, dezenas de clínicas, trilha na
  casa das centenas de linhas por tenant. Ordenar isso é ruído.
- 🟡 **Atenção** quando qualquer tenant passar de alguns milhares de linhas em
  `AdminAuditLog` — o que chega por uso normal do painel (visitas), não por
  incidentes. Sintoma esperado: a **primeira** página da aba fica lenta antes de
  qualquer outra tela do painel.
- 🔴 **Agir** se a aba passar a paginar rotineiramente além da 2ª página, ou se
  a trilha de um tenant chegar à casa das dezenas de milhares: aí a ordenação
  por página vira custo fixo por clique.

**Fix preventivo de uma linha, para quando o gatilho vier** (não aplicado —
não é defeito, e este gate não toca produção): `@@index([targetTenantId,
createdAt])` em `AdminAuditLog`. Mesma forma do item 6 já registrado em
`docs/BUGS.md` (índice de `FinanceTransaction.paidAt`). ⚠️ Se o conserto do B90
trocar o cursor por **keyset composto** (data + id), o índice composto deixa de
ser preventivo e passa a ser **requisito** — um `WHERE (createdAt, id) < (…)`
sem índice composto degrada mais rápido do que o de hoje.

## Saúde da suíte

| | Antes | Depois |
|---|---|---|
| `apps/admin` | 719 testes | **721 + 46 novos** — 767 no total, 12,2 s |
| `apps/web` | 409 testes | **409 + 23 novos**, 13,9 s |

- Os **três** arquivos deste gate ficam **verdes**: 78 · 23 · 23. Os achados são
  `it.fails` descrevendo o comportamento **correto**, e cada um foi conferido
  rodando uma cópia com `it` comum para garantir que reprova pela asserção
  pretendida — e não por um erro incidental do dublê (10 no admin, 2 no web,
  todas com a mensagem esperada).
- Duas suítes **vermelhas na árvore não são deste gate**:
  `apps/admin/test/timeline-paginacao.test.ts` (B90/B101) e
  `apps/web/test/subscription-events-escrita-local.test.ts` (B91), ambas escritas
  vermelhas de propósito por gates que rodaram em paralelo. Esta última também
  reprova o `tsc` do `web` (dois `PlanId` inexistentes, `ESSENCIAL`/`PROFISSIONAL`).
  Os arquivos deste gate passam `tsc --noEmit` nos dois apps.
- Tempo total das duas suítes: **~26 s**. Muito abaixo do teto de 10 min; nada a
  otimizar.
- Nenhum teste flaky observado. A suíte de suspensão mantém o detector de
  vazamento entre testes (o `afterEach` que confere se sobrou promessa solta),
  e ele continua verde com os 25 casos novos.

### Mudanças no harness compartilhado (`suspensao-sabotagem.test.ts`)

Três, todas retrocompatíveis, e todas porque a instrumentação anterior **não
conseguia expressar** o cenário:

1. `subscriptions.list` passou a honrar o filtro `status` — sem isso, o dublê
   devolveria a assinatura `past_due` e provaria o contrário do que a conta real
   faz (S8-D);
2. `sabotagemStripe` pode devolver `null` para deixar passar uma chamada,
   permitindo falhar só a **segunda** escrita (S8-E);
3. `sabotagemRetrieve` novo, para sabotar a leitura de confirmação (S8-F).

## Como reproduzir

```
cd apps/admin && ./node_modules/.bin/vitest run test/suspensao-sabotagem.test.ts test/timeline-paginacao-sabotagem.test.ts
cd apps/web   && ./node_modules/.bin/vitest run test/webhook-memoria-sabotagem.test.ts
```

Para **ver** cada achado reprovar com a mensagem que o descreve (é assim que a
evidência deste relatório foi produzida):

```
sed 's/it\.fails(/it(/g' test/suspensao-sabotagem.test.ts > test/tmp.test.ts
./node_modules/.bin/vitest run test/tmp.test.ts ; rm test/tmp.test.ts
```

Os `it.fails` são intencionais: descrevem o comportamento **correto** e hoje
reprovam. No dia em que forem corrigidos, passam a acusar "esperava falhar e
passou", obrigando quem consertar a apagar o `.fails`. Um `it` comum
documentando o defeito envelheceria calado.

## Veredito

🔴 **Reprovado**, e o que bloqueia não é o sprint 8 — é o **sprint 10**.

A suspensão está madura: as três correções da semana (B78, B82, B83) resistiram
à sabotagem, e o que sobrou são **bordas da própria defesa** — um filtro estreito
demais (S8-D, que é o único 🟡 com desfecho D61), uma testemunha mal nomeada
(S8-E) e duas assimetrias (S8-F, S8-G).

A linha do tempo é outra história. Ela é **append-only por decisão**, sem UPDATE
nem DELETE em nenhum papel, justamente para responder "o que aconteceu com esta
clínica" — e a sabotagem produziu, por dois caminhos independentes e ambos
comuns em produção (dois webhooks próximos; uma reentrega fora de ordem), linhas
que **descrevem um caminho que a clínica não percorreu**. Registro imutável de
fato errado é pior que registro ausente: o ausente se admite, o errado se cita.
Some-se a perda de evento na fronteira da página, achada em paralelo por outros
dois gates (B90/B101), e o resultado é uma aba que pode, ao mesmo tempo, esconder
um fato e inventar outro.

Nada foi corrigido por este gate. As linhas propostas estão em `docs/BUGS.md`
(**B112 a B118**) — dono: `fullstack-developer` para S8-*, `backend-developer`
para S10-*.

> ⚠️ **Sobre a numeração**: o prompt deste gate reservava a faixa a partir de
> B95. Os gates de features, segurança, acessibilidade e UI, rodando em
> paralelo, ocuparam **B90–B111** antes desta escrita. Para não colidir, os
> achados daqui entram em **B112–B118**.
