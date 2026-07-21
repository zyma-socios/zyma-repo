# Relatório - Financeiro: de livro-caixa a ferramenta de gestão (Épico 18)

Data: 2026-07-21 · Branch: `feat/financeiro-erp` (base: `dev`)

## Bloco 0 — Skills disponíveis (verificado ANTES de começar)

| Skill | Status |
|---|---|
| `conserta-design-ruim` | disponível |
| `design:ux-copy` | disponível (plugin) |
| `anima-ai` | disponível |

As três estão instaladas. Nos Épicos 16 e 17 faltaram três e isso só apareceu no fim; desta vez a checagem foi o primeiro passo, e depois delas chegarem eu voltei e apliquei o que faltava (ver `RELATORIO-SKILLS-16-17.md`).

Verificação pelo turbo: `lint` 6/6, `check-types` 7/7, `test` 4/4 (**133 testes**, +24 deste épico), `build` 3/3.

---

## Bloco 1 — Projeção a partir da agenda

### Concordo com a modelagem, e por quê

O prompt pedia para argumentar antes de implementar se eu discordasse. **Concordo**: projeção é camada calculada, não persistida. A razão que me convence não é a de arquitetura, é a de produto: "A receber" hoje significa *prestei o serviço e não recebi*, que é a lista de cobrança. Jogar consulta futura ali destruiria a única lista que diz quem realmente deve. E o efeito colateral é ótimo: consulta desmarcada some da projeção sozinha, sem estorno.

Implementado em `packages/core/src/finance/projection.ts` (domínio puro, sem Prisma).

### Decisões de status, explicitadas porque mudam o número

| Status | Entra na projeção? | Motivo |
|---|---|---|
| AGENDADO, CONFIRMADO | sim | é o futuro esperado |
| CANCELADO | **não** | não haverá atendimento |
| FALTOU | **não**, mas é contado à parte | cobrar por falta é política de cada clínica e o produto não modela isso; projetar receita de falta seria inventar dinheiro. O contador existe para a UI mostrar o custo das faltas sem somá-lo |
| CONCLUIDO | só se **ainda não** tiver lançamento | concluir com preço já gera receita PREVISTO (Épico 12); contar de novo dobraria o valor |

**Consulta sem preço configurado**: contada à parte, **nunca estimada**. A UI mostra "N consultas sem preço definido, fora da projeção" com link para Ajustes.

**Dupla contagem**: teste dedicado (`projection.test.ts`) prova que a mesma consulta concluída não é somada duas vezes quando já está no ledger.

### Repasse projetado

Sem ele o fechamento **mente** para clínica com mais de um médico: mostraria como resultado um dinheiro já comprometido. Uma decisão registrada: a projeção usa base **bruta** mesmo quando a regra é líquida, porque a taxa de cartão só se conhece na baixa (depende da conta). Erra para o lado conservador, que é o lado seguro.

### Fechamento projetado

`saldo + receita projetada − despesa prevista − repasse projetado − imposto`, com a data de referência visível e a palavra "estimativa" na tela.

**Imposto**: percentual configurável, **padrão zero**. Regra tributária varia por cliente (Simples, ISS por município, PJ x PF) e errar custa caro para ele. O produto nunca calcula sozinho, e o texto manda confirmar com o contador.

---

## Bloco 3 — Indicadores (`packages/core/src/finance/indicators.ts`)

Todos no domínio puro, com teste; a página só apresenta.

- **Ponto de equilíbrio** — quantas consultas, no ticket médio atual, cobrem o custo fixo. Usa o ticket **realizado** como proxy do mix (preço de tabela ignoraria descontos e daria alvo otimista), e **desconta o repasse**, porque dinheiro repassado não paga aluguel. Mostra o progresso contra o alvo.
- **Ticket médio** do período.
- **Aging de recebíveis** em quatro faixas (a vencer, até 30, 31 a 60, 60+). Vencido hoje ainda conta como "a vencer".
- **Repasse projetado** por profissional.
- **Comparação com o mês anterior** em receita e despesa. Quando a base é zero, devolve `percent: null` em vez de "infinito" ou 100%: crescer a partir do zero não tem percentual honesto, e a UI mostra só o valor absoluto.

---

## Bloco 4 — Linguagem do resumo

O painel se chama **"Projeção do mês"** e o rodapé diz: *"Resumo gerencial para acompanhar o mês. Não é documento contábil e não substitui a sua contabilidade."*

