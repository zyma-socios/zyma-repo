# Gate `testar-sistema:falhas` — Sprint 2 da **SPEC-PRE-PENTEST** (Fuso em São Paulo)

> ⚠️ Pasta compartilhada: `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`. Este `2-` é
> da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 2 (cenários de falha)
- **Árvore**: branch `fix/pre-pentest-s1-corridas-do-suporte`, sobre `7a7357b`
- **Método**: mutação de cada metade em separado, bordas de mês varridas hora a
  hora, e sonda de banco antes de mudar a regra.
- **Veredito**: 🟢 **PASSA** — nenhum achado bloqueante. O gate vale pelo que
  **descartou** (§3) e por uma trava que **quase nasceu inútil** (§2).

> **`gates_razao` da SPEC**: *"`falhas` porque as bordas de mês são o caso
> limite."* É disso que este relatório trata.

---

## 0. O que "falhar bem" significa AQUI

| # | Estrago | Por que dessa gravidade |
|---|---|---|
| 1 | **Consulta debitada do mês errado** | a clínica perde uma consulta de um mês que não começou. É franquia, não relatório — muda o que ela PODE fazer |
| 2 | **Lançamento classificado no mês errado** | o livro-caixa decide repasse entre sócios. O número sai PLAUSÍVEL, e só é questionado depois de três pessoas terem decidido em cima dele |
| 3 | **Receita do Stripe no mês seguinte** | o mês que recebeu o dinheiro aparece menor, e não há como notar olhando a tela |
| 4 | **Janela absurda calculada em silêncio** | `"0050-03"` varrendo março de 1950, gravado na trilha como se alguém tivesse pedido (é o B174) |

---

## 1. As bordas, varridas

### 1.1 A borda do mês, hora a hora (`fuso.test.ts`)

Não um instante: a **faixa** que o B352 nomeia. 31/08 às 21h, 22h e 23h de
Brasília (= 1º/09 às 00h, 01h e 02h UTC) — todas em `2026-08`. E 1º/09 às 00h de
Brasília (= 03h UTC) já em `2026-09`. O espelho existe de propósito: sem ele, uma
função que devolvesse "sempre o mês anterior" passaria no caso principal.

### 1.2 O fuso do processo não pode mudar a resposta

Quatro fusos, incluindo dois do outro lado da linha internacional da data
(`Asia/Tokyo` +09, `Pacific/Honolulu` −10). A mesma resposta nos quatro.

⚠️ **E há uma sonda provando que os fusos escolhidos DISCORDAM entre si** no
`Date` cru. Sem ela, o bloco poderia estar medindo nada — e "nada" se disfarça
de cobertura com facilidade.

### 1.3 As duas bordas do livro-caixa (`financeiro-acoes.test.ts`)

Dia 1º não vaza para trás; último dia não vaza para frente; receita do Stripe às
22h do dia 31 cai em agosto. Os três pelo caminho da action, com o dublê de
banco.

### 1.4 O período que não existe

`"2026-13"`, `"2026-00"` e `"0050-03"` passaram a ser **recusados com erro
nomeando o valor**, em vez de produzirem janela plausível. Os dois testes que
**afirmavam** o transbordo foram virados — eles documentavam o comportamento do
`Date.UTC` como lembrete, e o lembrete continua válido em outra forma: a
validação de borda segue obrigatória, e agora quem esquecer descobre na hora.

---

## 2. ⚠️ A trava do critério 8 quase nasceu inútil — e o registro é o ponto

A trava (`scripts/check-fuso.mjs`) foi calibrada **contra o repositório**, em
três voltas:

| Volta | Regex do offset em ms | Achados | Veredito |
|---|---|---|---|
| 1 | `\d+ * 60 * 60 * 1000` | **24** | todos legítimos — `24 * 60 * 60 * 1000` é um dia, `90 * 24 * …` são noventa dias |
| 2 | `[23] * 60 * 60 * 1000` | 11 | ainda pegava `2 * 60 * 60 * 1000`, que aqui é duração (janela de SLA, cupom vencido "duas horas atrás") |
| 3 | `3 * 60 * 60 * 1000` + `10800000` | 3 | os três reais, tratados |

