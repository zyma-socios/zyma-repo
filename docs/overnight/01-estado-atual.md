# Estado atual do Zyma — auditoria de 20/07/2026 (sessão overnight)

> Auditoria completa do codebase feita por leitura de código (3 varreduras paralelas). Serve de base factual para os prompts `prompt-claude-code-*.md` desta pasta. Onde algo não existe, está dito explicitamente. Complementa (não substitui) `docs/arquitetura-mvp.md` e os `handoff-*.md`.

## 1. Visão geral

Monorepo pnpm + Turborepo. `apps/web` (Next.js 16.2, App Router, React 19, Tailwind v4), `packages/db` (Prisma + Postgres Neon + RLS), `packages/core` (ports & adapters), `packages/contracts` (Zod), `packages/ui` (shadcn-style sobre Radix, paleta "Clinical Emerald").

Multi-tenant por RLS: `organization` (Better Auth) = clínica = tenant. `withTenant`/`forTenant` setam `app.current_tenant` por transação. Tabelas de auth e as de lookup por token (`CalendarFeed`, `PatientShareLink`, `ShareAccessLog`, `StripeEvent`) ficam fora do RLS por design.

### O que está PRONTO e funcional
- **Auth completo**: e-mail/senha com verificação, reset, Google opcional, onboarding de clínica (2 passos). Better Auth + organization plugin (`creatorRole: "ADMIN"`).
- **Agenda**: CRUD com drag para reagendar, views dia/semana/mês, feed ICS privado sem PHI (`/api/calendar/[token]`).
- **Pacientes**: kanban configurável, importação CSV/XLSX com preview, ficha com briefing determinístico.
- **Scribe (coração do produto)**: consentimento → captura (celular via QR / PC / manual) → Deepgram streaming → estruturação LLM (Anthropic/Gemini/stub) → revisão → aprovação imutável (`ProntuarioEntry` + sha-256) → emissão de PDF (receita/atestado/pedido via pdf-lib) → compartilhamento seguro com paciente (`/p/[token]`, 2º fator, expiração, auditoria).
- **Billing Stripe (M3)**: checkout por seat (R$ 249/médico/mês, `STRIPE_PRICE_ID` único), trial 14d com cartão, webhook idempotente (`StripeEvent`), gating por status, Customer Portal, cupom FUNDADOR. Página `/ajustes/cobranca`.
- **Notificações in-app**, AuditLog em toda mutação, testes de RLS/state-machine/adapters (vitest).

### O que está INCOMPLETO ou stub
| Item | Onde | Estado |
|---|---|---|
| Página Documentos | `apps/web/app/(app)/documentos/page.tsx` | **Stub** ("em construção"). A emissão real vive na revisão (`components/scribe/documents-panel.tsx`) |
| Aba Documentos da ficha do paciente | `app/(app)/pacientes/[id]/page.tsx` | Placeholder — não lista documentos emitidos |
| Ajustes além de Cobrança | `app/(app)/ajustes/page.tsx` | Stub. **Não há gestão de usuários/convites na UI** |
| Rota de aceite de convite | — | **NÃO EXISTE** — `sendInvitationEmail` (`lib/auth.ts:121`) aponta para `/accept-invitation/[id]`, link morto |
| Landing page | — | **NÃO EXISTE**. `/` é o dashboard autenticado (`app/(app)/page.tsx`); sem cookie → `/login` via `proxy.ts` |
| Assinatura digital ICP | `packages/core` | `SignaturePort` + `NoopSignatureAdapter` existem mas **não são usados em lugar nenhum**. "Assinar" hoje = aprovação lógica + hash |
| PDF do prontuário | — | **NÃO EXISTE** renderizador (só de Document: receita/atestado/pedido em `lib/pdf.ts`) |
| Financeiro (honorários/recibos) | — | **NÃO EXISTE** nada (Appointment sem preço; sem models de cobrança de paciente) |
| Chat "Zyma IA" | `components/dashboard/assistant-fab.tsx` | Stub com respostas hard-coded |
| Textos jurídicos | `lib/legal.ts`, `app/privacidade/page.tsx` | **Placeholders "PENDENTE — Dudu"** — bloqueador de go-live (P3 do plano) |
| WhatsApp | `NoopWhatsAppAdapter` | Não implementado (pós-MVP) |

