# HANDOFF — Scribe do JV → app real do Yan

> **De:** JV · **Para:** Yan · **Data:** 13/07/2026 · **Branch:** `feature/scribe-migration` (base `960c149`)
>
> Este arquivo é **auto-contido**: tudo que você precisa para integrar o scribe no seu app está aqui + na branch. Não referencia docs da máquina do JV. No fim tem um **prompt pronto** para colar no seu Claude Code e executar a integração de uma vez.

---

## 0. TL;DR — o que aconteceu e o que é isto

- O JV construiu o **pipeline completo do scribe** (P1–P5) em cima do scaffold `960c149` — o único commit que existe no GitHub. Descobrimos em 13/07 que o **seu app real** (Pacientes/Agenda/Consultas/Documentos, design system) **nunca foi para o remoto**: existe só na sua máquina.
- Em vez de esperar push + reconciliar, **invertemos a direção**: esta branch empacota tudo de valor, e **você integra no seu app**. O que é engine (packages, worker, rotas, libs) entra praticamente direto; o que é tela você refaz no seu design system usando os specs da §5.
- **O seu app não tem o scribe** (áudio → Deepgram streaming → estruturação Claude → rascunho revisável). É isso que esta branch te dá: `git diff 960c149..feature/scribe-migration` = **38 arquivos de código + este documento** (~3.000 linhas, quase 100% aditivo — o scaffold quase não foi tocado).
- Tudo já roda contra o **mesmo Neon/schema/auth** que o seu app usa (RLS por `app.current_tenant`, organization = clínica = tenant). Nenhuma migration necessária.

## 1. Como pegar

```bash
git fetch origin
git checkout feature/scribe-migration          # inspecionar
git log --oneline 960c149..HEAD                # 17 commits, fases P1→P5
```

Fases (ranges **inclusivos** — o `^` importa, senão o 1º commit da fase fica de fora):

| Fase | Commits | Conteúdo |
| --- | --- | --- |
| P1 | `b745811` | Contrato do prontuário (13 campos) + prompts do scribe |
| P2 | `cf245ed` | `LLMPort` com modo Ditado tipado + adapters Gemini/stub |
| P3 | `b537a1b^..a80dfa8` | Worker QStash (`JobPayload`, `processJob`, rota `/api/scribe`) |
| P4 | `abbea03^..4d7986d` | UI do scribe (modo/gravação/revisão) + token Deepgram + 4 fixes de segurança |
| P5 | `6efa254` | `/privacidade` (placeholder D5) + audit `draft.edited` atômico |

## 2. Pré-flight OBRIGATÓRIO (antes de qualquer merge)

O seu app real não está no remoto — protegê-lo vem antes de tudo:

1. `git status` **limpo** na sua máquina: commite (ou stashe) TUDO do seu app antes de qualquer fetch/merge.
2. Crie um backup: `git branch backup-pre-scribe` — e, idealmente, **dê push do seu estado atual** para o origin (backup fora da máquina; pode ser branch privada `wip/app-yan`).
3. Integre numa **branch de integração** (ex.: `integracao-scribe`), nunca direto no `main`:
   ```bash
   git checkout -b integracao-scribe   # a partir do SEU estado atual
   git merge feature/scribe-migration  # 3-way: base comum é 960c149
   ```

## 3. Inventário — o que fazer com cada arquivo

### 3a. PORT-AS-IS (16 arquivos net-new — não existem no seu lado; o merge traz sem conflito)

| Arquivo | O que é |
| --- | --- |
| `packages/contracts/src/job.ts` | `JobPayloadSchema { draftId, tenantId, mode? }` da fila |
| `packages/core/src/adapters/prompt.ts` (+`prompt.test.ts`) | `SCRIBE_SYSTEM_PROMPT` (diálogo) + `SCRIBE_DICTATION_PROMPT` (narração) + `PRONTUARIO_FIELDS` (13 entradas tipadas contra o contrato) |
| `packages/core/src/adapters/gemini-llm.ts` (+test) | Adapter de teste/fallback (`LLM_ADAPTER=gemini`, round-robin de chaves; Claude segue produção) |
| `packages/core/src/adapters/stub-llm.ts` (+test) | Stub determinístico (13 campos) p/ teste offline |
| `packages/core/src/prontuario/process-job.ts` (+test, 12 casos) | Worker idempotente da estruturação (ver §6.3) |
| `apps/web/app/api/scribe/route.ts` | Receiver QStash (verify de assinatura + Zod na fronteira; ver §6.2) |
| `apps/web/app/api/deepgram/token/route.ts` | Token efêmero Deepgram (`grant({ ttl_seconds: 60 })`) — a key NUNCA sai do backend |
| `apps/web/lib/scribe.ts` | Composition root do worker: `getScribeLLM()`, `buildScribeDeps()`, `enqueueScribeJob()` (fila real por env; senão fallback in-process) |
| `apps/web/lib/capture-mode.ts` | Enum `CaptureMode` (AMBIENTE/DITADO/MANUAL) — fora do actions por regra do `"use server"` |
| `apps/web/lib/prontuario-form.ts` | Conversões puras contrato↔form (13 campos, 4 arrays um-item-por-linha; `ARRAY_FIELD_MAP` quebra compilação se o contrato divergir) |
| `apps/web/lib/legal.ts` | Fonte única de texto jurídico — **placeholder rotulado "PENDENTE — Dudu"** + `CONSENT_TERM_VERSION`. Quando o texto do Dudu chegar: trocar aqui + bump da versão |
| `apps/web/app/consultations/is-next-redirect.ts` | Util puro (detecta o digest `NEXT_REDIRECT` do Next 16 em try/catch) |

