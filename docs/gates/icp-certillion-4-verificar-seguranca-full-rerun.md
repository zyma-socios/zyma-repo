# Gate `verificar-seguranca:full` — sprint 4 da `SPEC-ICP-CERTILLION` (**2ª rodada**)

> **"Assinar de verdade, sem pagar duas vezes"**. Piso máximo pelo `gates_razao`.
> Composição **classe A+B** (dado de saúde + dinheiro), superfícies `dash`
> (**NR-03**) e `api` (**NR-06**), módulo `billing` (**NR-06 + NR-07**),
> `ISO-SEG` + `ISO-LGPD`.
>
> A 1ª rodada (`icp-certillion-4-verificar-seguranca-full.md`) **reprovou** por
> um 🔴 — o **S1**, cobrança dobrada medida. Este documento é o reteste.

| | |
|---|---|
| **Data** | 29/08/2026, 14:50–15:15 (local, −03) |
| **Contra o quê medi** | HEAD **`437b3d6`** da branch `feat/icp-s4-assinar-de-verdade`, árvore **limpa do começo ao fim** (`git status --porcelain` vazio antes e depois) |
| **Banco** | Neon **dev** (`ep-falling-mouse-ac8j4kxb`). ⛔ Produção **não foi tocada** — o bloco `#Prod` do `packages/db/.env` seguiu comentado |
| **Papel** | **`zyma_app`** — conferido na sonda, não presumido (`current_user = zyma_app`, `current_database = neondb`). ⛔ Nunca o `neondb_owner` da `DIRECT_URL` (B443) |
| **Migration nova** | `20260829130000_signature_attempt_trava_do_ato_cobrado` — aditiva (`ADD COLUMN IF NOT EXISTS`), aplicada **só em DEV** |
| **Escrita** | ⛔ Este gate **não modificou nenhum arquivo fora de `docs/gates/`**. Toda bancada viveu no scratchpad da sessão, fora do repositório — ver "O instrumento", abaixo |

---

## Veredito

# 🟢 APROVA — nenhum 🔴 em aberto

O **S1 fechou**, e fechou pela classe certa: a trava foi para **dentro de
`assinarComRetomada`**, o ponto por onde toda assinatura passa, e não para o
call-site que apresentava o sintoma. `signDocument` ficou protegido **sem ser
tocado** — que é o teste de que o conserto é de classe e não de instância.

Medi de novo, com instrumento **meu**, contra o Postgres real, sobre uma grade
maior que a do sprint (`{DOCUMENT, PRONTUARIO} × {2, 3, 5}` execuções
simultâneas): **`assinar = 1` nas seis células**. E medi a **discriminação** —
com a trava neutralizada, a mesma sonda acusa `2`, `3` e `5`. Ela enxerga o
defeito; ele não está mais lá.

⚠️ **Nenhum achado deste gate — nem os que continuam abertos — é explorável por
terceiro anônimo, e nenhum expõe dado de paciente.** Todos exigem sessão
autenticada do próprio médico dono do artefato.

### A régua

| # | Sev | Uma linha | Explorável por terceiro? | Expõe dado de paciente? |
|---|---|---|---|---|
| **S1** | ✅ **fechado** | a trava do ato cobrado serializa as execuções concorrentes: 6 células de grade, 1 cobrança em cada | — | — |
| **S2** | ✅ **fechado** | o destrave virou condicional ao dono, **nas duas travas**, e a igualdade de carimbo casa de verdade no Postgres (precisão 3) | — | — |
| **S5** | ✅ **fechado** | a bomba-relógio da fixture virou instante relativo; 24/24 verdes | — | — |
| **S7** | ✅ **fechado** | árvore limpa; `AppData/` sumiu, os worktrees dos outros gates estão em `.git/info/exclude` | — | — |
| **N1** | 🟡 **novo** | **o `transactionId` da F4 não sobrevive ao scrubbing** — a residual mais cara do sistema declara um fio de reconciliação que sai `[removido]` | não | não |
| **S3** | 🟡 mantido | o teto de 20/5 min continua **em memória** e a app é serverless | não (exige sessão) | não |
| **S4** | 🟡 mantido | `signDocument` continua **sem deadline**, e nenhuma chamada HTTP à Certillion tem timeout | não | não |
| **N2** | 🔵 novo | a recusa por trava é gravada como `signatureStatus: "ERRO"` no `Document` — recusa não é falha, e a tela mente por alguns segundos | não | não |
| **N3** | 🔵 novo | a **negação de serviço pela trava** (pergunta 3 do prompt): existe, é limitada a 1 artefato × ≤10 min e exige sessão roubada **ou** queda de processo | não (exige sessão do dono) | não |
| **N4** | 🔵 novo | não há trava automática para (a) fixture com instante absoluto (a classe do S5) nem (b) a coluna nova sob RLS/grant | — | — |
| **S6** | 🔵 mantido | `errorDetail` grava o NOSSO envelope, não o "JSON bruto" da R13 — decisão **certa**, registrada como `Q7` | — | — |

---

## As respostas às seis perguntas do prompt

### 1. O S1 está MESMO fechado? — **Sim, medido**

Sonda **independente**, escrita do zero (não reaproveita uma linha de
`apps/web/test/assinatura-concorrencia.db.test.ts`), com barreira própria no
`abrir` e contagem de chamadas ao **port**, contra o Postgres de dev:

```
SONDA S1 - a trava do ato cobrado ............................ 16/16 ✓

  ANCORA do instrumento: uma execucao sozinha cobra 1 e destrava     ✓
  DISCRIMINACAO: com a trava NEUTRALIZADA, 2x DOCUMENT   cobra 2     ✓
  2 execucoes simultaneas num DOCUMENT   cobram UMA vez              ✓
  DISCRIMINACAO: com a trava NEUTRALIZADA, 3x DOCUMENT   cobra 3     ✓
  3 execucoes simultaneas num DOCUMENT   cobram UMA vez              ✓
  DISCRIMINACAO: com a trava NEUTRALIZADA, 5x DOCUMENT   cobra 5     ✓
  5 execucoes simultaneas num DOCUMENT   cobram UMA vez              ✓
  DISCRIMINACAO: com a trava NEUTRALIZADA, 2x PRONTUARIO cobra 2     ✓
  2 execucoes simultaneas num PRONTUARIO cobram UMA vez              ✓
  DISCRIMINACAO: com a trava NEUTRALIZADA, 3x PRONTUARIO cobra 3     ✓
  3 execucoes simultaneas num PRONTUARIO cobram UMA vez              ✓
  DISCRIMINACAO: com a trava NEUTRALIZADA, 5x PRONTUARIO cobra 5     ✓
  5 execucoes simultaneas num PRONTUARIO cobram UMA vez              ✓
  a trava NAO atravessa tenant: A e B no MESMO targetId, 1 cada      ✓
  RAIO DA TRAVA: artefato travado nao impede OUTRO artefato          ✓
  DoS: carimbo FRESCO recusa; carimbo VENCIDO libera                 ✓
```

**O que cada família prova, e por que as três precisam existir:**

- **a âncora do instrumento** — uma execução sozinha cobra `1` e sai deixando
  `signingStartedAt = NULL`. Sem ela, "cobrou 1" seria indistinguível de
  "não cobrou nada porque o fluxo nem chegou lá";
- **as seis células da grade** — `targetKind` × `{2, 3, 5}` simultâneas. O
  prompt pediu `PRONTUARIO` e 3; medi também 5, porque a propriedade é sobre
  **todo N**, e domínio em cruz foi o que produziu a B442. Em todas: `assinar =
  1`, **1 linha**, 1 execução `fulfilled`, `N−1` recusadas — e cada recusa é
  `SignatureInFlightError` com raio `item_recusado` (o lote segue, não aborta);
- **a discriminação** — as mesmas seis células com `tomarTravaDaCobranca`
  **neutralizada** (concedendo sempre, que é literalmente o código de antes do
  conserto) devolvem `2`, `3`, `5`. ☠️ Esta é a metade que decide o gate: sem
  ela, "cobrou 1" poderia ser um instrumento cego, e foi assim que 27 mutações
  morreram caladas no sprint 6.

⚠️ **A barreira é o que torna a corrida real.** Sem segurar todas as execuções
no `abrir` até a última chegar, `Promise.all` pode resolvê-las em série por
acidente de escalonamento — e o caso vira o sequencial, que **já passava antes
do conserto**.

**Duas propriedades que o sprint não mediu e eu medi:**

- **a trava não atravessa tenant** — A e B assinando o **mesmo `targetId`**:
  as duas concluem, `assinar = 2`, uma linha em cada tenant, e nenhum enxerga a
  do outro. Correto: são artefatos diferentes de clínicas diferentes, e uma
  trava que vazasse entre tenants seria negação de serviço cross-tenant;
- **o raio da trava é o artefato** — um artefato com carimbo fresco não impede
  a assinatura de outro artefato do mesmo médico. É o que limita a pergunta 3.

**E o que sobra depois da recusa** — a pergunta que decide se o conserto custa
dinheiro por outro caminho:

```
depois da recusa concorrente ................................. 1/1 ✓
  3 simultâneas → 1 cobrança, 2 recusas SignatureInFlightError
  clique NOVO depois da recusa: assinar=0 · upload=0 · baixar=1
  linha final: 1 · transactionId=TX1 · errorCode=null · signingStartedAt=null
```

O médico que vê a recusa e clica de novo **não recobra**: a retomada lê o
`transactionId` e só baixa. E a recusa **não suja a linha da vencedora** — a
trava é tomada **antes do `try`**, então a execução recusada sai sem escrever
`errorCode`/`errorDetail` na linha que a outra está usando.

✅ **Reteste da suíte do sprint**, isolada (B379):
`RUN_DB_TESTS=1 pnpm --filter web test -- assinatura-concorrencia.db` →
**19/19 verdes, 38,6 s**.

---

### 2. 🔴 A coluna nova está sob RLS? Mudou algum grant? — **Sim / não, medido**

Esta era a pergunta com maior chance de virar 🔴, e por um motivo concreto: no
Postgres o privilégio pode ser **de coluna** (`GRANT SELECT (a, b) ON t`), e
sob esse regime **uma coluna nova nasce sem privilégio nenhum** — o código
quebra só em produção, na primeira escrita. RLS é de LINHA e cobre coluna nova
por construção, mas só se a policy for `FOR ALL` **com `WITH CHECK`**, e isso se
mede, não se lê.

