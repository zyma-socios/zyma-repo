# Prompt Claude Code — redesign visual do apps/admin (referência Figma)

> **Branch:** `feat/admin-dashboard-design`
> **Referência:** Figma "Zyma" → página "Admin" → frame "Dashboard 1" (node `2:455`). É um template genérico (compra pronta) que o founder adaptou — **use só a ESTRUTURA (layout, hierarquia, densidade, padrão de card), NUNCA as cores literais do arquivo.** Cores finais vêm dos tokens que já existem em `@repo/ui` (tema "Clinical Emerald").
> **Escopo: 4 telas, não 1.** O frame do Figma é a BASE visual — vira (1) o shell/navegação de TODO o Admin, (2) a tela nova "Início"/Dashboard, e a partir do mesmo shell + linguagem visual, redefine (3) `/clientes` (lista + detalhe) e (4) `/planos`. Figma só tem mockup da Dashboard — Clientes e Planos são extrapolação da mesma linguagem, não porte literal.

⚠️ **Pré-requisito operacional, leia antes de tudo:** o D9 (`feat/d9-plan-pricing-db`) já terminou — 6 commits, os 4 comandos verdes, nada mergeado ainda. **Revise o diff e mergeie no `main` local antes de começar este prompt** — senão o branch do design nasce em cima de commits do D9 que você ainda não revisou:

```bash
git diff main...feat/d9-plan-pricing-db   # revisão antes do merge
git checkout main
git merge feat/d9-plan-pricing-db
```

Depois do merge, branch normal a partir do `main` atualizado — não precisa de `git worktree` (isso só seria necessário com uma sessão do D9 ainda rodando em paralelo, o que não é mais o caso):

```bash
git checkout -b feat/admin-dashboard-design
```

---

## 0. Tema claro/escuro — JÁ EXISTE, não é trabalho novo