### 3b. MERGE-CUIDADOSO (11 arquivos do scaffold que editamos — você pode ter divergido)

| Arquivo | O que mudou (nosso lado) |
| --- | --- |
| `packages/contracts/src/prontuario.ts` | `StructuredProntuarioSchema`: +`evolucao`, +`resultados` (D1) → **13 campos**, todos opcionais, `.describe()` clínico em todos (o json-schema da tool deriva daqui) |
| `packages/contracts/src/ports.ts` | `LLMStructureRequestSchema`: +`mode: z.enum(["AMBIENTE","DITADO"]).optional()` (D4, sua decisão de 13/07) |
| `packages/contracts/src/audit.ts` | `AuditActionSchema`: +`consultation.started`, `transcript.saved`, `draft.edited`, `prontuario.viewed` (e `consent.given` no lugar do `consent.granted` da fonte) |
| `packages/contracts/src/index.ts` | export do `job.ts` |
| `packages/core/src/ports/llm.ts` | doc do `mode` no request (assinatura request-object mantida) |
| `packages/core/src/adapters/anthropic-llm.ts` | system prompt composto do `prompt.ts` compartilhado (por request, via `scribeSystemPromptFromMode(mode)`); sem modo = byte-idêntico ao seu original |
| `packages/core/src/adapters/index.ts` + `core/src/index.ts` | exports novos |
| `packages/core/src/prontuario/service.ts` | `structureDraft(draftId, { mode? })` repassa o modo ao LLMPort |
| `apps/web/package.json` | +deps: `@deepgram/sdk@^5.4.0`, `@upstash/qstash@^2.11.1` |
| `turbo.json` | +`WORKER_URL`, `LLM_ADAPTER`, `GEMINI_API_KEYS` no `globalPassThroughEnv` |

**Regra de conflito:** o seu lado ganha na FORMA; o nosso ganha no CONTEÚDO NOVO (campos/enum/exports). Ex.: se você renomeou algo no `service.ts`, mantenha seu rename e reaplique o repasse do `mode`.

### 3c. REGENERAR (nunca resolver na mão)

- `pnpm-lock.yaml` — em conflito: resolva só o `apps/web/package.json`, aceite qualquer lado do lockfile e rode `pnpm install` (sem `--frozen-lockfile`) para regenerar; commite o regenerado.

### 3d. RE-SKIN (10 arquivos de tela — aproveite a LÓGICA, refaça o markup no seu design system)

Tudo sob `apps/web/app/`: `consultations/new/page.tsx` · `consultations/new/mode-selector.tsx` · `consultations/[draftId]/record/page.tsx` · `consultations/[draftId]/record/recorder.tsx` · `consultations/[draftId]/review/page.tsx` · `consultations/[draftId]/review/review-form.tsx` · `consultations/[draftId]/review/processing-poller.tsx` · `consultations/actions.ts` (server actions — a lógica migra ~intacta; só os textos/redirects se adaptam às suas rotas) · `privacidade/page.tsx`. Specs na **§5**.

### 3e. DROP (não porte)

- `apps/web/app/consultations/consultations.module.css` — estilo do scaffold; refaça no seu DS.
- (Onboarding de dashboard do P5 foi **revertido** antes do push — seu app já tem dashboard/Pacientes; não vem na branch.)

## 4. Mapa do contrato — `StructuredProntuario` (13 campos, decisões D1–D3 suas de 13/07)

