# Sprint 9 · `testar-sistema:features` — RERODADA

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Branch / commit** | `dev` · `bd4bcb8` — ver **ressalva 1**: a working tree se moveu DURANTE esta rerodada, por outra sessão |
| **Relatório anterior** | `docs/gates/9-testar-sistema-features.md` (🔴, 2026-08-13) — **este arquivo não o substitui**; ele registra a rerodada |
| **Veredito** | 🟡 **passa com ressalvas** — o 🔴 que motivou a reprovação (B141, a 9.2 sem chamador) está **fechado e provado por execução real no banco de dev**. Nenhum acceptance criterion reprova por comportamento. O que impede o 🟢 limpo é **dívida de malha**: quatro elos da 9.2/9.5 ficam verdes sob mutação (B190–B193), e o critério de tela da 9.5 segue sem executor |
| **Escopo** | Features 9.1 a 9.5, contra `SPEC-ADMIN-OPERACAO.json`, **D68 e D69** (a mudança de escopo de 14/08), e `DESIGN-ADMIN.md §A7` |

## Por feature

| Feature | Veredito | Por quê |
|---|---|---|
| 9.1 — `CompanyLedgerEntry` (database) | 🟢 **passa** | Reconferida por sonda somente-leitura no catálogo de dev, **agora com a migration da D69 junto**: `20260814000000_ledger_contrato_direto` com `finished_at` preenchido e `rolled_back_at` nulo; o enum `LedgerCategory` tem **9 valores** com `CONTRATO_DIRETO` no fim (é `ADD VALUE`, então entra na última posição — e a ordenação do relatório não depende dela); `relrowsecurity=false` nas duas tabelas e zero policies; `zyma_app` **sem SELECT e sem INSERT**; índice **único parcial** em `externalRef` de pé |
| 9.2 — Receita das faturas pagas (integração) | 🟢 **passa** (era 🔴) | **B141 fechado, e não só no papel**: o livro-caixa de dev tem **4 linhas reais** vindas do Stripe (`source=STRIPE`, `stripeMode=test`, `externalRef=in_…`, autor preenchido) e **uma** linha de trilha `finance.revenue_imported`. O caminho `page → acoes → botão → action → listarFaturasPagas → importarReceitaDoStripe` existe e **rodou de verdade**. O critério 4 (nomear a permissão) está fechado e **validado por mutação** — ver §2. ⚠️ Mas dois dos três elos da solda não têm trava: **B190** e **B191** |
| 9.3 — Custo de IA medido + lançamento manual | 🟢 **passa** | Sem mudança desde a rodada anterior; as travas continuam de pé e a suíte cresceu. Três recargas = três linhas com motivo e data (por render); consumo derivado do `AiUsageEvent` e fora dos dois relatórios; lançamento manual auditado **na mesma transação** (fail-closed por sabotagem); categoria é enum fechado nos três lugares |
| 9.4 — DRE e DFC (api_endpoint) | 🟢 **passa** (era 🟡) | **B131 fechado**: `porCategoria` é chaveado por `${kind}:${category}`, ordena CUSTO primeiro e o card imprime `+`/`−`. **B182 fechado**: a trava que tinha virado vácuo foi reancorada no heading e nos `<dd>` — **apagar o `+`/`−` agora fica vermelho**, o que a versão anterior não fazia (mutação M8) |
| 9.5 — A aba, o repasse e (novo) o contrato direto | 🟡 **passa com 🟡 aberto** | **Sob a regra nova da D69**: o contrato aceita `RECEITA+CONTRATO_DIRETO` e recusa `RECEITA+ASSINATURA` com mensagem que explica de onde a assinatura vem — provado no Zod, nos dois sentidos. **B132 fechado** (a data do repasse). ⚠️ O que a tela promete **não tem trava**: o seletor de categorias fica verde tanto oferecendo `ASSINATURA` quanto escondendo `CONTRATO_DIRETO` (**B192**), e "a natureza vem da categoria" fica verde fixada em `CUSTO` (**B193**). Some-se **B194** (o diálogo não limpa categoria nem datas ao fechar) e o 4º critério — **375px e tema escuro — que segue sem execução de ninguém** |

