# Prompt Claude Code — Dashboard leva 1 (Shell · Início · Pacientes · Ficha)

> Rode na raiz do repo `medicine`. Fontes neste repo: `docs/handoff-dashboard.md` (spec), `docs/design-system-app.md` (tokens/componentes), `docs/handoff-auth.md` (padrão já implementado). Auth/onboarding já existem. Implemente **fielmente ao handoff-dashboard.md**.

## Objetivo
App shell (sidebar colapsável + topbar + tab bar mobile) e as telas **Início**, **Pacientes (kanban)** e **Ficha do paciente**, na identidade Zyma, temas claro/escuro, acessível (AA), responsivo. Só para usuário logado com clínica ativa.

## Definition of Done
- [ ] `pnpm build` limpo; lint e check-types verdes; sem erro/hydration warning.
- [ ] Shell: sidebar colapsável (persiste), logo encostada à esquerda, "Sair" no rodapé, RBAC escondendo itens; **<1024px vira tab bar inferior**; toggle de colapsar à esquerda da busca.
- [ ] Início na ordem do handoff (saudação por horário + nº consultas em destaque → ações → consultas em **Calendário padrão**/Lista → rascunhos → métricas). Sem emoji. Botões: `Nova consulta` primário, `Novo paciente` **tonal**.
- [ ] Pacientes: **kanban** com colunas configuráveis (CRUD de colunas), **drag-and-drop** (mouse + teclado) que muda `Patient.stageId` + `AuditLog`; filtros em **chips**; **Importar planilha** (wizard) + `Novo paciente`.
- [ ] Ficha: cabeçalho + stats + tabs + timeline + **calendário mensal dos dias de consulta** + documentos (+ Resumo IA atrás de feature-flag).
- [ ] Temas claro/escuro sem texto invisível (cores explícitas via tokens); 4 breakpoints ok.
- [ ] A11y: 44px, `aria-label` em botões só-ícone, kanban e calendário navegáveis por teclado com `aria-live`, contraste AA, `prefers-reduced-motion`.
- [ ] Empty/loading/error states de cada tela.

## Passo 0 — Base
1. Adicionar o **botão tonal** ao design system (variant `tonal`: claro `#adedd3`/`#004f35`, escuro `#0b513d`/`#b0f0d6`) e ao `packages/ui`.
2. Instalar libs: `@dnd-kit/core @dnd-kit/sortable` (kanban), `date-fns` (calendários), `papaparse` + `xlsx` (SheetJS, import). shadcn add o que faltar: `tabs dialog sheet dropdown-menu tooltip skeleton avatar badge`.
3. Confirmar `next-themes` e os tokens do `design-system-app.md` (§7 tokens por tema) no `@theme`.

## Passo 1 — Schema (Prisma)
- Criar `PatientStage { id, tenantId, name, order }` (tenant-scoped, RLS) e `Patient.stageId?`. Migration + **seed default por clínica** ("Novos", "Em acompanhamento", "Aguardando retorno", "Alta") no fluxo de criação da organização (ou lazy na primeira visita ao kanban). `db push` no Neon + RLS no novo modelo.

## Passo 2 — App shell
- `app/(app)/layout.tsx`: sidebar (colapsável, persist localStorage) + topbar + `<main>`; `<1024px` renderiza **tab bar inferior** e esconde a sidebar. RBAC via role da membership. Logo flush-left; "Sair" chama `authClient.signOut`.
- Server guard: sem sessão → `/login`; sem organização → `/onboarding` (reusar do auth).

## Passo 3 — Início (`app/(app)/page.tsx` ou `/inicio`)
- Server component carrega: consultas de hoje (`Appointment`), rascunhos `READY`, contagens. Saudação por horário (server-side ok). Componentes client só onde há interação (toggle Calendário/Lista, iniciar consulta).
- Day agenda com `date-fns`; ação `Iniciar` navega pro fluxo de consulta (stub por ora se a tela de scribe não existir — link para `/consultas/nova?patient=` ).

## Passo 4 — Pacientes (`/pacientes`)
- Kanban com dnd-kit (colunas = `PatientStage`, cards = `Patient` agrupados por `stageId`). Mover → server action `movePatientStage` (valida tenant/RBAC, grava `AuditLog`), com optimistic UI + rollback em erro.
- Colunas: criar/renomear/reordenar/remover (server actions) — "Gerenciar colunas"/menu do header. Remover coluna com pacientes → mover para outra (confirmar).
- Chips filtram client-side sobre os dados carregados (ou server se paginar). Busca por nome/CPF.
- **Importar planilha:** Dialog com passos (baixar modelo → upload → mapear → preview validado por Zod → confirmar → `bulkCreatePatients`). Parse CSV (papaparse) / XLSX (xlsx). Mostrar resumo.

## Passo 5 — Ficha (`/pacientes/[id]`)
- Carrega paciente + consultas + documentos (tenant). Cabeçalho + stats + tabs. Timeline do histórico. **Calendário mensal** custom (date-fns) marcando dias com consulta (query dos `Appointment`/`ProntuarioEntry`), retorno futuro tracejado, hoje com anel; navegação de mês. Documentos com download (signed URL). Resumo IA atrás de `feature.patientSummary` (desligado por padrão).

## Passo 6 — Estados, motion, a11y
- Skeletons de carregamento; empty states com grafismo molecular; erro com retry. Motion (`motion/react`) para reveal e drag, com `prefers-reduced-motion`. A11y do handoff §9 (kanban/calendário por teclado, `aria-live`, `aria-label`, contraste).

## Passo 7 — Verificação
- `pnpm build`; navegar 375/768/1024/1440 nos dois temas (screenshot claro + computed styles no escuro, como no auth).
- Testar: mover card entre colunas (mouse e teclado) e ver persistir no banco; criar/renomear coluna; importar uma planilha modelo (com uma linha inválida) e ver o preview barrar; abrir ficha e navegar o calendário; RBAC (secretária não vê billing/aprovar).
- Rodar o checklist de a11y/estados do handoff e corrigir divergências. Reportar o que fez e qualquer decisão do Better Auth/RBAC que precisou.

## Estrutura sugerida
```
apps/web/app/(app)/layout.tsx            shell + tabbar
apps/web/app/(app)/(home)/page.tsx       Início
apps/web/app/(app)/pacientes/page.tsx    kanban
apps/web/app/(app)/pacientes/[id]/page.tsx ficha
apps/web/components/dashboard/*          shell, sidebar, topbar, kanban, calendars, import-wizard
packages/db  (PatientStage + migration + seed)
packages/contracts (schemas: patient, import, stage)
packages/core (use-cases: movePatientStage, bulkCreatePatients, stages CRUD)
packages/ui (Button tonal, cards, chips, calendar primitives)
```

Comece pelo Passo 0–1, mostre um plano curto, implemente shell → Início → Pacientes → Ficha, e rode a verificação. Pergunte se algo do schema/RBAC divergir do repo.
