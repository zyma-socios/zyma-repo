# Blueprint — SPEC-ADMIN-OPERACAO · Sprint 5 · Redesenho do painel

> Produzido pelo **Passo 2 da skill `design-dashboards`** (blueprint antes de
> código), com a régua da `padroes-ui`. É o portão principal do sprint: as fases
> 3 a 5 executam o que estiver aqui. Data: 10/08/2026.
>
> **Nada foi implementado.** Este documento existe para ser aprovado, corrigido
> ou recusado antes da primeira linha de código.

---

## 0. Briefing de contexto (`contexto-projeto`, Passo 3)

- **Modo · tipo · workflow**: 🔴 full · SaaS/produto próprio · 📱 mobile · 🛒
  pagamento · dado de saúde · **W2 (feature em projeto existente)**. Full não
  desliga nada; liga o artefato de gate em `docs/gates/` e a autoauditoria
  completa do Passo 7.
- **Tarefa**: sprint 5 da `SPEC-ADMIN-OPERACAO` — redesenhar o painel inteiro
  (feature 5.1), fechando sete dívidas de UI que foram adiadas até aqui porque
  são decisão de conjunto.
- **Decisões que me limitam**: D52 (a tabela é do DS, compartilhada) · D55 (a
  lib de gráfico já entrou; wrapper em `packages/ui`, série por token, nenhuma
  segunda lib) · D57 (filtros de `/clientes` estão FORA — viraram DIV8) · D51 +
  D60 (cupom escreve direto no Stripe; a reconciliação é mitigação obrigatória
  e não se mexe nela aqui) · AGENTS.md regra 6 (só token, 4 estados, 375px,
  autoauditoria) · AGENTS.md invariante 7 (o painel não vê dado clínico; o
  `check-admin-access.mjs` reprova o **lint**).
- **Contratos**: nenhum `api_spec` muda. As leituras continuam saindo de
  `lib/business-data-access.ts` — ver §7 para o único ponto onde o sprint
  encosta em dado (comparação de período dos KPIs), que é adição de leitura, não
  mudança de contrato.
- **Padrões observados no código que a doc não registra**: toda listagem usa o
  mesmo molde (`page.tsx` server component + `list-url.ts` + `navegacao-em-voo`
  + dois vazios distintos + erro com retry); toda tela repete à mão o próprio
  `<header>`; nenhuma tela do admin usa `@repo/ui/tabs`, `@repo/ui/breadcrumb`,
  `@repo/ui/avatar` ou `@repo/ui/initials`, apesar de todos existirem.
- **Lacunas e conflitos encontrados**:
  1. A SPEC fala em **6 telas**; hoje são **7** rotas sob `(admin)` — ver §1.
  2. A região "contagem em listagem" da SPEC descreve o total como existente só
     em `sr-only`. **Já não é verdade** em `/clientes`, `/avisos` e `/suporte`:
     as três mostram a contagem no cabeçalho. Sobra `/planos` (§6) e sobra o
     **B58**, que é o mesmo assunto por outro ângulo — ver §9.
  3. O `apps/admin` **não tem scrollbar customizada** (o `globals.css` tem 6
     linhas). Só o `apps/web` tem. Isso reprova o item 3 da autoauditoria e o
     acceptance criterion "dark mode íntegro, incluindo scrollbar" — achado
     novo, ver §9.
- **Assunções** (vetáveis): o sprint pode alterar `packages/ui/table.tsx` e
  `packages/ui/badge.tsx` de forma **aditiva** (default preserva o
  comportamento atual do `apps/web`); a comparação de período dos KPIs pode
  somar leitura em `business-data-access.ts`.

---

## 1. As telas — enumeradas do código, não da SPEC

`apps/admin/app/(admin)/` hoje:

