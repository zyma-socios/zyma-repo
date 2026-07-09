# Handoff — Agenda

> Para o Claude Code. Stack: Next.js 16 + TS + Tailwind v4 + shadcn/ui. Tokens: `design-system-app.md`. Segue o padrão do shell em `handoff-dashboard.md`. É a agenda de agendamentos; alimenta o "Consultas de hoje" do Início e é a **porta de entrada do scribe** (botão "Iniciar consulta").

## Overview
Tela dentro do app shell. Persona: secretária (gerencia) e médico (vê/atende). Escopo por `tenantId`/RLS; filtro por profissional. Nada de dado clínico vaza pra calendários externos (ver §Integração).

## 1. Layout
- **Views:** `Dia · Semana (padrão) · Mês` (segmented). Semana mostra **Seg–Dom** (semana inteira). Faixa de horário configurável (padrão 07–20h), scroll vertical.
- **Header:** título "Agenda" · navegação `‹ Hoje ›` · período ("7 – 13 jul 2026") · segmented de view · **`Conectar calendário`** (outline neutro) · **`Novo agendamento`** (botão **tonal**).
- **Corpo (Semana):** grade = coluna de horas (34–44px) + 7 colunas de dia; header de dia com abreviação + número (hoje destacado em círculo `primary`). Blocos de consulta posicionados por hora.
- **Detalhe do dia (preenche a página):** painel abaixo (ou à direita ≥1280px) com o **dia selecionado** ("Terça, 8 de julho") listando as consultas: hora, paciente, tipo/duração, **badge de status** e **`Iniciar consulta`** (primário) por consulta. Estado vazio: "Nada agendado — iniciar consulta avulsa?".
- **Mês:** grade mensal com contagem/pontos por dia; clicar no dia → Dia.

## 2. Cor = STATUS (não tipo)
Bloco/badge colorido pelo **status**, nunca pelo tipo:
- `Agendada` → neutro · `Confirmada` → primary/verde · `Realizada` → mint · `Cancelada` → riscado/muted · `Faltou` → danger.
O **tipo** (Primeira consulta / Retorno / Rotina) aparece como **texto/ícone**, não como cor.

## 3. Componentes
| Componente | Base | Notas |
|---|---|---|
| Calendar grid (dia/semana/mês) | custom + `date-fns` | sem lib pesada; blocos por hora |
| Event block | custom | cor=status, `aria-label` completo, clicável/arrastável |
| View segmented / date nav | `tabs`/custom | Dia/Semana/Mês, ‹ Hoje › |
| Novo/editar agendamento | `dialog` | ver §4 |
| Detalhe da consulta | `popover`/`dropdown` | ações §5 |
| Detalhe do dia | custom | lista + Iniciar consulta |
| Conectar calendário | `dialog` | feed ICS (§6) |
| Filtro por profissional | `select`/chips | multi-médico |

## 4. Novo / editar agendamento (dialog)
Campos: **Paciente** (busca/seleção + "cadastrar novo"), **Data**, **Horário**, **Duração** (15/20/30/45/60), **Profissional** (se multi), **Tipo** (Primeira/Retorno/Rotina — pills), **Observações** (opcional). Rodapé: `Cancelar` / `Agendar`. Validação Zod. Também abre ao **clicar num slot vazio** (pré-preenche data/hora). Título da modal com **cor explícita** (`--text`) — nunca herdar do host.

## 5. Detalhe da consulta (ao clicar no bloco)
Popover com: status + horário, paciente (avatar+nome), tipo · duração · profissional. Ações, nesta ordem:
1. **Iniciar consulta** (primário, cor explícita) → fluxo de scribe (`/consultas/nova?appointment=`).
2. Ver paciente · Reagendar (abre editar) — secundárias.
3. Cancelar consulta (destrutiva).

## 6. Integração de calendário (ver `backlog-produto.md`)
- **Agora — feed ICS privado:** rota `GET /api/calendar/[token].ics` (token secreto por usuário, regenerável) gera VEVENTs com **título genérico** ("Consulta — Zyma", horário/duração) — **sem nome de paciente nem conteúdo clínico**. O médico assina em Google/Apple/Notion. "Conectar calendário" mostra o link + copiar + rotacionar.
- **Importar (uma via):** ler eventos externos para sinalizar conflito de horário (roadmap curto).
- **OAuth bidirecional (Google/Apple):** roadmap; detalhe do paciente só com opt-in explícito.

## 7. Schema (Appointment — ajustes)
`Appointment` já existe. Garantir/adicionar: `durationMin Int`, `type ApptType (PRIMEIRA|RETORNO|ROTINA)`, `status ApptStatus (AGENDADA|CONFIRMADA|REALIZADA|CANCELADA|FALTOU)`, `notes String?`. `CalendarFeed { id, tenantId, userId, token, createdAt }` para o ICS. Tudo tenant-scoped + RLS. Toda mudança de status/horário → `AuditLog`.

## 8. Estados & interações
| Elemento | Estado | Comportamento |
|---|---|---|
| Bloco | click | abre detalhe (popover) |
| Bloco | **drag** | arrastar para outro horário/dia → `reschedule` (update `scheduledAt`), optimistic + rollback em erro + toast |
| Slot vazio | click | abre "Novo agendamento" pré-preenchido |
| Sobreposição | 2+ no mesmo horário | blocos **lado a lado** na coluna do dia |
| View | toggle | Dia/Semana/Mês (persiste) |
| ‹ Hoje › | click | navega período; "Hoje" volta pra data atual |

## 9. Responsivo
| BP | Mudanças |
|---|---|
| ≥1280 | Semana + detalhe do dia à direita |
| 1024–1280 | Semana com scroll-x leve; detalhe do dia abaixo |
| 768–1024 | **padrão vira Dia**; semana acessível por scroll; tab bar inferior |
| <768 | Dia (agenda vertical) + lista; criar em tela cheia |

## 10. Acessibilidade
- Grade navegável por teclado (setas entre dias/horas); cada consulta com `aria-label` ("Maria Silva, 09:00, retorno, confirmada").
- **Status nunca só por cor** (badge tem texto). Hoje com cue não-cromático (círculo/negrito).
- Popover/dialog: foco preso, `Esc` fecha, foco volta ao gatilho. Título de dialog com `<h2>`/`aria-labelledby`.
- **Drag com alternativa de teclado** (reagendar via menu "Reagendar" + campos). Alvos ≥44px. `prefers-reduced-motion` desliga a mola do drag.
- Contraste AA nos dois temas; **toda heading/botão com cor explícita via token** (bug recorrente: nunca herdar cor do host).

## 11. RBAC
- **Secretária:** cria/edita/reagenda/cancela; não inicia consulta nem aprova prontuário.
- **Médico:** vê a própria agenda (ou filtra por profissional), inicia consulta.
- **Admin:** + configurações (horário de expediente, conectar calendário da clínica).
Checagem no server.

## 12. Motion
Reveal do grid; drag com leve mola; troca de view com crossfade; abrir popover/dialog 150–200ms. Respeitar `prefers-reduced-motion`.