`queixaPrincipal` · `historiaDoencaAtual` · `antecedentes` · `medicacoesEmUso[]` · `alergias[]` · `sinaisVitais` · `exameFisico` · `hipotesesDiagnosticas[]` · `conduta` · `prescricoes[]` · `evolucao` (D1, só em retorno) · `resultados` (D1) · `observacoes` — **todos opcionais** (`structured`/`content` são `Json` → zero migration; registros antigos de 5/10 campos continuam parseando). **4 arrays** (`medicacoesEmUso`, `alergias`, `hipotesesDiagnosticas`, `prescricoes`) — na UI, textarea um-item-por-linha. Regras clínicas por campo vivem no `.describe()` do Zod (o json-schema da tool auto-deriva); regras globais vivem nos prompts (`prompt.ts`): só o que foi dito / nunca inventar / campo ausente = vazio / IA auxilia, médico aprova (CFM 2.454/2026).

## 5. Specs de comportamento das telas (para o re-skin)

O que cada tela FAZ (o markup é seu):

1. **Nova consulta / seleção de modo** (`new/page.tsx` + `mode-selector.tsx`): resolve paciente por `patientId` (walk-in) ou `appointmentId` (agenda); lê `Consent` do paciente; 3 cartões — **Ambiente** (bloqueado sem consentimento), **Ditado**, **Manual**. Sem consentimento: mostra o termo (`CONSENT_TERM_TEXT`), link `POLICY_URL` (/privacidade) e **checkbox obrigatório** antes do botão "Registrar consentimento" → `registerConsent` grava `Consent{termVersion}` + audit `consent.given` **na mesma transação**.
2. **`startConsultation`** (action): valida modo; walk-in confirma que o paciente **existe NESTE tenant** antes de criar Appointment (a FK não passa pelo RLS — sem esse check, um `patientId` forjado de outra clínica entraria); **gate de consentimento server-side ANTES do early-return de draft existente** (AMBIENTE sem `Consent` → erro `SEM_CONSENTIMENTO_AMBIENTE`, mesmo com draft já criado); MANUAL nasce `AGUARDANDO_REVISAO` com `structured: {}`; audit `consultation.started` na mesma tx; redirect → `/record?mode=X` ou `/review`.
3. **Gravação** (`record/page.tsx` + `recorder.tsx`): draft fora de `GRAVANDO` → redirect pro review; **re-checa consentimento p/ AMBIENTE** (defesa contra URL direta); modo vem da URL (`?mode=DITADO`; o schema não persiste captureMode — ver §7b). Recorder: pega token efêmero em `/api/deepgram/token`, abre WS Deepgram com subprotocolo **`['bearer', jwt]`**, MediaRecorder → chunks webm → transcript ao vivo (parciais + finais). **Guards que NÃO podem se perder no re-skin:** cleanup completo no unmount (mic + WS, inclusive socket em `CONNECTING` e race durante o prompt do `getUserMedia` — `mountedRef`), `ws.onclose` → estado de erro visível (não fica "Gravando" para sempre descartando áudio). Ao parar: `saveTranscriptAndStructure(draftId, transcript, mode)`.
4. **`saveTranscriptAndStructure`** (action): guard de estado — só `GRAVANDO` (normal) ou `TRANSCREVENDO` (retry de enqueue que falhou pós-commit); **replay nunca regride** `AGUARDANDO_REVISAO`/`APROVADO`. Grava transcript + `state=TRANSCREVENDO` + audit `transcript.saved` na mesma tx; **depois do commit**, `enqueueScribeJob({draftId, tenantId, mode})`.
5. **Revisão** (`review/page.tsx` + `review-form.tsx` + `processing-poller.tsx`): 4 estados — `GRAVANDO` → painel "gravação em andamento" (link de volta, **sem** poller); `TRANSCREVENDO/ESTRUTURANDO` → poller (refresh 2,5s, **teto de 40 tentativas** + botão manual; **sem audit aqui** — inundaria a trilha); `AGUARDANDO_REVISAO` → form editável (só campos preenchidos + "Adicionar campo" p/ os vazios) com **audit `prontuario.viewed` só quando conteúdo clínico é exibido**; `APROVADO` → a verdade é o `ProntuarioEntry` imutável (todos os campos, read-only). `saveDraftEdits` → update + audit `draft.edited` **mesma tx**; bloqueia `APROVADO`. `approveDraft` → `ProntuarioService.approveDraft` (valida transição, cria entry imutável, audita `draft.transitioned` + `entry.created`).
6. **/privacidade**: rota pública renderizando `POLICY_PLACEHOLDER` de `lib/legal.ts` com rótulo visível "PENDENTE — Dudu". O texto real é do Dudu (D5) — **nenhuma cláusula inventada**.