```
===== SONDA RLS (papel zyma_app, banco neondb de dev) =====

papel        : { u: "zyma_app", db: "neondb" }
coluna       : signingStartedAt · timestamp without time zone · nullable ✓

policy       : tenant_isolation
               polcmd            = "*"        ← FOR ALL (não só SELECT)
               USING             = ("tenantId" = current_setting('app.current_tenant', true))
               WITH CHECK        = ("tenantId" = current_setting('app.current_tenant', true))
               relrowsecurity    = true
               relforcerowsecurity = true      ← FORCE: nem o dono escapa

privilégios  : signingStartedAt (NOVA)  = INSERT, SELECT, UPDATE
               transactionId    (VELHA) = INSERT, SELECT, UPDATE   ← idênticos

leituraDoDono   : 1 linha        ← ÂNCORA: a linha existe e o dono a vê
leituraCross    : 0 linhas       ← B não LÊ a coluna nova de A
escritaCross    : { travar: 0, destravar: 0 }
ancoraDepois    : signingStartedAt = 2026-08-29T10:00:00.000Z · transactionId = "TX-DE-A"
insertCross     : 42501          ← B não INSERE linha carimbada como A (WITH CHECK)
```

**As três coisas que isto responde:**

1. **a policy cobre a coluna nas quatro portas.** `polcmd = '*'` é `FOR ALL`, e
   o `WITH CHECK` é idêntico ao `USING` — SELECT, INSERT, UPDATE e DELETE
   passam pelo mesmo predicado. Medido, não lido do SQL;
2. **o grant não mudou porque ele é de TABELA.** O teste que discrimina é
   comparar a coluna NOVA com uma VELHA: se o regime fosse por coluna, a nova
   teria **menos**. Elas têm exatamente o mesmo conjunto. É por isso que "toda
   tabela nova nasce gravável pelo `zyma_app`" continua valendo para a coluna;
3. **`SignatureAttempt` não entra em `TABELAS_SO_LEITURA`** — o runtime da
   clínica é quem escreve nela. `pnpm --filter @repo/db db:check-grants` →
   **exit 0**, 18 tabelas conferidas, "nenhuma tabela de leitura está gravável
   por zyma_app".

⚠️ **As duas âncoras anti-vácuo estão lá de propósito.** `leituraDoDono = 1` e
`ancoraDepois` com o carimbo original: sem elas, `0 linhas` e `count 0` seriam
indistinguíveis de "não havia linha nenhuma para tocar" — que é como se
certifica isolamento sobre o vazio.

✅ Reteste da suíte de RLS do pacote, isolada:
`RUN_DB_TESTS=1 pnpm --filter @repo/db test -- signature-attempt.rls` →
**10/10 verdes**.

---

### 3. ⚠️ A trava por carimbo é vetor de negação de serviço? — **🔵, e o limite foi medido**

**Resposta: nem 🔴 nem 🟡.** Existe, é real, e é pequena por três medições.

**Quem consegue segurar um carimbo?** Só quem consegue chegar em
`assinarComRetomada` — e antes dele há `doc.createdBy !== ctx.userId` (recusa) e
`entry.approvedBy !== ctx.userId` (recusa). **Um atacante só bloqueia artefatos
do médico cuja sessão ele roubou.** Não há alcance sobre colega nem sobre outra
clínica: minha sonda cross-tenant mostra A e B assinando o mesmo `targetId`
sem interferência.

**"Disparar e abandonar" NÃO deixa carimbo.** O destrave está num `finally`, e
`finally` roda no sucesso, no erro e no `throw` que ninguém previu. Abortar a
conexão HTTP não aborta a promessa da server action — a execução termina e
destrava. ⚠️ **O que eu NÃO medi**: se a plataforma congela/mata a invocação de
uma requisição abortada, aí sim o `finally` não roda. Não vou registrar como
medido o que não medi; registro como o único caminho plausível de "abandono"
provocado.

**Os três caminhos que realmente deixam carimbo de pé** são todos falha de
infraestrutura, não ação de atacante: processo morto (deploy, lambda derrubada),
`liberarTravaDaCobranca` falhando (o `.catch(() => undefined)`), e o ramo
`provaPerdida`, que **deliberadamente não libera** — ali o carimbo é a única
coisa que separa o artefato de uma segunda assinatura real. Esse último é
conserto, não defeito.

**O teto do estrago, medido:**

```
RAIO DA TRAVA: artefato travado nao impede a assinatura de OUTRO artefato  ✓
DoS: carimbo FRESCO recusa (assinar=0); carimbo VENCIDO libera (assinar=1) ✓
```

Um artefato, no máximo `TRAVA_DO_ATO_COBRADO_MS` = **10 min**, e ele se libera
sozinho. Quem destrava o abandonado é a **expiração**, nunca outro processo —
que é a mesma lição do F3.

⚠️ **E a comparação que fecha a severidade**: quem tem a sessão roubada para
travar um artefato por 10 min tem, com o mesmo acesso, a opção estritamente pior
de **assinar de verdade** — ICP real, cobrada, sem estorno, sobre PDF imutável.
A negação de serviço é dominada por uma ameaça maior no mesmo vetor. Tratá-la
como 🟡 seria inflar a lista e diluir o que importa.

**Endurecimento sugerido (não bloqueia):** um botão de "destravar" para o dono do
artefato, ou baixar o teto para 3–5 min (o piso é `SIGNATURE_TIMEOUT_MS` = 120 s
— e existe trava afirmando essa ordem). ⛔ **Não** mexer nele sem ler o docblock:
carimbo curto demais vence com a assinatura em voo, e aí é a F2 de volta com
atraso.

---

### 4. O `SignatureInFlightError` vaza algo? — **Não, e a superfície inteira foi varrida**

