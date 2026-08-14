# Sprint 9 · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-13 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Branch / commit** | `dev` · `3cf0b53` (árvore com modificações não commitadas de outros dois gates — ver ressalva 2) |
| **Veredito** | 🔴 **reprova** — quatro das cinco features passam; a **9.2 não tem como ser exercida**: `importarReceitaDoStripe` e `listarFaturasPagas` não têm chamador nenhum na árvore (**B141**, registrado pelo gate de segurança, confirmado aqui por grep independente). Sem ela, nenhuma receita entra no livro-caixa e três critérios de aceite do sprint não têm caminho de execução |
| **Escopo** | Features 9.1 a 9.5 (Financeiro da Zyma), contra `SPEC-ADMIN-OPERACAO.json`, D68 e `DESIGN-ADMIN.md §A7` |

**Por feature:**

| Feature | Veredito | Por quê |
|---|---|---|
| 9.1 — `CompanyLedgerEntry` (database) | 🟢 **passa** | Os 5 critérios provados por **sonda somente-leitura no catálogo do banco de dev**: migration aplicada, sem `tenantId`, sem RLS e sem policy, índice **único parcial** em `externalRef`, índices nas duas datas, `zyma_app` **sem acesso nenhum** |
| 9.2 — Receita das faturas pagas (integração) | 🔴 **reprova** | **B141**: a função existe, está escrita corretamente (conferi a aritmética das duas datas, o descarte de fatura zero e o `skipDuplicates`), e **nunca roda** — não há action, rota, botão nem job que a chame. Consequências: nenhuma receita entra; a margem é permanentemente `null`; o critério "chave sem permissão falha NOMEANDO a permissão" não tem caminho, embora o texto do erro exista e esteja certo (`stripe-admin.ts:211-220`) |
| 9.3 — Custo de IA medido + lançamento manual | 🟢 **passa** | As três recargas do mesmo mês são **três linhas com motivo e data** (provado por render, não por leitura); o consumo é derivado do `AiUsageEvent`; todo lançamento manual é auditado com autor **na mesma transação** (fail-closed provado por sabotagem); a categoria é enum fechado nos três lugares (Postgres, Zod, seletor) |
| 9.4 — DRE e DFC (api_endpoint) | 🟡 **passa com 🟡 aberto** | O critério que o evaluator vai rodar passa ponta a ponta, e a divergência é provada nos dois sentidos. **B131** 🟡: o quadro "Por categoria" mistura receita e custo sem sinal e ordenado por tamanho — o total continua certo, a leitura não |
| 9.5 — A aba e o repasse (frontend) | 🟡 **passa com 🟡 aberto** | Aba montada e ligada à navegação; repasse é registro e a tela diz isso em texto; margem `null` vira "—". **B132** 🟡: a data do repasse sai **sempre um dia atrasada**, e no dia 1º atravessa o mês. **375px e dark mode NÃO foram verificados aqui** — sem sessão autenticada, e são território dos gates de UI |

---

## ⚠️ Três ressalvas de método, antes dos números

**1. Os números são POR PACOTE.** O `pnpm` está quebrado nesta máquina, então
`turbo test` não roda. Cada suíte foi executada pelo bin local do próprio pacote
(`./node_modules/.bin/vitest run`) e o `tsc` por
`node ../../node_modules/typescript/bin/tsc --noEmit`. O total é soma manual.

**2. A árvore se moveu DURANTE o gate.** Outros dois gates (segurança e
acessibilidade) rodaram na mesma working tree. O de acessibilidade **modificou
os quatro componentes da aba** (anéis de foco, `required`, rótulos) enquanto
estes testes eram escritos; a suíte foi **reexecutada inteira contra a árvore
final** e continua verde. O de segurança escreveu `docs/gates/9-verificar-seguranca.md`
e ocupou **B140–B144**. **Nenhuma linha de código de produção foi tocada por
ESTE gate** — só arquivos em `apps/admin/test/`, `packages/contracts/src/*.test.ts`,
`docs/BUGS.md` e este relatório.

**3. O que NÃO foi verificável, e por quê.**

