# Zyma — Plano de arquitetura de implementação do MVP

> Base: a **fundação já existe** (monorepo, Neon/Prisma, Better Auth, RLS inicial). Este plano cobre **como implementar todas as features Must do MVP** sobre ela, respeitando as decisões de stack. Cada seção é escrita para depois virar prompt(s) para o Claude Code.

## 0. Escopo

**Must (este plano):** scribe ambiental (voz→rascunho) · pacientes + agenda · revisão/edição do rascunho (máquina de estados → prontuário imutável) · geração de documentos (receita/atestado em PDF) · billing recorrente (Stripe) · multi-tenant + RLS + LGPD mínima (consentimento, auditoria).

**Fora do MVP (não implementar):** ICP-Brasil, TISS/TUSS, estoque, pagamento do paciente, WhatsApp, templates por especialidade, dashboard, financeiro. Deixar os **ports** prontos onde fizer sentido (assinatura, mensageria) mas sem adapter.

---

## 1. Visão de arquitetura

```
Browser (PWA, Next App Router)
  │  Server Actions / Route Handlers (fronteira fina, só orquestra + Zod)
  ▼
packages/core  ── use-cases/serviços agnósticos (regra de negócio)
  │   depende de INTERFACES (ports), nunca de fornecedores diretos
  ▼
adapters ──► Prisma/Neon (RLS)  · Deepgram (ASRPort) · Claude (LLMPort)
             · S3+KMS (StoragePort) · QStash (QueuePort) · Stripe (PaymentPort)
```

Regras não-negociáveis:
- **Lógica em `packages/core`**, fora do Next (mobile Expo futuro reaproveita).
- **Fornecedores atrás de ports** (`ASRPort`, `LLMPort`, `StoragePort`, `QueuePort`, `PaymentPort`). Zod nas fronteiras.
- **Async pesado via QStash** (scribe roda em worker, não na request).
- **Multi-tenant por RLS** no Postgres: o banco impede vazamento entre clínicas mesmo com bug no código.

---

## 2. Monorepo e onde mora cada coisa

```
apps/
  web/                 Next.js (App Router, PWA). UI + Server Actions + Route Handlers (worker QStash, webhooks Stripe).
packages/
  contracts/           Tipos + schemas Zod compartilhados + INTERFACES dos ports. Zero dependência de infra.
  core/                Use-cases (createDraftFromAudio, structureDraft, approveDraft, issueDocument, ...). Recebe ports por injeção.
  db/                  Prisma schema, client, migrations, políticas RLS, helper de tenant.
  ui/                  Componentes shadcn compartilhados.
  adapters/            (ou dentro de core/infra) implementações: DeepgramASR, ClaudeLLM, S3Storage, QStashQueue, StripePayment.
```

- `core` importa **apenas** `contracts` (interfaces) — nunca `adapters`. A composição (injeção do adapter concreto) acontece em `apps/web` (composition root) ou num `packages/core/src/factory`.
- Tudo com TS strict; Vitest em `core`.

---

## 3. Modelo de dados (Prisma) + RLS

Entidades (todas com `tenantId` + RLS). Sketch:

```prisma
model Clinic {          // = tenant, = organization do Better Auth
  id        String   @id @default(uuid())
  name      String
  users     User[]
  createdAt DateTime @default(now())
}

model User {
  id        String   @id @default(uuid())
  tenantId  String
  email     String   @unique
  name      String
  role      Role                       // MEDICO | SECRETARIA | ADMIN
  clinic    Clinic   @relation(fields: [tenantId], references: [id])
  @@index([tenantId])
}

model Patient {
  id        String   @id @default(uuid())
  tenantId  String
  name      String
  birthDate DateTime?
  phone     String?
  cpf       String?
  createdAt DateTime @default(now())
  @@index([tenantId])
}

model Appointment {
  id             String   @id @default(uuid())
  tenantId       String
  patientId      String
  professionalId String                 // User (médico)
  scheduledAt    DateTime
  status         ApptStatus             // SCHEDULED | DONE | CANCELED
  @@index([tenantId, scheduledAt])
}

model Consent {
  id            String   @id @default(uuid())
  tenantId      String
  patientId     String
  appointmentId String?
  purpose       String                  // "captacao_audio_documentacao"
  grantedAt     DateTime @default(now())
  method        String                  // verbal_registrado | assinado
}

model ProntuarioDraft {              // MUTÁVEL — máquina de estados
  id            String   @id @default(uuid())
  tenantId      String
  appointmentId String
  patientId     String
  authorId      String                  // médico responsável
  state         DraftState              // ver §4
  audioKey      String?                 // ref S3, EFÊMERO (apagado após ASR)
  transcript    String?
  structured    Json?                   // rascunho estruturado (SOAP/campos)
  error         String?
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  @@index([tenantId, state])
}

model ProntuarioEntry {             // IMUTÁVEL — gerado na aprovação
  id            String   @id @default(uuid())
  tenantId      String
  patientId     String
  appointmentId String
  authorId      String
  content       Json                    // snapshot aprovado
  contentHash   String                  // integridade
  signedAt      DateTime @default(now())
  // sem updatedAt: nunca é atualizado (append-only)
}

model Document {                     // receita / atestado
  id            String   @id @default(uuid())
  tenantId      String
  patientId     String
  appointmentId String?
  type          DocType                 // RECEITA | ATESTADO
  content       Json
  pdfKey        String?                 // S3
  createdAt     DateTime @default(now())
}

model AuditLog {
  id        String   @id @default(uuid())
  tenantId  String
  actorId   String?
  action    String                      // "draft.approved", "patient.created"...
  entity    String
  entityId  String
  meta      Json?
  at        DateTime @default(now())
  @@index([tenantId, at])
}

model Subscription {
  id               String @id @default(uuid())
  tenantId         String @unique
  stripeCustomerId String
  stripeSubId      String?
  status           SubStatus            // TRIALING | ACTIVE | PAST_DUE | CANCELED
  plan             String
  currentPeriodEnd DateTime?
}
```

**RLS (padrão para toda tabela com `tenantId`):**

```sql
ALTER TABLE "Patient" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Patient"
  USING ("tenantId" = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true)::uuid);
```

- App conecta com um **role sem BYPASSRLS**.
- Antes de cada query, setar o tenant na transação: `SET LOCAL app.tenant_id = '<clinicId>'`. Encapsular num **Prisma `$extends` / middleware** que abre transação e injeta o `tenantId` da sessão (Better Auth) — nenhuma query sai sem tenant. `ProntuarioEntry` sem policy de UPDATE/DELETE (append-only; revogar esses grants).

---

## 4. Máquina de estados do prontuário

```
CAPTURING ─► PROCESSING ─► READY ─► IN_REVIEW ─► APPROVED
                 │                        │
                 └─► FAILED               └─► (cria ProntuarioEntry imutável)
```

- `CAPTURING`: gravando no browser (draft criado ao finalizar upload).
- `PROCESSING`: job na fila (ASR + LLM).
- `READY`: rascunho estruturado pronto; áudio já apagado.
- `IN_REVIEW` / edição pelo médico.
- `APPROVED`: transação que **cria `ProntuarioEntry`** (snapshot + hash) e trava o draft. `FAILED` com `error` e retry.
- **Cada transição grava `AuditLog`.** Implementar as transições como funções puras em `core` (validam o estado de origem).

---

## 5. Pipeline do scribe (coração do produto)

1. **Consentimento**: front exige `Consent` do paciente antes de habilitar a gravação (gate). Registra `Consent`.
2. **Captura**: `MediaRecorder` grava; chunks vão por **PUT presigned** para o bucket S3 **temporário** (SSE-KMS). Ao parar: cria `ProntuarioDraft(state=PROCESSING)` e **enfileira** no QStash `{ draftId, audioKey }`.
3. **Worker** (`apps/web/app/api/worker/scribe/route.ts`, valida assinatura QStash):
   - carrega draft → `StoragePort.getSignedUrl(audioKey)`
   - `ASRPort.transcribe({ url, lang: 'pt-BR' })` → transcript
   - `LLMPort.structure({ transcript, schema })` → JSON validado por **Zod** (campos SOAP/queixa/história/conduta)
   - `update draft(state=READY, transcript, structured)` → **`StoragePort.delete(audioKey)`** (áudio nunca persiste) → `AuditLog`
   - em erro: `state=FAILED`, QStash re-tenta.
4. **Revisão**: front mostra o rascunho (polling ou revalidate); médico edita → **aprova** → cria `ProntuarioEntry`.