| # | Rota | Arquivo | O que é | Neste sprint |
|---|---|---|---|---|
| 1 | `/` | `page.tsx` | Início — 4 KPIs + 2 gráficos | KPIs com comparação + estado "Indisponível" + período |
| 2 | `/clientes` | `clientes/page.tsx` | Lista | Densidade (B49) + card (B56) |
| 3 | `/clientes/[tenantId]` | `clientes/[tenantId]/` | Detalhe | **REDESENHO ESTRUTURAL** |
| 4 | `/planos` | `planos/page.tsx` | Catálogo + seção de cupons | Cabeçalho/contagem + densidade da tabela de cupons |
| 5 | `/suporte` | `suporte/page.tsx` | Fila de chamados | Densidade + card |
| 6 | `/suporte/[ticketId]` | `suporte/[ticketId]/` | Conversa e resposta | Cabeçalho padronizado |
| 7 | `/avisos` | `avisos/page.tsx` | Lista + editor em diálogo | Card (B56 é medido AQUI) |

Mais o **shell** (`(admin)/layout.tsx`), que não é tela mas é a moldura das
sete. `(auth)/login` fica fora do grupo e fora do sprint.

> **A SPEC diz 6 e o `entregavel` diz "as 6 telas".** São 7 desde o sprint 3
> (`/suporte/[ticketId]`). A evidência antes/depois vai cobrir as 7; a
> divergência está registrada aqui e é tarefa de `docs-writer` no fechamento.

---

## 2. Passo 1 da `design-dashboards` — contexto (registrado, não perguntado)

- **QUEM USA**: três sócios. Dono que olha, não operador de 8h/dia. **Exceção:**
  a fila de `/suporte` é trabalho recorrente → densidade de operador ali,
  densidade de leitura no resto.
- **QUE DECISÕES a pessoa toma olhando**: (1) "a base está crescendo?" (2) "o
  custo de IA saiu do controle?" (3) "tem chamado esquecido?" (4) "esta clínica
  está pagando e com que capacidades?" (5) "este cupom está valendo?".
- **VOLUME**: 22 clínicas, 27 no cabeçalho do dono. Dezenas, não milhares.
  **Sem virtualização, sem command palette.** Mas o desenho reserva o lugar dos
  dois (§3).
- **VISUAL**: tokens do `theme.css` (mesmo do `apps/web`) → telas existentes do
  `apps/web` como espelho → nada externo. Nunca inventar visual.

### As três contradições do pack, resolvidas antes de começar

1. **Tabela no celular → CARDS.** `conserta-design-ruim` trata scroll horizontal
   como 🔴 que bloqueia entrega; `design-dashboards/mobile.md:83-87` o
   permitiria se a tarefa fosse *comparar*. No celular a tarefa é *ler um
   registro* — decisão do dono, não reaberta. Resolve B49 e B56 pelo mesmo
   desenho.
2. **Nav no celular → DRAWER**, não tab bar. `padroes-ui/shell-e-navegacao.md`
   põe teto de **5** itens em tab bar mobile e registra que a Apple desaconselha
   a aba "Mais"; `design-dashboards/mobile.md:18` diz textualmente *drawer para
   admin usado ocasionalmente no celular*. O painel tem 5 itens hoje e ganha o
   6º (Financeiro, A7). **Não fazer a máscara de gradiente do B50** — o B57
   registra que ela é paliativo sobre o padrão errado.
3. **Alvo de toque.** 24px é piso de **ponteiro** (WCAG 2.2 SC 2.5.8); 44/48px é
   piso de **toque**, e o Material é explícito que ele não cede à escala de
   densidade. Portanto: **densidade compacta no desktop com alvo ≥24px passa; no
   mobile o alvo é ≥44px, sempre.** Isto vale como texto de referência para o
   gate — não é arbitragem de gosto.

---

## 3. Blueprint — SHELL (`(admin)/layout.tsx`)

