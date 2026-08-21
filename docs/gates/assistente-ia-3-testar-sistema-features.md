# Gate `testar-sistema:features` — sprint 3 da `SPEC-ASSISTENTE-IA`

**Data**: 21/08/2026 · **Veredito**: 🟢 **PASSOU**, contra o commit **`6dafa9c`**
(branch `feat/assistente-ia-s3-conhecimento-voz-ferramentas`, base `dev` em
`11471e9`).

> ⚠️ O veredito vale contra **aquele commit**, não "contra a árvore". Os quatro
> commits do sprint são `a95acc5` → `bb2fee7` → `7522c88` → `e8ccdb9` → `6dafa9c`.
> O último toca **só `apps/web`** (o logger do S1), então as medições de
> `contracts`, `core`, `ui`, `db` e `admin` valem sem repetição.

**`git status` no INÍCIO** (antes da campanha de mutação):

```
 M docs/specs/SPEC-ICP-CERTILLION.json
 M docs/specs/SPEC-ICP-CERTILLION.md
```

**`git status` no FIM**: idêntico. Os dois arquivos da `SPEC-ICP-CERTILLION` são
de **outra sessão** e não foram tocados aqui.

---

## 0. Como este gate foi isolado, e por que NÃO em `git worktree`

A regra permanente do `AGENTS.md` (B213) manda gate com campanha de mutação
rodar em árvore isolada. **Este não rodou**, e a razão é técnica, não de agenda:

☠️ **Neste monorepo, um `git worktree` com `node_modules` compartilhado por
junção produziria isolamento FALSO.** O `node_modules` do pnpm contém os links
do workspace (`node_modules/@repo/core` → `../packages/core`). Uma junção da
pasta inteira faz esses links resolverem **relativos ao alvo da junção**, ou
seja, para o código da árvore PRINCIPAL. O worktree rodaria a suíte contra o
fonte de fora dele, parecendo isolado. Isolamento de mentira é pior que
isolamento nenhum, porque ninguém volta a conferir.

Isolar de verdade exigiria `pnpm install` por worktree (árvore nova de ~1 GB e
escrita no store compartilhado). Não fiz, e registro como **dívida do
ferramental**, não deste sprint: enquanto não houver um caminho barato, a regra
do B213 não é cumprível aqui.

**Mitigações efetivamente aplicadas** (as mesmas do gate 12, mais uma):

- o harness (`mutar.mjs`, no scratchpad da sessão) grava **uma** mutação, roda
  **um** comando e restaura o arquivo no `finally` do MESMO processo — nunca
  duas mutações vivas, nunca uma atravessando o fim do processo;
- `git status` conferido no início e no fim (acima);
- `git diff --stat a95acc5` ao fim da campanha: só os três arquivos do
  fortalecimento intencional. `grep` por resíduo (`MUTADO`, `Date.now())`) nos
  quatro diretórios mutados: **vazio**;
- suítes rodadas **em série** (B379).

---

## 1. O que foi exercido

### Suítes no fechamento (em série, contra `6dafa9c`)

| Pacote | Resultado | Baseline de 21/08 |
|---|---|---|
| `@repo/contracts` | **525** | 525 ✅ |
| `@repo/core` | **754** | 732 (+22) |
| `@repo/ui` | **97** | 97 ✅ |
| `apps/web` | **611** + 6 skipped | 582 + 6 (+29) |
| `@repo/db` (`RUN_DB_TESTS=1`) | **169**, **0 skipped** | 169 ✅ |
| `apps/admin` | **1229** | 1229 ✅ |

`pnpm lint`: **7/7** na raiz (inclusive `check-spec-tags` e o
`check-clinical-access` do `web`, que passou a varrer a camada nova).

⚠️ **`check-types` não roda pelo turbo nesta máquina**: `@repo/db#db:generate`
falha com `EPERM` no `query_engine-windows.dll.node` porque o `next dev` de
**outra sessão** segura o engine. É o sintoma ambiental já descrito no
`AGENTS.md`, e não derrubei servidor alheio. Contornado rodando `tsc --noEmit`
direto em cada pacote, que não depende do `db:generate`: **7/7 OK**
(`contracts`, `core`, `ui`, `db`, `web`, `admin`, `site`).

