# Prompt — Sprint 3 da `SPEC-ASSISTENTE-IA`

> **Conhecimento, voz e ferramentas de leitura.** Escrito em 21/08/2026, depois
> da leva de correção dos 🔴/🟡. Este sprint estava **bloqueado pela B389** —
> ela foi fechada em 20/08, junto com o lado Anthropic, e o bloqueio **acabou**.
>
> ⚠️ **Risco `alto` e três gates**, um deles `verificar-seguranca:full`. Não é
> exagero de processo: este sprint dá à IA acesso de LEITURA a dado de paciente e
> a dado financeiro, atrás de RBAC. É a primeira vez que o assistente lê o tenant.
>
> ⚠️ **Este arquivo é o insumo, não a verdade.** O escopo canônico é
> `docs/specs/SPEC-ASSISTENTE-IA.json`, `sprints[2]`. Onde os dois divergirem, a
> SPEC vence — e a divergência é bug de documento, para corrigir na hora.

---

## Cole isto na sessão de código

```
Implementar o sprint 3 da SPEC-ASSISTENTE-IA: "Conhecimento, voz e ferramentas
de leitura".

## Antes de qualquer coisa

1. Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0:
   modo, tipo, workflow). Modo sugerido: MODERADO — mas a régua de SEGURANÇA
   deste sprint roda no piso mais alto de qualquer jeito, porque há dado de
   paciente e dinheiro atrás de RBAC (está no `AGENTS.md`, seção Composição).
2. Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`. Sem isso, Write
   e Edit ficam BLOQUEADOS por hook — é de propósito.
   ⚠️ O marcador morre a cada `SessionStart`. Se uma escrita for barrada no
   meio do trabalho, rode `--abrir` de novo. NÃO é o hook quebrado.
3. Leia `docs/specs/SPEC-ASSISTENTE-IA.json`, `sprints[2]`, INTEIRO — as quatro
   features, os `acceptance_criteria` COM as tags `@spec:AC-3.x.y`, e os
   `casos_alternativos`. Eles não são enfeite: metade das travas deste sprint
   está descrita lá em prosa, e o `evaluator` vai cobrar cada `@spec:`.
4. ⚠️ **Acerte o marcador de sprint ANTES de chamar o `evaluator`.**
   `python .claude/sessao.py --status` aponta o sprint 13 da
   `SPEC-ADMIN-OPERACAO` — ele pega o primeiro `in_progress` que encontra e não
   sabe qual SPEC está viva. Sem acertar, o evaluator cobra os gates do sprint
   errado.

## O que este sprint entrega

Quatro features, e a ordem entre elas importa (a 3.2 depende do registry existir
antes de os executores serem escritos):

- **3.1 — Pacote de conhecimento + `buscar_ajuda`.** Fatias com `titulo`,
  `texto` e `href`; busca lexical; orçamento de 4.500 a 12.000 tokens (D107).
- **3.2 — Registry, filtro por papel e os 10 executores.** É o coração do
  sprint e o que puxa o `verificar-seguranca:full`.
- **3.3 — Envelope de contexto e registro de superfícies (D108).**
- **3.4 — A voz da Zyma IA (D125).** ⚠️ **É feature de COPY, não de código**: o
  texto passa pela skill `copywriting-persuasivo` ANTES de virar arquivo. O
  código é só a montagem do prompt.

Entregável, nas palavras da SPEC: "com o stub roteirado, cada uma das 10
ferramentas devolve dado real do tenant sob o RBAC de quem pergunta; um papel
SECRETARIA recebe um catálogo estritamente menor que um ADMIN,MEDICO; nenhuma
ferramenta devolve campo clínico; e o system prompt montado carrega a voz da
D125 com o registro certo por papel."

## As cinco coisas que mais custam se ignoradas neste sprint

1. ☠️ **GATE DUPLO DE RBAC, e o segundo NÃO é redundante (D102).** O registry
   filtra o catálogo por papel, E o executor chama `can()` de novo. Escreva o
   teste que chama o executor POR FORA do registry, de propósito: gate único é
   gate nenhum, e o modelo pode ser induzido a pedir uma ferramenta que não
   apareceu no catálogo dele.

