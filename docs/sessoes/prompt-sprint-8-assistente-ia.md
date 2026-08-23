# Prompt — Sprint 8 da `SPEC-ASSISTENTE-IA`

> Escrito em 23/08/2026, logo depois de o sprint 7 fechar `done` por aprovação do
> `evaluator` na **4ª rodada** (22 de 22 criteria). Cita arquivo e IDs; **não cola
> o JSON** — quem executa lê a fonte canônica
> (`docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 8).
>
> **Pré-requisito declarado**: sprints 5 e 7 `done`. ✅ Os dois estão.
>
> ☠️ **É O ÚLTIMO SPRINT DA SPEC, e o único que GASTA DINHEIRO DE VERDADE.**
> 2 features, 9 acceptance criteria, 3 gates. Pequeno em código e caro em
> chamada — a proporção é o contrário de todos os anteriores.
>
> 🔴 **O `bloqueado_por` da SPEC diz "crédito de IA na conta Anthropic". A seção 4
> deste prompt mostra, com medição, que essa frase está DESATUALIZADA** — houve
> chamada paga real ao `claude-haiku-4-5` em 22/08. Leia a 4.1 antes de tratar o
> sprint como travado.
>
> ⚠️ **Escrito para ser executado sem o autor por perto.** 🔴 **O dono perde
> acesso à ferramenta em 25/08/2026.** Se algo aqui divergir da SPEC, **a SPEC
> manda** — e reporte a divergência.

---

## Cole isto na sessão de código

```
Sprint 8 — Ligar o modelo pago · SPEC-ASSISTENTE-IA · Zyma

## 1. O ritual, que não é burocracia

Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0: modo,
tipo, workflow). Modo: MODERADO · Tipo: SaaS/produto próprio · Workflow: W2.
Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`.

⚠️ O marcador da sessão MORRE a cada `SessionStart`. Se uma escrita for barrada
no meio do trabalho, é isso — rode `--abrir` de novo. Aconteceu no sprint 6 e no
7, e uma vez ao escrever este prompt.

⚠️ `python .claude/sessao.py --status` aponta para o primeiro sprint
`in_progress` que encontra entre TODAS as SPECs — provavelmente não é este.

⚠️ **TRÊS gates**: `testar-sistema:features` · `testar-sistema:falhas` ·
`verificar-seguranca:full`. A razão está na SPEC: *"release com gasto real e
exposição a usuário"*.

⛔ **OS RELATÓRIOS SE CHAMAM `assistente-ia-8-*`, NUNCA `8-*`.** Os `8-*` sem
prefixo são de OUTRA spec, e escrever sem o prefixo apaga trabalho alheio.

## 2. Leia, nesta ordem

- `AGENTS.md`: **Estado atual** inteiro e o **"Não repetir"**, que ganhou uma
  regra no fechamento do sprint 7 — *"pergunta de ORDEM não se responde com
  relógio"*. ⚠️ Ela morde aqui de um jeito específico: este sprint tem duas
  perguntas que PARECEM pedir cronômetro (o cache de 60s do teto, a ordem entre
  kill-switch e teto) e nenhuma das duas pede.
- `docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 8 COMPLETO, e a seção `custos`
  inteira — ela é a HIPÓTESE que o `AC-8.1.3` manda confrontar com a fatura.
- As decisões: **D107** (o prefixo congelado e o piso de 4.096 tokens), **D113**
  (kill-switch e teto global), **D114** (Haiku 4.5 como alvo pago), **D128** (a
  fila de preferência), **D133** (o teto lê a VIEW, nunca a tabela), **D141** (o
  capítulo das canárias encerrado — e o que isso custou).
- `packages/core/src/adapters/anthropic-assistant.ts` INTEIRO. É o objeto do
  sprint e ele **já está construído**; o docblock de abertura já lista as três
  particularidades do Haiku 4.5 que o `AC-8.1.4` pede.
- `docs/gates/assistente-ia-4-canarias-de-voz.md` — a rodada de 22/08. ☠️ **Ela
  foi contra `claude-haiku-4-5`**, que é o modelo deste sprint. Ver 4.2 e 6.
- `apps/web/lib/ai-usage.ts` (a metade do teto) e
  `apps/admin/app/(admin)/financeiro/ia/page.tsx` (a metade do painel).

## 3. ☠️ O QUE JÁ EXISTE — e aqui é quase TUDO

Auditado por código e por CONSULTA AO BANCO em 23/08/2026, antes de o sprint
começar. **Este sprint é sobretudo MEDIÇÃO; o código quase todo já está no ar.**