### Acceptance criteria, um a um

| Critério | Onde roda | Resultado |
|---|---|---|
| AC-3.1.1 tamanho 4.500–12.000 tokens, erro explica piso e teto | `pacote.test.ts` | ✅ 5.664 tokens estimados |
| AC-3.1.2 toda fatia com título, texto e `href` de rota que existe | `pacote.test.ts` | ✅ 22 fatias de ajuda, 20 rotas varridas |
| AC-3.1.3 cinco consultas-canário | `pacote.test.ts` | ✅ as cinco em primeiro lugar |
| AC-3.1.4 consulta sem correspondência devolve lista VAZIA | `pacote.test.ts` | ✅ **com ressalva 🟡 A1** |
| AC-3.2.1 4 papéis × 10 ferramentas, 40 asserções | `registry.test.ts` | ✅ tabela escrita à mão |
| AC-3.2.2 `__publica` com EXATAMENTE um item | `registry.test.ts` | ✅ teste de conjunto |
| AC-3.2.3 nenhuma ferramenta de estoque | `registry.test.ts` | ✅ |
| AC-3.2.4 executor recusa mesmo chamado direto | `registry.test.ts` | ✅ chama por fora do filtro |
| AC-3.2.5 `tools/` não importa `@repo/db` nem usa `withTenant` | `tools-estaticos.test.ts` | ✅ 4 furos declarados |
| AC-3.2.6 nenhum campo clínico no resultado | `data.test.ts` | ✅ **em runtime**, não por grep |
| AC-3.2.7 paciente de outro tenant é não-encontrado | `registry.test.ts` | ✅ |
| AC-3.2.8 todo resultado de leitura traz `href` | `data.test.ts` | ✅ **ver 🔵 A3** |
| AC-3.3.1 `SURFACES` fechado, 400 e não contexto vazio | `surfaces.test.ts` | ✅ as duas metades |
| AC-3.3.2 `financeiro.resumo` negado sem `read_all` | `surfaces.test.ts` | ✅ |
| AC-3.3.3 nada do cliente além de `id` e `params` | `surfaces.test.ts` | ✅ `.strict()` recusa o pedido |
| AC-3.4.1 `voz.md` com cinco traços em pares bom/ruim | `system-prompt.test.ts` | ✅ |
| AC-3.4.2 prefixo byte a byte idêntico entre cargos | `system-prompt.test.ts` | ✅ **reforçado após 🔴 M3** |
| AC-3.4.3 dois modelos de frase por registro | `system-prompt.test.ts` | ✅ parte humana em §4 |
| AC-3.4.4 a fatia de voz cabe no orçamento | `pacote.test.ts` | ✅ AC-3.1.1 segue verde com ela dentro |
| AC-3.4.5 quatro famílias de recusa | `system-prompt.test.ts` | ✅ |
| AC-3.4.6 regra da D127 no prefixo, com a pergunta escrita | `system-prompt.test.ts` | ✅ |

⚠️ **Correção da 1ª rodada do `evaluator`**: esta frase dizia *"são 21 criteria,
todos com teste que roda"*, e isso era **falso por um**. São **20 com trava
própria** e **1 coberto pela trava de outro**: o `AC-3.4.4` (a fatia de voz cabe
no orçamento) não tem nenhum teste carregando a tag — quem o prova é o teste de
tamanho do `AC-3.1.1`, porque `voz.md` entra em `FATIAS` e `textoDoPacote()`
percorre `FATIAS` inteira. A substância está provada; a contagem estava errada.
É a **quinta** ocorrência da família `@spec:`, por causa nova (criterion sem tag
em teste nenhum), e é o furo nº 3 que o `check-spec-tags.mjs` já declara no topo
— ele confere que toda tag está num `it(`, não que todo criterion tem tag.

O escopo acrescentado (contador de perdas) tem trava própria em
`perdas-de-medicao.test.ts`.