```
DESKTOP (lg+)
┌─ aside 240px @lg · 280px @xl ──┬─ main ───────────────────────────────┐
│ [ZymaIcon] Zyma Admin   [tema] │  PageHeader (novo, §4)               │
│                                │   ├ breadcrumb (só telas profundas)  │
│ nav (lista corrida, 5→6 itens) │   ├ h1 + contagem do recorte         │
│  ◧ Início      (ativo: barra   │   └ ações (0..n, 1 primária)         │
│  ◧ Clientes     + fundo, nunca │                                      │
│  ◧ Planos       só cor)        │  conteúdo (max-w-6xl)                │
│  ◧ Suporte  [3]  ← badge de    │                                      │
│  ◧ Avisos        pendência     │                                      │
│  ⟨slot reservado: ⌘K, Financeiro⟩                                     │
│ ─────────────────────────────  │                                      │
│ email@zyma  ·  [Sair]          │                                      │
└────────────────────────────────┴──────────────────────────────────────┘

MOBILE (< lg)
┌──────────────────────────────────────────┐
│ [☰]  Zyma Admin           [tema] [avatar]│  56px, opaco, não-sticky
└──────────────────────────────────────────┘
      ↓ [☰] abre DRAWER (Sheet, esquerda, overlay)
┌────────────────────────┐
│ Zyma Admin        [×]  │
│ ◧ Início          48px │  ← alvo ≥48px, item ativo com barra + fundo
│ ◧ Clientes             │
│ ◧ Planos               │
│ ◧ Suporte         [3]  │
│ ◧ Avisos               │
│ ──────────────────     │
│ email@zyma             │
│ [Sair]                 │
└────────────────────────┘
```

**Componentes**: `AdminNav` (existente, mantém `orientation` mas ganha
`variant="drawer"`) · **novo** `packages/ui/src/sheet.tsx` (Radix Dialog com
lado; foco preso, Esc, scroll travado, e o **mecanismo do B75**: a captura do
gatilho é componente `null` renderizado como PRIMEIRO FILHO do conteúdo —
`use-restore-focus.ts` não se desfaz) · `ThemeToggle` e `SignOutButton`
existentes.

**Decisões e o porquê:**

| Decisão | Razão, com fonte |
|---|---|
| Sidebar 290px → **240px @lg**, 280px @xl | `padroes-ui/shell-e-navegacao.md` lista "sidebar fixa de 280px em viewport de 1024px, comendo 27% da largura" como erro comum. Devolve ~50px à tabela justamente no notebook de 1024px do B49 |
| **Lista corrida, sem grupos** | A régua manda agrupar a partir de ~7 itens. São 5, e 6 com o Financeiro. Agrupar agora é cerimônia |
| Drawer no mobile | Contradição 2, resolvida acima. Some o teto de itens — que é o que transformou o B50 em bug quando o nav foi de 3 para 4, e o agravou de novo com o 5º |
| Badge de contagem em "Suporte" | `design-dashboards/shell-navegacao.md`: *"é o que faz a sidebar trabalhar em vez de só navegar"*. O número já existe (`aguardando`, calculado em `listSupportTickets`) |
| Perfil só no rodapé da sidebar | A sidebar **não rola** (5 itens), então o rodapé é aceitável pela régua. E ela proíbe ter as duas coisas: rodapé **e** avatar de header no desktop |
| Header mobile **não sticky** | O benefício do sticky é *assertado, não medido* (`padroes-ui`), e o custo (área útil, foco obscurecido por 2.4.11) é concreto. Se virar sticky, entra `scroll-padding-top` |
| ⌘K: **slot reservado, não construído** | Passo 1: volume não justifica. Mas o `PageHeader` deixa o lugar pronto e a régua avisa que palette é complemento, nunca substituto da nav visível |

**O que NÃO muda**: `requireAdminContext()` continua no server component do
layout (o gate de entrada), `AdminNav` continua sendo o único pedaço interativo
da moldura, e `lib/navegacao-em-voo.ts` **não é tocado** — ele resolve estado de
URL de *listagem*, não de navegação de shell; `test/navegacao-em-voo.test.tsx`
continua valendo sem adaptação.

---

## 4. Blueprint — primitivas novas do painel (usadas por todas as telas)

### 4.1 `PageHeader` (local do admin, `_components/page-header.tsx`)

Hoje cada uma das 7 telas escreve o próprio cabeçalho à mão, e duas delas
(`/clientes/[tenantId]` e `/suporte/[ticketId]`) repetem o link "Voltar" com as
classes copiadas em **dois arquivos cada**. É a diferença (7) da crítica do dono.

```
PageHeader
├─ breadcrumb?        → @repo/ui/breadcrumb, com aria-current (só telas profundas)
├─ linha 1: h1 · contagem do recorte (tabular-nums, muted)
├─ linha 2: descrição (small, muted)
└─ ações: [primária] [tonal] [utilitária] [⋯ overflow]   ← 1 primária por tela
```