| o que | onde | estado |
|---|---|---|
| `AnthropicAssistantAdapter` completo | `packages/core/src/adapters/anthropic-assistant.ts` (369 linhas) | ✅ tool-use, strict mode, `cache_control` no último bloco do system, `maxRetries:0`, timeout de 60s |
| sem `effort` e sem `thinking` no payload | idem, docblock linhas 22-28 | ✅ **e com teste**: `anthropic-assistant.test.ts:102` |
| os quatro contadores de token separados | `anthropic-assistant.test.ts:488` | ✅ `cacheWriteTokens` / `cacheReadTokens` mapeados de `cache_creation_input_tokens` e `cache_read_input_tokens` |
| `resolveAssistantChoice` (a fila da D128) | `packages/core/src/assistant/adapter-choice.ts` | ✅ com os testes do sprint 1 (`AC-1.2.3` a `AC-1.2.6`) |
| kill-switch + teto ANTES de instanciar | `apps/web/app/api/assistant/stream/route.ts:108-112` | ✅ `recusaDaPorta(periodo)` roda antes da sessão, e devolve 503 |
| teto cruzado NÃO instancia fábrica | `apps/web/lib/assistant/service.test.ts:76,86,122` | ✅ com spy, e a precedência do kill-switch sobre o teto também |
| cache de 60s da soma do mês | `apps/web/lib/ai-usage.ts:261` (`CACHE_DO_TETO_MS`) | ✅ existe, com `_resetCacheDoTeto()` para teste |
| sink gravando `AiCallUsage` do assistente | `apps/web/lib/ai-usage.ts:159` (`prismaUsageSink`) + `assistant/service.ts:9` | ✅ ligado desde o sprint 3 |
| preço do `claude-haiku-4-5` cadastrado | tabela `AiModelPrice`, banco de dev | ✅ **conferido por consulta**: entrada 5.186.200 · saída 25.931.000 · escrita de cache 6.482.750 · leitura 518.620 micros/MTok |
| painel `/financeiro/ia` com teto e percentual | `apps/admin/.../financeiro/ia/page.tsx:103,176` | ✅ mostra "Teto do mês" e o percentual consumido — ⚠️ mas ver 4.4 |
| as quatro envs documentadas | `docs/ENVS-POR-APP.md:120,121,129,132` | ✅ as quatro estão lá, com precedência escrita — ⚠️ mas ver 4.3 |

## 4. ☠️ O QUE O CÓDIGO E O BANCO DESMENTEM — leia ANTES de codar

São QUATRO itens. **Os dois primeiros mudam o tamanho do sprint**; os dois
últimos são trabalho que sobra.

⚠️ **Ressalva sobre este prompt, no espírito do que o do sprint 7 registrou**:
tudo abaixo com número foi MEDIDO em 23/08/2026, e o que não foi medido está
dito como não medido. **Não confie no resto sem reconferir.**

### 4.1 🔴 A CONTA ANTHROPIC PAGOU CHAMADA EM 22/08 — o `bloqueado_por` envelheceu

O `AGENTS.md` (tabela de dependências externas) diz *"IA (LLM) · Gemini com
chave gratuita; Anthropic **sem crédito**"*, e o `bloqueado_por` do sprint 8 diz
*"crédito de IA na conta Anthropic"*. **As duas frases são de antes de 22/08.**

☠️ **Medido no banco de dev em 23/08/2026** (`AiCallUsage`, `provider =
'anthropic'`) — três chamadas REAIS ao `claude-haiku-4-5`, em 22/08 entre
14:01:49 e 14:02:14:

| hora | entrada | saída | escrita de cache | leitura de cache | custo (micros) |
|---|---|---|---|---|---|
| 14:01:49 | 415 | 104 | **9.514** | 0 | 66.526 |
| 14:01:50 | 557 | 13 | 0 | **9.514** | 8.160 |
| 14:02:14 | 413 | 22 | 0 | **9.514** | 7.647 |

E o gate `assistente-ia-4-canarias-de-voz.md` registra **40 canárias contra
`anthropic` / `claude-haiku-4-5`** às 15:48Z do mesmo dia, mais 2 retomadas às
16:26Z — ordem de 80 chamadas pagas.

