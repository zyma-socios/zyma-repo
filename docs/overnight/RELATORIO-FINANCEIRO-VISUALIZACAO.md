# Épico 28 — Financeiro: visualização, filtros e categorias

**Branch:** `feat/financeiro-visualizacao` (base: `dev`)
**Origem:** reunião de 23/07/2026. Primeiro épico da Onda 3.

## Skills usadas

Conforme o prompt, as duas foram carregadas e aplicadas:

- **`conserta-design-ruim`** — auditoria mobile-first, contraste medido (não estimado) e
  escala de espaçamento. Foi ela que transformou "as barras são finas" num número
  (2,3px no celular) e obrigou a resolver isso, não só o desktop.
- **`design:ux-copy`** — a manchete do gráfico, os textos dos modos de visualização,
  os empty states por modo e a linha do ponto de equilíbrio.

## Resumo

O painel foi reorganizado em volta do gráfico: ele deixou de ser o quinto bloco da aba e
virou o topo, com manchete, seletor de forma de visualização e barras entre 1,3× e 7,7×
mais grossas conforme a tela e o modo. O ponto de equilíbrio saiu de um card com barra de
progresso e virou uma linha de texto. O filtro por categoria ganhou controle na tela — o
parâmetro já existia no servidor desde o Épico 12, mas nunca teve porta — e o tooltip do
`InfoHint` foi de 1,37:1 (ilegível) para 10,04:1.

Tudo verde: `lint`, `check-types`, `test` e `build` pelo turbo.

---

## 1. Gráfico no topo, em destaque, com barras mais grossas

**Antes** a aba "Visão geral" era: projeção do mês → 5 cards → saldos por conta → gráfico.
No celular isso é rolar a tela inteira até o desenho que a pessoa abriu a tela para ver.

**Agora** o primeiro bloco é o card do fluxo de caixa, com três camadas:

1. título + seletor de forma de visualização;
2. **manchete** — o resultado do período em 30/36px, acima do gráfico;
3. o gráfico, mais alto (340px contra 300px) e com barras mais grossas.

A manchete existe porque gráfico sem número obriga a estimar altura de barra para
responder "sobrou quanto?". Ela sai de `cashflowTotals`, que soma **a mesma série que o
gráfico desenha** — nunca uma segunda consulta ao ledger. Duas fontes divergindo mostrariam
um total que não bate com o desenho logo abaixo, que é o pior tipo de bug em tela de
dinheiro. Há teste fixando isso (`o total bate com o último ponto da série`).

### Espessura das barras (medida, não estimada)

| Tela | Modo | Antes | Depois |
|---|---|---:|---:|
| Desktop (720px) | Fluxo de caixa | 6,5px | **8,1px** |
| Desktop (720px) | Receitas / Despesas | 6,5px | **12,9px** |
| Desktop (720px) | Receita × despesa | 6,5px | **8,7px** |
| Celular (375px) | Fluxo de caixa | 2,3px | **17,9px** |
| Celular (375px) | Receitas / Despesas | 2,3px | **30,6px** |
| Celular (375px) | Receita × despesa | 2,3px | **20,7px** |
| Comparativo mensal | — | 18px (teto) | **22,5px** |

Três coisas somadas produzem isso:

- **fator e teto maiores** — série única usa 62% do slot (teto 34px), série dupla 42% cada
  (teto 22px). Antes era 34% com teto de 10px;
- **eixo direito só quando existe linha de saldo** — nos modos sem ela o segundo eixo some
  e devolve ~50px de área de desenho;
- **agrupamento semanal quando a barra ficaria fina demais** (abaixo).

### O agrupamento no celular

Um mês em 375px deixa ~213px de desenho: 6,9px por dia para duas barras. **Nenhum fator de
largura conserta isso** — não existe pixel para distribuir. Engrossar só no desktop seria
entregar metade do pedido, justamente na tela onde está a maior parte dos usuários.

A solução é mostrar menos pontos: cinco barras semanais no lugar de trinta e uma diárias.
O gatilho é a barra ficar abaixo de 6px, **não** "é celular" — assim o desktop com um mês
continua diário (que é o que a reunião viu) e só agrupa quem realmente não tem espaço:
telefone, janela espremida, ou período de um ano.

Agrupa em **semanas**, não no menor bloco que couber: bloco de 3 dias não significa nada
para quem administra consultório, semana significa, e o eixo passa a se ler como calendário.

