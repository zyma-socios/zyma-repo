# Épico 18 — Financeiro: de livro-caixa a ferramenta de gestão

> Branch: `feat/financeiro-erp` (base: `dev`)
> **Skills:** `conserta-design-ruim`, `design:ux-copy`, `anima-ai`.
> Base: financeiro v2 do Épico 12 (ledger, contas, categorias, repasses) e as correções do Épico 16.

---

## Bloco 0 — confirme as skills antes de começar

Liste quais das skills acima estão realmente disponíveis nesta sessão e **registre no relatório logo no início**. Nos Épicos 16 e 17 três skills foram pedidas e não estavam instaladas, e isso só apareceu no fim. Se faltar alguma, siga com os princípios descritos aqui e diga qual faltou — mas diga **antes**, não depois.

---

## O problema

O módulo financeiro registra bem o que já aconteceu e não responde nenhuma das perguntas que um dono de clínica realmente faz:

1. Vou fechar o mês no positivo?
2. Quantas consultas preciso atender para cobrir os custos fixos?
3. Quem me deve, e há quanto tempo?
4. Quanto vou repassar aos médicos, e o que sobra?

Hoje ele é um livro-caixa com boa arquitetura. Falta a camada de gestão.

**E o pior buraco é este:** a agenda já sabe a receita futura e o sistema joga fora. A receita PREVISTO só é gerada **ao concluir** a consulta com preço definido (Épico 12). Uma clínica com 40 consultas marcadas para o mês que vem vê **zero** de receita projetada. O dado existe — `Appointment.startsAt`, `ClinicPricing`, `Appointment.type` — e não é usado para nada além do passado.

---

## Bloco 1 (P0) — projeção a partir da agenda

### 1.1 Decisão de arquitetura — leia antes de codar

Consulta marcada **não é** contas a receber. Nada é devido antes do serviço prestado. Se você jogar consulta futura no ledger como PREVISTO, corrompe o "A receber" (que hoje significa "prestei e não recebi") e o cliente perde a capacidade de cobrar quem deve.

Então: **camada de projeção calculada, não persistida.** Derive de `Appointment` + `ClinicPricing` em tempo de consulta, sem gravar `FinanceTransaction`. O ledger continua sendo fato consumado; a projeção é cenário.

Isso também resolve o problema de cancelamento: consulta desmarcada some da projeção sozinha, sem precisar de estorno.

Se você discordar dessa modelagem, **pare e argumente no relatório antes de implementar** — é a decisão estrutural do épico.

### 1.2 Receita projetada

Some as consultas com `startsAt` no período, status não cancelado, valorizadas por `ClinicPricing` do tipo de consulta. Trate explicitamente:

- consulta sem preço configurado para o tipo (não invente valor; conte à parte e mostre "12 consultas sem preço definido" com link para configurar)
- consulta já concluída no período, que **já virou** transação no ledger — não pode contar duas vezes
- `no-show` e cancelamento: hoje há status; decida se entram com peso ou ficam fora, e explique a escolha

### 1.3 Despesa projetada

O schema já tem recorrência em `FinanceTransaction` (Épico 12). Verifique se está utilizável pela UI — suspeito que o modelo exista e a interface não exponha bem. Se for o caso, essa é metade do trabalho do Bloco 2.

### 1.4 Fechamento projetado do mês

`saldo atual + receita projetada − despesa projetada − repasse projetado`. Mostre com a data de referência e deixe claro que é estimativa, não promessa.

---

## Bloco 2 — custos fixos que tornam a projeção real

Projeção sem custo fixo cadastrado é enfeite. O atrito de cadastrar é o que decide se o recurso vive ou morre.

- Fluxo de "despesa recorrente" em poucos cliques: valor, dia do mês, categoria, conta, e até quando (ou sem fim).
- Sugestão de categorias típicas de consultório na primeira configuração — aluguel, energia, internet, software, contabilidade, salários, material de consumo, impostos. **Sugestão, não imposição**: o cliente edita e remove.
- Deixe visível o total de custo fixo mensal em algum lugar de destaque. É o número que o dono da clínica carrega na cabeça.
- Recorrência precisa ser editável e cancelável sem quebrar o histórico já realizado.

---

## Bloco 3 — os indicadores que respondem às quatro perguntas

Poucos e certos, não muitos e vagos.

**3.1 Ponto de equilíbrio.** Quantas consultas, no mix atual, cobrem o custo fixo do mês. É o indicador mais útil para consultório pequeno e o que ninguém oferece. Mostre também quantas já foram feitas contra esse alvo.

**3.2 Ticket médio** por período e, se fizer sentido, por tipo de consulta.

**3.3 Aging de recebíveis.** Quem deve, há quanto tempo, em faixas (a vencer, até 30, 30-60, 60+). Hoje "A receber" é uma lista sem noção de atraso. Aqui mora dinheiro parado.

**3.4 Repasse projetado.** As regras já existem (`PayoutRule`, bruto/líquido, taxa de cartão). Projete o que será repassado no fechamento e o que sobra para a clínica. Sem isso, a projeção de fechamento mente para clínica com mais de um médico.

**3.5 Comparação com o mês anterior** em cada indicador. Número sozinho não informa; variação informa.