**Zero menção a DRE, balanço ou contabilidade** em qualquer string (verificado por varredura). O mesmo cuidado que o produto já tem nos recibos ("não substituem NFS-e").

---

## RBAC — a restrição que não podia ser violada

**Decisão consciente, como o prompt pediu:** ponto de equilíbrio, custo fixo, aging e resultado projetado são a saúde financeira do negócio. Quem vê o quê:

| Papel | O que recebe |
|---|---|
| **ADMIN** (`read_all`) | tudo: projeção, custo fixo, ponto de equilíbrio, aging, variação |
| **MEDICO** (`read_own`) | só a **própria** projeção: sua receita projetada, seu repasse, suas consultas. Nada de custo fixo, ponto de equilíbrio ou resultado da clínica |
| **SECRETARIA** (`record_income`) | nenhum agregado |

O gate é **no servidor**: a página só **calcula** a camada de gestão dentro de `if (permissions.readAll)`, então o dado nem entra no payload dos demais papéis. Não é `hidden` de CSS. Foi exatamente esse o padrão dos dois achados críticos do Épico 14.

Teste em `packages/contracts/src/finance-visibility.test.ts` fixando que `read_all` nunca chega a MEDICO nem a SECRETARIA.

**Performance:** a projeção é uma query só na agenda do período (sem N+1 por dia), mais preços, ledger e regras. Toda a lógica vive em `@repo/core/finance`, testada; a página monta e apresenta.

---

## Bloco 5 — Fricção de vocabulário

Os `InfoHint` restantes foram aplicados, e o trabalho rendeu correções de conteúdo que valem mais que o tooltip:

- **Categoria `system`** impede **duas** coisas, não uma: não renomeia **e** não exclui. A UI só escondia o botão de remover. Além disso, excluir uma categoria própria que já tem lançamentos **não apaga**: arquiva, e o toast dizia "removida". O hint agora conta a verdade.
- **Arquivar vs excluir conta**: **não existe excluir conta** no produto. O briefing dizia "excluir só é possível se nada aponta para ela" e isso não corresponde ao código. O texto descreve o comportamento real: arquivar mantém histórico, tira das opções de lançamento e do consolidado, e exige manter ao menos uma conta ativa.
- **Taxa de cartão**: decidi **não** falar em "basis points". O campo da UI é em porcentagem e a conversão para bps é interna. Falar de bps seria jargão de software num campo onde ele não aparece.
- **Base bruta vs líquida**, e **documentos imutáveis** (que estava só na descrição da página, não onde importa).

Vocabulário dos termos novos: "ponto de equilíbrio" e "recebimentos em atraso" ficaram com o nome em português direto, em vez de "break-even" e "aging", que precisariam de tooltip para existir.

---

## O que NÃO foi feito (honestamente)

Este épico é grande e eu não o terminei. O que ficou:

1. **Bloco 2 (custos fixos) pela metade.** A projeção **lê** despesas recorrentes e o custo fixo aparece no ponto de equilíbrio, mas **não construí o fluxo de cadastro em poucos cliques** nem a sugestão de categorias típicas de consultório. Como o prompt suspeitava, o modelo já suporta recorrência e a UI expõe mal. Sem esse fluxo, o ponto de equilíbrio fica zerado para quem não cadastrou nada na mão, o que enfraquece o recurso mais útil do épico. **É o que eu faria primeiro na retomada.**
2. **Bloco 4: o resumo mensal exportável por categoria não existe.** Há os indicadores e o extrato já exportável (CSV/XLSX do Épico 12), mas não a visão "receitas por categoria, despesas por categoria, repasses, resultado".
3. **Bloco 6.1: `MetricCard` não foi unificado.** Os três tratamentos continuam, incluindo o `grid-cols-2 lg:grid-cols-5` que deixa órfã entre 768 e 1024px.
4. **Bloco 6.2 e 6.3**: não revisei a migração v1→v2 nem auditei dupla contagem entre `AppointmentPayment` e o ledger **nas telas** (a dupla contagem da *projeção* está testada).
5. **`/security-review` não rodado** neste diff.
6. **Nada verificado em tela.** O browser pane não pinta nesta sessão; a verificação foi por tipos, testes, lint e build.

## Fora do escopo, anotado

- **NFS-e** apareceu como necessidade real ao escrever a copy do resumo: o cliente vai perguntar. É épico próprio, com dependência de prefeitura.
- Conciliação bancária seria o passo natural depois do aging, e também não cabe aqui.