**Ele é construído sem argumento em todo o repositório** — `grep` sobre `apps` e
`packages`: a única construção é `new SignatureInFlightError()`, em
`apps/web/lib/signature-attempt.ts:594`. A mensagem é copy fixa, escrita à mão,
declarada no `default` do construtor.

**O caminho até a tela:** `friendlySignatureError` casa por `error.code`, e
`signature.in_flight` cai no `default`, que devolve `error.message` verbatim —
**a copy fixa**. Nenhum identificador, nenhum instante, nenhum id de processo.

**E não vaza por inferência, que é a pergunta difícil:**

- **não revela outro usuário.** A trava é por `(tenant × alvo × conteúdo)`, e
  para chegar nela o chamador já passou por `createdBy`/`approvedBy`. A "outra
  execução" é sempre **o próprio médico** (outra aba, duplo clique, retentativa).
  A frase não pode denunciar um colega porque um colega não alcança o artefato;
- **não é oráculo.** Distinguir "em voo" de "já assinado" só está disponível a
  quem já é dono do artefato;
- **não carrega tempo.** A mensagem diz "agora"; não diz desde quando.

**Os precedentes que o prompt mandou checar — nenhum voltou:**

| ID | O que era | Estado no delta `03cd588..437b3d6` |
|---|---|---|
| **B441** | conserto abriu canal de nome de paciente para o Sentry | **não reabriu.** O delta acrescenta **uma** chamada de log (`log.assinatura.error` da F4). Session Replay continua desligado por decisão (`instrumentation-client.ts`), então nem o `aria-label` chega lá |
| **B430/B447** | token/protocolo da rota pública atravessando o scrubbing | **não reabriu** — o delta não toca `/verificar`, `/p/[token]`, protocolo nem `shareToken` |
| **B373** | corpo de erro do provedor vazando por dentro (`cause`) | **não reabriu** — `node scripts/check-provider-error-body.mjs` → exit 0, "20 adapter(s) sem o padrão da B373" |

---

### 5. A hora de emissão no rótulo é exposição nova? — **Não. É metadado que já estava na tela**

**Onde ela aparece:** texto visível e `aria-label` do download em
`documents-panel.tsx:276,280`, e `rotulo` do item no `signature-panel.tsx:172`.
Fora desses três pontos, `rotuloDeArtefato` não é chamado em lugar nenhum.

**As cinco portas que verifiquei, uma a uma:**

1. **dado novo no banco?** Não. `revisao/page.tsx` já buscava `createdAt` — o
   `.map` do painel de assinatura o **descartava**, enquanto o vizinho já o
   passava ao `documents-panel`. Nenhum `select` foi ampliado;
2. **identidade nova na superfície?** Não. O `title` é
   `` `${LABEL[kind]} de ${paciente}` `` — **o nome do paciente já estava no
   `aria-label` e no texto visível**. A hora não acrescenta pessoa; acrescenta
   um instante sobre a pessoa que já estava lá;
3. **superfície nova?** Não. É `/encontros/[sessionId]/revisao`, rota
   autenticada, e a lista de assináveis já vinha filtrada por
   `d.createdBy === ctx.userId`. Nada de rota pública ou anônima;
4. **canal novo para fora?** Não. Session Replay está **desligado** — e o
   docblock diz por quê: *"a tela deste app tem prontuário"*. Sem replay, o
   `aria-label` não sai do navegador. `createdAtISO` não entra em URL, query
   string, log nem Sentry;
5. **hora certa?** Sim. `formatClinicTime` → `"HH:MM"` de **parede da clínica**
   (invariante 9). ⚠️ Isto não é detalhe: a Vercel roda em UTC e este produto já
   carimbou hora errada em documento assinado (B9, e a B402/D134 é a mesma
   família). Um rótulo com 3 h de diferença desempataria **pelo valor errado**,
   que é pior do que não desempatar.

**Veredito**: não é exposição nova. E o que ela COMPRA é redução de risco
material — duas receitas do mesmo paciente na mesma consulta têm `title`
idêntico, e marcar a caixa errada custa uma assinatura ICP real sobre um PDF
que não se reescreve (invariante 6) nem se apaga (invariante 4).

---

### 6. Os 🟡 anteriores mudaram de severidade? — **Não. Os dois continuam 🟡, e por motivos ligeiramente diferentes**

#### 🟡 S3 — o teto de 20/5 min é em memória (mantido)

`apps/web/lib/rate-limit.ts:6` continua `const hits = new Map(...)` em escopo de
módulo; `portaoDeAssinatura` continua `rateLimit('signature:sign:${userId}')`.
**Nada mudou no mecanismo.**

⚠️ **O que mudou é o teto do estrago, e agora ele é medido em vez de argumentado.**
Antes, o único limite sobre requisições paralelas era o `Map` — que na Vercel
vale por instância. Agora o banco impõe **uma cobrança por (alvo × conteúdo)
independentemente de quantas instâncias existam**: é o que as seis células da
grade mostram. O teto efetivo de uma sessão roubada deixou de ser
`20 × instâncias` **por artefato** e passou a ser **o número de artefatos
pendentes daquele médico**, uma vez cada.

Continua 🟡 porque o mecanismo ainda não vale em serverless e a dívida (Upstash
Redis, chave `signature:sign:${userId}` mantida para a troca ser de uma linha)
segue aberta.

#### 🟡 S4 — `signDocument` sem deadline, nenhuma chamada HTTP com timeout (mantido)

Medido de novo, e o resultado é idêntico ao da 1ª rodada:

```
grep 'comDeadline(' apps/web/lib/actions/signature.ts
  → 956:  (signProntuario)          ... e SÓ. signDocument continua cru.

grep 'AbortSignal|AbortController|signal' packages/core/src/adapters/certillion-signature.ts
  → zero ocorrências.

SIGNATURE_TIMEOUT_MS = 120_000  → declarado em certillion-signature.ts:72,
                                   exportado, e NUNCA consumido dentro do adapter.
```

⚠️ **A conta do S4 mudou de sinal nos dois lados, e o saldo é o mesmo 🟡:**

- **ficou melhor no dinheiro** — se a função morrer entre o provedor cobrar e a
  gravação, agora existem *duas* redes: a F4 grava o `transactionId` pelo
  caminho do erro, e o carimbo da trava (que o ramo `provaPerdida`
  deliberadamente não libera) segura o artefato até vencer;
- **ficou pior na disponibilidade** — um provedor pendurado que leve a plataforma
  a matar a função agora deixa **também** um carimbo de pé por até 10 min.

Correção continua a mesma: `comDeadline` também em `signDocument` (simetria) e,
preferencialmente, `AbortSignal.timeout(SIGNATURE_TIMEOUT_MS)` no `fetchFn` do
adapter, que é onde a decisão mora.

---

## 🟡 N1 — o `transactionId` da F4 não sobrevive ao scrubbing

**Onde**: `apps/web/lib/signature-attempt.ts:672-682` (a chamada) ·
`packages/core/src/observability/scrub.ts:45` (a allowlist).

O docblock de `SignatureProofLostError` declara a residual do estado mais caro do
sistema exatamente assim:

> *"O `transactionId` é registrado no log do servidor antes de esta exceção
> subir. É o **único fio** para reconciliar contra a fatura"*.

**Ele não é registrado.** O `scrubContext` é allowlist fail-closed, e as quatro
chaves desse log estão **fora** dela. Medido duas vezes — primeiro por acidente,
na saída real da suíte do sprint contra o Postgres:

```
17:53:58 ERROR [assinatura] cobrou e a confirmação não foi gravada:
  reconciliar pelo transactionId
  transactionId=[removido] tentativaId=[removido]
  targetKind=[removido]    targetId=[removido]
```

e depois de propósito, com âncora, direto sobre a função de produção:

```
===== SCRUB DO LOG DA F4 =====
  ÂNCORA  documentId: allowlist=true  -> doc-123        ← a sonda enxerga
  ÂNCORA  entryId   : allowlist=true  -> ent-456
          transactionId: allowlist=false -> [removido]
          tentativaId  : allowlist=false -> [removido]
          targetKind   : allowlist=false -> [removido]
          targetId     : allowlist=false -> [removido]
```

⚠️ **A âncora é o que separa isto de um falso positivo**: `documentId` e
`entryId` — as chaves dos outros dois logs do delta — **passam com valor**. O
scrubber está funcionando; a lista é que não conhece estas quatro.

**Por que é 🟡 e não 🔵.** O eixo B da composição é dinheiro irreversível.
O ramo `provaPerdida` só acontece quando o banco inteiro está fora do ar **depois
de o provedor ter cobrado** — e a decisão de aceitar essa residual foi tomada
*porque* o log guardaria o fio. Sem o fio, a Zyma paga uma assinatura ICP real
que **nenhum registro identifica**, nem na linha nem no log. A compensação
documentada não existe.

**Por que não é 🔴.** Nada é explorável, nada de paciente é exposto, e o caminho
primário (a segunda gravação por `registrarErro`) **funciona** — provado pela
suíte do sprint (`falha em registrarAssinatura → transactionId="tx-1",
status=ASSINADA, errorCode=signature.confirmacao_nao_gravada`) e pelo meu grade.
N1 só morde no pior caso.

**Correção proposta** (⛔ descrita, não aplicada — regra desta rodada):
acrescentar `transactionId` e `tentativaId` a `SAFE_CONTEXT_KEYS`, com o mesmo
teste que a lista já cobra de quem entra: *"se este campo aparecesse num painel
de terceiro, e vazasse, alguém seria identificado ou teria a saúde exposta?"* —
`tx-…` é identificador opaco do provedor, da mesma natureza de `stripeSubId` e
`invoiceId`, que já estão lá pelo mesmo motivo (a linha de dúvida que não
responde à própria pergunta). `targetKind` é palavra fixa (`DOCUMENT` /
`PRONTUARIO`) e cabe ao lado de `kind`, que já está na lista. ⚠️ **`targetId`
merece pensar**: ele é polimórfico, e quando vale `PRONTUARIO` aponta para uma
entry clínica — `entryId` e `documentId` já estão na lista pelo mesmo raciocínio,
então provavelmente cabe, mas a decisão é de quem mantém a lista, não minha.

---

## 🔵 N2 — a recusa por trava é gravada como falha do documento

**Onde**: `apps/web/lib/actions/signature.ts:736-741`.

```ts
} catch (error) {
  ...
  await withTenant(ctx.tenantId, (tx) =>
    tx.document.update({
      where: { id: doc.id },
      data: { signatureStatus: "ERRO" },   // ← sem olhar a classe do erro
    }),
  ).catch(() => undefined);
```

`SignatureInFlightError` **não é falha da assinatura** — é a constatação de que
ela está acontecendo em outro lugar. Marcar o `Document` como `ERRO` grava o
oposto do que é verdade, e por alguns segundos a tela mostra "erro" sobre um
documento que **está sendo assinado com sucesso**.

