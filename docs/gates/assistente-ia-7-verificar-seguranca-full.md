# Gate `verificar-seguranca:full` — Sprint 7 da `SPEC-ASSISTENTE-IA`

> Rodado em 23/08/2026. Escopo `full` porque o sprint abre uma leitura
> **cross-tenant** do consumo de toda a base, escreve uma tabela nova e integra
> um serviço externo novo (Banco Central). ⛔ Prefixo `assistente-ia-7-`.

## Veredito

🟢 **PASSA** — **1 achado 🔴 CORRIGIDO** (pré-existente, encontrado ao construir
a feature), **2 achados 🟡 CORRIGIDOS** e **1 🔵 registrado**.

## O alvo NOMEADO deste gate, e ele é da D153

A D153 trocou uma view por `groupBy` direto na TABELA de chamadas. A view era um
objeto **estreito**: não tinha como devolver `refId` nem que alguém pedisse. Com
`groupBy`, a tabela inteira fica ao alcance, e a estreiteza passa a depender de
disciplina.

`refId` é o id do rascunho, do registro importado ou da mensagem — a chave que
liga uma linha de custo a um **ato clínico** de uma clínica específica.

**Provado, contra o Postgres**: `ia-leitura.db.test.ts` semeia cinco linhas com
`refId` preenchido (`draft_1`, `msg_1`, …), chama `readPainelDeIa` e assere que
o JSON do resultado **não contém** `refId` nem nenhum dos valores. Nenhum `by`
do bloco inclui `refId`; nenhuma consulta ali é `findMany` sobre `AiCallUsage`.

🟢 **A estreiteza voltou a ser estrutural**, e não uma promessa.

## Achado S1 🔴 — o teto de gasto podia ser DESLIGADO por um caractere (CORRIGIDO)

**Pré-existente**, em `apps/web/lib/ai-usage.ts`, desde o sprint 4.

```ts
if (!Number.isFinite(n) || n < 0) return null;   // ← aceitava "0"
```

Com `ASSISTANT_MONTHLY_BUDGET_CENTS=0`, `tetoDoMesEmCentavos()` devolvia `0`, e
`tetoGlobalCruzado` faz `micros >= teto * 10_000` → **sempre verdadeiro**. O
assistente ficava desligado para **toda clínica**, em silêncio, sem log e sem
erro.

☠️ **O comentário imediatamente acima da guarda dizia estar impedindo
exatamente isso**: *"Zero significaria 'teto zerado' e desligaria o assistente
para todo mundo por causa de um erro de digitação numa env"*. A prosa estava
certa e o código não a cumpria.

⚠️ **Não havia teste nenhum sobre aquela função.** É por isso que atravessou
cinco sprints com a suíte verde.

**Conserto**: a regra saiu para `@repo/contracts` (`tetoMensalEmCentavos`), com
`<= 0` → `null`, e com trava própria. A mutação de volta para `n < 0` mata dois
casos. ⚠️ E a mudança de endereço não é cosmética: o painel do admin passou a
MOSTRAR o mesmo teto, e uma segunda leitura da env escrita do outro lado teria a
mesma cara e não a mesma regra — o painel afirmaria "62% do teto" sobre um teto
diferente do que decide derrubar o produto. **Vai como B417.**

## Achado S2 🟡 — a data do preço caía no dia ANTERIOR (CORRIGIDO)

Achado pela trava `check-fuso.mjs` do lint da raiz, em **três** pontos do diff:
`ptax.ts`, `actions/ai.ts` e `preco-dialog.tsx`, todos com
`new Date(`${dia}T00:00:00.000Z`)`.

Meia-noite UTC é **21h do dia anterior** em São Paulo. Consequências reais:

- a linha de preço afirmaria uma cotação de ontem (B9);
- pior: `effectiveFrom` em meia-noite UTC faria "passa a valer em 1º de
  setembro" alcançar as chamadas das **três últimas horas de 31 de agosto** — o
  custo de um mês FECHADO mudaria por causa de um preço cadastrado para o mês
  seguinte.

⚠️ **E o argumento que eu tinha escrito no código para justificar o UTC estava
errado**: dizia que era melhor porque `precoVigenteEm` compara com o instante da
chamada gravado em UTC. Verdade e irrelevante — os dois são instantes absolutos.
O que muda é ONDE cai a fronteira.

**Conserto**: `inicioDoDiaNoFusoDoNegocio` (D77) nos três pontos. E o **contrato
passou a transportar o dia como STRING**, não como `Date`: um `Date` ali
significaria que alguém o construiu, e o único candidato é o navegador. A
conversão acontece num lugar só, no servidor. Trava no contrato
(`ai-painel.test.ts`) recusa um `Date` no campo.

