# Relatório — Redesign visual do `apps/admin`

> **Branch:** `feat/admin-dashboard-design` (a partir de `dev`, que já contém o D9)
> **Base:** por decisão do founder, o branch nasceu de `dev` (D9 já reviewed/mergeado ali); `main` NÃO foi tocado.
> **Escopo entregue:** 4 telas — shell/navegação de todo o Admin, Dashboard "Início" novo, restyle de `/clientes` e restyle de `/planos`. Tudo em `apps/admin` (19 arquivos, +973/−113). Nenhum outro app tocado.
> **Referência visual:** template Figma "Dashboard 1" — usada só a ESTRUTURA (layout, hierarquia, densidade, padrão de card); cores 100% dos tokens "Clinical Emerald" de `@repo/ui`, zero hex.

## Commits (um por fase, pequenos)

| Fase | Commit | Título |
|---|---|---|
| 0 | `62ce45e` | shell com sidebar vertical |
| 1 | `a63b986` | dashboard "Início" com KPIs agregados reais |
| 2 | `bd51449` | restyle de /clientes coerente com o redesign |
| 3 | `3b3b658` | restyle de /planos coerente com o redesign |

## Baseline

- **No início** (em `dev`): `pnpm install/check-types/lint/build` — todos VERDES.
- **Ao final** (repo inteiro, em `feat/admin-dashboard-design`): `pnpm check-types` ✓ · `pnpm lint` ✓ (inclui o guard `check-admin-access.mjs`) · `pnpm build` ✓.
- Cada fase também rodou `pnpm --filter admin check-types/lint/build` VERDE antes do commit.

---

## O que foi portado, por fase

### Fase 0 — Shell (a moldura das 4 telas)
`apps/admin/app/(admin)/layout.tsx` deixou de ser um header horizontal e virou **sidebar de 290px** (fundo `bg-surface`, logo no topo, nav em pills, "Sair" ancorado no rodapé). Arquivos novos: `_components/admin-nav.tsx` e `_components/sign-out-button.tsx`.
- Nav: **Início · Clientes · Planos** (item ativo = `bg-primary`/`text-on-primary`/`font-semibold`/`rounded-sm`). "Usuários"/"Configurações" do template **não** entraram (sem feature).
- **`ThemeToggle`** de `@repo/ui/theme` reaproveitado (não recriado) — dá o botão claro/escuro que o Figma sugeria com o ícone de lua.
- **"Sair"** é novo (o Admin não tinha logout): `signOut` do `admin-auth-client` → `/login`.
- O layout pai **continua `async` server-side** — `requireAdminContext()` (gate auth+2FA de todo o painel) intacto; só o nav interativo (`usePathname`) foi isolado num Client Component filho.
- Mobile: a sidebar colapsa numa top bar compacta (nav em faixa rolável), sem estourar a largura.

### Fase 1 — Dashboard "Início" (tela nova)
`apps/admin/app/(admin)/page.tsx` deixou de redirecionar para `/clientes` e virou a home com KPIs agregados de **todas** as clínicas. Leitor único, auditado (`dashboard.viewed` antes de qualquer query) e sem tocar tabela clínica, em `business-data-access.ts` (`readDashboardMetrics`). Action fina `getDashboardMetrics`. **Todo número rastreia linha real do banco — nada inventado**, e as aproximações estão rotuladas na própria tela:

| KPI / bloco | Dado real por trás | Fórmula / fronteira |
|---|---|---|
| **Gastos no mês** | `UsageCounter` (kind `ai_consults`, período corrente) | Σ consultas × custo médio (env `ADMIN_AVG_COST_CENTS_PER_CONSULT`). Sem env → **"Indisponível"** (nunca um número), total de consultas segue real. |
| **Novos clientes** | `organization.createdAt` | `count` no mês corrente, fronteira ancorada em America/Sao_Paulo (UTC-3 fixo). |
| **Ganhos no mês (MRR)** | `Subscription` (ACTIVE) × `PlanPricing` (D9) + fallback `PLANS` | Σ preço-base normalizado (anual÷12). **Aproximação declarada na UI:** preço-base por assinatura, sem assentos extras (item Stripe separado, não guardado localmente); ACTIVE sem plano resolvido ficam fora e o nº é divulgado. |
| **Assinaturas ativas** | `Subscription` (ACTIVE) | contagem — denominador do MRR, exposto para não divergir em silêncio. |
| **Planos mais usados** | `Subscription.groupBy(plan)` onde ACTIVE | contagem por plano (SOLO/CLINICA/PRO); plano sem ACTIVE = `0` real. |
| **Gráfico grande** | `organization.createdAt` (12 meses) | **"Novos clientes por mês"** (série real, barras token), rotulado **"não é receita"**. |

Ainda: `loading.tsx` (skeleton que espelha o layout) e um rodapé honesto que documenta as duas aproximações financeiras à vista (não em tooltip).