## 6. Conhecimento crítico (não descobrível lendo um arquivo só)

1. **RLS**: toda query de domínio via `withTenant(tenantId, fn)` (tx interativa) ou `forTenant(tenantId)` (por operação) — ambos setam `set_config('app.current_tenant', $1, true)` (transaction-local, seguro sob PgBouncer). Worker deriva o tenant **do payload** antes de qualquer query. SQL: `packages/db/prisma/sql/enable-rls.sql` + `provision-app-role.sql`.
2. **QStash — semântica de retry (não "corrija" isso):** o QStash retenta **QUALQUER não-2xx**. Erro terminal (payload inválido, `not_found`, `draft.invalid_transition`, `asr.failed`) responde **`489` + header `Upstash-NonRetryable-Error: true`** → vai pra DLQ. Trocar por 4xx/5xx comum = retry infinito de erro permanente. 401 de assinatura fica retentável **de propósito** (rotação de signing keys).
3. **`processJob` é idempotente por estado:** `AGUARDANDO_REVISAO`/`APROVADO` → skip (reentrega não duplica); `ESTRUTURANDO` → recovery **sem re-chamar o LLM** (invariante: `structureDraft` grava state+structured no MESMO update); `assertTransition` roda ANTES do service. O merge não pode quebrar esses guards — os 12 testes de `process-job.test.ts` cobrem.
4. **⚠️ RLS não vale com `neondb_owner`:** o `.env.local` dev conecta como dono do banco (**bypassa RLS** — os 4 testes `rls.isolation.test.ts` falham). Fix: apontar `DATABASE_URL` para a role **`zyma_app`** (sem BYPASSRLS; grants em `provision-app-role.sql`) e **rotacionar a credencial dev** (a URL apareceu em output de sessão do JV). Essa falha é **pré-existente** — não é regressão do merge.
5. **Deepgram:** key precisa de role **Member+** — sem isso o grant do token efêmero responde **403**. A key vive só no backend (`DEEPGRAM_API_KEY`); o browser recebe apenas o JWT de 60s.
6. **Envs (por NOME — valores nunca em arquivo commitado):** `DATABASE_URL`, `DIRECT_URL`, `BETTER_AUTH_SECRET`, `DEEPGRAM_API_KEY`, `ANTHROPIC_API_KEY`, `LLM_ADAPTER` (`anthropic`|`gemini`|`stub`), `GEMINI_API_KEYS`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `WORKER_URL`. Fila real liga sozinha quando `QSTASH_TOKEN`+`WORKER_URL` existirem; sem elas, `enqueueScribeJob` roda in-process (mesmo código).

## 7. Decisões pendentes que são SUAS

- **(a) 3 models extras do zyma-mvp** (`Notification`, `PatientStage`, `UserLink`): **não estão nesta branch** (nada a mergear). Recomendação do JV: fora do MVP. Se quiser, é migration sua.
- **(b) `captureMode` no schema:** hoje o modo vive na URL (`?mode=`) + `AuditLog` + `JobPayload`. Persistir um enum no `ProntuarioDraft` tornaria retomar um draft Ditado robusto (hoje, sem o `?mode`, cai no prompt de diálogo). Opcional/pós-MVP — decisão do dono do schema.
- **(c) D5 — texto jurídico:** placeholder até o Dudu entregar. Trocar `lib/legal.ts` + bump `CONSENT_TERM_VERSION`.

## 8. Dados de teste no Neon compartilhado (housekeeping)

Artefatos de teste do JV a limpar quando não forem mais úteis (rodar como `neondb_owner`; RLS isola, nada disso toca seus tenants):

- **M2:** user `ana.teste.m2@zyma.dev` · org `tM9TtV23uapvozvhvh9yWebwpUPmctVc` ("Clínica Bem Viver") · paciente "Maria Oliveira" · + `Consent`/`AuditLog`/`Appointment` do tenant · tenants efêmeros `tenantA`/`tenantB`/`clinic-e2e-%`.
- **M3:** user `verify-m3-mre1hafb@example.com` · org `mbP5MqP3QNwBhPFI1VHVAtAijyxNXGDw` ("Clinica Verify M3").
- **13/07 (testes desta branch):** contas `jv@zyma.local` e `joaomello@empresajr.org` (criadas via signup; `emailVerified` forçado via banco para contornar o stub de e-mail) + clínicas/pacientes de teste associados a elas.

