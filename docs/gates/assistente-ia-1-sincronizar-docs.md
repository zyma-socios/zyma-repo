# Gate `sincronizar-docs` — Sprint 1 da **SPEC-ASSISTENTE-IA** (A porta, os adapters e o interruptor)

> ⚠️ **Nome prefixado de propósito**, pela mesma razão dos dois irmãos: os
> `1-*.md` desta pasta são do sprint 1 da `SPEC-PRE-PENTEST`, e o README de
> `docs/gates/` manda prefixar a spec quando dois sprints com o mesmo número
> precisam de artefato. **17/08/2026 foi o primeiro dia em que essa regra pegou**
> — e é o terceiro arquivo do dia a nascer com ela.

- **Data**: 2026-08-17
- **Skill**: `sincronizar-docs` (gate universal de fechamento de sprint)
- **Quem rodou**: `docs-writer`, sessão 🟡 moderado, workflow W2
- **Árvore**: branch `feat/assistente-ia-s1-porta-e-adapters`, sobre `9c1c875`
- **Veredito**: 🟢 **PASSA** — a doc voltou a bater com o código. Nenhuma
  divergência ficou pendente de decisão do dono **dentro do escopo deste gate**;
  o que precisa dele (`P6`, **B373**, os dois agentes defasados) está **nomeado
  com ID**, que é a forma de não travar o sprint sem perder o item.

> **Fontes primárias**: os dois relatórios irmãos
> (`assistente-ia-1-testar-sistema-features.md` e `-falhas.md`), o `.json`
> canônico da SPEC, e o repositório — não a memória da sessão.

> ⚠️ **Este gate rodou DUAS passadas. As §§1–10 abaixo são a PRIMEIRA e ficam
> como estão** — inclusive nos pontos onde envelheceram. **A segunda passada é a
> §11**, e é ela que vale para números, `progress` e vereditos. Mesmo critério que
> o `evaluator` usou com as duas rodadas dele: o que foi escrito antes **se
> registra, não se apaga**, senão some a evidência de que a doc pode envelhecer
> em horas — que é justamente o que este gate aprendeu no dia.

---

## 1. O que eu NÃO toquei, e por quê

Começo por aqui porque é a parte que mais custa se eu errar.

| Não toquei | Razão |
|---|---|
| **`progress` do sprint 1** (segue `pending`) | quem move para `done` é o **`evaluator`**, que roda depois de mim. Mexer aqui **inverte o ciclo da SPEC** e produz um `done` que não é veredito — que é literalmente a falha do B100/B70/B336 e a diferença entre os sprints 2 e 3 da `SPEC-PRE-PENTEST` |
| **`gates` do `SPEC-admin.json` e do `SPEC-CORRECOES-BETA.json`** | os dois estão 7/7 `done`. Gate em sprint encerrado é inventar controle que não rodou; o achado do `spec_audit` sobre eles é **esperado** (`AGENTS.md:206`, hoje realocado na compressão) |
| **`@spec:AC-…` nas SPECs antigas** | a `SPEC-ASSISTENTE-IA` **estreia a convenção e é a única que a usa** — 136 criteria taggeados. O `spec_audit` tolera o legado |
| **`.claude/settings.json`** | mudança ali é **MERGE**, nunca substituição — acumula hooks de donos diferentes |
| **`.claude/agents/evaluator.md` e `product-manager.md`** | divergem do pacote e **eu não recopiei** — ver §6 |
| **Os três adapters da B373** | fora do escopo do sprint 1, e um deles é o scribe em produção. Registrei; não consertei |
| **Os vereditos e demais números dos dois gates irmãos** | relatório de gate é instantâneo de quem o rodou. A única coisa que corrigi lá foi uma **contradição interna** (§4) |
| **`README.md`** | este sprint não mudou o caminho de setup: nenhuma env nova é obrigatória, nenhum passo novo, e o README já aponta para o `.env.example`, que o coder atualizou |
| **`CHANGELOG.md`** | **não existe neste projeto** — o log de versão vive nos commits e nos `gates_resultado` da SPEC. Não inventei o arquivo para cumprir checklist |

## 2. O que estava dessincronizado

Seis divergências reais. Nenhuma foi "a doc está feia"; todas eram **a doc
afirmando coisa falsa sobre o código ou sobre o repositório**.

### 2.1 🔴 O `AGENTS.md` descrevia o sprint errado, e afirmava um falso sobre a árvore

A seção **Estado atual** descrevia o **sprint 3 da `SPEC-PRE-PENTEST`** e dizia:

> *"todo o sprint 3 está na árvore de trabalho, **NÃO COMMITADO**"* · `dev` = `4826b1d`

