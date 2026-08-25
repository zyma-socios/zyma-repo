# Relatório de execução — noite de 20/07/2026 🌙→☀️

> ⛔ **HISTÓRICO.** O item 5 (BRy) **caducou** em 20/08/2026: o fornecedor de
> ICP é a **Certillion** (D50), e o adapter da BRy saiu do código em 24/08.
> O que vale é a `SPEC-ICP-CERTILLION`.


> Execução dos prompts de `docs/overnight/` pelo Claude Code. **Os 7 épicos foram implementados, verificados e mergeados na `dev`** (branches `feat/*` preservadas para revisão). Baseline e final: `pnpm lint` · `check-types` · `test` · `build` **verdes** (73 testes passando; os 4 de RLS continuam skipped sem `RUN_DB_TESTS`, como antes).

## Pré-check P0 (13/07) — ✅ CONFERIDO

`DATABASE_URL` de runtime usa a role **`zyma_app`** (sem BYPASSRLS); `DIRECT_URL` com `neondb_owner` fica só para migrations — configuração correta. Não conferi se a senha antiga do owner foi rotacionada (ação sua no Neon, se ainda não fez).

## O que entrou (por épico, na ordem executada)

### Épico 1 — RBAC + equipe + onboarding de perfis (`feat/rbac-equipe`)
- Matriz oficial (§3.1) virou fonte única em `@repo/contracts/permissions` com `can()` (papel composto "ADMIN,MEDICO" une permissões) + 9 testes. Papéis do Better Auth derivam dela.
- Furos fechados: `discardSession` e `getDocumentUrl` com RBAC; `api/deepgram/token` e `api/consulta/[id]/stream` retornam **402** sem assinatura ativa; share create/revoke = MEDICO; checagens ad-hoc migradas para `can()`.
- **Efeito da matriz**: ADMIN puro (gestor) não conduz consulta, não emite documento, não compartilha — só metadados. Fundador médico ("ADMIN,MEDICO") faz tudo.
- `/ajustes/usuarios` completo (convidar com papel — incl. composto —, reenviar, cancelar, trocar papel, remover; guard-rails: sem auto-remoção, último ADMIN protegido pelo plugin) + `/accept-invitation/[id]` pública com todos os estados + `?redirect=` seguro em login/signup.
- Onboarding com perfil (CONSULTORIO/CLINICA + "você atende?") → papel + CRM + `organization.metadata.perfil`; hook `afterAcceptInvitation` para seats (sem ele, convite aceito não virava seat).

### Épico 2 — Billing 3 planos (`feat/billing-planos`)
- `PLANS` (Solo 149 / Clínica 449 / Pro 899, mensal/anual, franquias, lookup_keys) em `@repo/contracts` — `SEAT_PRICE_CENTS` extinto, `STRIPE_PRICE_ID` extinto (resolução por lookup_key em runtime).
- `scripts/stripe-setup.mjs` recriado: 3 products × 2 prices + "Profissional adicional" (Clínica/Pro) + cupom FUNDADOR, idempotente.
- Adapter: checkout por plano/intervalo com item de extras; `syncQuantity` cria/atualiza/remove o item de extras; snapshot deriva plano dos lookup_keys; eventos novos `trial_will_end`, `invoice.payment_succeeded`, `checkout.session.expired` (limpa INCOMPLETE órfã). E-mails de billing (trial acabando, falhou, cancelada, recuperada) pós-commit via Resend.
- Franquia de IA: `UsageCounter` por clínica/mês; consumo idempotente por sessão em `chooseCapture`/`claimPairing` (MANUAL nunca consome); bloqueio com upsell na UI. Teto de médicos no convite, na promoção E no aceite.
- `/ajustes/cobranca`: PlanPicker (destaque por perfil do onboarding), barras de uso (médicos, IA), portal para trocas.

### Épico 3 — Landing `apps/site` (`feat/landing-site`)
- Tokens Clinical Emerald extraídos para `@repo/ui/styles/theme.css` (fonte única web+site — build do web conferido antes e depois, zero regressão) e marca para `@repo/ui/brand`.
- `apps/site`: Next estático (SSG), port 3001, todas as seções do prompt, preços SEMPRE de `PLANS`, FAQ em `<details>` (zero JS), tema segue o sistema via script inline. **Verificado no browser**: preços mensal↔anual corretos (149/449/899 ↔ 1.490/4.490/8.990), CTAs para o app, dark mode, zero erros de console.

