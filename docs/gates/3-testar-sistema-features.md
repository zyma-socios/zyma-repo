# Gate `testar-sistema:features` — Sprint 3 da **SPEC-PRE-PENTEST** (A franquia de IA como feature, e o retry do scribe)

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO` — que
> **também tem sprint 3**. Este `3-` é da `SPEC-PRE-PENTEST`, e é este.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 1 (features contra a SPEC)
- **Quem rodou**: `qa-tester`
- **Árvore**: branch `feat/pre-pentest-s3-franquia-e-retry`, sobre `4826b1d`
- **Modo**: 🔴 full (dado de saúde + dinheiro; `risco` `medio` declarado na SPEC,
  mas o caminho tocado é o que PAGA ASR e LLM)
- **Veredito**: 🟢 **PASSA** — 9 de 9 critérios com mutação nomeada E rodada.
  Nenhum 🟢 por leitura de código.

> **Régua aplicada** (decisão do dono): critério sem mutação nomeada é 🟡, não
> 🟢. As mutações estão na coluna própria abaixo e a saída real de cada uma está
> no gate irmão (`3-testar-sistema-falhas.md`, §3) — este relatório não repete a
> saída, aponta para ela.

---

## 1. Critério a critério

| # | Critério (resumido) | Onde vive | Teste que prova | Mutação que reprova | Resultado |
|---|---|---|---|---|---|
| 1 | Franquia esgotada diz as TRÊS coisas: acabou, quantas o plano inclui, quando volta | `session-client.tsx` (desktop) + `page.tsx` (celular via QR) | `franquia-ia-tela.test.tsx` · **`encontro-franquia-celular.test.tsx`** (novo, 8 casos) | **M8** — reverter `page.tsx` para `HEAD` → **5 de 8 reprovam** | 🟢 |
| 2 | O caminho MANUAL continua aberto e é oferecido na mesma tela | idem | `franquia-ia-tela.test.tsx` · `encontro-franquia-celular.test.tsx` "oferece o caminho MANUAL" | **M8** → reprova (`/registro manual continua liberado/` não existe no `HEAD`) | 🟢 |
| 3 | Aviso a partir de 75% do teto, com quantas restam; nada em 37, aviso em 38 | `lib/ai-quota-notice.ts` (`aiQuotaWarning`) | `franquia-ia-tela.test.tsx` (bordas 37/38 e 149/150) | trocar `Math.ceil` por `Math.floor` → 37 passa a avisar e reprova | 🟢 |
| 4 | Aviso NÃO aparece para plano sem teto (`limit: null`) | idem, uma única linha decide | `franquia-ia-tela.test.tsx` · `encontro-franquia-celular.test.tsx` "plano sem teto" | apagar a guarda `limit === null` → `null * 0.75 = 0`, `used >= 0` sempre verdadeiro, avisa com uso ZERO | 🟢 |
| 5 | Sabotar o ASR: falha na 1ª chamada, sucesso na 2ª → rascunho **PRONTO**; e a franquia debitada **UMA** vez (`draftId` é a chave) | `route.ts` (`processWithRetry`) + `lib/ai-quota.ts` (intocado) | `scribe-worker-retry.test.ts` · **`scribe-worker-asr-sabotagem.test.ts`** (novo, 10 casos, sabotagem no **ASRPort**) · **`scribe-worker-reentrega.test.ts`** (novo, 4 casos) | **M1** (`MAX_PIPELINE_ATTEMPTS = 1`) → **12 casos reprovam** · **M4** (chave ≠ `draftId`) → 2 reprovam | 🟢 |
| 6 | O teto existe, é um número, está no código com o motivo, e não há laço infinito | `route.ts`: `MAX_PIPELINE_ATTEMPTS = 3` **e** `PIPELINE_BUDGET_MS` | `scribe-worker-retry.test.ts` (teto + 4 casos de orçamento) · `scribe-worker-asr-sabotagem.test.ts` (ASR chamado 3×, LLM 0×) | **M2** (`= 5`) → 7 reprovam · **M12** (orçamento sem reserva do `finally`) → 2 reprovam | 🟢 **com ressalva — §2** |
| 7 | O áudio é descartado nos DOIS ramos, **com ou sem retry**; as 6 travas de `scribe-worker-audio.test.ts` seguem passando | `route.ts` (`finally` + ramo de recusa) | `scribe-worker-audio.test.ts` **6/6, arquivo NÃO editado** · `scribe-worker-asr-sabotagem.test.ts` (descarte com retry no meio) · `scribe-worker-franquia-descarte.test.ts` (novo) | **M5** (tirar o `try/catch` do `finally`) → 1 reprova · **M10** (composta) → 4 reprovam · **M11** (desfazer o F4) → 1 reprova | 🟢 |
| 8 | O aviso antes de gravar diz que o áudio não fica salvo e que a falha leva ao registro manual, com trava | `components/scribe/consent-gate.tsx` | `consent-gate.test.tsx` | apagar a frase do áudio efêmero → a trava reprova por texto ausente | 🟢 |
| 9 | Falha irrecuperável leva ao registro manual sem procurar; a tela de FALHOU oferece a ação | `session-client.tsx` + `stream/route.ts` + `route.ts` (marcação do rascunho) | `consulta-stream-franquia.test.ts` · `scribe-worker-retry.test.ts` "recusa por franquia deixa rastro" | tirar a marcação do rascunho no ramo de franquia → a tela não distingue "acabou a franquia" de "o Deepgram caiu" e reprova | 🟢 |

### 1.1 O que os critérios 5 e 7 ganharam neste gate, e por que era necessário

Os testes que o coder entregou trocam `buildScribeService` **inteiro** por
`{ processDraft: async () => { throw } }`. Isso prova o laço, e é prova válida do
teto. Não prova o que a D79 nomeia — *"o buraco é só a falha DURANTE a
transcrição, quando ainda não há transcript"* — porque com `processDraft` dublado
não existe transcrição, nem estado, nem máquina de estados: a falha é injetada
**depois** da fronteira onde ela acontece em produção.

A bancada nova (`test/support/scribe-em-memoria.ts`) põe o `ProntuarioService`
**de produção** e a máquina de estados real no circuito, dublando só as bordas —
repositório num `Map`, trilha numa lista, e os dois ports PAGOS (ASR e LLM)
sabotáveis e **contadores**. Com ela, duas perguntas passaram a ter resposta:

- **o transcript EXISTE depois do retry?** "Não FALHOU" é metade da afirmação do
  critério 5; um rascunho em AGUARDANDO_REVISAO **sem** transcript é o pior
  resultado possível — a tela abre e não há o que revisar;
- **quantas vezes o fornecedor pago foi chamado?** O `risco_razao` da SPEC é
  "retry sem teto ou sem idempotência vira custo multiplicado", e isso se
  responde com contador, não com leitura.

⚠️ **Três mutações que multiplicam custo ou perdem a idempotência passavam
VERDES pela suíte que existia** — medido, com a saída no gate irmão §3: **M3**
(permitir retranscrever → ASR pago 3× pelo mesmo áudio), **M4** (chave de
idempotência ≠ `draftId`) e **M5** (descarte sem rede de proteção). Contar
chamadas locais devolve "1" mesmo com a chave trocada; é por isso que o ledger da
reentrega existe.

---

## 2. ⚠️ Critério 6 — o teto agora é de tentativas **E** de tempo

O texto do critério fala de "N tentativas". Na 1ª rodada deste gate o teto era só
isso, e a aritmética não fechava:

| Camada | Tentativas | Teto de parede por chamada |
|---|---|---|
| `processWithRetry` (novo no sprint) | 3 | **nenhum** |
| `@deepgram/sdk` v5, `requestWithRetries` | `DEFAULT_MAX_RETRIES = 2` (408/429/≥500) | **nenhum** — `timeoutInSeconds` não era passado |
| Gemini (`fetch` direto) | 1 | 120s (`AbortSignal.timeout`) |
| Anthropic (SDK) | `maxRetries` default 2 | 120s **por request** → até 360s |
| QStash | `Upstash-Retries: 3` | — |

3 tentativas de cima × 3 requisições de baixo = até 9 chamadas e ~360s contra um
`maxDuration = 300`. **Estourar não é "o job demora": a invocação é morta e nada
do `catch`/`finally` roda** — áudio no S3, rascunho em GRAVANDO, sessão em
PROCESSANDO, tela girando. Ou seja: o teto de tentativas desligava a garantia do
**critério 7** pelo caminho do tempo.

Consertado nas duas pontas, e as duas estão travadas por mutação:

- **em cima**: `PIPELINE_BUDGET_MS = maxDuration * 1000 - FINALLY_RESERVE_MS`
  (280s), e a decisão é **não iniciar** a tentativa que não caiba, estimando pela
  maior tentativa já medida. Mutação **M12** reprova;
- **embaixo**: `timeoutInSeconds: 90` + `maxRetries: 0` no `DeepgramASRAdapter`.
  3 × 90s = 270s < 280s. ⚠️ **Esta metade NÃO tem trava** — mutação **M14** deixa
  o monorepo inteiro verde. Ver gate irmão, §4 (achado 🟡 aberto).

Por isso o critério fica 🟢 **com a ressalva escrita**: ele é cumprido, e uma das
duas metades do cumprimento depende de revisão humana para não regredir.

---

## 3. ⚠️ Uma premissa do enunciado é FALSA — conferida por `git show HEAD`

Chegou a este gate, por escrito, que `app/(app)/encontros/[sessionId]/page.tsx`
*"imprimia `franquia_ia_esgotada` na cara do médico"*. **Não é verdade.** O
`HEAD` pré-sprint já trazia prosa nesse ramo:

```
{quotaHit ? "Franquia de IA esgotada" : "Pareamento expirado"}
{quotaHit ? "A franquia de consultas com IA do mês acabou. Use o modo manual
             no computador ou peça um upgrade do plano." : claim.error}
```

`claim.error` cru aparecia **só no outro ramo**, o do pareamento inválido — onde
a string é uma frase em português e está correta. O que faltava eram a **2ª e a
3ª** coisas da D78: quantas consultas o plano inclui e quando a franquia volta.

Registrado aqui porque **afirmação falsa em registro é o padrão B100/B70/B336**,
e porque a mutação M8 continua válida sob a premissa correta: ela reverte o
sprint inteiro na página e derruba 5 dos 8 casos. Já corrigido com o dono.

---

## 4. Suítes — cada número com o comando que o produziu

Medidas por este gate na árvore estável (⚠️ ver §5: a estabilidade foi
**verificada**, não presumida).

| Pacote | Comando | Resultado |
|---|---|---|
| `web` | `pnpm --filter web test` | **50 Test Files (49 passed + 1 skipped) · 526 tests (520 passed + 6 skipped)**, 18,12s |
| `@repo/core` | `pnpm --filter core test` | 44 Test Files · **578** |
| `@repo/contracts` | `pnpm --filter contracts test` | 22 Test Files · **488** |
| `admin` | `pnpm --filter admin test` | 71 Test Files · **1204** |
| `@repo/db` | `pnpm --filter @repo/db test` | 2 passed + 14 skipped · **26 (+104 skipped)** |
| `@repo/ui` | `pnpm --filter ui test` | 9 Test Files · **92** |
| tipos | `pnpm --filter web check-types` · `pnpm --filter core check-types` | ✓ limpos |
| lint | `pnpm --filter web lint` · `pnpm lint` (raiz) | ✓ · **7/7 successful** |
| fuso | `node scripts/check-fuso.mjs` | ✓ (6 exceções nomeadas) |

**Delta do `web` neste gate**: baseline medida antes de tocar em nada era
**46 Test Files (45+1) · 497 tests (491+6)**. Os 4 arquivos e 29 casos novos são
o trabalho deste sprint (3 arquivos + 22 casos do `qa-tester`, o resto do coder).

⚠️ **`Test Files`, não só casos** — conferido em toda medição. Quebrar o
transform de um arquivo faz casos sumirem com o resumo verde; foi assim que 21
sumiram no sprint 2.

---

## 5. ⚠️ Um `check-types` VERMELHO que este gate mediu, e a causa

Numa das passadas, `pnpm --filter web check-types` **falhou**:

```
app/api/worker/scribe/route.ts(107,19): error TS2339:
  Property 'state' does not exist on type '{}'.
Exit status 2
```

Passou nas **três** execuções seguintes (`tsc --noEmit` puro e `check-types` 2×).
A régua deste projeto é "suíte que alterna não é flake até prova", então foi
investigado em vez de reexecutado até ficar verde:

- `incremental: false` em `packages/typescript-config/base.json` — não é cache;
- o client do Prisma foi gerado em **16/08 23:07**, antes de todas as passadas —
  não é `db:generate`;
- **`route.ts` tem mtime 17/08 13:14:30**, ou seja, **o coder estava editando o
  arquivo enquanto este gate media.** O erro era real naquele instante e foi
  consertado em ~2 minutos.

**Não é defeito do sprint; é lição de método**, e fica escrita porque a direção
inversa é a perigosa: medir uma árvore em movimento pode produzir tanto vermelho
falso quanto **verde falso**. A partir daí toda medição deste gate foi feita
depois de confirmar estabilidade por hash (`md5sum -c` sobre os quatro arquivos
tocados, com 45s de intervalo), e os números do §4 são os da árvore estável.

---

## 6. ⚠️ O que este gate NÃO mediu

- **Carga real (k6)** — não rodou, e a troca foi deliberada: o worker só é
  alcançável por job assinado do QStash, e carga de verdade queimaria **crédito
  pago** de Deepgram/Gemini contra um orçamento declarado como free tier
  (`AGENTS.md`, Restrições). Em lugar dela, **aritmética de orçamento a partir
  das constantes declaradas** (§2) — que foi o que encontrou o F1.
- **`ASR_TIMEOUT_SECONDS = 90` é palpite calibrado pela aritmética, não medição
  de produção.** O próprio coder declarou isso no código. ⚠️ **Se uma consulta
  longa (30–40 min) passar de 90s no Deepgram, ela passa a FALHAR por timeout
  onde antes só demorava** — troca de "lento" por "perdido". É o número que só o
  uso real dá, e está escrito aqui para o pentest do sprint 6 não ser o primeiro
  a descobrir.
- **Nenhum clique em navegador.** Os critérios 1–4 e 8–9 estão provados no nível
  do componente e da página (Server Component chamado como função, padrão do
  `app-layout-assento.test.tsx`); o painel exige 2FA e a medição em navegador não
  foi feita. O critério 7 do sprint 1 mostra que isso já custou uma lacuna.
- **A janela estreita da reentrega**: duas transações colidindo no unique do
  `AiUsageEvent`, com violação de unicidade crua vazando de `consumeAiConsult`
  como 500. **Não está coberta por ninguém** — o dublê de franquia modela a
  janela LARGA (débito já confirmado → `already_counted`), que é a realista.
- **Carga, stress e gatilhos de escala** (passos 3 e 4 da skill) — o veredito de
  arquitetura em três faixas está no gate irmão, §5.

---

## 7. Achados que saíram deste gate

Os quatro (F1–F4) nasceram no passo de falhas e estão detalhados no gate irmão
com cenário reproduzível e veredito. Resumo do estado, para quem só ler este:

| # | Achado | Estado |
|---|---|---|
| F1 | Orçamento de tempo não cabia; invocação morta deixa PHI no bucket | ✅ **consertado nas duas pontas** — metade de baixo sem trava (🟡) |
| F2 | Reentrega derrubava sessão PRONTA → FALHOU, encalhando rascunho pronto | ✅ **consertado e travado** |
| F4 | Órfão de PHI no ramo de recusa por franquia | ✅ **consertado e travado** |
| F3 | Duas entregas em paralelo pagam ASR e LLM 2× com 1 débito (sem lease) | ⚠️ **ABERTO** — pré-existente, vai ao `BUGS.md` |
| F8 | A premissa sobre o `page.tsx` era falsa | ✅ corrigida — §3 |

⚠️ **Este gate não atualiza `progress` nem `BUGS.md`** — é do `evaluator` e do
`docs-writer`.
