# Sprint 12 · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Branch / commit** | `dev` · **`3d1e41c`** ("as três telas passam a ler o custo da MESMA fonte") |
| **Sprint** | 12 — Custos variáveis configuráveis, e o custo MEDIDO por consulta (`docs/specs/SPEC-ADMIN-OPERACAO.json`) |
| **Veredito** | 🔴 **reprova para `done`** — mas não pela aritmética. A aritmética das faixas está **certa nas bordas** e resistiu a oito mutações. O que reprova é (a) um desfecho da tela que **afirma um fato que não aconteceu** (B220), e (b) uma **campanha de mutação com 9 sobreviventes concentrados exatamente na superfície nova de servidor** — inclusive uma **trava vazia dentro do arquivo escrito para fechar uma trava vazia** (B222) |
| **Suíte no fim** | `@repo/contracts` **410 ✓** · `apps/admin` **884 ✓** (eram 872 em `3d1e41c`; o gate `acessibilidade` somou 12 durante a rodada) · lint ✓ · `tsc --noEmit` ✓ (≈12 s — folgado no CI) |
| **Achados** | **B220–B228** em `docs/BUGS.md`. Nenhum 🔴 de comportamento: nenhum número errado foi provado em produção |

---

## ⚠️ Ressalvas de método — leia antes dos números

### 1. A campanha de mutação rodou no checkout COMPARTILHADO (é o B212/B213 de novo)

O B212 e o B213 já concluíram que campanha de mutação tem de rodar em
`git worktree` isolado. Esta rodou no checkout compartilhado, porque a regra
ainda não existe como regra. Mitigações que efetivamente foram aplicadas:

- o harness (`mutate.mjs`) grava a mutação, roda **um** comando e **restaura o
  arquivo original no `finally` do mesmo processo** — nunca duas mutações vivas
  ao mesmo tempo, nunca uma mutação atravessando o fim do processo;
- `git status` conferido no início **e no fim**;
- `git diff --stat 3d1e41c -- .` no fim: **vazio**. Nenhuma mutação sobreviveu
  à campanha em disco.

**E o risco simétrico se materializou nesta sessão**, na direção contrária: o
gate `acessibilidade` **escreveu código na mesma árvore enquanto este rodava**.
Apareceram `apps/admin/test/custos-gate-a11y.test.tsx` (+12 testes, **872 →
884**) e duas modificações — `required` nos `<Input>` de `editor-de-faixas.tsx` e
uma mudança em `painel-financeiro.tsx`. Nada disso foi tocado por este gate.

Consequências tratadas, não só declaradas:

1. **Nenhum clobber.** As mudanças do outro gate estão intactas no `git status`
   do fim — o harness restaura o conteúdo que leu, no mesmo processo, e nunca
   pegou uma janela de escrita alheia.
2. **A campanha foi REVALIDADA contra a árvore nova.** Os **9 sobreviventes
   foram refeitos contra 884 testes e sobreviveram os 9**; os mutantes do editor
   (M28, M30, M31, M32) continuam morrendo. **Nenhum achado deste relatório
   depende de qual das duas fotos da árvore foi medida** — o que importava era o
   risco de um teste novo matar um sobrevivente, e não matou nenhum.
3. O que **não** dá para descartar: durante as janelas de mutação deste gate, o
   gate de acessibilidade pode ter **lido** arquivos mutados. Quem consumir os
   dois relatórios deve saber disso.

É o B212/B213 pela terceira vez, e desta vez nos dois sentidos ao mesmo tempo.
**Os vereditos deste arquivo valem contra `3d1e41c`**, com os 9 sobreviventes
reconfirmados também sobre a árvore modificada.

Efeito colateral meu, já revertido: `pnpm check-types` roda `next typegen` e
reescreveu `apps/admin/next-env.d.ts`. `git checkout --` desfeito.

### 2. Sem sessão autenticada — o que ficou SEM EXECUTOR

O painel vive atrás de `requireAdminContext()` com 2FA e não há sessão nesta
máquina. Não executado por ninguém, nem aqui nem antes:

| Não executado | Por quê importa |
|---|---|
| A tela `/financeiro/custos` **num navegador**, com dado real | 375px, tema escuro, foco visível e o diálogo em telas curtas ficam com o gate `conserta-design-ruim`/`acessibilidade` |
| **Salvar uma regra de verdade** (`salvarCustoAction` → banco) | A transação de três escritas, o `P2002 → RegraDeCustoJaExisteError` e a linha de trilha `finance.cost_rule_set` nunca rodaram contra Postgres. O caminho é o mesmo padrão já provado em outros sprints, mas **provado lá, não aqui** |
| O GRANT `SELECT,INSERT` do `zyma_admin` | O papel **não existe em dev** (AGENTS.md). A sonda confirma o outro lado (ver §3); a ausência de `UPDATE`/`DELETE` só é conferível em produção |
| O custo MEDIDO produzindo **um número** | Ver §4 — e este é o achado mais desconfortável do gate |

---

## 3. O que a sonda no banco de DEV provou (somente leitura)

Sonda por `DIRECT_URL`, só `SELECT` em catálogo e agregados. Nenhum
`INSERT`/`UPDATE`/`DELETE`/DDL.

| Conferido | Resultado |
|---|---|
| Migration `20260814020000_company_cost_rule` | aplicada, `finished_at` preenchido |
| Tabelas | `CompanyCostRule` e `CompanyCostTier` existem |
| Índices | **6**, incluindo `UNIQUE (key, validFrom)` e `UNIQUE (ruleId, minQty)` — os dois que impedem ambiguidade sobre dinheiro |
| RLS | `relrowsecurity = false` nas duas — **correto**, é catálogo global sem tenant |
| `zyma_app` | **nenhum privilégio**, nem `SELECT`. O `REVOKE ALL` pegou (só `neondb_owner` aparece) |
| Guardas de repo | `check-app-write-grants.mts` tem as duas tabelas com `semLeitura: true`; `check-admin-access.mjs` tem `companyCostRule`/`companyCostTier` na allowlist; `check-grants-vs-code` ✓ |
| Conteúdo | 2 regras já criadas em dev (uma por chave, ambas `validFrom = 2026-08`) |

Aviso benigno do lint, registrado e **não** é achado: *"CompanyCostTier SELECT
concedido e não exercido pelo código varrido"* — o `include: { faixas }` é lido
via relação, o varredor não enxerga.

---

## 4. ⚠️ O custo MEDIDO nunca produziu um número — em lugar nenhum

Este é o item que mais pesa no veredito, e ele não veio de mutação: veio dos
dados.

| Fonte | O que há em dev |
|---|---|
| Denominador — `AiUsageEvent` | **um único período: `2099-01`**, com 252 consultas em 126 eventos |
| Numerador — `CompanyLedgerEntry` (`CUSTO`/`IA_RECARGA`, não estornado) | **uma única competência: `2026-09`**, R$ 1.500,00 |

Os dois conjuntos são **disjuntos**. Não existe um período no banco de dev em
que numerador e denominador coexistam — logo o painel devolve `null` dos dois
lados em **todo** mês que alguém abrir. Somando com o §2 (sem sessão) e com o
B221/B224 (zero testes nessas funções), a conclusão é literal:

> **O indicador que dá nome ao sprint — recarga ÷ consultas — nunca foi
> calculado por executor nenhum: nem por teste, nem por navegador, nem por
> dado.** A aritmética pura dele (`custoMedidoPorUnidade`) está provada em
> `@repo/contracts`; a **montagem** dele (`getPainelDeCustos` +
> `gastoDeIaNoPeriodo`) não está provada por nada.

---

## Por item de escopo da SPEC

| # | Item do escopo | Veredito | Evidência |
|---|---|---|---|
| 1 | Tela onde os custos moram, **com trilha** de quem mudou e quando | 🟡 **passa com dívida** | A tela existe (`app/(admin)/financeiro/custos/`) e o histórico renderiza. A trilha `finance.cost_rule_set` está **na mesma transação** da regra e das faixas (invariante 8) — mas nada a exercita: `salvarRegraDeCusto` não tem teste (B221/B224). Regra futura aparece no histórico sem marca de "ainda não vale" (B228) |
| 2 | Custo de IA: valor único, editável, **substituindo a env** | 🟡 **passa com dívida** | `custoDeConsultaNoPeriodo` está certa e M16/M18/M19 morrem. Mas a **ordenação** — que é o que decide qual preço vale — sobrevive à mutação (**B222**), e os dois **call sites** que este commit existe para ligar não têm executor (**B223**) |
| 3 | Assinatura digital: **tabela de faixas** por volume | 🟢 **passa** | O modelo, o contrato e o editor sustentam a tabela. As cinco travas do `FaixasSchema` (buraco, sobreposição, última fechada, aberta no meio, primeira ≠ 1) **morrem todas** sob mutação. O editor mata 4 de 5 mutantes — é a peça mais bem testada do sprint |
| 4 | Indicador de custo **MEDIDO**, ao lado do estimado, com a diferença visível | 🔴 **reprova** | Os três valores aparecem separados e rotulados ✓. Mas o **terceiro desfecho mente** (**B220**), o numerador não tem trava nenhuma (**B221**) e o indicador nunca produziu número (§4) |
| 5 | A env var vira **fallback de leitura** durante a transição | 🟡 **passa com dívida** | O fallback funciona e a tela avisa. Mas `vemDaEnv` pode ser fixado em `false` — a tela para de avisar — e **872 testes seguem verdes** (**B224**) |