2. ☠️ **Id de outro tenant devolve NÃO-ENCONTRADO, nunca "sem permissão".** A
   segunda resposta CONFIRMA que o registro existe — é IDOR com mensagem
   educada. Vale para os 10 executores.

3. ☠️ **Nenhuma ferramenta devolve campo clínico (D103).** Há teste estático de
   lista negra, e a mensagem de erro dele tem de NOMEAR o campo e a decisão —
   erro que só diz "falhou" faz o próximo remover o teste em vez de entender.
   ⚠️ E lembre da fronteira que o build já fiscaliza: `ProntuarioDraft` e
   `ProntuarioEntry` só se leem por `apps/web/lib/clinical-access.ts`.

4. 🔴 **O PREFIXO DO PROMPT É CONGELADO, byte a byte (D107).** Os quatro
   registros de cargo moram DENTRO do prefixo; o cargo chega pelo envelope de
   contexto. Montar o prompt para MEDICO e para SECRETARIA tem de produzir
   prefixos **idênticos** — "quase igual" é ZERO de cache, e o custo multiplica.
   O teste compara os dois byte a byte.

5. ☠️ **A lista `__publica` tem EXATAMENTE um item (`buscar_ajuda`), com teste
   de conjunto.** É a porta que a D118 deixou fechada: sem essa trava, a
   próxima ferramenta que nascer sem par `{resource, action}` entra por ali sem
   ninguém notar. E **nenhuma ferramenta de estoque** existe no catálogo (D118).

## O escopo que foi ACRESCENTADO no fechamento do sprint 2

⚠️ Está na SPEC como `escopo_acrescentado_no_fechamento_do_sprint_2`, e é
decisão do dono de 20/08 — **não é opcional**:

**O CONTADOR DE PERDAS.** Hoje nada conta a linha de consumo que se perdeu nem a
chamada de IA que aconteceu e não foi medida. Origem: achados F4 e F5 do gate
`testar-sistema:falhas` do sprint 2.

☠️ É o modo de falha mais caro deste desenho porque **não faz barulho**: se o
Gemini parar de mandar `usageMetadata` numa atualização de API, o custo medido
cai para perto de zero, nada quebra, nenhum alerta dispara, e o número que a
D110 promete como base factual vira ficção otimista. Medido no gate: resposta
200 sem `usageMetadata` e 200 com `usageMetadata` vazia produzem, as duas,
prontuário entregue e ZERO linha — corretamente, porque não houve contagem — e
ninguém conta as não medidas.

## A fiação ao sink — e a ordem, que é obrigatória

✅ **A B389 JÁ FOI CONSERTADA (20/08), nos dois provedores.** O pré-requisito que
a SPEC registra está CUMPRIDO: `gemini-assistant.ts` soma
`candidatesTokenCount + thoughtsTokenCount`, `AssistantUsage` ganhou
`thinkingTokens`, e o lado Anthropic ganhou a discriminação por
`output_tokens_details.thinking_tokens`. **Confira antes de ligar o sink** —
`packages/core/src/adapters/thinking-tokens.test.ts` tem os dois provedores lado
a lado — mas não refaça.

⚠️ **A razão de a ordem existir continua valendo e vale reler**: no scribe o
desvio é por CONSULTA; aqui o laço de tool-use erra por PASSO, e uma conversa de
N passos multiplica o mesmo desvio por N. E a série é **append-only** (D111, com
o muro de UPDATE/DELETE que a B385 levantou): linha gravada errada **não se
corrige depois**, só se explica.

## Regras da casa que este sprint pisa em cheio

- **A trava mora no PACOTE onde o comportamento mora.** Registry e executores
  vivem em `packages/core`; trava que só existir no `apps/web` deixa o pacote
  dono verde sob mutação.
- **A tag `@spec:` vale no título do `it(`, nunca no `describe(`.** Há script
  no `lint` da raiz que reprova (`check-spec-tags.mjs`), com quatro furos
  declarados no topo dele.
- **NUNCA embutir corpo de erro de provedor na mensagem NEM no `cause`.** O
  Sentry serializa a cadeia de `cause`. Modelo bom:
  `packages/core/src/adapters/gemini-llm.ts`.
