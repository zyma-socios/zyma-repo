# Backlog de produto (ideias e pendências capturadas)

> Itens levantados durante o design, para implementar depois. Não são MVP obrigatório salvo indicação.

## Feedback dos usuários — "Queremos te ouvir"
Espaço dentro do app para o médico/equipe da clínica **dar sugestões de features, reportar bugs e enviar feedback**.
- Onde: item na sidebar (rodapé, perto do perfil) e/ou botão flutuante discreto.
- Form curto: tipo (sugestão / bug / outro), texto, screenshot opcional; envia para o time (e-mail/Slack/tabela).
- Liga ao valor "feita com médicos". Reforça retenção e roadmap guiado por cliente.
- Prioridade: pós-telas core. Registrar `AuditLog` opcional.

## Pacientes — bulk insert
Importar vários pacientes de uma vez via **upload de planilha** (modelo/template para baixar) — CSV/XLSX com validação e preview antes de gravar.

## Dashboard — visualizações
- Consultas do dia com alternância **Calendário (padrão) / Lista**.
- Ficha do paciente com **calendário** dos dias de consulta.
- Kanban de pacientes com mudança de status por arrastar.

## Métrica "tempo economizado"
Removida do MVP por ora (precisa de base de cálculo honesta). Reavaliar depois com dado real.

## Integração com calendário externo (Google / Apple / Notion)
Valor: médico vive no calendário pessoal; evitar choque de horário.
**Cuidado LGPD:** não enviar nome de paciente / conteúdo clínico para calendário de terceiro por padrão.
- **MVP-friendly:** feed **ICS privado** (link secreto por usuário) com títulos genéricos ("Consulta — Zyma", horário/duração), sem PHI. Cross-platform (Google/Apple/Notion leem ICS).
- **Importar** eventos externos (uma via) para detectar conflito.
- **Roadmap:** sync bidirecional OAuth (Google/Apple), detalhe do paciente só via opt-in explícito.
- UI: botão "Conectar calendário" na Agenda/Ajustes → gerar/rotacionar link ICS; conectar/desconectar.