**As duas metades estavam falsas hoje**, e é fácil provar:

```
$ git rev-parse --short dev
9c1c875
$ git log --oneline -3 dev
9c1c875 docs(spec): a SPEC de IA sai do rascunho…
db150aa feat(scribe): a franquia esgotada vira conversa…
4826b1d docs(sessao): o prompt do sprint 3…
```

O sprint 3 **está em `dev`**, em `db150aa` + `9c1c875`. Quem lesse essa seção
gastaria a sessão inteira procurando trabalho não commitado que não existe — ou,
pior, **commitaria por cima achando que estava salvando**.

**A lição que fica escrita na seção nova**: descrição de árvore **envelhece em
horas**. A seção agora manda conferir com `git status` antes de acreditar nela.

### 2.2 🟡 O espelho `.md` da SPEC não acompanhou o `.json`

O `.json` é canônico e já tinha recebido, antes de mim: o **`P6`**, o gap do
truncamento da D107, e o ajuste do `P2` (que afirmava "NENHUMA em aberto", coisa
que deixou de ser verdade). O `.md` seguia dizendo, em letras garrafais,
**"Pendências do dono: Nenhuma."** — a afirmação exatamente invertida.

### 2.3 🟡 A tabela de Envs da SPEC estava errada em duas frentes

O espelho `.md` mantinha uma tabela própria de envs que dizia que elas entrariam
no `ENVS-POR-APP.md` **"no sprint 8"** (o sprint 1 já as documentou), e listava
**quatro** envs quando o código tem **seis**:

```
packages/core/src/adapters/anthropic-assistant.ts:70
  this.model = options.model ?? process.env.ASSISTANT_ANTHROPIC_MODEL ?? …
packages/core/src/adapters/gemini-assistant.ts:92
  this.model = options.model ?? process.env.ASSISTANT_GEMINI_MODEL ?? …
```

`ASSISTANT_ANTHROPIC_MODEL` e `ASSISTANT_GEMINI_MODEL` **não estavam em lugar
nenhum da SPEC** — nem no `.json`, nem no `.md`. Existem no código desde este
sprint e estão no `turbo.json` (`globalEnv`) e no `ENVS-POR-APP.md`.

☠️ **A causa da divergência é a duplicação, não o descuido.** Havia duas listas
de env: a da SPEC e a do `ENVS-POR-APP.md`. Uma delas ia divergir, e divergiu.
**Conserto: a da SPEC virou ponteiro**, guardando só o que é decisão de SPEC (a
ordem de precedência). Uma lista, um dono.

### 2.4 🟡 O resultado dos dois gates não estava registrado na SPEC

Os relatórios existiam em `docs/gates/`, mas `sprints[0]` não tinha
`gates_resultado` — a convenção que a `SPEC-PRE-PENTEST` já usa. Quem lesse só a
SPEC não saberia que os gates rodaram, nem com que ressalvas.

### 2.5 🟡 O gate de falhas se contradizia sobre um número

Ver §4 — corrigido lá.

### 2.6 🔵 O `docs/ESTRUTURA.md` ensinava o nome de gate errado

Ele prescrevia `<sprint>-<skill>.md`, sem a ressalva do prefixo — e é a doc que
responde "onde cada coisa mora". Um agente que lesse só o `ESTRUTURA.md` faria
exatamente o que o gate de features declara que teria **destruído** o relatório
da outra spec. Acrescentei a ressalva **apontando** para o `gates/README.md`, que
é onde a regra mora — sem recopiá-la.

## 3. O que conciliei, arquivo por arquivo

| Arquivo | O que entrou |
|---|---|
| `docs/specs/SPEC-ASSISTENTE-IA.json` | `gates_resultado` (os 3 gates), `suites_no_fechamento` (com o escopo colado em cada número) e `divida_registrada_e_aberta` (5 itens) em `sprints[0]`. **`progress` intacto.** JSON revalidado por `json.load` |
| `docs/specs/SPEC-ASSISTENTE-IA.md` | espelho reconciliado: `P6` como seção própria e ABERTA, gap da D107, gap do `anyOf`, tabela de gates do sprint 1, envs viraram ponteiro, nota de reconciliação no cabeçalho |
| `AGENTS.md` | **Estado atual substituída** (não acrescentada) e **comprimida de 131 para 110 linhas**, que era o pedido explícito da passada anterior |
| `docs/BUGS.md` | **B373** — os três sites pré-existentes do padrão do F2, com a evidência do gate de falhas |
| `docs/BUGS-ABERTOS.md` | **regenerado** por `python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md`. Nunca à mão |
| `docs/gates/README.md` | linha do `sincronizar-docs` no índice + ponteiro da B373 |
| `docs/ESTRUTURA.md` | ressalva do nome de gate prefixado (§2.6) |
| `docs/gates/assistente-ia-1-testar-sistema-falhas.md` | um número contraditório (§4) |

