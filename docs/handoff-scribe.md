# Handoff — Consulta / Scribe (o coração)

> Para o Claude Code. Stack: Next.js 16 + TS + Tailwind v4 + shadcn/ui + Better Auth + Neon/Prisma(RLS) + QStash + Deepgram(ASRPort) + Claude(LLMPort) + S3(SSE-KMS). Tokens: `design-system-app.md`. Arquitetura: `arquitetura-mvp.md` (§4 máquina de estados, §5 pipeline, §6 ports). É o fluxo mais crítico do produto.

## Overview
Do atendimento ao prontuário: **consentimento → escolha de captura → gravação → processamento → revisão/edição → aprovação (entry imutável) → documentos → compartilhar com o paciente**. O médico é o autor; a IA rascunha. **O áudio nunca é armazenado.** Entrada: Agenda ("Iniciar consulta") ou "Nova consulta" avulsa (seleciona paciente). Mobile é dispositivo de 1ª classe (gravação pelo celular).

## Máquina de estados (draft)
`NEW → CONSENTED → CAPTURING → PROCESSING → READY → IN_REVIEW → APPROVED` (+ `FAILED`, `DISCARDED`). Cada transição → `AuditLog`. `APPROVED` cria `ProntuarioEntry` imutável e trava o draft.

## Telas / passos

### 1. Consentimento (gate)
Card: paciente + "Antes de começar" + texto (a conversa será transcrita para o prontuário; o áudio não é guardado). Controle de consentimento **explícito** (checkbox) → registra `Consent` (purpose, method=`verbal_registrado`, timestamp, no aparelho que grava). Sem consentimento, gravação bloqueada. → `CONSENTED`.

### 2. Escolha de captura ("Como registrar?")
Três opções com **instruções claras (o quê/como/por quê)**:
- **Pelo celular (recomendado):**
  - *Desktop:* mostra **QR** que abre a MESMA consulta no celular (via sessão + token de pareamento). Instruções numeradas + "por quê" + status "aguardando o celular…" + alternativa "enviar link por WhatsApp/e-mail". O celular precisa estar logado (se não, login e volta pra consulta). Quando o celular grava e o rascunho fica pronto, **o desktop recebe automaticamente** (realtime).
  - *Mobile:* abre direto no botão Gravar.
- **Pelo computador:** usa microfone do PC. Instruções: permitir microfone no navegador, posicionar, testar nível de áudio. Só habilita ao detectar permissão/entrada.
- **Manual:** sem áudio — abre a tela de revisão com os campos vazios pra digitar (a IA ajuda a organizar depois, opcional). Pula direto pro passo 5.

### 3. Gravando (híbrida — "modo foco")
Tela calma (superfície escura mesmo no tema claro): status "Gravando" (não só cor — texto + ícone), paciente, **timer grande** (tabular), **onda sonora** animada, **Pausar / Encerrar**. **Transcrição ao vivo recolhida por padrão** — botão "Ver transcrição" expande pra espiar (`aria-live` educado). Microcopy: "olhe para o paciente — a Zyma cuida do registro". Encerrar → upload do áudio (chunks presigned S3 temp) + `PROCESSING`.

### 4. Processando
Grafismo da enzima (catálise) + "Gerando o rascunho…" + passos (Transcrevendo → Estruturando) + aviso "o áudio está sendo descartado". Quando pronto → `READY` e navega pra revisão (no desktop, chega via realtime se veio do celular).

### 5. Revisão / aprovação
- Header: paciente + consulta + badge "Rascunho pronto"; aviso "A Zyma rascunhou. **Você é o autor** — revise, edite e assine."
- **Seletor de modelo** (o médico escolhe): "Modelo: SOAP adaptado ▾" (SOAP adaptado / SOAP clássico / modelos da clínica) + "Gerenciar modelos" (config). A IA estrutura conforme o modelo.
- **Campos editáveis** conforme o modelo (ex.: Queixa, HDA, Exame, Hipótese, Conduta). Edição do humano marca "editado" (trilha de auditoria).
- Lateral: **Transcrição** (recolhível) + **Documentos** (Gerar receita / atestado / pedido de exame — CFM 2.381/2024) + **Compartilhar com o paciente**.
- Barra: **Descartar** · **Salvar rascunho** · **Aprovar e assinar** (primário). "Aprovar e assinar" = **autoria/aprovação do médico** (ICP-Brasil = roadmap); pede confirmação → cria `ProntuarioEntry` imutável (snapshot + hash) → `APPROVED`.

### 6. Prontuário aprovado (read-only) + documentos
Entry imutável exibido; documentos gerados (PDF via S3 signed URL). Ações: baixar, compartilhar.

