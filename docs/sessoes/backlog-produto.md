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

## Captura de áudio — métodos (definição de produto)
Consultórios raramente têm microfone no PC → celular é o caminho principal.
- **Pelo celular (recomendado):**
  - No desktop: mostra **QR code** que abre a MESMA consulta no celular (já logado) para gravar. O rascunho volta pro desktop **automaticamente**.
  - No celular: já abre direto no botão Gravar.
  - Exige estar logado na Zyma no celular (se não, faz login e volta pra consulta).
- **Pelo computador:** usa o microfone do PC (permissão do navegador) — com **instruções claras (o quê/como/por quê)**.
- **Manual:** sem áudio; o médico digita e a Zyma ajuda a organizar.
- Consentimento é registrado **no aparelho que grava**.

### Implicação técnica — pareamento desktop↔celular
- Sessão de consulta com **token de pareamento** (QR encoda URL + token). Celular autentica, entra na sessão, grava, faz upload; worker (QStash) processa; **rascunho aparece no desktop via realtime** (SSE/websocket) ou polling. Token expira/uso único. Registrar no `arquitetura-mvp.md` do scribe.

## Modelos de prontuário configuráveis
O médico **escolhe o modelo** do rascunho (ex.: SOAP adaptado, SOAP clássico). A IA estrutura conforme o modelo escolhido.
- Seletor "Modelo do prontuário" na revisão; "Gerenciar modelos" nas configurações.
- Presets por especialidade = roadmap. Guardar modelos por clínica/médico.

## Compartilhar com o paciente (link online) — ver analise-compartilhamento-paciente.md
Viável (LGPD art. 18 + CEM art. 70: dado é do paciente) com blindagem (dado sensível).
- MVP: **link seguro** (token 128-bit) + **2º fator** (OTP/DOB) + **expiração** + **revogação** + **auditoria**; PDFs por signed URL; rota pública `/p/[token]`.
- Escopo escolhido pelo médico (documentos / +orientações / prontuário) — art. 70 permite restringir.
- Roadmap: portal do paciente com conta.
- Validar textos/base legal com advogado (Dudu).

## Integrações ICP-Brasil e e-SUS/RNDS — ver analise-icp-esus-rnds.md
- **ICP-Brasil (assinatura em nuvem)**: fast-follow prioritário pós-core; atrás do `SignaturePort`; dá validade jurídica ao prontuário/receita/atestado. SNCR (RDC ANVISA 1.000/2025) só se atender controlados.
- **RNDS (FHIR)**: roadmap; deixar o modelo FHIR-friendly desde já. e-SUS APS só se mirar clínicas SUS.
