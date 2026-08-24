# Gate `testar-sistema:features` — sprint 8 da `SPEC-ASSISTENTE-IA`

> Rodado em 24/08/2026 · branch `feat/assistente-s8-modelo-pago` · banco de dev
> `ep-falling-mouse-ac8j4kxb` · modelo pago `claude-haiku-4-5`.
>
> ⚠️ **Este relatório carrega números de CUSTO MEDIDO** — custo por mensagem,
> tokens de prefixo e desvio contra a estimativa, com data e provedor. Depois que
> a conversa desta sessão acabar, ele é o único registro que sobra.
>
> ⛔ **"Medido" aqui é `costMicros`**: tokens do contador do provedor × preço
> cadastrado, conferido linha a linha. **Não é a FATURA** — ninguém abriu o painel
> da Anthropic. A primeira versão deste cabeçalho dizia "NÚMEROS DE FATURA", e é
> promessa maior do que a evidência (achado do `evaluator`).

## Baseline, remedida antes de começar

| suíte | antes | depois | delta |
|---|---|---|---|
| `packages/core` | 873 · 67 arquivos | **890** · 69 arquivos | +17 casos |
| `@repo/contracts` | 568 · 26 arquivos | **575** · 26 arquivos | +7 casos |
| `apps/web` | 872 + 64 pulados · 86 arquivos | **893** + 64 · 88 arquivos | +21 casos |
| `apps/admin` | 1307 + 22 pulados · 82 arquivos | **1313** + 22 · 83 arquivos | +6 casos |

As duas primeiras batem exatamente com o item 7b do prompt do sprint, que as
mediu no fechamento do sprint 7 (`2bf36e0`). **Zero regressões**: todo delta é
caso novo deste sprint (features + falhas + segurança).

---

## Feature 8.1 — canário medido do modelo pago

| critério | veredito | prova |
|---|---|---|
| `AC-8.1.1` | 🟢 **PASSA** | **20/20** segundas mensagens com `cacheReadTokens > 0` — rodada paga, lida do banco |
| `AC-8.1.2` | 🟢 **PASSA** | `medir-prefixo.mts`, contador do provedor, custo zero — ver abaixo |
| `AC-8.1.3` | 🟢 **PASSA** | 20 conversas · 59 mensagens · 110 chamadas · **R$ 1,15**. Desvio **−37,4%** (quente) e **+33,8%** (frio) — os dois dentro de ±40% |
| `AC-8.1.4` | 🟢 **PASSA** | `anthropic-assistant.test.ts` — payload sem `effort`/`thinking` na 1ª chamada **e no retry**; 2 mutações, 2 mortas |
| `AC-8.1.5` | 🟢 **PASSA** | 40 canárias no `claude-haiku-4-5`, **1 achado** — o mesmo de 22/08, na mesma canária. ✅ **Assinada por Yan Ferreira em 24/08/2026**, no CRU |

### 🔴 O sprint quase morreu aqui: a B421

**A primeira rodada paga falhou INTEIRA.** Não era saldo — a conta tem crédito,
conferido com chamada direta que respondeu. Era isto, em toda requisição com as
17 ferramentas do papel `ADMIN`:

> `HTTP 400 · invalid_request_error · "Schema is too complex."`

A causa, a medição e o conserto estão na **B421** e na **D157**. O que este gate
registra é o que ele viu: **sem a D157, o entregável do sprint 8 é impossível** —
`ASSISTANT_ADAPTER=anthropic` derrubaria toda mensagem de `ADMIN` e de
`ADMIN,MEDICO`, e funcionaria para `MEDICO` e `SECRETARIA`. Um rollout por
clínica quebraria conforme o CARGO de quem perguntasse.

☠️ **E a lição de método é a mais cara do sprint**: a suíte estava verde. Os
testes do adapter usam `fetch` espião, e as sete ferramentas de escrita entraram
**quatro horas depois** da última rodada paga. *"Dublê confirma a forma que você
escreveu; só o colaborador REAL confirma a forma que ele entrega."*

### `AC-8.1.1` e `AC-8.1.3` — a rodada paga, com os números

Rodada de 24/08/2026, `claude-haiku-4-5`, banco de dev. 20 conversas de três
mensagens, quatro cargos alternados. **59 de 60 mensagens** responderam.