Mobile: ações empilham em linha própria, largura total, alvo ≥44px. Título
órfão à esquerda com controle flutuando à direita é o visual quebrado que a
`design-dashboards/mobile.md:46-54` nomeia.

### 4.2 `packages/ui/src/table.tsx` — a prop de breakpoint (B49 + B56)

**Mudança de design system, compartilhada com o `apps/web`.** Por isso o porquê
fica escrito e o default preserva o comportamento de hoje.

Hoje o `TableCell` só sabe duas coisas sobre visibilidade: `mobile="hidden"`
(some no card, aparece a partir de 640px) e o resto. Um único corte, em `sm`.
Isso obriga a tabela a escolher entre **rolar no desktop** (B49: 927px
intrínsecos, 243px de rolagem num notebook de 1024) e **empilhar tudo no
celular** (B56: 11 linhas por registro em 320px). Como o B56 diz: *é a mesma
causa por outro eixo — a tabela não tem noção de qual coluna importa*.

Proposta — **uma prop resolve os dois bugs**:

```tsx
type Breakpoint = "sm" | "md" | "lg" | "xl";

<TableCell
  mobile="primary" | "meta" | "hidden"   // papel no CARD (< 640px) — inalterado
  from?: Breakpoint                       // a partir de onde existe na TABELA (default "sm")
/>
<TableHead from?: Breakpoint />           // o cabeçalho some junto, senão a coluna desalinha
```

- `mobile="meta"` + `from` default → exatamente o comportamento de hoje.
- `mobile="hidden" from="xl"` → **B49**: fora do card e fora da tabela abaixo de 1280px.
- `mobile="hidden"` (from default) → **B56**: fora do card, na tabela desde 640px.

Mapa de classes **estático** (Tailwind não aceita classe montada em runtime).
Impacto no `apps/web`: **nenhum** — prop opcional com default idêntico ao atual.

### 4.3 `KpiCard` extraído (`_components/kpi-card.tsx`)

Hoje o `KpiCard` mora dentro de `(admin)/page.tsx` e não é reutilizável; a ficha
de paciente do `apps/web` tem `MetricCard`/`MetricGrid`, mas eles vivem em
`apps/web/components/dashboard/` e **o admin não pode importá-los** (fronteira de
app). Extrair o do admin para `_components/` serve o Início e a faixa de
métricas do detalhe do cliente sem tocar no `apps/web`.

> Consolidar `MetricCard` do web + `KpiCard` do admin em `packages/ui` é a
> mudança certa a prazo, e **não é deste sprint**: mexe em 9 call-sites do web
> sem resolver nenhum bug da fila. Fica registrado como sugestão de DIV.

Anatomia (`design-dashboards/cards-e-graficos.md`), 4 camadas:
ícone identificador · label + valor · **delta com seta + sinal + base
abreviada** (cor só como reforço — SC 1.4.1) · no máximo 1 linha extra.

---

## 5. Blueprint — TELA 1: `/` Início

```
PageHeader
 ├ h1 "Início"  ·  [ Este mês ▾ ]        ← controle de período (§7, decisão aberta)
 └ "Visão agregada de todas as clínicas-cliente — referente a julho de 2026."

REGIÃO KPIs — grid 4 col @xl · 2 col @sm · 1 col mobile
┌─────────────┬─────────────┬─────────────┬─────────────┐
│ 💰 Gastos   │ 👤 Novos    │ 💵 Ganhos   │ ✅ Assin.   │
│ R$ 412,30   │ 3           │ R$ 4.320    │ ativas      │
│ ↑ 18% vs    │ ↑ 2 vs      │ ↑ 4% vs     │ 22          │
│ mês ant.    │ mês ant.    │ mês ant.    │ 18 pagas ·  │
│ ⚑ mais uso  │             │             │ 4 em teste  │
└─────────────┴─────────────┴─────────────┴─────────────┘
 └ nota honesta (existente): MRR é preço-base; gasto é estimativa

REGIÃO GRÁFICOS — grid [1fr 1.5fr] @lg
┌───────────────────────┬─────────────────────────────────┐
│ Quais planos          │ A base está crescendo?          │
│ sustentam a base?     │ (novos clientes / mês, 12m)     │
│ [PlanUsageChart]      │ [NewClientsChart]               │
└───────────────────────┴─────────────────────────────────┘
```