⛔ **O que isto NÃO prova**: que ainda HÁ crédito hoje. Saldo não mora no
repositório. ✅ **O que prova**: que a chave existe, funciona, e que o caminho
pago já rodou ponta a ponta. **Confirme o saldo com o dono antes de queimar as
20 conversas do `AC-8.1.3`** — e se ele não estiver disponível, uma chamada de
uma mensagem custa ~R$ 0,07 e responde à pergunta.

### 4.2 ☠️ METADE DO `AC-8.1.1` E O `AC-8.1.2` INTEIRO JÁ ESTÃO MEDIDOS

Da tabela acima, sem gastar mais nada:

- **`AC-8.1.2` — prefixo congelado > 4.096 tokens medidos pelo CONTADOR DO
  PROVEDOR.** ✅ `cache_creation_input_tokens` = **9.514**. Não é estimativa: é o
  número que a Anthropic cobrou. Folga de **2,3×** sobre o piso da D107.
  ⚠️ **A seção `custos` da SPEC estimou ~6.000 — errou 59% para baixo.** Registre
  isso: o `AC-8.1.3` manda confrontar a estimativa com a fatura, e esta é a
  primeira linha da estimativa a cair.
- **`AC-8.1.1` — leitura de cache na SEGUNDA mensagem da mesma conversa.** ✅ A
  linha das 14:01:50 tem o MESMO `refId` da anterior e `cacheReadTokens = 9.514`,
  um segundo depois. É exatamente a forma que o critério pede.
  ⚠️ **E há um bônus que o critério não previu**: a terceira linha é de OUTRA
  conversa, 24s depois, e **também leu 9.514** — o prefixo congelado sobrevive
  entre conversas dentro da janela de cache. Isso é dinheiro, e não está escrito
  em lugar nenhum.

⛔ **Por que isto NÃO fecha os dois criteria**: são 3 chamadas de bancada, não a
rodada de canário que o sprint pede, e foram no banco de DEV. ✅ **Mas muda o que
você faz primeiro**: o mecanismo já é conhecido e funciona — se a rodada nova der
`cacheReadTokens = 0`, **é regressão introduzida entre 22/08 e hoje**, não
mistério. Procure o invalidador no que os sprints 5, 6 e 7 mexeram no
`system-prompt.ts` e no pacote de conhecimento.

☠️ **A ARITMÉTICA DO CUSTO FOI CONFERIDA E BATE EXATAMENTE.** Refazendo as três
linhas com os preços cadastrados: 66.526 · 8.160 · 7.647 micros — **os três
idênticos ao `costMicros` gravado**. O pipeline da D110 está certo ponta a ponta
contra os contadores do provedor. ⚠️ Não repita esta conta como se fosse do
sprint; ela é a linha de base que você herda.

**Duas leituras que caem daí e vão para o relatório:**

1. **93% do custo da primeira mensagem é a ESCRITA do cache** (9.514 × 6.482.750
   micros/MTok = 61.678 dos 66.526). A primeira mensagem custa **8,2×** a
   segunda. ⛔ Consequência de produto: conversa de UMA mensagem é o pior caso
   econômico do assistente, e o desenho da interface influencia a conta.
2. **Contra a estimativa da SPEC** (a 5,1862 BRL/USD, que é a cotação
   cadastrada): 1ª mensagem **+16%**, seguintes **−63%**, média das três
   **−12%**. ⚠️ **Não conclua nada disto**: as três são pokes de bancada com 13 e
   22 tokens de saída, e a estimativa supunha 350. A média cair dentro de ±40%
   com amostra errada é coincidência, não confirmação.

### 4.3 ⚠️ O `AC-8.2.4` PARECE FEITO E A PRÓPRIA SPEC MANDA DESCONFIAR

As quatro envs **estão** em `docs/ENVS-POR-APP.md` (linhas 120, 121, 129, 132),
com precedência escrita e com o teste dos dois sentidos citado
(`assistant-exposicao-e-geometria.test.ts`, `ASSISTANT_DISABLED` vence
`ASSISTANT_FAB`).

☠️ **E a SPEC previu que você acharia isso** — `SPEC-ASSISTENTE-IA.json:1211`:

> *"O critério **AC-8.2.4** foi **parcialmente antecipado** [no sprint 1] (...) O
> evaluator do sprint 8 **não** deve tratar o critério como cumprido por já achar
> o arquivo mexido."*

⛔ **O que sobra de verdade**: a nota do sprint 1 dizia que `ASSISTANT_FAB` e
`ASSISTANT_MONTHLY_BUDGET_CENTS` estavam **sem consumidor**. Hoje têm. Confira se
o texto delas descreve o consumidor REAL, e se a ordem de precedência declarada
bate com a ordem que a rota executa (`stream/route.ts:108`). ⚠️ **Documento que
descreve precedência é afirmação sobre comportamento** — vale a regra do
"comentário que afirma medição": ou você exercita a ordem, ou diz que não a
exercitou.