---

## 2. A campanha de mutação

> Régua da casa: **trava que não mata mutante é decoração.**

**Três rodadas. 17 mutações, 17 mortas ao fim.** A primeira rodada é a parte que
vale ler: **três mutantes sobreviveram**, e os três eram travas que o CÓDIGO
tinha e o TESTE não cobrava.

| # | Mutação | 1ª rodada | 2ª |
|---|---|---|---|
| M1 | a busca deixa de exigir termo discriminante | ☠️ **SOBREVIVEU** | MORTO |
| M2 | a busca volta a devolver o rabo de score baixo | ☠️ **SOBREVIVEU** | MORTO |
| M3 | o prefixo congelado passa a variar entre chamadas | ☠️ **SOBREVIVEU** | MORTO |
| M4 | some um dos quatro registros de cargo | MORTO | — |
| M5 | o gate duplo do executor cai (D102) | MORTO | — |
| M6 | a leitura espalha a linha do banco (`...p`) | MORTO | — |
| M7 | o schema da superfície deixa de ser `.strict()` | MORTO | — |
| M8 | superfície desconhecida cai em contexto vazio | MORTO | — |
| M9 | o caminho silencioso da N6 volta a não contar | MORTO | — |
| M10 | outro tenant volta a responder "sem permissão" | MORTO | — |
| M11 | `__publica` deixa de ser conjunto fechado | MORTO | — |
| M12 | a contagem de perdas para de somar | MORTO | — |
| M13 | a contenção de falha do executor cai | MORTO | — |
| M14 | a mensagem do erro de banco vaza para o modelo | MORTO | — |
| M15 | a leitura de paciente espalha a linha (D109) | MORTO | — |
| M16 | o mês volta a aceitar 13 (família B381) | MORTO | — |
| M17 | a superfície volta a aceitar mês 13 | MORTO | — |

### ☠️ Por que M1 e M2 sobreviveram, e a lição

O teste do AC-3.1.4 usava três perguntas: *"qual a capital da França?"*, *"me
explica a teoria da relatividade"*, *"qual a dose de amoxicilina…"*. **Nenhuma
delas tem sobreposição lexical com o corpus.** Elas voltam vazias porque nenhum
termo existe no pacote — **não** por causa do corte por frequência nem do corte
relativo, que eram justamente o que o docblock alegava estar sendo testado.

O teste passava por um motivo mais fraco do que o que ele afirmava. Entrou
*"me fala da clínica"*, que casa **só** por termo presente em mais da metade das
fatias, e uma asserção de que a pergunta com UMA resposta certa volta **sozinha**.
Os dois mutantes morrem agora.

### ☠️ Por que M3 sobreviveu, e esta é a mais séria

A trava do AC-3.4.2 comparava duas chamadas seguidas de `montarSystemPrompt()`.
A mutação `PREFIXO_CONGELADO + Date.now()` **devolve a mesma coisa duas vezes
dentro do mesmo milissegundo** — o teste passava verde com o cache de prompt já
morto, e teria passado ou falhado conforme o relógio. Uma trava cujo veredito
depende de timing não é trava.

O que entrou no lugar prova o que o desenho realmente promete:

1. **a aridade da função** (`montarSystemPrompt.length === 0`) — uma função sem
   parâmetro não tem como variar por papel, que é o defeito que a D107 teme;
2. **relógio dublado** (`vi.setSystemTime` entre as duas chamadas) — mata
   qualquer variação por tempo, deterministicamente.

---

## 3. Achados

### 🟡 A1 — a busca lexical devolve fatia para pergunta de conversa fiada

**Medido**, não suposto. Distribuição do score do primeiro resultado:

| Perguntas legítimas | Score | Perguntas fora de assunto | Score |
|---|---|---|---|
| "como abro um chamado de suporte?" | 8,69 | "obrigado pela ajuda" | **4,06** |
| "como configuro o repasse do profissional?" | 7,51 | "bom dia tudo bem" | 2,31 |
| "o recibo substitui a nota fiscal?" | 5,88 | "me conta uma piada" | 1,50 |
| "não consigo assinar" | **2,48** | "o sistema é bom?" | 1,37 |