### Épico 4 — Documentos + QA (`feat/documentos-qa`)
- `/documentos` real (filtros tipo/paciente/período/busca na URL, contagem, carregar mais, download, link p/ consulta de origem) + aba Documentos da ficha (mesmo componente-base) + contador do header real + card "Documentos recentes" real. SECRETARIA fora (matriz).
- Worker legado **removido** (era 100% morto): `api/scribe/route.ts`, `lib/scribe.ts`, `lib/prontuario.ts` + matcher do proxy limpo. Fluxo ativo (`buildQueue` → `api/worker/scribe`) intocado.
- **QA ao vivo no dev server** (browser + API + banco): signup → verificação → onboarding CONSULTORIO (banco: role `ADMIN,MEDICO`, CRM salvo, `metadata.perfil` ✓) → convite de SECRETARIA ponta a ponta (e-mail com link VIVO, estados da página de aceite, aceite ativa a clínica ✓) → RBAC como SECRETARIA: `/documentos`, `/ajustes`, `/ajustes/usuarios`, `/consultas/nova` abortam server-side; nav esconde ✓.

### Épico 7 — Aceite de termos + /privacidade (`feat/legal-consent`)
- Doc v1.0 do advogado versionado em `lib/legal-terms.ts` (14 seções, SEM notas internas) — `TERMS_VERSION "1.0-rascunho"`.
- `TermsAcceptance` (camada auth, append-only, ip/userAgent). Signup: checkbox obrigatório + link; Google desabilitado sem aceite; hook `user.create.after` grava a evidência com IP/UA. Re-aceite por versão: `TermsGate` bloqueante no layout do app.
- `/privacidade` real no design system (sumário, âncoras, versão, banner de rascunho via `NEXT_PUBLIC_TERMS_DRAFT=1`, DPO no rodapé).
- **Verificado ao vivo**: página 8/8 checks; evidência gravada no banco com IP/UA reais; gate aparece p/ usuário sem aceite e some após aceitar. `CONSENT_TERM_TEXT/VERSION` (termo de gravação) intocados, como mandado.

### Épico 5 — Assinatura ICP mock-first (`feat/assinatura-icp`)
- `SignaturePort` novo (auth PSC "modo plantão" → callback → signPdf) + erros de 1ª classe. `MockSignatureAdapter` default (tarja "ASSINATURA DE TESTE — SEM VALIDADE JURÍDICA"); `BrySignatureAdapter` homolog-ready (endpoints reais, fetch injetável, 8 testes: hosts, credencial, 401/402/422, BASE64).
- Schema: `SignatureSession` (credencial plantão + state anti-CSRF) + campos em `Document`/`ProntuarioEntry`. Callback com state de uso único.
- `renderProntuarioPdf` (multi-página, seções do template, hash + autoria no rodapé).
- UI: aprovação renomeada ("**Aprovar prontuário**" — aprovação ≠ assinatura), painel de assinatura na revisão (conectar certificado + CRM inline, assinar prontuário/documentos, badges, retry), banner de controlados (Portaria 344/SNCR) na RECEITA, compartilhamento e downloads servem o PDF **assinado** quando existir.

### Épico 6 — Financeiro (`feat/financeiro`)
- `ClinicPricing` + `AppointmentPayment` (1:1, centavos) + RLS. Consulta nova nasce com honorário PENDENTE quando há preço default do tipo.
- Actions com matriz §3.1 (SECRETARIA **lança** — decisão 20/07; MEDICO vê só o próprio; consulta CANCELADA bloqueada) + recibo PDF ("NÃO substitui NFS-e") idempotente em `receipts/`.
- `/financeiro`: cards (ADMIN/MEDICO; SECRETARIA sem agregados), filtros na URL, lançamento via dialog, recibo, export CSV. Card de preços em Ajustes. Item no nav.

## Banco de dados (Neon dev)

