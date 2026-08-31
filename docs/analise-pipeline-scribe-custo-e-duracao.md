# Pipeline do scribe: custo, duração e a premissa que ninguém mediu

> **Status: ✅ DECIDIDO PELO DONO em 20/08/2026.** Deixou de ser discussão.
> Registrado em 20/08/2026, a pedido do dono, durante o fechamento do sprint 2
> da `SPEC-ASSISTENTE-IA`. A decisão fica para **depois** que as pendências
> abertas daquele sprint fecharem. Este documento existe para a discussão
> começar do ponto onde parou, e não do zero.
>
> ⚠️ **As decisões estão na seção "O que o dono decidiu", no fim.** O resto do
> documento é o levantamento que as sustenta — e a seção de custo foi
> **CORRIGIDA**: o argumento de custo que eu havia escrito contra fundir estava
> **invertido**. Leia a correção antes de usar este doc para decidir de novo.

## O desenho de hoje

Uma consulta pelo scribe atravessa **dois** fornecedores de IA, em série:

| Etapa | Quem faz | Como é cobrado | É medido pelo `AiCallUsage`? |
|---|---|---|---|
| áudio → texto | **Deepgram** (`DeepgramASRAdapter`) | por **minuto** de áudio | ❌ **não** |
| texto → prontuário S→O→A→P | **Gemini** (`GeminiLLMAdapter`) | por **token** | ✅ sim (sprint 2) |

O `transcript` intermediário é **persistido** em `ProntuarioDraft.transcript`.
Isso não é detalhe de implementação: é o que permite reprocessar só a
estruturação quando o LLM falha, sem re-enviar áudio nem re-pagar o ASR.

**O sprint 2 mede metade do custo de uma consulta.** O adapter do Deepgram já
tem o número na mão — lê `response.metadata.duration` — e o descarta.

### ✅ Atualização de 20/08/2026 — a metade medida agora tem número real