☠️ **As classes se sobrepõem**: a pior pergunta legítima (2,48) pontua MENOS que
a melhor pergunta fora de assunto (4,06). **Um piso absoluto de score não separa
as duas** — foi por isso que não coloquei um: seria um número escolhido para o
teste passar, que quebraria na primeira fatia nova.

*"me conta uma piada"* devolve `inicio, franquia-de-ia, financeiro`, porque
"conta" é palavra de negócio neste produto ("contas a vencer"). O mesmo vale
para "dia" e "sistema".

**O que foi tentado e medido como NEUTRO**: acrescentar cortesia às palavras
vazias ("bom", "obrigado", "tudo", "bem", "favor"…). Os `n` e os ids do topo
ficaram **idênticos**. Registro isso para ninguém achar que foi a correção: **o
resíduo é estrutural da busca lexical, não de lista de palavras.**

**Por que não bloqueia o gate**: a defesa contra responder besteira não é a
busca, são três camadas que estão de pé e testadas — a regra de escopo da D127
no prefixo congelado (AC-3.4.6), a fatia de recusa com a família "fora de
assunto" (AC-3.4.5), e o fato de `buscar_ajuda` devolver fatia **não obrigar** o
modelo a usá-la. A busca erra para o lado de oferecer contexto demais, e quem
decide não usá-lo é o prompt.

**Fica aberto para o sprint 4**, quando houver laço de verdade: exercitar o
entregável com essas perguntas e ver o que a assistente **responde**, que é a
única medida que importa. Não abri ID no `BUGS.md` — é achado que nasce dentro
do sprint e cuja evidência mora aqui.

### 🔵 A2 — o AC-3.2.8 diz "as 11" e o catálogo tem 10

Resíduo anterior à D118, que cortou estoque e derrubou o catálogo de leitura de
11 para 10. O próprio AC-3.2.1 já diz "todas as 10". O teste **deriva da lista
real** em vez de fixar o número, então não envelhece de novo. Corrigir o texto
do critério é trabalho do `sincronizar-docs`.

### 🔵 A3 — `href` provado na camada, não na borda

O AC-3.2.8 pede que todo resultado de leitura traga `href`. O teste roda as nove
funções de leitura contra um dublê e confere o `href` de cada item. **O que ele
não cobre** é o caminho de serialização até o modelo, que não existe ainda (o
laço é o sprint 4). Declarado para não parecer cobertura maior do que é.

---

## 4. A parte humana do AC-3.4.3 (conferida à mão, como a SPEC manda)

O critério pede que os registros de cargo sejam **distinguíveis**: trocar o
rótulo entre dois deixa o texto errado. Conferido lendo:

- **Gestão** → *"A queda está toda em retornos que não foram remarcados."*
  Sob **Recepção** fica errado, e não por estilo: a recepção **não tem
  `financeiro:read_all`**, então esse agregado não existe para ela. A troca
  quebra contra a matriz de permissões, não contra o gosto de quem lê.
- **Recepção** → *"Quer que eu já deixe o lembrete pronto?"* Sob **Profissional
  de saúde** fica errado: oferecer tarefa de recepção a quem atende é o tipo de
  sugestão que faz o produto parecer que não sabe com quem fala.
- **Gestão e atendimento na mesma pessoa** → *"8 amanhã, R$ 12.400 no mês, 8%
  abaixo de julho."* Sob qualquer um dos outros três fica errado: junta os dois
  mundos numa linha, que é exatamente o que só o composto autoriza.

✅ Os quatro sobrevivem à leitura. Nenhum é enfeite.

---

## 5. O que este gate NÃO cobriu

- **O entregável exercido de verdade.** O sprint 2 ensinou que exercer o
  entregável acha o que teste nenhum acha (foi assim que apareceram quatro bugs,
  dois de dinheiro). Aqui não há laço nem rota — os dois são o sprint 4 —, então
  o que existe é o stub e as peças. **Isto é limite real deste gate**, e a
  primeira coisa a fazer no sprint 4 é conversar com a assistente de verdade.