### 4.4 🟡 O PAINEL MOSTRA O PERCENTUAL, MAS NÃO TEM ESTADO DE "CRUZADO"

O `AC-8.2.3` pede *"o painel mostra o CRUZAMENTO do teto na aba de IA"*. O que o
sprint 7 entregou (`financeiro/ia/page.tsx:176-193`): o KPI "Teto do mês", o
percentual consumido, e a partir de 95% a frase *"o assistente para em 100%"*.

☠️ **Com o teto cruzado, essa frase fica no FUTURO sobre um fato do PASSADO**:
a 103% o painel diz *"103% consumido — o assistente para em 100%"*, enquanto o
assistente **já parou**. Quem lê o painel para saber se o produto está no ar lê a
frase errada exatamente na hora em que ela mais importa.

✅ É trabalho pequeno e é deste sprint. ⚠️ **E o texto tem de ser de PRODUTO, não
de erro** — a D113 diz que teto atingido é estado, com a frase *"o assistente
volta no dia 1º"*, nunca um 500 nem silêncio.

## 5. ☠️ A ARMADILHA Nº 1: DUAS SOMAS DO MESMO DINHEIRO, POR CAMINHOS DIFERENTES

Depois do sprint 7 existem **dois caminhos até "quanto a Zyma gastou de IA"**, e
os dois estão certos:

- **O RUNTIME (o teto, D133)** lê a view `ai_monthly_spend`. ⛔ **NUNCA a tabela.**
  `AiCallUsage` tem RLS por tenant e o `zyma_app` é NOBYPASSRLS: somar por ali
  devolve **ZERO sem erro nenhum** — e um teto que lê zero está **sempre aberto**.
  Medido em 21/08: pela tabela o `zyma_app` via 0 linhas; pela view, os mesmos
  1994 micros que o owner via.
- **O PAINEL (D153)** faz `groupBy` direto na tabela, porque `zyma_admin` tem
  BYPASSRLS e a view não tem `kind`, nem `model`, nem `tenantId`.

⛔ **NÃO unifique os dois por parecerem redundantes.** São o mesmo número por
papéis diferentes, e a "limpeza" que trocar um pelo outro reabre o modo de falha
mais caro desta SPEC: o gate de gasto silenciosamente sempre aberto.
⚠️ Se você mexer em qualquer um dos dois caminhos, prove o do RUNTIME com o papel
`zyma_app` — teste que passa como owner não diz nada sobre produção.

## 6. As duas features, e onde cada uma dói

**8.1 — canário medido do modelo pago** (5 criteria). O grosso do sprint.
⚠️ **O `AC-8.1.3` é o único que exige gastar de verdade**: 20 conversas de
roteiro conhecido, custo médio por mensagem dentro de ±40% da estimativa. ☠️ **E
o critério NÃO manda o código estar certo — manda dizer o que a CONTA errou.** A
estimativa é hipótese; o medido é fato. Um relatório que "explica" o desvio
culpando o código está lendo o critério ao contrário.

☠️ **O `AC-8.1.5` (as 40 canárias no modelo pago) tem uma premissa FALSA no
próprio texto.** Ele diz: *"aqui o objeto é OUTRO — um modelo que ninguém
mediu"*. **Foi medido.** A rodada de 22/08 (`assistente-ia-4-canarias-de-voz.md`)
é contra `anthropic` / `claude-haiku-4-5`, 40 canárias, **1 achado** — e o achado
é o detector de horário inventado (D138) trabalhando, não voz.
✅ **Quem está certo é a D141(d)**: o que NUNCA foi medido é o **Gemini**, que é a
CABEÇA da cadeia em produção. ⛔ **Não gaste as 40 canárias no Haiku de novo sem
o dono mandar** — leve a ele esta contradição e a pergunta real, que é outra:
*"o prefixo mudou entre 22/08 e agora?"*. Se `system-prompt.ts` e o pacote de
conhecimento não mudaram, a medição de 22/08 transfere e o gasto não compra
informação nova. **Se mudaram, não transfere nada** — e aí a rodada se justifica.
⚠️ Rodada nova derruba a assinatura do `AC-4.4.11` por desenho, e a D141 manda
semear um `member`/`user` antes (B413). Não faça isso por conta.