Ports envolvidos: `StoragePort`, `QueuePort`, `ASRPort`, `LLMPort`.

---

## 6. Ports & adapters (contratos)

```ts
// packages/contracts/ports.ts
export interface ASRPort {
  transcribe(input: { url: string; lang: 'pt-BR' }): Promise<{ text: string; segments?: Segment[] }>;
}
export interface LLMPort {
  structureNote(input: { transcript: string }): Promise<StructuredNote>; // saída validada por Zod
}
export interface StoragePort {
  presignUpload(key: string): Promise<{ url: string }>;
  getSignedUrl(key: string): Promise<string>;
  putDocument(key: string, pdf: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
}
export interface QueuePort { enqueue(topic: string, payload: unknown): Promise<void>; }
export interface PaymentPort {
  createCheckout(input: { tenantId: string; priceId: string }): Promise<{ url: string }>;
  parseWebhook(req: Request): Promise<PaymentEvent>;
}
// pós-MVP (só interface): MessagingPort
// ⚠️ O `SignaturePort` DEIXOU de ser "só interface" em 24/08/2026 — ver abaixo.
```

Adapters MVP: `DeepgramASR`, `ClaudeLLM` (Anthropic direto + consentimento/DPA), `S3Storage`, `QStashQueue`, `StripePayment`.

**Assinatura ICP-Brasil (sprint 1 da `SPEC-ICP-CERTILLION`, 24/08/2026).** O
`SignaturePort` saiu do "só interface": tem dois adapters vivos —
`MockSignatureAdapter` (dev, com tarja "SEM VALIDADE JURÍDICA") e
`CertillionSignatureAdapter` (produção). ⛔ O `BrySignatureAdapter` foi
**removido** (**D50**).

🔴 **A forma do port não é convencional, e é de propósito**: os três passos de
assinatura — `uploadDocument`, `requestSignature`, `downloadDocument` — são
métodos **independentes e públicos**. **Não existe, e não pode existir, um
`assinar()` que os encadeie**: o passo do meio é o que cobra, e um método único
faria a retentativa de um download falho refazer a assinatura já paga (regra
**R2** do fornecedor). Quem orquestra são as *actions*, com idempotência
ancorada no SHA-256 do conteúdo (**D52**) — que é a feature 4.2 e **ainda não
existe**; até lá, `apps/web/lib/signature.ts` tem essa dívida declarada, com um
teste que a documenta.

---

## 7. Documentos (receita / atestado → PDF)

- `core/issueDocument({ type, appointmentId, content })` valida com Zod e monta o `Document`.
- Render de PDF com **@react-pdf/renderer** ou **pdf-lib** (template A4 com cabeçalho do médico/clínica). Gera buffer → `StoragePort.putDocument` (S3) → salva `pdfKey`.
- Download via signed URL. `AuditLog` em cada emissão. (Assinatura ICP-Brasil é pós-MVP; por ora o médico assina por fora se precisar.)

---

## 8. Pacientes & agenda

- CRUD de `Patient` (Server Actions + Zod), busca por nome/CPF.
- `Appointment`: criar/reagendar/cancelar; visão de agenda (dia/semana) por profissional. Da agenda, inicia-se a consulta → cria o draft do scribe.
- Tudo escopado por RLS; RBAC define quem cria/edita (secretária agenda, médico documenta).

---

## 9. Auth & RBAC

- **Better Auth** já configurado; `organization` = `Clinic` = `tenantId`.
- Roles: `MEDICO`, `SECRETARIA`, `ADMIN`. Matriz de permissão por recurso (ex.: só `MEDICO` aprova prontuário e emite receita; `SECRETARIA` gerencia agenda/pacientes; `ADMIN` billing/usuários).
- Guarda a checagem de papel em `core` (não só na UI). O `tenantId` da sessão alimenta o `SET LOCAL app.tenant_id`.

---

## 10. Billing (Stripe)

- Produto/price recorrente (por médico/mês; decidir per-seat vs por-clínica — hipótese ~R$400/mês).
- `PaymentPort.createCheckout` → Stripe Checkout; `stripeCustomerId` por `Clinic`.
- **Webhook** (`/api/webhooks/stripe`, verifica assinatura) → atualiza `Subscription.status`. 
- **Gating**: middleware/guard que bloqueia o app (exceto billing) se `status ∉ {TRIALING, ACTIVE}`. Trial opcional.
- Idempotência nos webhooks (registrar `event.id` processado).