- ~~**RLS exercido pela ferramenta.**~~ **FECHADO na 2ª rodada** (achado E3 do
  `evaluator`): as dez ferramentas passaram a rodar contra o Neon de dev em
  `test/assistant-ferramentas.db.test.ts`, atrás de `RUN_DB_TESTS=1`.
- **Cache de prompt medido.** O AC-3.4.2 prova que o prefixo não varia; que o
  provedor de fato o cacheia (`cache_read_input_tokens > 0` na segunda chamada)
  é o teste de bancada que a D107 marca para o **sprint 8**.

---

## 2ª rodada — 21/08/2026, depois da reprovação do `evaluator`

**Veredito atualizado**: 🟢, agora contra o commit **`946db0b`**.

**`git status` da 2ª rodada** — ☠️ **registrado TARDE, e a falha é o achado N1.**
A obrigação nº 1 do B213 (registrar o `git status` do início E do fim) foi
cumprida na 1ª rodada e **esquecida na 2ª** — e foi exatamente nessa janela que
um `git add docs/` varreu para dentro de um commit meu os dois arquivos da
`SPEC-ICP-CERTILLION`, que **são de outra sessão** e que estes mesmos relatórios
declaram como não tocados. O commit foi refeito sem eles, com o conteúdo dos dois
conferido byte a byte como intacto (`git hash-object` igual antes e depois).
A disciplina que teria pego isso é a que eu não segui.

Estado ao fim da 2ª rodada, agora conferido: só `docs/specs/SPEC-ICP-CERTILLION.{json,md}`
modificados e **não commitados**, de outra sessão, não tocados.


O `evaluator` reprovou a 1ª rodada com três bloqueadores. **Nenhum deles era
sobre os acceptance criteria** — os 20 taggeados rodavam verdes e continuam. Os
três eram sobre escopo e sobre uma classe de entradas que ninguém tinha tocado.
Todos foram conferidos por sonda própria antes de qualquer correção, e os três
se confirmaram.

| Achado | O que era | Onde foi parar |
|---|---|---|
| **E1** | a fiação do `deepseek-intent` era escopo do sprint 3 e não foi entregue | implementada (`fbfd7fd`), por decisão do dono |
| **E2** | `SUPERFICIES["__proto__"]` devolvia o prototype e a chave respondia **403** em vez de 400 | corrigido (`3612574`) |
| **E3** | as 10 ferramentas nunca tocaram um Postgres | provado contra o Neon de dev (`946db0b`) |

### Suítes ao fim da 2ª rodada

| Pacote | 1ª rodada | 2ª rodada |
|---|---|---|
| `@repo/contracts` | 525 | **525** |
| `@repo/core` | 754 | **764** |
| `@repo/ui` | 97 | **97** |
| `apps/web` | 611 + 6 skipped | **622, 0 skipped** com `RUN_DB_TESTS=1` |
| `@repo/db` | 169 | **169** |
| `apps/admin` | 1229 | **1229** |

`pnpm lint` 7/7. `tsc --noEmit` limpo por pacote.

### A campanha, agora em 22 mutações

Entraram M16–M22b. **E uma delas expôs um defeito no próprio harness**: o M22
apontava para um arquivo de teste que eu não tinha escrito, o `vitest` saiu 1 —
e o harness contou como **mutante morto**. Kill falso.

☠️ **A régua vale para a ferramenta também.** O harness ganhou uma linha de base:
ele roda o comando SEM mutação primeiro, e se já falhar, reporta `ERRO` em vez de
cantar vitória. Sem isso, um relatório de gate pode afirmar que existe trava onde
não existe — que é a mesma classe do M1/M2/E2, agora um nível acima.

O que ficou no lugar do M22 é melhor que um teste: `buildIntent` passou a exigir
o contexto de consumo como parâmetro **obrigatório**, com `null` sendo escolha
escrita. Quem esquecer não compila. É a mesma ideia do `can()` que mora na
fábrica dos executores: garantia estrutural em vez de memória.