**8.2 — teto global e rollout** (4 criteria). Três dos quatro já têm código
(ver a tabela da seção 3); o que falta é PROVA e o estado de cruzado da 4.4.
⚠️ **O `AC-8.2.2` (cache de 60s, 10 requisições e UMA ida ao banco) é a segunda
pergunta deste sprint que parece pedir relógio e não pede**: conte as idas com
spy no cliente, não meça duração. A regra nova do "Não repetir" é literalmente
sobre isto.

## 7. Evidência antes de afirmar — a régua desta casa

- **Trava se prova por MUTAÇÃO.** Quebre de propósito, veja vermelho, reverta no
  `finally`. ☠️ **E não confie na SUA lista**: no sprint 6 as dez mutações
  escolhidas à mão passaram TODAS, e os achados vieram do sensor mecânico e do
  `evaluator`. Rode `scripts/discriminacao.py --sujo`.
- ☠️ **PERGUNTA DE ORDEM NÃO SE RESPONDE COM RELÓGIO** (regra nova do sprint 7,
  dois modos de falha de lastro: limiar em cima do valor mutado, que LIBERA a
  mutação; e medição entre pools, que REPROVA código correto). Se precisar provar
  que A roda antes de B, **pare B** — no sprint 7 foi `LOCK TABLE`; aqui, spy e
  contagem.
- ☠️ **ASSERÇÃO VERDADEIRA SOBRE O OBJETO ERRADO** — a classe de erro dominante
  nesta base. Pergunte de cada caso: ele exercita a INSTÂNCIA que o critério
  nomeia, ou uma que eu construí?
- ☠️ **COMENTÁRIO QUE AFIRMA UMA MEDIÇÃO É TRATADO COMO PROVA** (4 IDs de
  lastro). Escreva o número medido, ou escreva que não mediu. ⚠️ **Neste sprint
  isso vale em dobro**, porque metade do trabalho É medição e o relatório do gate
  é o produto.
- ⚠️ **`check-spec-tags` valida TAG existente, não COBERTURA** (B414). ☠️ E aqui
  há um caso concreto: o payload sem `effort`/`thinking` do `AC-8.1.4` já tem
  teste, **tagueado `@spec:AC-1.3.2`**. Decida se a tag do 8.1.4 entra ali ou se
  o critério pede caso próprio — e escreva a decisão no relatório.
- ⚠️ **`pnpm lint` da raiz ≠ `turbo run lint`**: quatro travas rodam ANTES,
  encadeadas por `&&`. **Leia o COMEÇO da saída.**
- 🟡 **A B418 vai morder você**: `await import("@repo/core/adapters")` custa
  **5.017 a 9.382 ms** sob contenção, contra o teto padrão de 5s do vitest — e
  **também fora do turbo**. Este sprint mexe em adapters. Um vermelho ali não é
  regressão, é tempo; dê teto próprio ao caso.

## 7b. Baselines — remeça, não copie

Ao fim do sprint 7, em `dev` (`2bf36e0`, **empurrado** para o origin):
`apps/admin` **1307 + 22 pulados** · `apps/web` **872 + 64 pulados** (sem banco)
· `pnpm lint` da raiz **7/7** · `pnpm check-types` **8/8**.

⚠️ **Você vai mexer sobretudo em `packages/core` e `apps/web`** — meça a baseline
dos dois antes de começar.

## 8. Limites que não se negociam

- ⛔ **NENHUMA CHAMADA PAGA SEM O DONO SABER O CUSTO ANTES.** Diga quantas
  chamadas, a que preço, e espere. ☠️ Este é o único sprint da SPEC em que um
  erro de laço custa dinheiro em vez de tempo.
- ⛔ **O teto (D113) tem precedência sobre TUDO, e a D128 nomeia a confusão a
  evitar**: "o provedor caiu" DEVE trocar de adapter; "o teto foi cruzado" DEVE
  parar tudo. Os dois na mesma vala furam a única rede do caixa.
- ⛔ **A queda automática em runtime NÃO entra aqui** (D128). É feature própria,
  com sprint próprio. Se você se pegar escrevendo retry entre provedores, parou
  de fazer o sprint 8.
- ⛔ **Nunca embutir o corpo do erro do provedor na mensagem NEM no `cause`**
  (invariante 5, e o `check-provider-error-body` roda no lint). ⚠️ **O
  `ehContextoEstourado` é a exceção JÁ DESENHADA**: ele LÊ o corpo e devolve
  booleano; o texto morre no escopo. Inspecionar é permitido, propagar não.
