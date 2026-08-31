# Prompt — Sprint 3 da `SPEC-ASSISTENTE-IA`

> Escrito em 20/08/2026, logo depois de o sprint 2 fechar `done` por aprovação
> do `evaluator`. Cita arquivo e IDs; **não cola o JSON** — quem executa lê a
> fonte canônica (`docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 3).
>
> **Pré-requisito**: sprint 1 e 2 `done`. Sprint 3 é **risco ALTO** e tem
> **4 features com ~21 acceptance criteria** — é o maior da SPEC até aqui.
>
> ⚠️ Escrito para ser executado **sem o autor por perto**. Se algo aqui
> divergir da SPEC, **a SPEC manda** — e reporte a divergência.
>
> ✅ **ATUALIZADO EM 21/08/2026**, depois da leva de correção dos 🔴/🟡. Mudou o
> que a seção 3 manda fazer (a **B389 já foi corrigida**, junto com a B399), as
> baselines, e três regras de processo novas. O corpo do prompt é o original de
> 20/08 — as atualizações estão marcadas onde tocam.

---

## Cole isto na sessão de código

```
Sprint 3 — Conhecimento, voz e ferramentas de leitura · SPEC-ASSISTENTE-IA · Zyma

## 1. O ritual, que não é burocracia

Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0: modo,
tipo, workflow). Modo: MODERADO · Tipo: SaaS/produto próprio · Workflow: W2.
Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`.

⚠️ O marcador da sessão MORRE a cada `SessionStart` (reinício de processo o
apaga). Se uma escrita for barrada no meio do trabalho, é isso — rode `--abrir`
de novo. Isso derrubou QUATRO rodadas de agente no sprint 2.

⚠️ `python .claude/sessao.py --status` aponta para o primeiro sprint
`in_progress` que encontra entre TODAS as SPECs — provavelmente não é este.
Ignore o que ele diz e confie neste prompt.

⚠️ `verificar-seguranca` sobe para **FULL** neste sprint, independentemente do
modo. O `gates_razao` da SPEC diz por quê: *"api_endpoint com dado pessoal
(nome de paciente, financeiro) + fronteira de dado clínico"*. Modo de sessão
não rebaixa piso de segurança.

## 2. Leia, nesta ordem

- `AGENTS.md`: a seção **Estado atual** inteira (ela foi escrita para quem
  chega sem o dono), as **Invariantes clínicas e legais**, e o **"Não repetir"**
  — que ganhou três regras permanentes em 20/08.
- `docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 3 COMPLETO: 4 features,
  ~21 criteria taggeados `@spec:AC-3.*`, mais os campos
  `escopo_acrescentado_no_fechamento_do_sprint_2` e
  `pre_requisito_da_fiacao_do_assistente_ao_sink` — os dois são escopo REAL
  deste sprint, decididos depois de a SPEC ser escrita.
- As decisões citadas pelos criteria: **D101**, **D102**, **D107**, **D108**,
  **D118**, **D124**, **D125**, **D127**. Leia-as; os criteria são a régua, as
  decisões são o porquê.
- `docs/gates/assistente-ia-2-*.md` — os três relatórios do sprint 2. Não para
  repetir o trabalho, mas porque os achados deles são o mapa de onde este
  desenho já mordeu.

## 3. ✅ A ORDEM OBRIGATÓRIA — e o primeiro passo JÁ FOI DADO (21/08)

**A B389 precedia tudo, e ela está FECHADA. Confira, não refaça.**

> ⚠️ **Esta seção mandava consertar a B389 antes de qualquer coisa. Ela foi
> corrigida em 20/08, na leva dos 🔴/🟡** — junto com a B399, que tirou o default
> morto. O que sobra aqui é a CONFERÊNCIA e a razão, que continua valendo para
> quem for mexer na medição.

O que já está no código, e o que conferir antes de ligar o sink:

- `gemini-assistant.ts` — `medidaDoAssistenteGemini` soma
  `candidatesTokenCount + thoughtsTokenCount` e devolve `thinkingTokens`. A
  procedência da forma está no arquivo, **medida e datada**, porque não há SDK
  do Gemini neste projeto e foi forma declarada de memória que criou a B388.
- `anthropic-assistant.ts` — o custo já estava certo (`output_tokens` é
  inclusivo e autoritativo); entrou só a **discriminação**
  (`output_tokens_details.thinking_tokens`), conferida contra o `.d.ts`
  **instalado**.