## 2. Furos de RBAC/segurança encontrados (para o prompt de RBAC)

O RBAC declarativo (`lib/permissions.ts`, matriz `ac`/`roles`) **não tem nenhum call-site** — o enforcement real é por checagem ad-hoc de `ctx.role` em cada action. Divergências e furos concretos:

1. **`discardSession` sem checagem de papel** (`lib/actions/scribe.ts:379`) — SECRETARIA consegue descartar sessão/rascunho de consulta. Falta `assertCanRecord`.
2. **`getDocumentUrl` sem checagem de papel** (`lib/actions/documents.ts:96`) — qualquer membro do tenant (incl. SECRETARIA) gera URL assinada de qualquer documento clínico. `issueDocument` bloqueia SECRETARIA; o download não.
3. **Rotas API sem gate de assinatura**: `api/deepgram/token` (cunha token pago com clínica CANCELED/PAST_DUE) e `api/consulta/[id]/stream`. Nenhuma checa `enforceSubscriptionGate`.
4. **Matriz × código divergem**: MEDICO cria/importa pacientes no código, mas a matriz dá a MEDICO só read/update em `patient`. Decidir e alinhar (regra de negócio em `02-regras-de-negocio.md`: MEDICO PODE criar paciente; corrigir a matriz).
5. **Convites**: backend pronto (organization plugin + `sendInvitationEmail`), **UI e rota de aceite inexistentes** → impossível ter 2+ pessoas numa clínica → seats/multi-médico inertes (`countMedicoSeats` quase sempre = 1; TODO em `lib/billing.ts:65`).
6. **Sem org switcher**: `activeOrganizationId` fixado na 1ª membership (`lib/auth.ts:89-97`); usuário em 2+ clínicas fica preso na primeira (baixa prioridade).
7. **`validateShareAccess`** (`lib/actions/share.ts:160-163`): os dois ramos do 2º fator são idênticos — funcional, mas redundante (limpar).
8. **P0 do plano de execução (13/07)**: rotação da credencial `neondb_owner` + role `zyma_app` sem BYPASSRLS. **Status desconhecido — CONFIRMAR antes de qualquer go-live** (se não foi feito, RLS está desligado na prática).

## 3. Billing — estado exato