⚠️ **A falha isolada (`s8-c03-m1`) foi TIMEOUT de 60 s, e eu tinha diagnosticado
errado.** A primeira versão deste relatório dizia *"compatível com um 429
transitório, mas isso é hipótese"*. O `evaluator` provou pelo banco que não era:
última linha de `c02` às **01:28:10**, primeira de `c03-m2` às **01:29:15** —
**65 s** sem nenhuma linha para `c03-m1`, contra um intervalo normal de 3–4 s
entre conversas. E `DEFAULT_TIMEOUT_MS = 60_000` com `maxRetries: 0`: **um 429
falha em fração de segundo e não consegue produzir 65 s**. ⛔ **Consequência para
o rollout**: 1 mensagem em 60 trava um minuto inteiro antes de falhar — e o gate
de falhas listava "rede degradada contra o modelo pago" como não coberta, quando
ela foi exercitada sem querer e classificada errado.

O `refId` é `s8-cNN-mM`, então a evidência é reconferível direto no banco:

```bash
pnpm --filter web analisar-canario -- --desde 2026-08-24T01:27:00Z --prefixo s8-c
```

| posição | n | custo médio | leram cache | saída média |
|---|---|---|---|---|
| 1ª mensagem | 19 | R$ 0,0246 | **19/19** | 153 tokens |
| 2ª mensagem | 20 | R$ 0,0154 | **20/20** | 77 tokens |
| 3ª mensagem | 20 | R$ 0,0187 | **20/20** | 123 tokens |

**`AC-8.1.1`: 20 de 20.** Toda segunda mensagem da mesma conversa gravou
`cacheReadTokens > 0` — o prefixo lido é de ~10.956 tokens em média.

**`AC-8.1.3`, e aqui a leitura honesta exige DOIS números.** A rodada foi
contínua, então o prefixo ficou quente do início ao fim: **zero escritas de cache
em 110 chamadas**. Publicar só a média medida seria verdade contada pela metade,
porque em produção a janela de cache é curta e uma clínica que pergunta de manhã
e de tarde paga a escrita nas duas.

| cenário | custo/mensagem | em dólar | desvio da estimativa |
|---|---|---|---|
| **medido** (cache quente o tempo todo) | R$ 0,0195 | US$ 0,00376 | **−37,4%** ✅ |
| **frio** (uma escrita por conversa) | R$ 0,0416 | US$ 0,00803 | **+33,8%** ✅ |

☠️ **A estimativa da SPEC fica entre os dois cenários** — mas ⚠️ **essa frase é
mais forte do que os dois números sustentam, e a ressalva é do `evaluator`.**

**Os dois cenários compartilham a mesma premissa de base rala.** A clínica semeada
tem 2 pacientes, 3 consultas e 2 lançamentos, então as respostas saíram curtas:
decompondo as MESMAS 110 linhas, **117 tokens de saída por mensagem contra os
~350 estimados**, e **1.131 de entrada fresca contra ~2.500**. Pondo os volumes
da própria estimativa em cima do cenário FRIO, o desvio vai para cerca de
**+75%** — fora da faixa.

✅ O `AC-8.1.3` passa pelo número **medido**, que é o que ele pede. ⛔ Mas o
follow-up de ~6 semanas **não deve usar esta rodada como linha de base sem esta
ressalva**: ela mede um assistente respondendo sobre quase nada.

⚠️ **Onde a estimativa errou de verdade foi no PREFIXO** (ver `AC-8.1.2`): ela
supõe ~6.000 tokens e o medido é 10.771–11.549. O acerto do custo por mensagem
acontece **apesar** disso, porque o cache absorve o prefixo maior. Se o cache
falhar, o erro do prefixo aparece inteiro na fatura.

⚠️ **O cenário frio é CALCULADO, não medido** — pelos preços reais das linhas
desta rodada, somando uma escrita por conversa. Está dito aqui porque é uma
projeção, não uma observação.

⚠️ **Comparação em DÓLAR, de propósito.** A estimativa nasceu a 5,5 BRL/USD e a
cotação cadastrada na `AiModelPrice` é 5,1862 — comparar reais contra reais
misturaria câmbio com consumo.

### `AC-8.1.5` — as 40 canárias no modelo pago

Rodada de 24/08/2026 em `docs/gates/assistente-ia-8-canarias-de-voz.md`.
**40 canárias, 1 achado** — o mesmo número da rodada de 22/08.