---

## 11. LGPD & compliance (mínimo do MVP)

- **Consentimento** registrado (`Consent`) antes da captura; texto validado pelo Dudu/advogado.
- **Áudio efêmero**: apagado do S3 logo após o ASR; nunca vira registro permanente. Prontuário/documentos ficam anos (retenção legal).
- **AuditLog** em toda mutação e transição de estado (quem, o quê, quando).
- **Criptografia**: S3 SSE-KMS; segredos em env (Vercel).
- **DPA + transferência internacional** (Claude fora de SP) amparada por consentimento (registrado no doc de stack).
- Base para DSR (exportar/excluir dados do paciente) — pelo menos export por `patientId`.

---

## 12. Validação, testes e observabilidade

- **Zod** em toda fronteira (Server Actions, worker, webhook, saída do LLM).
- **Vitest**: unit nos use-cases de `core` (máquina de estados, structure, approve); testes de **RLS** (garantir que query sem tenant não vê nada / não vaza entre clínicas); teste do webhook Stripe (idempotência).
- **E2E** do fluxo crítico: cadastra paciente → consulta → grava → rascunho → aprova → prontuário.
- **Observabilidade**: Pino/Axiom (logs), Sentry (erros), `AuditLog` (compliance).

---

## 13. Sequência (mapeada ao seu roadmap)

- **Sprint 0.5 — spike (já/agora):** travar **Deepgram** e provar áudio→Claude→rascunho estruturado num script jogável fora. Valida qualidade do PT-BR clínico (maior risco). Saída: `ASRPort`+`LLMPort` esboçados.
- **Sprint 1 — Fundação + scribe (fundação ok):** schema multi-tenant + RLS + Better Auth (feito/ajustar) · worker QStash do scribe. **M1: áudio→rascunho salvo, isolado por tenant.**
- **Sprint 2 — Telas:** UI de gravação + revisão · CRUD pacientes + agenda · login self-service · geração de PDF (receita/atestado). **M2: fluxo cadastra→grava→vê rascunho→emite documento.**
- **Sprint 3 — Monetização:** Stripe recorrente + gating · onboarding self-service · LGPD mínima (consentimento + auditoria). **M3: funil paga sozinho, tecnicamente lançável.**
- **Sprint 4 — Buffer + go-live:** sem feature nova; bugs, observabilidade, soft launch com 2-3 design partners. **M4: GO-LIVE.**

Divisão típica: **Yan** — schema/RLS, auth, ports, infra, Stripe/webhook, PDF. **JV** — worker do scribe, UI gravação/revisão, CRUD pacientes/agenda, integrações. Pareamento só em arquitetura crítica (RLS, máquina de estados).

---

## 14. Riscos & mitigações

1. **Qualidade da transcrição PT-BR** (jargão, medicamentos) → spike S0.5 dedicado; prompt de estruturação robusto; revisão humana sempre presente.
2. **RLS incorreto vazando dados** → testes automatizados de isolamento; role sem BYPASSRLS; middleware que injeta tenant obrigatoriamente.
3. **Webhooks Stripe** consumindo tempo → sprint dedicada + idempotência.
4. **Áudio persistindo por bug** → apagar no worker + job de varredura que remove órfãos no bucket temporário.

---

## 15. Definition of Done do MVP

- [ ] Fluxo completo: consentimento → gravar → ASR → rascunho estruturado → revisar/editar → aprovar → `ProntuarioEntry` imutável.
- [ ] Receita e atestado em PDF a partir da consulta.
- [ ] Pacientes + agenda funcionando, escopados por RLS.
- [ ] Login self-service (Better Auth) + RBAC aplicado no `core`.
- [ ] Assinatura Stripe recorrente + gating por status.
- [ ] Áudio apagado após ASR; `AuditLog` em toda transição; consentimento registrado.
- [ ] Testes: unit de `core`, isolamento RLS, idempotência de webhook, e2e do fluxo crítico.
- [ ] Observabilidade (Sentry + logs) ligada; deploy na Vercel (gru1).

---

## 16. Próximo passo

Transformar cada bloco (schema+RLS · pipeline do scribe · telas · billing · compliance) em **prompts sequenciais para o Claude Code**, um por vez, com critérios de aceite e testes — na ordem das sprints acima.