Aplicado via `prisma db push` + `db:rls` (o repo não tem pasta de migrations — mesmo fluxo que já era usado): enum `Plan`/`SignatureStatus`/`PaymentStatus`/`PaymentMethod`, campos em `Subscription`/`Document`/`ProntuarioEntry`/`user`, tabelas `UsageCounter`, `TermsAcceptance`, `SignatureSession`, `ClinicPricing`, `AppointmentPayment` — RLS habilitado nas tenant-scoped.

## Contas de teste criadas no QA (dev — pode apagar)

- `qa-overnight@zyma.dev` / SenhaForte123 — "Consultório QA Overnight", papel ADMIN,MEDICO
- `secretaria-qa@zyma.dev` / SenhaForte123 — SECRETARIA na mesma clínica (via convite)
- `terms-qa@zyma.dev` / SenhaForte123 — só para o teste de aceite (sem clínica)

## Pendências para VOCÊ (mínimas possíveis)

1. **Stripe (30 min)**: rodar `node scripts/stripe-setup.mjs` em test mode → conferir products/prices/cupom no dashboard → `stripe listen --forward-to localhost:3000/api/webhooks/stripe` e rodar o roteiro do prompt 2 (assinar Solo com FUNDADOR, upgrade, payment_failed, reenvio de evento, abandono). O código está pronto; só não rodei checkout real por não ter visto `STRIPE_SECRET_KEY` no ambiente. **Assinantes do modelo per-seat antigo (se houver)**: migração manual via Portal/support — mapear para Clínica mensal; a linha local ganha `plan` no próximo webhook.
2. **Deploy do site**: criar o 2º projeto (site no domínio raiz, web em `app.`) quando quiser publicar a landing. TODOs de conteúdo: e-mail `contato@`, CNPJ no footer, OG definitiva.
3. **Dudu/advogado**: checklist de `03-validacao-juridica.md` no doc v1.0 + termo de consentimento de gravação. Quando o texto final chegar: substituir seções em `apps/web/lib/legal-terms.ts`, bump `TERMS_VERSION` (dispara re-aceite automático) e zerar `NEXT_PUBLIC_TERMS_DRAFT`.
4. **DPO**: criar a caixa `privacidade@zyma.com.br` (ou trocar a constante `PRIVACY_CONTACT_EMAIL`).
5. **BRy (quando retomar o ICP)**: conta dev homolog + cotar com comercial@bry.com.br → `SIGNATURE_ADAPTER=bry`, `BRY_CLIENT_ID/SECRET`, `BRY_ENV=hom` → 1 assinatura real no certificado de teste e validar em validar.iti.gov.br. Payloads seguem a doc pública; divergências práticas de campo do multipart podem aparecer no 1º teste real (endpoints nunca exercitados de verdade — mock cobre o fluxo).
6. **Neon**: confirmar que a credencial `neondb_owner` antiga foi rotacionada (P0 de 13/07 — a role de runtime já está certa).

## Débitos conhecidos (não bloqueantes, deixados de propósito)

- Fluxo interativo de assinatura mock (conectar → assinar → tarja) não foi exercitado clique a clique no browser — o pane não executa os scripts de streaming do Next (limitação da ferramenta, páginas verificadas via HTML SSR + testes). Roteiro manual: revisão de consulta aprovada → "Conectar certificado digital" → volta conectado → "Assinar" → badge + PDF com tarja.
- Chip de status de pagamento na agenda (day-detail) ficou de fora — o lançamento vive em `/financeiro` (1 clique a mais).
- Org switcher para usuário em 2+ clínicas: segue fixado na 1ª membership (baixa prioridade, como no audit).
- `docs/overnight/00-LEIA-PRIMEIRO.md` menciona e-mails de billing "melhor esforço": em dev sem domínio verificado no Resend, e-mails para terceiros falham (sandbox) — o conteúdo é logado no console. Em produção, verificar o domínio no Resend.

## Verificação final (nesta ordem, na `dev`)

`pnpm lint` ✅ · `pnpm check-types` ✅ · `pnpm test` ✅ (contracts 9, core 64; db 4 skipped sem banco de teste) · `pnpm build` ✅ (web + site).