**Dados**: `getDashboardMetrics()` — as 5 métricas existentes **+ os valores do
período anterior** (§7).

**Estados, por widget** (nenhum widget lento trava a página): skeleton fiel ·
vazio com texto próprio ("Nenhuma assinatura ativa ainda") · erro com retry ·
sucesso. Hoje o erro é da página inteira — passa a ser por região.

**Decisões desta tela:**

| Item | Decisão |
|---|---|
| Comparação de período | Entra em **Gastos, Novos clientes e Ganhos**. **NÃO entra em "Assinaturas ativas"**: é contagem instantânea e não existe snapshot histórico (DIV2) — inventar um delta ali seria o número falso que a REGRA-MÃE da tela proíbe. No lugar do delta, a composição (`N pagas · M em teste`), que informa sem mentir |
| A armadilha do "Gastos" | Seta ↑ em gasto é ambígua. **Rotular a direção, não a cor**: "↑ 18% vs mês ant. · mais uso de IA" com cor neutra, nunca verde/vermelho. É requisito nomeado na SPEC |
| Estado "Indisponível" | Hoje parece erro (valor cinza e nada mais). Passa a parecer **configuração pendente**: ícone de engrenagem, texto "Custo médio por consulta não configurado" e o caminho ("defina `ADMIN_AI_COST_*`"). O total REAL de consultas continua visível ao lado. **Nunca virar 0 nem número inventado** |
| Gráficos | Nada a decidir (D55). Só design sobre o wrapper: título-pergunta **visível** (já está), tooltip com valor exato, série por token. Os dois títulos atuais já são perguntas — mantêm-se |
| Mobile | KPIs 1 por linha (têm delta + linha extra → não cabem na variante compacta em 165px). Os 2 primeiros visíveis sem scroll. Gráficos com altura reduzida e tooltip por toque |

---

## 6. Blueprint — TELA 2: `/clientes`

```
PageHeader
 ├ h1 "Clientes" · "22 clientes" (ou "…no recorte atual")
 └ toolbar: [busca 🔍] [Status ▾] [Ordenar ▾ (só mobile)]
             └ chips do recorte ativo, com VALOR e ×      ← novo

TABELA (desktop ≥ sm)
┌──────────────┬────────┬──────────┬──────────────┬──────┬─────────┬──┐
│ Cliente ⇅    │ Plano  │ Status   │ Próx. cobr.  │ Memb.│ Cadastro│ →│
│              │        │          │              │ @xl  │ ⇅ @xl   │  │
└──────────────┴────────┴──────────┴──────────────┴──────┴─────────┴──┘
   ↑ linha inteira clicável via tableRowTrigger (mantido)

CARD (< 640px)
┌────────────────────────────────┐
│ Clínica São Lucas              │  ← primary (nome + slug)
│ clinica-sao-lucas              │
│ PLANO            Profissional  │
│ STATUS           [ Ativa ]     │
│ PRÓX. COBRANÇA   12/09/2026    │
└────────────────────────────────┘   4 linhas (hoje 5)
```

**B49 — qual coluna cai. Decidido pelo dono em 10/08/2026:** abaixo de `xl`
(1280px) somem **Membros** e **Cadastro**. Ficam Cliente · Plano · Status · Próxima cobrança — as quatro que
respondem *"quem está pagando e está tudo certo"*, que é a pergunta da tela.
Cadastro já não aparecia no card e serve como segundo eixo de ordenação, que só
existe no desktop largo; Membros é contagem que vive no detalhe. Estimativa: a
largura intrínseca cai de 927px para ~660px, contra ~686px úteis num 1024
(sidebar 240 + padding) → **zero rolagem horizontal no notebook**. O número é
estimativa de blueprint; **a medição real no DOM é obrigação da Fase 3** e vai
para o relatório.

**B56** — o card perde a linha "Membros" (`mobile="hidden"`), indo a 4 linhas.

**O que não se mexe**: `list-url.ts`, `navegacao-em-voo`, os dois vazios
distintos, o erro com retry, a ordenação por link (estado na URL).
**Fora do sprint**: filtros novos (D57 → DIV8). Os *chips* propostos acima só
mostram o recorte que já existe — não acrescentam filtro.

