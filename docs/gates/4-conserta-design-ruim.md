# Sprint 4 · `conserta-design-ruim`

| | |
|---|---|
| **Data** | 2026-08-09 |
| **Dono do gate** | `design-review`, junto com o coder de frontend |
| **Veredito** | 🟢 passou, **após 5 correções aplicadas** |
| **Escopo** | Sprint 4, feature 4.2 — seção de cupons em `/planos` |

> **Proveniência.** Reconstrução retroativa escrita pelo `docs-writer` em
> 09/08/2026 a partir de `sprints[3].gates_resultado` da
> `docs/specs/SPEC-ADMIN-OPERACAO.json`. **Não é o relatório do
> `design-review`.** Este é o gate do sprint com o registro mais pobre — ver
> "O que este relatório não tem", que aqui é a seção mais importante.

## O que foi exercido

Autoauditoria de design sobre os componentes de cupom da feature 4.2, com o
checklist da skill: contraste (WCAG), 375px real, densidade, tokens do design
system.

## Achados — 5 correções aplicadas, 2 delas 🔴

| # | Severidade | Achado |
|---|---|---|
| 1 | 🔴 | **Contraste 4,37:1** — abaixo do piso AA de 4,5:1 |
| 2 | 🔴 | **Scroll horizontal a 375px** |
| 3–5 | não registrada | Três correções aplicadas cujo conteúdo não ficou registrado |

As cinco foram **aplicadas** — o veredito 🟢 é pós-correção, não apesar delas.
Nenhuma ficou pendente.

## Corroboração independente do `evaluator`

O `evaluator` **não remede contraste** — é gate de outro dono, e refazer a
medição seria assumir papel alheio. O que ele corroborou foi o critério
objetivo que a regra 6 do `AGENTS.md` cobra:

> **Zero cor crua** em todos os `_components/` de cupom — nenhum literal
> hexadecimal. Ou seja: só token do design system.

Isso não substitui a medição de contraste; prova a condição estrutural que
torna o contraste corrigível num lugar só.

## Nota de fronteira — o componente de paginação

O `page_structure` da feature 4.2 nomeia "paginação — origem:
`packages/ui/pagination`", e o entregue é `coupons-pagination.tsx`, componente
próprio. Isso foi julgado e **não é violação da regra 6** — ela trata de token,
estados completos, 375px e as duas autoauditorias, não de duplicação de
componente. É divergência de SPEC, e está registrada como tal
(`divergencias_para_o_docs_writer[8]`).

No mérito: `<Pagination>` pede `{page, totalPages, hrefFor(page)}`, e sob cursor
as duas premissas são falsas — o Stripe responde `has_more`, nunca contagem, e
"a página 3" só existe depois de percorrer a 1 e a 2. Pesa a favor do entregue:
o componente novo **reusa a classe de estilo** de `packages/ui` (`alvoClass` é
idêntica ao `linkClass` de lá), então não há fork visual — que é o que a regra 6
de fato protege.

Fica um 🔵: essa string agora é cópia e pode divergir. Lugar de resolver: **sprint 5**.

## O que este relatório não tem

Esta seção é grande de propósito. O registro que sobrou deste gate é um resumo
de uma linha, e a reconstrução não consegue ir além dele:

- **Quais são as correções 3, 4 e 5.** Sabe-se que foram cinco e que duas eram
  🔴; as outras três não têm conteúdo registrado em lugar nenhum.
- **Onde estava o contraste de 4,37:1** — qual elemento, qual par de cores,
  qual token passou a ser usado.
- **O que causava o scroll horizontal a 375px** e como foi resolvido.
- Se houve achados descartados por julgamento.
- Evidência visual (antes/depois) — não foi produzida.

Nada disso é recuperável do código sem refazer a auditoria, e refazê-la hoje
produziria um relatório **novo**, não o registro do que aconteceu. Fica a
ausência. É o exemplo mais claro do custo de gate sem artefato, e a razão de a
regra 2 do `AGENTS.md` existir escrita.

## Fonte

`docs/specs/SPEC-ADMIN-OPERACAO.json` → `sprints[3].gates_resultado["conserta-design-ruim"]`
e `sprints[3].avaliacao_do_evaluator.julgamentos[2]`.