## 4. A única coisa que mudei num relatório de outro agente

O gate de falhas dizia, em §3, que o conserto do F2 invalidava a medição
anterior — *"o conserto mexeu no código já medido, então o número velho não
vale"* — e levava `@repo/core` de **648** para **650**. Mas a tabela de números
da **§5 do mesmo arquivo** seguia publicando **648**.

**Não é discordância minha com o autor; é o arquivo se contradizendo.** Corrigi
para 650 **com a nota dizendo que corrigi, o que estava lá antes e por quê**.
Nenhum veredito, nenhuma ressalva e nenhum outro número foram tocados: relatório
de gate é o instantâneo de quem o rodou, e eu não o rerodei.

## 5. A decisão que mais podia dar errado: o F2 merecia linha no `BUGS.md`?

**Não. E a régua não é minha — é o precedente do próprio projeto**, que eu fui
ler antes de inventar critério. O `docs/BUGS.md` já diz, sobre o sprint 3 da
`SPEC-PRE-PENTEST`:

> *"o sprint consertou cinco achados durante a execução (F1…, F2…, F4…, o canal
> do toast, e o vazamento do código cru no fim da gravação) e **nenhum deles
> precisou virar ID**"*

O F2 deste sprint é a mesma classe: **nasceu no gate e morreu no gate**, na
mesma árvore, sem nunca ter sido mergeado. A régua que os dois casos aplicam:

> **ID existe para o defeito que SOBREVIVEU ao sprint** — chegou a `dev`, chegou
> a produção, ou ficou aberto. O que nasce e morre na mesma árvore tem seu
> registro no relatório do gate, que é onde a evidência está.

Abrir ID para trabalho que funcionou infla a contagem de bugs, e **contagem
inflada é exatamente o que faz o rollup mentir** — a preocupação que fez o
`BUGS-ABERTOS.md` virar arquivo gerado depois de estar errado por 57 unidades.
A régua agora está escrita no "Não repetir", para não ser redecidida.

## 6. O achado fora de escopo: a **B373**, e por que ela é o oposto do F2

O gate de falhas achou **três** sites do mesmo padrão do F2, **fora deste
sprint**. Conferi cada um antes de escrever — a lição "lista de endereços é
pista, nunca inventário" vale para mim também, então rodei a busca pelo
mecanismo em vez de pela lista:

```
$ grep -rn "slice(0, 300)" packages/ apps/ --include=*.ts | grep -v ".test."
packages/core/src/adapters/deepseek-intent.ts:115
packages/core/src/adapters/gemini-llm.ts:133
packages/core/src/adapters/meta-whatsapp.ts:95
```

**Três, e exatamente três** — a busca fecha, e os dois do assistente já saíram
(`gemini-assistant.ts:158` hoje é `` `Gemini HTTP ${res.status}.` ``). Os três
são **pré-existentes, estão em `dev`, e `gemini-llm.ts:133` está em produção
carregando ditado clínico** — mais grave que o que foi consertado.

Isso é o oposto do F2 pela régua da §5: **sobreviveu ao sprint**. Virou
**B373**, 🔴, com a evidência da sabotagem (*vazou nome de paciente? true*), o
conserto de uma linha, o alerta do `cause` (o Sentry serializa a cadeia) e
`bry-signature.ts` como o exemplo já correto na própria base.

### E a lição virou regra, com lastro medido

A skill exige **sinal concreto** para uma observação virar regra, senão vira
superstição documentada. O sinal aqui é forte e é de **causa-raiz, não de
forma**: **cinco sites, um único mecanismo** — a mesma construção
`` `Provedor HTTP ${status}: ${detail.slice(0,300)}` ``, em cinco adapters
escritos em momentos diferentes. Dois já foram consertados; três seguem de pé.

Por isso ela entrou no **"Não repetir"** do `AGENTS.md` **citando a B373**, e não
recopiando a história: **o fato mora no `BUGS.md`, a regra mora no `AGENTS.md`
apontando para o fato.** Se um dia os três forem consertados, o gatilho da regra
pode ser reavaliado — e é para isso que ela carrega o ID.

## 7. O verificador mecânico (passo 3.5)

`python .claude/verificar_projeto.py` — **2 erros, 4 avisos**:

| Achado | Tratamento |
|---|---|
| 🔴 `evaluator.md` e `product-manager.md` **divergem do pacote** (13/15 batem por hash) | **NÃO recopiei.** Os locais ficaram na **v1.21.2**; o dev-pack está na **v1.26.0**. Trocar as regras do `evaluator` **na véspera de ele avaliar este sprint** é decisão do dono, não do gate de docs — e fazê-lo em silêncio seria mudar o juiz no meio do jogo. Está no `Estado atual` e na §9 |
| 🟡 sprints sem `gates` em `SPEC-admin.json` / `SPEC-CORRECOES-BETA.json` | **esperado e proibido de consertar** — os dois estão 7/7 `done` |
| 🟡 SPECs sem tabela de pendências | não vale para a `SPEC-ASSISTENTE-IA`: o `spec_audit` confirma `decisoes_pendentes_do_dono` presente, prefixo `P` |
| 🟡 status fora do vocabulário (`fechado` ×67 etc.) e 183 `corrigido` sem virar `verificado` | dívida antiga, **explicitamente congelada** pelo `AGENTS.md` — reescrever afirmaria verificação que ninguém pode comprovar hoje |
| ✅ `Estado atual` preenchida · 27 docs na raiz, todas citadas | sem ação |

`python .claude/spec_audit.py docs/specs/SPEC-ASSISTENTE-IA.json` → **0 erros**,
1 aviso (`--results` não fornecido: audita estrutura, não resultado). 8 sprints,
24 features, **136 criteria taggeados**.

## 8. Números, com o escopo colado

**Medidos por mim, agora, não herdados dos gates** — a árvore estava parada
(minhas edições foram só em `docs/` e `AGENTS.md`; nenhum arquivo de código
mudou desde os dois gates irmãos):

| Medida | Valor | Escopo |
|---|---|---|
| `vitest run` | **650 passed / 50 arquivos**, exit 0 | `@repo/core` |
| `vitest run` | **497 passed / 23 arquivos**, exit 0 | `@repo/contracts` |
| `check-types` | exit **0** | `core` **e** `contracts` (medido pelos gates irmãos) |
| `lint` | exit **0** | `core` **e** `contracts` (idem) |
| `Estado atual` do `AGENTS.md` | **131 → 110 linhas** | linhas 89–198, cabeçalho e vazias incluídos (o `verificar_projeto.py` conta **107** pela régua dele — as duas estão certas, e por isso a régua vai junto do número) |
| `docs/BUGS.md` | **298 → 299** linhas; **41 abertas** + 2 bloqueadas | rollup do `bugs_abertos.py` |

⚠️ **`pnpm check-types` da RAIZ continua REPROVANDO** — `site#check-types` ×
`@sentry/nextjs` com symlink pendurado. É a **B371**, ambiental e anterior a este
sprint, e **não foi remedida aqui**.

⚠️ **`apps/web` não foi tocado por este sprint** (nenhum arquivo em `apps/` no
diff): a suíte de `web` **não é evidência dele** e não aparece acima.

☠️ Os dois avisos acima existem porque **"limpo" sem dizer EM QUÊ é afirmação de
escopo** — o erro que virou a própria B371, cometido por uma passada anterior
desta mesma skill.

## 9. O que fica em aberto para a próxima sessão

| # | O quê | De quem |
|---|---|---|
| 1 | **`P6`** — `context_too_long` na taxonomia do `AssistantError`. Mexe em **contrato**. Precisa ser decidido **antes** do sprint que construir a queda automática da D128, senão a queda nasce sobre uma premissa errada e tenta o segundo provedor com um payload impossível | **dono** |
| 2 | **B373** — os três adapters, **o do scribe primeiro** (produção, ditado clínico). Sprint próprio: mexer no coração clínico de carona em outro trabalho é o improviso que a válvula de escape existe para impedir | **dono** decide a janela · `backend-developer` executa |
| 3 | **`evaluator.md` e `product-manager.md` na v1.21.2** contra o dev-pack v1.26.0. Recopiar **antes ou depois** do `evaluator` deste sprint é escolha sua — as duas têm consequência | **dono** |
| 4 | **Truncamento de histórico da D107** — caso alternativo declarado que não virou criterion e por isso o `evaluator` não cobra. Lugar certo: `lib/assistant/loop.ts`, **sprint 4**. Irmão do P6 | sprint 4 |
| 5 | **`anyOf` de `resumo_financeiro` nunca exercido contra o Gemini real.** Não abriu bug: não há defeito observado, há **suposição não exercida**. Sintoma, se falhar: 400 na primeira pergunta financeira | sprint 4 |
| 6 | ⚠️ **AC-8.2.4 parcialmente antecipado** — o `ENVS-POR-APP.md` foi mexido no sprint 1, mas `ASSISTANT_FAB` e o teto de gasto estão lá declarados **sem consumidor**. Quem avaliar o sprint 8 **não deve** dar o critério por cumprido só por achar o arquivo mexido | evaluator do sprint 8 |
| 7 | **Nada foi commitado.** Todo o sprint 1 — código, os três gates, SPEC, `AGENTS.md`, `BUGS.md`, `BUGS-ABERTOS.md`, `ESTRUTURA.md`, `.env.example`, `ENVS-POR-APP.md`, `turbo.json` — está na árvore de trabalho. `dev` está **95 commits à frente de `origin/dev`**. ⚠️ O sprint 2 da `SPEC-PRE-PENTEST` já perdeu 33 linhas de `Estado atual` por commit incompleto | **dono** |