---

## Bloco 4 — resumo mensal

Uma visão de mês fechado: receitas por categoria, despesas por categoria, repasses, resultado. Exportável (CSV/XLSX já existem).

**Cuidado de linguagem, e é sério:** isto **não é** DRE contábil, não substitui contabilidade e não serve para declaração. Chame de "Resumo do mês" ou "Resultado do período", nunca de DRE ou balanço. O produto já tem a ressalva certa nos recibos ("não substituem NFS-e") — use o mesmo cuidado aqui. Prometer contabilidade cria exposição que nem o jurídico revisou.

**E não invente regra tributária.** Simples Nacional, ISS por município, PJ versus PF — isso varia por cliente e errar custa caro para ele. Se a projeção precisar considerar imposto, faça como **percentual configurável pelo usuário**, com o padrão zerado e um texto dizendo para confirmar com o contador. Nunca como cálculo automático.

---

## Bloco 5 — a fricção de vocabulário

O módulo financeiro é onde está toda a fricção do produto. O Épico 16 criou o `InfoHint` e aplicou em 5 dos 12 pontos mapeados; **os 7 restantes são quase todos aqui**. Termine, e use `design:ux-copy` para o texto.

Pontos ainda abertos (ver `RELATORIO-DESIGN-APP.md` para a lista exata): `cardFeeBps` em basis points, base bruta versus líquida no repasse, categoria `system`, arquivar versus excluir, líquido no ledger, e a distinção entre Excluir e Estornar — dois destrutivos com consequências diferentes.

Revise também o vocabulário dos termos novos deste épico. "Ponto de equilíbrio", "receita projetada", "aging" — se precisar de tooltip para ser entendido, ou o nome está errado ou o tooltip é obrigatório. Prefira o nome certo.

---

## Bloco 6 — fechar pendências do módulo

**6.1** Unificar o `MetricCard` (pendência do Épico 16): hoje há três tratamentos do mesmo componente, e o do financeiro é o pior caso responsivo (`grid-cols-2 lg:grid-cols-5` deixa órfã entre 768 e 1024px).

**6.2** A migração financeiro v1→v2 em produção com `--apply` segue aberta desde a Onda 2. Agora existe caminho seguro (baseline de migrations do Épico 15). Verifique se ainda faz sentido, e se sim documente o procedimento — **não rode em produção** sem confirmação explícita.

**6.3** Confirme que `AppointmentPayment` (v1) e o ledger v2 não têm dupla contagem em nenhuma tela.

---

## Restrições que não podem ser violadas

**RBAC.** O Épico 14 corrigiu um vazamento em que saldos consolidados iam no payload para todos os papéis. **Todo** indicador, projeção e agregado novo deste épico precisa respeitar a mesma regra: MEDICO vê `read_own` (as próprias receitas e repasses), SECRETARIA lança e baixa sem ver agregado da clínica, ADMIN vê tudo. Gate no **servidor**, não escondendo na UI — foi exatamente esse o padrão dos dois achados críticos da auditoria.

Ponto de atenção específico: ponto de equilíbrio e resultado do mês são informação sensível de negócio. Decida conscientemente quem vê, e escreva a decisão no relatório.

**Performance.** Projeção varre agenda e ledger num intervalo. Cuide de índice e de não fazer N+1 por dia do mês. O domínio puro vive em `@repo/core/finance` com 21 testes — mantenha a lógica lá, testada, e a página só apresentando.

**Design.** Vale tudo que o Épico 16 estabeleceu: tokens de tipografia, rampa de espaçamento, alvos de 44px, empty state com CTA, contraste ≥3:1 em elemento gráfico nos dois temas, e o gráfico reescrito como referência de qualidade.

---

## Verificação (DoD)

- [ ] Skills disponíveis listadas no início do relatório
- [ ] Projeção derivada da agenda, **sem** gravar transação; consulta cancelada some sozinha
- [ ] Zero dupla contagem entre consulta concluída e projetada (teste automatizado)
- [ ] Consultas sem preço configurado contadas e sinalizadas, nunca estimadas
- [ ] Despesa recorrente cadastrável em poucos cliques, editável e cancelável sem quebrar histórico
- [ ] Ponto de equilíbrio, ticket médio, aging, repasse projetado e comparação mês a mês
- [ ] Resumo mensal exportável, sem uma única menção a DRE, balanço ou contabilidade
- [ ] Imposto, se existir, é percentual configurável com padrão zero
- [ ] Teste por papel provando que MEDICO e SECRETARIA **não recebem** agregado da clínica no payload
- [ ] Lógica nova em `@repo/core/finance` com teste; página só apresenta
- [ ] Os 7 `InfoHint` restantes aplicados
- [ ] `MetricCard` unificado; `/financeiro` legível a 375px
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] `/security-review` rodado no diff
- [ ] Relatório em `docs/overnight/RELATORIO-FINANCEIRO-ERP.md`

---

## Fora do escopo

Site, IA, ICP, integração bancária, emissão de NFS-e, conciliação automática. Se alguma dessas aparecer como necessidade real durante o trabalho, **anote no relatório** — NFS-e em particular é um épico próprio com dependência de prefeitura, e não cabe aqui.