### Contra as `restricoes_inegociaveis`

| Restrição | Veredito |
|---|---|
| "A estimativa NUNCA inventa número. Sem configuração, a tela diz *indisponível*" | 🟢 **honrada** — provado por render: sem regra e sem env, `custoEstimadoDeIaCents = null`, a tela imprime "—" e *"o custo estimado fica indisponível, em vez de um número inventado"* |
| "Medido e estimado **separados e rotulados**" | 🟢 **honrada** — três `<dd>` distintos, rótulos "Estimado", "Medido", "Diferença" |
| "Mês sem recarga **não produz zero**: produz *sem recarga no período*" | 🟡 **honrada na letra, quebrada no terceiro desfecho** — o valor é `—`, nunca `R$ 0,00` ✓. Mas quando **os dois** faltam a frase afirma um consumo que não houve (**B220**), e o rodapé imprime *"R$ 0,00 de recarga"* logo abaixo da frase que diz que não houve recarga |

### Contra `o_que_o_modelo_de_faixas_NAO_expressa`

Os dois limites declarados na SPEC (**excedente por porcentagem** e a **troca de
modelo acima de 40 mil assinaturas/mês**) foram conferidos e o código **se
comporta como a SPEC descreve, sem fingir o contrário**: `precoUnitario` em
volume 40.001 devolve o preço da última faixa (90) e `custoEstimado` devolve
`40001 × 90` — extrapolação linear silenciosa. Está **correto para o contrato de
hoje** e é exatamente o que a SPEC diz que deixa de servir naquele dia.
**Não vira achado** — é escopo futuro registrado, não defeito. Vale só a nota:
nada na tela avisa ao cruzar 40 mil, e o dia em que isso acontecer é o dia em
que o número fica errado sem sintoma.

`dependencia_fora_do_sprint` (a cap de 100 KB na exportação, no `apps/web`):
**fora do alcance deste gate**, confirmado como não implementada aqui. Continua
sendo o que sustenta o modelo de uma dimensão só.

---

## A aritmética das faixas — o que foi atacado, e o que resistiu

Atacado com desconfiança, como pedido. **Nenhum erro de borda encontrado.**

Tabela de sonda `1–100 = R$1,50 · 101–500 = R$1,20 · 501+ = R$0,90`:

| volume | 0 | 1 | 99 | **100** | **101** | 499 | **500** | **501** | 502 |
|---|---|---|---|---|---|---|---|---|---|
| `precoUnitario` | **null** | 150 | 150 | **150** | **120** | 120 | **120** | **90** | 90 |
| `custoEstimado` | **null** | 150 | 14850 | 15000 | 12120 | 59880 | 60000 | 45090 | 45180 |

As duas bordas (100→101 e 500→501) trocam de faixa no ponto exato: `>=` e `<=`
são os dois inclusivos, e casam com o `minQty`/`maxQty` inclusivos do schema e
do banco. `custoEstimado` é `unit × volume` — **não progressivo**, como a SPEC e
o docblock documentam.

Mutações que **morreram** (a trava existe e vale):

| Mutação | Desfecho |
|---|---|
| M2 — borda superior `<=` vira `<` | 🟢 morre |
| M3 — borda inferior `>=` vira `>` | 🟢 morre |
| M4 — `custoEstimado` para de multiplicar pelo volume | 🟢 morre |
| **M4b — `custoEstimado` vira PROGRESSIVO por degrau** | 🟢 **morre** — a escolha documentada está trancada por teste, não só por comentário |
| M6 — medido: sem recarga vira **zero** | 🟢 morre |
| M7 — medido: sem consumo vira **zero** | 🟢 morre |
| M8 — desvio aceita estimado zero (divisão por zero) | 🟢 morre |
| M9 / M10 — `regraVigenteEm` perde o mês da própria regra / devolve a mais recente de todas | 🟢 morrem (2 e 4 testes) |
| M11–M14 — as quatro travas do `FaixasSchema` | 🟢 morrem |
| M28 / M30 / M31 / M32 — o "até" derivado, a renumeração ao remover, o 1º campo travado, a sugestão da faixa nova | 🟢 morrem |

