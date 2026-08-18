# Gate `testar-sistema:falhas` — Sprint 1 da **SPEC-ASSISTENTE-IA** (A porta, os adapters e o interruptor)

> ⚠️ **Nome prefixado de propósito.** Os `1-*.md` desta pasta são do sprint 1 da
> `SPEC-PRE-PENTEST`. O README da pasta manda prefixar a spec quando dois
> sprints com o mesmo número precisarem de artefato — é este o caso. O prompt do
> sprint pedia `1-testar-sistema-falhas.md`; escrever ali teria apagado o gate
> da outra spec.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 2 (cenários de falha)
- **Quem rodou**: sessão principal
- **Árvore**: branch `feat/assistente-ia-s1-porta-e-adapters`, sobre `9c1c875`
- **Método**: as sabotagens da suíte entregue, **mais** sabotagem própria com
  `fetch` injetado, indo atrás dos `casos_alternativos` da SPEC que **não
  viraram acceptance criterion** — que é onde um gate de falhas ganha o dia
- **Veredito**: 🟡 **PASSA, COM UM FURO PRÓPRIO ADMITIDO**. Dois achados
  nasceram aqui — o **F2** (PHI em mensagem de erro) **nasceu e morreu no
  sprint**, por decisão do dono, com teste de regressão; o **F1** virou **P6**
  na SPEC, porque mexe na taxonomia de erro, que é contrato. Um terceiro
  (truncamento da D107 ausente) virou entrada em `gaps_conhecidos`.
  ☠️ **Mas este gate DEIXOU PASSAR o E1** — timeout da Anthropic saindo como
  `unavailable` — e pior, publicou a linha do Timeout como 🟢 generalizando um
  teste que só exercia o Gemini. Quem achou foi o `evaluator`. A correção, com a
  causa e a lição, está na seção §1 e **não** foi reescrita por cima.

> **Atualizado após a decisão do dono.** A primeira versão deste relatório
> fechava 🟡 com os dois achados abertos. O dono mandou consertar o F2 no sprint
> e registrar o F1 como `P*` — o que está abaixo reflete o depois.

> **`gates_razao` da SPEC**: *"integração (provedor externo) injeta
> `testar-sistema:falhas`."* É disso que este relatório trata.

---

## 0. O que "falhar bem" significa AQUI

| # | Estrago | Por que dessa gravidade |
|---|---|---|
| 1 | **Exceção sobe pelo laço e derruba o turno** | o médico perde a conversa inteira por um 429 transitório |
| 2 | **Erro de provedor chega cru ao usuário** | é literalmente o incidente de 17/08 — `franquia_ia_esgotada` chegando ao médico no fim da gravação |
| 3 | **Request pendurado sem timeout** | conexão presa, e no sprint 4 isso vira aba girando para sempre |
| 4 | **Argumento do modelo aceito sem revalidação** | saída de LLM é entrada não confiável; sem Zod, ela vira chamada de ferramenta |
| 5 | **Conteúdo de conversa em mensagem de erro** | invariante 5: o corpo da conversa **nunca** vai para Sentry nem log. É PHI |

## 1. Sabotagens cobertas pela suíte entregue (verificadas por mim)

Bancada: `fetch` injetado (Gemini) e SDK dublado (Anthropic). Nenhuma toca rede.

| Sabotagem | Observado | Esperado pela SPEC | |
|---|---|---|---|
| Provedor devolve **429** | `AssistantError("rate_limited")`, **sem retry** | erro tipado que o laço converte em mensagem | 🟢 |
| **JSON quebrado** | **um** retry; se persistir, `invalid_response` | um retry, depois erro estruturado | 🟢 |
| JSON quebrado **seguido de resposta boa** | o retry salva o turno | — | 🟢 |
| **500** do provedor | `unavailable`, tipado | não derruba o processo | 🟢 |
| **Corpo sem candidato** (bloqueio de segurança do Gemini) | `invalid_response` — turno vazio é erro, não resposta em branco | idem | 🟢 |
| **Timeout** | ⚠️ **Gemini**: `AbortSignal.timeout` explícito → `AssistantError("timeout")`. **Anthropic: `unavailable`** — ver a correção abaixo | aborta com erro tipado; timeout explícito, nunca o default | 🟢 Gemini · 🔴 Anthropic |
| **Argumento fora do Zod** | `invalid_args` com os campos nomeados, args crus preservados | erro de FERRAMENTA, nunca exceção | 🟢 |
| **Ferramenta inventada pelo modelo** | `unknown_tool` | idem | 🟢 |
| **Ferramenta do catálogo não oferecida ao papel** | `unknown_tool`, sem revelar o que existe | o modelo não escolhe a própria permissão (D102) | 🟢 |
| **Sem chave** | `unconfigured` no construtor — recusa a nascer | fail-closed | 🟢 |
| Chave na URL | vai no **header** | nunca em query string (vaza em log de URL) | 🟢 |

