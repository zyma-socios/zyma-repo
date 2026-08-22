# Gate `testar-sistema:falhas` — sprint 4 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026 · sprint **4, "O chat de verdade"** · modo full
> ⚠️ **Não confundir com `docs/gates/4-testar-sistema-falhas.md`**, da
> `SPEC-ADMIN-OPERACAO`.

Sistema bom não é o que nunca falha — é o que falha **sem estrago**. Este gate
sabota de verdade e compara o observado com o que a SPEC promete.

## Sabotagens já cobertas pela suíte (e verdes)

| sabotagem | onde | comportamento |
|---|---|---|
| Provedor cai **no meio** do stream | `assistant-sabotagem-stream.test.ts:134-172` | evento `erro`, parcial **persistida** com `incomplete`, ordem `texto → erro → fim` |
| Contexto estourado | `:181` | código PRÓPRIO (`context_too_long`), não "o provedor caiu" (P6) |
| Injeção de prompt por dado da clínica | `sabotagem.test.ts` (5 casos) | volta como **dado**, o catálogo de ferramentas não cresce, nenhuma escrita registrada |
| Teto de passos | `loop.test.ts:106-221` | stub pede 10×, executa 6, responde com aviso |
| Corrida na franquia | `assistant-franquia.db.test.ts:290` | 5 paralelas, teto 3 → **3 debitadas**, contador do banco = 3 |
| Rate limit estourado | `assistant-porta-ordem.test.ts:254-287` | 429 com textos distintos por balde |
| Timeout do provedor | `anthropic-assistant.ts:67` / `gemini-assistant.ts:202` | timeout configurado, `maxRetries: 0` (a política de retry é nossa) |
| Cliente desconecta | `route.ts:194-202` | `req.signal` marca abortado e o `enviar()` para de escrever |

## Sabotagens NOVAS, executadas neste gate

Feitas com o harness da rota real (mocks nas bordas, rota de verdade), num
arquivo temporário que foi **removido** ao fim da medição — os números abaixo
são saída de execução, não leitura de código.

### Sabotagem 1 — o provedor cai **antes** de qualquer texto

O caso que a trava de servidor da 4.4 tornou possível: turno que pede ferramenta
é plano, não resposta, então uma queda antes da resposta deixa o parcial vazio.

```
MEDIDO status.......: 200
MEDIDO debitos......: 1
MEDIDO eventos......: inicio → erro → fim
MEDIDO resposta.....: ""
MEDIDO incompleta...: true
MEDIDO linhas.......: 2
```

**Falha bem?** Em parte. O contrato do stream é respeitado (o `fim` chega, a
marca de incompleta chega, nada corrompe). Mas ver o achado 🟡 1: **a pessoa
pagou uma mensagem e recebeu nada**, e uma linha de resposta **vazia** fica
guardada na conversa.

### Sabotagem 2 — o banco cai ao gravar a resposta que a pessoa **já leu**

```
MEDIDO: a exceção "banco caiu" ESCAPA do `start()` do ReadableStream.
        `controller.close()` nunca roda → o evento `fim` nunca chega.
        A leitura do corpo no cliente estoura.
```

**Falha mal.** Ver o achado 🟡 2 — é o achado principal deste gate.

## Achados

### 🟡 1 — franquia debitada antes do provedor, sem caminho de estorno

[route.ts:143](../../apps/web/app/api/assistant/stream/route.ts:143) debita
**antes** de o modelo nascer, e não existe estorno em lugar nenhum (`grep` por
`estorn|refund|compensa` no repositório: nada).

**O que o usuário perde**: uma mensagem da franquia mensal por uma falha que não
foi dele. Numa clínica SOLO são 150 no mês; uma instabilidade do provedor em
sequência consome franquia sem entregar uma linha.

⚠️ **A ordem em si está certa e não deve ser invertida.** Debitar depois abriria
a porta a consumir o provedor de graça enquanto se derruba a conexão — o gasto
real acontece na chamada, não na entrega. O que falta é o **estorno quando a
falha é nossa/do provedor** (`erro !== null` e `texto === ""`), que é diferente
de inverter a ordem.

**Por que não é 🔴**: não corrompe dado, não cobra dinheiro de verdade (é
franquia, não cartão), e é limitado por 10/min por usuário.

**Correção sugerida**: um `estornarAssistantMessage(tenantId, messageId)` no
caminho `erro && texto === ""` — o `refId` já é a chave e já existe. ⛔ Não
entra por conta própria: mexer no contador de franquia no fechamento do sprint
troca um problema conhecido por um desconhecido, e a decisão de estornar ou não
é do dono.

### 🟡 2 — se o banco cai ao GRAVAR, a resposta some da tela e não vai para o Sentry