- `AssistantUsage` (`packages/contracts/src/assistant.ts`) ganhou
  `thinkingTokens`. ⚠️ **É OUTRO tipo**, não o `TokensDaChamada` da B388 — foi o
  passo que passava batido em quem olhasse só o adapter.
- Travas em `packages/core/src/adapters/thinking-tokens.test.ts`, com os dois
  provedores **lado a lado** de propósito: separados, cada metade lida sozinha
  parece capricho e a "limpeza" que uniformiza passa verde nos dois.

☠️ **A razão da ordem continua valendo, e vale reler antes de ligar o sink**: no
scribe o desvio é por CONSULTA; aqui o laço de tool-use erra **por passo**, e
uma conversa de N passos multiplica o mesmo desvio por N. E a série é
**append-only** (D111, mais o muro de UPDATE/DELETE da B385): linha gravada
errada **não se corrige depois**, só se explica.

⚠️ **A polaridade entre provedores é INVERTIDA e está escrita nos dois
arquivos** — Gemini exclui o raciocínio da saída, Anthropic o inclui. Quem
"uniformizar" os dois reabre a perda num lado ou cria contagem dupla no outro.

⛔ **E uma mudança de comportamento que veio junto**: `ASSISTANT_GEMINI_MODEL`
virou **obrigatória** (B399). Sem ela o Gemini deixa de ser `usable` e **nem
entra na fila** (D128) — a recusa continua sendo estado de PRODUTO, porque
`buildAssistant` promete que nada ali lança. Se o assistente não subir em dev, é
essa env.

## 4. As quatro features

### 3.1 — Pacote de conhecimento + `buscar_ajuda` (`ia_agent`)

O pacote mede entre **4.500 e 12.000 tokens** (D107) — piso por causa do cache,
teto por causa do custo, e o teste de tamanho tem que EXPLICAR isso no texto do
erro. Toda fatia tem `titulo`, `texto` e `href`, e todo `href` bate com rota
existente em `apps/web/app/(app)`.

☠️ **O critério que define se o assistente mente**: consulta sem correspondência
devolve **lista VAZIA** — nunca a fatia mais próxima com score baixo. É assim
que um assistente passa a inventar com confiança.

### 3.2 — Registry, filtro por papel e os 10 executores (`auth`)

O maior e o mais perigoso. Oito criteria, e vários são **testes estáticos** —
que é o formato certo, porque provam propriedade do código, não um caminho.

- `buildRegistry('SECRETARIA')` NÃO contém `resumo_financeiro`,
  `contas_a_vencer`, `estado_do_plano` nem `pendencias_de_revisao`;
  `buildRegistry('ADMIN,MEDICO')` contém as 10.
- A lista `__publica` tem **exatamente um** item (`buscar_ajuda`) — teste de
  conjunto. É a trava da D118: sem ela, a próxima ferramenta sem par de
  permissão entra por ali.
- Executor chamado com papel sem permissão devolve `{ok:false,
  reason:'forbidden'}` **mesmo recebendo a ferramenta no payload** (D102) — o
  teste chama o executor DIRETO, pulando o filtro. Defesa em profundidade:
  filtrar o catálogo não basta.
- **Teste estático**: nenhum arquivo em `lib/assistant/tools/` importa
  `@repo/db` nem contém `withTenant` (D101 / invariante 2).
- **Teste estático**: nenhum schema de saída contém campo clínico (lista negra:
  `transcript`, `structured`, `queixaPrincipal`, `conduta`, `extraction`,
  `contentHash`…). A falha tem que NOMEAR o campo.
- Isolamento entre tenants: id de paciente de OUTRO tenant devolve
  **não-encontrado**, não erro de permissão — negar diferente de "não existe"
  **revela existência**.

### 3.3 — Envelope de contexto e registro de superfícies (`api_endpoint`)

`SURFACES` é registro **fechado**: `surface.id` desconhecido devolve 400, e o
teste prova que **NÃO cai em contexto vazio** (falhar aberto aqui é vazar
contexto de outra tela). O RBAC vale para o contexto igual à ferramenta. E
nenhum campo do envelope vem do cliente além de `id` e `params` validados —
teste manda `params` extras e prova que o Zod `.strict()` descarta.

### 3.4 — A voz da Zyma IA (D125) (`ia_agent`)