## Achado S3 🟡 — a tabela nova nascia gravável pelo runtime (CORRIGIDO)

`AiSpendAlert` nasceu **depois** de `20260721000001_app_role_grants`, cujo
`ALTER DEFAULT PRIVILEGES` concede SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em
toda tabela nova. É a **décima segunda** ocorrência da classe neste repositório.

**Fechado na MESMA migration que cria a tabela** (`20260823120000`), com
`REVOKE UPDATE, DELETE` — e é a segunda vez na história do repo que o muro é
previsto antes da tabela existir (a primeira foi `AiModelPrice`).

Por que só UPDATE e DELETE:
- **INSERT fica**: é o runtime que soma o gasto e descobre a travessia. Barrá-lo
  quebraria a feature inteira.
- **SELECT fica**: responde "este limiar já disparou este mês?".
- **UPDATE e DELETE saem**: um runtime que pudesse APAGAR a linha de "já avisei"
  mandaria o e-mail a cada chamada; um que pudesse EDITÁ-LA marcaria um aviso
  que nunca saiu como enviado. **Idempotência que se pode desfazer não é
  idempotência.**

**Verificado contra o banco de dev**, não só no arquivo:

```
pnpm db:check-grants
  ✓ AiSpendAlert   SELECT, sem UPDATE/DELETE
  OK: nenhuma tabela de leitura está gravável por zyma_app.
```

E a parede **reprovou um teste meu**, o que é a melhor prova que há: a primeira
versão do `ai-spend-alert.db.test.ts` limpava com o papel do app e apanhou de
`42501: permission denied for table AiSpendAlert`.

⚠️ A tabela também entrou em `TABELAS_SO_LEITURA` — cobrado mecanicamente pelo
`append-only-tem-muro.test.ts`, que lê a palavra "APPEND-ONLY" do `schema.prisma`
e exige a entrada.

## O que mais foi conferido — e passou

| item | como | resultado |
|---|---|---|
| autorização em toda action nova | `requireAdminContext` nas 3 actions de `ai.ts`, FORA de `try/catch` | 🟢 5 ocorrências; `ia-borda-auditada.test.ts` prova o portão |
| limite de chamadas | `rateLimit` nas 3 | 🟢 e a busca de PTAX usa o teto de ESCRITA, porque bate num terceiro |
| auditoria fail-closed | invariante 8 | 🟢 provado pela ORDEM das operações, não por leitura |
| SQL cru no diff | varredura | 🟢 zero (o `check-admin-access` barra no admin) |
| corpo de erro do provedor | `check-provider-error-body` + caso próprio | 🟢 só o NÚMERO do status vai ao log; asserção de que o corpo não vaza |
| dado clínico | `check-clinical-access` | 🟢 nenhuma leitura fora de `clinical-access.ts` |
| PHI no e-mail do alerta | invariante 5 + `AC-7.4.6` | 🟢 quatro números da empresa; asserção de ausência (com o limite dela declarado) |
| GRANT × código do painel | `check-grants-vs-code` | 🟢 os 28 alvos concedidos |
| escrita de preço | GRANT `SELECT, INSERT` sem `UPDATE`/`DELETE` | 🟢 os DOIS lados: banco **e** tela, com teste para cada |

## 🔵 Registrado, não corrigido

- **A origem da cotação (`ptax`/`manual`) vem do CLIENTE.** Parece frouxo e não
  é: o campo existe para quem AUDITA distinguir "buscada" de "digitada", não é
  controle de acesso. Quem tem sessão de admin já pode inserir o preço que
  quiser; mentir na origem não abre porta que a inserção já não abrisse. A razão
  está escrita na action, para ninguém "consertar" isso movendo a decisão para o
  servidor e achando que fechou um furo.

## O que este gate NÃO cobre

- **o papel `zyma_admin` de produção.** Em dev o painel roda como
  `neondb_owner`; um caso que passe localmente passa **por ser owner**. O
  BYPASSRLS de produção é conferido pelo arquivo de grants
  (`grants-dos-modulos-estreitos.test.ts`), não por execução — e ⛔ nenhum
  relatório deste sprint deve afirmar o contrário.
- ⚠️ **E há uma consequência disso que vale ouro para a próxima sessão**: a
  primeira versão do `ia-leitura.db.test.ts` carregou o `.env` do `packages/db`
  (papel `zyma_app`) em vez do `.env.local` do admin. `AiCallUsage` tem RLS, e
  **tudo leu ZERO — sem um único erro**. É literalmente o parágrafo que o
  `apps/web/lib/ai-usage.ts` escreveu sobre o teto de gasto. Papel errado nesta
  tabela não dá 403: dá silêncio.
- **pentest ativo** — fora do escopo do gate de sprint.