---

## 7. Blueprint — TELA 3: `/clientes/[tenantId]` (REDESENHO)

A crítica do dono é a autoridade aqui: *"parecer um mosaico de cards sem
sentido… seria interessante ser similar à própria página de paciente"*. As sete
diferenças da SPEC viram sete linhas de projeto.

```
PageHeader
 ├ breadcrumb: Clientes / Clínica São Lucas          ← (7), @repo/ui/breadcrumb
 ├ HERO ─────────────────────────────────────────────────────────── (1)
 │  ( SL )  Clínica São Lucas   [ Ativa ]
 │   avatar  clinica-sao-lucas · CNPJ 00.000.000/0001-00 · desde 12/03/2026
 └ AÇÕES ────────────────────────────────────────────────────────── (2)
    [ Editar exceção ]  ⋯

FAIXA DE MÉTRICAS — KpiGrid columns={4} ───────────────────────────── (4)
┌────────────┬────────────┬────────────┬────────────┐
│ Consultas  │ Custo est. │ Membros    │ Assentos   │
│ IA (jul)   │ R$ 82,10   │ 7          │ 5          │
│ 128        │ ↑12% vs jun│            │ cobrados   │
└────────────┴────────────┴────────────┴────────────┘

ABAS (?tab=, estado na URL) ───────────────────────────────────────── (3)
[ Visão geral ] [ Assinatura e cobrança ] [ Capacidades ] [ Histórico ]

 └ Visão geral — grid [1fr 20rem] @lg ─────────────────────────────── (5)
    ┌──────────────────────────────┬──────────────────┐
    │ Exceções em vigor (só as     │ Organização      │
    │  overrides, com motivo)      │  nome · slug     │
    │  → "Ver todas as capacidades"│  CNPJ · cadastro │
    │                              ├──────────────────┤
    │ Últimas 3 mudanças de plano  │ Assinatura       │
    │  → "Ver todas (12)"      (6) │  plano · ciclo   │
    └──────────────────────────────┴──────────────────┘
```

| # | Diferença nomeada | Como fecha |
|---|---|---|
| 1 | Hero de identidade | `@repo/ui/avatar` + `initials` + nome + `StatusBadge` + linha de metadados. CNPJ, slug e cadastro **saem do 1º card** e sobem para a identidade |
| 2 | Ações no topo | `EntitlementEditor` sai do rodapé do 6º card e vira ação do `PageHeader`. **O motivo obrigatório e o `recordAdminAudit` vão junto** — mudar de lugar é design, perder a auditoria é regressão de segurança e bloqueia o done (caso alternativo da SPEC) |
| 3 | Abas com estado na URL | `@repo/ui/tabs` + um `client component` no molde de `patient-tabs.tsx` (`history.replaceState`, conteúdo server-rendered por prop). Resolve o "necessário scrollar para baixo" e o critério "linkável direto para uma seção" |
| 4 | Faixa de métricas | Os três cards de meia largura que exibiam UM inteiro cada viram 4 métricas numa faixa. É a origem literal do "mosaico" |
| 5 | Coluna secundária | `grid gap-4 lg:grid-cols-[1fr_20rem]` na Visão geral |
| 6 | Listas com teto | Visão geral mostra só as **exceções** e as **3 últimas** mudanças de plano, com escape. A lista completa vive nas abas Capacidades e Histórico |
| 7 | Breadcrumb padronizado | `PageHeader` (§4.1) mata a duplicação do "Voltar" em `page.tsx` **e** `client-detail.tsx` |

**Decidido em 10/08/2026 — 4 abas.** A SPEC sugeria *Visão geral · Assinatura e
cobrança · Capacidades · Custos · Histórico*; o dono aprovou **4**, com o custo de API
dentro da faixa de métricas e o `ApiCostBlock` (comparação com o período
anterior) na aba "Assinatura e cobrança". Uma aba inteira para um card só é aba
magra, e a régua manda no máximo 2 níveis de hierarquia — abas já são o segundo.

