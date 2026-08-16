# Prompt Claude Code — Agenda

> Rode na raiz do repo `medicine`. Fontes: `docs/handoff-agenda.md` (spec), `docs/design-system-app.md` (tokens/componentes), `docs/handoff-dashboard.md` (shell já implementado). Implemente **fiel ao handoff-agenda.md**.

## Objetivo
A Agenda: views Dia/Semana(padrão, Seg–Dom)/Mês, agendar/editar consulta, detalhe com ações (incl. **Iniciar consulta**), arrastar pra reagendar, painel de **detalhe do dia**, e **conectar calendário** via feed ICS privado (sem PHI). Temas claro/escuro, responsivo, AA.

## Definition of Done
- [ ] `pnpm build` limpo; lint e check-types verdes; sem hydration warning.
- [ ] Views Dia/Semana/Mês (padrão Semana, semana inteira); ‹ Hoje ›; faixa de horário 07–20h com scroll.
- [ ] Bloco = **cor por status** (não por tipo); tipo como texto/ícone. Sobreposição lado a lado.
- [ ] Novo/editar agendamento (dialog, Zod) — abre pelo botão e por clique em slot vazio. **Título e botões com cor explícita** (tokens), visíveis nos 2 temas.
- [ ] Detalhe da consulta (popover) com Iniciar consulta (→ scribe stub `/consultas/nova?appointment=`), Ver paciente, Reagendar, Cancelar.
- [ ] **Arrastar bloco pra reagendar** (mouse + alternativa por teclado) → persiste `scheduledAt` + `AuditLog`, optimistic + rollback.
- [ ] Painel **detalhe do dia** com Iniciar consulta por consulta; estado vazio.
- [ ] **Conectar calendário:** rota ICS `/api/calendar/[token].ics` com títulos genéricos (sem nome de paciente); UI pra copiar/rotacionar o link.
- [ ] Temas claro/escuro sem texto invisível; 4 breakpoints (≥768 vira Dia por padrão no mobile + tab bar).
- [ ] A11y: grade e blocos por teclado, `aria-label` completo, status não só por cor, popover/dialog com foco preso e `Esc`, alvos 44px, `prefers-reduced-motion`.

## Passo 0 — Libs & tokens
- `date-fns` (datas/grade). Drag: reusar `@dnd-kit` (já instalado no kanban) com sensores mouse+teclado. ICS: gerar VEVENT manualmente (string) ou `ics` (npm) — sua escolha. shadcn: `dialog popover select tooltip` (se faltar).
- Usar tokens do `design-system-app.md`; botão **tonal** já existe.

## Passo 1 — Schema (Prisma)
- `Appointment`: garantir `durationMin Int`, `type ApptType (PRIMEIRA|RETORNO|ROTINA)`, `status ApptStatus (AGENDADA|CONFIRMADA|REALIZADA|CANCELADA|FALTOU)`, `notes String?`.
- `CalendarFeed { id, tenantId, userId, token @unique, createdAt }` (tenant-scoped, RLS). Migration + `db push` no Neon + RLS no novo modelo.

## Passo 2 — Calendário (componentes)
- `WeekView`/`DayView`/`MonthView` custom com `date-fns` (sem lib de calendário pesada). Grade de horas + colunas de dia; posicionar eventos por hora/duração; sobreposição lado a lado; linha do "agora" no dia atual.
- `EventBlock` (cor=status, `aria-label`, clique→popover, arrastável). Slot vazio clicável.

## Passo 3 — Agendar/editar + ações
- `AppointmentDialog` (create/edit) com RHF+Zod; server actions `createAppointment`/`updateAppointment` (tenant, RBAC, AuditLog).
- `AppointmentPopover` com as ações do handoff §5; `rescheduleAppointment` (drag) e `cancelAppointment`. "Iniciar consulta" navega pro stub do scribe.

## Passo 4 — Detalhe do dia + filtros
- Painel do dia selecionado (lista + Iniciar consulta). Filtro por profissional (se multi-médico). Chips/estados.

## Passo 5 — Conectar calendário (ICS)
- Rota `GET /api/calendar/[token].ics` valida o token, resolve o usuário/clínica e devolve VEVENTs dos `Appointment` futuros com **SUMMARY genérico** ("Consulta — Zyma"), DTSTART/DTEND/duração — **sem nome de paciente nem notas**. Dialog "Conectar calendário": mostra o link, copiar, e **rotacionar token**. (Importação e OAuth ficam no backlog.)

## Passo 6 — Estados, motion, a11y, verificação
- Skeleton do grid; empty/erro. Motion com `prefers-reduced-motion`. A11y do handoff §10.
- `pnpm build`; testar 4 breakpoints e 2 temas (screenshot claro + computed styles escuro). Testar: criar por botão e por slot; arrastar pra reagendar (mouse e teclado) e ver persistir; cancelar; abrir ICS num Google/Apple Calendar e confirmar título genérico; RBAC (secretária não inicia consulta). Reportar decisões.

## Estrutura sugerida
```
apps/web/app/(app)/agenda/page.tsx
apps/web/app/api/calendar/[token]/route.ts        (ICS)
apps/web/components/agenda/*                        (week/day/month, event, dialog, popover, day-detail, connect-calendar)
packages/db (Appointment fields + CalendarFeed + migration)
packages/contracts (schemas: appointment, reschedule)
packages/core (use-cases: create/update/reschedule/cancel, ics feed)
```

Comece pelo schema, mostre um plano curto, implemente grade → agendar → ações/drag → detalhe do dia → ICS, e rode a verificação. Pergunte se algo do schema/RBAC divergir do repo.