**Por que é só 🔵, e medi o que decide isso**: a inconsistência não custa
dinheiro. Um documento em `ERRO` não bate no guard
`doc.signatureStatus === "ASSINADO"`, então o médico consegue clicar de novo —
e **não recobra**, porque quem manda ali é o `transactionId`:

```
clique NOVO depois da recusa: assinar=0 · upload=0 · baixar=1
```

⚠️ E a ordem favorece fortemente a versão benigna: a execução recusada sai em
duas idas ao banco, enquanto a vencedora ainda precisa de upload, PIN do médico,
download e S3 — a escrita `ERRO` chega **antes** do `ASSINADO` em qualquer
cenário realista. Não medi a ordem inversa e não afirmo que ela é impossível.

**Correção sugerida**: não rebaixar o status quando o raio da falha é
`item_recusado` — a informação já existe em `raioDaFalha(error)`, uma linha
acima.

---

## 🔵 N4 — duas travas automáticas que faltam (a regra da recorrência)

O S5 desta SPEC foi uma **fixture com instante absoluto** confrontada com o
relógio, que passou a manhã verde e virou 5 vermelhos ao meio-dia — matando
junto a âncora anti-vácuo do arquivo. Ela foi consertada
(`signedAt: new Date(Date.now() - 60_000)`, e **24/24 verdes** no reteste), e o
comentário no lugar registra a lição. Mas, nas palavras do próprio arquivo:

> *"Nenhuma trava pega isso: o `check-fuso` procura aritmética de fuso à mão,
> não instante absoluto confrontado com `new Date()`."*

Regra do papel: **recorrência vira sistema**. Duas propostas, nenhuma aplicada:

1. **um guard de fixture-bomba** — reprovar `new Date("…")` literal em arquivo de
   teste cujo alvo compara contra o relógio. ⚠️ O desenho precisa de cuidado:
   há instantes absolutos **legítimos** no repo (`assinatura-manifesto-exportacao`
   formata datas; `assinatura-painel-conexao` usa uma expiração deliberadamente
   no passado). Um guard cego reprovaria os três;
2. **a coluna nova na suíte de RLS.** `packages/db/test/signature-attempt.rls.test.ts`
   **não foi tocado neste delta**: ele cobra a existência de
   `ProntuarioEntry.signingStartedAt`, e não há caso equivalente para
   `SignatureAttempt.signingStartedAt` nem para o fato de o GRANT ser de tabela.
   Hoje isso está verde porque **eu** medi; amanhã, sem caso, ninguém mede.
   Proposta: o teste que compara os privilégios da coluna nova com os de uma
   coluna velha — é ele que distingue grant de tabela de grant de coluna.

---

## O que resistiu — as 10 áreas, na ordem

| # | Área | Estado | Como medi |
|---|---|---|---|
| 1 | **Autorização / IDOR** | 🟢 | `signDocument` → `doc.createdBy !== ctx.userId` recusa; `signProntuario` → `entry.approvedBy !== ctx.userId` recusa; a lista de assináveis já sai filtrada por `createdBy` no servidor. O delta **não remove nenhuma checagem** — as únicas remoções em `signature.ts` são as duas funções de trava, que **mudaram de arquivo** |
| 1b | **A trava não virou rota** | 🟢 | `lib/trava-da-assinatura.ts` abre com `import "server-only"` e **não** com `"use server"`. Num módulo `"use server"` todo export vira server action — expor um helper de destrave ali publicaria uma rota que apaga o carimbo de qualquer entry. O docblock nomeia exatamente esse risco |
| 2 | **RLS multi-tenant da coluna nova** | 🟢 | sonda dedicada, 6/6 — ver pergunta 2 |
| 3 | **Secrets** | 🟢 | delta sem casamento de `secret\|api_key\|password\|token` com valor literal; nenhum `NEXT_PUBLIC_` novo |
| 4 | **Injeção** | 🟢 | zero `$queryRawUnsafe`, `$executeRaw`, `eval(`, `child_process` no delta |
| 5 | **XSS** | 🟢 | zero `dangerouslySetInnerHTML`; o rótulo novo é interpolação de texto em JSX, escapada pelo React |
| 6 | **Dependências** | 🟢 | `package.json` e `pnpm-lock.yaml` **não estão no delta** — nenhuma dependência nova para auditar |
| 7 | **Rate limiting** | 🟡 | S3, mantido — ver pergunta 6 |
| 8 | **Headers & CSP** | — | fora do delta; sem regressão a medir |
| 9 | **Upload & SSRF** | 🟢 | `fetchObjectBytes` busca URL pré-assinada do **nosso** storage, a partir de chave do **nosso** banco. Nenhuma URL do usuário é fetchada |
| 10 | **LGPD / exposição** | 🟢 | `errorDetail` construído e nunca copiado, provado sobre 5 classes de erro com PHI plantado (`Maria Silva`, CPF, `HIV`) — nenhuma vaza, e a âncora exige que `errorCode` esteja preenchido para o caso não passar pelo vazio. `check-clinical-access.mjs` exit 0. A hora no rótulo: pergunta 5 |

**As travas da raiz, contra o HEAD com árvore limpa:**