**Piso objetivo** (acceptance criterion): a tela cabe em **~2 telas de scroll em
1280px** (hoje 3 a 5), a identidade está acima da dobra, e existe ao menos uma
ação no topo.

**Mobile**: hero empilha (avatar 48px + nome + badge), métricas 2×2, abas
roláveis horizontalmente com scroll-snap (é o padrão do `TabsList` do web, e
aqui rolar é deliberado e sinalizado — não é o caso do B57, que era a *navegação
principal* rolando).

---

## 8. Blueprint — TELAS 4 a 7

### `/planos` — catálogo + cupons

```
PageHeader  h1 "Planos" · [ Novo cupom ]        ← a ação primária sobe para o topo
 └ 3 PlanCard (preço mensal/anual + selo de sincronia + capacidades)
 └ SEÇÃO CUPONS  h2 "Cupons" · "14 cupons" ← contagem, hoje ausente (§9)
     toolbar + tabela de cupons + paginação
 └ RECONCILIAÇÃO de órfãos (intocada — mitigação obrigatória da D51)
```

Mudanças: cabeçalho de seção com contagem; densidade da tabela de cupons pela
mesma prop `from` (a definir na Fase 3, medindo o DOM); o `<Suspense>` próprio
da seção e a posição do `CouponsOrfaos` **fora da `key`** não se tocam — são
decisão de custo de rate limit do Stripe, não de layout.

### `/suporte` — fila (densidade de OPERADOR)

Card mobile elege **Chamado (assunto + clínica) · Status · Espera ·
Responsável**; saem do card **Categoria** e **Mensagens** (`mobile="hidden"`).
Motivo de manter Responsável: sem lock otimista (DIV4), saber que o chamado está
sem dono é o que evita duas pessoas respondendo o mesmo.
O destaque de SLA (borda + ícone + texto, nunca cor sozinha) é **preservado
integralmente** — é o motivo da tela existir.
No desktop: densidade compacta (linha 32–40px) só aqui, porque só aqui há
operador; alvo de ícone ≥24px se mantém.

### `/suporte/[ticketId]` — a conversa

Só o cabeçalho muda: `PageHeader` com breadcrumb (Suporte / assunto), badges e
`TicketActions` na faixa de ações. **A ordem no mobile não muda**: conversa
primeiro, contexto da clínica depois — quem abre esta tela vem para responder.

### `/avisos` — a lista onde o B56 foi medido

Card mobile passa de **~11 linhas para ~6**: Título + corpo (1 linha) ·
Estado · Tipo · Janela · Ações. Saem do card **Quem recebe**, **Clínicas
alcançadas** e **Leituras** (`mobile="hidden"`) — os três continuam na tabela do
desktop e no diálogo do editor, que é o "detalhe" desta tela (aviso não tem rota
própria, e a régua diz para não fingir que a linha navega).
A célula de ações continua sem `label` (é o único caso, e o motivo já está
documentado no código: o rótulo "AÇÕES" quebrava o terceiro botão para a
segunda linha).

---

## 9. Achados novos deste levantamento (entram no relatório, não no escopo em silêncio)

| Achado | Medição | Proposta |
|---|---|---|
| **Scrollbar do admin nunca foi customizada** | `apps/admin/app/globals.css` tem 6 linhas; só o `apps/web` define `scrollbar-color`/`::-webkit-scrollbar` | Portar o bloco do web. Reprova hoje o item 3 da autoauditoria e o critério "dark mode íntegro, incluindo scrollbar" |
| **B58 — rodapé de paginação diz "no filtro" sem filtro** | `pagination.tsx:90`; em `/clientes` sem recorte o rodapé afirma "22 clientes no filtro" e o cabeçalho, a 400px, diz "22 clientes" | É literalmente a região "contagem em listagem" da SPEC, e o próprio bug indica *"ou o sprint 5, que redesenha as 6 telas"*. **ENTRA — aprovado pelo dono em 10/08/2026.** Mexe em `packages/ui/pagination.tsx`, que alcança `/avisos` e `/suporte` junto |
| **`/planos` não tem contagem de cupons** | As outras três listagens têm; esta não | Entra pelo mesmo baseline de listagem |
| **`--input-border` também pinta a scrollbar do web** | `apps/web/app/globals.css:31,44` | Recalibrar o token no B66 muda a scrollbar do web junto. Entra na conferência dos quatro cruzamentos |