- `knowledge/voz.md` com, para cada um dos cinco traços, um exemplo **BOM e um
  RUIM lado a lado**, sobre situação real do produto.
- 🔴 Os quatro registros de cargo estão no **prefixo CONGELADO**, e o cargo
  chega pelo **envelope de contexto**. Teste: montar o prompt para MEDICO e
  para SECRETARIA produz prefixos **byte a byte idênticos**. ⚠️ Isto não é
  capricho — prefixo que varia por papel destrói o cache de prompt, e o cache
  é o que torna o custo do assistente viável.
- A fatia de recusa (D124) tem as **quatro famílias** — falta de permissão ·
  fronteira clínica · fora de escopo do produto · fora de assunto (D127) —
  escritas NA VOZ. Recusa é onde o produto mais parece humano ou mais parece
  máquina.
- 🔴 A regra de escopo da D127 no prefixo congelado, com a pergunta operacional
  escrita: *"responder isto exige conhecer a Zyma ou algum dado desta
  clínica?"*.

## 5. O escopo que a SPEC ganhou DEPOIS de escrita — não pule

**O CONTADOR DE PERDAS** (achados F4 e F5 do gate `testar-sistema:falhas` do
sprint 2). Hoje **nada conta** a linha de consumo que se perdeu, nem a chamada
de IA que aconteceu e não foi medida.

☠️ É o modo de falha mais caro do desenho **porque não faz barulho**: se o
provedor parar de mandar `usageMetadata`, o custo medido cai a quase zero,
nada quebra, e ninguém é avisado. Está no campo
`escopo_acrescentado_no_fechamento_do_sprint_2` da SPEC.

## 6. Evidência antes de afirmar — a régua desta casa

| Alegação | Evidência exigida |
|---|---|
| "teste passa" | saída fresca do runner com a contagem |
| "a trava funciona" | **mutação aplicada, teste MORRENDO, mutação revertida, `grep` provando que não sobrou resíduo** |
| "RLS funciona" | teste com `RUN_DB_TESTS=1` contra o Neon de dev, **não skipped** |
| "o papel não vê" | executor chamado DIRETO, pulando o filtro |

⚠️ **Trava que não mata mutante é decoração.** No sprint 2, uma mutação
sobreviveu à suíte inteira porque a guarda era testada um nível acima dela.

☠️ **Trava invertida**: `vi.stubEnv(nome, "")` NÃO apaga a variável (string
vazia não é *nullish*, o `??` para nela). Use `vi.stubEnv(nome, undefined)`.
Três testes já nasceram verdes-com-o-defeito nesta base por isso.

☠️ **A trava mora no PACOTE onde o comportamento mora** — regra permanente do
`AGENTS.md`. Guarda que vive só no consumidor deixa a suíte do pacote dono
verde sob mutação, e quem roda só aquele pacote não é avisado.

## 6b. Baselines e três regras que nasceram em 21/08

**Suítes, medidas em 21/08 — remeça, não copie**: `@repo/contracts` 525 ·
`@repo/core` 732 · `@repo/ui` 92 · `apps/web` 582 + 6 skipped · `@repo/db` 169
com `RUN_DB_TESTS=1` · `apps/admin` 1229. `pnpm lint` **7/7** e
`pnpm check-types` **8/8** na raiz.

⚠️ **Se o `check-types` reprovar em `@repo/db#db:generate` com `EPERM`**, é o
dev server segurando o `query_engine-windows.dll.node` do Prisma. Pare o
`next dev` e rode de novo — é ambiental, e o sintoma NÃO é o build falhar: é
`prisma.<model>` vir `undefined` em runtime.

**Gate roda em ÁRVORE ISOLADA** (`git worktree`), e o veredito diz contra qual
COMMIT vale — nunca "contra a árvore". Regra permanente nova no `AGENTS.md`,
veio da B213. ⚠️ Isso NÃO autoriza rodar gates em paralelo: worktree isola
arquivo, não CPU nem banco — suíte continua em série (B379).

**No `docs/BUGS.md`, `|` literal dentro de célula precisa de `\|`.** Sem o
escape a linha ganha colunas, o texto do Status é partido e o rollup classifica
errado — duas linhas FECHADAS apareciam como abertas (B400). O script agora
REPORTA linha desalinhada; leia o bloco *"Linhas com colunas DESALINHADAS"* do
arquivo gerado depois de editar.