Mutante **equivalente** (não é achado): M5 — `if (volume <= 0)` vira `< 0` em
`precoUnitario`. Com `minQty >= 1` garantido pelo schema, o `.find` já devolve
`undefined` em volume 0. A guarda é defensiva e redundante.

---

## O editor de faixas — a afirmação "torna IMPOSSÍVEL" é falsa (B225)

Três docblocks afirmam que derivar o "até" **torna impossível** produzir buraco
ou sobreposição pela tela, e que *"o contrato nunca precisa recusar por esses
dois motivos"*. Ataquei do jeito pedido — apagando, reordenando e digitando fora
de ordem. **A tela produz sobreposição.**

Digitando os começos `1`, `500`, `200` (o campo aceita qualquer número; só a
primeira linha é travada), `custo-dialog.tsx:103-112` monta:

```
[ {minQty:1, maxQty:499}, {minQty:500, maxQty:199}, {minQty:200, maxQty:null} ]
```

e o contrato **recusa**: *"faixas se sobrepõem em 200: o mesmo volume teria dois
preços"*. Ou seja: o dado está protegido — **pelo contrato**, que a afirmação diz
não ser necessário. Duas consequências reais:

1. **A prosa mente sobre onde mora a garantia.** Quem for simplificar o
   `FaixasSchema` um dia vai ler três docblocks dizendo que aquela recusa é
   inalcançável. Ela não é.