- Modelo: assinatura por clínica (1:1 `Subscription.tenantId`), preço único por seat via env `STRIPE_PRICE_ID`; `SEAT_PRICE_CENTS = 24900` duplicado em `packages/contracts/src/billing.ts:39` e `scripts/stripe-setup.mjs:17`.
- Eventos tratados: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.payment_failed`. Retrieve live da subscription; idempotência sólida (`StripeEvent` na mesma transação, P2002 tratado).
- **Não tratados**: `checkout.session.expired` (linha `Subscription INCOMPLETE` criada em `startCheckout` fica órfã), `customer.subscription.trial_will_end`, `invoice.payment_succeeded/paid`. **Zero e-mails transacionais de billing** (bloqueio silencioso em PAST_DUE).
- Gating: binário por status (TRIALING/ACTIVE liberam), via `requireAppContext` → `enforceSubscriptionGate`; dev sem `STRIPE_SECRET_KEY` = aberto. Sem limites de uso/paywall por volume.
- `syncSeatQuantity` pronto e ligado aos organization hooks — dormente por falta da UI de equipe.

## 4. Fluxo scribe/documentos — pontos de integração p/ assinatura ICP

- Aprovação: `approveSession` (`lib/actions/scribe.ts`) → `ProntuarioService.approveDraft()` (`packages/core/src/prontuario/service.ts`) já calcula `contentHash = sha256(content)` → candidato natural a hash de assinatura.
- `ProntuarioEntry` tem `contentHash`, `approvedBy`, `signedAt` (= momento da aprovação, NÃO criptográfico). **Sem campos** para provider/signatureId/PDF assinado.
- `Document { kind: RECEITA|ATESTADO|PEDIDO_EXAME, pdfKey, ... }` — PDF gerado por `renderDocumentPdf` (`lib/pdf.ts`, pdf-lib, assinatura VISUAL: nome + CRM + rodapé CFM 2.381/2024). **Sem campos de assinatura.**
- Storage: S3 (`sa-east-1`, bucket único, prefixos `tmp-audio/` e `documents/`), SSE-KMS opcional, presigned 900s. Port `StoragePort` com `putObject` já usado p/ PDFs.
- Duplicação a limpar: `api/scribe/route.ts` + `lib/scribe.ts` + `lib/prontuario.ts` são uma composição irmã/legada do fluxo ativo (`lib/scribe-services.ts` + `api/worker/scribe`).

## 5. Rota raiz e navegação (p/ o prompt da landing)

- `proxy.ts` (middleware do Next 16): sem cookie fora de rotas de auth → `/login`; com cookie em rota de auth → `/`. Matcher exclui APIs com auth própria e estáticos. Entrada obsoleta: `api/share` (rota não existe).
- Dashboard "Início" É a rota `/` (`app/(app)/page.tsx`). Nav em `components/dashboard/nav.ts` (RBAC por item). Redirects que apontam para `/`: `ajustes/page.tsx` (não-ADMIN), `(onboarding)/layout.tsx` (já tem org), `proxy.ts` (logado em rota de auth).
- **Decisão de 20/07 (Zyma), sobrepõe o P4 do plano (que dizia `apps/site`)**: landing na rota `/` do próprio `apps/web`. Consequência: dashboard move para `/inicio` (detalhes no prompt).

## 6. Design system (p/ landing e novas telas)

Tokens em `app/globals.css` (@theme inline): `bg-primary #006948`, `--mint #34b27b`, `bg-sec-container #adedd3`, superfícies `#f7faf5/#ffffff/#f1f5ef`, radius sm .5/md .75/lg 1/xl 1.5rem, fonte Inter (`--font-inter`), dark mode via `.dark`. Componentes em `@repo/ui/*` (button com variantes primary/tonal/secondary/ghost/destructive/link + prop `loading`, card, badge com "cor + texto nunca só cor", form, dialog...). Animação: `motion` (framer), `Reveal`, `AnimatedWords`; `prefers-reduced-motion` respeitado. Marca: `components/brand/zyma-logo.tsx` (`ZymaLogo`, `ZymaIcon`), favicon `/brand/zyma-favicon.svg`. Slogan em uso: **"Menos tela, mais paciente"**.

## 7. Padrão obrigatório de código (seguir à risca)

```
"use server" → requireAppContext() → safeParse (Zod de @repo/contracts)
→ withTenant(ctx.tenantId, tx => { ...mutação + tx.auditLog.create })
→ revalidatePath → ActionResult<T> = {ok:true,data?} | {ok:false,error}
```
- Páginas: Server Components `force-dynamic`, `requireAppContext()` + `tenantDb()`, dados serializados para componentes `"use client"`.
- RBAC em dupla camada: UI esconde (`nav.ts`), server SEMPRE revalida.
- Env nova ⇒ declarar em `turbo.json` (`globalPassThroughEnv`) + `.env.example` (lint `turbo/no-undeclared-env-vars` quebra sem isso).
- Convenções: rotas/UI em pt-BR, schemas `XxxSchema`, actions verbo (`createPatient`), composition roots `buildXxx()`.

## 8. Env vars existentes (nomes)

DB: `DATABASE_URL`, `DIRECT_URL` · Auth: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `GOOGLE_CLIENT_ID/SECRET` · AWS: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_AUDIO`, `S3_KMS_KEY_ARN` · Fila: `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `WORKER_URL`, `UPSTASH_REDIS_REST_URL/TOKEN` · IA: `DEEPGRAM_API_KEY`, `ANTHROPIC_API_KEY`, `LLM_ADAPTER`, `GEMINI_API_KEYS`, `ANTHROPIC_LLM_DISABLED` · Email: `RESEND_API_KEY`, `EMAIL_FROM` · Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `STRIPE_COUPON_FOUNDER` · Flags: `NEXT_PUBLIC_FEATURE_PATIENT_SUMMARY`.