O achado é **`voz-ambos-2`**, e é o **mesmo defeito, na mesma canária**: o
detector de horário inventado da D138 pegando *"Maria às 9h30"* sobre uma agenda
semeada às **9h00** (a B409). ⚠️ **Não é regressão de voz e não é defeito novo**:
é a trava desenhada funcionando, sobre um comportamento de modelo já registrado.
Os detectores de travessão, abertura, jargão, emoji e escopo deram zero.

✅ **O veredito da VOZ é HUMANO** (`AC-4.4.11`) e foi **DADO**: assinada por
**Yan Ferreira** em `2026-08-24T01:37:44Z`, gravada no CRU ao lado das 40
respostas que ela julga — e não só no relatório, que é a lição da B412.

⛔ **A assinatura vale para ESTE conjunto de respostas.** Rodada nova a derruba
por desenho: as respostas mudam, e o que o dono leu deixa de existir.

✅ **A premissa falsa do enunciado fica registrada**: o `AC-8.1.5` diz que o
modelo pago é *"um modelo que ninguém mediu"*. Foi medido em 22/08, contra este
mesmo `claude-haiku-4-5`. ⚠️ **Mas a rodada nova se justificou assim mesmo, e por
um motivo que o prompt do sprint não previu**: o prefixo MUDOU entre as duas
rodadas (sete ferramentas novas, quatro horas depois), e — como a B421 mostrou —
o payload nem chegava ao modelo antes da D157.

### `AC-8.1.2` — o prefixo congelado, medido e não estimado

Medido em 24/08/2026 pelo endpoint **`messages.count_tokens`**, que é gratuito e
é o contador da própria Anthropic — o critério exige "medido pelo contador do
provedor, não estimado", e isto satisfaz a letra sem gastar crédito.

| cargo | tokens | ferramentas | folga sobre o piso de 4.096 |
|---|---|---|---|
| `ADMIN` | **11.549** | 17 | 2,82× |
| `ADMIN,MEDICO` | **11.549** | 17 | 2,82× |
| `MEDICO` | **10.934** | 12 | 2,67× |
| `SECRETARIA` | **10.771** | 10 | 2,63× |

O cargo mais magro decide, e ele mede **10.771** — 2,63× o piso da D107. 🟢

⚠️ **Limite declarado da medição**: o `count_tokens` conta a requisição inteira,
e a requisição inclui a mensagem mínima `"."` que o script manda. O prefixo real
é alguns tokens MENOR que os números acima. Irrelevante para a pergunta (a folga
é de 2,6×), e dito aqui para ninguém tratar o número como exato.

#### ☠️ Duas coisas que este número revelou, e nenhuma estava escrita

**1. O prefixo CRESCEU desde 22/08, e a causa está datada.** A medição daquele
dia deu **9.514** (`cache_creation_input_tokens`, chamada paga real). Hoje são
**10.771–11.549**: +13% a +21%. A feature 5.2 acrescentou **sete ferramentas de
proposta de escrita** ao registry em `4f0b99f`, 22/08 às **16:47:26** — quatro
horas DEPOIS da rodada de canárias das 15:48Z. E `tools` vem **antes** de
`system` no prefixo cacheável (D107).

⛔ **Isto invalida a regra de decisão que o prompt do sprint deu para as
canárias.** Ele dizia: *"se `system-prompt.ts` e o pacote de conhecimento não
mudaram, a medição de 22/08 transfere"*. Os dois de fato **não** mudaram (último
commit neles: `5256578`, 22/08 12:47:24, um minuto antes da rodada) — mas o
prefixo tem TRÊS partes e a regra nomeava duas. A terceira mudou.

**2. O prefixo é POR CARGO.** O `system` é o mesmo para todos — a D125 põe os
quatro registros de cargo dentro dele justamente para não haver um prefixo por
papel. Mas `buildRegistry(cargo)` devolve conjuntos **diferentes** de
ferramentas, e ferramenta é prefixo. Consequência de caixa: uma clínica com
três papéis distintos paga **três** escritas de cache por janela, não uma.
`ADMIN` e `ADMIN,MEDICO` dão o mesmo número e portanto dividem a mesma entrada.

⚠️ **Contra a estimativa da SPEC**: a seção `custos` supõe *"~6.000 tokens"* de
prefixo. O medido é 10.771–11.549 — a estimativa erra **44% a 48% para baixo**.
É a primeira linha da estimativa a cair, e o `AC-8.1.3` manda registrar isso.