---

## ⚠️ Ressalvas de método — leia antes dos números

### 1. A working tree se moveu DURANTE o gate, e agora está VERMELHA

Este relatório avalia o **commit `bd4bcb8`**, como o prompt mandou. Enquanto ele
era escrito, **outra sessão passou a reescrever a aba Financeiro na mesma
working tree** — quase certamente a rerodada do `conserta-design-ruim`, que a
SPEC lista como pendente. Fatos, não suposição:

```
 M apps/admin/app/(admin)/financeiro/_components/painel-financeiro.tsx
 M apps/admin/app/(admin)/financeiro/_components/lista-de-lancamentos.tsx
 M apps/admin/app/(admin)/financeiro/_components/importar-receita-button.tsx
 M packages/ui/src/pagination.tsx
?? apps/admin/app/(admin)/financeiro/_components/movimentacoes.tsx
?? apps/admin/app/(admin)/financeiro/_components/lista-de-repasses.tsx
```

O trabalho em voo troca os dois cards empilhados por **abas com busca e
paginação**, redesenha a navegação de mês para 375px, e acrescenta modo
`onPageChange` ao `Pagination` do `packages/ui`. **A suíte do `apps/admin` está
vermelha por causa disso** — 5 falhas em `financeiro-aba.test.tsx`, todas no
bloco `repasse`, porque o histórico saiu do `Painel` e foi para `Movimentacoes`.

**Consequências para este gate, ditas na cara:**

- **A baseline e todas as mutações abaixo rodaram ANTES do movimento**, contra a
  árvore de `bd4bcb8`: 848 testes no `apps/admin` e 382 no `packages/contracts`,
  **verdes**, e cada mutação devolveu o mesmo total de 848 — que é como sei que
  o resultado é atribuível à mutação e não ao vizinho.
- **Não escrevi teste novo nesta árvore.** Trava escrita contra um componente
  que está sendo reescrito no mesmo minuto nasce vácuo — que é exatamente a
  classe de defeito que este relatório existe para caçar (B182). Os quatro
  achados de malha vêm com a **especificação exata da trava e da mutação que
  precisa ficar vermelha**; quem fechar o `conserta-design-ruim` aplica em cima
  da árvore estabilizada.