2. **O "até" exibido diverge do que é enviado.** O display é
   `Math.max(Number(proxima.minQty) - 1, Number(l.minQty) || 1)` — o `Math.max`
   **clampa**. Com `1, 500, 200` a tela desenha uma tabela plausível ("de 500 até
   500", "de 200 daí para cima") enquanto o payload carrega `maxQty: 199`. O
   clamp esconde o erro em vez de mostrá-lo, e a pessoa só descobre no submit.

O resto do ataque **não passou**: apagar a primeira linha renumera o topo para 1
(M30 morre), a linha 1 é `disabled` (M31 morre), a sugestão de faixa nova é
`última+1` (M32 morre), não dá para esvaziar a tabela (o botão de lixeira some
com uma linha só), `minQty` duplicado é recusado, e o índice único
`(ruleId, minQty)` é a terceira rede.

---

## Os 9 sobreviventes — onde a malha não existe

Todos com **872/872 verdes**. Cada linha é uma trava vazia no sentido do B182:
o defeito e o conserto produzem o mesmo resultado no CI.

| # | Mutação | Consequência real se entrar | Achado |
|---|---|---|---|
| **M17** | `custoDeConsultaNoPeriodo`: `orderBy validFrom desc` → **`asc`** | **A regra mais VELHA passa a valer para sempre.** Criou a 2ª regra? As três telas congelam no primeiro preço, calado | **B222** 🟡 |
| **M20** | Detalhe do cliente volta a ler `getAvgCostCentsPerConsult()` direto | Desfaz metade do commit `3d1e41c`. E o mutante nem **importa** o símbolo — se a linha rodasse, seria `ReferenceError`. Ela **nunca roda** | **B223** 🟡 |
| **M21** | Início: os dois meses usam o custo do mês **atual** | O card diria *"o custo subiu 40%"* quando o que mudou foi a régua — o cenário que a mensagem do commit descreve palavra por palavra | **B223** 🟡 |
| **M22** | `gastoDeIaNoPeriodo` passa a contar lançamento **estornado** | Dinheiro que voltou entra como gasto. Numerador inflado | **B221** 🟡 |
| **M23** | `competenceDate` → `cashDate` | Custo/consulta altíssimo no mês da compra e zero no mês do uso — o cenário que o docblock descreve | **B221** 🟡 |
| **M24** | Some o filtro `category: "IA_RECARGA"` | **Todo custo da empresa** vira recarga de IA | **B221** 🟡 |
| **M25** | `vemDaEnv` fixo em `false` | A tela para de avisar que o número vem do servidor — é o item 5 do escopo | **B224** 🟡 |
| **M26** | O estimado usa a env **mesmo havendo regra** | A regra salva não aparece. O sprint inteiro vira decoração | **B224** 🟡 |
| **M27** | `Math.max(consultasDeIa, 1)` → volume cru | Mês sem consulta perde o estimado sem motivo | **B224** 🟡 |
| M15 | `FaixasSchema` para de **ordenar** antes de validar | Só afeta o sentido "aceitar tabela válida fora de ordem" — inalcançável pela tela, alcançável por `salvarCustoAction` (que recebe `unknown`) | **B228** 🔵 |
| M29 | 1ª faixa deixa de ser forçada em 1 | Equivalente na prática (campo `disabled`, `faixasAtuais` sempre começa em 1) | — |

### Por que o M17 é o achado assinatura deste gate

`apps/admin/test/custos-fonte.test.ts` foi escrito **exatamente** para fechar uma
mutação que não acendeu, e o docblock dele diz:

> *"O dublê imita o `WHERE <= periodo` + `ORDER BY DESC` + `TAKE 1` inteiro,
> porque a ORDENAÇÃO é o que decide qual preço vale — dublê que devolvesse a
> lista crua deixaria justamente a garantia sem prova."*

O dublê **não** imita o `ORDER BY`: ele **ordena por conta própria**, com um
`.sort()` fixo, e **ignora `args.orderBy`**. O teste
*"é a regra VIGENTE NO PERÍODO, e não a mais recente"* passa porque o dublê
ordena, não porque a query ordena. Trocar `desc` por `asc` no código real não
muda nada nele. A garantia que o arquivo existe para trancar **continua
destrancada** — pela mesma forma de defeito que o arquivo documenta.

O consertozinho é uma linha: o dublê ler `args.orderBy` (ou pelo menos devolver
a lista em ordem **crescente** e deixar o `take` decidir, para que `asc` produza
a resposta errada).

---

## Sabotagem — observado × esperado

| Cenário | Esperado | Observado |
|---|---|---|
| Sem recarga, **com** consumo (800 consultas, R$ 0) | "sem recarga no período" | 🟢 *"Sem recarga neste mês — o crédito usado foi comprado antes."* |
| **Com** recarga, sem consumo (0 consultas, R$ 500) | causa própria, nunca zero | 🟢 *"Sem consulta neste mês."* |
| **Sem os dois** (0 consultas, R$ 0) | causa própria | 🔴 *"Sem recarga neste mês — **o crédito usado foi comprado antes**"* — **afirma um consumo que não houve** (**B220**) |
| Rodapé em qualquer um dos casos com gasto 0 | — | 🟡 imprime *"R$ 0,00 de recarga"* logo abaixo da frase que diz que não houve recarga (**B220**, item 2) |
| Sem regra **e** sem env | "indisponível", nunca número | 🟢 "—" + *"o custo estimado fica indisponível, em vez de um número inventado"* |
| Campo "A partir de" **apagado** numa faixa | erro em pt-BR, apontando o campo | 🔴 ***"Too small: expected number to be >0"*** — inglês, e sobre `maxQty`, que é **derivado** e não tem campo (**B246**, já aberto — este é o caminho mais alcançável dele) |
| `minQty` duplicado (`1, 500, 500`) | recusa | 🟢 *"faixa que termina (499) antes de começar (500)"* |
| `minQty` fora de ordem (`1, 500, 200`) | recusa | 🟢 recusa — mas **pelo contrato**, não pela tela (**B225**) |
| Regra futura no histórico (dez/2026 vista em ago/2026) | marcada como futura | 🟡 *"desde dezembro de 2026"*, sem marca — só a ausência do selo "vigente" distingue (**B228**) |
| Duas regras no mesmo mês | 409 de negócio | 🟢 no código (`P2002 → RegraDeCustoJaExisteError`, mensagem que ensina a saída). **Sem executor** — nunca rodou contra Postgres |

---

## Carga e arquitetura — veredito nas 3 faixas

Volumetria real medida em dev, não estimada.

| Faixa | Estado | Dado que sustenta |
|---|---|---|
| 🟢 **Confortável** | **`CompanyCostRule`/`CompanyCostTier`** | 2 regras hoje; o próprio docblock projeta "dezenas de linhas por ano". `readRegrasDeCusto` traz tudo sem paginar — **correto**: paginar aqui seria complexidade sem problema. Índice `(key, validFrom)` cobre a busca por período |
| 🟢 **Confortável** | **`gastoDeIaNoPeriodo`** | 1 linha `IA_RECARGA` no livro-caixa. `aggregate` com faixa de data; o `CompanyLedgerEntry` já tem índice de data do sprint 9 |
| 🟡 **Atenção** | **`consumoDeIaNoPeriodo` varre `AiUsageEvent`** | 126 eventos hoje. O índice é `(tenantId, period)` e a query filtra **só** `period` — **varredura**. Já está registrado no docblock, e o gatilho declarado (`@@index([period])` quando a tabela passar das dezenas de milhares) **continua correto**. Reforço: essa função agora é o **denominador de um número de dinheiro**, então ela ganhou um segundo leitor por página |
| 🟡 **Atenção** | **`getPainelDeCustos` faz 3 queries por render, com `force-dynamic`** | `Promise.all` de 3 — paralelas, sem N+1. Mas a página é `force-dynamic` e não tem cache: cada F5 são 3 idas ao Neon numa tela que muda "uma vez por trimestre, quando muito" (o próprio docblock). O free tier do Neon limita **horas de compute** (AGENTS.md). Gatilho para agir: a tela entrar em rotina de acompanhamento diário, ou o compute do Neon aparecer no painel de uso |
| 🟢 **Confortável** | **Rate limit** | `salvar` usa `ADMIN_COUPON_WRITE_LIMIT`, `painel` usa `ADMIN_COUPON_LIST_LIMIT` — reuso correto. Dívida herdada e já registrada: o limitador é `Map` em memória |

**Nada aqui pede evolução de arquitetura agora.** Os dois 🟡 são de observação,
com gatilho numérico declarado, e nenhum deles bloqueia o sprint.

---

## O que bloqueia o `done`

Em ordem de peso. **Nenhuma correção foi aplicada e nenhum teste foi escrito por
este gate** — a árvore está byte a byte igual a `3d1e41c`.

1. **B220 🟡 — o terceiro desfecho do custo medido afirma um fato que não
   aconteceu.** É a `restricao_inegociavel` nº 3 quebrada no espírito. Conserto
   pequeno: um ramo a mais no `vazio` de `page.tsx:118-122`, e não imprimir
   "R$ 0,00 de recarga" no rodapé quando o gasto é zero.
2. **B222 🟡 — a trava vazia dentro do arquivo antitrava-vazia.** O que o sprint
   promete ("a regra vigente, não a mais recente") continua sem prova. Uma linha
   no dublê.
3. **B221 + B224 🟡 — `gastoDeIaNoPeriodo`, `getPainelDeCustos` e
   `salvarCustoAction` sem teste nenhum.** Seis mutações verdes sobre o caminho
   do dinheiro. É a maior superfície nova do sprint e a menos coberta.
4. **B223 🟡 — os dois call sites que este commit existe para ligar não têm
   executor.** O do detalhe do cliente **nunca é executado por teste algum** —
   provado: o mutante referencia um símbolo não importado e mesmo assim 872
   passam.
5. **B246 🔵 — mensagem de erro em inglês na tela** — **já aberto** pelo gate
   `verificar-seguranca:piso`. Este gate acrescenta o caminho **mais alcançável**
   de todos, que aquele relatório não lista: basta **apagar** o campo "A partir
   de" de uma faixa. `Number("")` vira `0`, o `maxQty` derivado vira `-1`, e o
   `issues[0]` que a action devolve é *"Too small: expected number to be >0"* —
   inglês, e sobre um campo **derivado**, que a pessoa não tem como corrigir. As
   seis issues que o Zod emite nesse caso incluem duas em pt-BR; a escolhida é a
   pior das seis.

Não bloqueiam, mas ficam registrados: **B225** 🔵 (a prosa do "impossível"),
**B226** 🔵 (duas implementações do preço vigente), **B227** 🔵 (numerador em UTC
e denominador em São Paulo), **B228** 🔵 (acabamentos).

⚠️ **Este gate não é o único que reprova.** O `verificar-seguranca:piso` do mesmo
sprint já abriu **B240–B246**, e o **B240 🔴** (a tela de custos devolve dado de
negócio **sem nenhuma linha de trilha**, contra a invariante 8 do AGENTS.md) está
marcado lá como *"bloqueia o `done` do sprint 12"*. Os dois relatórios são
independentes e **não se sobrepõem** — só o B246 encosta num achado meu, e por
isso ele **não foi reaberto** com número novo.

**Para o `evaluator`:** o item 4 do escopo ("indicador de custo MEDIDO") é o
único que reprova por comportamento. Os itens 1, 2 e 5 passam com dívida de
malha; o item 3 (faixas) passa limpo. Os gates `verificar-seguranca:piso`,
`conserta-design-ruim` e `acessibilidade` são de outros donos e não foram
avaliados aqui.