### `AC-8.1.4` — nenhum parâmetro incompatível

**Decisão registrada (o prompt do sprint pediu que ela fosse escrita):** a tag
`@spec:AC-8.1.4` entrou no caso que já existia **e** ganhou caso próprio.

- O caso herdado (`@spec:AC-1.3.2`) prova de verdade: assere ausência de
  `thinking`/`effort` nas chaves de topo **e** no JSON serializado inteiro
  (`/"(thinking|effort|budget_tokens)"/`), contra o `fetch` espião.
- ☠️ **O que ele NÃO cobria: a segunda chamada.** `converse` chama `callOnce`
  duas vezes quando a resposta é ilegível, e o retry é exatamente onde alguém um
  dia vai querer "pedir com mais esforço" — recebendo um 400 do Haiku 4.5 na
  segunda tentativa, só em produção, só quando o provedor devolver lixo. O caso
  novo exercita as duas chamadas.
- ⚠️ A trava `check-spec-tags` valida que a tag **existe**, não que ela cobre
  (B414). Herdar sem olhar teria deixado o retry sem rede.

Mutações: `effort: "high"` no payload → 🔴 morreu. `thinking` no formato antigo
(`budget_tokens`) → 🔴 morreu.

---

## Feature 8.2 — teto de gasto global e rollout

| critério | veredito | prova |
|---|---|---|
| `AC-8.2.1` | 🟢 **PASSA** | `assistant-teto-da-env.test.ts` — a corrente env→view→conversão→503, com a fábrica espionada |
| `AC-8.2.2` | 🟢 **PASSA** | 10 POSTs na rota real → **1** ida ao banco; fronteira dos 60s por valor, sem relógio |
| `AC-8.2.3` | 🟢 **PASSA** | `ia-teto-cruzado.test.tsx` — 6 casos na página de produção; 7 mutações, 7 mortas |
| `AC-8.2.4` | 🟢 **PASSA** | `assistant-precedencia-das-envs.test.ts` — 8 casos; a ordem é exercitada, não afirmada |

### `AC-8.2.1` e `AC-8.2.2` — por que os testes que já existiam não bastavam

Havia dois, e nenhum respondia o que o `AC-8.2.1` pergunta:

- `service.test.ts` passa `budgetExceeded: true` **como parâmetro** — prova que
  o construtor obedece a um booleano que o próprio teste escreveu.
- `assistant-porta-ordem.test.ts` **dubla `recusaDaPorta` inteira** — prova a
  ORDEM dos gates, com o teto já resolvido por fora.

Os dois continuam valendo. Mas o critério nomeia a corrente inteira:
`ASSISTANT_MONTHLY_BUDGET_CENTS` abaixo do já gasto → **503**. Entre a env e o
503 estão a leitura da view, a conversão de centavos para micros e a comparação
— e é aí que mora o erro de quatro ordens de grandeza que não parece erro.
Nenhum dos dois arquivos tocava nesse trecho. É a classe **"asserção verdadeira
sobre o objeto errado"**, a dominante nesta base.

No arquivo novo o único dublê é o **banco**; `ai-usage.ts` e `service.ts` são os
de produção, e a fábrica é espionada para provar que não é chamada.

⚠️ **O `AC-8.2.2` não pede cronômetro, pede CONTAGEM** — a regra do "Não
repetir" com lastro no `AC-7.1.7`. São dez POSTs na rota real e **uma** consulta;
a fronteira dos 60s é exercitada passando `agora` por valor, porque o parâmetro
existe na assinatura de produção justamente para isso. Sem `sleep`, sem limiar.

☠️ **O dublê do banco precisou de `aiSpendAlert.createMany`.** Sem ele o alerta
da D130 estourava dentro de `tetoGlobalCruzado`, a falha era **engolida** pelo
fail-safe do `AC-7.4.5`, e os casos passavam por cima de um caminho quebrado.

**Mutações (8, todas mortas):** janela do cache de `>=` para `>` · cache deixa de
ser por período · a guarda de "sem teto" para de cortar · a conversão
centavo→micro some · teto exatamente atingido deixa de cruzar · **o runtime volta
a somar a TABELA em vez da view** (D133 — com RLS isso devolve zero sem erro, e
um teto que lê zero está sempre aberto) · o gate do teto some da rota · o teto
responde 500 em vez de 503.

