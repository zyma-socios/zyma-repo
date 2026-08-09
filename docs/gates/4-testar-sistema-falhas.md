# Sprint 4 · `testar-sistema:falhas`

| | |
|---|---|
| **Data** | 2026-08-09 |
| **Dono do gate** | `qa-tester` |
| **Veredito** | 🟢 passou |
| **Escopo** | Sprint 4 — Controle de cupons, cenários de falha |
| **Árvore** | `feat/admin-s4-cupons`, avaliado em `5819ce4` |

> **Proveniência.** Reconstrução retroativa escrita pelo `docs-writer` em
> 09/08/2026 a partir de `sprints[3].gates_resultado` e
> `sprints[3].avaliacao_do_evaluator` da `docs/specs/SPEC-ADMIN-OPERACAO.json`.
> **Não é o relatório do `qa-tester`** — esse foi entregue como sumário de
> orquestração e nunca virou arquivo.

## Por que este gate existe neste sprint

O `gates_razao` do sprint é explícito: integração que **mexe em pagamento**
sobe o piso para `full` e injeta `testar-sistema:falhas`. O cupom escreve
direto na API do Stripe (D51), sem tabela local — então toda falha de
dependência externa é falha de produto, não de infraestrutura de outro.

## O que foi exercido

**44 testes** de cenário de falha:

- **Stripe fora** — queda de conexão na listagem.
- **429** — rate limit da API.
- **Credencial expirada.**
- **O órfão da D51 ponta a ponta** — o caso em que o Stripe cria e o passo
  seguinte falha, deixando um desconto ativo que ninguém sabe que existe. É o
  risco herdado que a própria D51 nomeia como consequência.

## Achados

Nenhum defeito reportado. Gate verde na primeira passada.

## Corroboração independente do `evaluator`

- **Queda de rede** (`api_connection_error`) na listagem → a resposta é
  `{ok:false, code:'bad_gateway', error:'Não foi possível carregar os cupons
  agora. Tente de novo.'}`. Medido também o que **não** vaza: a mensagem crua
  (`connect ECONNREFUSED 10.0.0.1:443`) fica no log e não chega à tela.
- **Classificação de órfão** reproduzida com a trilha dublada: com dois cupons
  de `metadata.origem='admin'` e trilha existindo só para um,
  `listOrphanCoupons()` devolve apenas o outro. A separação `sem_trilha` ×
  `sem_codigo` funciona — são urgências diferentes (um desconto ativo que
  ninguém conhece × um resto morto que ninguém resgata), e achatá-las faria a
  tela dizer "2 órfãos" escondendo que só um está sangrando.
- **`varreduraCompleta`** — o bloco de reconciliação some quando não há órfão
  **e** a varredura foi completa, mas **permanece** quando a varredura parou no
  teto: "zero" ali não quer dizer "não há". Há teste para os dois lados
  (`cupons-tabela.test.tsx:314` e `:321`).

## Varredura de sabotagem

Pedida explicitamente na avaliação, e registrada aqui porque é resultado de
execução, não de leitura. A mutação plantada em
`packages/contracts/src/coupon.ts` (um `if (false && ...)` desligando o XOR
percentual×valor) **não está na árvore nem commitada**: o `superRefine`
(`coupon.ts:315-349`) está íntegro — e, mais importante que ler, a regra foi
**executada** e recusou.

Varredura por resíduos do mesmo gênero em todo o diff do sprint e nos dois
pacotes — `if (false` / `&& false` / `|| true`, `.skip(` / `.only(` / `xit(` /
`xdescribe(`, `@ts-ignore` / `@ts-expect-error`, `eslint-disable`, `TODO` /
`FIXME` / "temporário" / "por enquanto": **zero resíduos**. Os aparentes são
legítimos e foram julgados um a um:

- `if (Number.isNaN(carimbo)) return true` em `carimboForaDaJanela` é
  **fail-closed** — carimbo ilegível reprova.
- `aria-disabled` é atributo, não desligamento.
- `r.ok === false &&` é forma de asserção.
- O único `eslint-disable` do escopo (`contracts/src/admin.ts:77`,
  `no-control-regex`) é anterior a este sprint e justificado na linha.

> Método que vale registrar: o XOR percentual×valor **não** foi conferido lendo
> o `superRefine`. Foi conferido mandando `{percentOff:10, amountOffCents:500}`
> pela action real e medindo `validation` + zero chamadas de rede. Sabotagem em
> código de cobrança é exatamente o que sobrevive a uma leitura e morre numa
> execução.

## O que este relatório não tem

- A lista nominal dos 44 testes.
- O detalhe do que foi medido nos cenários **429** e **credencial expirada** —
  o registro que sobrou nomeia os cenários, mas só o de queda de rede tem
  asserção transcrita.
- Cenário de concorrência (duas criações simultâneas do mesmo código) não
  aparece no registro; não dá para afirmar que rodou nem que não rodou.

## Fonte

`docs/specs/SPEC-ADMIN-OPERACAO.json` → `sprints[3].gates_resultado["testar-sistema:falhas"]`,
`sprints[3].avaliacao_do_evaluator.provado_pelo_evaluator` e `.julgamentos[5]`.