### Fase 2 — Restyle de `/clientes` (sem mockup no Figma)
Restyle **puramente visual** (diff 100% `className`) da lista e do detalhe, propagando a escala de token: títulos → `text-h1`, seções → `text-h3`, rótulos → `text-overline`, corpo → `text-small`, números de métrica → `text-h2 tabular-nums` (ecoando os KPIs). A **lista continua uma `<table>` densa** (densidade > decoração numa lista longa — julgamento de design que o próprio prompt autoriza), com header de-enfatizado e papéis semânticos preservados. Estados 404/erro ganharam `<h1>`. Zero lógica/leitura/form alterados.

### Fase 3 — Restyle de `/planos` (código financeiro sensível)
Mesmo restyle visual (diff 100% `className`) do catálogo e dos dois editores, com a regra dura respeitada: **nenhuma linha de comportamento tocada** — fluxo de 2 passos do preço, idempotência/`requestId`, criação de Price no Stripe (irreversível) e validação de capacidade intactos. Sub-rótulos "Preço"/"Capacidades" → `text-label` (compacto, sem competir com o nome do plano). Robustez mobile: `flex-wrap` na linha de preço + `break-all` nos IDs do Stripe.

---

## O que ficou de FORA (tabela da seção 2 do prompt) — nada portado sem dado

| Elemento do Figma | Decisão |
|---|---|
| Card "Activity" (gradiente roxo, $540.50) | **Fora** — sem feature correspondente. |
| Calendário | **Fora** — sem dado. |
| Lista genérica de "Transações" | **Fora** — sem feature/dado no PRD/SPEC do Admin. |
| Busca global | **Fora** — sem feature. |
| "Usuários"/"Configurações" na nav | **Fora** — sem feature. |
| Gradiente roxo, fonte "DM Sans", cores literais do template | **Fora** — cor vem dos tokens; fonte é Inter (já do projeto). |

## Série histórica de RECEITA — **PENDÊNCIA** (não inventada)
A série mensal de **receita** (o "Large chart per Month" = "Receita anual" do Figma) **não entrou**: não há snapshot histórico de MRR/preços ao longo do tempo, e os preços mudam (D7/D9), então a série não é reconstruível de forma barata e precisa. Decisão (conforme o prompt): **só o MRR atual em destaque** no KPI, e o slot do gráfico grande preenchido com uma série **real e honesta** — "novos clientes por mês" (12m, de `organization.createdAt`), explicitamente rotulada como contagem de clínicas, **nunca** como receita. A série de receita fica registrada aqui como próximo passo (exigiria snapshot periódico de MRR).

---

## Revisão (evaluator + design-review em TODAS as fases)

Todas as fases passaram por **evaluator** (dado real por trás de cada número, nenhuma leitura fora de `business-data-access.ts`, guard verde, `requireAdminContext()` server-side, diff visual-only nos restyles) **e design-review** (fidelidade ao padrão, ZERO hex, os DOIS temas, responsivo, a11y). Todas: **APROVADO, zero bloqueio (🔴)**.

**Teste dos dois temas:** feito por **análise de token + cálculo de contraste WCAG** contra `packages/ui/src/styles/theme.css`, **não por screenshot** — o Admin fica atrás de auth + 2FA (`requireAdminContext`), então o browser pane não alcança as telas. Todos os pares de texto verificados ficaram ≥4,5:1 e as barras ≥3:1 nos dois temas (claro e escuro). Como todo estilo sai de token semântico e o `.dark` completo já existe, o tema escuro funciona automaticamente.

**Ajustes de polish aplicados** (recomendados pelos revisores, sem bloqueio): alvo de toque 44px na nav mobile e alinhamento do logo (Fase 0); padding de card uniforme, `aria-labelledby` e skeleton de loading (Fase 1); `text-small`/`<h1>` em estados e eyebrows `text-text-2` (Fase 2); `flex-wrap`, `tabular-nums` e `break-all` (Fase 3).

## Achado fora de escopo (registrado, não corrigido neste branch)
`packages/ui/src/badge.tsx` — a variante `warning` (e a verificar `info`/`danger`) tem contraste ~2,8:1 no tema claro (WCAG AA pede 4,5:1). É componente **compartilhado** (afeta web/site também), então não foi mexido aqui; foi aberto como tarefa separada para o design system.

---

## Como revisar / próximos passos
```bash
git diff dev...feat/admin-dashboard-design   # revisão humana (tudo em apps/admin)
```
Sugestão de verificação visual manual (o que os revisores não puderam via browser por causa do 2FA): logar no Admin em dev, abrir `/`, `/clientes`, `/clientes/<id>` e `/planos`, alternar claro/escuro pelo toggle da sidebar, e conferir no celular. Depois, merge de `feat/admin-dashboard-design` conforme o fluxo de branch do projeto.