| O que | Por que não | Quem fecha |
|---|---|---|
| 375px, dark mode, densidade, drawer (critérios visuais da 9.5) | Sem sessão autenticada — 2FA TOTP sem autocadastro, nada em navegador | `conserta-design-ruim` + `acessibilidade` (rodaram em paralelo) |
| A importação real de faturas (9.2) | Além do B141, a conta Stripe de produção não existe e a chave restrita não tem `invoices.read` (pendência estrutural do `AGENTS.md`, ampliada pela D68) | O dono, quando o CNPJ vincular a conta |
| O GRANT por coluna do `zyma_admin` (`voidedAt`/`voidReason`) | O papel **não existe em dev** — confirmado por sonda. O `grant-admin-write.sql:265-271` está escrito e correto por leitura, mas só será exercido na janela de corte | A janela de corte para produção |
| Selo `live` na linha do Stripe | `lib/env.ts` recusa o boot com chave `sk_live_`; nenhum caminho desta base produz `stripeMode: "live"` gravado. O ramo foi coberto por render com prop injetada | D8 / checklist de go-live |

---

## 1. Funciona? — a malha construída

### Suítes novas (97 testes, todas verdes)

| Arquivo | Testes | O que trava |
|---|---|---|
| `packages/contracts/src/company-ledger-sabotagem.test.ts` | 25 | A aritmética pura sob ataque: 26 entradas hostis em `centavosDeTexto`, volta completa do `Intl`, borda do inteiro seguro, período transbordado, estorno × moeda, margem em 6 combinações |
| `apps/admin/test/financeiro-acoes.test.ts` | 40 | **A cobertura que faltava**: `criarLancamento`, `estornarLancamento`, `importarReceitaDoStripe`, `readLancamentosDoPeriodo` e `registrarRepasse`, com Prisma dublado (transação com rollback de verdade + índice único parcial em miniatura) |
| `apps/admin/test/financeiro-lista.test.tsx` | 17 | O pedido literal do dono: três recargas = três linhas com motivo e data. Selo test/live, estorno riscado, o que veio do Stripe não se estorna |
| `apps/admin/test/financeiro-aba.test.tsx` | 15 | A tela montada: margem `null` → "—", consumo fora dos dois relatórios, repasse como registro, os dois regimes divergindo lado a lado |

### Suíte total, depois do gate

| Pacote | Arquivos | Testes | Tempo |
|---|---|---|---|
| `packages/contracts` | 18 | **377** | 0,83 s |
| `apps/admin` | 40 | **823** | 9,50 s |
| **Total** | 58 | **1200** | **~10,3 s** |

`tsc --noEmit` limpo nos dois pacotes. `eslint` limpo nos quatro arquivos novos.
`node scripts/check-admin-access.mjs` verde (os testes dublam `@repo/db` sem
furar a fronteira que o guard fiscaliza).

---

## 2. Os critérios que o prompt mandou olhar de perto

### ① "Três recargas no MESMO mês aparecem como TRÊS lançamentos — nunca somadas" 🟢

Existem os dois, e **a lista não foi substituída pelo agregado**. Provado nas
duas pontas:

- **Camada de dados** — `readLancamentosDoPeriodo` seleciona `id`, `description`,
  `supplier`, as duas datas e o `voidReason` (`business-data-access.ts:3455-3469`),
  não um `groupBy`;
- **Tela** — `ListaDeLancamentos` renderiza `<li>` por lançamento. O teste conta
  **três `<li>`**, lê os **três motivos diferentes** e as **três datas
  diferentes**, e afirma que **o valor somado (R$ 1.350,00) não aparece em lugar
  nenhum** — se alguém trocasse a lista pelo agregado, essa asserção quebraria;
