# Épico 28 — Financeiro: visualização, filtros e categorias

> Branch: `feat/financeiro-visualizacao` (base: `dev`)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`. Confirme e registre no início do relatório.
> Origem: reunião de 23/07. É o primeiro épico da Onda 3 — rápido, muito visível, deixa o financeiro apresentável para o teste interno.

Regras globais do repo valem (`00-LEIA-PRIMEIRO.md`): tokens do DS (nunca hex), componentes de `@repo/ui`, pt-BR, e o gráfico reescrito no Épico 16 é a referência de qualidade.

---

## O que entregar (pedidos da reunião)

1. **Gráfico no topo, em destaque** e com **barras mais grossas** — hoje ele fica abaixo dos cards e as barras são finas. Mover para o topo do painel.
2. **Menos cara de planilha, mais intuitivo** — trabalho de design, não só de posição.
3. **Formas de visualização** — o usuário alterna o que o gráfico mostra: fluxo de caixa, só receitas, só despesas, receita × despesa. Um seletor simples acima do gráfico.
4. **Ponto de equilíbrio menos aparente** — hoje ele disputa atenção; o Victor pediu que o **fluxo de caixa** seja o que salta aos olhos. Rebaixe o ponto de equilíbrio a informação secundária (um número discreto, não um bloco de destaque).
5. **Filtro por categoria** — filtrar os lançamentos e o gráfico por categoria financeira.
6. **Categorias de despesa mais detalhadas** — sugerir na configuração inicial categorias típicas de consultório, incluindo **medicamento** e **equipamento**, para a clínica filtrar gasto por categoria. Sugestão, não imposição.
7. **Corrigir o fundo do tooltip de instrução** — o `InfoHint` (criado no Épico 16) está com fundo claro demais, ilegível. Ajustar para o token de superfície correto, com contraste ≥4,5:1 nos dois temas.

---

## Ordem de construção (o passo a passo)

Siga nesta ordem — cada camada depende da anterior:

1. **Contrato (`@repo/contracts`)** — se as categorias sugeridas (medicamento, equipamento etc.) forem dados de seed, defina a lista aqui. Os "modos de visualização" do gráfico são estado de UI, não precisam de contrato.
2. **Banco (`@repo/db`)** — provavelmente **sem mudança de schema** (categoria já existe do Épico 12). Se precisar semear categorias novas, faça por **seed idempotente**, não por `db push`. Confirme antes.
3. **Domínio (`@repo/core/finance`)** — a agregação do fluxo de caixa já existe. Acrescente, se necessário, a agregação **por categoria** para alimentar o filtro. Lógica pura, com teste.
4. **Ação de servidor (`apps/web/lib/actions/financeiro.ts`)** — adicione o parâmetro de **filtro por categoria** na consulta, respeitando o RBAC já existente (MEDICO vê o próprio, agregado só para quem tem `read_all` — Épico 14).
5. **Interface (`apps/web/components/financeiro`)** — gráfico no topo, barras mais grossas, seletor de modo de visualização, filtro de categoria, ponto de equilíbrio rebaixado, tooltip corrigido.
6. **Verificação** — `lint`, `check-types`, `test`, `build` verdes pelo turbo; contraste do tooltip auditado; e olhar o resultado com um lançamento só (era a queixa original do gráfico).

---

## Cuidados

- **Não** reintroduza o gráfico ilegível do começo: o Épico 16 resolveu escala degenerada, eixo e contraste. Parta dele.
- O filtro por categoria não pode furar o RBAC: o total filtrado continua respeitando `read_own` do médico.
- Categoria de despesa detalhada é **sugestão** editável — não trave o cliente numa lista fixa.

## Verificação (DoD)

- [ ] Skills listadas no início do relatório
- [ ] Gráfico no topo, barras mais grossas, seletor de visualização funcional
- [ ] Ponto de equilíbrio como informação secundária, fluxo de caixa em destaque
- [ ] Filtro por categoria no gráfico e na lista, sem furar RBAC (teste)
- [ ] Categorias sugeridas (com medicamento e equipamento), editáveis
- [ ] Tooltip do `InfoHint` legível nos dois temas (contraste auditado)
- [ ] `lint`/`check-types`/`test`/`build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-FINANCEIRO-VISUALIZACAO.md`

## Fora do escopo

Estoque (é o Épico 31), Encontros, IA, ICP. Se a mudança pedir novo tipo de lançamento, anote.