Provei que estas travas mordem: ver as **6 mutações** do gate de features —
duas delas (timeout removido, Zod desligado) atacam exatamente esta tabela e
mataram os testes correspondentes.

### ☠️ CORREÇÃO — a linha do Timeout estava errada, e escondia o defeito E1

**Escrita em 17/08, depois da reprovação do `evaluator`. Este é o erro deste
gate, e ele fica registrado em vez de ser reescrito por cima.**

A linha do Timeout saiu 🟢 para os dois adapters. **O teste que a sustentava
exercia só o Gemini** — e eu generalizei do que medi num para afirmar sobre os
dois. É literalmente a armadilha que o `AGENTS.md` documenta em "Não repetir":
**prova parcial não sustenta afirmação total**, e vale em dobro quando a
afirmação é a de um relatório de gate, que é lido como prova.

Pior: a própria linha "Método" deste relatório declara a bancada como *"fetch
injetado (Gemini) e SDK dublado (Anthropic)"* — a assimetria estava escrita no
cabeçalho e mesmo assim eu tratei um resultado como se fosse dos dois.

**O que estava escondido** (achado pelo `evaluator`, confirmado por leitura do
`.d.ts` de `@anthropic-ai/sdk@0.104.2` e por execução): em
`anthropic-assistant.ts`, `APIConnectionTimeoutError extends APIConnectionError
extends APIError`. O `instanceof Anthropic.APIError` da linha 235 captura o
timeout **antes** do ramo dedicado da linha 255, que portanto **nunca executa**.
Timeout da Anthropic saía como `assistant.unavailable`.

**Por que a mutação 4 não pegou**: ela removeu o `AbortSignal` do `fetch` do
**Gemini**. Nenhuma das 6 mutações deste gate tocou o caminho de erro da
Anthropic — e `anthropic-assistant.test.ts` tinha **zero** ocorrências da
palavra `timeout`. A suíte dava 18 passed com e sem a reordenação.

**A lição operacional, para o próximo gate de integração**: quando dois adapters
implementam o mesmo port, **cada linha da tabela de sabotagem precisa dizer em
QUAL adapter foi medida**, ou ser medida nos dois. Uma tabela com uma coluna só
convida exatamente este erro.

Registrado como **E1** na `avaliacao_do_evaluator` do sprint. Consertado no
ciclo de volta ao coder, com teste que assere o `reason` — não só a presença do
sinal — nos dois adapters.

## 2. 🔴 O caso alternativo que ninguém implementou

A SPEC lista, em `sprints[0].features[2].casos_alternativos`:

> *"E se o histórico estourar o limite de tokens: trunca pelas mensagens mais
> antigas, PRESERVANDO o prefixo congelado da D107 — é ele que o cache paga, e
> truncá-lo torra o desconto."*

**Não está implementado, e não tem teste.** Procurei: o que existe nos dois
adapters é `maxTokens`/`maxOutputTokens`, que é o teto de **saída** — outra
coisa. Não há truncamento de histórico de **entrada** em lugar nenhum.

**Por que passou batido**: este caso alternativo **não virou acceptance
criterion**. Os 17 criteria não o mencionam, e o `evaluator` cobra criteria.
Sem este gate, ele chegaria ao sprint 4 como surpresa.

