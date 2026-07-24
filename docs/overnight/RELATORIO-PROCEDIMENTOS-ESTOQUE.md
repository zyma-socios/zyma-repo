# Épico 31 — Procedimentos e estoque integrado ao financeiro

**Branch:** `feat/procedimentos-estoque` (base: `dev`, depois dos Épicos 29 e 30)
**Origem:** reunião de 23/07/2026.

## Fase entregue

**Fase 1 completa. A Fase 2 NÃO entrou** — e isso é decisão, não falta de tempo: o
prompt manda entregar uma fase sólida em vez de duas pela metade, e a baixa automática
depende de a Fase 1 estar mergeada **e testada com uso real**, que ainda não aconteceu.
Detalhes do que falta em §8.

## Skills usadas

- **`conserta-design-ruim`** — lista em vez de tabela na tela de estoque (uma tabela de
  cinco colunas em 375px vira rolagem lateral para ler saldo, que é o que a pessoa veio
  ver), coluna única nos formulários e alvos de toque nos botões de ação.
- **`design:ux-copy`** — o empty state que **convida sem cobrar** (o estoque é opcional),
  a mensagem de saldo insuficiente que diz o que fazer, e o rótulo do botão que anuncia o
  valor que vai para o financeiro antes do clique.

## Resumo

Insumo com **saldo derivado dos movimentos**, baixa manual que lança a despesa no ledger
v2, aba de procedimentos no paciente e indicador de estoque baixo. `lint`, `check-types`,
`test`, `build` verdes; isolamento por tenant testado; security review rodada com **dois
achados, ambos meus e corrigidos** (§6).

---

## 1. Saldo derivado — a decisão que define o resto

**Não existe coluna de saldo.** O saldo é `entradas − saídas`, calculado da tabela de
movimentos, exatamente como o saldo de conta do financeiro (Épico 12).

Um campo `saldo` que se incrementa é a origem clássica de estoque que "desbate": basta uma
escrita perdida, uma transação revertida ou dois pedidos simultâneos, e o número deixa de
corresponder à história — sem que ninguém consiga dizer desde quando. Derivado, ele é
recalculável a qualquer momento e não tem como divergir de si mesmo. Há teste provando que
**a ordem dos movimentos não altera o saldo**, que é a propriedade que garante isso.

Duas consequências de desenho:

- **`quantity` é sempre positiva; quem dá o sinal é `kind`.** Guardar negativo para saída
  faria o mesmo número significar coisas diferentes conforme outra coluna, e a soma
  deixaria de ser conferível a olho.
- **Só existem `ENTRADA` e `SAIDA`.** Um terceiro tipo "AJUSTE" com sinal embutido tornaria
  a soma ambígua. Correção de inventário é entrada ou saída com o **motivo**
  `AJUSTE_INVENTARIO` — a intenção fica no motivo, o saldo continua uma subtração trivial.

**Quantidade é inteiro na unidade declarada.** A unidade diz o que o número significa
("ml", "ampola", "caixa"), e quem consome meia caixa na verdade consome 15 unidades. O repo
já evita `Decimal` (percentuais em basis points, dinheiro em centavos) pelo mesmo motivo:
ponto flutuante acumula erro em quantidade como acumula em dinheiro.

## 2. Baixa negativa bloqueada

Item explícito do DoD, e a regra tem opinião: **saldo negativo é recusado**. Um estoque que
aceita ficar negativo não está registrando consumo, está registrando que alguém errou — e o
erro some dentro de um número que ninguém mais explica. O caminho para "consumi mais do que
tinha cadastrado" é lançar a entrada que faltou, e é isso que a mensagem de erro diz, em vez
de só recusar.

Zerar é permitido: saldo 0 é estado normal.

O saldo é lido **dentro da transação**, imediatamente antes de gravar — ler fora deixaria
uma janela entre a checagem e a escrita.

## 3. Integração com o financeiro

A baixa vira `FinanceTransaction` DESPESA **REALIZADO** no ledger v2 — sem sistema
financeiro paralelo, como o prompt exige. Tudo numa transação só: movimento e lançamento
nascem juntos ou não nascem, porque estoque baixado sem o custo (ou o contrário) é o tipo de
divergência que só aparece no fechamento do mês.

**O que vira custo** (`movementIsCost`, testado): saída por consumo, perda ou vencimento.
Não viram: `AJUSTE_INVENTARIO` (corrigir a contagem não gastou nada) e **entrada por compra**
— ela é dinheiro saindo, mas pode já ter sido lançada como despesa no financeiro, e lançar
de novo dobraria o gasto. Quem decide é quem registra, por uma caixa de seleção que mostra o
valor antes do clique.

**Categoria, em três degraus** — com um cuidado que quase passou: a categoria do insumo, se
declarada; senão `"Material de consumo"` **se existir**; senão `"Insumos"`. O segundo degrau
usa `findFirst` e **não** `systemCategoryId`, porque "Material de consumo" é uma das
**sugestões** do Épico 28 (`system: false`, deletável) — e `systemCategoryId` recria o que
falta como `system: true`. Recriar uma sugestão apagada como categoria do sistema
transformaria sugestão em imposição, o oposto do que o Épico 28 decidiu.

O custo unitário é gravado **no movimento**: o preço de compra muda, e o histórico tem que
continuar contando a história certa mesmo depois de o cadastro mudar.

## 4. Aba de procedimentos no paciente

**Não é entidade nova.** Procedimento é um `EncounterType` desde o Épico 29, então a aba é um
recorte da mesma tabela. Criar um modelo `Procedimento` ao lado significaria registrar a
mesma coisa em dois lugares — o Épico 30 já pagou esse pedágio ao decidir que a anamnese
escreve no prontuário em vez de guardar ao lado.