Não é perda de informação: `rollupCashflow` é função pura em `@repo/core` com teste
provando que **o total do período não muda ao agrupar**. E o gráfico avisa na legenda
("Cada barra soma uma semana"), porque sem isso a pessoa lê a altura como sendo de um dia
e conclui que o movimento foi sete vezes maior do que foi.

> ⚠️ **Uma armadilha que o teste fixa:** `accumulatedCents` é **estoque**, não fluxo. O
> saldo de um bloco é o do último dia dele, nunca a soma dos saldos diários — somar
> devolveria sete vezes o dinheiro que a clínica tem. É o erro clássico de agrupar série
> temporal.

## 2. Menos cara de planilha

- gridlines de 4 para 3 intervalos, e mais suaves (0,18 → 0,14 de opacidade) — linha
  horizontal é exatamente o que faz gráfico parecer tabela;
- cantos das barras proporcionais à largura (`barW/3`, teto 4px) em vez de 1,5px fixos:
  canto vivo numa barra de 30px é metade da cara de planilha;
- área com gradiente sob a linha de saldo, desenhada **atrás** das barras para não roubar
  contraste de nada (foi essa a briga do Épico 16);
- a legenda de eixo duplo ("Esq.: movimento / Dir.: saldo") some nos modos sem linha de
  saldo, onde ela seria ruído.

## 3. Formas de visualização

Seletor acima do gráfico com quatro modos: **Fluxo de caixa**, **Receitas**, **Despesas**,
**Receita × despesa**.

Não é enfeite — é o que engrossa a barra, porque série única cabe uma por dia em vez de
duas. Cada modo troca junto: a legenda, o tooltip, a tabela `sr-only`, o empty state
("Nenhuma despesa no período", não "Sem movimento") e a própria manchete — em "Despesas" o
número que importa é o total que saiu, não o resultado.

**Estado local, não parâmetro de URL:** a série inteira já está no payload, então trocar de
modo é redesenho instantâneo. Na URL, cada clique passaria por `router.replace` e por um
render do servidor para desenhar um dado que o cliente já tem. Filtro muda o *dado* e por
isso vive na URL; modo muda só a *leitura*.

**Acessibilidade:** são rádios nativos com `sr-only` sob os rótulos, não `role="radiogroup"`
com botões. O nativo já traz navegação por setas, roving tabindex e o anúncio "2 de 4" em
qualquer leitor de tela. Confirmado no DOM: os quatro aparecem como `radio` na árvore de
acessibilidade, com alvo de toque de 44px de altura.

## 4. Ponto de equilíbrio rebaixado

Era um `Card` inteiro: ícone verde, título `h3`, número em `text-h2` e barra de progresso
atravessando a tela. Disputava atenção de igual para igual com o fluxo de caixa — o
contrário do que o Victor pediu.

Virou **uma linha de texto** com peso de nota de rodapé: sem ícone colorido, sem título,
sem barra de progresso. Mesma informação, incluindo o "faltam N".

Não foi removido: continua sendo o indicador mais útil para consultório pequeno, e sumir
seria perder informação que alguém já usa. Também mantive a orientação de quando não dá
para calcular ("cadastre as despesas recorrentes..."), agora na mesma linha discreta.

Junto disso, a projeção do mês desceu para **depois** dos números realizados: o que
aconteceu vem antes do que talvez aconteça.

## 5. Filtro por categoria

**Descoberta:** o parâmetro `categoria` já existia em `FinanceFilterV2Schema` e em
`financeLedgerWhere` desde o Épico 12 — a exportação até o usava. O que nunca existiu foi
**controle na tela**: dava para filtrar digitando na barra de endereços e mais nada.

Agora há um `Select` agrupado por tipo (o plano de contas tem receita e despesa com nomes
parecidos; "Procedimentos" numa lista corrida não diz de que lado está). Ele recorta a
lista **e** o gráfico ao mesmo tempo, porque os dois saem do mesmo `where`. A manchete diz
de que dinheiro está falando ("Pago no período em Medicamentos").

### RBAC — com teste

O filtro é **interseção** com a trava de papel, nunca alternativa. Seis testes novos em
`packages/core/src/finance/ledger-query.test.ts`:

- MEDICO filtrando por categoria continua vendo só o que é dele;
- o conjunto do MEDICO com categoria é **subconjunto** do dele sem ela (prova de que
  filtrar só pode encolher);