O passo 3 da ordem recomendada no fim deste documento (*"rodar consultas reais e
ler o `ai-usage:report`"*) **aconteceu**. Uma consulta real pelo scribe em dev
gravou, para o lado **Gemini**:

```
kind=scribe · gemini/gemini-3.5-flash-lite
inputTokens=323 · outputTokens=115 · thinkingTokens=0
costMicros=1994  →  R$ 0,0020   (PTAX 5,1862 de 20/08)
```

E **agora existe preço real cadastrado** em `AiModelPrice` — 2 linhas
(`gemini/gemini-3.5-flash-lite` e `anthropic/claude-haiku-4-5`), ambas com
`usdToBrlSource='ptax'`. Ou seja: **o denominador da pergunta "o ASR é 10% ou
80%?" deixou de ser hipotético para o lado do LLM.**

⚠️ **Três ressalvas que impedem de já responder a pergunta**, e nenhuma é
detalhe:

1. **323 tokens de entrada é uma consulta CURTA.** Não é o transcript de 30-40
   min que este documento discute. **Extrapolar este número seria inventar** — e
   inventar aqui é exatamente o erro que o documento existe para evitar.
2. **O Deepgram continua sem UMA linha medida.** Não há preço dele em
   `AiModelPrice`, não há `deepgram` em `AI_PROVIDERS`, e a decisão de como
   registrar consumo por **minuto** numa tabela desenhada para **token** segue em
   aberto (as duas opções estão no passo 1 abaixo). Comparar contra estimativa de
   tabela de preço público **não** fecha a pergunta: continuaria sendo palpite
   contra medição, que é a assimetria que este documento recusa.
3. **O lado LLM cresce com a duração e o lado ASR também** — mas por curvas
   diferentes (tokens do transcript × minutos de áudio). Um ponto único não
   distingue as duas curvas; são precisos **vários** pontos com durações
   diferentes.

**O que mudou de prático**: o passo 3 deixou de ser trabalho a fazer e virou
rotina disponível. O que ordena a decisão continua sendo o **passo 1** — medir o
Deepgram —, e ele segue **inteiro em aberto**.

## A cadeia de orçamento de tempo, e onde ela aperta

Os "300 segundos" que assustam **não são limite de duração da consulta**. São o
timeout da função que processa:

```
maxDuration = 300s        (worker do scribe, Vercel)
  ├── 280s   orçamento do pipeline
  └──  20s   reserva do `finally` que descarta o áudio

ASR_TIMEOUT_SECONDS = 90s  (teto de UMA transcrição)
```

O 90 não foi escolhido por capacidade — foi por **aritmética de retry**:

- **90s** → 3 × 90 + 1,5 = 271,5 ≤ 280 → as três tentativas cabem
- **150s** → 2 × 150 + 0,5 = 300,5 > 280 → a 2ª tentativa **não inicia**, e uma
  falha lenta fica **sem retry nenhum**

Já esteve em 150 e voltou para 90 no mesmo dia (dono, 17/08/2026). A troca é
explícita: subir o teto compra folga para consulta longa e **paga com o retry
justamente no caso mais lento**.

## 🔴 A premissa não medida

O próprio código avisa, em `packages/core/src/adapters/deepgram-asr.ts`:

> ⚠️ **ESTE NÚMERO NÃO FOI MEDIDO EM PRODUÇÃO.** É escolha informada, não
> observação: ninguém cronometrou uma transcrição real de 30-40 min. Se o número
> real passar de 90s, consultas longas passam a FALHAR onde antes só demoravam.

A premissa em vigor é *"a REST `transcribeUrl` é muito mais rápida que tempo
real — uma consulta de 30 min volta em dezenas de segundos"*. **É estimativa.**

Se ela estiver errada, o modo de falha **não** é lentidão: é a consulta longa
não processar. E consulta longa é justamente a que mais custou tempo do médico.

**O experimento que resolve isso custa minutos**: cronometrar uma transcrição
real de 30-40 min em dev. Ele decide se `ASR_TIMEOUT_SECONDS = 90` está certo
ou é bomba-relógio. Recalibrar custa **uma linha e nenhum teste** — o teste do
adapter afirma que o teto EXISTE e é finito, nunca o valor.

## O multiplicador que já foi neutralizado (não desfazer)

O `@deepgram/sdk` v5 retenta **2 vezes por conta própria**. O worker também
retenta. Os dois se multiplicam: 3 × 3 = **até 9 chamadas pagas com UM único
débito de franquia**, e ~360s contra um `maxDuration` de 300.

Está zerado de propósito (`ASR_SDK_RETRIES = 0`), com a razão escrita:

> *Retry aninhado invisível é o tipo de multiplicador que só aparece na fatura.*

Que é, palavra por palavra, o argumento que justifica o sprint 2 inteiro — e
foi escrito antes dele.

## As duas perguntas em aberto

### 1. Fundir tudo no Gemini, ou manter o par?

O Gemini é multimodal e aceitaria o áudio direto; o adapter já manda
`inline_data` com `mime_type` (usado hoje para imagem na importação de acervo).
Tecnicamente o caminho existe.

**Contra fundir** — e o primeiro argumento foi vivido, não imaginado:

- **Resiliência.** Em 20/08 o Gemini devolveu HTTP 404 (modelo aposentado) e a
  tela disse *"o áudio foi transcrito, mas não foi possível organizar a nota"*.
  O transcript sobreviveu, e "tentar novamente" reprocessou **só a
  estruturação** — sem re-enviar áudio, sem re-pagar o Deepgram. Fundido, toda
  falha de estruturação custaria a transcrição inteira de novo.
- **O transcript é artefato clínico, não passo intermediário.** O médico pode
  ler o que foi dito. Fundir faz a interpretação do modelo virar o único
  registro do que aconteceu na sala.
- **Áudio no Gemini é token de entrada**, e entrada cresce com a duração — a
  cada tentativa. O Deepgram cobra por minuto, preço previsível.
- **O orçamento de 280s já é apertado.** Consulta longa inteira numa chamada só
  aumenta a chance de estourar, e estourar passa a perder as **duas** etapas.

**A favor de fundir**: um fornecedor a menos para precificar e monitorar, menos
orquestração, menos pontos de falha independentes.

### 2. Limitar a duração da consulta?

⚠️ **Cuidado com o enquadramento.** Isto é produto médico: truncar uma consulta
perde conteúdo clínico, e o pedaço perdido é o **final** — onde costumam estar
conduta e prescrição. Limite pensado para economizar vira risco assistencial.

Dois limites com propósitos diferentes, que não devem ser confundidos:

- **Guarda contra descontrole** (alguém esqueceu a gravação ligada): limite
  alto, com **aviso antes de cortar**, nunca corte silencioso. É higiene.
- **Alavanca comercial**: **já existe** — a franquia por clínica
  (`UsageCounter`/`AiUsageEvent`, entitlements por plano), que conta consultas.
  Se o custo por consulta variar muito com a duração, a pergunta certa é se a
  franquia passa a considerar minutos. Isso é precificação, não engenharia.

## A dependência que ordena tudo

**Nenhuma das duas perguntas se responde bem hoje**, porque ninguém sabe se o
Deepgram é 10% ou 80% do custo de uma consulta.

Ordem recomendada:

1. **medir o Deepgram** — decisão do dono ainda em aberto. Ele cobra por
   minuto, então não cabe em `AiCallUsage` sem escolha: registrar a linha com
   tokens zerados e `costMicros` derivado da duração (cabe na tabela como
   está, com `AiModelPrice` ganhando preço por minuto), ou modelo próprio para
   consumo por tempo;
2. **cronometrar a transcrição longa** (o experimento do 🔴 acima);
3. ✅ **rodar consultas reais** e ler o `ai-usage:report` — **primeira feita em
   20/08/2026** (ver a atualização no topo). Falta repetir com **durações
   variadas**: um ponto só não separa a curva do LLM da curva do ASR;
4. **decidir com o número na mão.** Se o ASR for ruído, limitar minuto não
   resolve nada. Se for a maior parte, a resposta pode nem ser limite — pode
   ser modelo de ASR mais barato.

Otimizar antes de medir é exatamente o que o sprint 2 foi construído para
tornar desnecessário. As perguntas são boas; elas só estão **adiantadas em
relação ao instrumento**.

## Arquivos que esta discussão toca

- `packages/core/src/adapters/deepgram-asr.ts` — `ASR_TIMEOUT_SECONDS`,
  `ASR_SDK_RETRIES`, e o `durationSeconds` hoje descartado
- `apps/web/app/api/worker/scribe/route.ts` — `maxDuration`, orçamento e retry
- `apps/web/lib/scribe-services.ts` — `buildASR`
- `packages/contracts/src/ai-usage.ts` — `AI_PROVIDERS` (hoje sem `deepgram`)
- `packages/db/prisma/schema.prisma` — `ProntuarioDraft.transcript`,
  `AiCallUsage`, `AiModelPrice`


---

# O que o dono decidiu (20/08/2026)

> Estas são decisões, não recomendações. Quem discordar precisa de fato novo,
> não de argumento novo — e o fato que reabriria cada uma está escrito junto.

## 1. ✅ Manter o par Deepgram + Gemini — mas o MOTIVO mudou

**Decisão**: as duas etapas continuam separadas, com dois fornecedores.

⚠️ **E aqui vai a correção mais importante deste documento.** A versão anterior
argumentava que fundir seria caro (*"áudio no Gemini é token de entrada, e
entrada cresce com a duração"*). **Isso estava errado, e por uma margem grande.**

O Gemini fatura áudio a **25 tokens por segundo**, ao **mesmo preço do texto**
(documentação oficial, consultada em 20/08). Então, para 30 minutos:

| | Conta | Custo |
|---|---|---|
| **Deepgram** Nova-3 Multilingual | 30 min × US$ 0,0052 × PTAX 5,1862 | **R$ 0,809** |
| **Gemini** `flash-lite` como ASR | 45.000 tokens × R$ 1,555860/1M | **R$ 0,070** |

**O Gemini transcreveria ~11,6× mais barato.** Mesmo com três tentativas
(R$ 0,21) sairia 4× mais barato que uma passada única do Deepgram. A mil
consultas/mês a diferença é ~**R$ 740/mês**.

**Ou seja: o custo argumenta A FAVOR de fundir, forte.** A decisão de manter o
par se sustenta nos outros três motivos, que continuam de pé e não dependem de
número nenhum:

1. **Resiliência, vivida e não imaginada** — em 20/08 o Gemini devolveu 404 e o
   `transcript` sobreviveu; "tentar novamente" reprocessou só a estruturação.
2. **O transcript é artefato clínico**, não passo intermediário. Fundir faz a
   interpretação do modelo virar o único registro do que foi dito na sala.
3. **Não depender de um fornecedor só** — e foi justamente este que aposentou
   dois modelos debaixo do projeto no mesmo dia.

**O que reabriria**: aperto de caixa que torne R$ 740/mês material, ou o
Deepgram degradar em qualidade.

## 2. 📋 A terceira opção, documentada e NÃO escolhida

Existe um caminho intermediário que ninguém tinha considerado: **trocar o
Deepgram pelo Gemini como transcritor, mantendo as duas etapas separadas** —
chamada 1 (áudio → transcrição), chamada 2 (transcrição → prontuário).

- ✅ o `transcript` continua persistido: artefato clínico e resiliência preservados;
- ✅ ~11× mais barato no lado que é 95-98% da conta;
- ❌ perde a diversidade de fornecedor;
- ❓ **qualidade desconhecida**: Deepgram Nova-3 é ASR especializado; Gemini é
  multimodal generalista. Para vocabulário clínico em pt-BR isso pode importar
  muito — ou nada.

**O experimento que decide é barato e NÃO precisa de consulta encenada**:
qualquer áudio em português de 5-10 min, mandado pelos dois, comparando as
transcrições. É o mesmo arquivo que resolve a B363 (cronometrar a duração).

## 3. ✅ Guarda contra descontrole — SIM, com aviso antes de cortar

**Decisão**: existe limite de duração de gravação, **alto**, e ele **avisa antes
de cortar**. Nunca corte silencioso.

⚠️ **NÃO é controle de custo** — o enquadramento importa. Isto é produto médico:
truncar uma consulta perde conteúdo clínico, e o pedaço perdido é o **final**,
onde costumam estar conduta e prescrição. A alavanca comercial já existe e é
outra: a franquia por clínica (`UsageCounter`/`AiUsageEvent`).

## 4. 🔢 O Deepgram é 95-98% do custo — estimado por pesquisa, não medido

O dono não tem como medir hoje. Estimativa de 20/08, a partir do preço público
(US$ 0,0052/min, Nova-3 Multilingual — português exige o multilíngue) cruzado
com **a única medição real que existe** (consulta de 24s: 323/115 tokens,
1.994 micros):

| | Deepgram | LLM medido/estimado | Deepgram é |
|---|---|---|---|
| Consulta real de **24s** | 10.787 micros | **1.994 (medido)** | **84%** |
| Consulta de **30 min** | 809.040 micros | ~17.000–45.000 | **95% a 98%** |

⚠️ **A consequência que reorienta o resto**: a escolha de modelo do LLM
(`flash-lite` × `flash` × Claude) mexe em **2 a 5%** da conta. **O ASR é a
conta.** Otimizar o LLM antes do ASR é otimizar o lugar errado.

⚠️ **É estimativa, não medição.** A faixa larga do lado LLM vem de não se saber
quanto dos 323 tokens é prompt fixo e quanto é transcrição. Mas mesmo no pior
caso para o LLM, o Deepgram domina — a conclusão não depende da precisão.

## 5. ⏳ O que continua em aberto

- **Medir o Deepgram de verdade** (registrar consumo por MINUTO numa tabela
  desenhada para TOKEN) — as duas opções estão na seção "A dependência que
  ordena tudo". Enquanto não entrar, **o total do painel é PISO, não custo**, e
  isso precisa estar escrito na tela do sprint 7.
- **A premissa dos 90 segundos** (`ASR_TIMEOUT_SECONDS`) segue **não medida**.
  ⚠️ Correção de enquadramento: o experimento **não precisa de consulta
  encenada** — mede-se a taxa de transcrição contra a duração do áudio, não o
  conteúdo. Qualquer áudio de 30-40 min serve.