O Figma só mostra a variante clara (branca) do template, mas **isso não significa que o Admin fica só claro**. Confirmado no código: `apps/admin` já embrulha tudo em `<ThemeProvider>` (`@repo/ui/theme`, mesmo do `web`/`site`) desde o Sprint 1, e `packages/ui/src/styles/theme.css` já define os DOIS temas completos (`:root` = claro, `.dark` = escuro — tema "Clinical Emerald": `--primary` #006948 no claro / #5ee0a4 no escuro, não o roxo do template). Ou seja: **se todo o código novo usar só as classes semânticas (`bg-surface`, `text-text`, `bg-primary`...) e nunca hex fixo, o tema escuro já funciona automaticamente** — não precisa de token novo.

O que falta é só o BOTÃO — `@repo/ui/theme` já exporta um `ThemeToggle` pronto (`Sun`/`Moon`, acessível, sem flash de SSR) usado pelo `web`. O ícone de lua do Figma vira esse componente, reaproveitado, no shell novo (seção 1). **Critério de aceite:** cada tela tocada neste épico precisa ser verificada nos dois temas (toggle e olhar), não só no claro.

---

## 1. Fase 0 — Shell (o que faz as 4 telas mudarem de uma vez)

Hoje `apps/admin/app/(admin)/layout.tsx` é o ÚNICO shell — um header horizontal simples (`Zyma Admin` + nav "Clientes"/"Planos" + e-mail do operador) que envolve `/clientes`, `/planos` e qualquer página nova do grupo `(admin)` (route group não vira segmento de URL — `(admin)/page.tsx` resolve em `/`). **Mudar esse arquivo uma vez já redefine a moldura das 4 telas.**

Trocar o header horizontal pela sidebar do Figma (290px, logo, nav em pills, "Sair" ancorado embaixo — ver padrão extraído na seção 3):

- Nav vira **Início · Clientes · Planos** (adiciona "Início"/Dashboard; "Usuários"/"Configurações" do template não têm feature correspondente, não entram).
- Adiciona `<ThemeToggle />` (import de `@repo/ui/theme`) no header/topo do conteúdo.
- **Não transforme `AdminLayout` inteiro em `"use client"`.** Ele chama `requireAdminContext()` — isso PRECISA continuar rodando no servidor (é o gate de auth+2FA de todo o painel, `docs/REGRA-ACESSO-DADO-CLINICO.md`/PRD D1). O estado ativo do nav (qual item está destacado pela URL atual) é a única parte que precisa saber a rota — extraia SÓ o nav interativo para um componente filho pequeno `"use client"` (`usePathname()`), igual ao `ThemeToggle` já faz. O layout pai continua `async function` server-side.
- `/clientes` e `/planos` não precisam de nenhuma mudança de rota ou de auth por causa disso — só herdam o shell novo automaticamente.

---

## 2. Fase 1 — Início (Dashboard novo)

### Mapeamento estrutura → dado real

| Elemento do Figma (node) | Vira, no Admin real |
|---|---|
| KPI "Gastos no Mês" (mini bar chart, `2:461`) | Custo estimado de API **agregado de todas as clínicas** no mês (extensão de `getEstimatedApiCost` do Sprint 7 — hoje é por cliente, aqui é somado). |
| KPI "Novos Clientes" (`2:462`) | Contagem real de `Organization` criadas no mês corrente. |
| KPI "Ganhos no mês" (`2:463`) | Receita da própria Zyma no mês (assinaturas ativas × preço do plano — "financeiro" já é só receita Zyma no Admin, nunca o livro-caixa da clínica, D3). |
| KPI "Activity" (`2:228`, cartão gradiente roxo, $540.50) | **Fora.** Sem feature correspondente — não portar. |
| "Planos mais usados" (um dos filhos de Frame 13 — `2:469`/`2:470`/`2:471`; confirme qual o founder editou antes de portar) | Contagem real de clientes ativos por plano (SOLO/CLINICA/PRO) — dado que `listClients`/`business-data-access.ts` já processa. |
| "Receita anual" (Large_Chart per Month, `2:466`, 720×345) | Série mensal de receita da Zyma. **Maior esforço daqui** — não é reskin, é agregação nova (série por mês, não só o total corrente). Se não houver forma barata de reconstruir a série histórica com o dado disponível hoje, implemente só o MRR atual em destaque e reporte a série temporal como pendência — não invente número. |
| Calendário, lista de Transações genérica, busca | **Fora.** Sem feature/dado correspondente no PRD/SPEC do Admin. |
| Toggle de tema (ícone de lua) | **Dentro** — ver seção 0. Vai pro shell (Fase 0), não é exclusivo desta tela. |

Rota: `apps/admin/app/(admin)/page.tsx` (hoje redireciona para `/clientes` — passa a ser o Dashboard; "Clientes" já vira item de nav próprio na Fase 0).

---

## 3. Padrão visual extraído do Figma (nodes `2:472` e `2:460`) — vale para as 4 telas

Sidebar: 290px, fundo no token `bg-surface`, logo no topo, nav a partir de ~139px, itens de 45px com 15px de gap, ícone de 24px à esquerda. Ativo = pill preenchido (`bg-primary`, texto `text-on-primary`, bold, `rounded-sm`); inativo = `text-text-2`, sem fundo. "Sair" ancorado perto do rodapé, estilo de item inativo.

Card: ~257–259px × 97px nas KPIs (mas o padrão de card — não a dimensão fixa — é o que se repete nas outras telas), `rounded-lg` (referência usa 20px), fundo `bg-surface`, label pequeno `text-text-2` no topo, valor em destaque `text-text` bold logo abaixo, elemento decorativo (mini-gráfico/ícone) só onde há dado real por trás.

Cor do Figma → token real (nunca copiar hex):
- `#4318FF` (accent do template) → `bg-primary` / `text-primary` (que hoje já resolve pro emerald da Zyma, claro E escuro).
- `#A3AED0` → `text-text-2`.
- `#1B2559` → `text-text`.
- `#F4F7FE` (fundo de página do template) → o token de background que o projeto já usa fora dos cards (`bg-bg`, conferido em `(admin)/layout.tsx`).
- `#FFFFFF` (fundo de card) → `bg-surface`.
- Gradiente roxo do card "Activity" → não porta.
- Fonte "DM Sans" → **não importar**; o projeto já usa Inter (`apps/admin/app/layout.tsx`) — mantenha.

---

## 4. Fase 2 — Restyle de `/clientes`

Figma NÃO tem mockup desta tela — aplique a MESMA linguagem (card com `rounded-lg`/`bg-surface`, hierarquia label-pequeno-em-cima/valor-em-destaque, espaçamento) nos componentes reais:
- Lista: `apps/admin/app/(admin)/clientes/_components/clients-table.tsx`, `status-filter.tsx`, `status-badge.tsx`.
- Detalhe: `apps/admin/app/(admin)/clientes/[tenantId]/_components/client-detail.tsx`, `api-cost-block.tsx`, `entitlement-editor.tsx`.

Não mude nenhuma lógica/leitura de dado destes arquivos — é restyle, não refactor funcional. Se o card style do Figma não couber bem numa tabela densa (ex.: lista longa de clientes), priorize legibilidade/densidade sobre fidelidade decorativa — isso é julgamento de design, não regra fixa; documente a escolha no relatório final.

## 5. Fase 3 — Restyle de `/planos`

Mesma lógica da Fase 2, nos componentes:
- `apps/admin/app/(admin)/planos/page.tsx`, `_components/plan-price-editor.tsx`, `_components/plan-entitlement-editor.tsx`.

Mesma regra: sem mudança de lógica de escrita/validação — isso é código financeiro sensível (Sprint 6), só a casca visual muda.

---

## 6. Pré-requisitos técnicos

1. Worktree separado do D9 (já criado, seção acima).
2. Se o Figma Dev Mode MCP estiver acessível nesta sessão, use `get_design_context` nos node ids que faltam (Frame 13 tem 3 filhos — confirme qual é "Planos mais usados"). Se não estiver, use a seção 3 (já extraída do Figma real desta sessão).
3. Baseline verde: `pnpm install && pnpm build && pnpm lint && pnpm check-types`.
4. Leia `docs/PRD-ADMIN.md`, `docs/specs/SPEC-admin.md`, os componentes disponíveis em `@repo/ui` (`card`, `badge`, `button`, `select`, `tabs`, `skeleton`, `pagination`, `dialog` — sem `table`, siga o padrão próprio que `clients-table.tsx` já usa), e `packages/ui/src/styles/theme.css` (os tokens reais — a fonte única, nunca hex).

---

## 7. Papéis e avaliação

- **Coder:** `fullstack-developer` em todas as fases. Nas Fases 2 e 3 (sem mockup do Figma, extrapolação de linguagem visual), considere passar primeiro pelo agent `design` antes do coder — é julgamento de design, não só implementação.
- **Revisão obrigatória em TODAS as fases:** `evaluator` (dado real por trás de cada número, nenhuma leitura fora de `business-data-access.ts`, guard de lint verde, `requireAdminContext()` continua server-side) **+ `design-review`** (fidelidade ao padrão da seção 3, ZERO hex hardcoded, **os dois temas verificados**, responsivo). Sem `security-auditor` — é leitura agregada que o Admin já lê hoje + restyle, sem escrita nova nem tabela sensível.
- Ordem: Fase 0 (shell) primeiro — as outras 3 dependem dela. Fase 1 (Início) antes de 2/3 não é obrigatório, mas evita retrabalho (padrão de card já testado numa tela nova antes de aplicar nas existentes).
- Commits pequenos por fase.

---

## 8. Ao final

`docs/overnight/RELATORIO-admin-design.md`: o que foi portado por fase, o que ficou de fora (tabela da seção 2), resultado do `design-review` (inclusive teste dos dois temas), e se a série histórica de receita entrou ou ficou pendência.

`git diff main...feat/admin-dashboard-design` — revisão humana antes do merge. Rode a partir do worktree separado, não da pasta onde o D9 está checked out.