- MEDICO não alcança despesa da clínica pedindo a categoria dela;
- SECRETARIA pedindo categoria de despesa continua sem ver despesa;
- categoria + profissional combinam para a gestão sem afrouxar nada;
- categoria inexistente devolve vazio, não a lista inteira.

### Bug corrigido de quebra

O **comparativo mensal** ignorava todos os filtros que não fossem de período. Filtrar por
"Medicamentos" mudava os cards e o gráfico diário, e o de 12 meses continuava mostrando a
clínica inteira — dois gráficos na mesma aba respondendo perguntas diferentes é como o
usuário conclui que um dos dois está errado. Agora ele respeita categoria, conta e
profissional. O recorte de 12 meses é do eixo X, não permissão para ignorar o que a pessoa
pediu.

## 6. Categorias sugeridas de consultório

`FINANCE_SUGGESTED_EXPENSE_CATEGORIES` em `@repo/contracts`, oito categorias:

> Medicamentos · Equipamentos · Material de consumo · Manutenção e limpeza ·
> Contabilidade · Marketing · Software e assinaturas · Água, luz e internet

O plano de contas tinha sete linhas e nenhum recorte: remédio, material e equipamento caíam
todos em "Insumos". Sem separar não dá para responder "quanto gastei com remédio este mês?",
que é a pergunta que a clínica faz.

**São sugestão, não imposição** — três decisões garantem isso:

1. nascem `system: false`, então são renomeáveis e deletáveis em Ajustes, Financeiro
   (as `system` continuam travadas porque os lançamentos automáticos de consulta e repasse
   dependem dos nomes delas);
2. são semeadas **uma vez por clínica**, com marca no `AuditLog`
   (`finance.categories.suggested`). Recriar a cada visita — como acontece com as `system` —
   ressuscitaria toda categoria apagada, o que é impor uma lista fixa e chamar de sugestão;
3. a marca é a única forma sem migration de distinguir "clínica nova" de "clínica que já
   apagou o que não quis". Ela também faz a clínica **que já existe** receber as sugestões
   na primeira visita depois deste épico — senão ninguém que já usa o produto veria a
   melhoria, inclusive o teste interno.

**Sem mudança de schema.** `@@unique([tenantId, type, name])` + `skipDuplicates` já tornam
o seed seguro contra corrida entre requisições simultâneas.

### Efeito colateral que precisou de conserta

`first-steps.ts` contava `financeCategory` com `system: false` para marcar "Revise contas e
categorias do financeiro" como concluído. As oito sugestões marcariam esse passo sozinhas —
exatamente a mentira que o comentário original daquele arquivo evita para a conta "Caixa".

Corrigido excluindo os nomes sugeridos da contagem: sugestão intocada não conta, sugestão
**renomeada** conta, porque aí a pessoa de fato mexeu.

## 7. Tooltip do `InfoHint` — contraste

**Causa raiz.** O `TooltipContent` do DS é invertido (fundo `--text`, tinta `--surface`), o
que está certo para o rótulo de uma linha do menu lateral, que herda a tinta invertida. Mas
o corpo do `InfoHint` traz a própria cor (`text-text-2`), e o par que sobrava era text-2
sobre text — dois sistemas misturados. No escuro, `--text` é quase branco: texto
cinza-claro sobre fundo branco, que é o "fundo claro demais" relatado.

| Tema | Par | Antes | Depois | Mínimo (WCAG 1.4.3) |
|---|---|---:|---:|---:|
| Claro | corpo do hint | `#3f4943` / `#181d1a` → **1,83:1** ❌ | `#3f4943` / `#ffffff` → **9,35:1** ✅ | 4,5:1 |
| Escuro | corpo do hint | `#bfc9c1` / `#e3e8e4` → **1,37:1** ❌ | `#bfc9c1` / `#181d19` → **10,04:1** ✅ | 4,5:1 |

A correção usa a **superfície**, não a inversão. De quebra o desktop ficou idêntico ao
Popover que o toque já recebia — o mesmo texto deixou de ter duas aparências.

O `TooltipContent` genérico do `@repo/ui` **não foi alterado**: lá o filho é string, herda
`text-surface` e mede 17,08:1 no claro e 13,78:1 no escuro. O token estava certo.

### Auditoria dos pares novos

Todos passam AA para texto normal nos dois temas:

| Par | Claro | Escuro |
|---|---:|---:|
| Corpo do `InfoHint` sobre superfície | 9,35:1 | 10,04:1 |
| Seletor de modo, item ativo (`on-primary`/`primary`) | 6,74:1 | 7,93:1 |
| Seletor de modo, item inativo (`text-2`/`surface-2`) | 8,48:1 | 8,84:1 |
| Manchete positiva (`text`/`surface`) | 17,08:1 | 13,78:1 |
| Manchete negativa (`danger`/`surface`) | 6,46:1 | 10,07:1 |
| Overline e ícones (`muted`/`surface`) | 5,63:1 | 7,52:1 |

## Verificação

```
pnpm turbo lint check-types test   → 17 tasks, 17 successful
pnpm turbo build                   → 3 tasks, 3 successful
```

- **Testes novos:** 5 em `cashflowTotals`, 5 em `rollupCashflow`, 6 no filtro por categoria
  com RBAC. `@repo/core` fecha em **187 testes passando**.
- **Contraste:** medido com a fórmula WCAG 2.1 relativa de luminância (o
  `contrast_check.py` da skill é Python e esta máquina não tem Python; portei a mesma
  fórmula para Node e conferi cada par dos dois temas).
- **Um lançamento só** (a queixa original do gráfico): verificado. Manchete lê
  "R$ 350,00", a barra desenha 8px × 170px, e o eixo Y sai em R$ 0 / 200 / 400 / 600 — a
  correção de escala degenerada do Épico 16 continua de pé.
- **Mobile:** sem scroll horizontal a 375px; os quatro rótulos do seletor têm 44px de
  altura e quebram em duas linhas; a manchete cabe na largura do card.

### Limitação honesta da verificação visual

A única conta de QA com senha conhecida é `secretaria-qa@zyma.dev`, e a aba "Visão geral"
exige `read_all` — ou seja, **não havia como abrir esta tela com as contas existentes**.
Montei um andaime temporário em `(public)/p/preview-epico28` com dados de mentira,
verifiquei por ele (ordem dos blocos, os quatro modos, troca de modo, geometria das barras,
alvos de toque, ausência de scroll lateral) e **removi antes do commit** — a lista de rotas
do build confirma que ele não existe mais.

Duas ressalvas sobre esse andaime:

- o painel do navegador não estava sendo exibido (`document.hidden === true`), então o
  `ResizeObserver` nunca entrega medida e todo gráfico fica na largura de fallback. Isso
  atinge igualmente o comparativo mensal, que não encostei — é artefato do ambiente, não
  do produto. Para medir o celular de verdade, forcei o fallback para 309px (a largura real
  do container a 375px, medida no DOM), conferi, e restaurei;
- **nada foi verificado com dados reais de clínica.** Vale rodar o roteiro na conta de
  gestão antes do teste interno.

## Fora do escopo (anotado, não feito)

- **Nenhum tipo novo de lançamento foi necessário.** As categorias sugeridas são todas
  DESPESA e cabem no ledger atual sem mudança de schema.
- **Agregação por categoria em `@repo/core`** — o prompt pedia "se necessário". Não foi:
  `financeLedgerWhere` já carregava `categoria`, então o filtro alimenta lista e gráfico
  sem função nova. No lugar dela entraram `cashflowTotals` e `rollupCashflow`, que é o que
  a tela pediu de fato.
- **Quebra de gasto por categoria** (o gráfico "onde o dinheiro foi") não foi feita: o
  pedido da reunião foi *filtro*, não *composição*. É candidata natural a um épico próprio,
  e encosta no Épico 31 (procedimentos e estoque).
- Estoque, Encontros, IA e ICP não foram tocados.

## Arquivos alterados

| Camada | Arquivo |
|---|---|
| Contrato | `packages/contracts/src/financeiro.ts` |
| Domínio | `packages/core/src/finance/cashflow.ts` (+ teste) |
| Domínio | `packages/core/src/finance/ledger-query.test.ts` |
| Servidor | `apps/web/lib/finance.ts`, `apps/web/lib/first-steps.ts` |
| Servidor | `apps/web/app/(app)/financeiro/page.tsx` |
| Interface | `apps/web/components/financeiro/cashflow-chart.tsx` |
| Interface | `apps/web/components/financeiro/finance-tabs.tsx` |
| Interface | `apps/web/components/financeiro/management-panel.tsx` |
| Interface | `apps/web/components/financeiro/types.ts` |
| Interface | `apps/web/components/dashboard/info-hint.tsx` |

Banco: **nenhuma migration**. Nenhuma variável de ambiente nova.
