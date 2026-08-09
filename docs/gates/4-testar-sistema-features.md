# Sprint 4 · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-09 |
| **Dono do gate** | `qa-tester` |
| **Veredito** | 🟢 passou |
| **Escopo** | Sprint 4 — Controle de cupons (features 4.1 e 4.2) |
| **Árvore** | `feat/admin-s4-cupons`, avaliado em `5819ce4` |

> **Proveniência — leia antes de citar este arquivo.** Reconstrução retroativa
> escrita pelo `docs-writer` em 09/08/2026, a partir de
> `sprints[3].gates_resultado` e `sprints[3].avaliacao_do_evaluator` da
> `docs/specs/SPEC-ADMIN-OPERACAO.json`. **Não é o relatório do `qa-tester`** —
> esse foi entregue como sumário de orquestração e nunca virou arquivo. O que
> está aqui é o que ficou registrado por escrito; o que não ficou está na seção
> "O que este relatório não tem".

## O que foi exercido

- **49 testes novos** cobrindo as ações de cupom da feature 4.1.
- Espião instalado **no limite do pacote `stripe`**, para provar ausência de
  rede — não um mock da action, mas um dublê na fronteira do SDK, que é onde a
  chamada de fato sairia.
- Afirmação central do gate: nas recusas de validação, **nenhum byte sai para a
  rede** (`expect(chamadas).toHaveLength(0)`).

## Achados

Nenhum defeito reportado. Gate verde na primeira passada.

## Corroboração independente do `evaluator`

Registrada porque é o que sustenta este arquivo na falta do original. O
`evaluator` **não** se contentou com a suíte de quem implementou — o motivo
declarado foi "a suíte do coder prova o que o coder decidiu provar". Ele
escreveu `test/zz-evaluator-probe.test.ts` (temporário, removido ao fim), com
harness e dublê próprios, também no limite do pacote `stripe`, e mediu **10
asserções contra a action real**:

- `percentOff` + `amountOffCents` juntos → `{ok:false, code:'validation'}` com
  zero chamadas. Idem o inverso (nenhum dos dois preenchido).
- `duration:'repeating'` sem `durationInMonths` → `validation`, zero chamadas.
- Promotion code duplicado → `{ok:false, code:'conflict'}` com mensagem em
  português; medido também o que **não** atravessa (`already exists`,
  `resource_already_exists`, a palavra `Stripe`), e que `coupons.create` nunca
  é chamado.
- `redeemBy` no passado → `unprocessable` **antes** da rede.
- Metadata de origem chega ao SDK nas duas escritas (`coupons.create` e
  `promotionCodes.create`), com `idempotencyKey` derivada e distinta (`-c`/`-p`).
- Trilha de `coupon.created` e `coupon.deactivated` com payload completo.
- `deactivateCoupon` chama `promotionCodes.update({active:false})` e **nunca**
  `coupons.del` — o dublê expõe `coupons.del` justamente para poder reprovar.
- `listCoupons({})` devolve `modo:'test'` no contrato de resposta.
- `listOrphanCoupons()` classifica `tipo:'sem_codigo'` com `varreduraCompleta:true`.

**Densidade da malha**, medida pelo `evaluator`: nenhum arquivo de teste do
sprint tem mais `it(` que `expect(` — acoes 56/108 · sabotagem 56/123 · editor
38/97 · tabela 21/45 · modo-badge 7/12 · list-url 16/17 · contracts 45/69. Não
há teste que só executa sem assegurar.

**Suítes completas na avaliação**: `@repo/contracts` 308/308 · `admin` 505/505
(26 arquivos) · `check-types` 8/8 · `lint` 7/7.

## O que este relatório não tem

- A lista nominal dos 49 testes e quais cenários cada um cobre.
- O tempo de execução e o ambiente exato do `qa-tester`.
- Confirmação de que os 49 são os únicos — o número vem do sumário.

Os sete acceptance criteria `Manual:` do sprint (escrita em conta real do
Stripe) **não são deste gate** e continuam não executados: ver
`sprints[3].avaliacao_do_evaluator.nao_executado`.

## Fonte

`docs/specs/SPEC-ADMIN-OPERACAO.json` → `sprints[3].gates_resultado["testar-sistema:features"]`
e `sprints[3].avaliacao_do_evaluator.provado_pelo_evaluator`.