Mesma história no `Date.UTC`: a leitura literal do critério ("com componente de
HORA") reprovava 4 arquivos que constroem instante de fixture
(`Date.UTC(2026, 7, 11, 14, 30)` é um carimbo às 14h30, não fuso). A mira ficou
em `Date.UTC(..., 3)` — a **ancoragem** que era o `saoPauloMonthStartUtc`.

**Por que isso está num relatório de falhas:** trava que grita no legítimo é
trava que alguém desliga na primeira semana, e aí não sobra nenhuma. O custo do
recorte está declarado no próprio script: um offset de **duas** horas escrito à
mão (o que São Paulo teve até 2019) passa. É o preço de não gritar no legítimo.

⚠️ **Desvio de leitura literal da SPEC**, declarado aqui e no código.

### 2.1 A trava prova que reprova

| Sabotagem | Resultado |
|---|---|
| `getTimezoneOffset(` em código | ✅ reprova, exit 1 |
| `3 * 60 * 60 * 1000` em código | ✅ reprova |
| `Date.UTC(y, m-1, 1, 3)` em código | ✅ reprova |
| `-03:00` em string de data | ✅ reprova |
| **os mesmos quatro SÓ EM COMENTÁRIO** | ✅ **passa, exit 0** |
| árvore limpa | ✅ passa |

O último par é a lição do **B345** aplicada ao contrário: os docblocks deste
sprint EXPLICAM os padrões proibidos, então uma varredura ingênua reprovaria
justamente os arquivos consertados. O script tira comentários antes de casar.

---

## 3. ⚠️ O que este gate DESCARTOU

### 3.1 Uma bancada que media a condição ausente

A primeira medição do B119 fora do Next deu "sobra 0" com a caixa **sem teto
nenhum**: `max-h-[420px]` não existe no CSS compilado, porque o Tailwind v4 só
gera classe presente no fonte. Eu teria concluído "não reproduz" com a condição
do defeito ausente. Pego pelo `getComputedStyle` antes de acreditar no número.

### 3.2 Uma mutação inválida (a segunda deste ciclo)

Reverter `intervaloDoPeriodo` por `git checkout` deixaria o arquivo importando
`nextLastMessageAt`… — não, esse foi o sprint 1. Aqui o análogo: a primeira
tentativa de medir a metade da GRAVAÇÃO usou os testes de action, que semeiam o
banco com o helper e **nunca passam pelo diálogo**. Reverter a gravação não
derrubava nenhum deles. Vermelho ausente pelo motivo errado é tão enganoso
quanto vermelho presente pelo motivo errado — e foi o que motivou o arquivo
novo `financeiro-gravacao-fuso.test.tsx`.

### 3.3 Um "flake" que não foi aceito como flake

`playbook.test.ts` reprovou **1 vez em 4** execuções da suíte cheia, e passou
isolado. Em vez de reexecutar até ficar verde, a causa foi identificada: o caso
faz `await import("@repo/core/adapters")` (Stripe + Anthropic + AWS + Deepgram)
**dentro do corpo do teste**, e sob carga o arquivo levou 3287ms — perto do
timeout padrão de 5s. Registrado como **B354**, com o conserto proposto (subir o
import para o topo, uma vez por suíte).

⚠️ **Não afirmo que é pré-existente**: o sprint acrescentou 2 arquivos de teste
ao `apps/admin`, e mais carga em paralelo pode ter sido o que tombou.

---

## 4. A sonda de banco — antes de mudar a regra

O `gaps_conhecidos` da SPEC exige conferir se há período gravado errado **antes**
de a regra mudar. `packages/db/scripts/sonda-periodo-franquia.mts` (só-leitura)
rodou contra dev: `AiUsageEvent` e `UsageCounter` **vazias**, sem backfill.

⚠️ **A sonda quase deu um falso negativo, e a defesa está dentro dela.** As duas
tabelas têm `FORCE ROW LEVEL SECURITY`; a conexão do `.env` é a do `zyma_app`,
NOBYPASSRLS, e sem `app.current_tenant` um `SELECT` devolve **zero linhas**. Uma
sonda ingênua imprimiria "✅ vazia, nada a reparar" com a base cheia. Ela agora
descobre o papel primeiro e, sem `BYPASSRLS`, **varre tenant a tenant** — foram
22 — e só afirma "vazio" depois de provar que havia como ver.

**Achado de passagem**: `UsageCounter` **não tem `createdAt`**. Não dá para
auditar o período dele isoladamente; um reparo futuro tem de ser recalculado a
partir do `AiUsageEvent`. Está escrito na sonda e no B352.

---

## 5. O que NÃO foi coberto

- **Corrida entre escrita de franquia e virada de mês** (uma consulta iniciando
  às 23:59:59 e debitando às 00:00:01). O débito é atômico no worker e a chave é
  o `draftId`; a janela existe mas não foi exercida. Registrado como não medido.
- **Carga e stress** (passos 3 e 4).
- **Build de produção** para o B119 — perdeu urgência, já que não reproduz nem
  em `next dev`.