### 7. Compartilhar com o paciente (MVP — ver `analise-compartilhamento-paciente.md`)
Dialog "Compartilhar com o paciente": **escopo** (documentos / +orientações / prontuário — médico escolhe, art. 70 permite restringir), **método de envio** (WhatsApp/e-mail/SMS), **validade** (7–30 dias), **2º fator** (OTP recomendado, ou data de nascimento). Gera link `/(public)/p/[token]` (fora do app-auth): token 128-bit (hash no banco), valida 2º fator, página **read-only** com o escopo, PDFs por signed URL curta, **cada acesso logado**, **revogável**, `noindex`, rate-limit. Sem PHI na URL.

## Estados de erro
- ASR/LLM falhou → `FAILED` com mensagem + **Tentar novamente** (reprocessa; áudio já descartado → se não houver áudio, oferecer manual).
- Sem áudio / permissão negada (PC) → instrução clara + fallback celular/manual.
- Pareamento expirou (QR) → regenerar.
- LLM sem crédito → erro amigável, salvar transcrição pra reprocessar (se política permitir) ou manual.

## Pipeline técnico (arquitetura §5)
Consent → captura no aparelho → `MediaRecorder` → chunks **PUT presigned** no bucket S3 **temporário** (SSE-KMS) → cria `ProntuarioDraft(PROCESSING)` + **enfileira QStash** `{draftId, audioKey, templateId}` → **worker** (`/api/worker/scribe`, valida assinatura QStash): `ASRPort.transcribe(pt-BR)` → `LLMPort.structureNote({transcript, template})` (saída **validada por Zod**) → update draft `READY` → **`StoragePort.delete(audioKey)`** → `AuditLog` → **notifica realtime** (SSE/poll) o(s) dispositivo(s) da sessão. Ports: `StoragePort, QueuePort, ASRPort(Deepgram), LLMPort(Claude)`.

## Pareamento desktop↔celular (realtime)
`ConsultationSession { id, tenantId, appointmentId?, patientId, professionalId, state, pairingToken(hash), pairingExpiresAt, draftId? }`. Desktop cria sessão + token → QR encoda `/(app)/consulta/[sessionId]?t=token`. Celular (logado; senão login e volta) valida token/uso único, entra na sessão, grava. Rascunho pronto → desktop recebe via **SSE** (`/api/consulta/[id]/stream`) ou polling. Token expira/uso único.

## Componentes (shadcn + custom)
Consent card · Method selector · **QR** (lib `qrcode`) · Recording UI (waveform, timer, controls, peek — mobile-first) · Processing (molecular) · Review editor (template selector, campos editáveis, transcript, documentos) · Approve confirm (`alert-dialog`) · Document generator (preview → PDF) · Share dialog · Patient public page.

## Schema (adições)
- `ConsultationSession` (pareamento/realtime) — tenant, RLS.
- `ProntuarioDraft` (já; garantir `templateId`, `structured Json`, `state` enum acima).
- `ProntuarioTemplate { id, tenantId, name, fields Json[], isDefault }` + seed (SOAP adaptado, SOAP clássico) por clínica.
- `Document` (já; receita/atestado/pedido).
- `PatientShareLink { id, tenantId, patientId, consultationId?, scope, tokenHash, secondFactorType, secondFactorHash, expiresAt, revokedAt, createdBy }` + `ShareAccessLog { id, shareLinkId, at, ip?, success }`.
- `Consent` (já). Todos tenant-scoped + RLS; `ProntuarioEntry` append-only.

## Responsivo
- **Mobile é primário na gravação:** controles grandes, timer legível, uma mão. Consentimento e gravação otimizados pra celular.
- Revisão: desktop 2 colunas (campos + lateral); mobile 1 coluna (campos, transcript/documentos/compartilhar em acordeões).
- Página pública do paciente: mobile-first, simples, legível.

## Acessibilidade
- Estado de gravação por **texto+ícone** (não só cor); timer como texto; controles ≥44px; **transcrição ao vivo em `aria-live="polite"`**; Encerrar acessível por teclado; foco visível.
- Aprovar/assinar em `alert-dialog` com foco preso, `Esc`, foco de volta.
- Campos da revisão = form acessível (labels, `aria-describedby`). Toda heading/botão com **cor explícita via token** (não herdar do host). Contraste AA nos 2 temas. `prefers-reduced-motion` desliga onda/molécula.
- Página pública: `<h1>`, contraste, teclado, sem depender de cor.

## RBAC & LGPD
- **Médico:** grava, revisa, aprova, emite documentos, compartilha. **Secretária:** não grava/aprova. Checagem no server.
- Áudio efêmero (apagado pós-ASR); consentimento registrado; auditoria em toda transição, emissão e acesso de compartilhamento; criptografia S3 SSE-KMS; sem PHI em URLs; transferência internacional (Claude) já coberta por consentimento/DPA (doc de stack).