- **Duas coisas do trabalho em voo tocam acceptance criteria e precisam da
  atenção do dono daquele gate**, e as registro aqui porque este gate as viu:
  1. o rótulo do botão virou **"Buscar receita"** (era "Buscar receita no
     Stripe"), o que **quebra a trava do B181** como ela está escrita
     (`name: /buscar receita no stripe/i`) — se ela for afrouxada para
     `/buscar receita/i`, sobrevive; se for apagada, o buraco do B141 reabre;
  2. a frase de resultado **perdeu** o *"Origem: Stripe em modo de teste — não é
     dinheiro real"*. O argumento registrado no código é que o selo já está em
     cada linha da lista, e ele é defensável — mas o critério 3 da 9.2 é
     literalmente *"a tela DIZ quando o número veio de modo de TESTE"*, e quem
     acabou de clicar está olhando para a frase, não para a lista.

### 2. Os números continuam POR PACOTE

O `pnpm` segue quebrado nesta máquina. Cada suíte roda pelo bin local
(`./node_modules/.bin/vitest run`) e o `tsc` por
`node ../../node_modules/typescript/bin/tsc --noEmit`. **Não rodei `core`, `web`,
`ui` e `db`**: nada deste sprint os toca, e a árvore estava se movendo.

### 3. O que continua não verificável, e por quê

| O que | Por que não | Quem fecha |
|---|---|---|
| 375px, tema escuro, densidade (4º critério da 9.5) | Sem sessão autenticada — 2FA TOTP sem autocadastro. **Terceiro gate seguido em que este critério não é executado por ninguém** | O dono, no navegador |
| A importação contra o Stripe de PRODUÇÃO | A conta não existe e a chave restrita não tem `Invoices: Read` (pendência estrutural do `AGENTS.md`) | O dono, quando o CNPJ vincular a conta |
| O GRANT por coluna do `zyma_admin` | O papel não existe em dev | A janela de corte para produção |
| Selo `live` gravado de verdade | `lib/env.ts` recusa o boot com `sk_live_`; o ramo só existe por prop injetada | D8 / checklist de go-live |

---

## 1. A 9.2 ponta a ponta — o que a mutação provou, e o que ela desmentiu

O prompt pediu desconfiança específica: *"os testes provam a LIGAÇÃO ou só as
pontas?"*. **Provam um elo dos três.** O fio da 9.2 tem esta forma:

```
page.tsx  ──[A]──>  FinanceiroAcoes  ──[B]──>  ImportarReceitaButton  ──[C]──>  importarReceitaAction  ──>  Stripe + banco
```

| Elo | Mutação aplicada | Suíte | Veredito |
|---|---|---|---|
| **[B]** acoes → botão | `<ImportarReceitaButton />` trocado por `{null}` em `acoes.tsx` | **2 testes VERMELHOS** (`as ações da aba`) | 🟢 **a trava do B181 funciona.** Refiz a mutação do `evaluator` e ela agora acende |
| **[A]** página → ações | `actions={<FinanceiroAcoes />}` removido de `page.tsx` | **848 verdes** | 🔴 **B190** — o mesmo modo de falha do B141, um elo acima |
| **[C]** botão → action | a chamada de `importarReceitaAction()` trocada por um objeto literal de sucesso | **848 verdes** | 🔴 **B191** — ninguém clica no botão em teste nenhum |

Ou seja: **a trava nova cobre o elo que o `evaluator` cutucou, e só ele.**
Remover as ações da página, ou desconectar o `onClick` da action, devolve a
feature 9.2 ao estado exato do B141 — código correto, sem caminho — com a suíte
inteira verde. O `eslint` emite **warning** (`no-unused-vars`) no elo [A] e
**nada** no elo [C]; warning não reprova o `lint` do projeto, e some se o import
for removido junto com o uso.

**O que salva a 9.2 hoje não é a suíte, é o banco.** A sonda encontrou a prova
que nenhum teste dá:

```
CompanyLedgerEntry — 4 linhas, todas RECEITA/ASSINATURA
  source=STRIPE · stripeMode=test · externalRef=in_1U2… · createdByAdminId preenchido
  competenceDate ≠ cashDate em todas as 4 (períodos e pagamentos vêm de campos diferentes)
AdminAuditLog     — finance.revenue_imported ×1 · finance.viewed ×121
PartnerPayout     — 0 linhas
```

Quatro faturas pagas do Stripe em modo de teste atravessaram o caminho inteiro e
foram gravadas **com autor e com trilha**. É a diferença entre "o código está
certo" e "o código roda" — e é a resposta definitiva ao B141.

### O critério 4 da 9.2 (nomear a permissão) — validado por mutação

Desfiz o conserto do B172 (tirei o `if (e.statusCode === 401 || e.statusCode === 403) return "auth"`
de dentro do `case "invalid_request_error"`, que é exatamente a forma do defeito
original):

```
× chave restrita sem permissão de ler fatura > o 403 do SDK REAL vira erro que NOMEIA `invoices.read`
× chave restrita sem permissão de ler fatura > e diz onde mexer, não só o nome do escopo
× Stripe fora NO MEIO da suspensão > a chave restrita sem permissão NOMEIA `subscriptions.write` no log
```

**Três vermelhos, incluindo o colateral do sprint 8.** O `financeiro-faturas-stripe.test.ts`
é uma trava de verdade: ele fabrica o erro com os **três** campos que o SDK
publica (`type`, `rawType`, `statusCode`) e exercita a classificação, em vez de
afirmar que uma string escrita pelo próprio teste chega intacta. Foi a omissão do
`rawType` no dublê antigo que deixou o B172 atravessar dois sprints.

---

## 2. A 9.5 sob a regra nova (D69) — o contrato passa, a tela não é vigiada

**O contrato está certo, e nos dois sentidos.** `CATEGORIA_DE_RECEITA_MANUAL` é
um mapa (não um `if`), `CriarLancamentoSchema` tem os dois `.refine`, e o
`company-ledger.test.ts` cobre: as receitas são exatamente
`["ASSINATURA","CONTRATO_DIRETO"]`, a digitável é exatamente `["CONTRATO_DIRETO"]`,
todo custo é digitável, `RECEITA+CONTRATO_DIRETO` passa e `RECEITA+ASSINATURA`
falha com a mensagem que aponta para as faturas pagas.

**Dá para montar combinação inválida por algum caminho?** Pela tela, não: o
`kind` é derivado da categoria, então não existe o par impossível. Pelo servidor,
não: os dois `.refine` fecham as duas classes (natureza trocada, e receita medida
digitada). Pela camada de dados, `criarLancamento` tem **um único chamador** em
toda a árvore, que é a action validada — reconferido por grep nesta rerodada.
`importarReceitaDoStripe` escreve `RECEITA+ASSINATURA` direto, sem passar pelo
Zod, e isso é o desenho: é a fonte medida.

**Mas nada disso está vigiado na TELA.** Três mutações, três verdes:

| Mutação | O que ela faria no produto | Suíte |
|---|---|---|
| `CATEGORIAS_DA_TELA` passa a incluir tudo | O formulário volta a oferecer **"Assinatura de cliente"**, que é a única categoria que a D69 manteve fechada | **848 verdes** (B192) |
| `CATEGORIAS_DA_TELA` volta a filtrar só custo | **A porta que a D69 abriu some da tela.** O contrato aceita, o banco aceita, e não há por onde clicar | **848 verdes** (B192) |
| `kind: eReceita ? "RECEITA" : "CUSTO"` vira `kind: "CUSTO"` | Escolher "Contrato fechado fora do Stripe" manda `CUSTO+CONTRATO_DIRETO`; o servidor recusa (fail-closed, correto) com *"a categoria não combina com a natureza"* — e a receita direta fica **impossível de lançar**, com uma mensagem que não diz o que fazer | **848 verdes** (B193) |

O teste que existe (`"e NÃO oferece assinatura — ela é medida, não digitada"`)
afirma **duas constantes** — `CATEGORIA_DE_RECEITA_MANUAL.ASSINATURA === false` e
`CATEGORIA_E_RECEITA.ASSINATURA === true`. Ele renderiza o diálogo no teste
irmão e **não olha uma única opção do seletor**. É a classe exata do B182: verde
com o defeito e verde com o conserto, porque a asserção não alcança o alvo.

---

## 3. Varredura de travas vazias e de nomes vencidos

O prompt pediu duas varreduras. Resultado:

**Nomes que ainda descrevem o defeito (classe B124/B182): nenhum sobrou** nas
suítes do financeiro. A `SONDA: Por categoria mistura receita e custo sem sinal
nenhum` virou `'Por categoria' diz o SINAL de cada linha, e a receita não se
disfarça de custo`; os três nomes do B132 (`hoje imprime o dia ANTERIOR`, etc.)
viraram `imprime o dia que foi digitado (B132 fechado)`; o `mês 13 passa e a
trilha registra janeiro do ano seguinte` virou `mês 13 é RECUSADO antes de tocar
o banco`. Varri `apps/admin/test` e `packages/contracts/src` por nomes com
`SONDA`, `BUG`, e por verbos de defeito — os poucos acertos restantes descrevem
comportamento **correto** (`NÃO vaza`, `não perde nem duplica`).

**Travas validadas por MUTAÇÃO, não por leitura** — cinco mutações, cinco
resultados:

| # | Mutação | Esperado | Obtido |
|---|---|---|---|
| M1 | tirar `<ImportarReceitaButton />` de `acoes.tsx` | vermelho | 🟢 **2 vermelhos** |
| M6 | desfazer o conserto do B172 em `classificarErroStripe` | vermelho | 🟢 **3 vermelhos** |
| M8 | apagar o `+`/`−` das linhas de `porCategoria` | vermelho | 🟢 **1 vermelho** (B182 realmente fechado) |
| M2/M3 | quebrar os elos [A] e [C] da 9.2 | vermelho | 🔴 **verde** → B190, B191 |
| M4/M5 | quebrar o seletor de categorias e a derivação da natureza | vermelho | 🔴 **verde** → B192, B193 |

⚠️ A mutação do `timeZone` do repasse (B132) **não é conclusiva nesta rerodada**:
ela caiu no meio da reescrita concorrente do `painel-financeiro.tsx` e as falhas
observadas são do trabalho em voo, não da mutação. A trava do B132 é
não-vácua **por construção** (a fixture grava meia-noite UTC e o teste exige
`13/08/2026`; `America/Sao_Paulo` daria `12/08`), mas quem estabilizar a árvore
deve refazer a mutação para fechar a conta.

---

## 4. Sonda no catálogo (banco de dev, somente leitura)

Rodada como owner via `DIRECT_URL`. **Nenhum comando de schema, nenhuma
escrita.** O script foi apagado depois de rodar.

```
migrations   20260813000000_company_ledger          finished_at 2026-08-13T23:48:12Z · rolled_back_at null
             20260814000000_ledger_contrato_direto  finished_at 2026-08-14T03:32:01Z · rolled_back_at null
enum         LedgerCategory = ASSINATURA, IA_RECARGA, ICP_BRY, INFRAESTRUTURA, DOMINIO,
                              FERRAMENTA, IMPOSTO, OUTRO, CONTRATO_DIRETO   ← 9, bate com o Zod
RLS          relrowsecurity=false e relforcerowsecurity=false nas duas tabelas
grants       zyma_app: SELECT=false, INSERT=false na CompanyLedgerEntry
índices      externalRef UNIQUE ... WHERE ("externalRef" IS NOT NULL)   ← o que protege dinheiro
             competenceDate · cashDate · (kind, competenceDate) · pkey
linhas       CompanyLedgerEntry 4 (todas STRIPE/test) · PartnerPayout 0
trilha       finance.revenue_imported 1 · finance.viewed 121
```

⚠️ O `CONTRATO_DIRETO` entra **no fim** do enum, porque `ALTER TYPE … ADD VALUE`
não escolhe posição. Isso não afeta nada hoje — o relatório ordena por `kind` e
por valor, nunca pela ordem do enum —, mas quem um dia ordenar por categoria
precisa saber que a ordem do tipo **não** é a ordem de leitura.

---

## 5. Veredito de arquitetura — 🟢 confortável

Medido por `EXPLAIN ANALYZE` no banco de dev nesta rerodada.

| Sinal | Medida | Faixa |
|---|---|---|
| A consulta do mês (`OR` das duas datas) | **BitmapOr** sobre `competenceDate_idx` + `cashDate_idx`, custo 13,67 · **execução 0,43 ms**. O desenho de duas datas continua sem custar plano ruim | 🟢 confortável |
| `consumoDeIaNoPeriodo` | **Index Only Scan** em `AiUsageEvent_tenantId_period_idx`, `Heap Fetches: 0`, 0,93 ms. Melhorou desde a rodada anterior (era Seq Scan): o planner serve a consulta pelo índice composto mesmo filtrando só pela segunda coluna. 126 linhas na tabela | 🟢 confortável |
| `inicioDaBuscaDeFaturas` | **Seq Scan** + `top-N heapsort` (não há índice em `source`), 0,04 ms com 4 linhas | 🟢 confortável — **gatilho registrado abaixo** |
| Volume | `CompanyLedgerEntry` 4 · `AiUsageEvent` 126 · `AdminAuditLog` 1.456 | 🟢 confortável |
| Leitura sem paginação | `readLancamentosDoPeriodo` traz o mês inteiro sem `take` | 🟢 confortável — ⚠️ o trabalho em voo está pondo paginação **no cliente**, o que muda a natureza deste sinal, não o número |
| Tempo da suíte | 848 testes em ~11 s (admin) + 382 em ~1,3 s (contracts). Teto do projeto: 10 min | 🟢 confortável |

**Gatilhos a observar** (nenhum a >50% hoje):

1. `CompanyLedgerEntry` passar de alguns **milhares** de lançamentos →
   `@@index([source, cashDate])`, por causa do Seq Scan de `inicioDaBuscaDeFaturas`;
2. `AiUsageEvent` passar das **dezenas de milhares** → `@@index([period])`, se o
   Index Only Scan atual degradar;
3. o livro-caixa passar de algumas **centenas** de lançamentos por mês → paginar
   `readLancamentosDoPeriodo` **no servidor** (a paginação em voo é de cliente e
   não resolve isto).

⚠️ **Carga (Passo 3 da skill) segue não executada, e a omissão continua
deliberada**: painel interno de três pessoas, escrita limitada a 10/5min por
admin e importação a `ADMIN_COUPON_RECONCILE_LIMIT`. Pico realista × 3 é
irrelevante para k6; rodar carga aqui seria teatro. O gargalo deste sprint nunca
foi throughput.

---

## 6. Números

| Pacote | Arquivos | Testes | Tempo | `tsc` |
|---|---|---|---|---|
| `packages/contracts` | 18 | **382** | 1,29 s | ✅ limpo |
| `apps/admin` (em `bd4bcb8`) | 41 | **848** | 11,15 s | não rodado — ver ressalva 1 |
| **Total exercido** | 59 | **1.230** | ~12,5 s | |

Contra a rodada anterior: `contracts` 377 → **382**, `admin` 823 → **848**.

⚠️ **Na árvore ATUAL a suíte do `apps/admin` está VERMELHA** (5 falhas em
`financeiro-aba.test.tsx`, bloco `repasse`), por trabalho concorrente em voo.
**Este gate não avalia esse trabalho** e não o reverte.

⚠️ **Não existe CI neste projeto** (`.github` não existe). A regra *"teste roda no
CI ou não existe"* segue **descumprida por condição do projeto, não deste
sprint** — e é a maior dívida de malha da base. Não cabe a este gate resolver,
mas cabe registrar que **os quatro achados de malha abaixo só foram encontrados
porque alguém rodou mutação à mão**: sem CI, é isso que sustenta a suíte.

---

## 7. Achados

Faixa desta rerodada: **B190–B195**, como o prompt reservou (o maior era B183).
**Nenhuma correção aplicada** — a árvore está sob edição concorrente, e este gate
não escreveu uma linha de código de produção nem de teste.

| ID | Sev | Uma linha | Como reproduzir |
|---|---|---|---|
| **B190** | 🟡 | A solda entre a PÁGINA e as ações não tem trava: remover `actions={<FinanceiroAcoes />}` de `page.tsx` deixa 848 verdes. É o B141 um elo acima | mutação M2 |
| **B191** | 🟡 | Ninguém CLICA no botão da importação: trocar `await importarReceitaAction()` por um literal de sucesso deixa 848 verdes. Ficam sem exercício também a frase de resultado, o aviso de varredura incompleta e o `router.refresh()` | mutação M3 |
| **B192** | 🟡 | A "prova pela ausência" da `ASSINATURA` afirma **constantes**, não o seletor renderizado. `CATEGORIAS_DA_TELA` fica verde oferecendo tudo E escondendo o `CONTRATO_DIRETO` — as duas direções do critério novo da D69 | mutações M4 e M4b |
| **B193** | 🟡 | "A natureza vem da categoria" não tem trava: fixar `kind: "CUSTO"` deixa 848 verdes e torna a receita da D69 impossível de lançar pela tela | mutação M5 |
| **B194** | 🟡 | `onOpenChange(false)` limpa valor, motivo e contraparte, mas **não** a CATEGORIA nem as DUAS DATAS. Depois de lançar uma receita, o diálogo reabre em RECEITA; depois de lançar com data retroativa, reabre com o dia ANTIGO parecendo "nasce preenchido com hoje" | leitura + o próprio argumento registrado no código |
| **B195** | 🔵 | `relatorio-card.tsx` usa `key={l.category}` enquanto `montarRelatorio` chaveia por `${kind}:${category}`. A mesma categoria nos dois lados — caso que o comentário do `company-ledger.ts` diz existir — daria duas linhas com a MESMA key React | inalcançável pelas bordas hoje; o banco não tem CHECK |

**Sem ID novo** (fatos já registrados, reconferidos aqui com trava validada por
mutação): **B141** (fechado, e provado por dado real no banco), **B172**
(fechado, 3 vermelhos sob mutação), **B173** (fechado por leitura: `$transaction`
com o `tx` repassado ao `recordAdminAudit`), **B181** (fechado, a mutação do
`evaluator` agora acende), **B182** (fechado, a trava reancorada acende).

**Observações que NÃO viraram bug:**

- O `CONTRATO_DIRETO` entrar no fim do enum é consequência de `ADD VALUE` e não
  afeta nada hoje.
- `jaExistiam` conta como "já estava no livro" a fatura repetida **dentro do
  mesmo lote**. Tecnicamente impreciso, praticamente inofensivo, e já tem teste.
- O teto da importação divide a constante `ADMIN_COUPON_RECONCILE_LIMIT` embora
  use namespace próprio — mesma observação da rodada anterior sobre o teto de
  escrita.

---

## 8. O que precisa acontecer para este gate virar 🟢

Na ordem, e nada aqui é código de produção:

1. **Estabilizar a árvore.** A rerodada do `conserta-design-ruim` precisa
   terminar e deixar a suíte verde. Nenhuma trava nova deve ser escrita antes
   disso — trava escrita contra componente em reescrita nasce vácuo.
2. **B190** — uma trava que renderize a PÁGINA (o server component `async` é
   awaitable em teste: `render(await FinanceiroPage({ searchParams: Promise.resolve({}) }))`,
   com `getPainelFinanceiro` dublado) e exija os três botões. **A mutação que
   precisa ficar vermelha**: remover `actions={<FinanceiroAcoes />}`.
3. **B191** — um teste que **clique** em "Buscar receita" com a action dublada e
   afirme (a) que a action foi chamada, (b) que a frase de resultado aparece com
   os números, (c) que `varreduraCompleta: false` acende o aviso do teto.
   **Mutação**: trocar a chamada por um literal.
4. **B192** — abrir o seletor e afirmar sobre as OPÇÕES: `CONTRATO_DIRETO`
   presente, `ASSINATURA` ausente (inclusive como opção desabilitada).
   **Duas mutações** precisam ficar vermelhas, uma por direção.
5. **B193** — submeter o formulário com `CONTRATO_DIRETO` escolhido e afirmar que
   o payload leva `kind: "RECEITA"`. **Mutação**: fixar `kind: "CUSTO"`.
6. **B194** — decidir (é comportamento, então é do dono): limpar categoria e
   datas no fechamento, ou documentar que são pegajosas de propósito.
7. **O 4º critério da 9.5** — 375px e tema escuro. **Terceiro gate seguido sem
   executor.** Não é dívida de teste: é uma pessoa com sessão e um navegador.

Nada disto muda o veredito das cinco features. O que ele muda é a **confiança em
que elas continuem passando amanhã** — e é essa a diferença entre o gate anterior
(que reprovou por uma feature ausente) e este, que aprova a feature e reprova a
rede que deveria segurá-la.
