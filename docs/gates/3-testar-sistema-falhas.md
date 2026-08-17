# Gate `testar-sistema:falhas` — Sprint 3 da **SPEC-PRE-PENTEST** (A franquia de IA como feature, e o retry do scribe)

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO` — que
> **também tem sprint 3**. Este `3-` é da `SPEC-PRE-PENTEST`, e é este.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 2 (cenários de falha)
- **Quem rodou**: `qa-tester`
- **Árvore**: branch `feat/pre-pentest-s3-franquia-e-retry`, sobre `4826b1d`
- **Método**: sabotagem no **ASRPort** (um nível abaixo do dublê de
  `buildScribeService`), com o `ProntuarioService` de produção e a máquina de
  estados real no circuito; 14 mutações aplicadas e revertidas com verificação
  byte-a-byte; contadores nos dois ports PAGOS.
- **Veredito**: 🟢 **PASSA** — 4 achados, **3 consertados e travados**, 1 aberto
  e reportado (F3, pré-existente). O gate vale principalmente por **três
  mutações que passavam verdes** pela suíte que existia.

> **`gates_razao` da SPEC**: *"`falhas` porque cinco dos nove critérios são
> caminho de erro."* É disso que este relatório trata.

---

## 0. O que "falhar bem" significa AQUI

| # | Estrago | Por que dessa gravidade |
|---|---|---|
| 1 | **Áudio de consulta sobrevive ao worker** | dado pessoal sensível (LGPD art. 5º, II), gravado com paciente na sala. É o assunto do B351 e do critério 7 |
| 2 | **ASR/LLM chamados mais vezes do que a franquia debita** | os dois são pagos POR USO e o orçamento é free tier. Conta com o fornecedor cresce **invisível** — não aparece em tela nenhuma |
| 3 | **Rascunho PRONTO apresentado como FALHOU** | o médico redigita uma consulta que a IA já entregou. Pior que erro: trabalho duplicado com aparência de normalidade |
| 4 | **Rascunho pendurado em GRAVANDO** | a tela gira para sempre, sem sweeper que resolva — e a consulta acabou |

---

## 1. Cenários sabotados, com o observado

Bancada: `apps/web/test/support/scribe-em-memoria.ts` — `ProntuarioService` de
produção, repositório num `Map`, `ASRSabotavel`/`LLMSabotavel` que **contam**
chamadas, `StorageSabotavel` com `falhaAoApagar`. A fixture passa por
`ProntuarioDraftSchema.parse`, para não repetir as 27 mutações mortas por fixture
escrita a partir da crença do código.

| Cenário | Observado |
|---|---|
| ASR falha na 1ª chamada, acerta na 2ª (**dentro de `transcribeDraft`**) | rascunho **AGUARDANDO_REVISAO com transcript**, sessão PRONTA, ASR 2×, LLM 1×, débito 1, `refId = "d1"` |
| ASR falha sempre | ASR **exatamente 3**, LLM **0**, rascunho FALHOU com a mensagem da **1ª** falha, débito 1, HTTP 200 |
| LLM falha | ASR **1** (não retranscreve), LLM 1, **transcript sobrevive** (é dele que o `retryDraft` parte), rascunho FALHOU |
| Transição de estado falha DEPOIS de o ASR ter dado certo (piscada do Neon) | a 2ª tentativa **recupera** → AGUARDANDO_REVISAO, sessão PRONTA. ⚠️ Custo: **2ª transcrição paga** — afirmado em teste para não surpreender por fatura |
| ASR falha 1× **e** a transição falha depois | ASR 3, ainda recupera para AGUARDANDO_REVISAO |
| Cada tentativa consome 150s de parede (fake timers) | **1 tentativa**, desiste por orçamento, sessão FALHOU, áudio descartado |
| Cada tentativa consome 145s | **1 tentativa** — caberia em 300s cru, não cabe nos 280s reais (§4.2) |
| Tentativas curtas (2s) | as **3** acontecem — o deadline não virou teto de 1 disfarçado |
| `deleteObject` falha no ramo de SUCESSO | 200, rascunho AGUARDANDO_REVISAO, **`audioKey` preservado** (o objeto existe: ponteiro para objeto real é recuperável, ponteiro nulo não) |
| `deleteObject` falha no ramo de **RECUSA por franquia** | 200, `state`/`errorMessage` gravados, objeto no bucket, **`audioKey` preservado** — era órfão antes do conserto (F4) |
| Reentrega SEQUENCIAL depois do sucesso | débito **1** (`consumed` → `already_counted`), ASR **1**, LLM **1**, conteúdo clínico intacto, `200 {ok:true, reason:"already_processed"}`, trilha `scribe.duplicate_delivery` |
| Duas entregas em **PARALELO** | débito **1** ✅, mas **ASR 2 e LLM 2** — F3, aberto |
| Áudio com retry no meio (2 e 3 tentativas) | apagado nos dois, `audioKey` zerado |
| POST anônimo (sem segredo interno) | 401 antes de tocar storage ou trilha (trava pré-existente, 6/6 verdes) |

---

## 2. ⚠️ O recorte que faltava do critério 7

As **6 travas** de `apps/web/test/scribe-worker-audio.test.ts` cobrem sucesso,
falha e recusa por franquia — todas com **uma** passagem pelo pipeline. Nenhuma
passa pelo laço. O critério 7 diz "nos DOIS ramos, **com ou sem retry**", e é
`scribe-worker-asr-sabotagem.test.ts` que exercita o "com".

**O arquivo das 6 travas NÃO foi editado** — `git status` confirma, e ele passa
6/6 isolado. Era limite duro deste gate e está cumprido.

---

## 3. As 14 mutações — saída real

Todas aplicadas por script, com o arquivo restaurado no `finally` e **conferido
byte-a-byte** (`assert conteúdo == original`). ⚠️ **As mutações foram RE-RODADAS
contra o código já consertado**: o `route.ts` mudou depois da 1ª rodada deste
gate, e resultado de mutação medido em código antigo não vale para o novo.

| # | Mutação | Saída |
|---|---|---|
| **M1** | `MAX_PIPELINE_ATTEMPTS = 1` (tirar o retry) | 🔴 **12 failed / 24 passed** — `o ASR não foi chamado de novo: expected 1 to be 2`; `a piscada do banco custou a consulta: expected 'FALHOU' to be 'AGUARDANDO_REVISAO'` |
| **M2** | `= 5` | 🔴 **7 failed** — `expected 4 to be 3`; o caso do teto estoura o timeout de 5s (o backoff sozinho já dá 5s) |
| **M3** | permitir `TRANSCREVENDO → TRANSCREVENDO` na máquina de estados | 🔴 1 failed — `retranscreveu o mesmo áudio — cobrança dupla no ASR: expected 3 to be 1`. ⚠️ **Passava VERDE por `scribe-worker-retry` e `scribe-worker-audio`** |
| **M4** | chave de idempotência ≠ `draftId` | 🔴 2 failed — `expected [ 'd1-1786980747738' ] to deeply equal [ 'd1' ]`; `a reentrega debitou a franquia outra vez: expected 2 to be 1`. ⚠️ **Passava VERDE nos dois arquivos acima** |
| **M5** | tirar o `try/catch` de dentro do `finally` | 🔴 1 failed — `→ S3 recusou o DELETE (403)`. ⚠️ **Passava VERDE em `scribe-worker-audio`** |
| **M6** | apagar `if (attempt >= MAX_PIPELINE_ATTEMPTS) break;` | 🟢 **mata NADA** — §4.5 |
| **M7** | reportar o ÚLTIMO erro em vez do primeiro | 🔴 2 failed — `expected 'erro derivado 3' to be 'Deepgram fora do ar'` |
| **M8** | reverter `page.tsx` para `HEAD` (desfazer o sprint na página) | 🔴 **5 failed / 3 passed** — e os 2 espelhos de "pareamento expirado" seguem VERDES, que é o ponto deles |
| **M9** | permitir `AGUARDANDO_REVISAO → TRANSCREVENDO` | 🟢 **mata nada sozinha** — o `audioKey: null` é a 2ª defesa (§4.6) |
| **M10** | M9 **+** remover o `audioKey: null` do `finally` (composta) | 🔴 **4 failed** — `transcreveu de novo…: expected 2 to be 1`; `expected 'tmp-audio/…' to be null` |
| **M11** | desfazer o F4: `audioKey: null` volta para dentro da transação | 🔴 1 failed — `órfão de PHI: o objeto ficou no bucket e o ponteiro foi apagado: expected null to be 'tmp-audio/t1/s1/1786000000000.webm'` |
| **M12** | orçamento sem a reserva do `finally` (`= maxDuration * 1000`) | 🔴 2 failed — os dois por **timeout de 5s**, não por asserção; o caso de 145s é o que separa 280 de 300 |
| **M13** | desfazer o F2: a reentrega de job concluído volta ao tratamento de falha | 🔴 1 failed — `a reentrega derrubou uma sessão PRONTA para FALHOU — o rascunho fica encalhado: expected true to be false` |
| **M14** | desfazer a metade de baixo do F1 (tirar `timeoutInSeconds: 90` + `maxRetries: 0`) | 🟡 **mata NADA: web 50 files / 526 tests e core 44 / 578, exit 0 nos dois** — §4.4 |

### 3.1 O que as três mutações verdes ensinam

M3, M4 e M5 são **cada uma** uma mudança que multiplica custo ou perde
idempotência, e **as três passavam** pela suíte que existia antes deste gate. O
padrão é o mesmo nas três: os testes contavam **chamadas locais dentro de uma
entrega**, e nenhum dos três defeitos se manifesta nesse recorte. Contar chamada
local devolve "1" mesmo com a chave de idempotência trocada.

O que passou a existir: máquina de estados real no circuito (pega M3), ledger com
a chave do banco (pega M4), e o caso das duas coisas dando errado juntas —
descarte falhando **durante** um ramo específico (pega M5 e M11).

---

## 4. Os achados

### 4.1 🔴 F1 — o orçamento de tempo não cabia, e a invocação morta deixa PHI no bucket · ✅ CONSERTADO

**Aritmética das constantes declaradas** (não medição de produção): `maxDuration
= 300` · `MAX_PIPELINE_ATTEMPTS = 3` · backoff 1,5s. Do outro lado, no SDK
**instalado** (`@deepgram/sdk@5.4.0`, `dist/cjs/core/fetcher/requestWithRetries.js`):
`DEFAULT_MAX_RETRIES = 2`, em 408/429/≥500, honrando `Retry-After` até
`MAX_RETRY_DELAY = 60000`ms — e `timeoutMs` fica `undefined` quando
`timeoutInSeconds` não é passado, ou seja **chamada sem teto**. Uma
`asr.transcribe()` valia até 3 requisições HTTP + até 120s só de sono.

Caso concreto, sem nada pendurado: ASR devolvendo 429 com `Retry-After: 60` →
~120s por tentativa apenas esperando → **3 tentativas ≈ 360s > 300s**.

⚠️ **Estourar o `maxDuration` não é "o job demora"**: a invocação é **morta** e
nada do `catch`/`finally` roda → áudio fica no S3, rascunho fica GRAVANDO, sessão
fica PROCESSANDO (**não existe sweeper** — procurado em `app/api/`, não há cron
de sessão presa), tela girando. Somado ao `Upstash-Retries: 3`, até 4 entregas ×
3 tentativas com **1 débito**.

**Conserto, nas duas pontas:**
- `PIPELINE_BUDGET_MS = maxDuration * 1000 - FINALLY_RESERVE_MS` (280s), com a
  decisão de **não iniciar** o que não cabe, estimando pela maior tentativa
  medida. **Travado**: M12 reprova;
- `timeoutInSeconds: 90` + `maxRetries: 0` no `DeepgramASRAdapter`. 3 × 90 = 270s
  < 280s. **Sem trava** — ver §4.4.

**Duas coisas provadas sobre o conserto, e elas separam conserto de conserto
aparente**: (a) `DEFAULT_MAX_RETRIES = 2` é real no SDK instalado, lido no
`requestWithRetries.js`, não suposto da documentação; (b) o objeto de opções da
requisição é **tipado** — uma chave inventada faz o `tsc` reprovar com
`'opcaoQueNaoExiste' does not exist in type 'RequestOptions'`. Logo
`timeoutInSeconds`/`maxRetries` são API respeitada, não chaves engolidas em
silêncio.

**Mitigação de infra que existe, e não está confirmada**: a regra de lifecycle no
S3 sobre o prefixo `tmp-audio/` (expirar em 1 dia), recomendada em
`docs/guia-setup-aws-sentry.md:74` como **"(Recomendado)"**. O
`CHECKLIST-LANCAMENTO.md` só rastreia `exports/`. É o único freio de retenção se
uma invocação morrer, e **só o dono pode confirmar no console da AWS**.

### 4.2 ⚠️ A trava do orçamento NASCEU CEGA — sétima-ocorrência evitada

A mutação "orçamento sem a reserva do `finally`" ficou **verde** nos dois
primeiros casos do coder, porque `150s × 2` estoura tanto 280 quanto 300: os dois
orçamentos dão a mesma resposta e a reserva não era observável.

O recorte que separa os dois é **145s**: duas tentativas somam 290,5s com a
espera — **cabem** nos 300s crus e **não cabem** nos 280s reais. Com esse caso, a
mutação passou a reprovar. Registrado porque é exatamente a forma de falha que
esta base já pagou sete vezes: as duas pontas certas e o fio sem dono.

### 4.3 🔴 F2 — reentrega derrubava sessão PRONTA para FALHOU · ✅ CONSERTADO

**Cenário reproduzível**: rode o worker uma vez com sucesso; reentregue o mesmo
job. Medido antes do conserto: sequência de sessão `[PRONTA, FALHOU]` com o
rascunho parado em AGUARDANDO_REVISAO.

Mecanismo: a 2ª entrega vê `already_counted`, entra no pipeline,
`transcribeDraft` lança `InvalidTransitionError`, `failDraft` também lança (a
máquina recusa AGUARDANDO_REVISAO → FALHOU) e o `catch {}` vazio engole — mas o
`consultationSession.update` **não passa por máquina de estados nenhuma** e
grava. Como o `page.tsx` só redireciona para `/revisao` quando a sessão é
PRONTA/APROVADA, o rascunho ficava **encalhado**, e a tela do critério 9 oferecia
"registrar manualmente" uma consulta que a IA já havia entregue.

Conserto: reentrega de job concluído é reconhecida como **duplicata** (pelo
estado REAL do rascunho, não pelo tipo do erro sozinho — `InvalidTransitionError`
também sai de corrida de verdade), sai em paz com `200 {reason:
"already_processed"}` e **deixa rastro** na trilha (`scribe.duplicate_delivery`);
silêncio é o que deixou o defeito viver escondido. **Travado**: M13 reprova com a
asserção que este gate havia deixado pronta.

### 4.4 🟡 F1-b — a metade de baixo do conserto do F1 não tem trava · ABERTO

**Medido**: M14 (remover `{ timeoutInSeconds, maxRetries }` da chamada
`transcribeUrl`) deixa **o monorepo inteiro verde** — `web` 50 files/526 tests e
`core` 44/578, exit 0 nos dois. O `DeepgramASRAdapter` **não tem arquivo de teste
nenhum** (`packages/core/src/adapters/` tem `deepseek-intent.test.ts`,
`gemini-llm.test.ts`, `stub-llm.test.ts`… e nada de Deepgram).

Consequência: os dois argumentos são opcionais, então tirá-los **compila**, passa
lint, passa tudo — e a chamada volta a ser sem teto com 2 retentativas internas,
que é a causa raiz do F1. Não é defeito hoje; é conserto sem guarda.

⚠️ Este gate **não** escreveu essa trava, e o motivo é regra de escopo: o teste
teria de afirmar o valor `90`/`0` passado ao SDK, e `ASR_TIMEOUT_SECONDS = 90` é
**palpite calibrado pela aritmética** (§6) — travar um palpite como se fosse
medição é o que transforma número provisório em número permanente.

### 4.5 🔵 F1-c — o "sem laço infinito" do critério 6 é estrutural, não testável

**Medido**: M6 (apagar `if (attempt >= MAX_PIPELINE_ATTEMPTS) break;`) **mata
nada**. O teto real é o `attempt <= MAX_PIPELINE_ATTEMPTS` do próprio `for`: sem
o `break`, o comportamento é idêntico, só 1,5s mais lento. Está escrito no
arquivo de teste para ninguém alegar cobertura que não existe.

### 4.6 🔵 F1-d — a defesa contra retranscrever tem DUAS camadas, e uma cai sozinha

**Medido**: M9 sozinha (permitir `AGUARDANDO_REVISAO → TRANSCREVENDO`) deixa tudo
verde, porque o `audioKey` já foi zerado e `resolveAudioUrl` recusa antes de
chegar ao ASR. Só a composta M10 faz a reentrega transcrever de novo. Registrado
para que ninguém leia a asserção `asr.chamadas === 1` como redundante: **uma das
duas defesas cai sem a suíte notar.**

### 4.7 🟡 F3 — duas entregas em PARALELO pagam ASR e LLM 2× com 1 débito · ABERTO

**Medido**: `debitos: 1, asr: 2, llm: 2`, e as duas sessões terminam PRONTA — ou
seja, **silencioso**. Não existe lease nem lock no rascunho entre o débito e a
transição para TRANSCREVENDO, e a janela é o pipeline inteiro (dezenas de
segundos). O retry deste sprint **triplica** o tempo em que o job fica em voo,
logo alarga a janela — mas o defeito é **pré-existente**, não regressão do
sprint.

**Cenário reproduzível**: duas entregas do mesmo job em voo ao mesmo tempo (o
QStash produz isso quando o timeout de entrega é menor que a duração do
pipeline). A franquia do cliente está protegida pelo unique
`(tenantId, kind, refId)`; o fornecedor pago, não.

**Vai ao `BUGS.md`** — decisão de quando consertar é do dono. É custo de
fornecedor, não risco clínico. O caminho provável é um lease/lock no rascunho
entre o débito e a 1ª transição.

⚠️ **Este gate NÃO travou o número atual (2)**, de propósito: uma asserção
`asr.chamadas === 2` no cenário paralelo ficaria verde no defeito e **vermelha no
dia do conserto** — é a "trava que afirma o defeito", com sete ocorrências nesta
base. A asserção a ligar depois do conserto é a simétrica: `expect(h.asr.chamadas
).toBe(1)` no caso "duas entregas em PARALELO" de
`apps/web/test/scribe-worker-reentrega.test.ts`.

### 4.8 🔴 F4 — órfão de PHI no ramo de recusa por franquia · ✅ CONSERTADO

**Regressão deste sprint**, verificada contra o `HEAD`: antes o ramo de recusa não
zerava o `audioKey`; o sprint acrescentou `audioKey: null` **dentro da transação**,
antes do `deleteObject`, com o erro do descarte engolido por `.catch`.

**Cenário reproduzível**: franquia esgotada + S3 recusando o DELETE (403).
Medido: `status 200`, objeto **no bucket**, ponteiro **nulo**. Áudio de consulta
sem ponteiro é áudio que ninguém encontra para apagar depois — sem reentrega, sem
prazo, sem dono. A regressão trocou "recuperável" por "invisível".

Conserto: **apagar primeiro, zerar o ponteiro depois — e só se o apagar deu
certo**, agora igual nos dois ramos. `state` e `errorMessage` continuam gravados
de qualquer forma (não dependem do storage, e o critério 9 depende deles).
**Travado**: `apps/web/test/scribe-worker-franquia-descarte.test.ts` (3 casos,
sobre esta bancada), e M11 reprova.

### 4.9 🔵 F7 — fixtures com prefixo que não é o de produção

As fixtures do coder usam `audio/t1/…`; produção escreve
`tmp-audio/{tenant}/{session}/{ts}.webm` (`lib/actions/scribe.ts:563`). As deste
gate foram alinhadas. Importa porque o **único backstop de retenção de áudio é
uma regra de lifecycle por prefixo** (§4.1): fixture com prefixo errado esconde
qualquer bug que dependa dele.

---

## 5. Veredito de arquitetura — as três faixas

**🟢 Confortável.** O débito é atômico e idempotente no ponto de consumo (o furo
do Épico 21 está fechado, e agora com ledger guardando a **chave**, não só a
contagem). A máquina de estados barrando `TRANSCREVENDO → TRANSCREVENDO` é uma
defesa de **custo** que funciona — M3 provou que sem ela são 3 cobranças pelo
mesmo áudio. Suíte do `web` em 18,12s, muito abaixo do teto de 10min.

**🟡 Atenção.** O orçamento de tempo do worker: 300s de `maxDuration` contra um
pipeline cujo pior caso passava disso. Consertado, mas o `ASR_TIMEOUT_SECONDS =
90` é palpite, a metade de baixo não tem trava (§4.4), e **não existe sweeper**
para sessão presa em PROCESSANDO — se a invocação morrer por qualquer outro
motivo, ninguém desencalha. Somar: o `Upstash-Retries: 3` multiplica qualquer
falha que devolva não-200.

**🔴 Agir.** Nada de infraestrutura — nenhum gatilho de escala foi acionado, e o
problema nunca foi capacidade. O que pede ação é **código e configuração**: F3
(lease no rascunho) e a confirmação da regra de lifecycle do `tmp-audio/` na AWS.

---

## 6. ⚠️ O que este gate NÃO mediu

- **Carga real (k6) não rodou.** Troca deliberada: o worker só é alcançável por
  job assinado do QStash, e carga de verdade queimaria **crédito pago** de
  Deepgram/Gemini contra um orçamento declarado como free tier (`AGENTS.md`,
  Restrições do projeto). Em lugar dela, **aritmética de orçamento a partir das
  constantes declaradas** — e foi ela que produziu o F1, que carga sintética com
  provedor dublado não teria encontrado.
- **`ASR_TIMEOUT_SECONDS = 90` é palpite calibrado pela aritmética, NÃO medição
  de produção** — declarado como tal pelo próprio coder no código. ⚠️ **Se uma
  consulta de 30–40 min passar de 90s no Deepgram, ela passa a FALHAR por timeout
  onde antes apenas demorava.** Troca "lento" por "perdido", e o perdido custa a
  consulta. É o número que só o uso real dá; está escrito aqui para o pentest do
  sprint 6 não ser o primeiro a descobrir.
- **A janela estreita da reentrega não está coberta por ninguém.** Duas
  transações simultâneas colidindo no unique do `AiUsageEvent` fazem a segunda
  receber **violação de unicidade crua**, que não é `QuotaExhausted` e é
  relançada por `consumeAiUsage` — vazando de `consumeAiConsult` como **500** do
  worker, o que faz o QStash reentregar. O dublê de franquia modela a janela
  LARGA (débito já confirmado → `already_counted`), que é a realista porque o
  débito é a primeira coisa do worker e o pipeline leva dezenas de segundos. A
  estreita exigiria banco e **não foi exercida**.
- **Nenhuma medição em produção nem em navegador.** Sem Deepgram real, sem S3
  real, sem QStash real. Todo número deste relatório vem de dublê ou de constante
  declarada.
- **Corrida entre virada de mês e débito** — herdada do gate do sprint 2, segue
  não medida.

---

## 7. ⚠️ Duas lições de método que este gate pagou

**7.1 Medir árvore em movimento.** Numa passada,
`pnpm --filter web check-types` falhou com
`route.ts(107,19): error TS2339: Property 'state' does not exist on type '{}'`, e
passou nas três seguintes. Não era flake: `incremental: false`, client do Prisma
gerado em 16/08 (antes de tudo), e **`route.ts` com mtime 17/08 13:14:30** — o
coder editava o arquivo enquanto o gate media. A partir daí toda medição foi
feita depois de confirmar estabilidade por hash (`md5sum -c`, 45s de intervalo).
A direção perigosa não é o vermelho falso: é o **verde falso**.

**7.2 Mutação declarada por suposição.** A primeira versão do arquivo de
reentrega afirmava que M9 reprovaria o caso. **Não reprova** (§4.6) — descoberto
por rodar. O comentário foi corrigido antes de entrar. Régua: mutação escrita num
arquivo de teste é **saída de execução**, nunca previsão.

---

## 8. ⚠️ Uma premissa do enunciado deste sprint é FALSA

Chegou por escrito que `app/(app)/encontros/[sessionId]/page.tsx` *"imprimia
`franquia_ia_esgotada` na cara do médico"*. **Conferido por `git show HEAD`: não
imprimia.** O ramo de franquia já trazia prosa ("Franquia de IA esgotada" + "Use
o modo manual no computador ou peça um upgrade do plano"); `claim.error` cru
aparecia só no **outro** ramo, o do pareamento inválido, onde a string é uma frase
em português e está correta. O que faltava eram a **2ª e a 3ª** coisas da D78:
quantas consultas o plano inclui e quando a franquia volta.

Registrado porque **afirmação falsa em registro é o padrão B100/B70/B336**. Já
corrigido com o dono. A mutação M8 continua válida sob a premissa correta.

---

## 9. Suítes — cada número com o comando que o produziu

| Pacote | Comando | Resultado |
|---|---|---|
| `web` | `pnpm --filter web test` | **50 Test Files (49 + 1 skipped) · 526 tests (520 + 6 skipped)**, 18,12s |
| `@repo/core` | `pnpm --filter core test` | 44 Test Files · **578** |
| `@repo/contracts` | `pnpm --filter contracts test` | 22 Test Files · **488** |
| `admin` | `pnpm --filter admin test` | 71 Test Files · **1204** |
| `@repo/db` | `pnpm --filter @repo/db test` | **26 (+104 skipped)** |
| `@repo/ui` | `pnpm --filter ui test` | 9 Test Files · **92** |
| tipos | `pnpm --filter web check-types` · `pnpm --filter core check-types` | ✓ limpos |
| lint | `pnpm --filter web lint` · `pnpm lint` (raiz) | ✓ · **7/7 successful** |
| fuso | `node scripts/check-fuso.mjs` | ✓ (6 exceções nomeadas) |

Arquivos de teste que este gate acrescentou: `scribe-worker-asr-sabotagem.test.ts`
(10), `scribe-worker-reentrega.test.ts` (4, depois estendido pelo coder com a
trava do F2), `encontro-franquia-celular.test.tsx` (8), e a bancada
`test/support/scribe-em-memoria.ts` (helper, não é suíte). Baseline antes de tocar
em nada: **46 Test Files (45+1) · 497 tests (491+6)**.

⚠️ **`Test Files`, não só casos** — conferido em toda medição.

⚠️ **Este gate não atualiza `progress` nem `BUGS.md`** — é do `evaluator` e do
`docs-writer`. F3 e a confirmação do lifecycle do S3 são os dois itens que saem
daqui para eles.