## 7. Limites que não se negociam

- ⛔ **Nunca produção.** Nada de `migrate:prod`, nada de descomentar o bloco
  `#Prod` de `packages/db/.env`.
- ⛔ **Migration aplicada nunca se edita.** Migration nova, forma OFFLINE
  (`--from-schema-datamodel`).
- ⛔ **Nenhuma ferramenta devolve campo clínico.** É invariante do projeto, não
  critério deste sprint: `ProntuarioDraft`/`ProntuarioEntry` só se leem por
  `apps/web/lib/clinical-access.ts`, e o build fiscaliza.
- **Rode as suítes EM SÉRIE** — paralelizar contra o mesmo Neon gera flake
  (B379).
- **Válvula de escape**: estourou 5 passos além do previsto, ou apareceu
  dependência que a SPEC não menciona → **PARE e reporte**. Prefixo de pergunta
  em aberto neste projeto: `P*` (não `Q*`).

## 8. Antes de marcar `review`

Rode os três gates e escreva o relatório de cada um:

- `testar-sistema:features` → `docs/gates/assistente-ia-3-testar-sistema-features.md`
- `testar-sistema:falhas` → `docs/gates/assistente-ia-3-testar-sistema-falhas.md`
- `verificar-seguranca:full` → `docs/gates/assistente-ia-3-verificar-seguranca-full.md`

⛔ **NUNCA escreva em `docs/gates/3-*.md`** — aquele prefixo é da
`SPEC-PRE-PENTEST` e sobrescrevê-lo destrói relatório alheio.

Registre cada gate em `gates_executados` do sprint (gate · quando · resultado ·
evidência · rodadas · achados_abertos). **A trava do `sessao.py` nega escrever
`"progress": "done"` sem esse registro** — não é papelada, é o que destrava.

Feche com `sincronizar-docs` e depois o `evaluator`. Gate vermelho →
`corrigir-bugs`, e o sprint volta a `in_progress`.

## 9. O entregável

Com o stub roteirado: cada uma das 10 ferramentas devolve dado real do tenant
sob o RBAC de quem pergunta; um papel SECRETARIA recebe catálogo estritamente
menor que ADMIN,MEDICO; nenhuma ferramenta devolve campo clínico; e o system
prompt montado carrega a voz da D125 com o registro certo por papel.

⚠️ **O sprint 2 ensinou que o entregável exercido de VERDADE acha o que teste
nenhum acha** — a primeira tentativa falhou com 404 de modelo aposentado e
desenterrou quatro bugs, dois deles de dinheiro. **Exercite o entregável,
não só a suíte.**
```

---

## O que o dono precisa saber antes de soltar isto

**Este sprint é risco ALTO e é o maior da SPEC** — 4 features, ~21 criteria,
três gates, e um deles em modo full. O sprint 2, que era risco **médio** com 3
features e 13 criteria, consumiu uma sessão inteira com três gates e duas
rodadas de `evaluator`. **Planeje mais de uma sessão.**

**Duas coisas foram acrescentadas à SPEC depois de ela ser escrita** e vivem em
campos próprios do JSON — quem ler só as `features` vai perdê-las: a **B389** e
o **contador de perdas**. ✅ **A B389 já foi FEITA em 20/08** (ver a seção 3);
o contador de perdas **continua sendo escopo deste sprint**.

**Decisões que já estão tomadas** e não devem ser reabertas: o assistente
conserta os dois lados (Gemini e Anthropic) na mesma passada · o
`GeminiAssistantAdapter` perde o default morto · o `thinkingTokens` é
subconjunto informativo que **não entra no custo** (letra B, sprint 2).

**Pendências que podem atrapalhar**: o `deepseek-intent` segue sem medição (a
D110 está cumprida parcialmente) e o **Deepgram** também — o total do painel é
**piso, não custo**. Ver `docs/analise-pipeline-scribe-custo-e-duracao.md`.

⚠️ **E duas que são de OUTRO assunto, mas moram no caminho**: a **B63** (o
`Select` do design system quebra `aria-hidden-focus`) segue **aberta** — uma
tentativa de conserto por `inert` foi revertida em 21/08 por matar o painel
(**B401**), e a linha dela guarda o diagnóstico de por que as duas abordagens
óbvias não funcionam. A **B363** (o timeout de 90s do ASR) espera medição com
áudio real de 30–40 min.