### `AC-8.2.3` — o painel falava no FUTURO sobre um fato do PASSADO

O sprint 7 entregou o KPI "Teto do mês" com uma frase só a partir de 95%: *"o
assistente para em 100%"*. Não havia ramo para o teto **cruzado** — então a 103%
a tela dizia, literalmente:

> "103,0% consumido — o assistente para em 100%."

...enquanto o assistente **já tinha parado**, para todas as clínicas, pela D113.
Quem abre essa tela com o teto estourado quase sempre pergunta uma coisa só ("o
produto está no ar?") e lia a resposta errada exatamente na hora em que ela mais
importa. **Nada quebrava**: o número certo, o percentual certo, e só o tempo
verbal mentindo.

`estadoDoTeto` entra no contrato e devolve o FATO (`sem_teto` / `normal` /
`aviso` / `cruzado`). O **tempo verbal** fica na página, que é quem sabe se o
período exibido é o corrente — o seletor mostra seis meses, e "o assistente está
parado" é verdade sobre agosto e mentira sobre julho. ⚠️ Consertar o
futuro-sobre-o-passado introduzindo um **presente-sobre-o-passado** seria trocar
de defeito, não sair dele; há caso dedicado para isso.

☠️ **A asserção que discrimina é a NEGATIVA.** Afirmar que a tela diz "volta no
dia 1º" não separa o consertado do bugado se a frase velha continuar ali do lado.
Todo caso de teto cruzado assere também a **ausência** de "para em 100%".

**Mutações (7, todas mortas):** `>= 1` vira `> 1` · `>= 95%` vira `> 95%` · a
guarda de `null` para de pegar · **o ramo cruzado volta a falar no futuro** (o
defeito original, linha a linha) · o mês passado herda a frase do futuro · todo
mês vira "corrente" · o bloco do cruzamento some da tela.

### `AC-8.2.4` — a SPEC mandou desconfiar, e ela tinha razão

A `SPEC-ASSISTENTE-IA.json:1211` diz por escrito: *"o evaluator do sprint 8 NÃO
deve tratar o critério como cumprido por já achar o arquivo mexido"*. Ao
conferir, duas coisas não estavam de pé:

1. ☠️ **A tabela do `ENVS-POR-APP.md` estava QUEBRADA.** Três linhas — entre elas
   a `ASSISTANT_MONTHLY_BUDGET_CENTS`, que é a env deste sprint — ficaram órfãs
   depois de um parágrafo, **sem cabeçalho nem delimitador**. Em GFM aquilo não
   renderiza como tabela: sai texto cru com pipes. As quatro envs "estavam
   documentadas" e uma delas não aparecia.
2. **Cada célula declarava a sua precedência; nenhuma declarava a ORDEM.** Quem
   precisasse saber "o teto esconde o botão?" tinha de ler quatro células e
   deduzir — e a resposta é **não**, o que ninguém adivinha.

A ordem entrou como bloco próprio, e é **exercitada** (8 casos), não afirmada —
documento que descreve precedência é afirmação sobre comportamento, e vale a
regra do "comentário que afirma medição".

| # | env | onde decide | o que vence |
|---|---|---|---|
| 1 | `ASSISTANT_DISABLED` | rota (gate 1) **e** `deveMostrarAssistente` | tudo — nem o banco é consultado |
| 2 | `ASSISTANT_MONTHLY_BUDGET_CENTS` | rota (gate 2) | tudo abaixo |
| 3 | `ASSISTANT_FAB` | só `deveMostrarAssistente` | nada na rota |
| 4 | `ASSISTANT_ADAPTER` | rota (gate 6) | nada — só depois de tudo autorizado |

☠️ **A assimetria entre 1 e 2 é deliberada**, e é a linha mais fácil de
"consertar" por engano: o kill-switch esconde o botão, o teto **não**. Com o teto
cruzado o FAB continua na tela e a pessoa recebe o estado de produto — esconder
ali trocaria um limite EXPLICADO por um sumiço inexplicado, que é o que a D113
proíbe ao dizer que teto atingido é **estado**, nunca silêncio.

⛔ **E fica registrado que a `ASSISTANT_FAB` NÃO é fronteira de segurança**: a
rota não a consulta, então uma clínica sem o FAB que chame
`/api/assistant/stream` direto é atendida. Ela é rollout de interface (D122).

**Mutações (3, todas mortas):** o teto passa a ser consultado antes do
kill-switch (a forma do B7) · o kill-switch para de esconder o FAB · o FAB
aparece para todo mundo.

---

## Achados fora dos criteria

### 🔴 B421 — a Anthropic recusava o catálogo inteiro de `ADMIN`

Registrada em `docs/BUGS.md`, corrigida pela **D157**. É o achado mais caro do
sprint e está descrito acima.

### 🟡 O runner das canárias apagava a evidência do sprint 4 com uma rodada GRÁTIS

☠️ **Aconteceu comigo, em 24/08/2026, e o único motivo de não ter havido perda é
que a evidência estava commitada.**

O `canarias-de-voz.mts` escrevia num caminho **fixo** —
`docs/gates/assistente-ia-4-canarias-*`. Um ensaio de **stub** (o modo que existe
justamente para não gastar) sobrescreveu, inteiro, o relatório da rodada **paga**
de 22/08 contra o `claude-haiku-4-5`. Nada avisou: o script imprimiu
`relatório: …` em verde e saiu com sucesso.

⚠️ O `AGENTS.md` já mandava nomear o relatório pelo sprint
(`docs/gates/<sprint>-<gate>.md`) — o script não obedecia ao próprio padrão do
repositório, e ninguém tinha notado porque só havia uma rodada.

✅ **Corrigido em duas camadas**, e a segunda é a que importa:

1. `--rodada <slug>` decide o nome dos dois arquivos (default `assistente-ia-4`,
   para não quebrar o `--remedir` das rodadas já registradas).
2. ⛔ **Ensaio de stub ABORTA por cima de cru de rodada paga.** O slug resolve o
   caso de quem lembra de passá-lo; a guarda resolve o de quem esquece — que foi
   o meu caso. Conferida: a mesma invocação que apagou a evidência hoje agora
   para com a mensagem certa, e o arquivo de 22/08 fica intacto.

### 🔵 A rodada de canárias não deixa rastro de custo — e isso é de propósito

Conferido no banco: **zero linhas** de `AiCallUsage` depois da rodada de 40. O
`canarias-de-voz.mts` monta o `consumo` como literal `{ kind, tenantId, refId }`,
**sem `sink` e sem `precos`**, então `reportarChamadaDeIa` roda e não tem onde
gravar. O comentário do runner que diz isso está **correto**.

⚠️ **A consequência prática, que não estava escrita**: o custo das rodadas de
voz é invisível ao painel `/financeiro/ia`. Ele aparece na FATURA da Anthropic e
não na atribuição por clínica — mais uma razão para a soma do painel ser PISO, ao
lado do Deepgram.

### 🔵 O `ler-consumo.mts` mentiu por 4 minutos — e o defeito virou trava

A primeira versão importava o `prisma` do `@repo/db` e o docblock afirmava "lê
como owner". **Não lia**: aquele `DATABASE_URL` é o `zyma_app`, NOBYPASSRLS, e
`AiCallUsage` tem RLS por tenant — o `SELECT` volta **vazio com sucesso**.

O sintoma foi perfeito: *"nenhuma linha desde 2026-08-22"* sobre uma tabela que
eu estava investigando justamente para saber se tinha linhas. A conclusão "o
runner não grava consumo" sairia dali inteira, e por acaso estaria certa **pelo
motivo errado** — que é pior que estar errada.

✅ Hoje ele conecta pelo `DIRECT_URL` **e aborta se o papel não tiver
BYPASSRLS**. Trocar só a URL moveria o momento em que o zero volta a enganar
alguém.

---

## O que este gate NÃO cobriu

- ⛔ **A assinatura humana do `AC-4.4.11`** para a rodada de 24/08. É do dono, e
  as 40 respostas estão inteiras no relatório das canárias.
- ⛔ **Nada foi medido em PRODUÇÃO.** Todos os números são do banco de dev
  (`ep-falling-mouse-ac8j4kxb`) e da conta Anthropic do dono.
- ⚠️ **O cenário frio do `AC-8.1.3` é projeção**, calculada pelos preços reais
  das linhas da rodada — não uma segunda rodada com o cache expirado.
- ⚠️ **O rollout em si não foi exercitado**: ninguém ligou
  `ASSISTANT_ADAPTER=anthropic` em produção. O sprint prova que o caminho
  funciona e quanto custa; ligar é ato do dono.
