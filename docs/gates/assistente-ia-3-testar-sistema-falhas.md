# Gate `testar-sistema:falhas` — sprint 3 da `SPEC-ASSISTENTE-IA`

**Data**: 21/08/2026 · **Veredito**: 🟢 **PASSOU**, contra o commit **`6dafa9c`**
(branch `feat/assistente-ia-s3-conhecimento-voz-ferramentas`, base `dev` em
`11471e9`).

> ⚠️ O veredito vale contra **aquele commit**. Dois achados 🟡 nasceram NESTE
> gate e foram corrigidos DENTRO dele — os commits `7522c88` e `e8ccdb9` são a
> correção, e é por isso que o veredito nomeia o último.

**`git status`** no início e no fim: só os dois arquivos da
`SPEC-ICP-CERTILLION`, que são de outra sessão e não foram tocados.

Isolamento de árvore: ver a §0 do relatório de
[`testar-sistema:features`](assistente-ia-3-testar-sistema-features.md) — a
razão de o `git worktree` não ter sido usado é a mesma, e está escrita lá.

---

## 1. O que foi sabotado

Cada linha abaixo foi **executada**, não imaginada. As que viraram trava
permanente estão marcadas.

| # | Cenário | O que aconteceu | Veredito |
|---|---|---|---|
| C1 | Banco fora do ar durante a ferramenta | a exceção **ATRAVESSAVA** o executor | 🟡 **F1**, corrigido |
| C2 | Erro do banco com nome de tabela na mensagem | ia inteiro para quem chamou | 🟡 **F1**, corrigido |
| C3 | `periodo: "2026-13"` | aceito, **rolava para janeiro/2027** | 🟡 **F2**, corrigido |
| C4 | `periodo: "2026-99"` | aceito, **rolava para março/2034** | 🟡 **F2**, corrigido |
| C5 | `dias: 9999` em `contas_a_vencer` | `invalid_args` | ✅ |
| C6 | Papel `""` (sessão sem papel) | catálogo = `["buscar_ajuda"]` | ✅ |
| C7 | Papel `"ROOT,SUPERUSER"` (inventado) | catálogo = `["buscar_ajuda"]` | ✅ |
| C8 | Papel `""` chamando `resumo_financeiro` direto | `forbidden` | ✅ |
| C9 | Busca com string vazia / só espaço | `[]` | ✅ |
| C10 | Busca com 5.000 caracteres | `[]`, sem estourar | ✅ |
| C11 | Busca só com símbolos (`!@#$%…`) | `[]` | ✅ |
| C12 | Superfície com `data: "9999-99-99"` | `400`, parâmetros inválidos | ✅ |
| C13 | Superfície `__proto__` / `constructor` / `toString` | recusadas | ✅ **trava** |
| C14 | Provedor devolve 200 **sem** bloco de uso | **era silêncio total** | ✅ **corrigido no escopo** |
| C15 | Provedor devolve 200 com bloco de uso **vazio** | contado | ✅ **trava** |
| C16 | `INSERT` revogado (sink lança) | contado, uma linha de log | ✅ **trava** |
| C17 | Adapter sem contexto de consumo | **não** conta perda | ✅ **trava** |

C6 e C7 merecem uma frase: o catálogo de um papel desconhecido não é vazio, é
**exatamente a ferramenta pública**. Isso é o menor privilégio funcionando —
`buscar_ajuda` não toca dado de clínica, então quem não tem papel nenhum ainda
consegue perguntar como o produto funciona, e nada além disso.

---

## 2. Os dois achados 🟡, e por que os dois eram do tipo silencioso

### 🟡 F1 — a falha de uma ferramenta derrubava a conversa inteira

**Sintoma medido**: `lerFichaDoPaciente` lançando (banco fora, tabela sem grant,
constraint nova) fazia a exceção **atravessar** `executarFerramenta` e sair para
quem chamou. O laço do sprint 4 morreria junto, e o usuário veria a conversa
acabar no meio.

☠️ **E havia um sinal disso no próprio código, que eu não li**: o tipo
`MotivoDeRecusa` declarava `"failed"` e **nenhum caminho o produzia**. Um estado
declarado e inalcançável é sempre uma pergunta que não foi respondida.

**Corrigido** em `definirExecutor`: o handler roda dentro de `try/catch`, o erro
vai para o log com o nome da ferramenta, e o resultado é
`{ok:false, reason:'failed'}`.

⚠️ **A mensagem do erro NÃO viaja para o modelo**, e isso é decisão de
segurança, não de estilo: erro de banco carrega nome de coluna e, às vezes, o
valor que falhou. É a mesma família da regra permanente do `AGENTS.md` sobre
nunca embutir o corpo do erro do provedor (B373). Há trava afirmando que a
string `"relation"` não aparece no resultado.

Mutação **M13** (tirar o `try/catch`) e **M14** (vazar a mensagem): as duas
morrem.

### 🟡 F2 — mês que não existe virava o faturamento de outro mês

**Este é o pior dos dois**, porque não parece falha.

O schema de `periodo` era `^\d{4}-\d{2}$`, que aceita `2026-13`. Medido:

| Entrada | O que `zonedMonthRange` devolvia |
|---|---|
| `2026-08` | 01/08/2026 a 31/08/2026 ✅ |
| **`2026-13`** | **01/01/2027 a 31/01/2027** |
| **`2026-99`** | **01/03/2034 a 31/03/2034** |
| `9999-99` | lança "mês inválido" |

☠️ **Não é um erro, é uma resposta errada com cara de certa.** A ferramenta
devolveria o faturamento de **janeiro de 2027** e a assistente o diria com a
mesma confiança de quando acerta. Quem pergunta "como foi 2026-13" digitou
errado; quem **recebe um número** acredita.

É a família do **B381/F2** do gate de falhas do sprint 2, onde o mesmo defeito
custava um relatório esquisito no admin. Aqui custa um número de dinheiro dito
em voz alta para o dono da clínica.

**Corrigido nas DUAS portas**: o `MesSchema` do catálogo
(`@repo/contracts/assistant-tools`) e o `params` da superfície
`financeiro.resumo`. Fechar só uma deixaria a outra aberta, e as duas chegam ao
mesmo resolvedor.

Mutações **M16** e **M17** (voltar o regex frouxo nas duas portas): as duas
morrem.

☠️ **E a reincidência é o achado de verdade.** A **B381** foi **corrigida em
20/08/2026** no `ai-usage-report.mts`, com trava e mutação matando 6. **Um dia
depois**, o MESMO mecanismo — `\d{2}` casando a forma e não a faixa — nasceu de
novo, em outro arquivo, escrito por quem tinha acabado de ler o relatório onde
a B381 estava descrita.

O conserto de 20/08 foi local ao script do relatório, e não podia ser outra
coisa. O que faltava era a **regra**, e é por isso que ela entrou no
"Não repetir" do `AGENTS.md` neste fechamento, citando as duas ocorrências.

---

## 3. O contador de perdas: o que mudou de barulho

Escopo que a SPEC ganhou depois de escrita, vindo dos achados 🟡 F4/F5 e 🔵 N6
do gate de falhas do **sprint 2**. A tabela é o antes e o depois:

| Caso | Antes | Agora |
|---|---|---|
| `usageMetadata` presente e **vazio** | `warn` | conta + `error` com `tipo` |
| `usageMetadata` **ausente** | ☠️ **silêncio total** | conta + `error` com `tipo` |
| Gravação recusada pelo banco | `error` sem `tipo` | conta + `error` com `tipo` |
| Adapter sem contexto de consumo | nada | **nada** (correto) |

☠️ **A defesa estava no lugar menos provável**, e é essa a frase que resume o
achado N6: o caminho que não avisava nada era justamente "o provedor parou de
mandar o bloco de uso", que é o modo de falha realista de uma atualização de
API. O que avisava era o bloco presente e vazio, que é o caso raro.

**Uma decisão de desenho tomada aqui**: o contador é o **único** log da perda. O
`log.error` que já existia no `catch` do `reportarConsumo` foi **dobrado para
dentro** dele, com os mesmos campos mais o `tipo`. Dois registros do mesmo fato
inflam qualquer contagem feita em cima do log e fazem um alerta disparar em
dobro, que é o caminho curto para o alerta ser desligado. Isso mudou a mensagem
de um teste existente (`usage-sink.test.ts`), e a mudança está anotada lá com o
motivo.

⚠️ **Limite declarado, e ele é real**: o contador é **de processo**. Em
serverless cada instância tem o seu e ninguém soma os de todas. Ele não é um
painel — é o que torna a perda **alertável**, porque toda perda passa a emitir
`log.error` com nome de evento estável em vez de sumir. Somar de verdade é
trabalho de quem tiver o painel de custo na frente (sprint 7), e o caminho é a
linha de log, não a variável.

---

## 4. Diagnóstico de arquitetura

🟢 **Faixa verde**, com os mesmos dois gatilhos que o sprint 2 nomeou para a
amarela — e um deles **saiu** desta rodada:

| Gatilho da 🟡 | Estado |
|---|---|
| (a) a latência do banco entra no orçamento de **resposta ao usuário** | **continua pendente**, com data: o sprint 4, cuja rota de streaming responde em tempo de conversa e não dilui os 8 s do 🟡 F4 |
| (b) a taxa de perda deixa de ser observável | ✅ **fechado nesta rodada** pelo contador |

**O que o sprint 4 herda**, e está escrito para não se perder: além do contador,
o sink precisa de um **orçamento de tempo explícito**. O F4 do sprint 2 mediu
8.295 ms com o banco travado, e o timeout de 5 s do Prisma **não corta**. Numa
rota de streaming isso não fica diluído como ficava no worker.

---

## 5. O que este gate NÃO cobriu

- **Rede real com o provedor.** Não há laço nem rota neste sprint; o que existe
  é o stub roteirado. Falha de provedor (429, 5xx, timeout, resposta cortada) é
  cenário do sprint 4.
- **Concorrência.** Duas conversas do mesmo tenant ao mesmo tempo, ou a mesma
  pessoa em duas abas, dependem do laço e da tabela de thread — sprint 4.
- **Carga.** Sem rota, não há o que medir. O único teto exercido é o de linhas
  por ferramenta (100 na agenda, 50 em contas, 20 nas demais), que existe porque
  o resultado vira **token** no prompt.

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