Encontros `DESCARTADA` ficam de fora: cancelado não é procedimento realizado.

## 5. RBAC

**`financeiro:manage_expenses`**, reusando a concessão existente em vez de criar um recurso
`estoque` novo. Dois motivos: a baixa lança despesa no ledger, então quem mexe em estoque é
exatamente quem lança despesa; e cada recurso novo na matriz é mais uma coisa para manter em
sincronia nos quatro papéis. Se um dia estoque precisar de gente que não mexe em dinheiro,
vira recurso próprio — e a mudança fica num lugar só.

Gate no **servidor** (`/estoque` redireciona), não escondendo o item do menu. O `roles` do
menu só decide o que aparece, nunca o que a pessoa alcança.

**AuditLog em toda movimentação**, inclusive nas que não viram dinheiro — a pergunta "quem
deu baixa nisso?" vale sempre. O registro guarda saldo anterior e novo, que é o que permite
reconstruir a história sem recalcular tudo.

## 6. Security review — dois achados, os dois meus

### Alto · conteúdo clínico vazando na aba de procedimentos

A primeira versão da aba carregava `queixaPrincipal` do rascunho e mostrava **para qualquer
um que abrisse a ficha do paciente**, incluindo SECRETARIA e ADMIN puro. Para um
procedimento, esse campo é o que foi FEITO no paciente ("drenagem de abscesso em antebraço
direito") — conteúdo clínico, não metadado. É o padrão exato dos dois achados críticos do
Épico 14, cometido de novo por mim.

Corrigido com dois gates: `read_metadata` decide se a aba lista alguma coisa,
`read_content` decide se o título é lido do banco — a consulta nem acontece para quem não
pode ver. Sem `read_content` a aba ainda funciona: mostra que houve procedimento, quando e
em que estado.

### Médio · `sessionId` do movimento aceito sem validação

O vínculo com o encontro é opcional e não tem FK, então a coluna aceitava qualquer string —
inclusive o id de um encontro de outra clínica. O RLS impede **ler** o de outro tenant, mas
não impede **escrever** o id. Um ponteiro podre agora viraria baixa no encontro errado na
Fase 2, que vai justamente ler esse vínculo. Passou a validar que o encontro existe nesta
clínica.

**Limpo nos demais pontos:** a categoria vinda do cliente é validada como existente no
tenant e do tipo DESPESA (senão um id de categoria de receita entraria e o custo cairia numa
categoria de entrada); `update`/`archive` por id são protegidos pelo RLS; `unitCostCents` é
limitado por Zod e não representa escalação (quem tem `manage_expenses` já lança despesa
arbitrária pelo financeiro); XSS coberto (React escapa).

## 7. Verificação

```
pnpm turbo lint check-types test   → 17 tasks, 17 successful
pnpm turbo build                   → 3 tasks, 3 successful  (rota /estoque no manifesto)
```

- **17 testes novos** em `packages/core/src/estoque/stock.test.ts`: saldo derivado, a
  independência de ordem, baixa que zera, baixa negativa bloqueada, mínimo que desliga o
  aviso e o que vira custo.
- **Isolamento por tenant** (item do DoD), testado em quatro ângulos contra o banco real:
  ```
  B enxerga insumo de A? ............. não ✓
  B lê movimento de A por id direto? . não ✓
  saldo derivado em A (10 − 3) ....... 7  ✓
  sem tenant, insumos visíveis ....... 0  ✓ (fail-closed)
  ```
- **RLS** das duas tabelas na mesma migration (ENABLE + FORCE + policy fail-closed).

### Limitação honesta

**A tela de estoque não foi exercitada por clique.** Verifiquei tipos, lint, build,
isolamento no banco e a lógica pura por teste — mas cadastrar um insumo, dar uma baixa e ver
a despesa aparecer no financeiro é um caminho que só o uso real fecha. Com o seed de
desenvolvimento agora existindo, esse roteiro é rápido de rodar numa conta de gestão, e é o
que eu faria antes de considerar a Fase 1 "testada" para efeito de liberar a Fase 2.

## 8. Fase 2 — o que falta e por quê

Não entrou. O que ela exige:

1. modelo de ligação **tipo de procedimento → insumos consumidos** (com quantidade por
   procedimento);
2. baixa automática ao aprovar um encontro do tipo `PROCEDIMENTO`, reusando
   `registerMovement`;
3. tratamento do caso em que **falta saldo** no meio de um atendimento — que é uma decisão
   de produto, não técnica: bloquear a aprovação do prontuário por falta de gaze seria
   inaceitável, então provavelmente registra o consumo, deixa o saldo negativo explícito ou
   avisa sem bloquear. **Isso precisa ser decidido antes de codar.**

O item 3 é o motivo real de parar aqui: a Fase 2 tem uma pergunta de produto em aberto, e o
prompt manda parar e perguntar nesses casos.

## 9. Fora do escopo

Odontograma (adiado na reunião), IA, ICP, DeepSeek — nada tocado.

## Arquivos

| Camada | Arquivo |
|---|---|
| Contrato | `contracts/src/estoque.ts` (novo) |
| Banco | `schema.prisma` + `migrations/20260724023542_estoque_insumos/` (com RLS) |
| Domínio | `core/src/estoque/stock.ts` (+ teste) |
| Servidor | `lib/actions/estoque.ts` (novo) |
| Interface | `app/(app)/estoque/page.tsx`, `components/estoque/estoque-client.tsx` (novos), aba de procedimentos na ficha do paciente, `nav.ts` |

Nenhuma variável de ambiente nova.