```
[check-disabled-code]        exit=0  ✓ 864 arquivos
[check-fuso]                 exit=0  ✓ 6 exceções nomeadas
[check-provider-error-body]  exit=0  ✓ 20 adapters
[check-spec-tags]            exit=0  ✓ toda tag @spec: no título de um `it(`
[check-clinical-access]      exit=0  ✓ invariante 3
[db:check-grants]            exit=0  ✓ 18 tabelas, nenhuma de leitura gravável
```

✅ **`pnpm lint` da raiz: EXIT 0** — os 4 guards que rodam **antes** do turbo
(memória *"lint da raiz ≠ turbo lint"*) mais as 7 tarefas do turbo, incluindo o
`check-app-write-grants` do `@repo/db` e o `check-clinical-access` do `web`.
⚠️ **Isto é o que eu não consegui afirmar na 1ª rodada** — a árvore não parava
quieta. Desta vez ela parou: `git status --porcelain` vazio antes e depois, e os
outros gates estão trabalhando em `.claude/worktrees/` (que o
`.git/info/exclude` cobre), não na árvore principal.

---

## O instrumento — e por que ele mora fora do repositório

⛔ A regra desta rodada era **só leitura**. A bancada inteira ficou no scratchpad
da sessão, **fora do repositório**:

```
<scratchpad>/sonda-s1/
  vitest.sonda.config.ts          root = apps/web (o alias @/ e o stub de
                                  `server-only` continuam valendo), include =
                                  glob absoluto no scratchpad, aliases próprios
                                  para @repo/db, @repo/core e @repo/contracts
  s1-trava-do-ato-cobrado.sonda.ts   16 casos — a grade e a discriminação
  s2-rls-da-coluna-nova.sonda.ts      6 casos — policy, grants, cross-tenant
  s3-scrub-do-transactionid.sonda.ts  2 casos — o N1, com âncora
  s4-depois-da-recusa.sonda.ts        1 caso  — o clique depois da recusa
  s5-igualdade-do-carimbo.sonda.ts    3 casos — a precisão e o F3 nas 2 travas
```

Rodadas com
`cd apps/web && RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/…/vitest.sonda.config.ts`.

☠️ **Por que não em `apps/web/test/`**, que seria mais fácil: o `include` daquele
runner é `**/*.test.{ts,tsx}`, e um arquivo novo ali seria **arrastado para a
suíte dos outros quatro gates** que estão lendo esta árvore agora. Foi
contaminação cruzada desse tipo — mutação de arquivo de produção por um gate
paralelo — que produziu as medições contraditórias da 1ª rodada. A extensão
`.sonda.ts` e o diretório fora do repo tornam isso impossível por construção,
não por disciplina.

⚠️ **Um erro meu, registrado porque é a classe dominante deste repositório**
(*asserção sobre o objeto errado*): a primeira versão da sonda de DoS carimbou a
trava numa linha com `sourceSha256: "abc"` e depois chamou o fluxo, que calcula
o SHA real do PDF. São **chaves únicas diferentes**, logo **linhas diferentes** —
eu estava travando uma linha que a chamada nem visitava, e o caso reprovou. O
conserto foi usar `sha256Hex(PDF)`. A lição é a mesma de sempre: a trava é por
`(alvo × CONTEÚDO)`, e um instrumento que não respeita a chave mede outra coisa.

⚠️ **Contenção do Neon (B379)**: todas as suítes de banco rodaram **isoladas**,
uma por vez, com `--no-file-parallelism`. Nenhum "Can't reach database server"
apareceu nesta rodada.

---

## O que o dono precisa saber, em 5 linhas

1. **O buraco que reprovou o sprint fechou.** Duas abas, duplo clique ou rede
   ruim não pagam mais duas assinaturas: medi 2, 3 e 5 disparos simultâneos, em
   documento e em prontuário, e o provedor é chamado **uma vez** em todos.
2. **O conserto foi feito no lugar certo** — no ponto por onde toda assinatura
   passa, não no botão que apresentava o sintoma. Qualquer tela nova que assine
   nasce protegida sem ninguém lembrar de protegê-la.
3. **Nenhum dado de paciente está exposto e nada é explorável de fora.** A hora
   que apareceu nos rótulos não é informação nova: o nome do paciente já estava
   naquela lista, e ela existe para o médico não marcar a caixa errada — o que
   custaria uma assinatura real e sem estorno.
4. **Sobra um risco de dinheiro, pequeno e de canto**: se o banco cair no
   instante exato depois de a Certillion cobrar, a única pista para reconciliar
   contra a fatura está sendo apagada pelo nosso filtro de log. Ninguém rouba
   nada com isso — só ficaríamos sem saber qual assinatura pagamos. Conserto de
   duas linhas numa lista.
5. **Antes do go-live**: a coluna nova só existe no banco de **desenvolvimento**.
   Subir para produção sem rodar a migration deixa o sistema **exatamente no
   estado que reprovou** — cobrando duas vezes.

---

## Entreguei

- Reteste do **S1** com sonda independente contra o Postgres de dev: 16/16,
  grade `{DOCUMENT, PRONTUARIO} × {2, 3, 5}` simultâneas, **1 cobrança em cada
  célula**, com discriminação (trava neutralizada ⇒ 2, 3 e 5) —
  `cd apps/web && RUN_DB_TESTS=1 npx vitest run --config <scratchpad>/sonda-s1/vitest.sonda.config.ts`
- Reteste da suíte do sprint, isolada: `RUN_DB_TESTS=1 pnpm --filter web test -- assinatura-concorrencia.db` → **19/19**
- **RLS e grants da coluna nova** medidos sob `zyma_app`: policy `FOR ALL` com
  `WITH CHECK`, `FORCE RLS`, privilégios da coluna nova **idênticos** aos de uma
  coluna velha, leitura/escrita/insert cross-tenant barrados (`42501`), com duas
  âncoras anti-vácuo — 6/6
- **F3 (S2) provado nas DUAS travas** contra o Postgres: precisão `3` nas duas
  colunas, o dono destrava e um carimbo alheio não — 3/3
- **S5 fechado**: `RUN_DB_TESTS` não requerido, `npx vitest run test/assinatura-trava-da-corrida.test.ts` → **24/24**
- RLS do pacote: `RUN_DB_TESTS=1 pnpm --filter @repo/db test -- signature-attempt.rls` → **10/10**
- 5 guards da raiz + `db:check-grants` → **exit 0** cada; **`pnpm lint` da raiz → exit 0**
- Achado **N1** (🟡) provado com âncora, e **N2/N3/N4** (🔵) descritos com o
  limite do que medi e do que não medi
- Relatório em `docs/gates/icp-certillion-4-verificar-seguranca-full-rerun.md`

## Decisões que tomei sozinho

- **A negação de serviço pela trava ficou 🔵, não 🟡.** Palpite: quem tem sessão
  para travar um artefato por 10 min tem, no mesmo vetor, a opção estritamente
  pior de assinar de verdade — logo a DoS é dominada e listá-la como 🟡 diluiria
  a régua. **Se o palpite estiver errado** (por exemplo, se a plataforma matar
  invocações de requisições abortadas e um script conseguir semear carimbos em
  lote sem assinar), ela sobe para 🟡 e o teto de 10 min precisa cair.
- **O `transactionId` apagado pelo scrubber ficou 🟡, não 🔴.** Palpite: nada é
  explorável e nada de paciente é exposto — é perda de auditabilidade num ramo
  que exige o banco inteiro fora do ar. **Se estiver errado** (se o ramo
  `provaPerdida` for mais frequente do que "banco fora do ar", por exemplo por
  timeout de pool sob carga), vira 🔴 pelo eixo B, porque aí a Zyma paga
  assinaturas que não consegue identificar.
- **`targetId` eu NÃO recomendei incluir na allowlist do scrubbing** sem
  decisão de quem mantém a lista: ele é polimórfico e, quando vale `PRONTUARIO`,
  aponta para uma entry clínica. **Se eu estiver sendo conservador demais**, o
  custo é um campo a menos no painel; o inverso não tem esse preço.
- **Rodei a bancada fora do repositório**, num diretório do scratchpad com um
  `vitest.config` próprio, em vez de acrescentar um `*.test.ts` em
  `apps/web/test/`. **Se isso estiver errado**, a consequência seria eu ter
  medido um grafo de módulos diferente do de produção — mitiguei mantendo
  `root = apps/web` e o mesmo stub de `server-only` do runner oficial, e a
  paridade se confirma: a suíte do sprint, rodada pelo runner oficial, dá o
  mesmo resultado que a minha sonda.
- **Não apliquei nenhuma correção**, nem a de duas linhas do N1 — a regra desta
  rodada era só leitura, e os quatro achados abertos são 🟡/🔵, que **não
  bloqueiam release**.

## Preciso que você faça

1. **Decidir se o N1 entra antes ou depois do go-live.** É acrescentar
   `transactionId` e `tentativaId` (e decidir sobre `targetKind`/`targetId`) à
   `SAFE_CONTEXT_KEYS` em `packages/core/src/observability/scrub.ts`. O que
   muda: com o conserto, uma cobrança órfã é reconciliável contra a fatura da
   Certillion; sem ele, não é. **A decisão é sua porque envolve alargar a lista
   que protege dado de paciente** — não é escolha de implementação.
2. **Autorizar (ou não) a migration `20260829130000` em produção, e quando.**
   Ela está aplicada **só em DEV**, é aditiva (um `ADD COLUMN IF NOT EXISTS`,
   sem backfill, com rollback de uma linha escrito no cabeçalho) e a migração de
   prod neste projeto é **manual**. ⛔ Subir o código sem ela devolve o sistema
   ao estado que reprovou a 1ª rodada.
3. **Decidir o teto de `TRAVA_DO_ATO_COBRADO_MS`** (hoje 10 min) e se o médico
   ganha um botão de "destravar". O piso é `SIGNATURE_TIMEOUT_MS` (120 s) e há
   trava afirmando essa ordem — o que está em jogo é quantos minutos um artefato
   fica inassinável depois de um deploy no meio de uma assinatura. É julgamento
   de produto: um lado custa paciência, o outro custa assinatura real.
4. **Dizer se o S4 entra neste sprint ou vira dívida datada.** Falta
   `comDeadline` em `signDocument` e `AbortSignal.timeout` no adapter da
   Certillion. ⚠️ Ele está no `CHECKLIST-LANCAMENTO` como A6 e depende da D78
   (o certificado de teste que permitiria **medir** os 120 s está em voo com o
   fornecedor) — o número continua chutado, e isso não pode ser esquecido.
5. **Teste que só se faz com as mãos, e este gate não pode fazer**: as duas
   abas **de verdade**, contra a Certillion **de verdade**, em preview. ⛔ Não
   existe sandbox no fornecedor — toda assinatura é ICP real e cobrada —, então
   este é o único ponto do sprint onde a prova custa dinheiro e precisa da sua
   autorização explícita, com um artefato descartável e o valor aceito de
   antemão.
