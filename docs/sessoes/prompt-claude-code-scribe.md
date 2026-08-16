# Prompt Claude Code — Consulta / Scribe (o coração)

> Rode na raiz do repo `medicine`. Fontes: `docs/handoff-scribe.md` (spec), `docs/arquitetura-mvp.md` (pipeline/ports/estados), `docs/design-system-app.md` (tokens), `docs/analise-compartilhamento-paciente.md` (compartilhar). Implemente **fiel ao handoff-scribe.md**. É o fluxo mais crítico — capriche em estados de erro, a11y e segurança.

## Objetivo
Fluxo completo: consentimento → escolha de captura (celular/QR, PC, manual) → gravação híbrida → processamento (QStash→Deepgram→Claude) → revisão com **modelos configuráveis** → aprovação → `ProntuarioEntry` imutável → documentos (receita/atestado/pedido) → **compartilhar com o paciente** (link seguro). Áudio **nunca** armazenado. Mobile-first na gravação. Temas claro/escuro, a11y AA.

## Definition of Done
- [ ] `pnpm build`/lint/check-types limpos; sem hydration warning.
- [ ] Máquina de estados do draft implementada (`NEW→CONSENTED→CAPTURING→PROCESSING→READY→IN_REVIEW→APPROVED` + FAILED/DISCARDED), cada transição no `AuditLog`.
- [ ] Consentimento registra `Consent` e é **gate** da gravação.
- [ ] 3 métodos de captura com instruções claras; **QR pareia desktop↔celular** (sessão + token uso único/expira) e o rascunho volta ao desktop por **realtime** (SSE ou polling).
- [ ] Gravação híbrida (mobile-first): timer, onda, pausar/encerrar, transcrição recolhida (peek) com `aria-live`.
- [ ] Pipeline: chunks presigned S3 temp → QStash → worker (verifica assinatura) → Deepgram → Claude (saída **Zod-validada** no modelo escolhido) → draft READY → **áudio deletado** → realtime.
- [ ] Revisão: **seletor de modelo** (SOAP adaptado/clássico/…); campos editáveis com marca "editado"; transcript; documentos; **Aprovar e assinar** (alert-dialog) → `ProntuarioEntry` imutável (hash).
- [ ] Documentos: receita/atestado/pedido em PDF (S3 signed URL).
- [ ] **Compartilhar com o paciente:** rota pública `/(public)/p/[token]`, token 128-bit (hash), **2º fator**, escopo escolhido pelo médico, expiração, revogação, **cada acesso logado**, `noindex`, rate-limit, PDFs por signed URL, sem PHI na URL.
- [ ] Temas claro/escuro sem texto invisível (cor explícita via token). 4 breakpoints. Estados de erro (ASR/LLM falhou, sem áudio, pareamento expirado).
- [ ] A11y do handoff §Acessibilidade.

## Passo 0 — Libs & base
- `qrcode` (QR). Realtime: SSE via Route Handler (`ReadableStream`) ou polling — sua escolha (SSE preferido). `MediaRecorder` nativo (client). Deepgram/Anthropic via os adapters existentes em `@repo/core` (ports). shadcn: `alert-dialog dialog select textarea tabs tooltip` (se faltar). Reusar tokens/botão tonal.

## Passo 1 — Schema (Prisma)
`ConsultationSession`, `ProntuarioTemplate` (+seed SOAP adaptado/clássico por clínica), garantir `ProntuarioDraft` (templateId, structured, state enum), `PatientShareLink` + `ShareAccessLog`. Migration + `db push` no Neon + **RLS** nos novos modelos (`ProntuarioEntry` append-only; `PatientShareLink` sem leitura pública direta — acesso só pela rota validada).

## Passo 2 — Consentimento + escolha de captura
- Tela de consentimento (grava `Consent`, gate). Tela "Como registrar?" (3 opções + instruções). QR (desktop) com `qrcode` apontando pra `/(app)/consulta/[sessionId]?t=token`; status "aguardando" via SSE. PC: pedir permissão do microfone + testar nível. Manual: vai pro Passo 4 com campos vazios.

## Passo 3 — Gravação + pipeline
- UI de gravação (client, mobile-first): `MediaRecorder`, timer, onda (Web Audio analyser), pausar/encerrar, peek de transcrição (parcial se o ASR suportar streaming; senão só depois). Encerrar: upload presigned → `createDraft(PROCESSING)` → enqueue QStash.
- Worker `/api/worker/scribe`: valida assinatura QStash → `ASRPort` → `LLMPort.structureNote({transcript, template})` (Zod) → draft READY → `StoragePort.delete(audioKey)` → AuditLog → notifica sessão (SSE).

## Passo 4 — Revisão + aprovação + documentos
- Editor com seletor de modelo (campos vêm do `ProntuarioTemplate`), edição com flag "editado", transcript recolhível. `approveDraft` (server, RBAC médico) em transação: cria `ProntuarioEntry` (snapshot+hash), trava draft, AuditLog. Geração de documentos (server → PDF `@react-pdf/renderer` ou `pdf-lib` → S3) — reusar do dashboard se já existir.

## Passo 5 — Compartilhar com o paciente
- Dialog: escopo/validade/2º fator/envio. `createShareLink` (token 128-bit, guarda hash + hash do 2º fator, expiresAt, scope, createdBy, AuditLog). Rota pública `/(public)/p/[token]/route|page`: rate-limit, pede 2º fator, valida, registra `ShareAccessLog`, serve o escopo (PDFs signed URL). `revokeShareLink`. `noindex`.

## Passo 6 — Estados, a11y, verificação
- Erros (ASR/LLM/áudio/pareamento) com retry/fallback. A11y do handoff. Motion com `prefers-reduced-motion`.
- `pnpm build`; testar nos 2 temas e 4 breakpoints; **testar ponta a ponta**: consentimento → QR (abrir no celular logado) → gravar → worker gera rascunho → aparece no desktop → editar → aprovar → entry imutável no banco → gerar receita PDF → criar link de compartilhamento → abrir a rota pública com 2º fator e ver só o escopo → revogar e confirmar bloqueio. Conferir que o **áudio foi deletado** do S3. RBAC (secretária não grava/aprova). Reportar decisões e qualquer divergência de ports/Better Auth.

## Estrutura sugerida
```
apps/web/app/(app)/consulta/nova/page.tsx            consentimento + método
apps/web/app/(app)/consulta/[sessionId]/page.tsx     gravação (desktop/celular)
apps/web/app/(app)/consulta/[sessionId]/revisao/page.tsx  revisão/aprovação
apps/web/app/(public)/p/[token]/page.tsx             página do paciente
apps/web/app/api/worker/scribe/route.ts              worker QStash
apps/web/app/api/consulta/[id]/stream/route.ts       SSE realtime
apps/web/app/api/share/...                            criar/validar/revogar
packages/db (ConsultationSession, ProntuarioTemplate, PatientShareLink, ShareAccessLog + migrations + RLS)
packages/contracts (schemas: consent, structuredNote, template, share)
packages/core (use-cases: startSession, structureDraft, approveDraft, issueDocument, createShareLink, resolveShareAccess; ports)
```

Comece pelo schema, mostre um plano curto, implemente consentimento/captura → gravação/pipeline → revisão/aprovação → documentos → compartilhar, e rode a verificação ponta a ponta. Pergunte se algum port/RBAC/config divergir do repo.