## 10. Definition of done desta skill

| Item | |
|---|---|
| SPEC × código conciliados, divergência classificada | ✅ 6 divergências, todas classificadas e tratadas |
| `progress` respeitado (é do `evaluator`) | ✅ intacto em `pending` |
| `BUGS.md` com o que sobreviveu ao sprint | ✅ B373; F2 **deliberadamente** sem ID, com o precedente citado |
| `BUGS-ABERTOS.md` **gerado**, nunca à mão | ✅ pelo script |
| `AGENTS.md` enxuto, **Estado atual** substituída | ✅ e comprimida (131 → 110) |
| Lição só com lastro | ✅ 5 sites / 1 mecanismo, regra citando a B373 |
| Cada fato em um lugar só | ✅ envs viraram ponteiro; `ESTRUTURA.md` aponta para o `gates/README.md` |
| Verificador mecânico rodado | ✅ `verificar_projeto.py` + `spec_audit.py`, achados tratados na §7 |
| Números com escopo colado | ✅ §8, com os dois ⚠️ que a B371 ensinou |
| Setup testado do zero | ⚠️ **NÃO rodado, e declaro em vez de assumir**: este sprint não alterou o caminho de setup (nenhuma env nova é obrigatória — `assistantEnvFlags` tem default para todas e `buildAssistant` não lança; nenhum passo novo; o README já aponta para o `.env.example`, que o coder atualizou). Rodar `pnpm db:migrate` contra o Neon só para carimbar checklist é risco sem retorno neste repositório |
| Divergência de negócio perguntada, não arbitrada | ✅ `P6`, B373 e os agentes defasados foram **nomeados**, não decididos |

---

# §11 — SEGUNDA PASSADA (mesmo dia, depois do `evaluator`)

- **Data**: 2026-08-17, algumas horas depois das §§1–10
- **Quem rodou**: `docs-writer`, mesma sessão 🟡 moderado, workflow W2
- **Árvore**: mesma branch `feat/assistente-ia-s1-porta-e-adapters`, sobre
  `9c1c875`, **nada commitado**
- **Veredito**: 🟢 **PASSA** — a doc voltou a bater com o código **depois** de o
  ciclo girar. Nenhum arquivo de código foi tocado por mim.

☠️ **A razão de existir desta passada, em uma frase**: a primeira rodou **antes
do `evaluator`**, e por isso publicou com confiança cinco coisas que deixaram de
ser verdade no mesmo dia. **Gate de docs que roda antes da avaliação não fecha o
sprint — ele fecha metade dele.**

## 11.1 O que ficou falso, e o que provou que ficou

| # | Onde | O que a 1ª passada afirmou | O que é verdade hoje |
|---|---|---|---|
| 1 | `AGENTS.md` · Estado atual | *"`progress` segue `pending` de propósito — quem move para `done` é o `evaluator`, que **ainda não rodou**"* | **rodou duas vezes**: reprovou (E1) e depois **aprovou**. `sprints[0].progress` = **`done`** |
| 2 | `AGENTS.md` · Estado atual | *"**Os dois gates 🟢**"* | o `testar-sistema:falhas` **é 🟡** — o autor corrigiu o próprio veredito quando a linha do Timeout se revelou generalizada de um teste que só exercia o Gemini |
| 3 | `AGENTS.md` · Estado atual | `core` **650/50** | **653/50** (`vitest run` em `packages/core`, exit 0) |
| 4 | `AGENTS.md` · Estado atual | agentes divergentes: **`evaluator.md` e `product-manager.md`**, 13/15 por hash | **só `product-manager.md`**, **14/15** — o `evaluator.md` foi atualizado **por você** durante o sprint (seção *Guarda faltando* + a regra das duas reprovações) |
| 5 | `SPEC…json` · `gates_resultado` | `testar-sistema:falhas` **🟢** | **🟡** — o `docs/gates/README.md` e o próprio relatório já diziam 🟡; só a SPEC ficou para trás |
| 6 | `SPEC…json` · `suites_no_fechamento` e o espelho `.md` | `650` · `77` tags · *"resíduo **E2 aberto**"* | **653** · **78** tags · **E2 fechado** |