**Por que não é 🔴 hoje**: nada no sprint 1 consegue produzir a condição — não
há laço, não há thread persistida, não há histórico acumulando. Quem monta o
histórico é o `lib/assistant/loop.ts`, do sprint 4. O lugar natural do
truncamento é lá, não no adapter.

**Ação**: fica **nomeado** para o sprint 4, não consertado aqui. Truncar no
adapter agora seria pôr a regra longe de quem tem o histórico.

## 3. Os dois achados abertos

### F1 🟡 — contexto estourado se disfarça de "provedor fora do ar"

**Sabotagem** (minha, com `fetch` injetado): 400 do Gemini com
`"The input token count (1048577) exceeds the maximum..."`.

**Observado**:

```
code    = assistant.unavailable
message = Gemini HTTP 400: {"error":{"code":400,"message":"The input token
          count (1048577) exceeds the maximum number of tokens allowed..."}}
```

**O problema não é o texto, é o CÓDIGO.** `unavailable` significa "o provedor
caiu, tente de novo". Mas este request **nunca** vai funcionar — ele é grande
demais, e será grande demais na segunda tentativa também.

**Por que importa agora e não depois**: a D128 promete uma feature de **queda
automática em runtime** ("tentar o segundo da fila quando o primeiro devolve 429
ou fica sem crédito"). Uma política de queda construída sobre `unavailable`
tentaria o **segundo provedor** com o mesmo payload impossível — duas chamadas
pagas falhando onde deveria haver um erro honesto. O código de erro de hoje é a
premissa da feature de amanhã.

**Conserto sugerido**: um código próprio (`context_too_long`) na taxonomia do
port, que a queda automática saiba **não** retentar. ⚠️ Isso mexe na taxonomia
de erro que a SPEC define — é decisão de SPEC, não de implementação.

✅ **Registrado como `P6`** em `decisoes_pendentes_do_dono` da
`SPEC-ASSISTENTE-IA`, por decisão do dono, com impacto `alto` e a recomendação
de decidir **antes** do sprint que construir a queda automática. Não consertado
aqui: a válvula de escape manda registrar em vez de improvisar sobre contrato.

### F2 ☠️ — o corpo do erro do provedor entra na mensagem, e ele pode conter a conversa

`gemini-assistant.ts` embute os primeiros 300 caracteres do corpo do erro na
mensagem do `AssistantError`:

```ts
const detail = await res.text().catch(() => "");
throw new AssistantError("unavailable", `Gemini HTTP ${res.status}: ${detail.slice(0, 300)}`);
```

**Sabotagem**: provedor devolve um 400 de schema que **ecoa o payload** — coisa
que a API do Google faz de verdade em `Invalid JSON payload received... at
contents[0].parts[0].text: "..."`.

**Observado**:

```
message = Gemini HTTP 400: {"error":{"code":400,"message":"Invalid JSON payload
          received. Unknown name \"x\" at contents[0].parts[0].text:
          \"a paciente Maria Silva, CPF 123.456.789-00, relatou\""}}

vazou nome de paciente? true
```

**Hoje não há vazamento**: o sprint 1 não tem logger, não chama Sentry e não tem
rota — a mensagem morre no `throw`. **É por isso que o gate é 🟡 e não 🔴.**

**A armadilha é o sprint 4**, que acrescenta a rota que captura estes erros, num
projeto onde o Sentry **já está ligado com scrubbing de PHI**. Scrubbing procura
padrão em campo conhecido; conteúdo de conversa aninhado dentro da string de
mensagem de um erro de infraestrutura é exatamente o formato que ele não espera.
E a invariante 5 é categórica: *"O corpo de conversa nunca vai para o Sentry,
nem para log de aplicação."*

### ✅ F2 — CONSERTADO neste sprint, por decisão do dono

**O que mudou** (dois arquivos, porque o padrão estava nos DOIS adapters — achar
só o do Gemini teria sido a armadilha da "lista como inventário"):

| Arquivo | Antes | Depois |
|---|---|---|
| `gemini-assistant.ts` | `` `Gemini HTTP ${status}: ${detail.slice(0,300)}` `` | `` `Gemini HTTP ${status}.` `` |
| `anthropic-assistant.ts` | `` `Anthropic HTTP ${status}: ${msg.slice(0,300)}` ``, **com `cause: error`** | `` `Anthropic HTTP ${status}.` ``, **sem `cause`** |

⚠️ **O `cause` foi a parte que quase passou batido.** Tirar o corpo da string e
manter o erro do provedor pendurado no `cause` reabriria a mesma porta por
dentro: **o Sentry serializa a cadeia de `cause`**. As outras construções dos
dois arquivos mantêm `cause` de propósito — ali ele é um erro **local** (timeout,
parse), sem corpo de provedor dentro.

**Teste de regressão** — um em cada adapter, com o corpo real que cada provedor
devolve, tag `@spec:AC-1.3.5`:

- **Sintoma reproduzido ANTES**: revertidos os dois consertos, os dois testes
  ficaram **vermelhos** (`2 failed | 34 passed`).
- **Passando DEPOIS**: conserto restaurado, `36 passed`.
- O teste da Anthropic assere também sobre `JSON.stringify(erro.cause)`.

**Remedição** (o conserto mexeu no código já medido, então o número velho não
vale):

| Medida | Antes do conserto | Depois |
|---|---|---|
| `@repo/core` | 648 passed / 50 | **650 passed / 50**, exit 0 |
| `@repo/contracts` | 497 passed / 23 | **497 passed / 23**, exit 0 |
| `check-types` | exit 0 | exit **0** (`core` e `contracts`) |
| `lint` | exit 0 | exit **0** (`core` e `contracts`) |

### ⚠️ Três sites do MESMO padrão que NÃO são deste sprint

A pergunta certa não era "onde está o vazamento que eu achei", e sim **"quem
mais produz este padrão?"** — que é um `grep`. São cinco no repositório; dois
eram meus e estão consertados. Os outros três são **pré-existentes e fora do
escopo deste sprint**, e um deles é **mais grave que o meu**:

| Arquivo | O que trafega | Gravidade relativa |
|---|---|---|
| `adapters/gemini-llm.ts:133` | ☠️ **o scribe** — ditado clínico | **maior que a minha**: é conteúdo de prontuário, está em produção |
| `adapters/deepseek-intent.ts:115` | resposta livre do paciente confirmando consulta | dado pessoal |
| `adapters/meta-whatsapp.ts:95` | corpo de mensagem, telefone, nome | dado pessoal |

Não toquei em nenhum: estão fora do escopo do sprint 1, e mexer no adapter do
scribe (que é o coração clínico, em produção) sem sprint próprio é exatamente o
tipo de improviso que a válvula de escape existe para impedir. **Reportados ao
dono para virarem bug ou sprint próprio.**

## 4. Passos 3 e 4 da skill — não se aplicam

Carga (passo 3) e stress de arquitetura (passo 4) não foram rodados: não há
endpoint, banco nem processo servindo requisição neste sprint. `buildAssistant()`
não tem chamador fora de teste. Medir p95 aqui produziria número com aparência
de prova. Entra no sprint 4.

## 5. Números, com o escopo colado

| Medida | Valor | Escopo |
|---|---|---|
| `vitest run` | 497 passed / 23 arquivos, exit 0 | `@repo/contracts` |
| `vitest run` | **650 passed / 50 arquivos**, exit 0 | `@repo/core` |
| mutações aplicadas e revertidas | **6**, todas mortas | ver gate de features |
| sabotagem própria além da suíte | **2**, ambas produziram achado | F1 e F2 |

> ⚠️ **Corrigido pelo `sincronizar-docs` em 17/08.** Esta tabela dizia **648** em
> `@repo/core` — o número de ANTES do conserto do F2, que a própria §3 deste
> relatório declara inválido ("o conserto mexeu no código já medido, então o
> número velho não vale"). Os dois testes de regressão do F2 são exatamente a
> diferença. Nenhum outro número foi tocado: relatório de gate é instantâneo de
> quem o rodou, e o que se conserta aqui é a **contradição interna**, não o
> veredito.

Árvore conferida por `md5` antes e depois; o arquivo de sabotagem descartável
(`GATE-sabotagem-descartavel.test.ts`) foi **apagado** ao fim — confirmado por
`ls`. Nenhum `.mutbkp` sobrou.