Não há `try/catch` em volta de `gravarResposta`
([route.ts:237](../../apps/web/app/api/assistant/stream/route.ts:237)). A cadeia
medida:

1. a pessoa **vê a resposta chegando** por stream;
2. o banco falha ao gravar;
3. a exceção escapa do `start()`, `controller.close()` **não roda**, o `fim`
   nunca chega;
4. no cliente, o `catch` de
   [use-conversa.ts:118](../../apps/web/components/assistant/use-conversa.ts:118)
   faz `parcial: null` — **o texto que ela acabou de ler desaparece da tela** e
   vira um erro genérico;
5. nada foi persistido: ao reabrir, a conversa não tem a resposta;
6. a franquia já foi debitada;
7. `void erro` no cliente e a exceção antes do `captureIssue` no servidor: **o
   Sentry não recebe nada**. A falha é invisível para quem opera.

☠️ **É exatamente o dano que o AC-4.2.6 existe para impedir**, com outra causa. O
comentário acima de `gravarResposta` diz, com todas as letras:

> *"meia resposta NÃO pode sumir quando ele recarregar: sumir é pior que o erro,
> porque ele fica sem saber se o que leu valia"*

O critério cobre o **provedor** caindo. O **banco** caindo no mesmo ponto produz
o mesmo estrago e não é coberto por critério nenhum — nem por teste.

**Por que não é 🔴**: exige o banco indisponível no instante exato da gravação, e
não corrompe nem vaza nada. **Por que não é 🔵**: a perda é do trabalho já
entregue e a falha é silenciosa nas duas pontas.

**Correção sugerida**: `try/catch` em volta de `gravarResposta` que emita
`fim` com uma marca de "não guardei" e chame `captureIssue`. A resposta na tela
sobrevive, a pessoa sabe que não foi salva, e a operação enxerga.

### 🔵 3 — resposta vazia vira linha vazia no histórico

A sabotagem 1 grava uma linha `assistant` com `content: ""`. Ela volta no
histórico da conversa e é reenviada ao provedor no turno seguinte.

**Não quebra hoje**, e o motivo é uma guarda que já existe: o adapter da
Anthropic pula bloco de texto vazio
([anthropic-assistant.ts:228](../../packages/core/src/adapters/anthropic-assistant.ts:228))
e, sem `toolCalls`, a mensagem inteira é descartada do request — então nenhum
400 nasce disso. Registro porque a guarda é **do adapter**, não da gravação: um
provedor futuro sem essa gentileza faria a conversa inteira parar de funcionar
depois de uma única falha, e o sintoma apareceria longe da causa.

## Carga e arquitetura

⚠️ **Passos 3 e 4 NÃO exercidos, e a razão é declarada.** Carga contra
preview/staging exige ambiente publicado com chave paga; este sprint foi
medido em dev, e disparar carga real contra o provedor gastaria crédito
proporcional à carga. O que existe de dado de carga:

- **Concorrência na franquia**: 5 paralelas com teto 3 → 3 debitadas, contador
  do banco correto. É o ponto de corrida que decide dinheiro, e ele aguenta.
- **Rate limit**: 10/min por usuário e 40/min por clínica, medidos.
- **Teto de gasto global**: lido da view `ai_monthly_spend` com cache de 60 s e
  **fail-OPEN declarado** — se a leitura falhar, o gate abre. É a decisão certa
  (não derrubar o produto por causa do medidor), e é um risco nomeado.

**Veredito de arquitetura: atenção.** Um gatilho já está visível sem precisar de
carga: o **rate limit em `Map` por instância** (D121). Com N instâncias na
Vercel, o teto efetivo é N × 10 por usuário — quem segura é o teto global no
banco. Não é "agir" porque o contrapeso existe e é medido em lugar
não-multiplicável; é "atenção" porque o contrapeso é de **custo**, não de
abuso: uma clínica pode consumir a franquia dela muito mais rápido do que o
desenho supõe.

## Veredito

**🟢 PASSA**, com dois 🟡 e um 🔵 — **nenhum 🔴**.

As sabotagens que a SPEC previu estão cobertas e verdes. As duas novas acharam
o mesmo padrão: **o caminho de falha do provedor foi desenhado com cuidado, e o
caminho de falha do banco no mesmo ponto não foi.** O 🟡 2 é o que eu levaria
primeiro para o dono — não pelo tamanho, mas porque falha em silêncio nas duas
pontas e o produto perde exatamente o trabalho que já tinha entregue.

⚠️ Nenhum dos dois foi corrigido aqui de propósito: um mexe no contador de
franquia e o outro no contrato do stream, e os dois pedem decisão de produto no
meio do fechamento do sprint. **Estão nomeados, medidos e com correção
sugerida.**