---

## 9-bis. Desvios entre o blueprint e o implementado (Fase 3)

O blueprint vence, e onde a implementação divergiu a divergência se registra —
é o caso alternativo da própria SPEC.

| Blueprint dizia | O que foi feito | Por quê |
|---|---|---|
| Badge de contagem em "Suporte" na sidebar | **NÃO feito** | O número só existe dentro de `listSupportTickets`, que é leitura AUDITADA. Buscá-lo no shell gravaria uma linha `support.queue_listed` a cada navegação em qualquer tela do painel — a invariante 8 (fail-closed) transformaria a trilha em ruído. Um contador não paga esse preço |
| "Ganhos ↑4% vs mês ant." no exemplo de KPI | **Sem delta**, com o motivo na tela | MRR é estado atual; sem snapshot (DIV2) o mês anterior seria reconstruído. Só **Gastos** e **Novos clientes** têm comparação real |
| B58 a corrigir | **Já estava corrigido** em `pagination.tsx` (prop `filtered`), e as três chamadas já a passam | O sprint 7 fechou o código; só o `docs/BUGS.md` continua dizendo "aberto". Vira tarefa de `docs-writer`, não de código |
| Contagem de cupons em `/planos` | **NÃO feito**, com nota no código | O total não existe para ser lido: a lista é por cursor sobre o Stripe. Sabê-lo exigiria varrer a conta — a mesma cota do checkout. A `NotaDeRecorte` já diz a verdade disponível |
| Sheet com utilitários `animate-in` | Keyframes próprios em `theme.css` | **Achado:** `tw-animate-css` só está instalado no `apps/web`. Todo `data-[state=open]:animate-in` de `packages/ui` é letra morta no `apps/admin` e no `apps/site` — os componentes funcionam, não animam. Corrigir exige `pnpm install`, que está quebrado nesta máquina |
| — | `SortSelect` passou de `sm:hidden` para `xl:hidden` | Consequência do corte do B49: com "Cadastro" fora da tabela abaixo de 1280px, o link de ordenar por data sai do DOM. Sem o ajuste, ordenar por cadastro ficaria inalcançável entre 640 e 1280px |

## 10. O que este sprint NÃO faz

B59 (índice — gatilho de volume) · B77 (backend) · RBAC/DIV1 · filtros de
`/clientes` (DIV8/D57) · reconciliação automática (DIV5) · a aba Financeiro (A7
— o desenho a **comporta**: cabe no drawer sem teto, no `PageHeader` e na faixa
de métricas; não a constrói) · promover `MetricCard` do web para `packages/ui`.

---

## 11. Fases seguintes, já ancoradas

- **Fase 3** (`design-dashboards` 3–6): implementar o acima. Zero cor crua —
  conferência por ausência de literal hexadecimal nos `_components/`, como o
  gate do sprint 4.
- **Fase 4** (`acessibilidade`, auditar → construir): B52 (sino do web a 12px,
  passada única nos dois itens do menu), B66 (recalibrar `--input-border` e
  **reconferir os quatro cruzamentos** — a margem do tema é 0,06), B53 (pílula
  neutra a 1,03:1 contra a zebra). O contraste é medido **uma vez**, aqui.
  Script: `dev-pack/skills/conserta-design-ruim/scripts/contrast_check.py`,
  com `--fix … 3.0` para borda de componente (o default 4.5 é piso de texto).
  ⚠️ Conferido: o `theme.css` **não tem `oklch()`/`hsl()`** (0 ocorrências, 65
  hexadecimais) — mas `--table-zebra` é `color-mix()` e `--ring` é `rgba()`, e o
  modo `--css` do script **não os lê**. Esses dois saem no braço.
- **Fase 5** (`conserta-design-ruim`): relatório PRIMEIRO, mobile ~375px antes
  do desktop, contraste **citado** da Fase 4 e não remedido.
- **Fase 6**: autoauditoria (10 itens), gates com artefato em
  `docs/gates/5-<gate>.md`, `evaluator`, `boas-praticas-git-codigo` na branch
  `feat/admin-s5-redesign` sobre `dev`.