Ordem de delete por tenant: `ProntuarioEntry` → `ProntuarioDraft` → `Appointment` → `Consent` → `Patient` → `AuditLog` → `organization` → `user` (member/session/account caem por cascade).

## 9. O que falta para o MVP (visão completa)

**Imediato — fechar o scribe/LGPD no seu app (este handoff):**
- [ ] Merge da branch (§2–§3) + re-skin das telas (§5) no seu design system.
- [ ] Ligar consent/audit nas suas telas reais de Pacientes/Consultas.
- [ ] Fix `DATABASE_URL` → `zyma_app` + rotação de credencial (§6.4).
- [ ] Fila real: `QSTASH_TOKEN` + `WORKER_URL` público (§6.6).
- [ ] D5: texto do Dudu em `lib/legal.ts` (§7c).

**MUST do MVP ainda aberto (CLAUDE.md §1/§2 — dono: você):**
- [ ] **Stripe cobrança recorrente + onboarding self-service pagante** (M3 — "estranho entra, paga e usa"; zero disso no remoto).
- [ ] **Geração de documentos PDF (receita/atestado) a partir do rascunho** (Must §2 — não existe nesta branch; confirme se o seu app já tem).
- [ ] **Datas:** M3 vence **15/07** · M4 go-live **16–24/07** (2-3 design partners). O merge deste handoff compete com isso no seu tempo — priorize Stripe se precisar escolher.

**Should/Could (pós go-live):** WhatsApp anti-no-show · financeiro básico (tracking) · dashboard/BI · templates por especialidade · voz-para-comando (pós-MVP, decisão de 08/07).

---

## 10. PROMPT pronto — cole no seu Claude Code

```
Pense com calma e passo a passo antes de começar.

## Objective
Integrar o scribe do JV (branch feature/scribe-migration, base 960c149) no MEU app real (este working tree), seguindo o HANDOFF-SCRIBE-YAN.md da branch.

## Context
- Leia HANDOFF-SCRIBE-YAN.md INTEIRO antes de qualquer ação — ele é a fonte de verdade (inventário §3, specs §5, conhecimento crítico §6).
- Confirme o estado real antes de agir (git status, git log) — não presuma.
- Meu app real nunca foi pro remoto: proteção do meu código vem ANTES de tudo.

## Passo 0 — Pré-flight OBRIGATÓRIO (pare se falhar)
1. git status limpo: commitar/stashear TUDO meu antes de fetch/merge.
2. git branch backup-pre-scribe (e me oferecer push de backup pro origin).
3. Trabalhar em branch de integração (integracao-scribe) — NUNCA direto no main.

## Target State
- Merge 3-way concluído: PORT-AS-IS (§3a) entram; MERGE-CUIDADOSO (§3b) resolvidos pela regra "minha forma, conteúdo novo deles"; pnpm-lock.yaml REGENERADO via pnpm install (§3c) — nunca na mão.
- Telas do scribe refeitas no MEU design system seguindo os specs §5, preservando TODOS os guards (gating de consentimento server-side, guards de estado, cleanups do recorder, audit atômico, poller com teto).
- consultations.module.css NÃO portado (§3e).

## Constraints
- TypeScript strict. Segredos só por env (nomes na §6.6) — nunca commitar valores.
- NÃO alterar a semântica 489/Upstash-NonRetryable-Error do /api/scribe (§6.2) nem a idempotência do processJob (§6.3).
- NÃO escrever texto jurídico (D5 é do Dudu — placeholder fica).
- IA auxilia, médico revisa e aprova (CFM 2.454/2026) — manter nos textos de UI.

## Verificação (nesta ordem)
1. Fix DATABASE_URL → role zyma_app (§6.4) ANTES de rodar rls.isolation.test.ts (a falha com neondb_owner é pré-existente, não é culpa do merge).
2. pnpm check-types (tudo verde) + testes do @repo/core (37+ casos, incluindo process-job).
3. E2E por tenant: paciente → consentimento (checkbox) → Ambiente/Ditado/Manual → transcript → estruturação → revisão → aprovação imutável; AuditLog com a trilha completa isolada por tenant.
4. rls.isolation.test.ts verde com zyma_app.

## Stop Conditions
Pare e me pergunte antes de: resolver conflito em schema.prisma · apagar qualquer arquivo meu · mudar contrato de packages/contracts além do que a branch traz · mexer em billing/Stripe.

## Progress
Após cada passo: ✅ [o que foi feito] — [arquivo(s)].
```

---

*Dúvidas: JV. Este handoff foi gerado na sessão de 13/07 com revisão adversarial (26 checks contra o repo real).*