- ⛔ **O `progress` só se move pelo `evaluator`.**
- ⛔ **Nada de `migrate:prod`.** É do dono. ✅ E este sprint não deveria precisar
  de migration nenhuma.
- ⛔ **Não empurre nada sem autorização explícita do dono.**
- ⛔ **`git add` é por CAMINHO — nunca `-A`, nunca `.`** Neste checkout convive
  trabalho de outra sessão (os dois arquivos da `SPEC-ICP-CERTILLION`).

## 9. Antes de marcar `review`

- **Os TRÊS gates** rodados, com relatório em `docs/gates/assistente-ia-8-*`.
- `gates_executados` na forma canônica: `resultado` / `evidencia` /
  `achados_abertos`. É `achados_abertos` que o `evaluator` consome.
- **Cada critério com PASS/FAIL e a prova citada por `arquivo:linha`.**
- ⚠️ **O relatório do `:features` deste sprint carrega NÚMEROS DE FATURA.** Custo
  por mensagem, tokens de prefixo, desvio contra a estimativa — com a data e o
  provedor. É o único registro que sobra depois de a conversa acabar.
- Rode o gate `sincronizar-docs` e depois chame o `evaluator`.
- ⚠️ **Ao briefar o `evaluator`, mande-o desconfiar de você, e liste onde.** No
  sprint 7 ele reprovou duas rodadas com cinco bloqueios, todos reais, e todos da
  mesma família: suíte verde sobre comportamento não provado.
- ☠️ **E se este sprint fechar, a SPEC inteira fecha.** É o último. O
  `sincronizar-docs` aqui não é rotina de fim de sprint: é o estado em que a SPEC
  fica para quem vier depois de 25/08.

## 10. O entregável

> `ASSISTANT_ADAPTER=anthropic` em produção para um conjunto pequeno de clínicas;
> a aba de IA mostra o custo REAL por mensagem; a leitura de cache é comprovada;
> e o teto de gasto derruba o assistente sozinho quando cruzado.
```

---

## O que o dono precisa saber antes de soltar isto

- 🔴 **A ÚNICA COISA QUE ESTE SPRINT PRECISA DE VOCÊ É O SALDO DA ANTHROPIC.** O
  `bloqueado_por` diz "sem crédito", mas houve chamada paga real ao
  `claude-haiku-4-5` em 22/08 — três medidas por mim no banco de dev e ~80 na
  rodada de canárias. **Confirme se ainda há saldo**, ou autorize uma chamada de
  teste (~R$ 0,07) para descobrir.
- ✅ **O sprint é MUITO menor do que a SPEC sugere.** Auditei o código em 23/08:
  o adapter está pronto, o teto está pronto e testado, o cache de 60s existe, o
  sink grava, o preço do Haiku está cadastrado, as quatro envs estão
  documentadas. **O que falta é medir e provar** — mais um estado de "teto
  cruzado" no painel, que é pequeno.
- ☠️ **Duas coisas já estão MEDIDAS e os números estão no prompt**: o prefixo
  congelado tem **9.514 tokens** (2,3× o piso exigido, e 59% acima do que a SPEC
  estimou), e a leitura de cache **acontece** — inclusive entre conversas
  diferentes, o que nem estava previsto. A aritmética do custo bate exatamente
  com o que a Anthropic cobrou, nas três linhas.
- 🙋 **UMA DECISÃO É SUA, e é sobre dinheiro**: o `AC-8.1.5` manda rodar as 40
  canárias no modelo pago, e o texto dele diz que é *"um modelo que ninguém
  mediu"* — **isso está errado**, foi medido em 22/08, contra este mesmo modelo,
  com 1 achado. A pergunta que sobra não é "medir de novo?", é **"o prefixo mudou
  desde então?"**. Se os sprints 5-7 não mexeram no `system-prompt.ts` nem no
  pacote de conhecimento, a rodada não compra informação e custa. ⚠️ **A D141
  também registra que a voz NUNCA foi medida no Gemini**, que é quem atende
  primeiro em produção — se for para gastar canária, talvez seja lá.
- 🟡 **Um achado meu, pequeno e real**: o painel do sprint 7 mostra o percentual
  do teto, mas com o teto cruzado ele diz *"o assistente para em 100%"* — futuro,
  sobre uma coisa que já aconteceu. Está no prompt como trabalho do 8.2.
- **Nada aqui destrava o go-live.** A `P13` continua sendo o bloqueio, e ela é
  jurídica.