**As três primeiras são da mesma família**: eu escrevi sobre um futuro (*"o
`evaluator` ainda não rodou"*) em um documento que responde *"o que a sessão
anterior já sabia?"*. **Instantâneo não comporta previsão.**

## 11.2 Os números finais — medidos por mim, agora, com a árvore parada

| Medida | Escopo | Valor |
|---|---|---|
| `vitest run` | `@repo/core` | **653 passed / 50 arquivos**, exit 0 |
| `vitest run` | `@repo/contracts` | **497 passed / 23 arquivos**, exit 0 |
| `vitest run src/adapters/anthropic-assistant.test.ts` | `@repo/core` | **20 passed** (era 19 antes do E2) |
| tags `@spec:AC-1.*` em título de `it(` | `packages/core` + `packages/contracts` | **78** (**69** + **9**) |
| `check-types` | `core` e `contracts`, **cada um na sua pasta** | exit **0** |
| `lint` | `core` e `contracts` | exit **0** |
| `Estado atual` do `AGENTS.md` | linhas 89–230 | **142** com vazias · **140** pela régua do `verificar_projeto.py` |

⚠️ **`pnpm check-types` da RAIZ continua REPROVANDO** — `site#check-types` ×
`@sentry/nextjs`. É a **B371**, ambiental e anterior; não toca `core`/`contracts`
e não foi remediada aqui.

⚠️ **`apps/` não aparece no diff** — a suíte de `web` **não é evidência deste
sprint** e não é citada como tal.

☠️ Os dois avisos são obrigatórios: **"limpo" sem dizer EM QUÊ é afirmação de
escopo**, e foi exatamente esse erro que produziu a B371.

**Trajetória, porque ela é a lição e não o ruído**: `@repo/core` **648 → 650 →
652 → 653**; tags **73 → 75 → 77 → 78**. Quatro números, um dia, cinco
documentos. Cada volta do ciclo coder→evaluator invalida o anterior.

## 11.3 O que conciliei, arquivo por arquivo

| Arquivo | O que entrou na 2ª passada |
|---|---|
| `AGENTS.md` | `Estado atual` **substituída de novo** (não acumulada): `done` **por aprovação do `evaluator`** com a distinção ≠ decisão do dono · E1 e o conserto travado **por adapter** · **E2** e a trava calibrada nos dois sentidos · gates com o 🟡 do falhas · números finais e a trajetória · diagnóstico dos agentes corrigido para 14/15 · `P6` anotado como **estreitado** pelo E1 · o precedente "achado que nasce e morre no sprint não vira ID" passou de 2 para **8 aplicações** |
| `docs/specs/SPEC-ASSISTENTE-IA.json` | `gates_resultado`: falhas **🟢 → 🟡** com a razão da correção, e o `sincronizar-docs` declarando as duas passadas · `suites_no_fechamento` com os números finais + trajetória · **`residuo_E2_fechado_depois_da_aprovacao`** (chave nova) · `P6` ganhou `relacao_com_o_E1`. Revalidado por `json.load`; `spec_audit.py` **0 erros** |
| `docs/specs/SPEC-ASSISTENTE-IA.md` | espelho: números finais (653/78), a 4ª volta da trajetória, **E2 de "resíduo aberto" para "fechado"** com a decisão do dono escrita, nota da 2ª passada no cabeçalho, e o bloco `P6 × E1` |
| `docs/gates/README.md` | a linha do `sincronizar-docs` agora diz **2 passadas**, com a razão em cinco palavras |
| `docs/gates/assistente-ia-1-sincronizar-docs.md` | o aviso no topo (as §§1–10 são a 1ª passada) e esta §11 |

## 11.4 O que decidi NÃO tocar, e por quê

| Não toquei | Razão |
|---|---|
| **Os três relatórios de gate** (números, vereditos, ressalvas) | **relatório de gate é instantâneo de quem o rodou.** Os `650/50`, `652` e `75`/`77` que eles publicam eram verdade no minuto em que rodaram. Reescrevê-los apagaria a evidência de que a doc envelhece — e o `evaluator` estabeleceu o critério ao registrar a correção **na avaliação** em vez de sobrescrever os gates. A conciliação mora no `Estado atual` e na SPEC |
| **As duas rodadas do `evaluator`** (`avaliacao_do_evaluator`) | mesma regra, e é registro **de outro agente**. A reprovação da rodada 1 **se registra, não se apaga**. Escrevi o fechamento do E2 em **chave nova irmã**, não dentro do texto dele |
| **A admissão do furo no gate de falhas** | ela é o valor do documento. 🟡 com o erro escrito vale mais que 🟢 limpo |
| **`progress`** | já é `done` e **quem o moveu foi o `evaluator`** — continua não sendo meu |
| **`docs/BUGS.md`** | **E1 e E2 não viram ID**, pelo mesmo precedente que poupou o F2 e os cinco do sprint 3 da `SPEC-PRE-PENTEST`: nasceram e morreram na mesma árvore, sem nunca terem sido mergeados. Que tenham nascido na **avaliação** em vez de num gate não muda a régua — muda só onde a evidência mora. **B373 segue aberta e intocada** |
| **`docs/BUGS-ABERTOS.md`** | **regenerei pelo script e o resultado saiu idêntico** ao da 1ª passada (299 linhas · 41 abertas · 2 bloqueadas). Conferido por `diff`, não presumido — o arquivo é gerado e já esteve errado por 57 unidades |
| **`D131`** (não cunhei) | o `evaluator` ofereceu ao dono *"registrar como decisão OU pedir a guarda"*; **você pediu a guarda**, então não há lacuna aceita para virar `D*`. Cunhar um número para "a guarda foi feita" inventaria uma decisão que não foi tomada. `D131` está livre e a escolha está na §11.6 |
| **`README.md` e o setup** | o sprint continua sem alterar o caminho de setup: nenhuma env nova obrigatória, nenhum passo novo. **Declaro que não rodei do zero**, como na 1ª passada — não assumo |
| **`.claude/settings.json`, SPECs antigas, `gates` retroativos** | as três proibições permanentes do `AGENTS.md` (`:206`, `:211`) |
| **`.claude/agents/product-manager.md`** | segue divergindo do pacote (v1.21.2 × v1.26.0). Recopiar é decisão sua — e agora **sem a pressa da véspera**, já que o `evaluator` deste sprint terminou |

## 11.5 A decisão que mais podia dar errado nesta passada

**Se o `gates_resultado` da SPEC devia virar 🟡, já que eu decidi não reescrever
relatório de gate.** Parece contradição e não é — são dois objetos diferentes:

- o **relatório** publica o que o autor mediu **no dia**: instantâneo, congelado;
- o **`gates_resultado` da SPEC** publica **o veredito corrente daquele gate**:
  é índice, não instantâneo.

Quando o autor do gate de falhas corrigiu o próprio veredito para 🟡 **dentro do
relatório**, o índice passou a mentir. O `docs/gates/README.md` já tinha
acompanhado; só a SPEC ficou para trás. **Sincronizei o índice e preservei o
instantâneo** — a única leitura em que os dois critérios convivem.

## 11.6 O que sobra para a próxima sessão

| # | O quê | De quem |
|---|---|---|
| 1 | **`P6`** — `context_too_long` na taxonomia do `AssistantError`. Mexe em **contrato**. ⚠️ **Mudou desde a 1ª passada**: o conserto do E1 **estreitou** o problema (o timeout saiu da lista do que vira `unavailable` indevidamente). Decidir **antes** do sprint que construir a queda automática da D128 | **dono** |
| 2 | **Cunhar `D131` ou não** — se você quer o fechamento do E2 registrado como decisão numerada. Hoje ele está registrado como **fato** em `sprints[0].residuo_E2_fechado_depois_da_aprovacao`, sem número. Não decidi por você | **dono** |
| 3 | **B373** — os três adapters, **o do scribe primeiro** (`gemini-llm.ts:133`, produção, ditado clínico). Sprint próprio | **dono** decide a janela · `backend-developer` executa |
| 4 | **`product-manager.md` na v1.21.2** contra o dev-pack v1.26.0. O `evaluator.md` deixou de ser questão — **você já o atualizou** | **dono** |
| 5 | **Truncamento de histórico da D107** (sprint 4, `lib/assistant/loop.ts`) e o **`anyOf` de `resumo_financeiro` nunca exercido contra o Gemini real** (sintoma se falhar: 400 na primeira pergunta financeira) | sprint 4 |
| 6 | ⚠️ **AC-8.2.4 parcialmente antecipado** — `ASSISTANT_FAB` e o teto de gasto estão no `ENVS-POR-APP.md` **sem consumidor**. Quem avaliar o sprint 8 **não** pode dar o critério por cumprido só por achar o arquivo mexido | evaluator do sprint 8 |
| 7 | **Nada foi commitado** — a lista fechada de arquivos está na §11.7. `dev` local segue **95 commits à frente de `origin/dev`** | **dono** |

## 11.7 ⚠️ O commit — a lista fechada de arquivos

O sprint 2 da `SPEC-PRE-PENTEST` **perdeu 33 linhas de `Estado atual` por commit
incompleto**. Esta lista é a saída de `git status` conferida arquivo a arquivo,
**não uma lembrança do que eu editei**.

**Modificados (18)**

```
.claude/agents/evaluator.md          <- mudanca de PROCESSO (sua), nao de sprint
.env.example
AGENTS.md
docs/BUGS-ABERTOS.md                 <- GERADO pelo script; nunca editar a mao
docs/BUGS.md
docs/ENVS-POR-APP.md
docs/ESTRUTURA.md
docs/gates/README.md
docs/specs/SPEC-ASSISTENTE-IA.json
docs/specs/SPEC-ASSISTENTE-IA.md
packages/contracts/src/index.ts
packages/core/src/adapters/deepseek-intent.test.ts
packages/core/src/adapters/deepseek-intent.ts
packages/core/src/adapters/index.ts
packages/core/src/errors.ts
packages/core/src/index.ts
packages/core/src/ports/index.ts
turbo.json
```

**Novos — exigem `git add` explícito (15 caminhos do `git status`, e o último é
uma PASTA com 5 arquivos dentro: `adapter-choice.ts` + teste, `build.ts` +
teste, `tool-call.ts`)**

```
docs/gates/assistente-ia-1-sincronizar-docs.md
docs/gates/assistente-ia-1-testar-sistema-falhas.md
docs/gates/assistente-ia-1-testar-sistema-features.md
packages/contracts/src/assistant-tools.test.ts
packages/contracts/src/assistant-tools.ts
packages/contracts/src/assistant.ts
packages/contracts/src/json-schema.ts
packages/core/src/adapters/anthropic-assistant.test.ts   <- a trava do E2 mora aqui
packages/core/src/adapters/anthropic-assistant.ts
packages/core/src/adapters/gemini-assistant.test.ts
packages/core/src/adapters/gemini-assistant.ts
packages/core/src/adapters/stub-assistant.test.ts
packages/core/src/adapters/stub-assistant.ts
packages/core/src/ports/assistant.ts
packages/core/src/assistant/                             <- PASTA inteira
```

☠️ **Os três pontos onde este commit costuma sangrar**, nesta base:

1. **arquivo novo não entra em `git add -u`** — os 15 caminhos acima, incluindo a
   pasta `packages/core/src/assistant/` e seus 5 arquivos, **exigem `git add`
   explícito**. Confira depois: `git status --short` não pode sobrar nada;
2. **`docs/gates/*` e `AGENTS.md` ficam de fora** quando o commit é montado
   pensando só em código — foi assim que as 33 linhas sumiram;
3. **`.claude/agents/evaluator.md` é seu, não do sprint** — vai junto, mas a
   mensagem do commit precisa dizer que é processo, senão vira "código que
   ninguém pediu" na próxima leitura.

⚠️ **Não commitei e não abri PR** — é a etapa seguinte, com o dono.

## 11.8 Definition of done da 2ª passada

| Item | |
|---|---|
| Cada falsidade da 1ª passada endereçada | ✅ 6 na §11.1, todas com o valor certo medido |
| Números medidos, não herdados | ✅ §11.2, com escopo colado e os dois ⚠️ |
| `progress` respeitado (é do `evaluator`) | ✅ `done`, movido por ele, não por mim |
| Histórico preservado | ✅ §§1–10 intactas · gates não reescritos · as duas rodadas do `evaluator` intactas |
| `AGENTS.md` **substituído**, não acumulado | ✅ e o **crescimento de 32 linhas declarado**, não maquiado |
| `BUGS-ABERTOS.md` gerado, nunca à mão | ✅ regenerado e conferido idêntico por `diff` |
| Verificador mecânico rodado | ✅ `verificar_projeto.py` (1 erro: `product-manager.md`, deliberado) · `spec_audit.py` **0 erros** |
| Fato em um lugar só | ✅ o E2 mora na SPEC; `AGENTS.md` e este relatório **apontam** |
| Divergência de negócio perguntada, não arbitrada | ✅ `D131`, B373, `product-manager.md` e o `P6` **nomeados**, não decididos |
| Setup testado do zero | ⚠️ **não rodado, e declaro** — o sprint não alterou o caminho de setup; nenhuma env nova é obrigatória |
