# Sprint 4 · `acessibilidade`

| | |
|---|---|
| **Data** | 2026-08-09 |
| **Dono do gate** | `design-review`, junto com o coder de frontend |
| **Veredito** | 🟢 passou, **com 3 🟡 designados** |
| **Escopo** | Sprint 4, feature 4.2 — seção de cupons em `/planos` |
| **Régua** | WCAG 2.1 AA |

> **Proveniência.** Reconstrução retroativa escrita pelo `docs-writer` em
> 09/08/2026 a partir de `sprints[3].gates_resultado` da
> `docs/specs/SPEC-ADMIN-OPERACAO.json`. **Não é o relatório do
> `design-review`.**

## O que foi exercido

Autoauditoria de acessibilidade sobre os componentes de cupom da feature 4.2:
semântica, ARIA, navegação por teclado, alvos de toque e preservação de
estrutura no layout de 375px.

## Achados

**3 🟡 designados.** Nenhum 🔴. Os 🟡 não bloqueiam o fechamento — mas o
conteúdo dos três **não ficou registrado** (ver "O que este relatório não tem").

## Corroboração independente do `evaluator`

Medida no código, com arquivo e linha:

| O que | Onde |
|---|---|
| `role="radiogroup"` com `aria-labelledby`, `aria-required` e `aria-invalid`; `aria-describedby` no grupo da **trava do B42** | `coupon-editor.tsx:805-855` |
| Alvo de paginação **sem destino** vira `<span aria-disabled>` em vez de âncora morta | `coupons-pagination.tsx:2539-2563` |
| O **modo card de 375px preserva a semântica de tabela** (`row` por linha) — o layout muda, a estrutura para leitor de tela não | travado por teste em `cupons-tabela.test.tsx:184` |

O terceiro é o mais relevante: é o ponto onde responsividade costuma destruir
semântica em silêncio, e aqui há **teste** impedindo a regressão, não só
implementação correta.

## Estados e texto que o gate encosta

Registrados na avaliação do sprint, e citados aqui porque acessibilidade
inclui o que a interface **diz**, não só como ela é marcada:

- O estado vazio explica que o FUNDADOR nasce de `scripts/stripe-setup.mjs` e
  não daquele formulário (`coupons-section.tsx:309-329`) — em vez de um vazio
  mudo.
- A confirmação de desativar diz que quem já usa "continua com o desconto
  exatamente como está — isto não cancela" (`coupon-deactivate.tsx:137`).
- A tela declara que filtro e ordenação valem para a **página carregada**, não
  para a conta inteira — limitação da API do Stripe, dita em vez de deixada
  para o usuário concluir errado.

## Os 3 🟡 — RECUPERADOS em 09/08/2026

Quando este arquivo foi escrito, o conteúdo dos três 🟡 não estava em lugar
nenhum e foi registrado como perdido. **Estava com o `design-review`**, no
relatório original, e foi recuperado no mesmo dia. Situação de cada um:

| # | Achado | Situação |
|---|---|---|
| 1 | `coupon-filters.tsx:71,96,121` — `<label>` sem `htmlFor` | ✅ **CORRIGIDO** pelo frontend em 09/08, junto com o mesmo defeito em "Tipo de desconto" e "Duração" do editor |
| 2 | `packages/ui/src/input.tsx` — `aria-invalid` não pintaria a borda | ⚪ **FALSO POSITIVO, provável.** Investigado na folha compilada: `.aria-invalid\:border-danger[aria-invalid=true]` tem especificidade (0,2,0) e vem **depois** de `focus-visible:border-primary`, então **vence**. A leitura mais provável é que o elemento inspecionado não tinha o atributo na hora — o componente usa `aria-invalid={erro ? true : undefined}`, que o **omite** fora do erro. Fechado como investigado, não como pendência |
| 3 | Borda de campo a **2,91:1** sobre `--bg` | 🟡 **CONFIRMADO** e virou **B66** em `docs/BUGS.md`. É só no tema claro, vale para toda lista do painel, e o conserto é do DS/sprint 5 |

> O item 2 é o mais instrutivo dos três: um achado de acessibilidade que
> **não se confirma** só se distingue de um que se confirma indo à folha
> compilada. Registrar "investigado, provável falso positivo, eis o porquê"
> vale mais que apagar — o próximo a inspecionar aquele componente fora do
> estado de erro vai ver a mesma coisa e reabrir o mesmo item.

Some um **quarto**, levantado pelo frontend e **não verificável sem tela**: com
o diálogo já rolado até o fim, o campo de teto revelado pode nascer **abaixo da
dobra** no momento do clique. Não há auto-scroll, e isso foi **deliberado** —
mover a tela sob o dedo é pior que revelar fora de vista. Fica como **ponto
para o `design-review` olhar com a página aberta**, não como bug provado.

## O que este relatório não tem
- Se rodou **axe** (ou equivalente automatizado) e qual foi a saída. O sprint 3
  registra axe no aspecto medível do gate de design; para o sprint 4 isso é
  presumido, não registrado — e presunção não entra em relatório.
- Verificação de navegação por teclado ponta a ponta no diálogo de duas etapas
  (foco inicial, armadilha de foco, `Esc`): não há registro de que rodou nem de
  que não rodou.
- Teste com leitor de tela real.

> Os 3 🟡 sem conteúdo são o achado de processo mais concreto desta
> reconstrução: um 🟡 que ninguém consegue nomear não é rastreável, e portanto
> não é diferente de um achado perdido. **Decisão pendente para o dono:** ou os
> três viram itens com ID em `docs/BUGS.md`, ou se aceita explicitamente que se
> perderam. O sprint 3 fez o certo aqui — seus 🟡 viraram B60 a B65, todos com
> dono.

## Fonte

`docs/specs/SPEC-ADMIN-OPERACAO.json` → `sprints[3].gates_resultado["acessibilidade"]`
e `sprints[3].avaliacao_do_evaluator.provado_pelo_evaluator`.