- **E o inverso, registrado em código**: `montarRelatorio` COLAPSA as três numa
  linha de `porCategoria` (teste "o agregado por categoria colapsa as três numa
  linha só — a lista é que não pode"). A confusão entre os dois fica travada nos
  dois sentidos.

### ② "Recarga feita num mês e consumida no seguinte cai em meses DIFERENTES" 🟢

O critério do evaluator, rodado em três alturas:

| Altura | Como | Resultado |
|---|---|---|
| Aritmética pura | `montarRelatorio` com a mesma recarga nos dois regimes | DFC ago = 50.000 / set = 0 · DRE ago = 0 / set = 50.000 |
| Três recargas juntas (o mês real) | duas em agosto + uma paga em 29/08 e consumida em 02/09 | Caixa de agosto **135.000**; resultado de agosto **75.000**; setembro espelha |
| Ponta a ponta pela action | `getPainelFinanceiro("2026-08")` e `("2026-09")` com Prisma dublado | O mesmo lançamento aparece nos DOIS meses, em relatórios diferentes |

O `OR` das duas datas em `readLancamentosDoPeriodo` é o que sustenta isso, e tem
teste próprio: um lançamento que só toca agosto pela competência e outro que só
toca pelo caixa **ambos vêm na lista de agosto**, cada um somando num relatório
só. Filtrar por uma data só traria metade do mês — e é a metade que o modelo de
duas datas existe para não perder.

### ③ "Receita NÃO se lança à mão" 🟢 (mas ver B141)

Não existe caminho, e são **quatro paredes independentes**:

1. `CriarLancamentoSchema` tem DOIS `.refine` — o primeiro exige que categoria e
   natureza combinem, o segundo recusa `RECEITA`+`ASSINATURA` explicitamente com
   mensagem que explica de onde a receita vem;
2. A action passa todo input pelo schema antes de tocar o banco (teste: a
   mensagem "faturas pagas do Stripe" chega à tela e **nada é gravado**);
3. O formulário só oferece as **7 categorias de custo** — `CATEGORIAS_DE_CUSTO`
   filtra por `!CATEGORIA_E_RECEITA[c]`. Não há campo de natureza, não há opção
   desabilitada, o botão é "Lançar custo";
4. `criarLancamento` (camada de dados) tem **um único chamador** em toda a
   árvore, que é a action validada.

⚠️ A ironia registrada: hoje **nenhuma receita entra por caminho nenhum**,
porque o único que poderia (o do Stripe) não tem chamador (B141).

### ④ "Reprocessar a mesma fatura não duplica" 🟢 mecanismo / 🔴 nunca exercido

- **O índice existe**, conferido no catálogo do banco de dev:
  `CREATE UNIQUE INDEX "CompanyLedgerEntry_externalRef_key" ON public."CompanyLedgerEntry" USING btree ("externalRef") WHERE ("externalRef" IS NOT NULL)`;
- **O código usa o índice em vez de conferir em memória**: `createMany` com
  `skipDuplicates` (= `ON CONFLICT DO NOTHING`), que não perde a corrida entre
  dois cliques. Provado com o dublê que carrega a mesma regra: reprocessar a
  mesma fatura devolve `criados: 0, jaExistiam: 1`; num lote misto só a nova
  entra; a mesma fatura repetida **dentro do mesmo lote** entra uma vez só;
- **A parcialidade importa e tem teste**: dois lançamentos manuais (ambos com
  `externalRef` nulo) convivem. Se o índice não fosse parcial, o segundo custo
  digitado bateria no primeiro `NULL` e o painel recusaria lançar — a forma mais
  confusa possível de essa trava dar errado;
- **Mas nada disso jamais roda em produção** enquanto B141 estiver aberto.

### ⑤ "`consumoDeIaNoPeriodo` NÃO é despesa" 🟢

Provado de três jeitos, sendo o primeiro **estrutural**:

1. `montarRelatorio` só sabe somar `LancamentoParaRelatorio[]`. **Não existe
   parâmetro, campo ou caminho** por onde o consumo alcance `entradasCents`,
   `saidasCents` ou `porCategoria`. O teste soma os lançamentos à mão e afirma a
   igualdade exata com `saidasCents` — acrescentar o consumo à conta quebraria;
2. Pela action: `getPainelFinanceiro` com `consultasDeIa = 1.234` e uma recarga
   de R$ 500 devolve `dre.saidasCents = 50.000` e `porCategoria` com uma linha
   só. O consumo viaja **ao lado**, num campo próprio;
3. Pela tela: um mês com 1.200 consultas e nenhum lançamento renderiza os dois
   relatórios zerados, e o card do consumo carrega a frase "NÃO é despesa deste
   mês — o gasto foi na recarga". A frase tem teste porque **ela é o único lugar
   em que a decisão do dono vive na UI**: sem ela, um número de consumo ao lado
   de um relatório de custo se lê como custo.

### ⑥ "Margem é `null` sem receita — nunca zero, nunca −100%" 🟢

`margemEmPontos` devolve `null` em `entradasCents <= 0`, e a tela imprime "—"
com a frase "Sem receita no mês — margem não existe, e o prejuízo está no
resultado". Ataquei as bordas: mês vazio, custo sem receita, **receita que ficou
de fora por moeda**, **receita inteiramente estornada**, custo zero com receita
(100%), e uma varredura de 6 combinações afirmando que a função **nunca devolve
`Infinity` nem `NaN`**. O render confirma que "0,0%" e "−100,0%" não aparecem.

### ⑦ "Moeda estrangeira fica de fora E o relatório diz" 🟢

Fica de fora (`saidasCents` não a inclui), o contador `ignoradosPorMoeda` sobe, e
`RelatorioCard` acende a ressalva **grave** com o texto "ficaram de FORA — o
total está incompleto". Acrescentei os cruzamentos que faltavam:

- **estornado + moeda estrangeira conta UMA vez, como estorno** — a ordem dos
  filtros importa, e sem essa trava uma refatoração faria a tela avisar duas
  vezes sobre o mesmo lançamento;
- **`"brl"` minúsculo NÃO é `"BRL"`** — a comparação é exata, e o desfecho seguro
  (some do total COM ressalva acesa). É o que torna a normalização de
  `importarReceitaDoStripe` (`f.currency.toUpperCase()`) obrigatória, e ela
  ganhou teste próprio;
- **um mês inteiro em moeda estrangeira** devolve zero **com a ressalva acesa** —
  o pior desfecho possível seria um zero silencioso dizendo "não gastamos nada".

### ⑧ `centavosDeTexto` sob ataque 🟢 com um 🔵 (B144)

26 entradas hostis rejeitadas: formato americano em três variações, notação
científica, hexadecimal, `Infinity`/`NaN`, sinal explícito, vírgula órfã, ponto
sem três casas, dígitos árabe-índicos e de largura inteira, texto por extenso.
Aceita o que uma pessoa digita de verdade: `50`, `R$50`, `r$ 50`, `1 234,56`,
`007`, e o espaço **não-quebrável** que o próprio `Intl` produz depois do "R$".

Dois testes que não existiam e importam:

- **a volta completa** — `Intl.NumberFormat("pt-BR").format(c/100)` reparseado
  devolve exatamente `c`, em 12 valores incluindo o teto. É o caso de quem copia
  o número do relatório e cola no lançamento seguinte;
- **a borda do inteiro seguro** — `90071992547409,92` é recusado (seria
  `MAX_SAFE_INTEGER + 1`) e `...,91` passa. Um livro-caixa que arredonda sozinho
  não é livro-caixa.

O único buraco é o **B144** (`"0"` devolve `0` e não `null`), já registrado pelo
gate de segurança; a suíte agora o cobre explicitamente, junto com a prova de que
o servidor recusa — o formulário deixa passar, o Zod barra.

---

## 3. A cobertura que faltava, e o que ela deixava sem prova

O prompt pediu para medir. Antes deste gate, as funções de financeiro em
`business-data-access.ts` tinham **zero** testes. Isto é o que estava sem prova —
e agora tem, com o desfecho de cada uma:

| Função | O que ficava sem prova | Desfecho |
|---|---|---|
| `criarLancamento` | Que lançamento e trilha entram **na mesma transação**. Sem isso, uma falha da auditoria deixaria dinheiro no livro **sem autor** — quebra da invariante 8 do `AGENTS.md`, e invisível: o número aparece no relatório normalmente | 🟢 Sabotei a auditoria: o lançamento **não persiste**. E a descrição (texto livre) **não vai** para a `AdminAuditLog`, que é append-only; a trilha nunca leva `targetTenantId` |
| `estornarLancamento` | Que o `updateMany` com `voidedAt: null` no `where` é compare-and-swap de verdade. Sem isso, duplo clique produziria **dois estornos do mesmo fato**, com duas linhas de trilha e a data do segundo sobrescrevendo a do primeiro | 🟢 Segundo estorno é `conflict` (não 500), a trilha registra **uma** vez, o motivo do primeiro **não é sobrescrito**, o valor original continua intacto, e trilha que falha desfaz o estorno |
| `importarReceitaDoStripe` | Que a duplicata é impedida pelo BANCO e não por checagem em memória; que fatura de valor zero é descartada; que a moeda é normalizada; que as duas datas vêm de fontes diferentes (`paid_at` × início do período) | 🟢 Os quatro provados. ⚠️ E foi escrevendo estes testes que a ausência de chamador ficou impossível de não ver (**B141**) |
| `readLancamentosDoPeriodo` | O `OR` das duas datas — o coração do modelo. E que **toda leitura é auditada** antes de ler (fail-closed) | 🟢 Os dois. A trilha `finance.viewed` grava a janela, e é por ela que o **B130** foi provado ponta a ponta |
| `registrarRepasse` (bônus) | Que repasse **não vira lançamento** — ele não é despesa da empresa | 🟢 Provado: `h.db.entradas` continua vazio |

**O que continua sem prova executável, e é honesto dizer**: o `$transaction` do
dublê imita rollback, não o executa no Postgres; o índice único é emulado no
dublê e conferido separadamente no catálogo — as duas metades existem, mas
nenhum teste desta base atravessa as duas ao mesmo tempo (`packages/db/test`,
atrás de `RUN_DB_TESTS=1`, é onde isso moraria).

---

## 4. Sonda no catálogo (banco de dev, somente leitura)

Rodada como owner via `DIRECT_URL`, sem mutação. **Nenhum comando de schema.**

```
migration          20260813000000_company_ledger · finished_at 2026-08-13T23:48:12Z · rolled_back_at null
tenantId           nenhuma coluna com "tenant" nas duas tabelas
RLS                relrowsecurity=false, relforcerowsecurity=false · pg_policies vazio
enums              LedgerEntryKind(2) · LedgerCategory(8) · LedgerSource(2) — batem com o Zod, um a um
índices            externalRef UNIQUE ... WHERE ("externalRef" IS NOT NULL)   ← o que protege dinheiro
                   competenceDate · cashDate · (kind, competenceDate) · PartnerPayout(paidAt)
grants             só neondb_owner. zyma_app: SEM ACESSO NENHUM (nem SELECT)
                   zyma_admin: papel não existe em dev — o GRANT por coluna não é verificável aqui
linhas             CompanyLedgerEntry 0 · PartnerPayout 0
```

`packages/db/scripts/check-app-write-grants.mts` (o guard do projeto) confirma a
classe nova: `✓ CompanyLedgerEntry — sem acesso nenhum` e o mesmo para
`PartnerPayout`. É a parede mais fechada da base, e está de pé.

---

## 5. Veredito de arquitetura — 🟢 confortável

Medido por `EXPLAIN` no banco de dev, não por intuição.

| Sinal | Medida | Faixa |
|---|---|---|
| A consulta do mês (`OR` das duas datas) | **BitmapOr** sobre `competenceDate_idx` + `cashDate_idx`, custo 13,68. O `OR` é servido por índice, não por varredura — o desenho de duas datas **não** custou plano ruim | 🟢 confortável |
| `consumoDeIaNoPeriodo` | **Seq Scan** em `AiUsageEvent` (126 linhas hoje, custo 10,80). `AiUsageEvent` indexa `(tenantId, period)` e esta consulta filtra só por `period` | 🟢 confortável — e **já registrado sem ação** no docblock, com o gatilho certo |
| Volume da tabela nova | 0 linhas. Volumetria realista: dezenas de lançamentos por mês, 3 usuários | 🟢 confortável |
| Leitura sem paginação | `readLancamentosDoPeriodo` traz o mês inteiro sem `take`. Com dezenas de linhas/mês, irrelevante | 🟢 confortável |
| Tempo da suíte | 10,3 s somando os dois pacotes, muito abaixo do teto de 10 min | 🟢 confortável |

**Gatilhos a observar** (nenhum a >50% hoje): `AiUsageEvent` passar da casa das
dezenas de milhares de linhas → acrescentar `@@index([period])`; o livro-caixa
passar de algumas centenas de lançamentos por mês → paginar
`readLancamentosDoPeriodo`. Nenhuma mudança de arquitetura é recomendada por este
gate.

⚠️ **Carga (Passo 3 da skill) não foi executada**, e a omissão é deliberada: o
fluxo é um painel interno de **três pessoas**, com escrita limitada a 10/5min por
admin. Pico realista × 3 é irrelevante para k6; rodar carga aqui seria teatro. O
gargalo real deste sprint não é throughput — é o caminho que não existe (B141).

---

## 6. Achados

Faixa deste gate: **B130–B133**. O gate de segurança ocupou B140–B144 em
paralelo; a reconciliação está registrada no `docs/BUGS.md`.

| ID | Sev | Uma linha | Trava executável |
|---|---|---|---|
| **B130** | 🔵 | `PeriodoSchema` aceita `2026-13` e `2026-00`; a janela transborda para outro ano e a trilha grava a janela transbordada | `it.fails` + prova ponta a ponta pela action |
| **B131** | 🟡 | "Por categoria" mistura receita e custo sem sinal, ordenado por tamanho — a maior receita lidera o quadro de custos | `it.fails` + teste do comportamento atual |
| **B132** | 🟡 | A data do repasse sai **sempre um dia antes** do que foi digitado; no dia 1º atravessa o mês (repasse de agosto exibindo 31/07) | `it.fails` + dois testes de render |
| **B133** | 🔵 | O comentário de `page.tsx` promete fallback ao mês corrente para período inválido; o código entrega cartão de erro | teste da action que prova a recusa |

**Sem ID novo** (mesmos fatos que o gate de segurança já registrou, alcançados
por outro caminho e agora com trava executável): **B141** (9.2 sem chamador) e
**B144** (`centavosDeTexto("0")`).

**Observações que NÃO viraram bug**, por serem desenho consciente ou
pré-existentes ao sprint:

- **Duplo-submit cria dois lançamentos idênticos.** Não há idempotência no
  lançamento manual — e não deve haver: três recargas iguais no mesmo dia são
  três fatos, que é literalmente o pedido do dono. O `disabled` durante o
  `isPending` e o teto de 10/5min cobrem o acidente; o remédio para o erro é o
  estorno, que existe e exige motivo.
- **O teto de escrita divide constante com o cupom** (`ADMIN_COUPON_WRITE_LIMIT`,
  10/5min) embora use namespace próprio. Um fechamento de mês com mais de 10
  lançamentos seguidos esbarra. Fica como observação porque o namespace já está
  certo; só a constante é emprestada.
- **Não existe CI neste projeto** (`.github/workflows` não existe; o `AGENTS.md`
  já registra a ausência de `docs/CI-CD.md`). A regra "teste roda no CI ou não
  existe" fica **descumprida por condição do projeto, não deste sprint** — o
  `turbo run test` existe e as suítes são rápidas; falta o arquivo de workflow.
  É a maior dívida de malha da base, e não cabe a este gate resolver.

---

## 7. O que precisa acontecer para este gate virar 🟢

1. **B141** — ligar a 9.2: uma server action (ou job) que chame
   `listarFaturasPagas` → `importarReceitaDoStripe`, e uma tela que mostre
   `varreduraCompleta: false` quando o teto de páginas cortar. Sem isso a feature
   não existe do ponto de vista do produto, por mais correto que o código esteja.
2. **B132** — uma linha: `timeZone: "UTC"` em `painel-financeiro.tsx:23`.
3. **B131** — decidir entre separar o quadro por natureza ou filtrar só custo.
4. **B130** e **B133** — higiene de validação e de doc de código.

Feito isso, os quatro `it.fails` das suítes novas passam a falhar (porque as
asserções passam) e precisam virar `it` comuns no mesmo commit — é assim que
esta malha cobra o conserto em vez de esquecê-lo.