- **Prova por MUTAÇÃO, não por asserção.** Depois de cada trava: aplique a
  mutação que reintroduz o defeito, confirme que o teste MORRE, reverta,
  confirme que não sobrou resíduo.
- **Rode as suítes EM SÉRIE**, nunca em paralelo contra o mesmo Neon.
- **Gate roda em árvore isolada** (`git worktree`) e o veredito diz contra qual
  COMMIT vale — regra nova no `AGENTS.md`, veio da B213.

## Baselines (medidas em 21/08/2026 — remeça, não copie)

`@repo/contracts` 525 · `@repo/core` 732 · `@repo/ui` 92 · `apps/web` 582 + 6
skipped · `@repo/db` 169 com `RUN_DB_TESTS=1` · `apps/admin` 1229.
`pnpm lint` 7/7 e `pnpm check-types` 8/8 na raiz.

⚠️ Se o `check-types` reprovar em `@repo/db#db:generate` com `EPERM`, é o dev
server segurando o engine do Prisma — pare o `next dev` e rode de novo. É
ambiental e já está registrado.

## Os três gates deste sprint

`testar-sistema:features` · `verificar-seguranca:full` · `testar-sistema:falhas`

⚠️ O `full` é por `api_endpoint` com dado pessoal (nome de paciente,
financeiro) mais fronteira de dado clínico. **Não se negocia por modo de
sessão** — está escrito no `gates_razao` da SPEC.

## Ao fechar

- Rode os três gates, cada um com relatório em `docs/gates/`.
- `sincronizar-docs` (gate universal) antes do `evaluator`.
- Bug novo entra em `docs/BUGS.md` com ID; regenere o rollup com
  `python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md`.
  ⚠️ `|` literal dentro de célula precisa de `\|` — sem isso o rollup lê um
  PEDAÇO do status e classifica errado (B400). O script agora avisa; leia o
  bloco "Linhas com colunas DESALINHADAS" do arquivo gerado.
- Achado que nasce e morre dentro do sprint **não** vira ID.
- Commits em português, conventional commits.

## Válvula de escape

Estourou 5 passos além do previsto, ou apareceu dependência que a SPEC não
menciona -> PARE e reporte. Prefixo de pergunta em aberto neste projeto: `P*`.
```

---

## O que este sprint NÃO faz

- **Não liga o streaming.** A rota que responde em tempo de conversa é o
  **sprint 4**, e é lá que a latência do banco entra no orçamento de resposta ao
  usuário — o gatilho (a) da faixa 🟡 no diagnóstico de arquitetura.
- **Não escreve nada.** As 10 ferramentas são de LEITURA. Ferramenta que
  escreve é decisão de produto que ainda não foi tomada.
- **Não faz estoque** (D118, decisão registrada).
- **Não mexe na B63** — o `Select` do design system segue aberto e precisa de
  navegador autenticado.

## A armadilha específica deste sprint

☠️ **O catálogo filtrado por papel dá uma falsa sensação de segurança.**

O filtro do registry é a primeira porta, e ele é visível: dá para olhar o
catálogo de uma SECRETARIA e ver que `resumo_financeiro` não está lá. Por isso é
tentador tratar o `can()` do executor como redundância defensiva e "simplificar"
depois — foi exatamente esse raciocínio que a D102 antecipou ao exigir os dois.

O modelo não é o único caminho até o executor. Uma ferramenta pode ser pedida
por um payload que não passou pelo catálogo daquele papel — e nesse caminho o
filtro do registry nunca rodou. **O teste que chama o executor por fora existe
para provar que a segunda porta é a que segura.** Se um dia ele for removido
"porque o registry já filtra", o sprint inteiro passa a depender de uma porta só.

⚠️ E a segunda metade da mesma armadilha: **`{ok:false, reason:'forbidden'}` só
vale se a resposta de "não existe" for DIFERENTE**. Um executor que devolvesse
`forbidden` para id de outro tenant estaria confirmando que o registro existe —
a recusa vira oráculo. A SPEC pede NÃO-ENCONTRADO nesse caso, e a diferença
entre as duas respostas é o bug que os dois testes juntos previnem.
