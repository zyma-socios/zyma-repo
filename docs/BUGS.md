# Bugs — Zyma

Log de bugs encontrados e corrigidos. IDs sequenciais e estáveis, alinhados à
triagem em `docs/TRIAGEM-BETA.md` (nunca reaproveite um `B<n>` — marque
`duplicado de B<n>` em vez de reciclar o número).

## Legenda

Severidade: 🔴 crítico (dado/dinheiro/acesso) · 🟡 degradado (funciona mas
mal) · 🔵 cosmético.
Status: `aberto` → `investigando` → `corrigido` → `verificado`.

## Pendências abertas (não-código, do dono)

As 3 migrations do beta (`arquivar_paciente` B24, `dono_clinica` B23, `captura_ditado` B27)
foram **aplicadas** (`migrate:deploy`) e a branch `fix/beta-bugs` foi **mergeada em `dev`**.

- **B25 — ATIVAR os lembretes de WhatsApp.** O código está pronto e mergeado, mas o disparo
  ainda NÃO acontece até o dono: (1) registrar/aprovar os templates na **Meta** e apontar
  `WHATSAPP_TEMPLATE_*` (hoje `..._PENDENTE` — é o gargalo, leva dias); (2) setar as envs
  (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS=1`) +
  redeploy; (3) rodar `pnpm --filter web whatsapp:schedule` para criar o QStash Schedule.
  Runbook completo em `docs/RUNBOOK-lembretes-whatsapp.md`.
- **B80 — a chave restrita do painel precisa de `subscriptions.write`.** ⏸️ **Parado por decisão do
  dono (11/08):** a configuração de produção do Stripe fica por ÚLTIMO, esperando o cadastro de CNPJ
  e pessoa física que vincula a conta. Registrado como **pendência estrutural** no `AGENTS.md`. Suspender uma clínica
  pausa a cobrança dela, e essa é a primeira operação do painel que ESCREVE em assinatura. A
  restricted key de produção hoje só tem escrita em Prices, Products e Subscription Schedules —
  então a feature funciona em dev (onde a chave é a `sk_test_` completa, por decisão registrada)
  e falha na PRIMEIRA suspensão real. É um campo no dashboard do Stripe: Developers → API keys →
  a chave restrita → Subscriptions: Write. Depois de mexer, atualizar
  `docs/specs/SEGURANCA-ADMIN.md:159-160` e o docblock de `apps/admin/lib/stripe-admin.ts`, que
  passariam a mentir. O erro do painel já nomeia a permissão que falta.

## Tabela principal

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B2 | 2026-07-28 | 🔴 | onboarding | Onboarding §3.0 · Épico 14 §5.4 | `completeOnboardingProfile` aplicava o teto de assentos do plano antes de existir assinatura — sem plano, `entitlements` resolve `max_doctors: 0` e `0 + 1 > 0` derruba a criação da clínica | fix/B2-B3-onboarding-plan-gate | corrigido |
| B3 | 2026-07-28 | 🔴 | onboarding | Onboarding §3.0 | Mesmo `return` de B2: a promoção do criador a `ADMIN,MEDICO` ficava inalcançável, então quem marcava "eu também atendo" nascia só como gestão | fix/B2-B3-onboarding-plan-gate | corrigido |
| B33 | 2026-07-28 | 🟡 | onboarding | Onboarding §3.0 | `onSubmit` fazia `router.push` + `router.refresh()` cruzando de `(onboarding)` para `(app)` logo após `setActive` — o refresh invalida o cache do router no meio do push e a transição para `/ajustes/cobranca` trava em "rendering". Mascarado pelo B2 (ninguém passava do onboarding) | fix/B2-B3-onboarding-plan-gate | corrigido |
| B11 | 2026-07-28 | 🟡 | equipe | Épico 20 · Épico 14 §3 | UI escondia "Trocar papel" da própria linha por um comentário falso; `team.ts` só barra TIRAR o próprio ADMIN, então ADMIN→ADMIN,MEDICO era possível mas inacessível pela UI | fix/beta-bugs | verificado |
| B29 | 2026-07-28 | 🔴 | encontros | Épico 29 · matriz §3.1 | 5 de 12 links para `/encontros/novo` não checavam o papel, e o guard da página redirecionava a gestão para `/agenda` sem explicar (redirect mudo) | fix/beta-bugs | verificado |
| B7 | 2026-07-28 | 🔴 | scribe | Épico 21 · scribe-services | `buildLLM` despachava `LLM_ADAPTER=anthropic` antes de checar o kill-switch `ANTHROPIC_LLM_DISABLED` → devolvia adapter sem crédito e o worker derrubava o draft para FALHOU | fix/beta-bugs | corrigido |
| B8 | 2026-07-28 | 🔴 | scribe | risco clínico | placeholder devolvia prontuário/transcrição falsos e plausíveis sem prefixo; `buildASR` sem guarda de prod; conteúdo demo podia ser aprovado em `ProntuarioEntry` imutável | fix/beta-bugs | corrigido |
| B5 | 2026-07-28 | 🔴 | scribe | Épico 15 · matriz §5 | `captureMethod` é persistido mas nunca lido de volta → pós-F5 numa gravação de PC a sessão caía no WaitingCard "Aguardando o celular" SEM botão, presa em CAPTURANDO | fix/beta-bugs | corrigido |
| B6 | 2026-07-28 | 🔴 | scribe | Épico 29 | `finish()` do recorder é async sem try/catch → um throw no upload (rede/CORS) deixava o botão em "Enviando" para sempre; o 2º clique chamava `stop()` num recorder inativo (InvalidStateError) | fix/beta-bugs | corrigido |
| B4 | 2026-07-28 | 🔴 | billing | arquitetura §10 (gating) · Épico 21 | O ramo não-ADMIN de `cobranca/page.tsx` era só um `<Alert>` sem ação (beco), e o login reescolhia sempre o assento ativo MAIS ANTIGO sem olhar assinatura → membro de clínica bloqueada ficava preso, e deslogar caía na mesma clínica | fix/beta-bugs | corrigido |
| B9 | 2026-07-28 | 🔴 | dados/tempo | sistêmico (sem SPEC) | `packages/core/src/time/sao-paulo.ts` existia mas NENHUMA tela/PDF/dashboard/action usava — Vercel roda em UTC, então `date-fns`/`toLocale*`/`getHours()` no servidor saíam 3h deslocados (carimbo de PDF médico no dia errado, "consultas de hoje" em janela UTC, "Bom dia" às 21h) | fix/beta-bugs | corrigido (P1+2a+2b; servidor 100%) |
| B10 | 2026-07-28 | 🔴 | export | Épico 23 (LGPD art. 18) + env | `buildStorage()` faz throw em produção sem AWS, engolido pelo catch genérico de `exportPatientRecord` → "Não foi possível gerar a exportação agora." (não distingue config de dado). Além disso a action é síncrona (lê N PDFs do S3 + zip) e a rota do paciente não declarava `maxDuration` | fix/beta-bugs | verificado (env AWS cadastrado; exportou OK) |
| B12 | 2026-07-29 | 🟡 | pacientes | Épico 20 | Botão "Novo paciente" do empty state era `<Link href="/pacientes?novo=1">`; já em `/pacientes`, a nav soft não remontava o client component e `useState(openNewPatient)` nunca era relido → botão morto | fix/beta-bugs | corrigido |
| B13 | 2026-07-29 | 🟡 | scribe | Épico 15/29 | O medidor de nível lia zeros: `new AudioContext()` (recorder.tsx) nasce `suspended` (política de autoplay) e não havia `resume()` no repo → barras travadas em 3px. Canvas `aria-hidden`, sem fallback textual. E o ctx vazava no cleanup | fix/beta-bugs | corrigido |
| B14 | 2026-07-29 | 🟡 | pacientes | Épico 20 (handoff-dashboard §70) | `Appointment.notes` e `type` já vinham carregados na query da ficha, mas a timeline (`pacientes/[id]/page.tsx`) só renderizava a data + status genérico — sem a observação nem o tipo do agendamento | fix/beta-bugs | corrigido |
| B17 | 2026-07-29 | 🔵 | copy | **refutado como bug de dados** | Não há filtro por `type: "RETORNO"` em query nenhuma — qualquer agendamento futuro já é pego. O rótulo "retorno" é que enganava (sugeria distinção que não existe). Só copy | fix/beta-bugs | corrigido |
| B24 | 2026-07-29 | 🟡 | pacientes | lacuna de spec → decisão do dono | Não havia como remover paciente (nem arquivar): `patient:delete` existia na matriz mas sem call-site. Hard delete é proibido com prontuário (CFM 20 anos) | fix/beta-bugs | corrigido (migration aplicada) |
| B22 | 2026-07-29 | 🟡→P1 | perf | Épico 20/18/28 | **Medido:** não é volume (banco do beta é minúsculo) — é **round-trip × latência**. Cada query tenant-scoped custa ~200ms no Neon sa-east-1 (uma transação por query); o financeiro fazia ~17 SEQUENCIAIS (~3,3s). Local o RTT é ~0, por isso o dev não reproduzia | fix/beta-bugs | corrigido (paralelizado) |
| B30 | 2026-07-29 | 🟡 | auth | Épico 7 | `apps/web/lib/auth.ts` nunca definia `session.expiresIn`/`updateAge` → herdava o default do Better Auth (7 dias FIXOS); a renovação deslizante é neutralizada em navegação RSC (`nextCookies` pula o refresh) | fix/beta-bugs | corrigido |
| B1 | 2026-07-29 | 🔴 | auth | Épico 7 | Dois achados: (1) BUG — `email.ts` falhava em SILÊNCIO (no-op sem key; throw engolido pelo background task do Better Auth) → falha real de e-mail sumia sem rastro. (2) O relato "meu e-mail nunca chega" era conta JÁ VERIFICADA via Google (OAuth auto-verifica) → não há verificação a enviar. Entrega funciona (chegou em outros e-mails) | fix/beta-bugs | corrigido |
| B18 | 2026-07-29 | 🔵 | UI | Épico 8/20 | Logo do `auth-shell` (login/cadastro/onboarding) não navegava. Agora linka pro site institucional (`NEXT_PUBLIC_SITE_URL`) — "/" devolveria ao onboarding | fix/beta-bugs | corrigido |
| B19 | 2026-07-29 | 🔵 | copy | Épico 15/29 | "manual" com 2 sentidos (tipo de encontro × método de captura) + "entrada manual" rotulava até gravação que falhou | fix/beta-bugs | corrigido |
| B20 | 2026-07-29 | 🔵 | copy | Épico 15 | "gate da gravação" era jargão. (Dúvida do Dudu resolvida: o modal lista todos os pacientes porque É o seletor de paciente do encontro — não é vazamento) | fix/beta-bugs | corrigido |
| B21 | 2026-07-29 | 🔵 | copy | Épico 20/2 | Textos expunham estado interno ("chega com o scribe", "portal do Stripe... mexem no seu prontuário") | fix/beta-bugs | corrigido |
| B31 | 2026-07-29 | 🔵 | copy | Épico 26 | Rótulo fixo "Custo por unidade" contradizia o seletor em "Caixa" (a listagem já acertava) | fix/beta-bugs | corrigido |
| B16 | 2026-07-29 | 🟡 | agenda | design-system-app.md §82 (spec não implementada) | Paciente e profissional no dialog de agendamento eram `<Select>` do Radix, sem busca — e a agenda carrega até 1000 pacientes dentro do select. A spec pedia "Combobox (busca de paciente) via command/popover", mas o DS não tinha Combobox/Command | fix/beta-bugs | corrigido |
| B15 | 2026-07-29 | 🟡 | pacientes | Épico 20 (handoff-dashboard §24) | Abas "Visão geral" e "Encontros" da ficha renderizavam o MESMO nó `timeline` (sobreposição 100%); "Encontros" ainda colidia de nome com o `/encontros` da barra lateral (sessões do scribe, outra entidade) | fix/beta-bugs | corrigido |
| B23 | 2026-07-29 | 🔴 | segurança | lacuna de spec → decisão do dono | `organization`/`member` não guardavam quem criou a clínica; `team.ts` só barrava auto-remoção, então um ADMIN convidado podia remover/rebaixar o fundador (só bloqueado se fosse o ÚLTIMO ADMIN) | fix/beta-bugs | corrigido (migration aplicada) |
| B27 | 2026-07-29 | 🟢 feature | scribe | pedido de feature → decisão do dono | Modo ditado: motor (`SCRIBE_DICTATION_PROMPT`, `processDraft({mode})`) já existia e era testado, mas o worker chamava sem `mode`, o job não carregava `mode` e não havia captura/card `DITADO` — os fios não estavam ligados | fix/beta-bugs | corrigido (migration aplicada) |
| B25 | 2026-07-29 | 🟢 feature | notificações | pedido de feature → decisão do dono | Lembrete no horário nunca disparava: a lógica (`reminder.ts`) e o sweeper existiam, mas o agendamento vivia só num comentário (não versionado), a flag estava desligada e os templates da Meta são placeholders | fix/beta-bugs | corrigido no código (falta env + Meta) |
| B26 | 2026-07-29 | 🟢 feature | prontuário | expectativa desalinhada + lacuna → decisão do dono | "Editar campos personalizados" = editar o modelo de NOTA (`ProntuarioTemplate` existia no banco, semeado, mas SEM UI). Não é campo novo na ficha (criaria 2º lugar de dado clínico, conflito com export/FHIR) | fix/beta-bugs | corrigido |
| B34 | 2026-07-31 | 🔴 | prontuário/upload | SPEC-WEB-SITE 1.x · `api_spec.transporte_b34` | `uploadImportedRecord` era server action e o arquivo trafegava pela Vercel: sem `experimental.serverActions.bodySizeLimit`, vale o default de **1MB** — e foto de celular tem 2-5MB. O contrato prometia 15MB que o TRANSPORTE nunca deixou honrar | 93429d7 (transporte presignado) | verificado |
| B35 | 2026-08-03 | 🔴 | suporte | SPEC-WEB-SITE 4.2 · caso alternativo "offline → definido" | `ticket-thread.tsx` e `new-ticket-dialog.tsx` faziam `await` na server action sem `try/catch`: erro de NEGÓCIO (a action resolve `{ok:false}`) era tratado, mas falha de TRANSPORTE REJEITA a promessa — `setEnviando(false)` nunca rodava, o botão girava para sempre com `aria-busy="true"`, o campo ficava `disabled` e no diálogo o `fechar()` saía cedo. Tela sem saída, com o texto da pessoa preso dentro | feat/web-s4-suporte (b21b463) | corrigido |
| B36 | 2026-08-03 | 🔴 | ui/acessibilidade (sistêmico) | WCAG 2.4.3 (Focus Order) · sem SPEC — dívida transversal | `DialogContentModal` do `@radix-ui/react-dialog` dá `event.preventDefault()` no `onCloseAutoFocus` e foca `context.triggerRef.current`, que só existe se houver `DialogTrigger`. Diálogo aberto por ESTADO devolve o foco ao `<body>`: quem navega por teclado ou leitor de tela volta ao topo do documento ao fechar. **26 de 33** arquivos com `DialogContent` não usam `DialogTrigger`. `packages/ui/src/dialog.tsx` não neutraliza. Alcance real inclui `alert-dialog.tsx` (mesma raiz do Radix) | hook `packages/ui/src/use-restore-focus.ts` em `DialogContent` + `AlertDialogContent`; remendo do `support-page-client.tsx` removido | corrigido |
| B37 | 2026-08-03 | 🔴 | segurança/arquitetura | SPEC-WEB-SITE 5.2 alvo 8 · AGENTS invariante 3 | O guard `check-clinical-access.mjs` NÃO é a garantia estrutural que o AGENTS invariante 3 afirma ("o build fiscaliza"): (1) roda no script `lint`, não no `build` — `turbo.json` mostra `build.dependsOn=["^build","db:generate"]`, sem `lint`; (2) NÃO existe `.github/workflows` (sem CI que force lint antes do deploy da Vercel); (3) detecção estática furável — leitura por notação de colchete (`prisma["prontuarioEntry"].findFirst`) e `$queryRaw`/`$queryRawUnsafe` passam (exit 0), provado por execução; (4) escopo exclui `packages/*` e `apps/web/components`. Sem vazamento no código ATUAL, mas uma regressão de acesso clínico chega a prod sem trava | fix/B37-guard-build | **corrigido** (colchete+SQL cru+cwd; guard no build) |
| B38 | 2026-08-03 | 🔴 | segurança/export | SPEC-WEB-SITE 5.2 alvo 6 / 1c · LGPD art.18 | Rate-limit de export de acervo clínico burlável em serverless. Os dois tetos (paciente 5/h, clínica 1/24h) usam SÓ o Map em memória (`apps/web/lib/rate-limit.ts`), chamado em `clinical-export.ts:101`. `ClinicalExportJob` só controla TTL do artefato, não impõe o teto. Em Vercel (N instâncias) o teto é POR INSTÂNCIA → o "1x/dia do acervo inteiro" vira Nx/dia. Requer ADMIN+read_content, dado do próprio tenant (defeat de throttle + custo free-tier, não vazamento cross-tenant). Amplifica dívida conhecida (Map→Upstash) | fix/B38-export-rate-limit | **corrigido** (contador durável em ClinicalExportJob + advisory lock) |
| B39 | 2026-08-03 | 🟡 | segurança/headers | SPEC-WEB-SITE 5.1 (sprint 4→5) item 1a | `apps/web` não emite Content-Security-Policy nem security headers (HSTS, X-Frame-Options/frame-ancestors, X-Content-Type-Options, Referrer-Policy). Confirmado por código: `next.config.ts` não tem `headers()`, não há `middleware.ts` nem `vercel.json`. App de dado de saúde sem CSP perde a mitigação em profundidade de XSS/clickjacking. O header REAL emitido pela Vercel é inconclusivo sem deploy, mas a AUSÊNCIA de config está confirmada | fix/B39-security-headers | **corrigido** (headers estáticos + CSP report-only; enforcement da CSP é follow-up) |
| B40 | 2026-08-03 | 🟡 | dependência | SPEC-WEB-SITE 5.1 item 1b | `next@16.2.0` desatualizado. CVEs que SE APLICAM a este deploy (App Router, Server Actions em Vercel): DoS via Server Actions e via Server Components (HIGH, corrigido em ≥16.2.11), DoS na Image Optimization API, disclosure de endpoints internos de Server Function. NÃO se aplicam: bypasses de Middleware/Proxy (não há `middleware.ts`) e SSRF "on custom servers" (Vercel, não custom). Recomendado bump ≥16.2.11. (Nota: `better-auth`<1.6.22 tem account-takeover via magic-link/email-OTP mas esses plugins NÃO estão habilitados — só `organization` — logo N/A; `sharp` não é usado) | fix/B40-next-bump | **corrigido** (next 16.2.12 + better-auth 1.6.25 nos 3 apps; achado: `proxy.ts` É o middleware do Next 16, então os CVEs de middleware TÊM superfície) |
| B41 | 2026-08-03 | 🟡 | segurança/RLS | SPEC-WEB-SITE 5.2 alvo 5 | `PatientShareLink` é a ÚNICA tabela com `tenantId` fora da migration de RLS (confirmado: `20260721000000_security_rls` não a inclui; `schema.prisma:560-564` documenta). É por design (o portal público `/p/[token]` resolve por hash sem sessão). O isolamento HOJE está correto no código (`share.ts` filtra por tenant no create/revoke e valida paciente/entry sob `withTenant` antes de publicar; lookup público por hash 128-bit + 2º fator). Risco: é a única tabela sem o backstop do RLS — uma regressão em `share.ts` vaza cross-tenant sem rede. Correção: adotar policy dupla como o `CalendarFeed` (tenant_isolation + public_token_lookup por GUC) para ganhar o RLS sem quebrar o lookup anônimo | fix/B41-sharelink-rls | **corrigido** (policy dupla + withShareToken; create/revoke também migrados do client base). ⚠️ Achado colateral: `ShareAccessLog` tem policy `tenant_isolation` no banco de DEV que nenhuma migration cria — DRIFT não versionado (contradiz o comentário da migration `20260803000000_suporte`). Reconciliar e conferir prod — ver nota abaixo |
| B42 | 2026-08-03 | 🟡 | billing | SPEC-WEB-SITE 5.1 (cat 10 lógica de negócio) | Cupom FUNDADOR (50% por 3 meses) resgatável em replay. O app não rastreia uso (nenhum campo de cupom em `Subscription`/`UsageCounter`; webhook não processa desconto) — controle 100% no Stripe, e `scripts/stripe-setup.mjs:222-262` cria o coupon/promotion_code SEM `max_redemptions`, `first_time_transaction` nem `expires_at`. Mesmo tenant reassina e resgata de novo; múltiplos tenants do mesmo dono resgatam cada um. Impacto financeiro, sem dado clínico. Fix: `max_redemptions`/`max_redemptions_per_customer` no Stripe + (opcional) marca de uso no app. NÃO testado contra Stripe (trava do dono) — provado por código | fix/B42-coupon-replay · **2ª ocorrência:** `5819ce4` (`feat/admin-s4-cupons`) | **corrigido** (script cria com `first_time_transaction`+`max_redemptions` e avisa quando já existe sem eles). ⚠️ Passo manual: recriar o cupom/código de PRODUÇÃO no Stripe do dono (os atuais nasceram sem as restrições, que são imutáveis) — **CONTINUA PENDENTE**, ver `docs/ENVS-POR-APP.md:84`. ⚠️ **SEGUNDA OCORRÊNCIA (09/08/2026, sprint 4 do painel):** a seção de cupons de `/planos` **reintroduziu o replay** que o `scripts/stripe-setup.mjs` já fechava — a primeira versão de `createCoupon` criava o Promotion Code **sem** `restrictions[first_time_transaction]`, então todo cupom nascido pelo painel repetia o defeito original, agora em escala (um por criação, não um só). Pego pelo gate `verificar-seguranca:full`, que **reprovou 🔴 na 1ª passada** e passou na 2ª sobre `5819ce4`. **O painel agora aplica as mesmas travas do script**, e mais: `primeiraCompraApenas` é `z.boolean()` **sem `.default()`** (`packages/contracts/src/coupon.ts:309-311`), o rádio nasce **sem preseleção** (`coupon-editor.tsx:219`) e a ausência do campo é **400** (`:436-439`) — o silêncio deixou de poder virar "aberto para todo mundo", que era o mecanismo do bug. Virou decisão registrada: **D60** em `SPEC-ADMIN-OPERACAO`. **Lição do reincidente:** a correção de 03/08 morava no **script de setup**, e o painel é um segundo caminho de escrita para o mesmo objeto do Stripe — caminho novo para um objeto com trava conhecida precisa **herdar a trava explicitamente**, porque `restrictions` e `max_redemptions` **não são editáveis** depois da criação |
| B43 | 2026-08-03 | 🟡 | agenda | SPEC-WEB-SITE 5.1 (cat 10) | Overbooking: `createAppointment`/`updateAppointment`/`rescheduleAppointment` (`apps/web/lib/actions/appointments.ts`) gravam `startsAt` sem checar conflito, e o schema não tem constraint única de slot — só `@@index([tenantId,doctorId,startsAt])` (schema.prisma:278), não `@@unique`. Duas requisições concorrentes (ou até uma sozinha) reservam o mesmo horário. A lógica de conflito existe (`packages/core/src/agenda/availability.ts` com overlap de intervalos) mas só é chamada pelo fluxo de WhatsApp — o caminho da agenda humana não a usa. Integridade operacional, não confidencialidade. Fix: unique/`EXCLUDE gist` no Postgres ou `SELECT FOR UPDATE`+re-checagem. (Gap já documentado no cabeçalho de availability.ts) | fix/B43-app-layer + fix/B43-constraint | **corrigido** (duas camadas). Camada 1: o caminho humano recusa overbooking reusando `isSlotFree`. Camada 2 (04/08): constraint `EXCLUDE USING gist` (tsrange `[)`, `WHERE status NOT IN (CANCELADO,FALTOU)`) aplicada — garantia dura contra corrida (23P01→erro amigável). Pré-requisito de dados resolvido: o banco dev+prod tinha 7 pares sobrepostos (dado de teste); cancelados os 5 mínimos (mantendo a mais antiga de cada grupo, nunca apagados — retenção), a constraint aplicou. Regressão appointment-overlap.test.ts 7/7 |
| B44 | 2026-08-03 | 🟡 | scribe/IA | SPEC-WEB-SITE 5.1 (cat 10) · follow-up conhecido | `reprocessImportedRecord` não tem cap por REGISTRO. O débito de franquia `ai_imports` é idempotente por `importedRecordId` (não re-debita a franquia), MAS o worker roda `buildLLM().structure()` a cada reprocess → custo REAL de crédito de IA a cada disparo. Rate-limit é só 10/min por usuário (`imported-records.ts:379`), sem teto total. Insider/sessão roubada queima crédito de IA em laço (free-tier: o único gasto que dói). Confirmado por código, SEM iterar de verdade (trava do dono). Fix: cap de reprocess por registro (ex.: máx N ou backoff persistido) | fix/B44-reprocess-cap | **corrigido** (teto de 3 por registro via `registerAiImportRetry`, reusa AiUsageEvent com upsert incrementando quantity; sem migration) |
| B45 | 2026-08-03 | 🟡 | site/anti-spam | SPEC-WEB-SITE 5.2 alvo 9 | Rate-limit do formulário de contato do `apps/site` usa Map em memória (`apps/site/lib/rate-limit.ts`, 3/10min por IP) — por instância em serverless, e contornável por rotação de IP. Impacto: só spam na caixa de contato (não clínico), por isso 🟡 baixo. Header injection no e-mail foi verificado e é NÃO explorável (e-mail validado por Zod `.email()`, transporte Resend JSON API — não SMTP cru; corpo é texto). Honeypot presente e correto | fix/B45-site-antispam | **corrigido** (token de tempo-mínimo-de-preenchimento assinado por HMAC, stateless, sem serviço novo; Map continua como barreira secundária). ⚠️ Setar `CONTACT_FORM_SECRET` em prod (o fallback é público) |
| B46 | 2026-08-04 | 🟡 | banco/RLS (DRIFT, não bug de código) | AGENTS invariante 3 · follow-up do B41 | **Divergência estado real × versionado**, não bug: o banco tinha a policy `tenant_isolation` no `ShareAccessLog` que NENHUMA migration criava (achado no B41, provado por 42501). Consequência (não sintoma): num banco reconstruído das migrations a proteção somia em silêncio — `withTenant` seguiria ok, sem a rede embaixo. Prisma não pega (modela tabela/coluna, não policy). Auditoria completa de `pg_policies` × 11 migrations de RLS: **era o único drift** — nada removido, nada nega-tudo, todas com FORCE. dev e prod são o MESMO banco Neon (papel difere) | fix/B46-drift-rls (migration `20260804020000_sharelog_rls_drift`) | **corrigido** (migration idempotente DROP IF EXISTS+CREATE; no-op no banco atual, protege rebuild; comentário superado de `20260803000000_suporte:108` corrigido no header da nova — o arquivo aplicado não se edita, muda checksum) |
| B47 | 2026-08-04 | 🟡 | admin/provisionamento | SPEC-admin US1 (D1: conta de admin só nasce por script) | `apps/admin/scripts/create-admin-user.mjs` **não consegue mais criar conta**: grava `failedVerificationCount: 0` em `AdminTwoFactor`, campo que NÃO existe no `schema.prisma:1582-1593` (o model tem só id/secret/backupCodes/userId/verified). Prisma recusa com `Unknown argument`, e o script aborta sem persistir nada (é transacional — não deixa AdminUser órfão). Causa provável: atualização do plugin `twoFactor` do better-auth trouxe o campo novo e o schema local não acompanhou. Achado ao tentar provisionar uma conta para a verificação visual do sprint 1 do design system; NÃO afeta quem já tem conta, e por isso 🟡 e não 🔴 — mas hoje **não existe caminho para criar o primeiro admin num ambiente novo**, o que trava o deploy do painel em qualquer banco limpo. Fix: adicionar `failedVerificationCount Int @default(0)` ao model (migration aditiva) ou remover o campo do script, conforme o que o better-auth em uso realmente espera no login — decidir olhando a versão do plugin, não por tentativa | `20260805000000_admin_2fa_lockout` | **corrigido (05/08)** — ⚠️ **duas correções ao diagnóstico original**. (1) **Severidade errada**: "NÃO afeta quem já tem conta" é falso — o lockout do plugin vem LIGADO por padrão (`enabled ?? true`, 10 tentativas/900s) e `verify-two-factor.mjs` escreve nessas colunas em TODO login com 2FA, não só no erro (`resetTwoFactorFailures` zera as duas a cada verificação BEM-SUCEDIDA). O TOTP correto era aceito e o login falhava na escrita seguinte. Sintoma para quem usa: "o autenticador parou de funcionar" — aponta para o lugar errado. Era 🔴, não 🟡: o painel ficou inacessível para quem já tinha conta desde o bump do B40 (03/08). (2) **Fix incompleto**: faltava `lockedUntil DateTime?`. Corrigir só o `failedVerificationCount` deixaria o login quebrado do mesmo jeito, agora com sintoma mais raro (só no caminho de lock). O plugin declara exatamente duas colunas novas — `schema.mjs` do `two-factor`. ⚠️ **APLICADA SÓ EM DEV.** O comentário dentro do `migration.sql` afirma que "dev e prod são o mesmo banco Neon, então uma aplicação resolve os dois" — isso era verdade quando foi escrito e **deixou de ser em 07/08**, quando produção foi separada para `ep-solitary-paper-acgp34ew` (ver `HANDOFF-SESSAO-07-08.md:50-62`). O arquivo da migration NÃO é editado (mudaria o checksum de uma migration já aplicada); a correção fica aqui. **Aplicada em produção em 07/08/2026** por `pnpm --filter @repo/db migrate:prod ep-solitary-paper-acgp34ew` — confirmado por sonda somente-leitura contra `_prisma_migrations` (linha com `finished_at` preenchido, `applied_steps_count: 1`) e por `information_schema.columns` de `AdminTwoFactor` mostrando `failedVerificationCount` e `lockedUntil` |
| B48 | 2026-08-04 | 🟡 | admin/busca de clientes | SPEC-ADMIN-OPERACAO sprint 1 (baseline de listagem) | A busca de `/clientes` compara texto LITERAL, e isso erra em dois casos previsíveis num produto onde quase toda organização se chama "Clínica X". **(a) Acento**: `ILIKE` é case-insensitive, não accent-insensitive — medido no banco de dev, "clinica" alcança 13 de 20 organizações e "clínica" alcança 16; nenhum dos dois alcança as 20. **(b) CNPJ**: o campo é gravado com pontuação, então `00.000.000/0001-00` acha e `00000000000100` não — e o operador digita do cadastro dele, sem pontuação. Achado pelo gate `testar-sistema:features` do sprint 1, com sondas somente-leitura no banco de dev. Fix exige decisão de banco, não de código: extensão `unaccent` + índice de expressão, ou coluna normalizada mantida por trigger/aplicação (e, para o CNPJ, guardar só dígitos). Fica fora do sprint 1 de propósito — é mudança de schema, e o sprint é de design system. O escape de curinga (`%`/`_`), que era o problema URGENTE da mesma área, JÁ foi corrigido (`apps/admin/lib/like-escape.ts`) | `20260807000000_organization_search_key` (branch `feat/admin-s7-busca`) | sprint 7 (D58) | **corrigido (07/08)** — coluna `searchKey` derivada de nome+slug+CNPJ, preenchida por extensão do Prisma Client (`packages/db/src/client.ts`), com o normalizador em `packages/db/src/search-key.ts` e backfill na migration. Sem trigger e sem `unaccent`, como a D58 decidiu. **Medido no painel autenticado depois do fix** (22 clínicas no dev): `clinica` = 13 e `clínica` = 13, **conjuntos idênticos** — contra os 11 vs 10 de antes; CNPJ com e sem pontuação devolvem o mesmo conjunto; `?q=%` e `?q=_` = 0. ⚠️ Os números do registro original (13 de 20 / 16 de 20) são de 04/08, com outro seed. **Aplicada em produção em 07/08/2026** (mesmo deploy do B47, `pnpm --filter @repo/db migrate:prod ep-solitary-paper-acgp34ew`) — confirmado por sonda somente-leitura: a migration aparece em `_prisma_migrations`, `organization.searchKey` e o índice existem, e zero das organizações de produção (0 clínicas reais ainda) tem a chave nula |

| B49 | 2026-08-04 | 🔵 | admin/densidade da tabela | SPEC-ADMIN-OPERACAO sprint 1 · sprint 5 (redesenho) | A lista de clientes tem 7 colunas e largura intrínseca real de **927px** — a `minWidth="44rem"` (704px) do componente é letra morta. No layout real (sidebar de 290px a partir de `lg`), um notebook de 1024px rola **243px na horizontal**; em 1280px não rola. O scroll é tratado (`role="region"` + `tabIndex` + `aria-label`, alcançável por teclado), mas "scroll horizontal como padrão no MacBook Air" é o que a skill `design-dashboards` manda evitar. Fix: esconder Próxima cobrança ou Membros abaixo de `xl` — exige uma prop de breakpoint no `TableCell` (hoje só existe `mobile="hidden"`, que é o corte em 640px). Achado pelo gate `conserta-design-ruim` do sprint 1, medido no DOM. Não corrigido no sprint 1 porque escolher QUAL coluna cai é decisão de densidade, e o sprint 5 é o redesenho que vai fazer essa escolha para o painel inteiro | `feat/admin-s5-redesign` — prop `from` no `TableCell`/`TableHead` (`packages/ui/src/table.tsx`), mudança ADITIVA de design system: default idêntico ao anterior, `apps/web` intocado. Abaixo de `xl` (1280px) somem **Membros** e **Cadastro**; ficam Cliente · Plano · Status · Próxima cobrança. Consequência tratada: o `SortSelect` passou de `sm:hidden` para `xl:hidden`, senão ordenar por cadastro ficaria inalcançável entre 640 e 1280px. A sidebar também caiu de 290 para 240px em `lg`, devolvendo ~50px à área de conteúdo | **corrigido (10/08)** — ⚠️ a largura resultante (~660px estimados contra ~686px úteis em 1024px) é **aritmética, não medição no DOM**: a verificação em navegador exige sessão autenticada e continua pendente |

| B50 | 2026-08-06 | 🟡 | admin/mobile · nav do painel | SPEC-ADMIN-OPERACAO sprint 2 · sprint 5 (redesenho) | O nav do painel foi de 3 para 4 itens no sprint 2, e em 375px a tira horizontal (`overflow-x-auto` + `min-w-max`, não quebra linha) passou a somar ~421px contra 343px úteis: **"Avisos" — o item deste sprint — nasce ~78px fora da tela, sem nenhuma pista de que a tira rola.** Achado pelo gate `conserta-design-ruim`. Não corrigido no sprint 2 porque a tira é a moldura de TODO o painel e o sprint 5 é o redesenho das 6 telas. Fix sugerido: máscara de gradiente na borda direita do container de scroll (afordância de "tem mais"), ou quebrar em duas linhas abaixo de `sm`. ⚠️ **AGRAVOU NO SPRINT 3 (07/08/2026), medido no DOM com o CSS real:** com o 5º item ("Suporte") a tira vai a **524px contra os mesmos 343px úteis — 181px fora da tela**, contra 77px com quatro (a medição de 4 itens reproduz o número original deste bug, o que valida o método). Na prática: "Avisos" (96px) fica INTEIRO fora, e de "Suporte" (105px) sobram ~20px visíveis. O sprint 3 **não corrigiu de propósito** — o B57 reclassificou o fix desta linha como paliativo sobre o padrão errado, e a decisão é do sprint 5; aqui só se mediu e registrou. A conta também confirma o teto que o B57 antecipou: bar de app comporta ~5 itens, e o painel já está nos 5 | `feat/admin-s5-redesign` — junto com o B57, e **não** pela máscara de gradiente que esta linha sugeria | **corrigido (10/08)** — ver B57 |

| B51 | 2026-08-06 | 🔵 | design system · vazamento de CSS em menu | SPEC-ADMIN-OPERACAO sprint 2 | `packages/ui/src/dropdown-menu.tsx:43` traz `[&_svg]:size-4 [&_svg]:text-muted`. É seletor **descendente** — especificidade (0,1,1) — então ele vence o `size-3.5`/`currentColor` aplicados no PRÓPRIO ícone de qualquer conteúdo composto colocado dentro de um item de menu (0,1,0). Apareceu no `AnnouncementItem`: cinza e 16px no sino, colorido e 14px na prévia do painel — o mesmo componente com dois desenhos, quebrando a invariante que o sprint 2 pôs por escrito (a prévia tem de ser a entrega). Sintoma já conhecido nesta base: `app-shell.tsx:939, 967, 1037` escrevem `[&_svg]:text-primary`/`text-danger` só para vencer esse `text-muted`. **Mitigado no sprint 2 com `!size-3.5 !text-current` no `announcement-item.tsx`** — escopado, funciona, mas é sintoma. Fix de raiz: `[&_svg]` → `[&>svg]`, que escopa o padrão ao ícone próprio do item. Não aplicado: são 24 usos em 6 arquivos e exige varredura por svg aninhado | — | **aberto** — dono: `frontend-developer` |

| B52 | 2026-08-06 | 🔵 | web/sino · escala tipográfica | SPEC-ADMIN-OPERACAO sprint 2 | O sino do `apps/web` entrega corpo de texto a **12px** (`text-xs`) — tanto o aviso de plataforma quanto a notificação da clínica, que já era assim. Fora da escala do DS: o menor corpo é `small`/14px, e `overline`/12px é eyebrow em caixa alta. O §4.1 nomeia o público como "médico de 50+, alguns com baixa visão, no celular". Achado pelo gate `conserta-design-ruim`. **Não corrigido no sprint 2 de propósito: metade da correção é pior que nenhuma** — mexer só no aviso o deixaria tipograficamente divergente da notificação irmã, no mesmo menu. É uma passada única nos dois | `feat/admin-s5-redesign` — `apps/web/components/dashboard/app-shell.tsx`: corpo da notificação da clínica e do estado vazio de `text-xs` para `text-small` (14px). O carimbo de tempo continua em 12px de propósito — ali o papel É de metadado, e o `AnnouncementItem` faz igual | **corrigido (10/08)** — ⚠️ a previsão do bug tinha se cumprido: o `AnnouncementItem` (o aviso de plataforma, no MESMO menu) já estava em `text-small`, e a notificação irmã ficou 2px menor. Era exatamente a "meia correção" que esta linha alertava. `test/sino-avisos.test.tsx` verde (15 testes) |

| B53 | 2026-08-06 | 🔵 | design system · pílula neutra na zebra | SPEC-ADMIN-OPERACAO sprint 1 · sprint 2 | `packages/ui/src/badge.tsx:15` usa `bg-surface-2` na variante `neutral`, que contra `--table-zebra` dá **1,03:1 (claro) / 1,04:1 (escuro)**. Como a coluna "Tipo" de `/avisos` usa `neutral` em 100% dos casos, metade das linhas mostra pílula e metade mostra o que parece texto solto. Não é falha WCAG (o texto carrega a informação), é ritmo visual quebrado. Componente do sprint 1; achado no sprint 2 | `feat/admin-s5-redesign` — `badge.tsx:15`: a variante `neutral` sai de `bg-surface-2` (o token de que a zebra é DERIVADA) e passa para a mesma construção das irmãs, `color-mix(in srgb, var(--muted) 18%, var(--surface))` | **corrigido (10/08)** — medido com `contrast_check.py`: pílula × zebra 1,03 → **1,19** (claro) e 1,04 → **1,29** (escuro); pílula × surface 1,06 → 1,28 e 1,10 → 1,41; texto na pílula 7,32:1 e 7,10:1. Hairline foi medida e DESCARTADA: `--border` contra a zebra dá 1,10 / 1,21 — um traço quase tão invisível quanto o problema |

| B54 | 2026-08-06 | 🟡 | admin/fuso do editor de avisos | SPEC-ADMIN-OPERACAO sprint 2 | Duas réguas de fuso na MESMA tela: o editor converte o `datetime-local` pelo fuso do **navegador** (`getTimezoneOffset`) e a tabela formata com `timeZone:"America/Sao_Paulo"` fixo. Operador fora do Brasil digita 14h e lê outro horário na linha logo abaixo. Achado pelo gate `testar-sistema:features`. Hoje é latente (a operação é toda no Brasil) e vira real no primeiro admin em outro fuso. Fix: escolher UMA régua — o fuso da Zyma é o certo, porque é o dele que a janela do aviso significa — e rotular o campo com ela | — | **aberto** — dono: `fullstack-developer` |

| B55 | 2026-08-06 | 🟡 | banco/produção · GRANTs do admin nunca aplicados | SPEC-ADMIN-OPERACAO (D6) | `packages/db/prisma/sql/grant-admin-write.sql` **nunca foi executado contra banco nenhum**: a role `zyma_admin` não existe (confirmado por `pg_roles` no dev, onde o painel conecta como `neondb_owner`). É dívida pré-existente e consciente (o arquivo é artefato de produção, D5/D6), mas o sprint 2 **acrescentou linhas nele** (`GRANT SELECT, INSERT, UPDATE ON "Announcement"` e `GRANT SELECT ON "AnnouncementRead"`) — e um erro de digitação ali só apareceria no dia do corte para produção, com o painel cego. Achado pelo gate `testar-sistema:features`. Fix: rodar o arquivo contra um banco descartável no CI, junto do `check-app-write-grants.mts` | `20260806010000` + provision-*.sql | **corrigido (07/08)** — aplicado no banco de PRODUÇÃO novo (`ep-solitary-paper`, criado no mesmo dia ao separar dev de produção). O `check-app-write-grants.mts` provou os quatro muros: `PlanEntitlement`, `TenantEntitlementOverride`, `PlanPricing` e `Announcement` com SELECT e sem escrita para o `zyma_app`. É a primeira vez que o arquivo roda contra um banco. ⚠️ **Dois bugs do provisionamento só apareceram aqui**, porque em dev o papel sempre nasceu pelo ramo CREATE: o ramo ELSE fazia `ALTER ROLE … NOSUPERUSER` (que o owner do Neon não pode) e **não definia senha nenhuma** — deixaria um papel com LOGIN que não conecta. Corrigidos no mesmo dia; a senha passou a viver num `DECLARE`, um lugar só. |

| B56 | 2026-08-07 | 🟡 | admin/mobile · densidade do modo card | SPEC-ADMIN-OPERACAO sprint 2 · sprint 5 (redesenho) | O modo card da tabela (usado abaixo de `sm`) é uma **transposição mecânica**, não um desenho de mobile: `thead` some, cada `tr` vira bloco e cada `td` vira uma linha rótulo/valor. Consequência medida em 320px na tela `/avisos`: cada aviso ocupa ~11 linhas — título, corpo, e SEIS pares (ESTADO, TIPO, JANELA, QUEM RECEBE, CLÍNICAS ALCANÇADAS, LEITURAS) — mais as ações. Cabem menos de dois registros na tela, e o operador rola muito para comparar dois avisos, que é justamente o que a tela existe para permitir. A causa é a mesma do B49 por outro eixo: **a tabela não tem noção de qual coluna importa**, então o desktop rola na horizontal e o mobile empilha tudo na vertical. Achado pela conferência visual autenticada do dono (07/08) — a que o `evaluator` do sprint 2 registrou como nunca executada. Fix: o card precisa eleger 2 ou 3 campos e esconder o resto atrás de expandir/detalhe, o que exige a mesma prop de breakpoint no `TableCell` que o B49 pede. Fica para o sprint 5 pelo mesmo motivo do B49: escolher O QUE aparece é decisão de densidade do painel inteiro, não de uma tela | `feat/admin-s5-redesign` — a MESMA prop `from`/`mobile` do B49. O card elege os campos por tela: `/avisos` fica com Aviso · Estado · Tipo · Janela · ações (saem Quem recebe, Clínicas alcançadas e Leituras); `/suporte` com Chamado · Status · Espera · Responsável (saem Categoria e Mensagens); `/clientes` perde Membros | **corrigido (10/08)** — células renderizadas no card: `/avisos` **8 → 5**, `/suporte` 6 → 4, `/clientes` 5 → 4. ⚠️ As "~11 linhas" do registro original incluem quebra de linha em 320px, que só se mede em navegador — a contagem acima é de células, que é o que dá para afirmar sem sessão |

| B57 | 2026-08-07 | 🟡 | admin/mobile · padrão de navegação | SPEC-ADMIN-OPERACAO sprint 5 (redesenho) · engloba o B50 | Abaixo de `lg` a sidebar do painel vira uma **tira horizontal rolável no topo** (`overflow-x-auto` + `min-w-max`). O dono, na conferência visual de 07/08, apontou que o padrão esperado é **navegação por abas de aplicativo**, não uma barra superior que rola de lado. ⚠️ **Isto reclassifica o B50**: aquele bug registra o SINTOMA (com 4 itens, "Avisos" nasce ~78px fora da tela) e sugere como fix uma máscara de gradiente na borda — afordância de "tem mais para o lado". Com o B57 aberto, essa correção passa a ser **paliativo sobre o padrão errado**: não se acrescenta pista de rolagem a uma tira que não deveria rolar. Quem pegar o B50 antes do sprint 5 deve ler este primeiro. O padrão de abas também tem teto próprio (bar de app comporta ~5 itens; o painel tem 4 e ganha mais a cada sprint), então a decisão do sprint 5 precisa cobrir o que acontece no 6º item — não só trocar tira por abas | `feat/admin-s5-redesign` — **DRAWER**, não tab bar, e a máscara de gradiente do B50 NÃO foi feita. `padroes-ui/shell-e-navegacao.md` põe teto de 5 itens em tab bar mobile e registra que a Apple desaconselha a aba "Mais"; `design-dashboards/mobile.md` diz textualmente *drawer para admin usado ocasionalmente no celular*. Novo `packages/ui/src/sheet.tsx` (Radix Dialog lateral) + `admin-drawer.tsx`; a variante `horizontal` do `AdminNav` deixou de existir | **corrigido (10/08)** — a pergunta do 6º item fica respondida por construção: drawer não tem teto, e a aba Financeiro (A7) entra sem reforma. O `Sheet` herda o mecanismo do B75 e entrou no lock de `axe-core` (`packages/ui/test/a11y.test.tsx`) |

| B58 | 2026-08-07 | 🔵 | design system · rodapé de paginação | SPEC-ADMIN-OPERACAO sprint 1 (componente) · revelado pelo sprint 7 | `packages/ui/src/pagination.tsx:90` escreve `· {total} {label} no filtro` sempre que recebe `total`, **haja filtro ou não**. Em `/clientes` sem nenhum recorte o rodapé afirma "22 clientes no filtro", e o cabeçalho da mesma tela — que sabe distinguir — diz só "22 clientes" (o `no recorte atual` só entra quando há recorte, `clientes/page.tsx:84`). Duas afirmações diferentes sobre o mesmo número, a 400px de distância. **Não é defeito novo: é do sprint 1 e estava INALCANÇÁVEL** — com 50 por página e 22 clínicas a `<Pagination>` nunca renderizava nesta base. O sprint 7 (10 por página) a fez aparecer em toda visita, e com ela o texto. Fix: o componente recebe do chamador se há recorte (a tela já calcula `temRecorte`), ou o rótulo vira neutro ("de 22"). Não corrigido no sprint 7 de propósito — é componente compartilhado do design system, e mexer no texto dele alcança `/avisos` também | `pagination.tsx` ganhou a prop `filtered` (default `true`, preservando quem já chamava), e os três call-sites do painel a passam com o `temRecorte` que a tela já calculava | **corrigido — e já estava, antes do sprint 5.** Auditado em 10/08: a prop existe no componente e é passada em `clients-pagination.tsx:57`, `announcements-pagination.tsx:60` e `support-pagination.tsx:56`, com a régua certa (`page > 1` NÃO conta como recorte — folhear não é filtrar). O que estava defasado era ESTE registro, não o código. A paginação de cupons é componente próprio e não usa a `<Pagination>` compartilhada |

| B60 | 2026-08-07 | 🟡 | admin/suporte · e-mail de resposta em produção | SPEC-ADMIN-OPERACAO sprint 3 (3.3) · SPEC-WEB-SITE 4.3 | O aviso "o suporte respondeu" **não sai quando o painel corta para produção**, e o modo de falha estava descrito errado. `resolverDestinatario` (`packages/db/src/support-reply.ts:280`) lê `user.email` com o cliente BASE — no `apps/web` isso roda como `zyma_app` e funciona; desde que a transação foi movida para `packages/db` (sprint 3), a MESMA função roda também sob a conexão do painel, e `grant-admin-write.sql` não concede `SELECT ON "user"` ao `zyma_admin` (ausência deliberada: conceder a tabela inteira fura a invariante 7 do AGENTS). ⚠️ **A correção que este gate traz é sobre o COMPORTAMENTO, não sobre o GRANT** (esse é do gate `verificar-seguranca:full`, que documentou a pendência no próprio SQL): o comentário de lá afirma que a leitura negada "o domínio trata como autor fora da clínica e registra o motivo". **Não é o que acontece.** GRANT negado não devolve vazio, LANÇA — o `Promise.all` de `resolverDestinatario` rejeita, a exceção passa por FORA de `entregarAvisoDeResposta` (que nunca chega a rodar) e cai no `try/catch` de `agendarEnvioDoAviso`. O resultado é um evento de FALHA no Sentry com `attempt: 0` ("nem cheguei a tentar enviar"), e **não** existe o `log.suporte.info` com `reason: autor_fora_da_clinica`. Numa investigação isso é a diferença entre procurar em log de info e procurar em alerta — a primeira hora do incidente. A invariante segue de pé em qualquer dos dois casos: mensagem, `Notification` e trilha ficam gravadas e o admin recebe `{ ok: true }`. Provado em `apps/web/test/support-falhas-provedor.test.ts` §7 (3 testes, com o `prisma.user.findUnique` lançando `permission denied`) | — | **aberto** — dono: decisão do dono no GRANT (view `support_reply_recipient` × `GRANT SELECT ON "user"`, as duas saídas registradas em `grant-admin-write.sql`); o comportamento já está travado por teste |

| B61 | 2026-08-07 | 🟡 | design system · `Alert` sem variante de aviso | SPEC-ADMIN-OPERACAO sprint 3 (3.3) | O MESMO sinal de SLA muda de cor entre as duas telas do sprint. Na fila (`support-table.tsx:81,111`) o chamado esquecido é âmbar: borda `border-l-warning` de 4px (medida contra o card — **9,97:1** no escuro, **3,25:1** no claro) e texto `text-warning-strong` (**9,97:1** / **5,91:1**). No detalhe (`suporte/[ticketId]/page.tsx:142`) o mesmo aviso usa `<Alert>` sem variante, e o `alertVariants` de `packages/ui/src/alert.tsx:11` só tem `default` e `destructive`: sai uma caixa `bg-surface-2` com ícone e texto na cor do corpo — medido `rgb(241,245,239)` de fundo e título a 15,49:1, ou seja, **cinza**. Não é falha WCAG (forma + ícone + texto carregam a informação nas duas telas, e por isso não é 🔴), é fidelidade ao DS: os tokens `--surface-warning` e `--warning-strong` existem exatamente para isto e a `theme.css:35` já registra "o mesmo color-mix repetido em 3 telas, agora nomeado". Achado pelo gate `conserta-design-ruim` do sprint 3, medido no DOM nos dois temas. **Não corrigido no sprint 3 de propósito:** a regra do prompt proíbe criar variante nova de componente de `packages/ui`, e um `className` âmbar no call-site é justamente o remendo que a variante viria substituir — e que divergiria dela no dia em que ela existir. Fix: variante `warning` no `alert.tsx` (`bg-surface-warning`, `border-warning/40`, `text-warning-strong`, `[&>svg]:text-warning-strong`), depois `<Alert variant="warning">` nas 3 telas que hoje improvisam | — | **aberto** — dono: `frontend-developer` (ou o sprint 5, que redesenha as 6 telas) |

| B62 | 2026-08-07 | 🔵 | design system · `AlertTitle` é `<h5>` fixo | SPEC-ADMIN-OPERACAO sprint 3 (3.3) | `packages/ui/src/alert.tsx:39` renderiza `<h5>` sem prop de nível. Em `/suporte/[ticketId]` com o destaque de SLA aceso a ordem de títulos da página fica **h1 → h5 → h2** e o axe-core 4.12.1 reprova `heading-order` (impacto `moderate`, 1 nó, tag `best-practice` — **não** é violação WCAG, e por isso 🔵). Diferente das outras telas do painel, aqui o Alert aparece em estado NORMAL de leitura, não só no ramo de erro: quem navega por títulos com leitor de tela pula do título do chamado para um h5 e volta para o h2 do contexto da clínica. Fix: `AlertTitle` aceitar `as`/`level` (padrão `h2` dentro do fluxo, ou `<p role="heading" aria-level>`), com varredura nos 20+ usos. Achado pelo gate `acessibilidade` do sprint 3 (axe nas duas telas × dois temas × estados) | — | **aberto** — dono: `frontend-developer` |

| B63 | 2026-08-07 | 🟡 | design system · `Select` aberto quebra `aria-hidden-focus` | SPEC-ADMIN-OPERACAO sprint 1 (componente) · medido no sprint 3 | Com QUALQUER `Select` de `packages/ui/src/select.tsx` aberto, o axe-core 4.12.1 acusa **`aria-hidden-focus` (impacto `serious`)** — o `hideOthers` do Radix marca o resto da página com `aria-hidden="true"` e deixa focáveis lá dentro. Medido: **6 nós** em `/suporte` e **7 nós** em `/avisos` (sprint 2), o que confirma que **não é defeito do sprint 3** — é do componente, e vale para as 6 telas do painel desde o sprint 1. Junto vêm `region` e `page-has-heading-one` (ambos `moderate`), pelo mesmo motivo: com a página inteira sob `aria-hidden`, o `<h1>` e os landmarks somem da árvore. Contraprova útil: com o `AlertDialog` aberto, na mesma tela, o axe dá **zero** violações — ou seja, o `Dialog` do Radix trata o fundo direito e o `Select` não. ⚠️ Na prática o teclado não alcança o fundo (Tab fecha o popover) e o Esc devolve o foco ao gatilho — verificado —, então o risco real é para leitor de tela e para qualquer auditoria automatizada, que vai reprovar todas as telas. Fix: `inert` no container da aplicação enquanto o popover está aberto, ou atualizar `@radix-ui/react-select`. Achado pelo gate `acessibilidade` do sprint 3 (axe rodado COM o popover aberto — o sprint 2 rodou só com ele fechado, e por isso passou) | — | **aberto** — dono: `frontend-developer` |

| B64 | 2026-08-07 | 🟡 | admin/suporte · o diálogo de fechar abre sem o foco | SPEC-ADMIN-OPERACAO sprint 3 (3.3) | Resíduo do 🔴 corrigido no gate `acessibilidade` (ver `ticket-actions.tsx`). O diálogo "Fechar este chamado?" é aberto de dentro do `onValueChange` de um `Select` — nenhuma outra tela do painel faz isso —, e aí dois `FocusScope` do Radix disputam: o do diálogo foca "Cancelar" na montagem, o do Select devolve o foco ao gatilho depois, num agendamento próprio. Medido com teclado (abrir o seletor, descer até "Fechado", Enter): **sem** o adiamento de um tick, **0 de 4** aberturas levaram o foco para dentro do diálogo — ele fica no gatilho, ATRÁS do overlay; **com** o adiamento, **4 de 5**. A que falha é sempre a **PRIMEIRA abertura depois de carregar a página** (reproduzida em recarga limpa), porque o popover do Select monta e se posiciona pela primeira vez e o restauro dele chega ainda mais tarde. O fechamento já está resolvido e é determinístico: em 100% das medições o foco volta ao gatilho do seletor, nunca ao `<body>`. Fix de raiz (fora do escopo de polish, porque muda o desenho da ação): tirar "Fechar" do seletor e dar a ele um botão próprio com `AlertDialogTrigger`, que é o caminho para o qual o primitivo foi feito — o `triggerRef` do Radix passa a existir e a disputa some. ⚠️ Medição feita com `requestAnimationFrame` emulado (`setTimeout` de 16ms), porque o painel do navegador desta sessão não compunha quadros; confirmar num navegador de verdade antes de fechar | — | **aberto** — dono: `frontend-developer` |

| B66 | 2026-08-09 | 🟡 | design system · `--input-border` sobre `--bg` (contraste de componente) | SPEC-ADMIN-OPERACAO sprint 4 (gate `acessibilidade`) · vale para **todas** as listas do painel | A borda de campo **reprova WCAG 1.4.11** (contraste de componente de interface, piso **3:1**) quando o campo fica sobre o fundo da página, e **só no tema claro**. Medido e reconferido de forma independente a partir de `packages/ui/src/styles/theme.css`: claro `--input-border` **#5ba180** (`:53`) sobre `--bg` **#f7faf5** (`:14`) = **2,91:1** ❌; o mesmo par sobre `--surface` #ffffff = **3,06:1** ✅; escuro `--input-border` **#42715c** (`:150`) sobre `--bg` #0c100e = **3,42:1** ✅ e sobre `--surface` #181d19 = **3,05:1** ✅. Ou seja: **três dos quatro cruzamentos passam, e os que passam passam raspando** — a margem inteira do token é de 0,06. **Causa raiz:** o token foi calibrado contra `--surface` no Épico 25, e as barras de filtro/busca das listagens ficam sobre `--bg`, que é o cruzamento que ninguém mediu na calibração. Não é defeito do sprint 4 — a seção de cupons só foi onde o problema ficou visível; qualquer tela do painel com campo fora de card tem o mesmo. Fix: **escurecer `--input-border` no tema claro** até folga real sobre `--bg` (e reconferir os outros três cruzamentos, porque o escuro está com 0,05 de sobra sobre `--surface`). Não corrigido no sprint 4 porque mexer em token do DS afeta as 6 telas e os dois temas de uma vez — é decisão de design system, não de polish de sprint | `feat/admin-s5-redesign` — `theme.css:52` e `:150`. Claro `#5ba180 → #559677`, escuro `#42715c → #457761` | **corrigido (10/08)** — os QUATRO cruzamentos reconferidos com `contrast_check.py`, como esta linha exigia: claro×`--bg` **2,91 ❌ → 3,32 ✅**; claro×`--surface` 3,06 → 3,49; escuro×`--bg` 3,42 → 3,71; escuro×`--surface` 3,05 → 3,31. **A folga mínima do tema passou de 0,05 para 0,31.** O escuro mudou sem estar reprovado de propósito: 3,05 era o mínimo exato. O ajuste preserva MATIZ E SATURAÇÃO (feito em HSL) — o `--fix` do script devolveria `#519776`, mais frio e mais saturado, porque desloca os três canais RGB pelo mesmo passo. ⚠️ Este token também pinta a scrollbar do `apps/web` |

| B67 | 2026-08-09 | 🔴 | web/cobrança · laço infinito de server action | Épico 21 (troca de plano) — **fora do escopo do sprint 4**, achado na verificação humana dele | `apps/web/components/ajustes/plan-change-dialog.tsx:53-63` dispara `startTransition` **durante a renderização**, que o React proíbe: "Cannot call startTransition while rendering". O bloco usa o padrão legítimo de *ajustar estado na renderização* (`setLastTarget` como guarda de reentrada, `setPreview(null)` etc.) e pendura um EFEITO nele — a chamada de `planChangePreview`. Estado derivado pode nascer na renderização; efeito não. Consequência medida pelo dono: o guard não segura, e a tela entra em **laço infinito de server action**, uma chamada a cada ~460ms enquanto o diálogo estiver aberto, sem parar sozinha — ele só escapou navegando para outra página. Dois danos, cada um suficiente: (1) o caminho de UPGRADE fica inutilizável — é o fluxo que traz receita; (2) é carga auto-infligida sem teto, e em serverless cada volta é uma invocação faturada, num projeto cujo orçamento é free tier. Fix: mover para `useEffect` com `[target]` na lista de dependências (o `lastTarget` deixa de existir — a dependência faz o trabalho da guarda) e uma flag de cancelamento no cleanup, senão a resposta de um destino antigo pode chegar depois da de um novo e sobrescrever o preview certo. ⚠️ Procurar a mesma forma em outros diálogos: o padrão "carrega quando a prop muda" é copiável, e o guard `check-sabotagem.mjs` não pega esta classe | Carga movida para `useEffect` com `[target]` nas dependências, e o `lastTarget` **removido** — a lista de dependências faz o que a guarda tentava fazer, e manter as duas seria ter duas guardas para a mesma pergunta. Flag de cancelamento no cleanup mata a resposta fora de ordem (o destino abandonado respondendo por último). `if (!target) return` antes do fetch. Os três resets ficaram dentro do efeito **antes** do early return, valendo para qualquer mudança de destino — `target → null` inclusive — porque `preview`, `desativar` e `aceitaPendencia` descrevem UM plano: o consentimento de “esse trabalho fica preso” não se herda entre destinos, e resetar também no fechamento evita que reabrir pinte um frame com os números da sessão anterior (o `Dialog` não tem animação de saída, então nada pisca). O preview saiu do `startTransition`: `pending` passa a significar uma coisa só — a confirmação em voo. Regressão em `apps/web/components/ajustes/plan-change-dialog.test.tsx`, 5 casos, todos por **contagem exata** (um teste que só afirmasse `toHaveBeenCalled()` passaria no laço): 1 chamada e **continua 1** depois de 5 flushes; 2 ao trocar de destino, com o argumento certo; 0 com `target: null`; resposta fora de ordem resolvendo o destino abandonado DEPOIS do atual, afirmando o preço do atual na tela; e as escolhas zeradas na troca. Um dos casos afirma que o React **não emitiu** “Cannot call startTransition while rendering” — trava a causa, não só o sintoma | **corrigido** (`useEffect [target]` + flag de cancelamento; `lastTarget` removido; 5 testes, e **4 deles reprovam o código antigo** — contraprova rodada). Varredura de irmãos: **nenhum** outro `startTransition` fora de handler/efeito em `apps/web` + `apps/admin`; os 6 blocos guardados no render que existem (`transaction-dialogs.tsx`, `finance-settings.tsx`, `team-client.tsx`) só fazem `setState` derivado PURO — padrão legítimo, ficam. ⚠️ **NÃO verificado no navegador**: `/ajustes/cobranca` exige login e o agente não digita senha — falta confirmar no log do servidor **1 chamada por clique**. ⚠️ Nenhuma regra de ESLint desta stack pega a classe: o plugin instalado é `eslint-plugin-react-hooks` 5.2.0 (só `rules-of-hooks` + `exhaustive-deps`), e mesmo na v7 as candidatas não servem — `react-hooks/set-state-in-render` **isenta explicitamente** o bloco guardado (é o padrão sancionado) e `react-hooks/purity` só conhece imprevisíveis embutidos (`Math.random`, `Date.now`). Quem denuncia é o React em runtime |

| B68 | 2026-08-09 | 🟡 | web/financeiro · diálogo reabre com dado velho | Épico de financeiro — achado na **varredura de irmãos do B67**, não é da mesma classe | Os cinco diálogos de financeiro sincronizam os campos com a linha usando uma guarda no corpo do render cuja identidade é **só o `row.id`** (ou `target.id`): `if (row && row.id !== lastId) { setLastId(row.id); … }`. Isso é estado derivado puro — o padrão legítimo, e **não** é o defeito do B67 (não há efeito pendurado nele). O defeito é a **identidade escolhida**: editar uma linha, salvar, e reabrir **a mesma** linha não ressincroniza nada, porque `row.id === lastId` continua verdadeiro e o componente segue montado. A pessoa vê os valores da sessão de edição anterior em vez dos valores que o servidor acabou de gravar — e se salvar de novo, **regrava o dado velho por cima do novo**. Não corrompe silenciosamente (os campos ficam visíveis na tela), mas é dado velho apresentado como atual num módulo que mexe em dinheiro. Ocorrências: `apps/web/components/financeiro/transaction-dialogs.tsx:313` e `:461`, `apps/web/components/financeiro/finance-settings.tsx:405`, `:535` e `:635`. ⚠️ Só duas das cinco foram lidas em detalhe na varredura; as outras três foram identificadas pelo padrão e precisam de confirmação individual. Fix provável: incluir na identidade algo que mude quando o dado muda (`updatedAt`, uma versão, ou o próprio conteúdo relevante), **ou** desmontar o diálogo ao fechar (`key` na instância), que resolve os cinco de uma vez e é mais barato de manter que cinco guardas com identidade composta. Escolher entre os dois é decisão de quem conhece o custo de remontagem naquelas telas | — | **aberto** — dono: `frontend-developer` |

| B69 | 2026-08-09 | 🟡 | web/cobrança · a tela fica no plano antigo depois da troca | Épico 21 (troca de plano, 1.3.3/1.3.6) — achado na verificação humana do B67 | `confirmPlanChange` **nunca escrevia `Subscription`**. Quem escreve é o webhook (`apps/web/app/api/webhooks/stripe/route.ts:95`), e o `router.refresh()` do diálogo dispara ANTES dele chegar: relê um banco que ainda tem o plano velho e repinta a mesma tela. Traço do teste do dono, em dev: intenção criada **20:50:04.4**, status `APLICADA` **20:50:07.3**, webhook gravando `plan = PRO` **20:50:10.4** — **janela de 3,1s** em que a UI mostra o plano antigo como se nada tivesse acontecido. Não é limitação de ambiente: o webhook **chega em dev**, só chega tarde; em produção a entrega costuma ser mais lenta e pode entrar em retry, alargando a janela. Agravante estrutural: **só o UPGRADE fica mudo.** No downgrade a intenção fica `PENDENTE`, a página a lê e pinta "Troca agendada" na hora; no upgrade ela vira `APLICADA` no mesmo request, some da query de pendentes e a tela não muda **nada** — quem paga mais é justamente quem fica sem feedback. A copy piorava: "Plano alterado." é pretérito para algo que ainda não aconteceu quando o toast aparece | Escrita **otimista local** no caminho `immediate` (`apps/web/lib/actions/plan-change.ts:257-269`): a action grava `Subscription.plan`/`billingInterval` antes de responder, e o webhook segue sendo a fonte da verdade — confirma ou corrige com o snapshot real no evento seguinte. ⚠️ O risco assumido, registrado em comentário no código: se o Stripe efetivou **parcialmente**, o banco local fica **na frente da verdade** por alguns segundos. Isso só é aceitável porque o webhook não pode corrigir para pior — o `...(snapshot.plan ? … : {})` de `route.ts:125-127` (guarda da D9.2) só sobrescreve quando o snapshot resolveu um plano de verdade, então um miss transitório do cache de `PlanPricing` **não apaga** a escrita otimista. **Se essa guarda cair, esta escrita vira bug de cobrança** — as duas andam juntas. Best-effort: falhar aqui não devolve erro (o Stripe já trocou; mandar a clínica repetir seria pior) e não perde a troca, porque a intenção fica `PENDENTE` e o webhook termina o serviço. Copy nova: **"Plano atualizado. A confirmação da cobrança chega em instantes."** — o plano novo já vale de fato, e a frase não promete que a cobrança fechou. Regressão em `apps/web/test/plan-change-imediato.test.ts`: exercita a action no caminho `immediate` e afirma `Subscription.plan`/`billingInterval` **mudados ao fim da action**, partindo de SOLO/month para CLINICA/year (valores DIFERENTES do inicial — asserção sobre valor que já estava lá passaria no código bugado). Caso-contraparte afirma que o downgrade **não** escreve otimista | **corrigido** — contraprova rodada: com os fixes em stash, **1 de 4 casos reprova** (`expected 'SOLO' to be 'CLINICA'`), exatamente o caso escrito para este bug; os outros dois verdes descrevem comportamento que não mudou. ⚠️ **NÃO verificado no navegador**: `/ajustes/cobranca` exige login e o agente não digita senha |

| B70 | 2026-08-09 | 🔴 | web/cobrança · o upgrade imediato nunca desativa ninguém | Épico 21 (troca de plano, 1.3.4/1.3.6) — achado junto com o B69 | No caminho imediato a intenção ia para `APLICADA` (`apps/web/lib/actions/plan-change.ts:277-284`) **sem aplicar `deactivateUserIds`**. Quem desativa é `applyPendingPlanChange` (`apps/web/lib/plan-change.ts:219-280`), que só age sobre `PENDENTE` — então a intenção fechada pela própria action nunca passava por lá, e o webhook, chegando depois, também não achava nada para aplicar. É alcançável, não teórico: **upgrade com `outcome.kind === "requires_choice"`** — a clínica em excedente que o `findSeatOverage` existe para detectar (SOLO com 12 médicos ativos subindo para CLINICA, teto 10). A validação de `:100-112` **exige** a escolha de quem sai, grava os ids na intenção, o Stripe é cobrado pela contagem reduzida… e ninguém é desativado. Resultado: clínica acima do teto do plano que ela acabou de assinar, pagando por menos assentos do que mantém ativos, com a gestão convicta de que a decisão foi aplicada porque a tela pediu para ela tomar | `applyPendingPlanChange` passa a ser o **dono único** da transição `PENDENTE → APLICADA`, e o caminho imediato o chama em vez de fechar a intenção na mão (`apps/web/lib/actions/plan-change.ts:277-284`). Ganhou o parâmetro `options.intentId` (`apps/web/lib/plan-change.ts:219-280`) para o chamador imediato mirar a intenção que acabou de criar; o webhook segue omitindo, porque só conhece o plano confirmado. **Escolhida a saída limpa em vez do remendo local**: duplicar a desativação nos dois caminhos manteria dois donos da mesma transição — e é exatamente a divergência entre dois donos que produziu este bug. Coube em ~10 linhas, então não houve motivo para preferir o remendo. Efeito colateral corrigido junto: `seatReason` era `downgrade para X` e agora é `troca de plano para X` — com o upgrade também passando por ali, a string antiga viraria mentira no histórico que a tela de cobrança mostra a quem perdeu o assento. Regressão em `apps/web/test/plan-change-imediato.test.ts`: `requires_choice` no caminho imediato (12 médicos ativos, 2 escolhidos) afirmando que os dois **ficaram INACTIVE**, que os outros 10 continuam ativos e que a intenção fechou como `APLICADA`; mais um caso de idempotência provando que o webhook rodando `applyPendingPlanChange` na sequência **não desativa de novo** | **corrigido** — contraprova rodada: com os fixes em stash, **1 de 4 casos reprova** (`expected [ 'ACTIVE', 'ACTIVE' ] to deeply equal [ 'INACTIVE', 'INACTIVE' ]`). Suíte cheia: **323 verdes** em `apps/web` (30 arquivos). ⚠️ **NÃO verificado no navegador** nem contra Stripe real (nenhuma chamada que crie ou modifique recurso) — a prova é de banco dublê. A verificação humana vale a pena porque é o caminho que tira acesso de médico |

| B71 | 2026-08-09 | 🔵 | web/cobrança · o preço do assento sem o caminho para adquiri-lo | Épico 21b (assentos) — reportado pelo dono: *"não vejo uma forma de comprar assentos extras, como é divulgado nas páginas"* | **NÃO era feature faltando.** A investigação nas três frentes (marketing, produto, doc) mostrou que o mecanismo existe inteiro e foi decidido de propósito: não há tela de "comprar assento" porque **o assento nasce do convite**. Convidar médico em `/ajustes/usuarios` faz a action **recusar** sem `acceptExtraCost` (`apps/web/lib/actions/team.ts:174-181`), a UI mostra o diálogo *"Este convite aumenta a sua mensalidade"* com adicional, cobrado agora e nova mensalidade (`team-client.tsx:432-482`), o consentimento vira `AuditLog`, e os hooks `afterAddMember`/`afterAcceptInvitation` (`lib/auth.ts:279-294`) chamam `syncSeats` → `syncQuantity` (`packages/core/src/adapters/stripe-payment.ts:404`), que cria o item "Profissional adicional" no Stripe com proration. O marketing também não prometeu tela nenhuma: `apps/site/app/planos/page.tsx:71` diz *"Cada profissional de saúde além dos inclusos entra como item fixo na mesma fatura"*, que descreve exatamente esse mecanismo. Assento avulso sem pessoa vinculada seria assento fantasma pago e vazio — a decisão está registrada em `docs/overnight/prompt-claude-code-21-planos-entitlements.md:140`. **O defeito é de DESCOBERTA:** `apps/web/app/(app)/ajustes/cobranca/page.tsx:459-472` informa *"Além dos inclusos: R$ 129,00/mês por profissional."* e para aí — os únicos `<Link>` da página apontavam para `/suporte`. A página dizia o preço de uma coisa e não dizia onde adquiri-la, e o dono concluiu que a feature não existia. O caso SOLO (`:475-479`) tinha o mesmo beco: *"troque de plano"* sem link | Ponteiro nas duas frases. A do assento extra ganhou *"Para adicionar, **convide em Usuários** — o custo é confirmado antes"*, linkando `/ajustes/usuarios`; a do SOLO ganhou link para o seletor de plano, que precisou de âncora nova (`id="trocar-de-plano"` no container do `SubscriptionManager`, com `scroll-mt-24`) porque **`#planos` não existia** — a primeira tentativa teria shipado um link morto, que é o mesmo defeito de novo. A menção ao custo confirmado antes é deliberada: sem ela, "convide em Usuários" soa como se o convite cobrasse sem avisar | **corrigido** — nenhuma feature nova, só o ponteiro que faltava. ⚠️ Não verificado no navegador (exige login): falta conferir que a âncora rola até o seletor e que o link aparece só quando `extras === 0` |

| B72 | 2026-08-09 | 🟡 | web/assentos · corrida na conclusão da intenção | Épico 21 · achado pelo `qa-tester` ao escrever a prova de banco do B70 | `applyPendingPlanChange` (`apps/web/lib/plan-change.ts:226-279`) tem janela **TOCTOU** entre o `findFirst` que acha a intenção `PENDENTE` e o `update` que a marca `APLICADA`: o `update` é por `id`, **sem guarda de status**. Duas execuções simultâneas — o caminho imediato do `confirmPlanChange` e o webhook do Stripe chegando no mesmo instante — passam as duas pelo `findFirst`. O estrago é limitado porque a desativação é idempotente em EFEITO (gravar `INACTIVE` sobre `INACTIVE` não muda nada), mas sobram `AuditLog` duplicado de `plan.change_applied` e `seatChangedAt` reescrito, num registro que existe para dizer QUANDO o médico perdeu o assento. O caso de idempotência do B70 é **sequencial** e não cobre isto — foi lido no código e não provado, e o `qa-tester` foi explícito sobre o limite. Fix: trocar o `update` final por `updateMany` condicional em `status: "PENDENTE"` (compare-and-swap) e tratar `count === 0` como "outro já aplicou, não faça nada" | — | **aberto** — dono: `backend-developer` |

| B73 | 2026-08-09 | 🔵 | web/assentos · `lastAdmin` não revalidado na aplicação | Épico 21 · mesmo achado do B72 | A guarda que impede desativar o **último admin** roda em `confirmPlanChange` (`apps/web/lib/actions/plan-change.ts:135`), na porta, e **não** em `applyPendingPlanChange`. No caminho imediato os dois acontecem no mesmo request e a distância é nula. No caminho de fim de ciclo, não: a intenção fica `PENDENTE` por até um mês e só então o webhook a aplica. Se nesse intervalo a equipe mudar e a pessoa nomeada virar o último admin, a aplicação a desativa e a clínica fica **sem ninguém que possa administrá-la**. É coerente com a doutrina de "validação na porta", mas a doutrina pressupõe que porta e aplicação são próximas — aqui elas estão a um ciclo de distância. Fix: revalidar `lastAdmin` no momento da aplicação e pular quem virou último admin, registrando o motivo no `AuditLog` (fail-closed do lado humano, como o `catch` de JSON corrompido já faz) | — | **aberto** — dono: `backend-developer` |

| B74 | 2026-08-09 | 🔵 | web/assentos · escrita fora da transação da própria função | Épico 21 · mesmo achado do B72 | ⚠️ **A PREMISSA ORIGINAL DESTA ENTRADA ESTAVA ERRADA, e a correção importa mais que o bug.** Eu registrei isto como "escrita de tabela de tenant fora do RLS", supondo que `member` fosse coberta. **Não é**: a migration `20260721221656` deixa `member` fora do RLS **por decisão registrada** — *"é tabela da camada de auth, como sempre foi"*. Quem separa as clínicas ali é, e continua sendo, o `organizationId` da cláusula `where`. Não havia buraco de isolamento. O defeito real, menor: `applyPendingPlanChange` fazia três escritas em **dois contextos diferentes** — `member.updateMany` no cliente base, e o par intenção+auditoria sob `withTenant` —, então não havia atomicidade entre desativar e concluir. Mover para uma transação única compra **atomicidade junto do CAS do B72**, não isolamento. Consequência de método: o caso cross-tenant **não reprova por stash**, porque não há diferença de comportamento a medir; a contraprova dele é por **mutação** (removido o `organizationId` do `where`, o teste reprova com o médico da clínica vizinha desativado). Quem ler isto num pentest futuro não deve concluir que falta RLS em `member` | uma transação `withTenant` cobrindo as três escritas, com o CAS primeiro | **corrigido** — com o filtro `organizationId` comentado no código para ninguém removê-lo achando que "o `withTenant` cobre" |

| B75 | 2026-08-09 | 🔵 | ui/acessibilidade · `autoFocus` derrota a devolução de foco | Furo do **B36** — sistêmico, não do financeiro | `AccountDialog` e `CategoryDialog` (`apps/web/components/financeiro/finance-settings.tsx`) usam `autoFocus`, e ao fechar o foco volta para o `<body>` em vez do gatilho — precisamente o defeito que o B36 consertou. Provado por contraste com o `RuleDialog`, no mesmo arquivo, que **não** tem `autoFocus` e devolve o foco certo. ⚠️ **O mecanismo é um grau mais fundo do que eu registrei.** Não é que a captura leia o elemento errado por ordem de commit: o **`onOpenAutoFocus` simplesmente nunca dispara** — o `FocusScope` do Radix pula o bloco inteiro quando o foco já está dentro do container, e com `autoFocus` ele já está. Isso decide o desenho do conserto: **nenhum ponto do ciclo de vida de um ancestral roda antes do `autoFocus` de um descendente**, então o único instante seguro para capturar o gatilho é a fase de RENDER. Não é bug do financeiro — vale para qualquer diálogo com `autoFocus`, e o B36 foi fechado como resolvido sem esse cruzamento ser medido | captura virou componente `null` renderizado como PRIMEIRO FILHO do conteúdo — componente, e não corpo do wrapper, porque o wrapper não remonta quando a tela usa `open={estado}` | **corrigido** — ⚠️ alcance grande: mexe em `packages/ui` e atinge **42 `DialogContent` + 9 `AlertDialogContent` em 37 arquivos**. Nenhum call-site usa `asChild` (que seria o risco real), e as suítes dos três pacotes passam — mas **em jsdom, sem teclado real**. Os 8 diálogos com `autoFocus` fora do financeiro (estoque, pacientes, equipe, modelos de nota, links úteis) **não foram abertos no navegador** |

| B76 | 2026-08-09 | 🔵 | web/financeiro · opção destrutiva fica ligada entre aberturas | Achado colateral do B68, não tocado | `CancelTransactionDialog` só reseta o checkbox *"excluir também as próximas"* no caminho de **sucesso**. Marcar a opção e fechar sem confirmar deixa ela ligada — e ela reaparece marcada na próxima abertura, **em qualquer linha**, inclusive numa transação diferente da que motivou a marcação. É a mesma família do B68 (estado do diálogo sobrevivendo ao fechamento), mas o efeito é pior: a opção que persiste é a destrutiva, e ela apaga lançamentos futuros. Fix: resetar no fechamento, não no sucesso — ou remover o estado local pela mesma remontagem que o B68 adotou | — | **aberto** — dono: `frontend-developer` |


| B77 | 2026-08-09 | 🟡 | web/assentos · a porta aceita ficar sem gestão | Épico 21 · achado ao implementar o B73 | A guarda de `lastAdmin` do `confirmPlanChange` avalia **por pessoa**: `lastAdmin = ehAdmin && adminsAtivos <= 1`. Com **dois** admins ativos, nenhum dos dois é "o último" — então dá para mandar **os dois** no `deactivateUserIds` e a porta aceita, deixando a clínica sem ninguém que possa administrá-la. A guarda responde "esta pessoa é a última?" quando a pergunta certa é "sobra admin depois de tirar TODOS os marcados?". Hoje a invariante se sustenta ponta a ponta porque o `selecionarAlvos` do B73 segura na APLICAÇÃO (o segundo alvo cai no `size <= 1` depois do `delete` do primeiro), mas o desenho é ruim: a porta aceita e a aplicação pula em silêncio, então o usuário confirma uma troca acreditando que os dois saem e descobre depois que um ficou. Fix: a porta avalia o CONJUNTO — contar quantos admins ativos sobram depois de remover todos os alvos, e recusar se for zero, com mensagem que diga qual é o problema | fix/B77-porta-sem-gestao | **corrigido** — a porta passou a contar o CONJUNTO: quantos admins ativos sobram depois de remover TODOS os alvos, recusando se for zero. A contagem vem de `activeAdminIdsOf` (tabela `member`), **não** de `preview.professionals`, e a diferença não é estilo: `professionals` sai dos MÉDICOS, então um admin não-médico (secretária com papel ADMIN) cobre a gestão e não aparece na lista. Contar dali subcontaria os admins e passaria a **recusar troca legítima** — trocaria um bug de permissividade por um de bloqueio, que é pior, porque trava a clínica. Há teste dedicado a essa discriminação, e é ele que reprova a implementação ingênua: o caso principal continuaria verde com ela. Nenhum tipo público mudou (o `PlanChangePreview` volta para o browser, e pôr ali os ids de quem administra e não atende exporia gente que a tela não mostra). A checagem individual ficou intacta e vem ANTES: com um admin só, é ela que responde, nomeando a pessoa. O `selecionarAlvos` do B73 segue como rede um ciclo depois, porque a intenção pode envelhecer até um mês. ⚠️ Ressalva de desenho: a recusa exige `gestaoAtiva.size > 0` — clínica que já está sem admin ativo chegou lá por outro caminho, e recusar aqui não devolveria gestão nenhuma, só travaria a troca de plano por um estado que esta action não conserta |

| B59 | 2026-08-07 | 🔵 | admin/busca · índice que não serve | SPEC-ADMIN-OPERACAO sprint 7 (7.1) | O `@@index([searchKey])` criado pela migration `20260807000000_organization_search_key` **não acelera a busca que ele existe para acelerar**. Medido com `EXPLAIN` + `SET enable_seqscan=off; SET enable_bitmapscan=off` no gate `testar-sistema:features`: `LIKE '%clinica%'` — que é o que `readOrganizations` emite via `contains` — cai em **Seq Scan mesmo com seqscan desabilitado** (`cost=10000000000.00`), porque um btree comum não pode servir `LIKE` não ancorado, em nenhum tamanho de tabela. O índice **serve**, sim, a três outras coisas, e por isso não é para remover: `IS NULL` (o ramo da rede legada), igualdade e prefixo ancorado. Com 22 linhas o Seq Scan é o plano certo e nada disso pesa. Quando pesar, o caminho é um GIN `gin_trgm_ops` por migration — e ele **não** reabre a exceção de SQL cru que a D58 recusou, porque a mudança mora na migration e o `contains` do app fica igual (`pg_trgm` não está instalada hoje). ⚠️ O `caso_positivo` 1 da feature 7.1 na SPEC pede o índice sem qualificar para quê — o texto merece a ressalva, senão alguém mede daqui a seis meses, não acha ganho e o remove sem saber que ele segura o `IS NULL` | — | **aberto** — gatilho: a lista passar de alguns milhares de clínicas, ou a busca aparecer em medição de lentidão |

## B2/B3 — Teto de assentos derruba a criação da clínica

**Reportado**: 2026-07-28, beta interno (JV, via `docs/TRIAGEM-BETA.md`) — ao
clicar "Criar clínica e entrar" aparecia "O plano atual comporta até 0
profissional(is) de saúde".

**Reproduzido**: sim, quando o Stripe está configurado (beta e branch `dev`
usam `sk_test_`). Em dev sem `STRIPE_SECRET_KEY` não reproduz — `entitlements`
devolve `DEV_UNLIMITED` e o gate passa; por isso "não reproduzia local".

**Causa raiz**: `apps/web/lib/actions/onboarding.ts` chamava
`assertDoctorWithinPlan()` antes de existir assinatura. Sem assinatura ativa,
`apps/web/lib/entitlements.ts` cai em `zeroResolution()` e
`packages/contracts/src/entitlements.ts` define `ZERO_ENTITLEMENTS.max_doctors
= 0`; em `team.ts` a conta vira `0 + 1 > 0` → erro (B2). O mesmo `return`
tornava inalcançável a promoção a `["ADMIN","MEDICO"]` (B3), e `perfil`/`atende`
se perdiam por só serem gravados depois do ponto de falha. Agravante: a
organização já era criada no cliente antes da chamada, então cada retry gerava
uma clínica órfã.

**Classificação (Passo 3)**: 🐛 bug de código. O teto do plano é correto para
promoção/convite (team.ts, Épico 14 §5.4), mas não deve valer no primeiro
assento, antes de existir plano.

**Fix**:
- `packages/contracts/src/billing.ts` — predicado `isPreCheckout(status)`
  (sem assinatura ou `INCOMPLETE`).
- `apps/web/lib/actions/onboarding.ts` — pula `assertDoctorWithinPlan` quando
  `isPreCheckout`; grava `perfil`+`atende` em `organization.metadata` antes de
  qualquer gate.
- `apps/web/app/(onboarding)/onboarding/page.tsx` — reaproveita a clínica já
  criada no retry (`createdOrgIdRef`), acabando com as órfãs.
- team.ts **não muda**: o teto segue valendo na promoção/convite.

**Teste de regressão**: `packages/contracts/src/billing.test.ts` — prova que
`isPreCheckout` é `true` sem assinatura/`INCOMPLETE` (pula o teto) e `false` em
`TRIALING/ACTIVE/PAST_DUE/CANCELED` (teto volta a valer, cobrindo "2º médico em
SOLO ainda bloqueia").

**Branch**: `fix/B2-B3-onboarding-plan-gate`.

**Status**: corrigido. Verificado localmente: teste unitário verde + E2E no dev
(banco confirma `atende=true → ADMIN,MEDICO`, `atende=false → ADMIN`, 1 clínica
por usuário). Falta o smoke no beta + CI para virar `verificado`.

## B33 — Transição do onboarding para a cobrança trava em "rendering"

**Reportado**: 2026-07-28, descoberto ao verificar B2 ao vivo — com o B2
corrigido, "Criar clínica e entrar" concluía no servidor mas a página de
cobrança nunca pintava (overlay "rendering" do Next, console limpo, servidor
respondendo `200`).

**Reproduzido**: sim. Carga direta em `/ajustes/cobranca` renderiza; só a
transição vinda do onboarding trava.

**Causa raiz**: `onSubmit` fazia `router.push(...)` seguido de `router.refresh()`
cruzando de `(onboarding)` para `(app)` logo após `setActive`. O refresh invalida
o cache do router no meio do push e a navegação não conclui. O login faz a mesma
transição auth→app só com `router.push` (sem refresh) e funciona.

**Classificação (Passo 3)**: 🐛 bug de código, mascarado pelo B2.

**Fix**: navegação dura (`window.location.href`) no lugar de `push`+`refresh` —
entra no app com um load completo, já com o novo tenant no cookie. Mesmo padrão
de `components/scribe/signature-panel.tsx`.

**Status**: corrigido (verificação ao vivo da transição na sequência).

## B29/B11 — "Novo encontro" sem gate e troca do próprio papel bloqueada na UI

**Reportado**: 2026-07-28, beta interno (reunião 27/07, via `docs/TRIAGEM-BETA.md`)
— "Clico em Novo encontro e vou parar na agenda", sem mensagem.

**Causa raiz**: registrar encontro é do profissional de saúde (matriz §3.1), mas
5 de 12 links para `/encontros/novo` não checavam o papel; o guard redirecionava
a gestão para `/agenda` em silêncio (B29). E `team-client.tsx` escondia "Trocar
papel" da própria linha por um comentário falso — `team.ts` só bloqueia TIRAR o
próprio ADMIN, então ADMIN→ADMIN,MEDICO era permitido mas inacessível (B11).

**Classificação (Passo 3)**: 🐛 bug de código (ambos). A regra RBAC está certa; a
UI é que não a refletia.

**Fix**:
- `components/scribe/new-encounter-button.tsx` (novo): CTA ativo para o médico;
  chip cinza desabilitado + popover explicativo para a gestão (aponta Ajustes ›
  Usuários). Usado em Início, Encontros e ficha do paciente; listas densas
  escondem o botão.
- `encontros/novo/page.tsx`: redirect mudo vira um `EmptyState` que explica.
- `team-client.tsx`: "Trocar papel" também na própria linha; o diálogo desabilita
  as opções que removem o próprio ADMIN.

**Regressão**: grep confirma que todo `<Link .../encontros/novo>` está atrás de
`canRecord`/`canStart`/`podeAtender` ou do componente. Verificado ao vivo no dev.

**Status**: verificado (teste ao vivo pelo usuário, 2026-07-28).

## B7/B8 — Pipeline de IA do scribe: precedência do LLM e conteúdo clínico falso

**Reportado**: 2026-07-28, achado no código (não reproduzia em dev sem provedor).

**Causa raiz**:
- **B7**: `buildLLM` (scribe-services.ts) despachava `LLM_ADAPTER=anthropic/claude`
  ANTES de checar `scribeProviders.llm` (que lê `ANTHROPIC_LLM_DISABLED`). Com a
  chave sem crédito + kill-switch ligado, devolvia um adapter morto → o worker
  lançava e o draft ia para FALHOU.
- **B8**: os adapters placeholder devolviam prontuário e transcrição falsos e
  clinicamente plausíveis SEM prefixo de aviso; `buildASR` não tinha guarda de
  produção; e `approveSession` não bloqueava — conteúdo fictício podia virar
  `ProntuarioEntry` imutável e assinado.

**Classificação (Passo 3)**: 🐛 bug de código; B8 também é risco clínico (🔴).

**Fix**:
- `packages/core/src/scribe/adapter-choice.ts` (novo): `resolveLLMChoice`/
  `resolveASRChoice` puras e testáveis; `scribe-services.ts` usa-as — a
  disponibilidade vem ANTES do despacho, e em produção faltar provedor LANÇA
  (fail-closed), nunca placeholder.
- `DEMO_MARKER = "[DEMONSTRAÇÃO]"` + `hasDemoMarker` em contracts; o placeholder
  prefixa todo campo; `approveSession` recusa conteúdo com o marcador.
- `GeminiLLMAdapter`: modelo por `GEMINI_MODEL` (padrão `gemini-2.0-flash`) — o
  `gemini-2.5-flash` foi aposentado para contas novas sem aviso.
- `retryProcessing`: o `catch` deixou de mentir "áudio descartado" para qualquer
  erro; registra a causa real (ex.: 429 do Gemini) e devolve mensagem honesta.
- `session-client.tsx`: card de erro centralizado e maior.

**Regressão**: `adapter-choice.test.ts` (anthropic+disabled → placeholder/dev,
throwInProd/prod; deepgram ausente → throwInProd), `placeholder.test.ts` (todo
campo com o marcador), `prontuario.test.ts` (`hasDemoMarker`). Verificado ao vivo:
o pipeline S3 → Deepgram → Gemini rodou; o Deepgram salvou a transcrição real e o
Gemini recebeu a requisição bem formada — parou só na cota externa da conta Google
(429), não no código. Placeholder marcado e recusado (via `test-gemini.ts`).

**Status**: corrigido (código verificado por testes + adapter ao vivo; E2E
completo do Gemini pendente de cota da conta Google, que é externa).

## B5 — Sessão de gravação presa em "Aguardando o celular"

**Reportado**: 2026-07-28, beta interno (JV, via `docs/TRIAGEM-BETA.md`) — F5
durante uma gravação iniciada no computador → "Aguardando o celular…" sem saída,
sessão presa em CAPTURANDO. Reencontrado ao vivo durante o teste do B7/B8.

**Causa raiz**: o método de captura é persistido (`ConsultationSession.captureMethod`)
mas NUNCA era lido de volta — o cliente iniciava `method` em `null` no desktop, a
página não passava o campo e o SSE não o enviava. A condição de "quem grava" era
lógica morta. Pós-F5 → WaitingCard sem nenhum botão.

**Classificação (Passo 3)**: 🐛 bug de código.

**Fix**:
- `deviceRecordsCapture(captureMethod, isPairedDevice)` (contracts, testável)
  reconstrói "quem grava" do método persistido.
- `page.tsx` passa `captureMethod`; o SSE inclui `captureMethod`; o cliente usa o
  valor persistido + o sinal local `choseHere` (celular direto, sem QR).
- WaitingCard ganha SAÍDA — "Voltar a escolher o método" (nova action
  `reopenMethodChoice`, CAPTURANDO→CONSENTIDA) e "Descartar consulta" — e, quando
  o celular ainda não conectou, mostra o QR inline (`PairingQr`, reaproveitado do
  seletor).

**Regressão**: `enums.test.ts` (`deviceRecordsCapture`: COMPUTADOR grava mesmo
pós-F5; CELULAR só no aparelho pareado; sem método → ninguém). Verificado ao vivo:
sessão presa em COMPUTADOR + reload → renderiza o Recorder (antes: WaitingCard morto).

**Nota separada (tarefa própria, ligada ao B6)**: os chunks de áudio vivem só em
memória (`recorder.tsx`, `chunksRef`) → F5 durante a gravação perde o áudio.
Persistir os chunks é tarefa própria.

**Status**: corrigido (regressão principal verificada ao vivo).

## B6 — "Enviando" infinito ao encerrar a gravação

**Reportado**: 2026-07-28, beta interno (JV) — clicar "Encerrar" deixava o botão
em "Enviando" para sempre. Reproduzido ao vivo no teste do B7/B8 (o "Failed to
fetch" do PUT ao S3).

**Causa raiz**: `finish()` (`recorder.tsx`) é async SEM try/catch, chamada como
`onClick={finish}` (promise flutuante). Qualquer throw — o `fetch` do PUT
rejeitando com `TypeError` (rede/CORS), ou `rec.stop()` num MediaRecorder já
inativo no 2º clique (`InvalidStateError`) — nunca era capturado, e o botão
ficava `loading disabled` para sempre.

**Classificação (Passo 3)**: 🐛 bug de código.

**Fix**: todo o corpo de `finish()` em try/catch (recupera para "pausado"); a
Promise do `onstop` ganhou `reject` (via `onerror`) + timeout de 5s resolvendo
com o que houver em `chunksRef`; guarda `rec.state !== "inactive"` antes do
`stop()` (o 2º clique não lança); o microfone só é liberado no sucesso (fica vivo
para o retry); `AbortSignal.timeout(60s)` no PUT.

**Regressão**: `apps/web` sem runner e `finish()` é I/O de MediaRecorder+fetch —
coberto por type-check + lint + revisão; a recuperação em falha foi observada ao
vivo (o "Failed to fetch" que antes travava agora cai no catch).

**Status**: corrigido.

## B4 — Loop sem saída da assinatura inativa

**Reportado**: 2026-07-28, beta interno (JV, via `docs/TRIAGEM-BETA.md`) — uma
conta mostrava "Assinatura da clínica inativa" e qualquer navegação voltava para
essa mensagem, sem nenhuma saída.

**Reproduzido**: sim (quando o Stripe está configurado). Uma clínica sem linha
`Subscription`, ou presa em `INCOMPLETE` porque o webhook não sincronizou,
resolve `isSubscriptionActive(undefined) === false` → o gate de
`enforceSubscriptionGate` (`billing.ts`) redireciona TODA página de `(app)` para
`/ajustes/cobranca`.

**Causa raiz**: duas, empilhadas.
- O ramo não-ADMIN de `app/(app)/ajustes/cobranca/page.tsx` renderizava só um
  `<Alert>` — sem link, sem botão, sem contato da gestão (o comentário na tela
  dizia "sem trilha" de propósito). Quem não gerencia cobrança não tinha o que
  fazer ali.
- `lib/auth.ts` (`session.create.before`) escolhia o assento ativo MAIS ANTIGO
  sem olhar a assinatura. Deslogar não resolvia: o login reescolhia a mesma
  clínica bloqueada. E não existe troca de clínica fora do onboarding
  (`acesso-suspenso` era o único `setActiveOrganization`).

**Classificação (Passo 3)**: 🐛 bug de código. O app deve sempre oferecer saída —
a própria `acesso-suspenso` prova que esse padrão é intencional; a tela de
cobrança bloqueada é que fugia dele.

**Fix** (núcleo — ações 1 e 3 da triagem):
- `app/(app)/ajustes/cobranca/page.tsx` — o ramo não-ADMIN passa a listar nome +
  e-mail do(s) ADMIN da clínica (para pedir a regularização) e renderiza
  `BlockedBillingActions`.
- `components/ajustes/blocked-billing-actions.tsx` (novo) — saídas reais: trocar
  para outra clínica onde o assento está ativo (`authClient.organization.setActive`
  → `/`), "Meu perfil" e "Sair".
- `packages/contracts/src/billing.ts` — `pickSessionOrganization(candidates)` pura:
  prefere assento ativo E assinatura ativa; cai para assento ativo, depois para
  qualquer vínculo. `lib/auth.ts` a consome no login, lendo a assinatura por
  clínica via `withTenant` (Subscription tem RLS FORCE — leitura em massa não
  enxergaria a linha) e com short-circuit para o caso de 1 vínculo (hot path).
- O gate `if (!can(memberRole,"billing","manage"))` **não muda**: o ADMIN segue
  vendo o checkout normal.

**Regressão**: `packages/contracts/src/billing.test.ts` —
`pickSessionOrganization`: 2 memberships (bloqueada antiga + ativa nova) → entra
na ativa; sem assinatura ativa → mantém o assento mais antigo (comportamento
anterior); não manda para clínica de assinatura ativa onde o assento foi
desativado; sem assento → vínculo mais antigo; lista vazia → `undefined`. As
outras duas regressões (≥2 ações de saída no ramo não-ADMIN; ADMIN segue no
checkout) são de UI, cobertas por type-check + lint + revisão.

**Ação 2 (feita em seguida)**: seletor de clínica no shell — `UserMenu` (avatar do
topbar, visível em todo breakpoint) lista as clínicas de assento ativo do usuário e
troca a ativa. Um só ponto de verdade, `components/dashboard/use-clinic-switch.ts`,
usado pelo shell E pela tela de cobrança bloqueada; a troca faz **navegação dura**
(`window.location`) de propósito — soft push + refresh depois de `setActive` serviria
dados do tenant anterior ou travaria em "rendering" (mesma lição do B33). A lista vem
do `(app)/layout.tsx` (memberships de `seatState: ACTIVE`).

**Follow-up (não feito, combinado com o usuário)**: alerta via Sentry para tenant
preso em `INCOMPLETE` com `stripeCustomerId` (ação 4 — depende de cron/dedup, que o
projeto não tem; ver B25).

**Status**: corrigido (5 testes de `pickSessionOrganization` verdes + type-check +
lint). Falta smoke no beta + CI para virar `verificado`.

## B9 — Fuso horário desalinhado (servidor em UTC × clínica em Brasília)

**Reportado**: 2026-07-28, beta interno (JV, via `docs/TRIAGEM-BETA.md`) — datas e
horas desalinhadas. Sistêmico.

**Causa raiz**: `packages/core/src/time/sao-paulo.ts` (`CLINIC_TIMEZONE`,
`toZonedParts`, `zonedDayRange`) existia e era testado, mas fora do fluxo de
WhatsApp NENHUMA tela, PDF, dashboard ou action do `apps/web` o usava. A Vercel
roda em UTC (sem `vercel.json` nem `TZ`), então todo `date-fns`/`toLocale*`/
`getHours()` de SERVIDOR saía 3h deslocado — enquanto o cliente (browser em SP)
saía certo, servidor e cliente discordando.

**Classificação (Passo 3)**: 🐛 bug de código, sistêmico. Consequência legal nos
carimbos de PDF (CFM). Não é lacuna de spec: a clínica opera em horário de Brasília.

**Fix — Passada 1** (o que tem consequência legal + o que o testador vê primeiro):
- `packages/core/src/time/sao-paulo.ts` — novos `zonedDayRangeAt(instant)` e
  `zonedWeekRange(instant, weekStartsOn)` (siblings do `zonedDayRange`, por instante).
- `packages/core/src/time/clinic-date.ts` (novo) — `formatClinicDate`/`Time`/
  `DateTime`/`LongDate` e `clinicGreeting`, todos fixando `timeZone` via Intl (sem
  dependência nova). Exportados no index do core.
- `apps/web/lib/date-format.ts` (novo) — porta única do app (re-export do core).
- `apps/web/lib/pdf.ts` — 4 carimbos (emitido/recibo/aprovado ×2) no fuso da clínica.
- `apps/web/lib/actions/signature.ts` — `signedAtLabel` (2 sites) no fuso da clínica.
- `apps/web/app/(app)/page.tsx` — saudação (`clinicGreeting`), "consultas de hoje"
  (`zonedDayRangeAt`), semana (`zonedWeekRange`) e rótulo (`formatClinicLongDate`).

**Regressão**: `packages/core/src/time/clinic-date.test.ts` (10 casos, verdes com
`TZ=UTC`): 22h BRT → "Boa noite" (servidor UTC leria "Bom dia"); PDF às 23h carimba
o dia de Brasília; consulta 21:30 cai no dia civil certo; janela cobre 00:00–23:59
BRT; semana começa na segunda 00:00 BRT.

**Passada 2a — formatação (display)**: 11 sites de servidor que só FORMATAVAM datas
migrados para novos helpers no fuso da clínica (`clinicWallParts` + `formatClinicDayMonth`/
`DayMonthTime`/`DayMonthYearTime`/`ShortDay`/`ShortDayTime`/`ShortDayDe` em
`packages/core/src/time/clinic-date.ts`). As strings exibidas são IDÊNTICAS às do
`date-fns` (verificado 1:1) — só o fuso muda. Arquivos: `page.tsx:249`,
`pacientes/[id]/page.tsx` (×5), `encontros/page.tsx`, `ajustes/cobranca/page.tsx`,
`ajustes/page.tsx`, `lib/actions/financeiro.ts` (×2, incluindo `brDate`). 6 testes novos.

**Passada 2b — janelas + regra (capstone)**: as JANELAS de dia/semana/mês calculadas
no servidor em UTC passaram ao fuso da clínica:
- `packages/core/src/time/sao-paulo.ts` — `zonedMonthRange(year, month)` (normaliza
  rollover; `end` inclusivo). `clinic-date.ts` — `clinicDaysBetween` (dias civis BRT).
- `packages/core/src/finance/ledger-query.ts` — `financePeriod` (fonte do de/ate de
  TODA a tela de financeiro) no fuso da clínica; teste atualizado para afirmar instantes.
- `lib/finance.ts` `periodRange`, `lib/notifications.ts` (dia + dedupeKey + retorno em
  N dias), `app/(app)/documentos/page.tsx` (de/até), `app/(app)/financeiro/page.tsx`
  (12 meses, mês anterior, ISO do período), `lib/briefing.ts`, `lib/export-package.ts`.
- **Regra de ESLint** (`apps/web/eslint.config.js`): em `app/**` e `lib/**` proíbe
  `toLocaleDateString/TimeString` e os imports `format`/`startOf*`/`endOf*` do date-fns.
  `toLocaleString` fica liberado (moeda). Dispara e faz o `pnpm lint` (--max-warnings 0)
  falhar — validado com um arquivo de violação. `components/**` (cliente) fica de fora.

**Status**: **verificado no código** (Passadas 1 + 2a + 2b — 55 testes do core verdes com
`TZ=UTC`, type-check + lint limpos, regra de guarda provada). Falta só o smoke no beta.
Cliente (`components/**`, fuso do navegador — aceitável para BR) segue como melhoria futura.

## B10 — Exportar registro do paciente falha sem explicação

**Reportado**: 2026-07-28, beta interno (JV, via `docs/TRIAGEM-BETA.md`) — "Exportar
registro" na ficha do paciente não funciona, sem explicação.

**Causa raiz**: duas, sobrepostas.
- `apps/web/lib/scribe-services.ts` `buildStorage()` faz `throw` em produção sem AWS.
  Como é a primeira linha do `try` de `exportPatientRecord` (`clinical-export.ts`), o
  `catch` genérico engolia o erro de CONFIGURAÇÃO na mesma frase de um erro de dado
  ("Não foi possível gerar a exportação agora."). O `.env.local:37-39` tem o bloco AWS
  comentado — pré-requisito, não opcional (`docs/ENVS-POR-APP.md`).
- A exportação por paciente é SÍNCRONA (lê N PDFs do S3 + `zipSync`) e a rota
  `/pacientes/[id]` não declarava `maxDuration` (o worker da clínica usa 300) → paciente
  com muitos documentos estoura o teto padrão.

**Classificação (Passo 3)**: 🐛 bug de código (+ lacuna de env). A ausência das
credenciais AWS é env (tarefa de deploy), mas engolir/não comunicar isso e não ter
`maxDuration` são bugs de código.

**Fix (núcleo — ações 2 e 3 da triagem)**:
- `packages/core/src/errors.ts` — `StorageConfigError` (code `storage.unconfigured`),
  distinta de `StorageError` (falha de operação).
- `packages/core/src/clinical/export-failure.ts` — `exportFailureMessage(e)` puro:
  config → mensagem acionável, resto → genérica.
- `scribe-services.ts` `buildStorage()` lança `StorageConfigError`; `clinical-export.ts`
  usa `exportFailureMessage(e)` no catch (e mantém o log `[export:patient] falhou:` para
  os erros reais, separando o log de config).
- `app/(app)/pacientes/[id]/page.tsx` — `export const maxDuration = 300`.

**Regressão**: `packages/core/src/clinical/export-failure.test.ts` — config →
mensagem de configuração; `StorageError`/erro qualquer/`null` → genérica. As outras
duas (S3 fake → ZIP válido; 30 docs sem timeout) são comportamentais (sem runner no
`apps/web`): cobertas por type-check + lint + revisão + o `maxDuration`.

**Fora do código (pendente de deploy)**: cadastrar AWS na Vercel **e ROTACIONAR** a
chave que está em texto claro no `.env.local:37-39` (segurança — seção 8 da triagem).
Sem isso o botão segue falhando em produção, mas agora com mensagem clara de config.

**Follow-up (não feito, combinado)**: trocar `lib/rate-limit.ts` (Map em memória,
inconsistente em serverless) por Upstash Redis — precisa da dep `@upstash/ratelimit`
e de `UPSTASH_REDIS_REST_*`. É robustez, não a causa do sintoma.

**Status**: **verificado** — o usuário cadastrou as credenciais AWS na Vercel
(`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_REGION`/`S3_BUCKET_AUDIO`, escopo
Production) e a exportação de paciente rodou de ponta a ponta. Follow-up (Upstash no
rate-limit) segue aberto.

## B12 — Botão "Novo paciente" morto no estado vazio

**Reportado**: 2026-07-28, beta interno (JV + Victor na reunião de 27/07) — o botão
"Novo paciente" do estado vazio de /pacientes não responde.

**Causa raiz**: `components/dashboard/patients/board.tsx` usava
`<Link href="/pacientes?novo=1">` no empty state. Como o usuário JÁ está em
/pacientes, a navegação é soft, o client component não remonta, e
`patients-page-client.tsx` `useState(openNewPatient)` nunca é relido. Vindo de outra
rota (Início) funciona porque a rota remonta e lê `searchParams`.

**Classificação (Passo 3)**: 🐛 bug de código.

**Fix**: nova prop `onRequestNewPatient` no `PatientsBoard` (a plumbing `setNewOpen`
já existia); o empty state passa a usar `<Button onClick>`. O `?novo=1` externo segue
funcionando.

**Regressão**: UI pura (apps/web sem runner) — type-check + lint + revisão; o fluxo
externo `?novo=1` fica intacto por construção.

**Status**: corrigido.

## B13 — Gravação não indica captação do microfone

**Reportado**: 2026-07-28, beta interno (JV) — durante a gravação o medidor (32 barras)
fica parado, sem indicar que o microfone está captando.

**Causa raiz**: `components/scribe/recorder.tsx` cria `new AudioContext()` fora de um
gesto do usuário (no `useEffect` de mount). Pela política de autoplay ele nasce
`suspended`, `getByteFrequencyData` devolve zeros e as barras travam no piso de 3px.
Não existe um único `AudioContext.resume()` no repo. O canvas é `aria-hidden`, sem
fallback textual. Bônus: o ctx era `const` local, nunca fechado (vazava).

**Classificação (Passo 3)**: 🐛 bug de código.

**Fix**:
- `packages/core/src/scribe/mic-level.ts` (novo): `micLevelFromTimeDomain` (RMS) e
  `isMicHearing` — puras e testáveis.
- `recorder.tsx`: `audioCtxRef` guarda o contexto; `resume()` best-effort após o
  `getUserMedia` e `resume()` confiável no clique de "Começar a gravar"; `close()` no
  cleanup. Aviso textual `role="status"` ("Captando áudio"; durante a gravação, "Não
  estamos ouvindo nada" após 3s de silêncio — não dispara no "pronto" para não dar
  falso alarme com o contexto ainda suspenso).

**Regressão**: `mic-level.test.ts` (RMS + `isMicHearing`) — a lógica de verdade. O
ciclo `resume()`/`close()` é I/O de Web Audio → revisão.

**Status**: corrigido.

## B14 — Observação não aparece na timeline do paciente

**Reportado**: 2026-07-28, beta interno (JV) — a observação/queixa do agendamento não
aparece na visão geral do paciente.

**Causa raiz**: `Appointment.notes` (e `type`) já vêm carregados (a query da ficha é
`findMany` sem `select`), mas a timeline em `app/(app)/pacientes/[id]/page.tsx` só
renderizava a data e um "Consulta realizada/registrada" genérico. O `handoff-dashboard.md:70`
pedia data + tipo + título/queixa — faltavam os dois últimos.

**Classificação (Passo 3)**: 🐛 bug de código.

**Fix**: no `<li>` da timeline, adicionar `APPT_TYPE_LABEL[a.type]` ao lado da data e
renderizar `a.notes` quando presente (`a.notes && …`).

**Regressão**: render puro (apps/web sem runner) — o guard `a.notes && …` garante que
sem nota o layout não quebra; type-check + lint + revisão.

**Status**: corrigido.

## B17 — "Retorno" é copy, não filtro por tipo

**Reportado**: 2026-07-28, beta interno (JV) — "Próximo retorno" deveria listar
qualquer agendamento futuro.

**Causa raiz (refutado como bug de dados)**: não existe filtro por `type: "RETORNO"`
em query nenhuma; `pacientes/[id]/page.tsx` já pega qualquer agendamento futuro não
cancelado. O `type` do agendamento só alimenta preço (ClinicPricing), nunca leitura. O
problema era só o RÓTULO "retorno", que sugeria uma distinção inexistente.

**Classificação (Passo 3)**: 💬 expectativa desalinhada (copy). Nenhuma query muda.

**Fix (renomeações, sem tocar em query nem em keys internos)**: "Próximo retorno" →
"Próxima consulta"; "Retornos agendados" → "Consultas agendadas"; "N com retorno" →
"N com consulta agendada"; insight "Próximo retorno: X" → "Próxima consulta: X";
notificação "Retorno de X" → "Consulta de X" (o `type:"retorno_proximo"` e o
`dedupeKey` NÃO mudam); briefing "Retorno…" → "Consulta…"; filtro "Com retorno" → "Com
consulta" (key `"retorno"` fica); badge "Retorno agendado" → "Consulta agendada"; e o
aria-label do calendário (`month-calendar.tsx`) por consistência.

**Regressão**: copy pura — `grep` confirma que nenhum "retorno" VISÍVEL sobra (só os
keys/vars internos `retorno_proximo`, `Filter="retorno"`, `nextReturn*`); type-check + lint.

**Status**: corrigido.

## B24 — Arquivar / excluir paciente

**Reportado**: 2026-07-28 (triagem, seção 5) + o dono perguntou ao vivo por que não
havia a opção. Decisão do dono: arquivar sempre; **excluir só quando NADA está
vinculado** ao paciente (sem grace period).

**Causa raiz**: `patient:delete` existia na matriz mas sem nenhum call-site (só um
teste). Não havia UI, action nem `archived` no schema. Hard delete de paciente com
prontuário é PROIBIDO (retenção CFM 1.821/2007, 20 anos).

**Classificação (Passo 3)**: 📋 lacuna de spec → decisão de produto (tomada pelo dono).

**Fix**:
- `schema.prisma`: `Patient.archived Boolean @default(false)` + `@@index([tenantId, archived])`
  + migration `20260729000000_arquivar_paciente`.
- `contracts/patient.ts`: `PatientLinkCounts` + `canHardDeletePatient` (todas as 8
  tabelas com `patientId` zeradas → pode excluir). Fonte da verdade documentada no tipo.
- `actions/patients.ts`: `setPatientArchived` (flip + audit) e `deletePatient`
  (reconfere as 8 contagens no SERVIDOR antes do hard delete; com vínculo → erro
  "arquive em vez de excluir"). Ambas gated em `patient:delete` (ADMIN) + AuditLog.
- Board: `archived` no `BoardPatient`, escondido por padrão, chip de filtro
  "Arquivados"; contadores do header contam só ativos.
- Ficha do paciente: menu três-pontos (`PatientActionsMenu`) com Arquivar/Desarquivar
  e **Excluir** (só aparece quando `canHardDeletePatient` é true; diálogo de confirmação).

**Regressão**: `patient.test.ts` — `canHardDeletePatient` (zero vínculos → true;
qualquer vínculo → false). Actions/UI → type-check + lint + revisão. `prisma validate` OK.

**Pendente (deploy)**: rodar a migration no banco (`migrate:deploy`). O `prisma generate`
já rodou (client compila); sem a migration a coluna não existe e quebra em runtime.

**Status**: implementado no código; falta aplicar a migration no dev/prod.

## B22 — Lentidão (financeiro e ficha do paciente)

**Reportado**: reunião de 27/07 (JV + Dudu ao vivo) — telas demoram a abrir; o
FINANCEIRO é a área mais lenta. O dev não reproduz local.

**Medição (skill testar-sistema, contra o banco do beta, não o seed):** o suspeito do
prompt (volume: `findMany` sem `select`/`take`) foi **refutado** — o banco do beta é
minúsculo (paciente "mais pesado" = 9 agendamentos; clínica "mais pesada" = 13
lançamentos), e `select` vs. sem `select` deu o MESMO tempo. A causa real é
**round-trip × latência**:
- `SELECT 1` (RTT puro) ≈ 53ms;
- **1 query tenant-scoped ≈ 200ms** (o `forTenant` abre uma transação por query:
  BEGIN + set_config + query + COMMIT ≈ 4 round-trips);
- 6 queries **sequenciais** = 1200ms; 6 **paralelas** = 200ms.

Local o RTT é ~0 (rápido); no Neon sa-east-1 é ~50ms → cada round-trip sequencial pesa.
Por isso "o dev não reproduz". O financeiro (ADMIN) fazia **~17 round-trips SEQUENCIAIS**
(`pageTransactions`, `accountRows`, `byAccount`, `categoryRows`, `members`,
`professionalUsers`, `before`, `monthlyRaw`, `appts`, `pricingRows`, `inLedger`,
`rules`, `recurring`, `prev`…) ≈ **3,3s**; a ficha do paciente ~5 ≈ **1s**.

**Classificação (Passo 3)**: 🐛 bug de código (orquestração de queries).

**Fix (mínimo, guiado pelo número — paraleliza queries independentes, não muda lógica)**:
- `financeiro/page.tsx`: as ~6 queries independentes da abertura numa onda de
  `Promise.all` (total, transações, contas, saldo/conta, categorias, membros);
  `pageTransactions`+`professionalUsers` noutra; `before`+`monthlyRaw`;
  `appts`+`pricingRows`+`inLedger`; `recurring`+`prev`. ~17 sequenciais → ~8 ondas.
- `pacientes/[id]/page.tsx`: `patient.findUnique` + agendamentos + documentos + as 7
  contagens de exclusão (B24) numa onda só (todas dependem só de `id`). ~5 → ~3 ondas.

**Regressão / antes-depois (medido no beta, mediana):**
- **Financeiro (ADMIN): 3333ms → 1517ms** (−1,8s, ~2,2×).
- **Ficha do paciente (ADMIN): 947ms → 566ms** (−0,4s, ~1,7×).
- O teste de 200 agendamentos/2000 lançamentos do prompt **não se aplica** — provado que
  volume não é o gargalo hoje (seria ganho só em escala futura, via `select`/`take`).

**Follow-up (não feito — ganho estrutural de ~4× por query)**: a raiz dos ~200ms/query é
o `forTenant` (`packages/db/src/tenant.ts`) abrir uma transação POR query. Opções:
(a) usar `withTenant` uma vez por request e rodar as queries dentro do mesmo contexto
(cada query passa a ~50ms, mas ficam sequenciais dentro da transação interativa);
(b) uma extensão que só re-seta `app.current_tenant` quando muda de tenant (raro, é 1
por request), evitando o BEGIN/COMMIT por query; (c) mover o app/Neon para mais perto,
ou pooler com menos overhead. Precisa de medição própria e cuidado com RLS/pooler.

**Status**: corrigido (paralelização medida). O follow-up estrutural fica aberto.

## B30 — Sessão expirando cedo demais

**Reportado**: reunião de 27/07 (Dudu) — "preciso logar de novo toda hora" (~3 dias).

**Causa raiz**: `apps/web/lib/auth.ts` nunca configurou `session.expiresIn`/`updateAge`,
então herdava o default do Better Auth 1.6.20 (**7 dias FIXOS**, `updateAge` 24h). A
renovação deslizante existe na lib mas é neutralizada na navegação normal: o
`nextCookies()` pula o refresh em render RSC, e o app resolve sessão só em RSC — então
quem só NAVEGA tem 7 dias fixos a partir do login; só uma server action renova o cookie.
(O "3 dias" do relato não existe no repo — se foi ~3 e não ~7, a causa é de env: alternar
URL de preview × produção troca o domínio/cookie. Não coberto por esta correção.)

**Classificação (Passo 3)**: 🐛 bug de código (config ausente) + decisão de produto (a
duração). O sócio pediu "o máximo possível"; **decisão do dono: 15 dias** (equilíbrio com
o risco de sessão longa em computador compartilhado de clínica).

**Fix**:
- `packages/contracts/src/auth.ts`: `SESSION_EXPIRES_IN_SECONDS` (15 dias) e
  `SESSION_UPDATE_AGE_SECONDS` (1 dia), nomeadas e documentadas.
- `apps/web/lib/auth.ts`: `session: { expiresIn, updateAge }` explícito.
- Admin (`admin-auth.ts`) NÃO muda — sessão curta de admin é desejável por segurança.

**Regressão**: `packages/contracts/src/auth.test.ts` — piso de duração (a janela cobre
bem mais que 8 dias; `updateAge` ≤ 1 dia). O comportamento real (sobreviver a 8 dias com
mock de clock) é lógica interna do Better Auth, fora do runner do `apps/web`.

**Status**: corrigido.

## B1 — E-mail de verificação nunca chega, sem rastro

**Reportado**: 2026-07-28 (JV) "e-mail errático" + 2026-07-29 (dono): no e-mail
`fabioyan2@gmail.com` tentou VÁRIAS vezes e **não chegou nenhuma**, e o **Resend não
registrou erro**. `RESEND_API_KEY` está em Production na Vercel.

**Dois achados distintos (o relato juntou os dois):**

1. **BUG DE CÓDIGO — falha silenciosa (corrigido):** `apps/web/lib/email.ts` sumia com
   toda falha — sem key fazia `return` mudo; com erro do Resend fazia `throw`, mas o
   throw morre no `runInBackgroundOrAwait` do Better Auth (`sendVerificationEmail` roda
   em background, `catch` sem handler). Uma falha REAL de e-mail sumia dos dois lados
   (sem log na Vercel, e a tela dizia "Verifique seu e-mail" mesmo assim). É bug de
   verdade e independe do relato específico.

2. **O relato do "meu e-mail nunca chega" NÃO era bug (💬 expectativa desalinhada):**
   consulta ao banco — `fabioyan2@gmail.com` tem `emailVerified = true` e provedor
   `google`. **OAuth do Google auto-verifica o e-mail**, então o Better Auth nunca
   dispara verificação para essa conta → o Resend nunca é chamado → "nunca enviado, sem
   registro no Resend". Os outros e-mails (cadastro por senha, convites) disparam e
   **chegam** — prova de que o remetente/domínio está OK. A hipótese anterior (Resend em
   test mode / domínio não verificado) foi **REFUTADA** por "chegou em outros e-mails".

**Classificação (Passo 3):** achado 1 = 🐛 bug de código (falha silenciosa); achado 2 =
💬 expectativa desalinhada (conta já verificada via Google). Rate limit descartado (não há
no caminho de verificação).

**Fix (código)**: `email.ts` passa a `captureIssue(log.auth, …)` (Sentry + log, PII
escrubada) nas duas falhas antes de propagar — cobre verificação, reset e convite. Se um
e-mail REAL falhar (transitório do Resend etc.), agora aparece no Sentry com a mensagem
exata, em vez de sumir.

**Sobre o relato do dono**: nada a corrigir — a conta `fabioyan2` já está verificada
(entrou via Google); é só logar. O botão "Reenviar" existe (`check-email.tsx`) para as
contas que REALMENTE precisam verificar.

**Regressão**: `email.ts` é fronteira de I/O (Resend + Sentry) sem runner no `apps/web`
— coberto por type-check + lint + revisão (padrão B6/B10).

**Follow-up de design (pedido do dono ao fechar o B1)**: os e-mails eram texto puro
("tosco"). Novo `apps/web/lib/email-templates.ts` com layout branded (header verde
`#006948` + logo `zyma-logo-dark.png` por URL absoluta `NEXT_PUBLIC_APP_URL`, card branco,
CTA, rodapé; tudo tabela + estilo inline + hex fixo, que é o que sobrevive em cliente de
e-mail) e duas funções: `verificationEmail(url)` e `welcomeEmail(name?)`. O `auth.ts` passa
a usar o HTML na verificação e dispara o **e-mail de boas-vindas** via o hook
`emailVerification.afterEmailVerification` (best-effort em `try/catch`: a conta já está
verificada, então falha de boas-vindas não derruba o fluxo — e o `captureIssue` do
`email.ts` ainda registra). Copy revisada (sem travessões, a pedido).

**Confirmação sobre o Google**: criar conta pelo Google é possível (creds
`GOOGLE_CLIENT_ID/SECRET` configuradas) e **pula a verificação** — o OAuth já traz o e-mail
verificado. É exatamente a raiz do achado 2 acima.

**Status**: corrigido. O bug de silêncio some; o "e-mail não chega" do dono era conta já
verificada via Google (não-bug). E-mails de verificação/boas-vindas agora são branded. Se
aparecerem falhas reais de e-mail, o Sentry agora mostra — monitorar.

## B18–B21, B31 — Leva de copy e navegação (Onda 3)

**Reportado**: 2026-07-28, beta interno. Ajustes de texto/navegação, não bugs de lógica —
sem teste de regressão (o próprio prompt da triagem dispensa), com revisão de copy pela
skill `copywriting-persuasivo` (público: médico/gestor logado, registro neutro, clareza
acima de tudo).

- **B18** — `components/auth/auth-shell.tsx`: o logo (login/cadastro/onboarding/aceite)
  vira link para `NEXT_PUBLIC_SITE_URL`. "/" devolveria ao onboarding (quem não tem
  clínica é mandado de volta), então o destino é o site institucional. Fallback: sem a
  env, logo sem link (comportamento antigo).
- **B19** — desambigua "manual": `contracts/encounter.ts` `CONSULTA` "Consulta"→"Consulta
  gravada" e `PERSONALIZADO` "Personalizado"→"Anotação livre"; `session-client.tsx` card
  "Manual"→"Sem gravação" / botão "Preencher manualmente"→"Digitar o prontuário";
  `review-client.tsx` "Sem transcrição (entrada manual)."→"Sem transcrição disponível."
  (um GRAVADO que falhou também tinha `transcript` null e aparecia como "manual"). A
  opção (c) do prompt (derivar de `captureMethod`) não foi feita — exige plumbing, e a
  mensagem neutra já resolve o relato.
- **B20** — `consent-gate.tsx`: "gate da gravação" → "A gravação só começa depois que o
  paciente consente." Investigado: o modal lista TODOS os pacientes porque é o SELETOR de
  paciente do encontro (`new-encounter.tsx`); vindo da ficha, o seletor fica desabilitado
  no paciente atual. **Não é vazamento** — nada a corrigir aí.
- **B21** — `pacientes/[id]/page.tsx` "…A análise clínica da IA chega com o scribe." →
  "Resumo automático a partir dos registros deste paciente."; `ajustes/cobranca/page.tsx`
  "…portal do Stripe. Plano e cancelamento são aqui, porque mexem…" → "…portal de
  pagamento. Trocar de plano e cancelar é aqui." (tira roadmap/justificativa interna).
- **B31** — `estoque-client.tsx`: rótulo dinâmico `Custo por {STOCK_UNIT_LABEL[unit]}`
  (→ "Custo por caixa") + placeholder do nome sugerindo a embalagem. **Não** implementei a
  coluna "unidades por embalagem" (decisão de produto, seção 5 da triagem).

**Regressão**: copy/UI puros → type-check + lint + revisão de texto.

**Status**: corrigido.

## B16 — Sem busca de paciente/profissional no agendamento

**Reportado**: 2026-07-28, beta interno (JV). No dialog de novo agendamento não dá para
digitar/filtrar — só rolar a lista.

**Causa raiz**: `components/agenda/appointment-dialog.tsx` usava `<Select>` do Radix (sem
typeahead) para paciente (`:151`) e profissional (`:239`), e `agenda/page.tsx:34` carrega
`take: 1000` pacientes para dentro desse select. O `docs/design-system-app.md:82` já
especificava "Combobox (busca de paciente) via command/popover", mas o design system não
tinha Combobox/Command (só `popover.tsx` + `input.tsx`) — **spec não implementada**, não
lacuna.

**Classificação (Passo 3)**: 📋→🐛 — a regra existia na spec do DS; faltava o componente.

**Decisão do dono**: Combobox no client (busca sobre a lista já carregada), sem dependência
nova nem backend — suficiente para a escala do beta.

**Fix**: novo `packages/ui/src/combobox.tsx` (Radix Popover + input de busca + lista
filtrada; sem acento via `normalize`, navegação por teclado, lista renderizada limitada a
`MAX_VISIBLE=50` — a busca é que estreita). `appointment-dialog.tsx` troca os dois
`<Select>` (paciente e profissional) por `<Combobox>` com opções memoizadas. Duração segue
`<Select>` (lista curta e fixa).

**Follow-up aberto**: busca no servidor (remove o `take: 1000` e escala para qualquer
tamanho de clínica) fica para quando alguma clínica passar de ~1000 pacientes.

**Regressão**: componente de UI sem runner no `apps/web` → type-check (web + ui) + lint +
revisão. Smoke ao vivo no beta: abrir o agendamento, digitar parte do nome, selecionar.

**Status**: corrigido.

## B15 — "Visão geral" e "Encontros" mostram a mesma coisa

**Reportado**: 2026-07-28, beta interno (JV) — a diferença entre as duas abas não fica
clara.

**Causa raiz**: na ficha do paciente (`pacientes/[id]/page.tsx`) as abas "Visão geral"
(`overview`) e "Encontros" (`consultas`) renderizavam o MESMO nó `timeline` — a primeira na
coluna esquerda (+ calendário/briefing/docs na lateral), a segunda sozinha. Sobreposição de
100%. Agravante de nomenclatura: "Encontros" nomeava a aba (`Appointment`) e também o item
`/encontros` da barra lateral (`ConsultationSession`, sessões do scribe) — duas entidades,
mesmo nome. `handoff-dashboard.md:24` mandava não fundir.

**Classificação (Passo 3)**: 🐛 bug de código (abas idênticas) + nomenclatura (decisão do
dono).

**Decisão do dono**: diferenciar + renomear.

**Fix**: `patient-tabs.tsx` renomeia a aba `consultas` de "Encontros" para **"Histórico"**
(o valor do param segue `consultas` para não quebrar links). `page.tsx`: a "Visão geral"
passa a mostrar só os **últimos 3 encontros** (prévia compacta, sem as ações de rascunho) +
link "Ver todos os encontros (N)" que leva à aba "Histórico"; a `timeline` completa fica só
no "Histórico". Cada aba ganha função própria e o nome deixa de colidir com a barra lateral.

**Regressão**: UI sem runner → type-check + lint + revisão. Smoke ao vivo: abrir a ficha,
conferir prévia na Visão geral + lista completa no Histórico.

**Status**: corrigido.

## B23 — Não existe "admin principal" (dono da clínica)

**Reportado**: 2026-07-28, beta interno (JV) — "não existe um admin principal".

**Causa raiz**: o modelo não tinha dono. `organization`/`member` (schema.prisma) não
guardavam quem criou a clínica, e `team.ts` só impedia auto-remoção — um ADMIN convidado
podia `removeMember` do fundador ou `updateMemberRole` rebaixando-o (só barrado quando era o
ÚLTIMO ADMIN). Com dois ADMINs, o fundador/pagante ficava exposto: remover, rebaixar,
cancelar assinatura, exportar o acervo.

**Classificação (Passo 3)**: 📋 lacuna de spec (não havia conceito de dono) → decisão do
dono: implementar agora.

**Decisão do dono**: proteger o dono de remoção/rebaixe por outros ADMINs. **NÃO** travar
cobrança/exportação ao dono — se o dono sumir, alguém precisa poder agir (decisão explícita).

**Fix**:
- `organization.ownerUserId` (schema + migration `20260729010000_dono_clinica`, com backfill:
  dono = ADMIN mais antigo de cada clínica existente). Campo único → invariante "1 dono por
  clínica" por construção.
- `auth.ts`: `ownerUserId` como additionalField com `input:false` (só o servidor grava, nunca
  o cliente na criação).
- `onboarding.ts`: grava `ownerUserId = criador` na 1ª conclusão do onboarding (first-write-
  wins; quem conclui é o criador, já validado por `organization:update`).
- `team.ts`: `removeMember` e `updateMemberRole` recusam ação de outro ADMIN sobre o dono, e
  nem o dono pode deixar de ser ADMIN. Regra pura `isOwnerProtectedFrom` em `@repo/contracts`.
- UI (`team-client.tsx`): badge "Dono" + esconde "Remover"/"Trocar papel" do dono para os
  outros (o servidor é a garantia; a UI só reflete).

**Regressão**: `isOwnerProtectedFrom` com 4 casos em `permissions.test.ts` (20/20 verdes).
Os guards de I/O (team.ts) por type-check + lint + revisão.

**Follow-up (decisão do dono: NÃO fazer agora)**: cancelar assinatura e exportar acervo
seguem liberados a qualquer ADMIN.

**Migration**: `20260729010000_dono_clinica` **aplicada** (`migrate:deploy` rodado pelo dono).

**Status**: corrigido.

## B27 — Modo ditado (ditar o resumo em vez de gravar a conversa)

**Reportado**: 2026-07-28, beta interno (JV) — "adicionar modo ditador".

**Causa raiz**: não era bug, era feature com o motor quase pronto. `SCRIBE_DICTATION_PROMPT` +
`scribeSystemPromptFromMode` (`adapters/prompt.ts`) e `ProntuarioService.processDraft(draftId,
{ mode })` já existiam e eram testados, mas os fios não estavam ligados: o worker chamava
`processDraft(draftId)` sem `mode`, `ScribeJobSchema` não carregava `mode`, e não havia valor
`DITADO` no enum de captura nem card no seletor.

**Classificação (Passo 3)**: 📋 pedido de feature → decisão do dono: ligar agora.

**Decisão do dono**: entra no beta. Design: "Ditar" grava NESTE aparelho (mic do PC/celular,
um único locutor) e a IA processa com o prompt de ditado — 4º card ao lado de Celular,
Computador e Manual.

**Fix (ligando os fios)**:
- `enums.ts`: `CaptureMethodSchema` ganha `DITADO`; `deviceRecordsCapture` grava DITADO como
  COMPUTADOR; novo `scribeModeForCapture(captureMethod)` (DITADO→"DITADO", resto→undefined).
- Enum Prisma `CaptureMethod` + migration `20260729020000_captura_ditado` (`ADD VALUE`).
- `ScribeJobSchema` ganha `mode` opcional (`AMBIENTE`/`DITADO`).
- `scribe.ts`: `chooseCapture` conta DITADO como captura com IA (checa franquia);
  `finalizeRecording` deriva o `mode` do `captureMethod` e o enfileira.
- `worker/scribe/route.ts`: repassa `mode` ao `processDraft`.
- `session-client.tsx`: 4º card "Por ditado" (grava neste aparelho via `deviceRecordsCapture`).

**Regressão**: `scribeModeForCapture` + `deviceRecordsCapture("DITADO")` em `enums.test.ts`
(7 verdes); `process-job.test.ts` e `prompt.test.ts` seguem verdes (18). Type-check nos 4
pacotes + lint.

**Migration**: `20260729020000_captura_ditado` **aplicada** (ADD VALUE no enum).

**Status**: corrigido.

## B25 — Nada dispara quando chega o horário da consulta

**Reportado**: 2026-07-28, beta interno (JV).

**Causa raiz**: NÃO era bug de lógica — a regra de disparo (`reminder.ts`, pura e testada) e o
sweeper (`whatsapp-sweep`) já existiam. Três coisas mantinham tudo parado, todas fora do
código: (1) o agendamento que chama o sweeper vivia só num COMENTÁRIO ("não versionado"); (2)
a flag `NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS` estava desligada; (3) os templates do WhatsApp
são placeholders `..._PENDENTE` (dependem de aprovação da Meta).

**Classificação (Passo 3)**: 📋 pedido de feature → decisão do dono: lembrete do PACIENTE via
WhatsApp; agendamento por Vercel Cron.

**Fix (a parte que é código)** — QStash Schedule (o Vercel Cron do Hobby só roda 1×/dia):
- `apps/web/scripts/setup-qstash-schedule.ts` (`pnpm --filter web whatsapp:schedule`): script
  idempotente que cria/atualiza o QStash Schedule (a cada 30 min → `POST
  /api/worker/whatsapp-sweep`). O agendamento deixa de viver só num comentário — vira artefato
  versionado, independente do plano da Vercel.
- `whatsapp-sweep/route.ts`: só o comentário do cabeçalho muda — o endpoint já aceitava o POST
  assinado do QStash (nenhuma mudança de lógica).
- `docs/RUNBOOK-lembretes-whatsapp.md`: runbook do que ligar (env, Meta, redeploy, schedule) +
  nota de custo no Neon.

**Custo (dúvida do dono)**: com a feature desligada, cada passada retorna ANTES de qualquer
query (só um `200` vazio) — zero custo. Ligada, o volume é pequeno; o que pesa é manter o
compute do Neon acordado, mitigado por cadência de 30 min (padrão) e horário restringível via
`SWEEP_CRON` (ex.: `0,30 6-22 * * *`).

**O que depende de você (infra/negócio, não código)**:
- `WHATSAPP_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID` + templates aprovados pela Meta
  (`WHATSAPP_TEMPLATE_*`, hoje `..._PENDENTE`; aprovação leva dias e é o gargalo real).
- `NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS=1` (exige redeploy) + rodar o script do schedule.

**Regressão**: `reminder.ts` já tem testes (janela/colisão). O sweeper não mudou de lógica —
type-check + lint.

**Status**: corrigido no código (agendamento versionado via QStash Schedule); o disparo real
aguarda env + templates da Meta.

## B26 — Editar o modelo de nota do prontuário (sem UI)

**Reportado**: 2026-07-28, beta interno (JV) — "permitir editar campos personalizados".

**Classificação (Passo 3)**: 💬+📋. Três leituras possíveis (tipo de encontro, anamnese já
editável, `ProntuarioTemplate`). O dono confirmou: **editar o modelo de NOTA**. O
`ProntuarioTemplate` (reagrupa os 13 campos canônicos em seções) já existia no banco e era
semeado, mas **não tinha UI** — só dava para usar os defaults (SOAP adaptado/clássico). NÃO é
"campo novo na ficha": isso criaria um segundo lugar onde mora dado clínico, conflitando com
exportação/FHIR (alerta do `anamnese.ts`).

**Fix**:
- `@repo/contracts`: `SaveNoteTemplateSchema` + `noteTemplateCoverage` (puro, testado). Regra
  central: um modelo é uma PARTIÇÃO dos 13 campos — cada um em exatamente uma seção; senão um
  campo preenchido pela IA ficaria invisível na revisão.
- `lib/actions/note-templates.ts`: CRUD (`saveNoteTemplate`/`setDefaultNoteTemplate`/
  `deleteNoteTemplate`), RBAC `prontuario:create`, AuditLog. Guardas: 1º modelo nasce padrão;
  não remove o padrão nem o único.
- `/ajustes/modelos-nota` (página + `NoteTemplates`): lista, editor que distribui os campos em
  seções (chips + "+ Campo" por seção; avisa campos sem seção), tornar padrão, excluir. Item
  novo no hub de Ajustes (só para quem atende).

**Regressão**: `noteTemplateCoverage` + `SaveNoteTemplateSchema` com 6 casos em `scribe.test.ts`.
UI sem runner → type-check + lint + revisão; smoke ao vivo no beta.

**Status**: corrigido.

## B34 — Anexar foto de prontuário falha em produção (limite de 1MB da server action)

**Reportado**: 2026-07-31, produção — anexar foto de prontuário na ficha do paciente falha com
erro genérico. Vale para QUALQUER foto de celular.

**Causa raiz**: `uploadImportedRecord` era uma server action e o arquivo trafegava pela Vercel.
`apps/web/next.config.ts` não define `experimental.serverActions.bodySizeLimit`, então vale o
default do Next: **1MB**. Uma foto A4 de celular tem 2-5MB. O contrato declara
`MAX_IMPORTED_FILE_BYTES = 15MB` e 20 arquivos por chamada — números que o TRANSPORTE nunca
deixou honrar. A lógica de validação estava correta; o que falhou foi o transporte.

**Classificação (Passo 3)**: 🐛 bug de código **+** 📋 lacuna de spec — a SPEC especificou
`server action uploadImportedRecord(FormData)` sem considerar o limite da plataforma
(SPEC-WEB-SITE api_spec, campo `transporte_b34`). Não passou nos gates porque `apps/web` não tem
runner e o teste ponta a ponta foi registrado como "human step" nos Sprints 1-2.

**Fix**: transporte PRESIGNADO, espelhando o scribe (áudio → S3 direto).
- `@repo/core` `finalizeImportedUpload(storage, {...})`: lê os bytes DE VOLTA do S3 (magic bytes
  por `readRange` de ~32 bytes; `pageCount` do PDF), homogeneidade, e move `tmp-imported/`→
  `imported/` gravando o Content-Type DETECTADO (via `copyObject` com `MetadataDirective:REPLACE`,
  senão o download serviria o header errado e o `<iframe>` quebraria). Recebe o `StoragePort` por
  parâmetro → testável com storage falso. Concorrência limitada (não 60 round-trips seriais).
- `@repo/contracts`: `PresignImportedUploadSchema`, `FinalizeImportedRecordSchema` (o `recordId` é
  TOKEN DE CAPACIDADE gerado no servidor, charset restrito anti path-traversal); `ContentLength`
  opcional no `PutAudioRequestSchema`. `StoragePort` ganhou `readRange` e `copyObject`; o
  `getUploadUrl` do S3 assina o `ContentLength` exato (o S3 recusa corpo de outro tamanho).
- `apps/web/lib/actions/imported-records.ts`: `presignImportedUpload` (valida papel/rate-limit/
  franquia/paciente/tetos → N URLs PUT presignadas para `tmp-imported/`) + `finalizeImportedRecord`
  (chama o core, cria a linha + AuditLog, enfileira a extração). O cliente
  (`imported-records-section.tsx`) faz presign → PUT direto no S3 → finalize.
- `tmp-imported/` ganha regra de ciclo de vida no S3 (backstop de upload abandonado, como
  `tmp-audio/`) — ver docs/CONTEXTO-BETA-DEPLOY.md.
- NÃO mudou: `verifyImportedFile`/`detectImportedMime`, o modelo, o guard F4, a badge de D41, o
  rate limit por tenant. `next.config.ts` não muda (o arquivo não passa mais pela action).

**Regressão**: `finalize.test.ts` (@repo/core, 6 casos com storage FALSO) prova a parte de
segurança que a QA manual não cobria — mime mentiroso RECUSADO **e o objeto APAGADO do S3**, PDF
> 20 páginas recusado, objeto ausente recusado, e o feliz copia com o mime detectado + limpa o
tmp. `imported-record.test.ts` cobre os dois schemas (inclui recordId com `../` recusado).
Ponta a ponta (foto 3MB conclui; 20 fotos; header png+bytes de exe recusado no finalize) segue
como smoke ao vivo (apps/web sem runner + precisa de S3 + navegador).

**Verificado ao vivo** (2026-08-03, conta `medico-qa@zyma.dev`): foto de 2,48MB conclui (era o
caso que falhava), lote de 20 fotos conclui, PDF de 21 páginas recusado. Extração por IA não
testada por falta de crédito do provedor (fora do escopo do B34 — transporte de upload é o que
este bug cobre).

**Status**: corrigido e verificado.

## B35 — Suporte: envio preso para sempre quando a rede cai (falha de transporte)

**Reportado**: 2026-08-03, gate `testar-sistema:falhas` do sprint 4 (SPEC-WEB-SITE). Não veio de
usuário: veio de sabotagem controlada, que é onde este tipo de bug aparece antes do cliente.

**Causa raiz**: `apps/web/components/suporte/ticket-thread.tsx:88` e
`apps/web/components/suporte/new-ticket-dialog.tsx:126` faziam `await` na server action **sem
`try/catch`**. A falha tem duas formas, e só uma estava tratada:

- erro de **NEGÓCIO** — a action rodou no servidor e RESOLVEU com `{ ok:false, error, code }`. O
  componente lia o campo, mostrava a frase, destravava o botão e preservava o texto. Correto.
- falha de **TRANSPORTE** — navegador offline, túnel da server action caído no meio, deploy que
  trocou o id da action. A chamada nem chega ao servidor: a promessa **REJEITA** com
  `TypeError: Failed to fetch`. Não existe `resultado.ok` para ler, porque não existe `resultado`.

No segundo caso, `setEnviando(false)` nunca rodava. Consequência composta: o botão girava para
sempre anunciando `aria-busy="true"` (trabalho que não existe mais, para quem usa leitor de
tela), o campo ficava travado em `disabled` (a pessoa não conseguia nem corrigir o texto antes de
tentar de novo) e, no diálogo, o `fechar()` sai cedo enquanto `enviando` for true — **tela sem
saída, com o texto da pessoa preso dentro**. Falha calada, justamente na tela que existe para
quando algo falhou.

**Classificação (Passo 3)**: 🐛 bug de código. A SPEC 4.2 nomeia o caso alternativo por escrito
("offline → definido"); o código é que não o implementou. Não é lacuna de spec.

Por que passou por três gates verdes: `verificar-seguranca:full`, `conserta-design-ruim` e
`acessibilidade` olham o código e a tela em repouso — nenhum deles derruba o transporte no meio de
um envio. É a mesma fresta do B34, que agora tem runner (D47) para fechar.

**Fix**: `try/catch/finally` em volta do `await` nos dois componentes.
- O `finally` garante o `setEnviando(false)` **inclusive nos `return`** do caminho de erro de
  negócio — é ele que destrava o botão, o campo e (no diálogo) a saída.
- O `catch` mostra a MESMA frase do erro de negócio. As duas subiram para `@repo/contracts`
  (`SUPPORT_FALHA_ABERTURA`, `SUPPORT_FALHA_RESPOSTA`) e agora são ditas pelo servidor e pelo
  cliente a partir de uma cópia só: duas divergiriam na primeira revisão de copy, e para quem
  escreveu "a rede caiu" e "o banco caiu" são o mesmo acontecimento.
- Nenhum caminho de falha limpa os campos. Perder o que se escreveu por causa de uma falha de rede
  é o jeito mais rápido de fazer alguém desistir de pedir ajuda.

**Regressão**: `apps/web/components/suporte/support-offline.test.tsx` — 7 casos que nasceram
vermelhos de propósito (4 falhando, 3 já verdes) e sabotam a action com
`mockRejectedValue(new TypeError("Failed to fetch"))`. A régua é a dos outros estados de erro do
produto: a pessoa precisa (a) saber que não foi, (b) continuar com o texto que escreveu e (c)
poder tentar de novo. Cobre thread e diálogo, e prova também que o sucesso falso não acontece
(sem toast, sem `router.push`, sem fechar o diálogo).

**Status**: corrigido.

## B36 — Diálogos devolvem o foco ao `<body>` ao fechar (sistêmico, 26 telas)

**Reportado**: 2026-08-03, gate `acessibilidade` do sprint 4. 🔴 por alcance, não por gravidade
individual.

✅ **Corrigido em 2026-08-04** (branch `feat/web-s6-revisao-ui`). Foi tratado no PRIMITIVO, como
previsto: uma passada cobrindo as 26+ telas, e não 26 remendos. Detalhe da correção no fim da
entrada.

**Causa raiz**: está na BIBLIOTECA, não no wrapper do projeto. O `DialogContentModal` do
`@radix-ui/react-dialog` (`dist/index.mjs`, no handler de `onCloseAutoFocus`) faz:

```js
onCloseAutoFocus: composeEventHandlers(props.onCloseAutoFocus, (event) => {
  event.preventDefault();
  context.triggerRef.current?.focus();
}),
```

O `preventDefault()` cancela a restauração automática de foco do `FocusScope`, e a substitui por
"focar o gatilho". Só que `context.triggerRef` só é preenchido por um `<DialogTrigger>` — e um
diálogo aberto por ESTADO (`open={aberto}`, o padrão em quase todo o app) não tem gatilho
registrado. `triggerRef.current` é `null`, o `?.` engole silenciosamente, e como o comportamento
padrão já foi cancelado o foco cai no `<body>`.

Efeito para quem depende disso: ao fechar o diálogo, o foco volta ao topo do documento. Quem
navega por teclado percorre o cabeçalho e o menu inteiros de novo para voltar ao ponto onde
estava; quem usa leitor de tela perde o contexto sem nenhum anúncio. Viola WCAG 2.4.3 (Focus
Order). `packages/ui/src/dialog.tsx` não passa `onCloseAutoFocus` e portanto não neutraliza.

**Alcance levantado**: **26 dos 33** arquivos com `DialogContent` fora do `packages/ui` não usam
`DialogTrigger` — agenda (`appointment-dialog`, `connect-calendar`), financeiro
(`transaction-dialogs`, `finance-settings`), estoque, equipe (`team-client`), novo paciente,
`import-wizard`, `stage-dialogs`, scribe (`anamnese-dialog`, `cancel-encounter-dialog`,
`share-dialog`, `documents-panel`), assinatura (`signature-panel`), `terms-gate`, registros
importados e ajustes (`plan-change-dialog`, `cancel-dialog`, `note-templates`,
`anamnese-templates`, `pricing-card`).

**Correção local que já existe** (o padrão a generalizar): a 4.2 resolve por conta própria em
`apps/web/components/suporte/support-page-client.tsx:102,120` — guarda o gatilho num `useRef` e
devolve o foco a ele no fechamento. Funciona, mas é uma correção por tela: 26 lugares para
lembrar, e o 27º diálogo que alguém criar nasce quebrado de novo.

**Fix proposto** (uma passada, não 26): tratar no wrapper `packages/ui/src/dialog.tsx` — deixar o
`FocusScope` restaurar o foco quando não há gatilho registrado, em vez de cada tela reimplementar
o `useRef`. Precisa de verificação tela a tela porque o diálogo aberto a partir de um item que
DESAPARECE depois da ação (excluir, arquivar) não tem para onde devolver o foco: nesse caso o
destino certo é o container da lista ou o cabeçalho da seção, e isso é decisão de tela.

**Regressão prevista**: caso no `packages/ui/test/a11y.test.tsx` (diálogo sem `DialogTrigger` →
foco NÃO cai no `<body>` ao fechar) + varredura das 26 telas.

**Dono**: `frontend-developer`, em passada própria de QA de acessibilidade.

**Correção aplicada** (2026-08-04):

- **Alcance real era MAIOR do que o ticket dizia.** O B36 citava só `dialog.tsx`, mas o
  `AlertDialogContent` (`packages/ui/src/alert-dialog.tsx`) tem o MESMO defeito — compartilha a raiz
  do Radix e também é aberto por estado (ex.: `DeleteDialog` em
  `components/ajustes/note-templates.tsx`). O fix cobre os DOIS primitivos.
- **Onde**: hook interno `packages/ui/src/use-restore-focus.ts` (`useRestoreFocusOnClose`),
  consumido por `DialogContent` e `AlertDialogContent`. Ele **captura** quem tinha o foco no
  `onOpenAutoFocus` (= `onMountAutoFocus` do `FocusScope`, que dispara ANTES de o foco entrar no
  diálogo — capturar num `useEffect` do wrapper seria tarde) e **restaura** no `onCloseAutoFocus`.
- **Ordem caller-vs-primitivo**: o handler do wrapper roda como `props.onCloseAutoFocus`, ou seja,
  ANTES do handler interno do Radix (que faz `preventDefault()` + `triggerRef.current?.focus()`). O
  wrapper primeiro repassa ao `onCloseAutoFocus` que o caller tenha passado (o caller decide antes);
  se o caller não barrou o default, o wrapper `preventDefault()` e foca o gatilho capturado — o que
  também neutraliza o handler do Radix (o `composeEventHandlers` pula o próximo quando o default já
  caiu). Só age com alvo real: `document.contains` (nó ainda no DOM) e descarta o `<body>`. Quando HÁ
  `DialogTrigger`, o `activeElement` na montagem É o gatilho — restaurar coincide com o nativo, sem
  regressão.
- **Remendo removido**: `apps/web/components/suporte/support-page-client.tsx` não guarda mais o
  gatilho num `useRef` nem faz `setTimeout(focus)` — o primitivo cobre. Sem dead code.
- **Provas**: `packages/ui/test/dialog-focus.test.tsx` (novo — `Dialog` e `AlertDialog` abertos por
  estado devolvem o foco ao gatilho, incluindo fechar por Esc); o teste de foco de
  `apps/web/components/suporte/support-page-client.test.tsx` passa AGORA sem depender do workaround.
  `@repo/ui` e `web`: `test` + `check-types` + `lint` verdes.

**Status**: corrigido.

## B37 — Guard de dado clínico não é a garantia estrutural que a doc afirma

**Reportado**: 2026-08-03, pentest do sprint 5 (SPEC-WEB-SITE 5.2 alvo 8), por
`security-auditor`.

**Contexto**: o AGENTS.md invariante 3 e `docs/REGRA-ACESSO-DADO-CLINICO.md`
afirmam que `scripts/check-clinical-access.mjs` **falha o build** e é "a trava que
não depende de ninguém lembrar". O pentest testou essa afirmação por execução.

**Reproduzido (PoC mínimo, sem banco)**: criei um arquivo temporário
`apps/web/lib/__pentest_bypass_probe.ts` (já apagado) com duas leituras de
`ProntuarioEntry.content` inteiro:
- **A** — notação de colchete, sem `select`: `(prisma as any)["prontuarioEntry"].findFirst({ where: { id } })` devolve a linha inteira, `content` incluso;
- **B** — SQL cru: `prisma.$queryRawUnsafe('SELECT content FROM "ProntuarioEntry" WHERE id = $1', id)`.

`node scripts/check-clinical-access.mjs` → **exit 0**, "nenhuma leitura fora de
lib/clinical-access.ts". O guard não pega nenhuma das duas. A regra `leitura-direta`
casa só `.prontuarioEntry.` (ponto), não colchete/variável; e o script não lê SQL.
(Uma terceira tentativa — alias de variável com `select: { transcript }` — FOI
pega, porque bate no nome do campo clínico. Só as que não citam campo escapam.)

**Agravantes (leitura + execução)**:
1. O guard está no script `lint` do `apps/web` (`"lint": "node ../../scripts/check-clinical-access.mjs && eslint ..."`), **não no `build`**. `turbo.json` mostra `tasks.build.dependsOn = ["^build", "db:generate"]` — sem `lint`. `next build` roda o eslint, mas não o script bespoke. Então `turbo run build` / `next build` (o que a Vercel roda) **não invoca o guard**.
2. **Não existe `.github/workflows`** — sem CI. Nada força `pnpm lint` antes do deploy. O guard só roda se um dev lembrar de rodar localmente. (O mesmo vale para `check-admin-access.mjs`, que a própria SPEC-ADMIN-OPERACAO.json:772 já apontava rodar só no lint.)
3. Escopo do guard é `["apps/web/app", "apps/web/lib"]` — exclui `packages/*` (onde `PrismaProntuarioRepository` lê draft/entry inteiros) e `apps/web/components`.

**Classificação**: 🔴 estrutural. Pela rubrica da própria SPEC (caso_alternativo
5.2: "guard contornável por import indireto → 🔴"). **Sem vazamento no código
ATUAL** — varri `apps/web`: nenhum `$queryRaw` em tabela clínica (só `SELECT 1` e
contadores `UsageCounter` parametrizados), nenhum acesso por colchete, e todas as
leituras de conteúdo passam por `clinical-access.ts` ou pelas exceções documentadas
(`share.ts`, `clinical-export.ts`). O achado é que a GARANTIA é ilusória, não que
há furo hoje.

**Fix sugerido** (não implementado — sou auditor): (a) fechar a detecção — pegar
`$queryRaw`/`$queryRawUnsafe`/`$executeRaw` que citem tabelas clínicas e acesso por
colchete/variável ao model; (b) ligar o guard ao build — `turbo.json` `build.dependsOn`
incluir `lint`, ou um step de guard no pipeline de build; (c) criar CI (GitHub Actions)
que rode `lint` (com os dois guards) + `check-types` + `test` em todo PR e ANTES do
deploy. Recorrência: o mesmo tipo de furo (guard que não roda no gate real) já foi
sinalizado para o admin — vale um guard único que rode no build de ambos os apps.

**Status**: **CORRIGIDO** (branch `fix/B37-guard-build`, mergeada em `dev`). Fix em
três camadas: (a) `scripts/clinical-access-rules.mjs` (novo, importável e testável)
passa a pegar notação de colchete (`prisma["prontuarioEntry"]`, com/sem `as any`) e
SQL cru (`$queryRaw*`/`$executeRaw*`) que cite tabela/coluna clínica; escopo ampliado
para `apps/web/components` + `packages/core`/`packages/contracts` (limpos, backstop de
graça), com `apps/admin` e `packages/db` excluídos com motivo escrito. (b) O guard
entra no `build` do `apps/web` (`"build": "node ../../scripts/check-clinical-access.mjs
&& next build"`), não só no `lint` — `turbo build`/Vercel agora falham no vazamento.
(c) **Furo extra achado na correção**: rodado de dentro de `apps/web` (como o `lint` do
app faz), o guard usava `process.cwd()` e procurava `apps/web/apps/web/app` → não
achava nada → **passava vazio**. A raiz passou a vir de `import.meta.url`. Regressão:
`apps/web/test/clinical-access-guard.test.ts` (12 testes; pega colchete e SQL cru,
verde no código real). **NÃO abordado (decisão do dono, fora do sprint)**: criar CI
(GitHub Actions) e estender a fiação de build ao guard do `apps/admin` — segue como
follow-up junto de DIV6 da SPEC-ADMIN-OPERACAO.

## B38 — Rate-limit de export de acervo clínico burlável em serverless

**Reportado**: 2026-08-03, pentest do sprint 5 (SPEC-WEB-SITE 5.2 alvo 6 e item
1c), por `security-auditor`.

**Reproduzido (por código; o número multi-instância é inconclusível sem deploy)**:
`apps/web/lib/actions/clinical-export.ts:98-109` aplica os dois tetos —
`EXPORT_RATE_LIMIT` (paciente, 5/h) e `CLINIC_EXPORT_RATE_LIMIT` (clínica inteira,
1/24h) — **exclusivamente** via `rateLimit('export:'+kind+':'+tenantId, limit)`, que
é o Map em memória de `apps/web/lib/rate-limit.ts`. A tabela `ClinicalExportJob` é
criada, mas só para TTL/expurgo do artefato (`expiresAt`), **não** para impor o teto
diário — não há consulta de "já exportou hoje?" no banco.

Consequência: cada instância serverless da Vercel tem o SEU Map. Com N instâncias
(escala horizontal, cold starts), o teto efetivo do acervo inteiro vira ~N/dia em vez
de 1/dia. Sob local (1 instância) NÃO reproduz — por isso o item foi marcado
"inconclusivo sem serverless"; o que se confirma por código é que o teto é
**per-instância**, então a burla existe por construção em produção.

**Impacto**: exige `billing:manage` + `prontuario:read_content` (ADMIN) e o dado é do
próprio tenant — não é vazamento cross-tenant. É **defeat de throttle**: (a) rate de
exfiltração do acervo clínico inteiro por um ADMIN malicioso / sessão roubada sem o
limite que a doc promete; (b) custo de compute + S3 no free-tier (o AGENTS diz que o
único gasto tolerado é crédito de IA). Pela rubrica da SPEC ("export de acervo clínico
é 🔴"), é 🔴. Amplifica dívida conhecida (troca do Map por Upstash, follow-up de B10).

**Fix sugerido**: mover os dois tetos para um contador durável — Upstash Redis (já
previsto) ou uma janela derivada de `ClinicalExportJob` no banco (`count` de exports do
tenant na janela, sob RLS). O caminho do banco tem o bônus de já existir a linha.

**Status**: **CORRIGIDO** (branch `fix/B38-export-rate-limit`, mergeada em `dev`).
Tomado o caminho do banco (sem serviço novo, decisão do dono): `packages/db/src/
repositories/clinical-export.repository.ts` (novo) conta linhas de `ClinicalExportJob`
por tenant/escopo/janela sob RLS. Duas garantias verificadas antes: todo export
bem-sucedido cria linha (paciente PRONTA, clínica PENDENTE) e nenhuma rotina apaga
linha (expurgo só muda status → EXPIRADA), então `count` por `createdAt` é confiável.
O teto da clínica (1/24h) fecha a corrida com `pg_advisory_xact_lock(hashtext('export:
CLINICA:'+tenant))` — lock **xact-level**, seguro sob o PgBouncer do Neon — contando e
criando o job na mesma transação. O teto de paciente (5/h) vira barreira durável com
uma janela de corrida residual estreita, documentada e tolerável para throttle
anti-exfiltração; o Map em memória fica como primeira barreira barata. Sem migration
(reutiliza `ClinicalExportJob`). Regressão: `packages/db/test/clinical-export-rate-
limit.test.ts` (banco real, `RUN_DB_TESTS=1`); `@repo/db` 60/60 verde.

---

## Follow-ups abertos após a rodada de correção B39–B45 (04/08/2026)

Nenhum bloqueia; todos precisam de decisão ou de ambiente que o agente não tem.

1. ~~**Drift do `ShareAccessLog` (achado do B41).**~~ **RESOLVIDO como B46** (04/08).
   Auditoria completa de `pg_policies` × migrations: era o ÚNICO drift (nada removido,
   nada nega-tudo). Migration idempotente `20260804020000_sharelog_rls_drift` codifica a
   policy; comentário superado corrigido no header dela. Como dev e prod são o MESMO
   banco Neon, não há "conferir prod" separado — o drift era único e já está versionado.
   Ver B46 acima.
2. ~~**B43 camada 2 (constraint no banco).**~~ **RESOLVIDO (04/08).** A constraint
   `EXCLUDE` foi aplicada ao banco dev+prod compartilhado após cancelar os 5
   agendamentos mínimos que quebravam as 7 sobreposições (dado de teste). Como dev e
   prod são o MESMO banco, não há um "deploy de prod" separado a preparar — quando prod
   for separado, nasce das migrations SEM overlaps (são dados, não schema). Ver B43 acima.
3. **B39 enforcement da CSP.** Hoje é `Content-Security-Policy-Report-Only`. ✅ O
   `report-uri` e o endpoint de coleta (`/api/csp-report` — filtra ruído de extensão,
   dedupe, log no servidor, NÃO Sentry) já ENTRARAM (merge `311d03b`). Percurso manual
   das rotas públicas alcançáveis (login/privacidade/signup) sem violação; os fluxos
   AUTENTICADOS (dashboard, ficha, scribe, visualizador de PDF, /suporte, retorno do
   Stripe) não foram percorridos ao vivo — exigem sessão, que o agente não cria — e
   ficam para um percurso humano com DevTools OU para o endpoint capturar quando o beta
   voltar a ter uso. FALTA o enforcement: trocar o header para enforcing, migrar
   `script-src 'unsafe-inline'` para nonce por request (o `proxy.ts` é o lugar), e
   apertar os wildcards de S3 para o host exato do bucket — só DEPOIS de observar os
   reports (errar quebra a hidratação e o app fica em branco).
4. **B37/DIV6 — guard no build do `apps/admin` + CI.** O fix do B37 pôs o guard clínico
   no build do `apps/web`; o guard do admin (`check-admin-access.mjs`) ainda roda só no
   lint (DIV6 da SPEC-ADMIN-OPERACAO), e **não existe `.github/workflows`**. Criar CI que
   rode lint+guard+testes antes do deploy cobre os dois apps de uma vez.
5. **Envs de produção a setar**: `CONTACT_FORM_SECRET` (B45 — o fallback é público) e
   recriar o cupom/promotion code do Stripe **live** com as restrições do B42 (imutáveis,
   os atuais nasceram sem).
6. **Índice A* de `FinanceTransaction.paidAt`** (gatilho de escala achado no gate
   `testar-sistema` do sprint 6). O KPI "Caixa de hoje" e o ledger recortam por janela de
   `paidAt`, mas não há índice em `paidAt` — o melhor disponível é `(tenantId, type, status)`
   e o `paidAt` fica como filtro residual, então o custo cresce com o histórico TOTAL de
   lançamentos realizados, não com a janela de 1 dia. **Confortável hoje** (clínica pequena,
   free tier); vira "atenção" com volume. Fix preventivo de uma linha: `@@index([tenantId,
   status, paidAt])` — beneficia o KPI, a aba de fluxo de caixa e o ledger. Não aplicado
   agora de propósito (não é defeito, e o sprint 6 é revisão de UI).
7. **Verificação real dos e-mails no Gmail/Outlook** (passo 5 do sprint 6). A cor do rodapé
   foi corrigida (passa AA), mas a renderização cross-client dos 3 e-mails branded exige
   envio real — passo humano, o agente não acessa cliente de e-mail.
8. **B36 — foco após EXCLUSÃO bem-sucedida** (🔵, achado no fecho do sprint 6). Quando o
   diálogo que fecha REMOVE a linha que o abriu (delete de modelo que sucede), o opener sai
   do DOM e o `document.contains` cai no default do Radix (foco no `<body>`). O caminho
   comum (cancelar) restaura certo. Encaminhar o foco a um vizinho lógico após exclusão é
   refinamento por-tela, fora do primitivo — não bloqueia.

| B65 | 2026-08-07 | 🟡 | web/suporte · corrida de `lastMessageAt` | SPEC-WEB-SITE sprint 4 (4.2/4.3) | Os dois pontos de escrita do lado da CLÍNICA (`apps/web/lib/actions/support.ts`, na resposta do usuário e na reabertura) leem `lastMessageAt`, comparam com `nextLastMessageAt` **em memória** e gravam o máximo. Isso só vale para escritas sequenciais: com duas transações SOBREPOSTAS — a clínica respondendo enquanto o admin responde, que é o cruzamento mais provável agora que a fila do painel existe — as duas leem o MESMO valor antigo antes de qualquer uma escrever, e a última a commitar grava o máximo calculado com a leitura obsoleta. A comparação vira exatamente a sobrescrita cega que ela existia para impedir, e a thread ANDA PARA TRÁS. Consequência: o chamado recém-respondido volta a parecer o mais parado na fila do admin (`ORDER BY status, lastMessageAt ASC`) e pode disparar o destaque de SLA de 48h sem ter esperado. Provado contra o banco de dev em `packages/db/test/support-last-message-race.test.ts` (chamado em 10h, resposta de 12h commita primeiro, a de 11h depois → coluna termina em 11h). Achado pelo gate `testar-sistema:features` do sprint 3 do admin. **Fix pronto e já aplicado do lado do painel**: `avancarLastMessageAt`, exportado de `@repo/db/support-reply`, que move a comparação para o `where` do `updateMany` — sob READ COMMITTED quem compara é o Postgres no instante da escrita. Trocar as duas chamadas do web por ele. Não corrigido no sprint 3 porque é feature de outra SPEC | — | **aberto** — dono: `fullstack-developer` |

## Linhas PROPOSTAS pelo gate `verificar-seguranca:full` do sprint 8 (2026-08-10)

Escritas pelo `security-auditor` a partir de `docs/gates/8-verificar-seguranca-full.md`,
sobre `8451bf7` (`feat/admin-s8-suspensao`). **Nada foi corrigido** — os dois 🔴 bloqueiam
o `done` do sprint e o 🟡 B80 bloqueia o deploy. O B84 não é bug: é decisão do dono.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B78 | 2026-08-10 | 🔴 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | A `idempotencyKey` da pausa é `tenant-pausar-<tenantId>-<criadoEm>` e o `criadoEm` vem do CLIENTE, validado só como ISO (`packages/contracts/src/suspension.ts:123`), sem frescor nem vínculo com a tentativa. O Stripe retém chave por 24h e REPETE a resposta original sem executar. Sequência suspender→reativar→suspender reenviando o mesmo carimbo (o payload da server action é replicável; ou aba parada na etapa 2) faz o Stripe devolver o 200 antigo SEM pausar; `pausarCobrancaDaAssinatura` só olha a ausência de exceção (`stripe-admin.ts:1071-1076`) e devolve `pausada: true`; a action grava a suspensão e a tela afirma "cobrança pausada". Resultado: **clínica sem acesso E sendo cobrada** — o desfecho que a D61 proíbe | (1) `subscriptions.retrieve` após o update e afirmar `pause_collection.behavior === "void"` antes de gravar no banco — leitura não passa pelo cache de idempotência; (2) nonce do SERVIDOR por tentativa (pausar/retomar são idempotentes por natureza, a chave não protege nada aqui); (3) recusar `criadoEm` com mais de ~10 min | **corrigido (10/08)** — as duas camadas: (a) `subscriptions.retrieve` DEPOIS do update, confirmando `pause_collection.behavior === "void"` antes de a action gravar; leitura não passa pelo cache de idempotência, então é a única forma de ver o estado real. Confirmar o `behavior` além da presença importa: `keep_as_draft` também é pausa, e é a errada. (b) janela de 10 min no `criadoEm` (`SUSPENSION_CARIMBO_VALIDO_MS`), que aceita relógio adiantado em até 1 min — negar por isso puniria quem tem o horário mal ajustado. A retomada ganhou a mesma leitura de volta, e ali ela pega um segundo modo: `pause_collection: null` em vez de `""` passaria sem efeito. Os testes do gate viraram prova do conserto: o dublê da sabotagem ganhou `retrieve` lendo o estado REAL (não o cache), e o bloco que reproduzia o bug agora prova que a suspensão é RECUSADA em vez de mentir |
| B79 | 2026-08-10 | 🔴 | web/guard de suspensão | SPEC-ADMIN-OPERACAO sprint 8 (8.2) · D66 | O gate da D66 entrou só em `requireAppContext` (`apps/web/lib/app-context.ts:190-219`). A porta PARALELA das rotas de API, `getApiContext` (:125-162), não lê `tenantSuspension` — e suspender não revoga sessão. `pause_collection` não muda o `status` da assinatura no Stripe, o webhook copia esse status (`api/webhooks/stripe/route.ts:101`) e `assertActiveSubscriptionApi` deixa passar. Clínica suspensa continua obtendo 200 em `POST /api/deepgram/token` e no SSE de `/api/consulta/[id]/stream`: transcrição rodando, custo de ASR/IA contra o orçamento free-tier, **sem cobrança** (pausada com `void`). **Segunda ocorrência da classe**: o comentário em `app-context.ts:139-151` descreve o mesmo furo, nas mesmas rotas, para assento inativo (Épico 21, 1.3.5). O teste de alcance existente prova que a EXCEÇÃO não vazou, não que o GATE cobre todas as portas | Ler a suspensão em `getApiContext`, na mesma rodada da membership, e devolver 403 (API não redireciona), sem opção de escape. **Guard automático (regra 5)**: tabela porta × bloqueio em `apps/web/test/app-guard-cobertura.test.ts`, para o próximo bloqueio nascer obrigado a preencher as duas colunas | **corrigido (10/08)** — `getApiContext` lê a suspensão na mesma rodada da membership e devolve **403 `tenant_suspended`** (não redirect: `fetch` que recebe HTML onde espera JSON é outro bug). SEM opção de escape aqui, de propósito: as duas portas da D65 (exportar acervo, abrir chamado) são server actions e páginas, não rotas de API — escape sem uso é risco. E a trava que impede a TERCEIRA ocorrência: `apps/web/test/app-guard-cobertura.test.ts`, uma tabela porta × bloqueio (assento inativo, clínica suspensa, assinatura inativa) que reprova quando uma célula fica vazia. O comentário sobre o mesmo furo já existia no código quando o defeito se repetiu — prova de que comentário não segura padrão |
| B80 | 2026-08-10 | 🟡 | admin/Stripe · credencial | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D8 · D61 | A restricted key de PRODUÇÃO é least-privilege com escrita só em `Prices`, `Products` e `Subscription Schedules` (`docs/specs/SEGURANCA-ADMIN.md:159-160`), e `Subscription Schedules` ≠ `Subscriptions` na matriz do Stripe. `pausarCobrancaDaAssinatura` chama `subscriptions.update` → precisa de `subscriptions.write`, que a lista NÃO cobre. Em dev a chave é a `sk_test_` completa do web como stand-in (D8), então funciona aqui e quebraria só em produção — onde o `env.ts:52-62` ainda EXIGE `rk_`. Falha do lado seguro (`auth` → `bad_gateway`, banco intocado, clínica não suspensa), mas a feature nasce **morta em produção**, e o risco derivado é o operador resolver à mão no dashboard do Stripe, criando a divergência entre os dois sistemas que o sprint existe para evitar | Antes do deploy: (1) acrescentar `Subscriptions: write` à restricted key de produção e atualizar `SEGURANCA-ADMIN.md:159-160` + o docblock de `stripe-admin.ts:30-36`, que passariam a mentir; (2) check de diagnóstico no painel que prove que a key aguenta pausar (mesma ideia do diagnóstico de 2FA do sprint 3) — "só quebra em produção" é a assinatura desta classe; (3) confirmar no go-live que ela não ganhou `Customers` nem `Invoices` | **aberto — é configuração, não código** — dono: dono/infra. ⚠️ Mitigação de código aplicada em 11/08: as duas escritas em assinatura passam pelo `comoErroDeEscritaDeAssinatura`, que ao classificar `auth` reescreve a mensagem para NOMEAR a permissão que falta (`subscriptions.write`) e o caminho no dashboard. Não conserta a chave — transforma meia hora investigando rede e id de assinatura numa frase. Coberto por teste que lê a mensagem, não só o `kind` |
| B81 | 2026-08-10 | 🟡 | admin/trilha · LGPD | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D62 | O `caseRef` (`packages/contracts/src/suspension.ts:99-108`) barra espaço e conclui daí que "narrativa não cabe", mas a regex `^[A-Za-z0-9._/#-]*$` aceita `MARIA.DA.SILVA/CPF-12345678900` e `paciente.joao.hiv.positivo` — ponto é separador de prosa igual a espaço. O valor entra em `AdminAuditLog.metadata` (`business-data-access.ts:2668`), que é append-only por GRANT (`grant-admin-write.sql:206`, sem UPDATE/DELETE). A D62 fechou o vocabulário do motivo justamente para o admin não digitar dado de paciente; o `caseRef` reabre pela porta ao lado. Dado pessoal em log imutável colide com o direito de eliminação (LGPD art. 18). O `*` também aceita string vazia, que vira `""` no metadata em vez de `null` | Par estruturado — `caseRefTipo` (`CHAMADO`/`OFICIO`/`PROTOCOLO`) + `caseRefNumero` com `^[A-Za-z0-9-]{1,32}$` **e ao menos um dígito** (nome não vira protocolo). Mínimo imediato: `*`→`+`, exigir dígito, e normalizar vazio para `null` antes do metadata | **corrigido (11/08)** — o mínimo imediato inteiro: `+` no lugar de `*`, segunda `regex(/[0-9]/)` exigindo dígito (o que separa referência de frase é o NÚMERO — chamado, ofício, protocolo e processo têm um; frase montada com pontos, não), e `z.preprocess` normalizando `""`/`"   "` para `undefined` antes de validar, para campo opcional vazio não reprovar suspensão legítima. O par estruturado (`caseRefTipo` + `caseRefNumero`) NÃO entrou: é mudança de contrato e de UI, e o dígito já fecha a porta que a LGPD abre. Provado por 5 casos novos em `suspensao-acoes.test.ts`, incluindo os dois exemplos do achado |
| B82 | 2026-08-10 | 🟡 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | 404 do Stripe no `stripeSubId` vira `assinatura_inexistente` e a suspensão SEGUE (`stripe-admin.ts:1079`, `actions/suspension.ts:130-136`). O próprio comentário admite duas causas — "cancelada, ou id defasado da nossa cópia" — que NÃO têm a mesma consequência: com id defasado (webhook perdido, cliente que reassinou depois de cancelar) existe assinatura ATIVA que o 404 não menciona. Cortamos o acesso e ela continua faturando: **sem acesso e cobrada**, em silêncio. A inferência "404 no nosso id ⇒ não há cobrança em lugar nenhum" não se sustenta | No ramo `not_found`, antes de concluir: `subscriptions.list({ customer, status: "active" })` e (a) pausar o que achar, ou (b) recusar a suspensão mandando o operador conferir o Stripe | **corrigido (11/08)** — caminho (a). `readSubscriptionForSuspension` passou a devolver `stripeCustomerId`, e no ramo do 404 a action chama `acharAssinaturaAtivaDoCliente` antes de concluir qualquer coisa: se achar assinatura ATIVA, pausa ELA e grava o id DELA na linha de suspensão (o par com o B85 — é esse id que a reativação retoma). Mais de uma ativa no mesmo cliente vai para o Sentry como `multiplas_assinaturas_ativas`: ambiguidade que ninguém deve descobrir só olhando o Stripe. 3 testes na suíte de ações + 4 cenários na de sabotagem |
| B83 | 2026-08-10 | 🟡 | admin/suspensão · reconciliação | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | `tenant.suspension_partial` cobre "Stripe pausou, banco falhou". O caminho oposto não tem cobertura: o `subscriptions.update` APLICOU e a resposta se perdeu (timeout de 20s, queda) — o `catch` (`actions/suspension.ts:137-151`) devolve 502 com o banco intocado e a assinatura fica **pausada no Stripe sem registro nosso**. Produto de graça por tempo indeterminado, e nenhuma tela sabe. O projeto já tem o padrão certo para isto: a reconciliação de cupons órfãos do sprint 4 (`listStripeCouponsByOrigin`) nasceu do mesmo raciocínio | (a) gravar `tenant.suspension_partial` também neste ramo (com o `kind` do erro), já que a operação PODE ter mudado a conta de cobrança; (b) acrescentar à reconciliação um lado que liste assinaturas com `pause_collection` ativo sem `TenantSuspension` aberta | **(a) corrigido (11/08) · (b) ABERTO** — (a) o ramo de falha do Stripe grava `tenant.suspension_partial` com `etapa: "stripe"`, o `kind` do erro e `cobrancaPausada: "indeterminado"` — string, e não booleano, porque a informação que diria sim ou não é justamente a que se perdeu. Só nos `kind` em que a dúvida existe (`indisponivel`, `rate_limit`, `desconhecido`); `auth` e `invalid` são recusas ANTES de qualquer efeito e não geram linha. `metadata.etapa` entrou porque a literal da trilha é a mesma nos dois sentidos do meio-caminho (`"banco"` = pausou com certeza e não gravamos). A mensagem na tela deixou de afirmar "nada foi alterado" e passou a mandar conferir o Stripe. (b) segue aberto: é FEATURE (tela nova de reconciliação), não conserto — precisa de decisão de escopo |
| B84 | 2026-08-10 | 🟡 | admin/RBAC · decisão | SPEC-ADMIN-OPERACAO · D64 · DIV1 | **Não é bug de código — é decisão do dono, e o gate para aqui.** A D64 liberou qualquer `AdminUser` a suspender apoiada em "suspensão se desfaz num clique". A D61 acrescentou efeito financeiro e a premissa ficou falsa na metade que importa: faturas anuladas com `void` durante a pausa não voltam na reativação. A mitigação que sobrou é frágil de três formas — `readAdminUsersParaAviso` devolve lista VAZIA quando só existe um admin (ninguém é avisado, e nada indica); o envio inteiro está em `try/catch` que só chama `capturarFalha` (`suspension.ts:370-372`), então a mitigação **falha aberta** e sem trilha própria; e o aviso é posterior, informa mas não trava | Decisão do dono, registrada como `D*` novo com data e dono: (a) antecipar a DIV1 (RBAC) antes de o sprint 8 ir a produção; ou (b) aceitar o risco por escrito. Alternativas baratas se a pressa vencer: allowlist de `AdminUser.id` em env para suspender, e tornar o aviso da D64 fail-closed (sem a quem avisar, ou envio falhou ⇒ a suspensão não conclui) | **resolvido (11/08) — caminho (b), virou D67** — o dono aceitou o risco por escrito: não pretende criar várias contas de admin agora, e com UMA conta papéis separariam a pessoa dela mesma. ⚠️ **A premissa do achado estava errada na metade que importa:** `behavior: "void"` ANULA as faturas do período pausado, então suspensão errada e brevemente desfeita custa ZERO ao cliente — o efeito financeiro irreversível que o achado assumia não existe. O RBAC saiu da ordem da fase (8 → 9 → 6) e voltou a ser dívida com gatilho (DIV1). O aviso **continua não sendo fail-closed**, de propósito (lista vazia com um admin só tornaria a feature inutilizável), mas parou de ser silencioso: nova linha `tenant.suspension_notice` registra quantos avisos saíram para a clínica e para os admins, com `falhouClinica`/`falhouAdmins` quando um lote falha. Booleano e não a mensagem do erro — ela pode conter o e-mail que recusou entrega, e a tabela é append-only |

## Linhas PROPOSTAS pelo gate `testar-sistema:falhas` do sprint 8 (2026-08-10)

Escritas pelo `qa-tester` a partir de `docs/gates/8-testar-sistema-falhas.md`, sobre
`8451bf7` (`feat/admin-s8-suspensao`). **Nada foi corrigido.** Todas as reproduções são
executáveis em `apps/admin/test/suspensao-sabotagem.test.ts` (52 testes, sem rede e sem
banco). O B78 não ganha ID novo: é o achado do `verificar-seguranca:full` deste mesmo
sprint, agora **reproduzido em teste** — a leitura virou execução, e ele continua 🔴
bloqueando o `done`.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B85 | 2026-08-10 | 🟡 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | `suspendTenant` GRAVA em `TenantSuspension.stripeSubId` qual assinatura foi pausada, e `readActiveSuspension` já devolve esse campo — mas `reactivateTenantAction` (`actions/suspension.ts:243-245`) não o lê: chama `readSubscriptionForSuspension` de novo e retoma o que estiver em `Subscription.stripeSubId` NAQUELE momento. A clínica suspensa não mexe no próprio plano, mas o Stripe mexe: `INADIMPLENCIA` é um dos seis motivos e é justamente o caso em que a assinatura é cancelada durante a suspensão e a nossa cópia trocada ou zerada por webhook. Duas variantes reproduzidas: **trocada** (`sub_antiga`→`sub_nova`) retoma a nova e deixa a que NÓS pausamos com `void` pausada para sempre; **zerada** (`stripeSubId` vira `null`) não chama o Stripe, devolve `ok: true` e nenhuma tela mostra nada — as telas leem o nosso banco, e nele a clínica está ativa. É o segundo modo caro que a `risco_razao` do sprint nomeia: "pausar a cobrança sem cortar acesso (produto de graça em silêncio)" | Ler o `stripeSubId` da LINHA de suspensão que está sendo fechada (o `updateMany` do CAS já a identifica), nunca da `Subscription` viva. Se o id da linha divergir do atual, retomar o da linha e registrar a divergência na trilha. Reprodução: `describe("ACHADO S8-A: ...")` em `apps/admin/test/suspensao-sabotagem.test.ts` — dois `it.fails` descrevem o comportamento correto | **corrigido (11/08)** — `reactivateTenant` LÊ a linha aberta (`findFirst` → `{ id, stripeSubId }`), reivindica AQUELA linha pelo `id` no compare-and-swap (antes o CAS casava por `tenantId`) e devolve `stripeSubIdPausado`; a action retoma esse id e não chama mais `readSubscriptionForSuspension` na reativação. O `suspensionId` e o `stripeSubId` entram no metadata da trilha. Os dois `it.fails` viraram `it` comuns e o bloco foi renomeado para **B85 fechado** — as duas variantes (cópia trocada e cópia zerada) agora provam o conserto |
| B86 | 2026-08-10 | 🟡 | admin/tooling · guard de GRANT | SPEC-ADMIN-OPERACAO sprint 8 (8.1) | `apps/admin/scripts/check-grants-vs-code.mjs` reprova a branch com `FALTA UPDATE ON "TenantSuspension"`, mas o privilégio EXISTE (`packages/db/prisma/sql/grant-admin-write.sql:199`: `GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension" TO zyma_admin`). O regex do lado A (`:155`) casa o privilégio com `[A-Z,\s]+?`, que não aceita a lista de colunas entre parênteses — a linha inteira é ignorada. A ironia é o ponto: o critério 8.1 EXIGE que o GRANT seja por coluna, e é exatamente essa sintaxe que o guard não enxerga. O dano não é o falso positivo — é `pnpm --filter admin lint` vermelho no sprint que está CORRETO, e a saída habitual ("ignora, é conhecido") é como o próximo GRANT genuinamente ausente passa batido. Pré-existente ao gate: nenhum arquivo de produção foi tocado por ele | Aceitar a lista opcional de colunas no regex (`GRANT\s+(...)(?:\s*\([^)]*\))?\s+ON`) e registrar as colunas concedidas, para o guard passar a checar também SE a coluna escrita está na lista — que é a garantia que o critério 8.1 realmente quer. Teste do próprio guard com as duas formas de GRANT, senão a correção envelhece igual | **corrigido (10/08)** — o parser saiu para `apps/admin/scripts/grant-line.mjs`, um módulo TESTÁVEL (o guard é CLI que termina em `process.exit()`, então não dava para importá-lo), com a lista de colunas opcional e capturada. `apps/admin/test/guard-grants-por-coluna.test.ts` cobre as duas sintaxes, alvo citado e cru, linha comentada e GRANT para outro papel — 6 testes. O guard voltou a passar: 18 alvos concedidos. ⚠️ O que ele AINDA não faz continua registrado: conferir se a COLUNA escrita está entre as concedidas |

## Linhas PROPOSTAS pelos gates `testar-sistema:features` e `conserta-design-ruim` do sprint 8 (2026-08-10)

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B87 | 2026-08-10 | 🔴 | web/export · a porta da D65 | SPEC-ADMIN-OPERACAO sprint 8 (8.2) · D65 | A exceção que mantém a EXPORTAÇÃO aberta para clínica suspensa existe nas três actions de `lib/actions/clinical-export.ts` (`allowSuspendedTenant: true`) e o teste de alcance confirma. **Mas ninguém chega a chamá-las**: a única página que renderiza o `ClinicExportCard` é `apps/web/app/(app)/ajustes/cobranca/page.tsx:77`, que chama `requireAppContext({ skipBillingGate: true })` SEM a opção — então a clínica suspensa é redirecionada para `/clinica-suspensa` antes de a tela existir. E a `/clinica-suspensa` oferece "Ir para a exportação →" apontando exatamente para `/ajustes/cobranca`: **laço entre o aviso e o destino que ele indica**. A porta que a D65 manda manter aberta está fechada na prática, e a decisão que ela protege (reter registro médico por bloqueio comercial é risco jurídico maior que o problema que a suspensão resolve) fica sem efeito. **Achado por DOIS gates independentes**: `testar-sistema:features` pelo acceptance criterion e `conserta-design-ruim` pela tela. ⚠️ O teste de alcance que eu escrevi para defender a exceção NÃO pegou isto — ele conta quem TEM a chave, não se o corredor até a porta está aberto | Passar `allowSuspendedTenant: true` no `requireAppContext` de `ajustes/cobranca/page.tsx:77` e subir o teste de alcance de cinco para SEIS arquivos. Reprodução pronta em `apps/web/test/suspensao-porta-do-export.regressao.test.ts` (nasce vermelho de propósito). Correção mais durável, porque a mesma classe de erro volta: um teste que percorra o CAMINHO (página → action), não só a presença da opção | **corrigido (10/08)** — `allowSuspendedTenant: true` em `ajustes/cobranca/page.tsx:77`, com o porquê do laço escrito no lugar; teste de alcance de cinco para SEIS arquivos; `suspensao-porta-do-export.regressao.test.ts` (5 testes) ficou verde. web 363 e admin 643 verdes |
| B88 | 2026-08-10 | 🔴 | admin/suspensão · confirmação | SPEC-ADMIN-OPERACAO sprint 8 (8.4) · D51 | A confirmação em DUAS ETAPAS podia ser atravessada num gesto só. Os dois botões do rodapé ocupam a MESMA posição no `DialogFooter` nas duas etapas, então o React reconcilia por posição e reaproveita o nó `<button>` — medido em jsdom: o elemento de "Revisar" e o de "Suspender agora" são o mesmo objeto DOM, e ele CONTINUAVA COM O FOCO depois da troca. Enter em "Revisar" deixava o foco sobre um botão que passou a se chamar "Suspender agora" (tecla segurada suspende sem a etapa 2 ter sido lida); e como os dois são alinhados à direita, o cursor que clicou "Revisar" também está dentro de "Suspender agora" — duplo-clique tem o mesmo efeito. A etapa 2 existe justamente porque esta é a ação mais destrutiva do painel | A metade de TECLADO já foi corrigida pelo gate `acessibilidade` (foco movido para o corpo da etapa ao trocar, com guarda para não roubar o foco que o Radix posiciona ao reabrir). A metade de PONTEIRO só se fecha por DESENHO e está pendente de aprovação: as propostas são deslocar o botão de confirmação, exigir um gesto distinto do usado na etapa 1, ou dar `key` distinta aos botões para o React remontar o nó | **corrigido (10/08)** — teclado pelo gate de acessibilidade (foco vai para o corpo da etapa); ponteiro pela **caixa de confirmação** na etapa 2, escolhida pelo dono entre três alternativas. O botão de confirmar nasce `disabled` e só a caixa o habilita: clique herdado cai em botão inerte, e `disabled` também o tira da ordem de foco. A caixa desmarca ao voltar para a etapa 1 — reconfirmar é decisão nova, e "sim" herdado é a mesma classe de defeito um passo atrás. Escolhida em vez de mover o botão (quebraria a convenção de ação primária à direita, e alguém "arrumaria" depois) e em vez de trava temporal (funciona, mas não EXPLICA, e some no dia em que alguém achar que é bug). Regressão em `apps/admin/test/suspensao-confirmacao.test.tsx` — 4 testes, incluindo o duplo-clique. Custou também um polyfill de ponteiro em `test/stubs/setup-dom.ts`: o Radix Select chama `hasPointerCapture` e o jsdom não tem |
| B89 | 2026-08-11 | 🔴 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | **Regressão introduzida pelo próprio conserto do B82, achada pelo dono no navegador na PRIMEIRA suspensão testada.** A busca pela assinatura viva do cliente (`acharAssinaturaAtivaDoCliente`) propagava QUALQUER erro do `subscriptions.list`. A clínica semeada em dev tem `stripeCustomerId = "seed_cus_…"`, e o Stripe responde **400 `resource_missing` — "No such customer"**, e não uma lista vazia: a exceção subia, o `catch` externo traduzia em 502 e a suspensão era recusada com "não foi possível pausar a cobrança". ⚠️ Antes do B82 essa mesma clínica suspendia normalmente pelo 404 da assinatura — a defesa contra *concluir demais* passou a impedir a operação inteira. Não é só de dev: vale para qualquer clínica cujo customer tenha sido apagado do Stripe. **Nenhum dos 53 testes pegou** porque todos os dublês do `list` devolviam lista ou erro de rede — nenhum modelava o cliente inexistente, que é a resposta que o Stripe dá de verdade | Separar o que se SABE do que NÃO se sabe, a mesma régua do B83: `not_found` no cliente é INFORMAÇÃO (cliente que não existe não tem assinatura) ⇒ conclui "não há cobrança" e a suspensão segue, com `clienteInexistenteNoStripe: true` no metadata da trilha; qualquer outro erro (rede, 5xx, credencial, teto) ⇒ não sabemos ⇒ a exceção sobe e a suspensão é recusada com o banco intocado | **corrigido (11/08)** — mais dois testes que modelam a resposta REAL do Stripe (400 `resource_missing` no customer), um para cada lado da régua |

## Linhas PROPOSTAS pelo gate `testar-sistema:features` dos sprints 8 e 10 (2026-08-13)

Escritas pelo `qa-tester` a partir de `docs/gates/8-10-testar-sistema-features.md`, sobre
`d74303b` (`feat/admin-s8-suspensao`). **Nada foi corrigido** — o gate não toca código de
produção. As duas primeiras têm reprodução executável, sem rede e sem banco. O **sprint 8
PASSOU** neste gate (a rodada de correção de 11/08 fecha os critérios dele, reconferidos
por execução e por sonda no catálogo do banco de dev); os três achados abaixo são todos do
**sprint 10**.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B90 | 2026-08-13 | 🟡 | admin/linha do tempo · paginação | SPEC-ADMIN-OPERACAO sprint 10 (10.2) | `readClientTimeline` (`business-data-access.ts:3011`) ordena o merge por data e DESEMPATA POR `id` — e o comentário nomeia o caso: "dois eventos no mesmo milissegundo (um webhook que carrega dois fatos)". O empate é garantido, não hipotético: `derivarEventosDaAssinatura` carimba TODOS os eventos de um mesmo webhook com o mesmo `evento.criadoEm`, então um upgrade que muda assentos E plano nasce como duas linhas rigorosamente simultâneas. Mas o cursor da página seguinte é **só a data** (`proximoCursor` = data do mais antigo da página) e a query filtra `lt: antesDe`. Quando o par empatado cai EM CIMA da borda — um entra como 25º, o gêmeo seria o 26º — a página 2 pede "estritamente anterior a T" e o gêmeo **nunca mais aparece**. O desempate por `id` estabiliza a ORDEM, que era o sintoma visível; ele não alcança o CURSOR. E `temMais` diz `true`: o operador clica em "Ver eventos mais antigos" e o evento sumiu — o teto silencioso que o critério "nenhum teto silencioso" proíbe, com o agravante de a aba AFIRMAR que há mais e depois não entregar. Medido: 30 de 31 eventos visíveis nas duas páginas. Vale também ENTRE FONTES (suspensão do painel e evento do Stripe no mesmo instante) | Cursor COMPOSTO (data + id, com `OR` no `where` — keyset pagination), ou cortar a página no limite do empate em vez de no 25º item. Reprodução: `apps/admin/test/timeline-paginacao.test.ts` (4 testes, 2 vermelhos de propósito; os verdes provam que SEM empate na borda a paginação funciona, o que localiza o defeito no empate e não na paginação) | **corrigido (13/08)** — cursor COMPOSTO `(ocorridoEm, id)`. O banco corta frouxo (`lte`, trazendo os empates de volta) e o corte fino acontece na memória contra o par, que é único por construção; frouxar sem o par teria trocado a perda pela repetição, e há teste para os dois lados. ⚠️ O `temMais` também mudou: com o corte frouxo, o descarte dos já-mostrados comia o `+1` que sinalizava "tem mais", e uma varredura de 53 eventos parava na página 2 escondendo 3 fatos — passou a olhar também se a fonte voltou CHEIA |
| B91 | 2026-08-13 | 🔴 | web/webhook · linha do tempo | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | **O sprint 10 nasceu de uma frase do dono — "…ou se ela comprou um novo assento" — e é exatamente esse evento que não é registrado.** Comprar assento é convidar/promover um médico, e o caminho é `syncSeatQuantity` (`apps/web/lib/billing.ts:166`), que faz nesta ordem: (1) `syncQuantity` → `subscriptions.update` no Stripe, que ENFILEIRA o `customer.subscription.updated`; (2) `tx.subscription.update({ data: { quantity } })` — a nossa cópia, JÁ com o número novo, commitada em milissegundos; (3) segundos depois (3,1 s medidos em dev, per o comentário do B69) o webhook chega e lê `existing.quantity`, **que já é o valor novo**. O diff no passo 3 é VAZIO e nenhum `SubscriptionEvent` nasce. O número anterior não existe em lugar nenhum — que é literalmente o buraco que a `restricao_de_modelo` do sprint diz que o model novo veio tapar. ⚠️ O critério "webhook que não muda nada NÃO grava evento" está CUMPRIDO: o defeito não é a derivação, é quem chega primeiro ao campo. Os 21 testes da função pura não pegaram porque todos passam um `anterior` que ainda é o estado antigo — a diferença entre testar a função e testar o caminho. A mesma classe atinge `PLANO_ALTERADO` pela escrita otimista do B69 (`plan-change.ts:298`), com estrago menor: a fonte `PlanChangeIntent` ainda mostra o PEDIDO da clínica. **Assento não tem fonte de reserva nenhuma** | (a) `syncSeatQuantity` gravar o `SubscriptionEvent` na MESMA transação em que muda a `quantity` — ele já conhece o `from` e o `to`, pois os põe no `auditLog` como `subscription.quantity_synced`; ou (b) parar de escrever a cópia local e deixar o webhook ser o dono único do campo (custa a janela de UI que a escrita otimista fechou). Reprodução: `apps/web/test/subscription-events-escrita-local.test.ts` (6 testes, 2 vermelhos; os 4 verdes fixam as premissas — que a escrita local existe, que vem DEPOIS da chamada ao Stripe, e que o webhook é o único lugar que deriva evento) | **corrigido (13/08)** — o evento passou a NASCER NA ORIGEM. `syncSeatQuantity` e a escrita otimista do plano gravam o `SubscriptionEvent` na MESMA transação em que mudam a cópia local (os dois já conheciam `de` e `para`), e a linha `INCOMPLETE` do checkout deixou de contar como "já tinha assinatura". Os dois caminhos não duplicam pela mesma propriedade que causou o bug: depois que a cópia local muda, o diff do webhook não vê diferença; se a escrita local falhar, o webhook registra. Exatamente um dos dois grava, sempre. As duas escritas viraram compare-and-swap no valor antigo, para duas mudanças em voo não gerarem evento com um `de` que já mudou |
| B92 | 2026-08-13 | 🟡 | admin/linha do tempo · aviso de início | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | A `armadilha_de_retroatividade` do sprint está certa e o `AvisoDeInicio` existe por causa dela — mas a data é **literal escrita à mão** (`_components/timeline.tsx:368`: "começou em 11/08/2026"). A sonda do gate mostra que a migration `20260811000000_subscription_event` foi aplicada em DEV em **13/08/2026 20:11 UTC**, dois dias depois; e pela rotina do AGENTS.md **migration em dev não chega em produção sozinha** (o `migrate:prod` é passo manual, e o projeto já teve duas migrations pendentes em produção por dias — B47 e o `searchKey` do sprint 7). A data real de entrada em produção é hoje desconhecida e futura. O efeito é PIOR que o silêncio que o aviso queria evitar: a aba afirma uma data específica, então tudo que aconteceu entre a data afirmada e o corte real é lido como "não aconteceu nada" — com a autoridade de uma frase que diz exatamente onde o registro começa. O critério pede que a aba diga "a data de entrada"; ela diz uma data escolhida antes de a entrada acontecer | Derivar a data do DADO em vez de afirmá-la: `MIN(occurredAt)` da tabela para aquele tenant (ou global), ou uma constante alimentada pela data real de aplicação em produção. Enquanto não houver evento nenhum, dizer que o registro "ainda não começou" é mais honesto que uma data. **Não reproduzido em teste de propósito** — um teste que fixe a literal apenas congelaria o valor errado | **corrigido (13/08)** — a data literal saiu. A frase dizia "começou em 11/08/2026" (a data em que a migration foi ESCRITA); ela foi aplicada em dev no dia 13 e em produção ainda não foi, então o aviso afirmava com autoridade de número uma coisa diferente em cada base. Passou a dizer "na data em que esta funcionalidade entrou NESTA BASE" — verdadeiro em qualquer uma. Cravar a data real exigiria ler a `_prisma_migrations` numa tela de produto |

## Linhas PROPOSTAS pelos gates `conserta-design-ruim` e `acessibilidade` dos sprints 8+10 (2026-08-13)

Escritas pelo `design-review` a partir de `docs/gates/8-10-conserta-design-ruim.md` e
`docs/gates/8-10-acessibilidade.md`, sobre `feat/admin-s8-suspensao`. **PORTÃO DURO
respeitado: nenhuma correção de design foi aplicada** — só o B107, que é acessibilidade
objetiva e não muda um pixel. Sem sessão autenticada (2FA TOTP sem autocadastro), as telas
não abriram em navegador: o que foi medido veio de leitura de código, de `contrast_check.py`
e de sondas em jsdom, e cada linha diz qual. **B103 e B106 dependem de geometria real e
continuam não verificados.** O B101 não é achado de design nem de acessibilidade — apareceu
ao rodar a suíte e está aqui porque gate que encontra 🔴 e não registra é como o defeito
some.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B100 | 2026-08-13 | 🔴 | admin/histórico · estado vazio | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | O `return` antecipado do estado vazio (`timeline.tsx:284-296`) acontece ANTES do `<nav>` de paginação, então a tela que diz "Não há eventos mais antigos que este ponto." renderiza **zero links e zero botões** — medido em jsdom, não deduzido. Quem chega ali só sai pelo botão voltar do navegador. `padroes-ui/estados-e-feedback.md` §2 (Piso): *"vazio sem saída é beco"* + *"Ofereça rota de escape lateral"*. O agravante é que a copy deste estado foi escrita de propósito: o autor previu o caso e parou antes da saída. Alcançável não pela navegação normal (o link só existe sob `temMais && proximoCursor`) e sim por URL **compartilhada ou favoritada** com `?tab=historico&ate=…` — que é justamente o que pôr o cursor na URL habilita | Mover o `<nav>` para fora do `if`, ou repetir o link "← Voltar ao mais recente" dentro do bloco vazio quando `temPaginaAnterior` for true | **reaberto e AGORA corrigido (13/08)** — ⚠️ ESTE BUG FOI DADO COMO FECHADO SEM TER SIDO. Ele entrou na contagem dos "treze achados fechados" da rodada de correção, virou linha de commit e resumo — e o `return` antecipado do estado vazio nunca foi tocado. Causa: o script que aplicaria a mudança juntava o conserto a outras edições, falhou numa asserção ANTES de escrever o arquivo, e o reexecutado continha só as outras partes. Ninguém reconferiu. É a família do B70 — marcar "aplicada" sem aplicar —, e desta vez a afirmação falsa durou dias, dentro de um documento que existe para ser confiável. Derrubada por um EVALUATOR que reproduziu por render, não pelo texto do commit. ⚠️ E passou porque `timeline.tsx` não tinha NENHUM teste de render: não havia o que ficar vermelho. O conserto real: `VoltarAoTopo` no ramo vazio, mais `apps/admin/test/timeline-vazio.test.tsx` (5 testes), validado por MUTAÇÃO — removido o conserto, o teste devolve `expected 0 to be greater than 0`, que é o beco cego literal |
| B101 | 2026-08-13 | 🔴 | admin/histórico · paginação (dados) | SPEC-ADMIN-OPERACAO sprint 10 (10.2) | **Fora do escopo dos gates de UI — achado ao rodar a suíte.** `apps/admin/test/timeline-paginacao.test.ts` falha em 2 de 5: o cursor da paginação é só a DATA (`lt`), então dois eventos no MESMO instante que caiam na borda da janela de 25 fazem o gêmeo evaporar entre as páginas — ele não aparece em nenhuma das duas. Reproduzido nas duas formas: mesma fonte (um webhook que mudou assentos E plano no mesmo instante) e ENTRE FONTES (suspensão do painel + evento do Stripe no mesmo segundo, que é o caso real de uma reativação). O próprio arquivo documenta como *"🔴 O DEFEITO"* — os testes nasceram vermelhos de propósito. ⚠️ O arquivo está **não rastreado no git** (`?? apps/admin/test/timeline-paginacao.test.ts`). Um evento de suspensão que some da trilha é exatamente o que a aba existe para impedir | Cursor composto (`ocorridoEm`, `id`) com desempate estável na ordenação e na comparação — a mesma disciplina que o `{ id: "asc" }` da listagem de clientes já aplica (`business-data-access.ts:275`) | **corrigido (13/08)** — mesmo defeito do B90, achado em paralelo por outro gate |
| B102 | 2026-08-13 | 🟡 | admin/histórico · toque | SPEC-ADMIN-OPERACAO sprint 10 (10.3) · AGENTS.md §6 | Os dois links de paginação (`timeline.tsx:323-351`) são `text-small` sem padding: `--text-small` 0.875rem × `line-height 1.5` = **21px de altura de alvo**. ⚠️ **WCAG 2.5.8 PASSA** pela exceção de espaçamento — no `flex-wrap` de 375px eles quebram em duas linhas com `gap-3`, dando 21+12 = 33px entre centros contra os 24px exigidos, e não há outro alvo por perto. Não é falha de norma. **É falha da régua do projeto**: AGENTS.md §6 e DS §2.1 cravam 44px, e o vizinho imediato `LinkDeAba` (`client-detail.tsx:439`) já usa `min-h-11` no MESMO detalhe de cliente. Os controles mais usados da aba são os menores da tela | `inline-flex min-h-11 items-center` nos dois `<Link>`, copiando o molde do `LinkDeAba` ao lado | **corrigido (13/08)** — os dois links viraram um componente com `min-h-11`. Passar no WCAG 2.5.8 pela exceção de espaçamento não é o mesmo que estar certo, e o resto do painel usa 44px |
| B103 | 2026-08-13 | 🟡 | admin/histórico · mobile | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | Os `<p>` de título e detalhe da `LinhaDoEvento` (`timeline.tsx:381-382`) não têm `break-words`. O pai tem `min-w-0` (correto), mas `<p>` nasce `overflow-wrap: normal`: sequência SEM ESPAÇO maior que a coluna estoura em vez de quebrar. E há títulos montados com material sem espaço — `entitlement.overridden` concatena a chave e `JSON.stringify(d.newValue)` (`:127`), o `default` mostra `e.tipo` cru, e o `detalhe` do override é o `reason` DIGITADO pelo admin (texto livre, onde id ou URL colada é plausível). Largura estimada do texto em 375px: 375−32(página)−48(`p-6` do Card)−16(ícone)−12(gap) ≈ **267px**. O projeto já tem o hábito e ele se perdeu aqui: `break-all` no `priceId` (`client-detail.tsx:475`) e `break-words` no `<h1>` do `page-header.tsx` | `break-words` nos dois `<p>` da `LinhaDoEvento` | **corrigido (13/08)** — `break-words` no título e no detalhe: eles podem carregar referência de caso ou chave de capacidade sem espaço, e em 375px string sem espaço estoura o container |
| B104 | 2026-08-13 | 🟡 | admin/histórico · cor como canal | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | ⚠️ **NÃO é violação de WCAG 1.4.1, e a distinção foi medida.** O `tom` (`TOM_CLASSE`, `timeline.tsx:266-271`) pinta só o ícone, mas a informação de cada item está redundante no TEXTO do título — sonda em jsdom: "Comprou 3 assento(s)" × "Devolveu 3 assento(s)", "→ ativa" × "→ com pagamento em atraso". A conformidade está de pé. **O defeito é de VARREDURA**: o `tom` existe para responder "o que aqui é grave?" de relance numa lista de 25 itens, e esse canal é exclusivamente cor. Dois pares de eventos usam o MESMO ícone com toms opostos (`UserPlus` em bom/atenção, `RefreshCw` em neutro/bom/atenção), então nem a forma desempata. E os tons não se separam por luminosidade (`contrast_check.py`, tom contra tom): **grave × bom = 1,04:1 no claro e 1,02:1 no escuro** — `--danger` e `--primary` têm a MESMA luminosidade. Para deuteranopia/protanopia a coluna de ícones é cinza uniforme. É a mesma dívida que `theme.css:137-141` já registra para as séries de gráfico | Escolher o ícone **pelo tom** (não pelo tipo) nos casos ambíguos, ou dar aos `grave`/`atencao` um selo textual curto além da cor | **corrigido (13/08)** — a gravidade ganhou FORMA e RÓTULO além da cor: os dois tons que pedem atenção recebem um anel preenchido (diferença de densidade visível em escala de cinza), e um `sr-only` anuncia "Atenção:"/"Grave:" antes do título. Não era falha de 1.4.1 (o texto distinguia), era falha de VARREDURA |
| B105 | 2026-08-13 | 🟡 | admin/detalhe · proximidade destrutiva | SPEC-ADMIN-OPERACAO sprint 8 (8.4) | A grade de ações do topo (`client-detail.tsx:193`, `grid grid-cols-2 gap-3 sm:gap-2`) põe "Suspender" — a ação mais destrutiva do painel — a **12px no mobile e 8px no desktop** de "Editar exceção", a mais rotineira. `padroes-ui/estados-e-feedback.md` §6 (Piso): *"Separe fisicamente a opção destrutiva da benigna — proximidade causa erro"* (NN/g, *Proximity of Consequential Options*); no mobile o polegar erra mais. ⚠️ Atenuante já considerado na severidade: suspender abre diálogo de duas etapas com caixa de confirmação (B88), então o toque errado abre um diálogo, não suspende | Aumentar o `gap` no mobile, ou tirar "Suspender" da faixa do topo para o rodapé da aba "Visão geral" | **aberto — espera aprovação do dono** |
| B106 | 2026-08-13 | 🟡 | admin/detalhe · toque | SPEC-ADMIN-OPERACAO sprint 8 (8.4) · AGENTS.md §6 | Os três gatilhos de ação do topo (`suspension-dialog.tsx:186` e `:463`, `entitlement-editor.tsx:181`) usam `size="md"` = `h-10` (**40px**), enquanto AGENTS.md §6 e DS §2.1 cravam 44px — e o próprio `button.tsx:38` oferece `lg` (`h-11`) e `icon` (`size-11`), e o tema tem `.toque-44` (`theme.css:461`) criado para isso. Passa o piso WCAG 2.5.8 (24px), reprova a régua do projeto. ⚠️ A ironia está no comentário do próprio código: `client-detail.tsx:190` diz que a grade de duas colunas *"de quebra dá alvo de toque maior nos dois"* — mas ela só cresceu a LARGURA; a altura, que é a dimensão curta, ficou em 40px | `size="lg"` nos três gatilhos, ou `min-h-11` na grade. Confirmar que 44px não quebra a faixa no desktop | **aberto — espera aprovação do dono. ⚠️ NÃO VERIFICADO em navegador** |
| B107 | 2026-08-13 | 🟡 | admin/histórico · landmark | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | O `<nav>` de paginação da linha do tempo (`timeline.tsx:323`) não tinha nome acessível — medido em jsdom: `aria-label=null`, `aria-labelledby=null`. O detalhe do cliente tem TRÊS landmarks de navegação (principal do painel, breadcrumb e esta), e sem nome a lista de landmarks do leitor de tela fica com uma entrada anônima. O que torna isto objetivo e não opinião: o irmão `planos/_components/coupons-pagination.tsx:78-82` usa a MESMA marcação byte a byte **com** `aria-label="Paginação de cupons"` — o rótulo se perdeu na cópia. `padroes-ui/dados-e-tabelas.md` §2 lista no Piso, marcado **[norma]**: *"Paginação: `<nav aria-label>`"* | `aria-label="Paginação do histórico"` no `<nav>` | **corrigido (13/08) pelo gate `acessibilidade`** — única alteração de código da sessão, dentro do mandato de "aria errado"; **não muda um pixel**. Suíte reconferida depois: `timeline-acoes` + `suspensao-confirmacao` = 10 verdes |
| B108 | 2026-08-13 | 🔵 | admin/histórico · hierarquia | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | O aviso de que o registro de assinatura começou em 11/08/2026 (`AvisoDeInicio`, `timeline.tsx:364-372`) é **legível e conforme** — `text-xs text-muted` mede **5,63:1 no claro** e **7,52:1 no escuro** sobre `--surface`, passa AA com folga. O problema é hierárquico: o menor texto (12px, o piso da escala) na cor mais fraca ocupa a posição de CABEÇALHO da lista, acima do primeiro grupo de dia, e reaparece em toda primeira página. Peso de nota de rodapé em lugar de título | Virar `Alert variant="default"` (o DS já tem, e é o componente de "aviso persistente de escopo da tela"), ou descer para o pé da lista junto de "Este é o começo do registro." | **aberto — espera aprovação do dono** |
| B109 | 2026-08-13 | 🔵 | admin/detalhe · copy | SPEC-ADMIN-OPERACAO sprint 5 / 10 | `PlanChangeRow` (`client-detail.tsx:619`) exibe `{change.status}` cru — `APLICADA`, `PENDENTE`, `FALHOU`, `CANCELADA` em caixa alta, direto do enum do banco, dentro de um `<Badge>`. A linha do tempo do sprint 10 traduziu TUDO ("Aplicada.", "Cancelada antes de valer.") e a prévia na mesma tela continua mostrando o código: duas gerações de copy na mesma página. Regra de idioma do AGENTS.md: copy de interface em pt-BR | Mapa `PLAN_CHANGE_STATUS_LABEL` reusando as frases que a timeline já tem | **aberto — espera aprovação do dono** |
| B110 | 2026-08-13 | 🔵 | admin/detalhe · doc de código | SPEC-ADMIN-OPERACAO sprint 8 (8.4) | O comentário em `client-detail.tsx:196` diz *"suspender é `secondary` (tonal)"*, mas em `button.tsx:20-25` `tonal` é `bg-sec-container` e `secondary` é `border border-primary bg-transparent` (contorno) — são variantes DIFERENTES, e o botão usa `secondary`. Não muda pixel; é doc de código que mente sobre o token, que é o tipo de coisa que a próxima pessoa copia | Corrigir o comentário para "`secondary` (contorno)" | **aberto** |
| B111 | 2026-08-13 | 🔵 | admin/capacidades · design system | SPEC-ADMIN-OPERACAO sprint 5 | `entitlement-editor.tsx:320` escreve inline `bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))]`, byte a byte a mesma expressão de `badge.tsx:43` (`variant="success"`). **Respeita a regra 6** (consome `var()`, não é cor crua), mas é receita do design system reescrita num call-site: quando o `badge.tsx` for recalibrado — e já foi, no B53 — este ponto fica para trás em silêncio | Usar o `Badge`/token existente em vez da expressão repetida | **aberto** |

## Linhas PROPOSTAS pelo gate `verificar-seguranca` dos sprints 8 e 10 (2026-08-13)

Escritas pelo `security-auditor` a partir de `docs/gates/8-10-verificar-seguranca.md`,
sobre `d74303b` (`feat/admin-s8-suspensao`). **Nada foi corrigido.** O gate reverificou as
correções de 11/08 do sprint 8 (todas confirmadas, uma a uma) e auditou o código novo do
sprint 10: **zero 🔴 de segurança**.

⚠️ **A numeração começaria em B90 e não pôde**: o gate `testar-sistema:features`, rodando
em paralelo na MESMA árvore, tomou B90–B92 durante esta auditoria. Estas linhas começam em
**B93**. O achado de paginação da timeline **não ganhou ID novo aqui** — é o **B90**, e
duplicá-lo daria dois donos ao mesmo conserto. Conferir a numeração final antes do PR.

B93 e B94 são residuais do conserto do B82/B89 e deveriam entrar antes da primeira
suspensão real em produção, pela mesma razão do B80: os três só se manifestam do outro lado.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B93 | 2026-08-13 | 🟡 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | Residual do conserto do B82. `acharAssinaturaAtivaDoCliente` (`stripe-admin.ts:1249-1253`) chama `subscriptions.list({ customer, status: "active" })`, e o filtro `status` do Stripe devolve **só aquele status**: exclui `trialing`, `past_due` e `unpaid` — os três continuam cobrando (`trialing` converte no fim do teste, `past_due` está em dunning ativo, `unpaid` tem fatura em aberto). Com o `stripeSubId` defasado — a premissa que o B82 inteiro assume — a função devolve `null`, `suspension.ts:178` grava `stripeSubId = null`, a suspensão segue e a tela e o e-mail afirmam "não havia assinatura ativa para pausar" enquanto a assinatura fatura: **clínica sem acesso e sendo cobrada**, o desfecho que a D61 proíbe, pela mesma porta que o B82 deveria ter fechado. Agravante: `INADIMPLENCIA` é um dos seis motivos, e clínica inadimplente está justamente em `past_due`/`unpaid`. Não é explorável por terceiro — depende de estado (id defasado), não de entrada. ⚠️ **Achado CONVERGENTE**: o gate `testar-sistema:falhas`, concorrente na mesma árvore, chegou ao mesmo defeito por outro caminho e o batizou `ACHADO S8-D`, com reprodução EXECUTÁVEL em `apps/admin/test/suspensao-sabotagem.test.ts` (`it.fails` para `past_due` e para `trialing`). Se aquele gate abrir linha própria, FUNDIR com esta em vez de somar | Omitir `status` no `list` (o default já exclui `canceled`/`ended`) e filtrar no código por `active`/`trialing`/`past_due`/`unpaid`, pausando o que achar; subir `limit` de 3 para 10. Acrescentar dois dublês à `suspensao-sabotagem.test.ts`: cliente só com `trialing`, cliente só com `past_due` | **corrigido (13/08)** — ver B112, é o mesmo defeito por outro caminho |
| B94 | 2026-08-13 | 🟡 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | Residual do conserto do B82, par do B93. `acharAssinaturaAtivaDoCliente` devolve `lista.data[0]?.id` (a PRIMEIRA) mais `varias: length > 1`, e na action (`suspension.ts:160-170`) `varias` produz **uma chamada ao Sentry e nada mais**: o fluxo não desvia, não recusa, não pausa as outras. A suspensão é gravada, a tela afirma `cobrancaPausada: true` e as assinaturas 2..N do mesmo cliente **seguem faturando** com a clínica sem acesso. A trilha grava um único `stripeSubId`, então a reativação também só retoma uma. O docblock diz "avisa em vez de escolher em silêncio" — mas avisa o Sentry e escolhe em silêncio para quem clicou. Mesma família do B70 e do B78: afirmar um efeito que não se confirmou | Duas opções, e a primeira respeita a D61: (a) pausar TODAS as que cobram, uma `idempotencyKey` por assinatura, e a linha de suspensão passar a guardar o conjunto (lista ou linha filha) para a reativação saber o que retomar; (b) recusar com `bad_gateway` e "este cliente tem N assinaturas ativas no Stripe; resolva no dashboard antes de suspender", banco intocado. Mínimo imediato enquanto nenhuma entra: NÃO devolver `cobrancaPausada: true` quando `varias === true` | **corrigido (13/08)** — mais de uma assinatura COBRANDO passou a RECUSAR a suspensão (409), com o banco intocado e o Sentry avisado. Antes pausava a primeira e seguia afirmando `cobrancaPausada: true` enquanto as outras faturavam — o docblock dizia "avisa em vez de escolher em silêncio", e ele avisava o Sentry e escolhia em silêncio para quem clicou. Qual das duas é a legítima é informação que só quem olha a conta tem |
| B95 | 2026-08-13 | 🟡 | admin/linha do tempo · LGPD | SPEC-ADMIN-OPERACAO sprint 10 (10.2) · D5 | As três fontes da timeline são tratadas de formas diferentes: `assinatura` e `pedido_da_clinica` enumeram os campos um a um (e `pedido` deixa o `error` de fora, corretamente), mas `painel` espalha o `metadata` INTEIRO (`business-data-access.ts:2972-2975`). Como `TimelineEvento[]` é prop de `ClientTabs`, que é `"use client"`, o objeto vai serializado no payload RSC para o **navegador**, incluindo o que a tela não desenha (`adminUserId`, `suspensionId`, `stripeSubId`, `stripeEventId`, `ticketId`, `messageId`, `caracteres`, `avisoAgrupado`, `previousValue`, `etapa`). Hoje não vaza para quem não podia ver — quem recebe é `AdminUser` com 2FA que já lê a `AdminAuditLog`, e não há PHI (invariante 7, guard verde) — mas é torneira aberta: todo campo futuro numa ação `"fato"` passa a ser publicado sem revisão. E um campo já exibido não tem trava: `entitlement.overridden.reason` é `max(500)` de prosa livre (`packages/contracts/src/admin.ts:211-215`), entra no `metadata` append-only (`business-data-access.ts:747`) e o sprint 10 passou a **renderizá-lo** (`timeline.tsx:128`) — mesma raiz do B81, superfície nova, e o `caseRef` foi trancado justamente para isso não acontecer. Dado pessoal em log imutável colide com a LGPD art. 18 | (1) Allowlist por ação na camada de dados, espelhando o que as outras duas fontes já fazem, num `Record<AcaoDaTimeline, readonly string[]>` EXAUSTIVO — pelo mesmo motivo que `CLASSE_DA_ACAO` é exaustivo: ação nova sem declaração não compila. (2) Trancar o `reason` do override como o `caseRef` foi trancado — teto de ~120 caracteres e aviso na UI de que o campo é permanente; melhor ainda, vocabulário fechado (`CORTESIA`/`CORRECAO_DE_ERRO`/`ACORDO_COMERCIAL`/`TESTE_INTERNO`) + referência de caso no formato já validado | **corrigido (13/08)** — os campos que vão para a tela passaram a ser ENUMERADOS por ação (`CAMPOS_POR_ACAO`), como as outras duas fontes já faziam. O `metadata` é onde os sprints acrescentam chave, e espalhar significa que a PRÓXIMA nasce visível sem ninguém decidir. O `reason` da exceção continua aparecendo — é a justificativa e é o que se quer ler — mas por decisão explícita e com teto de 300 caracteres |
| B96 | 2026-08-13 | 🔵 | admin/linha do tempo · trilha | SPEC-ADMIN-OPERACAO sprint 10 (10.2) · US4 | O docblock de `getClientTimeline` diz que a ação é separada "de propósito: embutir isto no detalhe faria toda visita à ficha carregar eventos que talvez ninguém abra" — e a página faz exatamente isso, no mesmo `Promise.all` do detalhe (`clientes/[tenantId]/page.tsx:49-54`), enquanto a aba "Histórico" é client-side (`ClientTabs` troca por `history.replaceState`). Efeitos: três queries a mais por visita; uma linha `client.timeline_viewed` na `AdminAuditLog` append-only em TODA visita, inclusive quando ninguém abriu a aba (o que torna a literal menos útil para a pergunta que ela deveria responder); payload entregue ao navegador sempre (ver B95); e a action de leitura não tem rate limit, então um laço de UI multiplica tudo sem teto | Carregar a timeline só quando `?tab=historico` (a página já lê `searchParams`), com a aba virando link server-side — ou manter client-side e buscar sob demanda. Se ficar como está, no mínimo corrigir o docblock, que descreve outro desenho. Considerar um balde de leitura em `rate-limit.ts` | **aberto** — dono: `frontend-developer` |
| B97 | 2026-08-13 | 🔵 | admin/headers · CSP | SPEC-ADMIN-OPERACAO sprint 5 | `apps/admin/next.config.ts:28-32` afirma que a CSP fica de fora "por ora" e "entra no sprint 5, junto do redesenho, com o coletor". O sprint 5 está mergeado nesta branch (`76457c7`, `docs/BLUEPRINT-ADMIN-S5.md`) e não há `Content-Security-Policy`, nem `Report-Only`, nem rota `/api/csp-report` no painel. Os outros cinco headers estão corretos (HSTS com `preload`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` com `microphone=()`). Divergência doc↔código: o comentário passou a mentir sobre um prazo vencido, num app que suspende clínica e muda preço de plano | Portar o par que o `apps/web` já tem: `Content-Security-Policy-Report-Only` + `/api/csp-report`, uma semana de coleta, então decidir enforcing. Enquanto não entrar, corrigir o comentário para não afirmar prazo vencido | **aberto** — dono: `infra-developer` |
| B98 | 2026-08-13 | 🔵 | web/guards · cobertura | SPEC-ADMIN-OPERACAO sprint 8 (8.2) · D66 | `apps/web/app/api/calendar/[token]/route.ts` autentica por token no path e não passa por `requireAppContext` nem por `getApiContext` — é uma TERCEIRA porta, e a tabela `BLOQUEIOS` de `app-guard-cobertura.test.ts` (escrita depois do B79 justamente para nenhuma porta ser esquecida) só conhece duas. Efeito concreto: clínica suspensa continua servindo o feed ICS. O impacto real é baixo e vale registrar por quê — o feed **não tem PHI** (todo `VEVENT` é `SUMMARY:Consulta (Zyma)`, só horário/duração/status), não consome IA nem ASR, e passa por RLS (`withFeedToken` + `withTenant`). Não é "produto de graça" como era o Deepgram no B79 | Acrescentar a linha desta porta à tabela `BLOQUEIOS`, declarando explicitamente o que ela faz com "clínica suspensa" e com "assento inativo" — ainda que a resposta escolhida seja "passa, e aqui está o porquê". A tabela existe para o PRÓXIMO bloqueio não esquecer uma porta | **aberto** — dono: `backend-developer` |

## Linhas PROPOSTAS pelo gate `testar-sistema:falhas` dos sprints 8 e 10 (2026-08-13)

Escritas pelo `qa-tester` a partir de `docs/gates/8-10-testar-sistema-falhas.md`,
sobre `d74303b` (`feat/admin-s8-suspensao`). **Nada foi corrigido.** Todas as
reproduções são executáveis, sem rede e sem banco, em três suítes VERDES —
`apps/admin/test/suspensao-sabotagem.test.ts` (78), `apps/admin/test/timeline-paginacao-sabotagem.test.ts`
(23) e `apps/web/test/webhook-memoria-sabotagem.test.ts` (23) — onde cada achado
é um `it.fails` descrevendo o comportamento CORRETO.

⚠️ **Numeração**: o prompt do gate reservava a faixa a partir de B95; os gates de
features, segurança, acessibilidade e UI, rodando em paralelo, ocuparam B90–B111
antes desta escrita. Estes achados entram em **B112–B118**. A perda de evento na
paginação da linha do tempo, reproduzida independentemente por este gate
(varredura completa: 25 de 26 eventos visíveis, mais a variante ENTRE FONTES e a
do fato atrasado que chega empatado com um cursor já servido), **não recebe ID
novo** — é o B90/B101.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B112 | 2026-08-13 | 🟡 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 · D62 | **A defesa do B82 tem o filtro estreito.** `acharAssinaturaAtivaDoCliente` (`apps/admin/lib/stripe-admin.ts:1249`) pergunta ao Stripe por `status: "active"` — e `past_due`, `unpaid` e `trialing` são status DIFERENTES de `active`, todos com cobrança viva. `past_due` é a assinatura em régua de cobrança: o Stripe reemite a fatura e cobra quando o cartão passar. O cruzamento não é teórico — **`INADIMPLENCIA` é um dos seis motivos da D62**, então a clínica que mais provavelmente será suspensa é a que mais provavelmente está `past_due`: o único caso em que este filtro erra é o caso mais comum da feature. Observado com o nosso `stripeSubId` defasado (404) e a assinatura real do cliente em `past_due`: a action devolve `ok: true` com `cobrancaPausada: false`, o acesso é cortado, `pause_collection` continua `null` na conta e o e-mail afirma à clínica que "não havia assinatura ativa para pausar". **Sem acesso e sendo cobrada** — a D61 pela terceira porta (B78 a primeira, B82 a segunda). ⚠️ Os 53 testes anteriores não pegaram porque o dublê de `subscriptions.list` ignorava o parâmetro `status`: instrumentação que não sabe expressar o cenário não reprova nele | Trocar por `status: "all"` e filtrar do nosso lado o que NÃO cobra (`canceled`, `incomplete_expired`, `ended`) — a lista do que cobra é maior e cresce; a do que não cobra é fechada. Se mais de uma sobrar viva, o ramo `varias` já existe e manda para o Sentry. Reprodução: `describe("ACHADO S8-D: …")` em `suspensao-sabotagem.test.ts`, dois `it.fails` (`past_due` e `trialing`) | **corrigido (13/08)** — a busca passou a perguntar `status: "all"` e filtrar do NOSSO lado pelos quatro que cobram (`active`, `trialing`, `past_due`, `unpaid`). ⚠️ O filtro antigo errava exatamente no caminho mais provável da feature: `INADIMPLENCIA` é um dos seis motivos, e clínica inadimplente está em `past_due` — que cobra e não é `active`. A clínica ficava sem acesso e sendo cobrada, com o e-mail dizendo a ela que não havia assinatura para pausar |
| B113 | 2026-08-13 | 🟡 | admin/suspensão · trilha | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | O registro da dúvida do B83 grava `tenant.suspension_partial` com o `stripeSubId` **defasado** quando quem falha é a SEGUNDA escrita — a da assinatura viva encontrada pelo caminho do B82. A atribuição `stripeSubId = viva.stripeSubId` (`apps/admin/lib/actions/suspension.ts:163`) só acontece DEPOIS do `await` que lançou, então o `catch` (`:222`) e o `capturarFalha` (`:191`) registram o id que deu 404. Quem for conferir abre no Stripe exatamente a assinatura que não existe, conclui "não tem nada aqui" e fecha o caso; a viva fica pausada em silêncio, que é o desfecho que a linha existia para prevenir. O modo de falhar é o mais caro para um registro de reconciliação: ele parece completo. Observado: `metadata.stripeSubId === "sub_defasada"` com `subscriptions.update` tendo sido chamado em `sub_viva` | Capturar o id efetivamente tentado numa variável própria (ex.: `alvoDaPausa`) atualizada ANTES do `await` da segunda escrita, e usá-la no metadata e no Sentry. Melhor ainda: registrar os DOIS (`stripeSubIdDaCopia` e `stripeSubIdTentado`), porque a divergência entre eles é informação. Reprodução: `describe("ACHADO S8-E: …")`, dois `it.fails` (trilha e Sentry) | **corrigido (13/08)** — a linha da dúvida e o Sentry passaram a nomear o id que a TENTATIVA usou (`idTentado`), e não o da nossa cópia. Quando a segunda escrita falha, a atribuição de `stripeSubId` nunca acontece (o `await` lançou antes), e quem fosse conferir abria no Stripe justamente a assinatura que não existe — registro apontando para o lugar errado é pior que registro nenhum, porque parece resposta. ⚠️ `stripeSubId`/`stripeCustomerId` também entraram no `SAFE_CONTEXT_KEYS` do scrub: `subscriptionId`/`customerId` já estavam lá, mas as colunas do nosso schema têm outro nome, então tudo saía `[removido]` e a linha chegava ao Sentry sem dizer qual assinatura conferir |
| B114 | 2026-08-13 | 🔵 | admin/suspensão · Stripe | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | `comRetryDeLeitura` envolve TODAS as leituras de `stripe-admin.ts` (lista de cupons, busca por código, as duas varreduras da reconciliação), com o argumento no docblock: rate limit e indisponibilidade são transitórios e leitura é idempotente. O `subscriptions.retrieve` do conserto do B78 (`:1131` e `:1181`) ficou de fora — e não é leitura qualquer: é a que decide se uma ESCRITA JÁ APLICADA será registrada, numa conta cujo rate limit o checkout dos clientes divide com o painel. Medido: um 429 na confirmação ⇒ `retrieve` chamado UMA vez, pausa efetiva na conta (`pause_collection: {behavior:"void"}`) e NENHUMA `TenantSuspension` gravada. Do lado seguro (clínica com acesso) e a dúvida do B83 cobre o caso — por isso 🔵; o custo é produto de graça até alguém ler a trilha | Envolver as duas confirmações em `comRetryDeLeitura`. É uma linha por chamada e usa o mecanismo que já existe, com o mesmo argumento que o justifica no resto do arquivo. Reprodução: `describe("ACHADO S8-F: …")`, dois `it.fails` | **aberto** — dono: `fullstack-developer` |
| B115 | 2026-08-13 | 🔵 | admin/reativação · trilha | SPEC-ADMIN-OPERACAO sprint 8 (8.3) · D61 | A suspensão aprendeu a diferença entre "não aconteceu" e "não sei" (B83): a mensagem manda CONFERIR e a trilha grava a dúvida. A reativação ficou na versão anterior desse raciocínio — no timeout do `update` de retomada (`apps/admin/lib/actions/suspension.ts:390-404`) ela AFIRMA na tela que "o acesso da clínica foi devolvido, mas a cobrança continua pausada no Stripe", fato que ninguém conferiu, já que a informação que diria sim ou não é justamente a que se perdeu. E nenhuma linha de dúvida é gravada (nem `suspension_partial` nem equivalente): só o Sentry sabe, e o Sentry expira. Se a retomada tiver aplicado, o operador vai ao Stripe, encontra a assinatura já ativa e aprende a não confiar na mensagem — que é como uma mensagem honesta perde o efeito. Mesma classe do B70 e do B83, com o lado brando do dano (clínica COM acesso) | Espelhar o ramo da suspensão: nos `kind` em que a dúvida existe (`indisponivel`, `rate_limit`, `desconhecido`), gravar `tenant.reactivation_partial` com `cobrancaRetomada: "indeterminado"` e trocar a afirmação por "não foi possível confirmar — confira a assinatura no Stripe". Nos `kind` de recusa (`auth`, `invalid`) a mensagem atual está correta e deve ficar. Reprodução: `describe("ACHADO S8-G: …")`, dois `it.fails` | **aberto** — dono: `fullstack-developer` |
| B116 | 2026-08-13 | 🟡 | web/webhook · linha do tempo | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | O `findUnique` que produz o `anterior` do diff roda dentro da transação e **sem lock de linha** (`apps/web/app/api/webhooks/stripe/route.ts:92`). Sob READ COMMITTED — o padrão do Postgres — duas transações sobrepostas (dois eventos DIFERENTES do mesmo tenant, que o Stripe entrega em paralelo) leem o MESMO estado antigo, cada uma deriva contra ele e as duas commitam. Medido com os workers entrelaçados de verdade (A para entre o `findUnique` e o `upsert`, B roda inteiro, A segue): a linha do tempo fica com `[2 → 4]` E `[2 → 3]` — a clínica nunca esteve em 2 duas vezes, e a cadeia de assentos fica descontínua, descrevendo um caminho que não existiu; e `Subscription.quantity` termina em **3**, porque o commit mais recente carrega o evento mais VELHO, que é o número que o gate de acesso passa a ler. ⚠️ A tabela é append-only por decisão (sem UPDATE nem DELETE em nenhum papel), então o fato errado não se corrige depois. **Mesma classe do B65**, que segue aberto: comparação em memória entre a leitura e a escrita | Serializar por linha: ler o `anterior` com bloqueio (`SELECT … FOR UPDATE` na `Subscription` do tenant, via `$queryRaw` no web — que não tem o guard do admin) como PRIMEIRO statement da transação, ou subir a transação para `Serializable` e tratar o `P2034` como reentrega (o Stripe reentrega, e o handler já é idempotente). O lock é preferível: `Serializable` faz o custo pesar em toda a rota | **corrigido (13/08)** — UM relógio conserta os dois: `Subscription.lastStripeEventAt` guarda o `event.created` do último evento APLICADO, e ele entra no `where` da escrita (compare-and-swap), não só no `data`. **B116**: se outro worker aplicou algo entre a leitura e a escrita, o relógio mudou, nenhuma linha casa, e a transação inteira reverte — incluindo o `StripeEvent`; o perdedor sai com 500 DE PROPÓSITO, que é a única resposta que faz o Stripe reentregar contra o estado já atualizado. **B117**: evento com `created` menor ou igual ao relógio é DESCARTADO — não dá para reconstruir fato fora de ordem, o que dá é não inventar outro no lugar —, e o descarte vira linha `subscription.stale_event_ignored` na trilha do tenant, para ninguém procurar depois por que o evento sumiu. ⚠️ O ESTRAGO NÃO ERA SÓ A ABA: nos dois casos a `Subscription.quantity` ficava errada, e é ela que o gate de acesso lê — a clínica pagava por 4 assentos e o produto liberava 3. Os dois `it.fails` viraram `it`, e os testes que documentavam o defeito foram reescritos para provar o conserto (23 verdes em `webhook-memoria-sabotagem.test.ts`) |
| B117 | 2026-08-13 | 🟡 | web/webhook · linha do tempo | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | O snapshot de `customer.subscription.*` vem do **payload** do evento — estado congelado quando ele nasceu; só `invoice.*` e `checkout.session.completed` releem o Stripe (`packages/core/src/adapters/stripe-payment.ts:495` vs. `:462`/`:498`). O Stripe reentrega por até três dias e **não garante ordem**. O diff, porém, é sempre contra o estado ATUAL do banco. Medido (terça 2→3, sexta 3→5, o de terça chegando por último): o evento atrasado é datado corretamente pelo fato (`occurredAt` = terça, o cuidado do sprint 10 está certo) e derivado contra o estado de SEXTA — a aba passa a afirmar `5 → 3` na terça e `3 → 5` na sexta, ou seja, que a clínica esteve em 5 antes de estar em 3. Vale igual para o status (um `ACTIVE` velho reabre um `PAST_DUE` novo). E a `Subscription` RETROCEDE, porque o payload velho sobrescreve o novo — essa metade é anterior ao sprint 10 e é prima do B91; o que o sprint 10 acrescenta é o erro ficar GRAVADO PARA SEMPRE numa aba append-only cuja razão de existir é servir de registro | Descartar o evento cujo `event.created` seja anterior ao último já processado para aquele tenant — guardar o `lastEventAt` na `Subscription` (ou derivar de `MAX(occurredAt)` do `SubscriptionEvent`) e, no evento fora de ordem, gravar o `StripeEvent` (idempotência) SEM upsert e SEM derivar. Alternativa mais cara e mais correta: reler a assinatura no Stripe (`retrieve`) em vez de confiar no payload, como as rotas de `invoice.*` já fazem. As duas fecham também a metade da `Subscription` | **corrigido (13/08)** — UM relógio conserta os dois: `Subscription.lastStripeEventAt` guarda o `event.created` do último evento APLICADO, e ele entra no `where` da escrita (compare-and-swap), não só no `data`. **B116**: se outro worker aplicou algo entre a leitura e a escrita, o relógio mudou, nenhuma linha casa, e a transação inteira reverte — incluindo o `StripeEvent`; o perdedor sai com 500 DE PROPÓSITO, que é a única resposta que faz o Stripe reentregar contra o estado já atualizado. **B117**: evento com `created` menor ou igual ao relógio é DESCARTADO — não dá para reconstruir fato fora de ordem, o que dá é não inventar outro no lugar —, e o descarte vira linha `subscription.stale_event_ignored` na trilha do tenant, para ninguém procurar depois por que o evento sumiu. ⚠️ O ESTRAGO NÃO ERA SÓ A ABA: nos dois casos a `Subscription.quantity` ficava errada, e é ela que o gate de acesso lê — a clínica pagava por 4 assentos e o produto liberava 3. Os dois `it.fails` viraram `it`, e os testes que documentavam o defeito foram reescritos para provar o conserto (23 verdes em `webhook-memoria-sabotagem.test.ts`) |
| B118 | 2026-08-13 | 🔵 | web/webhook · transação | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | `subscriptionEvent.createMany` está DENTRO da transação do `upsert` (`route.ts:180`). Isso dá idempotência de graça — o comentário do código explica, e está certo —, mas inverte a gravidade: a tabela NOVA, que só responde "o que aconteceu com esta clínica", passa a poder derrubar a sincronização da assinatura, que é o que o gate de acesso lê. Medido: `createMany` explodindo (ex.: `permission denied`, a classe de falha que este projeto já viu duas vezes e que só aparece em produção) ⇒ **500**, `upsert` revertido, `StripeEvent` não gravado, assinatura dessincronizada até a reentrega. O caminho comum está protegido pela condição `eventos.length > 0` — evento sem diff passa incólume pela mesma sabotagem, testado —, e os GRANTs da tabela nova têm guard próprio (`check-app-write-grants.mts`). Por isso 🔵: o estrago fica restrito a quem MEXEU no plano, que é justamente quem mais precisa que a assinatura esteja em dia | Não é conserto óbvio, e o trade-off precisa ser decidido em vez de herdado: manter dentro (idempotência de graça, memória derruba a fonte) ou mover para pós-commit com idempotência PRÓPRIA (unique em `(stripeEventId, kind)`, que a tabela ainda não tem). Registrar a decisão como `D*` — a segunda opção troca uma falha rara e barulhenta por linhas duplicadas silenciosas, e a barulhenta pode ser a certa | **aberto** — dono: `backend-developer` |
| B119 | 2026-08-13 | 🟡 | admin/shell · altura do documento | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | Com uma caixa de altura LIMITADA dentro do `main`, o documento mantém a altura que teria SEM o limite e sobra um vazio no fim da página. Medido pelo dono no console, em `/clientes/[tenantId]?tab=historico`: **documento 2976 · janela 948 · shell (`div.min-h-dvh`) 1223** — o container encolhe com o teto, o documento não. Só aparece nesta tela porque é a única com caixa limitada; nas demais o conteúdo define a altura e os dois coincidem. ⚠️ O QUE JÁ FOI DESCARTADO, para ninguém repetir: (a) as duas regras (`max-height` e `overflow-y: auto`) chegam CORRETAS ao CSS compilado — conferido no chunk gerado; (b) não é `getBoundingClientRect` de filho recortado (esse foi um erro de leitura do primeiro diagnóstico: recorte não altera o retângulo, então filhos além do container são normais); (c) não é a `aside` — depois do `self-start` ela é `sticky`, `948px`, `flex-start`, confirmado no console; (d) não há issue conhecida do overlay de dev do Next (buscado). O que NÃO foi verificado: se o sintoma existe em build de PRODUÇÃO — só foi observado em `next dev` | Medir os FILHOS DIRETOS do `body` (`getBoundingClientRect().bottom + scrollY`) para achar quem estica o documento; o diagnóstico anterior media descendentes e por isso confundiu. Se não achar, o conserto que elimina a classe inteira é o shell virar dono da rolagem (`h-dvh overflow-hidden` no container, `overflow-y-auto` no `main`) — muda a rolagem das seis telas do painel e exige conferência do dono | **aberto** — dono: `frontend-developer`. ⚠️ Enquanto estiver aberto, NÃO reintroduzir `max-h` na linha do tempo: o sintoma volta e volta parecendo bug do teto |
| B120 | 2026-08-13 | 🟡 | admin/shell · sidebar | SPEC-ADMIN-OPERACAO sprint 5 (5.1) | **A `aside` do painel NUNCA foi fixa — ela era ALTA.** Não tinha `sticky`, `h-dvh` nem `self-start`: num flex em linha ela esticava até a altura do item mais alto (o `main`) e, enquanto TODA tela do painel era longa, o efeito visual era o de uma barra fixa. A primeira tela curta (a linha do tempo com teto de altura) desmascarou, e a navegação passou a sair de vista ao rolar. ⚠️ Atravessou QUATRO sprints porque nenhum teste renderiza o shell e nenhum gate de design teve sessão autenticada para navegar — é o SEGUNDO defeito estrutural achado por olho humano do dono depois de quatro gates verdes, o primeiro foi o `<li>` dentro de `<li>` do breadcrumb. Estava registrado só como parêntese dentro do B119, que é bug de outro sprint; o caso alternativo do próprio sprint 5 manda o contrário — problema estrutural vira linha | `lg:sticky lg:top-0 lg:h-dvh lg:self-start lg:overflow-y-auto`. ⚠️ As três primeiras andam JUNTAS: `align-items: stretch` (o padrão do flex) sobrescreve o `h-dvh` e o `sticky` fica sem efeito EM SILÊNCIO — sem aviso no console, sem erro de build. Foi por isso que a primeira tentativa de conserto pareceu certa no código e continuou errada na tela | **corrigido (13/08)** — conferido pelo dono no console: `position: sticky`, `948px`, `alignSelf: flex-start` |
| B121 | 2026-08-13 | 🔵 | admin/testes · cobertura | SPEC-ADMIN-OPERACAO sprint 5 (5.1) | **Os componentes que o sprint 5 CRIOU não têm um único teste.** `PageHeader`, `KpiCard` e `ClientTabs` nasceram no redesenho e não são exercitados por nada em `apps/admin/test/`. A suíte fica 🟢 com 723 testes sem tocar nas peças novas — e é LITERALMENTE por isso que o `<li>` dentro de `<li>` do breadcrumb passou por tsc, eslint, build e a suíte inteira, e foi achado pelo dono no navegador. Apontado pelo evaluator do sprint 5 em 13/08 | Teste de render por componente. O do `PageHeader` precisa cobrir a estrutura do breadcrumb (separador IRMÃO do item, nunca filho), que é o defeito que já aconteceu | **aberto** — dono: `qa-tester` |
| B122 | 2026-08-13 | 🟡 | admin/histórico · contraste do ícone | SPEC-ADMIN-OPERACAO sprint 10 (10.3) · WCAG 1.4.11 | **O conserto do B104 derrubou o ícone de "atenção" abaixo da AA.** O anel de gravidade (`TOM_ANEL`, `timeline.tsx:291`) pinta 16% do próprio tom atrás do ícone — e isso mexe no FUNDO dele. A 1ª emissão do gate de design tinha certificado `--warning` × `--surface` = **3,25:1** como "aprovado com margem fina"; contra o anel novo (#f4ecd8) a razão cai para **2,76:1**, abaixo dos 3:1 que a WCAG 1.4.11 exige de elemento gráfico que carrega informação. ⚠️ Só o tema CLARO e só o tom `atencao`: `--danger` sobre o anel dá 4,89:1, e no escuro os dois passam de 7:1. **1.4.11 se aplica mesmo com o ícone `aria-hidden`** porque o próprio B104 foi corrigido declarando que ele informa ("o que aqui é grave?" de relance) — se fosse decorativo estaria isento, mas então o B104 não entregaria nada a quem enxerga pouco, que é a população que ele mirou. Achado na REEMISSÃO do gate, medindo o par ícone×anel que ninguém remediu depois de introduzir o anel | `text-warning` → `text-warning-strong` em `TOM_CLASSE.atencao` | **corrigido (13/08) pelo gate `conserta-design-ruim` (reemissão)**, dentro do mandato de "contraste abaixo de AA". Dá **5,02:1** sobre o anel no claro e **não muda um pixel no escuro** — `--warning-strong` e `--warning` são o mesmo `#f0c000` no tema escuro, então a conferência de dark mode do dono em 13/08 segue válida. E é o token que o resto do painel já usa para ícone de aviso (`coupons-orfaos.tsx:129`, `announcement-editor.tsx:398`, `support-table.tsx:123`) — a linha do tempo era a exceção. ⚠️ CUSTO REGISTRADO: a separação de luminância `atenção × bom` no claro cai de 2,07:1 para 1,14:1. Troca deliberada de um heurístico por uma norma, coerente com o B104, que declara carregar a gravidade por FORMA e RÓTULO. A ponta solta virou B123. 19 testes verdes depois da mudança |
| B123 | 2026-08-13 | 🟡 | admin/histórico · varredura | SPEC-ADMIN-OPERACAO sprint 10 (10.3) | **O anel de gravidade do B104 entrega menos do que o comentário do código afirma.** Medido: o anel contra a superfície dá **1,18:1 (atenção)** e **1,32:1 (grave)** no tema claro, e **1,42:1** nos dois no escuro. O comentário em `timeline.tsx` diz que é *"uma diferença de densidade visível em escala de cinza e a 50cm de distância"* — a medida não sustenta os 50cm. O disco tem borda, então existe, mas é um tinte fraco; e depois do B122 o canal de COR entre `atencao` e `bom` praticamente desaparece no claro (1,14:1). ⚠️ NÃO é violação de norma: 1.4.1 nunca esteve em risco (o texto do título distingue os pares) e o `sr-only` "Atenção:"/"Grave:" resolve para leitor de tela. **Quem fica descoberto é o usuário que ENXERGA e varre a lista com daltonismo** — exatamente o caso que o B104 abriu para atender | Subir o anel de 16% para ~30–35%, ou trocar o anel tonal por um anel **neutro** (`--surface-2`): o neutro devolve a folga de contraste do ícone **e** mantém a forma, fechando B122 e B123 de uma vez. ⚠️ Não aplicado pelo gate: muda pixel de decisão visual, e o portão duro exige aprovação | **aberto** — espera aprovação do dono |
| B124 | 2026-08-13 | 🟡 | admin/testes · nome que mente | SPEC-ADMIN-OPERACAO sprint 10 (10.2) | **Uma suíte VERDE cujos nomes de teste afirmam o defeito.** `apps/admin/test/timeline-paginacao.test.ts` foi escrita vermelha para reproduzir o B90, e o conserto do cursor composto virou os CORPOS das asserções (`expect(vistos.size).toBe(total)`), que hoje passam. Só que o docblock do arquivo continua abrindo com *"🔴 REPRODUÇÃO — A PAGINAÇÃO DA LINHA DO TEMPO PERDE EVENTO"* e *"ESTE ARQUIVO NASCE VERMELHO, DE PROPÓSITO"*, e os dois testes centrais continuam chamados *"empate NA BORDA: o evento gêmeo do 25º **some** entre as duas páginas"* e *"empate na borda ENTRE FONTES diferentes **some** do mesmo jeito"*. Quem lê o relatório de execução vê um verde ao lado da frase "o evento some" e conclui o oposto do que o teste prova. É a MESMA família do B100 — texto e execução discordando, e o texto ganhando a leitura — só que desta vez a favor do produto, o que é pior: ninguém desconfia de verde | Renomear os dois testes para o que eles provam (`o gêmeo da borda aparece na página 2`, `o empate entre fontes não perde nenhum dos dois`) e reescrever o cabeçalho do arquivo como TRAVA de regressão do B90, não como reprodução. Nenhuma asserção muda | **corrigido (13/08)** — cabeçalho e os dois nomes reescritos. A régua que fica: quando um teste de REPRODUÇÃO vira TRAVA, o nome muda junto com o corpo. Nome de teste é documentação executável, e documentação que descreve o mundo errado é pior que documentação nenhuma. ⚠️ E o arquivo agora carrega, no próprio cabeçalho, o registro de que ele já mentiu — porque a versão A FAVOR do produto é a pior das duas: ninguém desconfia de verde |
| B125 | 2026-08-13 | 🔵 | web/testes · achado sem trava | SPEC-ADMIN-OPERACAO sprint 10 (10.1) | **O B118 é o único achado aberto do gate `falhas` que NÃO tem um `it.fails` afirmando o comportamento pretendido.** B114, B115, B116 e B117 têm — conferidos em 13/08 rodando cópia com `it` comum: os seis reprovam pela asserção PRETENDIDA (`expected 1 to be greater than 1`, `expected false to be true`, `expected [] to have a length of 1`, a mensagem que afirma a pausa, `expected 2 to be 3`, `expected 5 to be 2`). O B118 é sustentado só por três `it` COMUNS que afirmam o comportamento de HOJE (`webhook-memoria-sabotagem.test.ts:578-597`, entre eles *"⚠️ e o `upsert` da assinatura é revertido junto"*). Consequência: no dia em que alguém tirar o `createMany` de dentro da transação, esses três ficam vermelhos com uma mensagem que se LÊ como regressão — e o caminho de menor esforço é reverter o conserto | Acrescentar um `it.fails` no bloco 5 dizendo o que deve valer (*a memória falhando não derruba a sincronização da assinatura*), como os outros quatro achados têm. Os `it` que descrevem o estado atual continuam — é o par que documenta | **aberto** — dono: `qa-tester` |
| B126 | 2026-08-13 | 🔵 | admin/stripe · docblock defasado | SPEC-ADMIN-OPERACAO sprint 8 (8.3) | **O docblock de `acharAssinaturaAtivaDoCliente` (`stripe-admin.ts:1230-1240`) ainda descreve o comportamento anterior ao B94**: diz que a função *"devolve a PRIMEIRA ativa"* e que, se houver mais de uma, *"o `varias` avisa em vez de escolher em silêncio"*. Desde o B94 quem chama RECUSA a suspensão com 409 e não pausa nada. O texto não é falso por pouco — ele descreve exatamente a decisão que o B94 derrubou, no arquivo em que a próxima pessoa vai procurar a regra. Mesma classe do B92 (aviso que ele mesmo era falso) | Reescrever as duas frases para o contrato de hoje: devolve a lista dos que COBRAM, `varias` significa ambiguidade e ambiguidade RECUSA | **corrigido (13/08)** — o docblock descrevia a decisão que o B94 derrubou, e foi reescrito para dizer que a action RECUSA quando há mais de uma cobrando |
| B127 | 2026-08-13 | 🔵 | admin/testes · layout sem malha | SPEC-ADMIN-OPERACAO sprint 5 (5.1) e sprint 10 (10.2) | **Nada na suíte mede LAYOUT, e é por isso que o B119 e o B120 precisaram do olho do dono.** Os 728 testes do admin rodam em `jsdom`, que não faz layout: `getBoundingClientRect()` devolve zero para tudo, então altura de documento, `sticky` sem efeito e caixa que não recorta são invisíveis por construção. ⚠️ A investigação do B119 avançou nesta passada com uma medição, e o resultado é NEGATIVO e útil: reconstruído o esqueleto real (shell `flex min-h-dvh lg:flex-row` + `aside sticky top-0 h-dvh self-start overflow-y-auto` + `main flex-1` + `TabsContent` com `[hidden]` + a caixa `max-h-[34rem] overflow-y-auto overscroll-contain`) e medido em motor de layout de verdade (Edge headless, `--dump-dom`) a 375, 768 e 1440 px, o documento coincide com o shell em TODAS as larguras (375px: documento 1211 = shell 1211, caixa recortada em 544 com `scrollHeight` 2654). Ou seja: **o esqueleto shell + abas + caixa recortada NÃO reproduz o B119** — a causa está em algo que só existe na página real, e não no molde. Nota: o shell 1211 medido bate com os 1223 que o dono viu, o que confirma que o SHELL estava certo; só o `documentElement.scrollHeight` (2976) é que não | Uma suíte de layout com navegador headless (a receita completa está em `docs/gates/8-10-testar-sistema-falhas.md`; roda sem sessão, sem servidor e sem banco — Edge/Chrome `--headless=new --window-size=W,H --dump-dom` sobre um HTML que escreve as medidas no próprio DOM). Primeiros casos: documento == shell em cada largura, `aside` não passa da janela, caixa com teto recorta. É a única forma de o B119/B120 não voltarem calados | **aberto** — dono: `qa-tester`/`infra-developer` |

## Linhas PROPOSTAS pelo gate `verificar-seguranca:piso` do sprint 9 (2026-08-13)

Escritas pelo `security-auditor` a partir de `docs/gates/9-verificar-seguranca.md`,
sobre a árvore `dev` com o sprint 9 (Financeiro da Zyma) em `in_progress`.
**Nada foi corrigido** — outros dois gates rodavam na mesma árvore. Faixa B140+
conforme a divisão de IDs entre os gates.

**Zero 🔴.** Os dois 🟡 bloqueiam o `done` do sprint (são critério literal da D68
e da feature 9.2); nenhum bloqueia o release.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B140 | 2026-08-13 | 🟡 | admin/financeiro · selo test/live | SPEC-ADMIN-OPERACAO sprint 9 (9.2, 9.5) · D68 | **O selo de modo de teste é fail-OPEN, e inverte a polaridade que o sprint 4 estabeleceu de propósito.** `lista-de-lancamentos.tsx:80` desenha o aviso por casamento POSITIVO com o valor perigoso: `l.stripeMode === "test" ? <Badge>modo de teste</Badge> : null`. Qualquer outro valor — `null`, `"Test"`, `"TEST"`, `"testing"`, variável truncada, linha gravada antes de a coluna existir — não desenha aviso nenhum, e a linha SEGUE exibindo o selo `"do Stripe"` (l.74), apresentando-se como receita real. O sprint 4 faz o oposto com o raciocínio escrito (`stripe-admin.ts:265-272`: *"Erra-se para o lado que faz conferir"*): `stripeKeyMode()` cai para `"live"` no default e `CouponModeBadge` (`coupon-mode-badge.tsx:56`) trata `live` no `if` e TUDO O MAIS no `else` — fail-closed nas duas pontas. O sprint 9 reimplementou o selo com um `Badge` solto em vez de reusar o componente e inverteu a polaridade no caminho. A ponta de escrita reforça: `importarReceitaDoStripe` tipa `modo: string` (`business-data-access.ts:3179`), não `StripeKeyMode`, então nada no compilador impede um chamador futuro de passar `"testmode"`, `String(livemode)` ou o campo cru da API. ⚠️ E o teste NÃO fecha o buraco (reverificado contra a árvore final): `apps/admin/test/financeiro-lista.test.tsx:176-209` cobre `stripeMode: "test"` (selo aparece) e `stripeMode: "live"` (selo some) — os dois passam e os dois estão certos —, mas NENHUM caso usa `source: "STRIPE"` com `stripeMode: null` ou valor desconhecido, que é exatamente onde o `=== "test"` cala. É o padrão do B124 outra vez: suíte verde que certifica os ramos previstos e deixa intacto o não previsto. Note que a correção proposta MANTÉM os dois testes existentes passando, porque `"live"` segue sendo o único valor que cala. É literalmente o desfecho que a D68 nomeia: *"painel financeiro mostrando receita de teste sem avisar é o pior tipo de número errado — o que ninguém desconfia"* | **CORRIGIDO.** O selo passou a FALHAR FECHADO: `l.source === "STRIPE" && l.stripeMode !== "live"` — o único valor que autoriza silêncio é o que fica no `if`, e todo o resto avisa (`"modo de teste"` quando é `test`, `"origem não confirmada"` quando é nulo ou desconhecido). A forma é a mesma do badge de chave do sprint 4 | **corrigido** |
| B141 | 2026-08-13 | 🟡 | admin/financeiro · receita do Stripe | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · D68 | **A feature 9.2 inteira é código morto: `importarReceitaDoStripe` (`business-data-access.ts:3168`) e `inicioDaBuscaDeFaturas` (`:3237`) não têm UM ÚNICO chamador em toda a árvore** — provado por grep repo-wide, que só encontra as próprias definições. Não há server action, rota, botão nem job que as invoque, e a aba (`app/(admin)/financeiro/page.tsx`) só chama `getPainelFinanceiro`. Consequências: (a) nenhuma receita jamais entra no livro-caixa, então a margem é permanentemente `null` e o DRE/DFC só mostram custo; (b) as três defesas escritas nessa função — o índice único parcial em `externalRef`, o descarte de fatura de valor zero (`amountPaidCents > 0`, l.3188) e o selo de modo — estão CORRETAS como escritas (conferi as três) e nunca rodaram; (c) o critério de aceite 9.2 *"chave sem permissão de ler fatura falha NOMEANDO a permissão que falta"* não tem código nenhum, porque não existe chamada ao Stripe. Este é o padrão do B100/B124 outra vez: o commit `c280072` fala em 9.3, o arquivo existe, os docblocks são detalhados, e a ponta que ligaria tudo não foi escrita | **CORRIGIDO.** `importarReceitaAction()` em `lib/actions/finance.ts` liga `inicioDaBuscaDeFaturas` → `listarFaturasPagas` → `importarReceitaDoStripe`, com `requireAdminContext()` fora do try/catch, teto próprio (`financeiro:importar`, régua da reconciliação) e a mensagem do `StripeAdminError` repassada INTEIRA quando ela nomeia `invoices.read`. O botão "Buscar receita no Stripe" (`_components/importar-receita-button.tsx`) mostra o resultado como frase persistente e AVISA quando a varredura foi cortada pelo teto de páginas. Sete testes novos em `financeiro-acoes.test.ts` trancam a ligação — inclusive o segundo clique não duplicando e o erro desconhecido não vazando detalhe. ⚠️ **O item (2) segue valendo**: o gate `verificar-seguranca:piso` precisa ser rerodado, porque o chamador introduz `Invoices: Read` na chave restrita | **corrigido** |
| B142 | 2026-08-13 | 🔵 | admin/financeiro · mensagem de erro | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · AGENTS.md (Idioma) | **Data em branco chega ao Zod e devolve jargão técnico em inglês na tela.** `isoDoDia` (`lancamento-dialog.tsx:63`) monta a string `${dia}T00:00:00.000Z`; com o `<input type="date">` limpo, `dia` é vazio e o valor enviado vira `"T00:00:00.000Z"`. O formulário é `noValidate`, os campos de data não têm `required`, e o `disabled` do submit só guarda `centavos === null` (`lancamento-dialog.tsx:304`) — nada barra o envio. ⚠️ Reverificado DEPOIS de o gate de acessibilidade ter passado por estes arquivos: ele acrescentou `required` a vários campos, mas **não aos três `<input type="date">`**, e não mexeu no guard do submit — o caminho continua aberto. `repasse-dialog.tsx:81` tem a mesma construção. Como a exibição da mensagem do Zod é decisão consciente deste formulário (`finance.ts:79-82`), o usuário recebe `"Invalid ISO datetime"`. Verificado por parse real do `CriarLancamentoSchema`; outras duas mensagens em inglês também são alcançáveis: `"Too big: expected string to have <=280 characters"` (`.max(280)` sem mensagem) e `"Invalid option: expected one of ASSINATURA / IA_RECARGA / …"` (enum sem mensagem). **Não vaza nada sensível** — sem stack, sem caminho de arquivo, sem detalhe de banco, e os nomes de enum já viajam no bundle do cliente; a decisão de exibir o Zod está certa para as mensagens de negócio, que SÃO todas em pt-BR e boas. O defeito é que a mesma torneira publica também os defaults do Zod 4, contra a regra de idioma do AGENTS.md (*"mensagem de erro em pt-BR"*), e num campo em que a pessoa não descobre qual das duas datas recusou | **CORRIGIDO.** As três datas ganharam mensagem pt-BR que NOMEIA o campo (`dataSchema("Data do pagamento (caixa)")` etc. — num formulário com duas datas, "data inválida" sozinho não diz qual), e os três `<input type="date">` ganharam `required` + `<Label required>`. O argumento do gate de acessibilidade ("nascem preenchidos") não se sustenta: o campo é limpável pelo próprio controle do navegador. ⚠️ **Fica em aberto a defesa estrutural** (item 3): as mensagens dos `.max()` e dos dois `z.enum` continuam sendo o default do Zod, alcançáveis por payload fora da tela | **corrigido** — a defesa estrutural do item 3 segue aberta |
| B143 | 2026-08-13 | 🔵 | admin/financeiro · rate limit | SPEC-ADMIN-OPERACAO sprint 9 (9.4) | **`getPainelFinanceiro` (`finance.ts:217`) é a única action do Financeiro sem teto, e cada chamada GRAVA uma linha na `AdminAuditLog`.** As três escritas têm limite com namespace próprio (l.70, 114, 156), mas a leitura não — e `readLancamentosDoPeriodo` chama `recordAdminAudit({action:"finance.viewed"})` ANTES de toda leitura (`business-data-access.ts:3433`, fail-closed e correto). Como `finance.ts` é `"use server"`, a função exportada é endpoint HTTP: um `AdminUser` com 2FA, um laço de UI ou uma sessão comprometida chama em laço e produz crescimento ilimitado de uma tabela que é append-only por GRANT (sem DELETE, por US4 — não dá para limpar depois), mais 3 queries por chamada num Neon de free tier, cuja hora de compute é orçamento declarado no AGENTS.md. É regressão do padrão do próprio painel, que o gate do sprint 3 já cobrou uma vez: o suporte tem `ADMIN_SUPPORT_LIST_LIMIT` (180/min) e os cupons têm teto de leitura (120/min) exatamente por isso. Fica 🔵 e não 🟡 porque exige sessão válida com segundo fator e o painel tem três pessoas — o dano é de custo e de ruído na trilha, não de exposição | **CORRIGIDO.** `getPainelFinanceiro` passou a usar `rateLimit(chave("painel", …), ADMIN_COUPON_LIST_LIMIT)` — 120/min, a régua de LEITURA e não a de escrita, porque navegar entre meses é uso normal e dez chamadas em cinco minutos seria apertado para quem compara julho com agosto. Reusa a constante que os cupons já usam em vez de criar uma `ADMIN_FINANCE_READ_LIMIT` com o mesmo valor | **corrigido** |
| B144 | 2026-08-13 | 🔵 | contracts/financeiro · dinheiro digitado | SPEC-ADMIN-OPERACAO sprint 9 (9.3) | **`centavosDeTexto("0")` devolve `0`, não `null` — contra o que o próprio docblock promete.** `company-ledger.ts:330` documenta: *"Devolve `null` no que não dá para ler. `null` é recusa; zero seria um valor, e valor errado num livro-caixa é pior que campo vazio"* — mas `"0"` e `"0,00"` passam pelo regex, e `Number("0")*100 + 0` é `0`, que é `Number.isSafeInteger`. Verificado por bateria de 42 entradas hostis contra a função real (o resto passou: nega negativo, notação científica, hexadecimal, `Infinity`/`NaN`, dígitos árabe-índicos e fullwidth, overflow de inteiro seguro, injeção SQL e XSS; e o regex é linear — 200.002 caracteres adversariais em 0,71 ms, sem ReDoS). ⚠️ Reverificado contra a suíte nova `packages/contracts/src/company-ledger-sabotagem.test.ts`, que apareceu durante a auditoria: ela lista 26 entradas hostis que a função deve rejeitar e **`"0"` e `"0,00"` não estão nela** — o buraco não é coberto. Efeito prático: em `lancamento-dialog.tsx` o submit só é bloqueado por `centavos === null` (l.304), então com `"0"` o botão fica ATIVO, a prévia afirma *"Vai lançar R$ 0,00"*, a chamada sai, consome uma vaga do balde de rate limit e só o servidor recusa — com a mensagem certa (*"o valor é sempre positivo…"*). **Nenhum dado ruim entra**: `CentavosSchema.positive()` é a parede e ela segura. É ida e volta desnecessária e um docblock que mente | **CORRIGIDO.** `return total > 0 ? total : null;` — a função voltou a dizer o que o docblock promete, e o `disabled` dos dois diálogos passou a barrar o zero de graça. Os testes de sabotagem que documentavam `centavosDeTexto("0") === 0` viraram travas do contrário | **corrigido** |
## Linhas PROPOSTAS pelo gate `testar-sistema:features` do sprint 9 (2026-08-13)

Escritas pelo `qa-tester` a partir de `docs/gates/9-testar-sistema-features.md`,
sobre a árvore `dev` com o sprint 9 (Financeiro da Zyma) em `in_progress`.
**Nada foi corrigido** — outros dois gates rodavam na mesma árvore.

⚠️ **Numeração**: o prompt reservava a faixa a partir de **B130**; o gate
`verificar-seguranca:piso`, rodando em paralelo, ocupou **B140–B144**. Estes
achados entram em **B130–B133** e não colidem.

⚠️ **Sem ID novo, por serem os mesmos fatos que o gate de segurança já
registrou**, alcançados por outro caminho e agora com trava executável:
**B141** (a feature 9.2 não tem chamador — confirmado por grep repo-wide
independente, e é a razão de a margem ser permanentemente `null`) e **B144**
(`centavosDeTexto("0")` devolve `0`; a bateria hostil de
`company-ledger-sabotagem.test.ts` agora cobre `"0"`, `"0,00"` e `"R$ 0,00"`
explicitamente, com o teste do desfecho do servidor junto).

Toda reprodução é executável, sem rede e sem banco, em quatro suítes VERDES —
`packages/contracts/src/company-ledger-sabotagem.test.ts` (25),
`apps/admin/test/financeiro-acoes.test.ts` (40),
`apps/admin/test/financeiro-lista.test.tsx` (17) e
`apps/admin/test/financeiro-aba.test.tsx` (15). Cada achado com conserto óbvio
tem um `it.fails` descrevendo o comportamento CORRETO: no dia do conserto ele
passa a falhar e obriga a virar `it` comum.

**Zero 🔴.** Os dois 🟡 degradam a leitura do relatório (não o número gravado);
nenhum bloqueia o release.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B130 | 2026-08-13 | 🔵 | contracts/financeiro · período da URL | SPEC-ADMIN-OPERACAO sprint 9 (9.4) | **`PeriodoSchema` (`company-ledger.ts:155`) valida FORMATO e não CALENDÁRIO: `/^\d{4}-\d{2}$/` aceita `2026-13`, `2026-00` e `2026-99`.** `intervaloDoPeriodo` (`:166`) usa `Date.UTC(ano, mes - 1, 1)`, que transborda em silêncio — `2026-13` vira a janela de **janeiro de 2027** e `2026-00` vira **dezembro de 2025**. `page.tsx:35` entrega o parâmetro da URL cru. Verificado por execução ponta a ponta: `getPainelFinanceiro("2026-13")` devolve `ok:true` e a trilha `finance.viewed` grava `de: "2027-01-01T00:00:00.000Z"` (`financeiro-acoes.test.ts`, "mês 13 passa e a trilha registra janeiro do ano seguinte"). Efeito: dois endereços diferentes mostram o mesmo mês, e a trilha de auditoria guarda uma janela que ninguém pediu — numa aba cujo propósito declarado é ser COMPARTILHADA entre os três sócios por link | **CORRIGIDO.** `.refine((v) => { const mes = Number(v.slice(5)); return mes >= 1 && mes <= 12; }, "mês inválido — use 01 a 12")` no `PeriodoSchema` — o único ponto por onde o período entra. O `it.fails` virou `it`, e o teste da action mudou de *"mês 13 passa e a trilha registra janeiro do ano seguinte"* para *"mês 13 é RECUSADO antes de tocar o banco"*, agora afirmando que a trilha fica VAZIA. ⚠️ `intervaloDoPeriodo` continua transbordando se chamada sem passar pelo schema: é aritmética pura e não valida, e o teste do transbordo ficou no arquivo com essa explicação no lugar da antiga | **corrigido** |
| B131 | 2026-08-13 | 🟡 | admin/financeiro · quadro por categoria | SPEC-ADMIN-OPERACAO sprint 9 (9.4, 9.5) | **`porCategoria` soma RECEITA e CUSTO no MESMO mapa, sem sinal e sem separação, e a tela imprime a lista ordenada da maior para a menor.** `montarRelatorio` (`company-ledger.ts:272`) faz `porCategoria.set(l.category, ... + l.amountCents)` para todo lançamento, independente do `kind`; `LinhaPorCategoria` (`:193`) não carrega a natureza; `relatorio-card.tsx:72-82` desenha cada linha como `money(l.totalCents)`, sem prefixo e sem agrupar. Num mês com receita, "Assinatura de cliente" aparece no TOPO de um quadro intitulado "Por categoria", acima de "Infraestrutura", indistinguível de um custo — e o quadro é exatamente onde alguém olha para responder "o que mais pesa". O total de cima (Entrou/Saiu/Resultado) continua CERTO: o defeito é de leitura, não de aritmética. Hoje o sintoma está mascarado pelo B141 (nenhuma receita entra), e aparece no dia em que a importação do Stripe for ligada. Verificado em `company-ledger-sabotagem.test.ts`, "hoje receita e custo dividem o mesmo quadro, sem sinal" | **CORRIGIDO.** `LinhaPorCategoria` passou a carregar `kind`, o mapa é chaveado por `${kind}:${category}` (receita e custo da mesma categoria deixam de se fundir), a ordenação é CUSTO primeiro e depois decrescente, e `relatorio-card.tsx` imprime `+`/`−`. Escolhida a primeira das duas saídas propostas: filtrar por `kind === "CUSTO"` esconderia a receita de um quadro chamado "Por categoria" | **corrigido** |
| B132 | 2026-08-13 | 🟡 | admin/financeiro · data do repasse | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · D68 · AGENTS.md (invariante 9) | **Todo repasse é exibido um dia ANTES do que foi digitado — sempre, sem exceção.** `repasse-dialog.tsx:81` grava `paidAt` como `${dia}T00:00:00.000Z` (meia-noite UTC), e `painel-financeiro.tsx:23` formata a lista com `timeZone: "America/Sao_Paulo"`. Meia-noite em UTC é 21h do dia anterior em Brasília: registrar 13/08 e ler 12/08. No dia 1º o erro atravessa o MÊS — um repasse de 01/08 cai corretamente na janela de agosto (que é UTC, `intervaloDoPeriodo`) e é exibido como **31/07/2026**, data de julho dentro do quadro de agosto. O dado gravado está certo; o total do indicador está certo; só a data na tela mente. É uma linha divergente dentro da própria aba: `lista-de-lancamentos.tsx:45` formata em UTC e acerta. Verificado por render em três casos (`financeiro-aba.test.tsx`: "hoje imprime o dia ANTERIOR", "no dia 1º isso joga a data para o MÊS anterior", e o `it.fails` do comportamento correto) | **CORRIGIDO.** `timeZone: "UTC"` no `DIA` de `painel-financeiro.tsx`, igualando à lista de lançamentos e à janela do período. A regra que o conserto carrega: **data-sem-hora se formata no fuso em que foi gravada**. Os três testes viraram travas e os NOMES mudaram junto com os corpos (regra do B124) | **corrigido** |
| B133 | 2026-08-13 | 🔵 | admin/financeiro · doc de código | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **O comentário de `page.tsx:30-34` afirma um fallback que não existe.** Ele diz *"Período inválido na URL cai no mês corrente em vez de derrubar a página… O pior desfecho é ver o mês de hoje"*, mas a linha seguinte só troca por `currentPeriodSaoPaulo()` quando `qs.periodo` **não é string**: `/financeiro?periodo=abc` entrega `"abc"` a `getPainelFinanceiro`, que devolve `{ ok:false, code:"validation" }` — provado em `financeiro-acoes.test.ts`, "período malformado é recusado sem tocar o banco" — e a tela renderiza o `Alert` destrutivo "Não foi possível montar o financeiro", com botão de repetir que vai repetir o mesmo erro. É a classe do B100/B126: doc de código que descreve o comportamento desejado como se fosse o implementado, e que a próxima pessoa copia | **CORRIGIDO.** Aplicado o fallback de verdade em `page.tsx` (`PeriodoSchema.safeParse(daUrl).success ? daUrl : currentPeriodSaoPaulo()`) — a opção que o comentário prometia. A action continua validando por conta própria: ela é chamável de outros lugares, e uma borda não delega a sua guarda para quem a chama | **corrigido** |
## Linhas dos gates `conserta-design-ruim` e `acessibilidade` do sprint 9 (2026-08-13)

Escritas pelo `design-review` a partir de `docs/gates/9-conserta-design-ruim.md` e
`docs/gates/9-acessibilidade.md`, sobre a árvore `dev` com o sprint 9 (Financeiro
da Zyma) em `in_progress`. Faixa **B150+** conforme a divisão de IDs entre os
gates que rodaram na mesma árvore.

**Nenhuma correção de DESIGN foi aplicada** — o portão duro da skill exige
aprovação do dono. As **três correções de acessibilidade** (B161, B162, B163)
estão aplicadas no branch e não mudam um pixel em repouso.

⚠️ O achado de design sobre o quadro "Por categoria" **convergiu** com o **B131**
do gate `testar-sistema:features` e não ganhou ID próprio (a regra do arquivo é
não reciclar número, e menos ainda duplicá-lo) — daí o salto de B154 para B156.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B150 | 2026-08-13 | 🔴 | admin/financeiro · faixa de indicadores | SPEC-ADMIN-OPERACAO sprint 9 (9.5) — critério *"dentro do desenho que o sprint 5 estabeleceu"* | **A tela refez o card de KPI que o sprint 5 extraiu justamente para ser reusado.** `app/(admin)/_components/kpi-card.tsx` exporta `KpiCard` e `KpiGrid`, e o docblock diz que foi *"extraído de `(admin)/page.tsx`, onde era local e não podia ser reusado, e agora servindo também a faixa de métricas do detalhe do cliente"*. `painel-financeiro.tsx:196-223` escreveu um `Indicador` privado, e as divergências ficam visíveis lado a lado na mesma navegação: sem `shadow-soft` (o `Card` de `packages/ui` não tem sombra, o `KpiCard` tem); rótulo em `text-muted` e **sem `uppercase`** contra `text-text-2 uppercase` — o token `text-overline` dá letter-spacing mas não caixa alta, então o Início mostra "GANHOS (MRR)" e o Financeiro mostra "Margem"; anel do ícone de 32px (`p-2` sobre `size-4`) contra `size-9`; ícone `size-4`/`strokeWidth 1.5` contra `size-5`/`1.75`; linha extra sem o ícone `Info`; e o rótulo vira `<h2>` de 12px onde o `KpiCard` usa `<span>`. Pior: o card "Margem" mostra `"—"` com o motivo à vista, que é **exatamente** a prop `semComparacao` do `KpiCard` — a mesma decisão de produto (*"nenhum número é inventado"*), reimplementada à mão. É o "segundo vocabulário visual" literal, contra a coluna *Nunca* do `AGENTS.md`: **"criar variante de componente que já existe"** | **CORRIGIDO.** A tela adotou o `KpiCard`/`KpiGrid` do sprint 5 e o `Indicador` privado foi apagado, inclusive a reimplementação à mão da prop `semComparacao`. Card reusado é card que herda conserto; o privado herdaria nada. ⚠️ Não esperou aprovação do dono porque não era escolha de desenho — era divergência de um desenho já aprovado | **corrigido** |
| B151 | 2026-08-13 | 🟡 | admin/financeiro · ações da tela | SPEC-ADMIN-OPERACAO sprint 9 (9.5) — *"375px íntegro"* | **CORRIGIDO.** As três ações subiram para o slot `actions` do `PageHeader`, onde as outras cinco telas do painel as põem — navegar e agir deixaram de disputar a mesma faixa. Extraídas para `_components/acoes.tsx`: a página é um server component `async` que exige sessão, intestável em jsdom, e a trava do B181 precisava de um alvo renderizável. O rótulo mais longo encolheu de "Lançar custo" para "Lançar" (o diálogo agora aceita custo E receita, então "custo" tinha virado mentira) e a busca de receita ocupa as duas colunas, porque o resultado dela é uma frase que nasce embaixo do botão | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: precisa de aprovação do dono |
| B152 | 2026-08-13 | 🟡 | admin/financeiro · alinhamento do dinheiro | SPEC-ADMIN-OPERACAO sprint 9 (9.5) — *"375px íntegro"* | **CORRIGIDO nos cinco lugares.** `min-w-0` no rótulo + `ml-auto text-right` no valor, no lugar de `justify-between`. A causa exata é a do relatório: `space-between` com UM item na linha põe o item no INÍCIO, então o valor pulava para a esquerda só nas linhas de rótulo longo — o pior tipo de inconsistência, a que parece aleatória | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: precisa de aprovação do dono |
| B153 | 2026-08-13 | 🟡 | admin/financeiro · alvo de toque | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · DS §4.1 | **CORRIGIDO nos cinco alvos.** `h-11 sm:h-10` nos `size="md"` (gatilhos e envios) e `h-11 sm:h-8` no "Estornar", exatamente como o gate recomendou e como `coupon-editor.tsx` e `announcement-actions.tsx` já faziam. Trava em `financeiro-gate-a11y.test.tsx`, que afirma sobre a CLASSE porque o jsdom não mede pixel | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: precisa de aprovação do dono |
| B154 | 2026-08-13 | 🟡 | admin/financeiro · esqueleto de carregamento | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **CORRIGIDO.** O esqueleto ganhou o segundo card, a faixa de ações do mobile, e as alturas fixas viraram `min-h-*` — a altura real depende de quantas categorias e ressalvas o mês tem, e chutar número exato erra sempre para algum lado. O docblock foi reescrito para dizer o que o arquivo faz, em vez de prometer o que ele não fazia | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: precisa de aprovação do dono |
| B156 | 2026-08-13 | 🟡 | admin/financeiro · saída do diálogo | SPEC-ADMIN-OPERACAO sprint 9 (9.5) — *"375px íntegro"* | **CORRIGIDO nos três diálogos.** "Cancelar" ao lado do envio, no molde do `announcement-editor`. ⚠️ **A RAIZ CONTINUA ABERTA**: o "X" do `DialogContent` segue `absolute` dentro do contêiner de rolagem (`packages/ui/dialog.tsx`), e isso vale para todo diálogo longo do monorepo. Mexer no primitivo é decisão de outro escopo — aqui o "Cancelar" fecha o buraco sem tocar nele | **corrigido** — a raiz no primitivo do `Dialog` segue aberta | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: precisa de aprovação do dono |
| B157 | 2026-08-13 | 🔵 | admin/financeiro · classe redundante | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | `max-h-[90dvh] overflow-y-auto` repetido no call-site (`lancamento-dialog.tsx:144`, `repasse-dialog.tsx:101`) quando as duas classes **já estão** na base do `DialogContent` (`packages/ui/dialog.tsx:42`). O `cn` deduplica e o resultado é idêntico; o custo é a próxima pessoa achar que a tela precisou sobrepor o primitivo e não mexer nele por medo | Remover as duas classes do call-site | **aberto** |
| B158 | 2026-08-13 | 🔵 | admin/financeiro · densidade de 12px | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · `theme.css` §tipografia | 13 usos de `text-xs` em 5 arquivos — a maior concentração do painel. Numa linha de lançamento chegam a **três** linhas de 12px empilhadas (descrição · "pago em… / consumido em… / fornecedor" · "Estornado: motivo"), mais a nota de cada indicador, em 375px, para três sócios que abrem isso no celular. Além disso `text-xs` é a escala **padrão do Tailwind**, não token do projeto: a escala nomeada do `theme.css` desce até `--text-overline` (0,75rem) e o docblock dela é explícito sobre não escolher tamanho fora dela. É convenção herdada do painel inteiro, não invenção deste sprint — por isso 🔵, e por isso vale como dívida do design system | Ou nomear um token para o apoio de 12px, ou subir as linhas de apoio para `text-small` no mobile (o `page-header.tsx` já faz `text-xs … sm:text-small` e explica o critério) | **aberto** |
| B159 | 2026-08-13 | 🔵 | packages/ui · selo `warning` sem forma | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · D68 | Fundo do selo "modo de teste" × card: **1,17:1** no claro e **1,37:1** no escuro (medido com o `contrast_check.py`, resolvendo o `color-mix` canal a canal). O TEXTO passa AA com folga (5,06:1 e 7,25:1), então **não é falha WCAG** — é o mesmo sintoma que o B53 corrigiu no selo neutro: pílula que não se distingue do fundo lê como texto solto e perde a função de saltar. Morde mais que o normal aqui porque a D68 pôs esse selo como a defesa contra *"receita de teste exibida sem aviso"* | Subir a proporção do `color-mix` da variante `warning` em `packages/ui/src/badge.tsx`, no molde do que o B53 fez com a `neutral` (que foi de 1,03 para 1,19/1,28 contra a zebra) | **aberto** — fora do território do sprint 9 |
| B160 | 2026-08-13 | 🔵 | admin/financeiro · navegação de mês | SPEC-ADMIN-OPERACAO sprint 9 (9.4) | O link do mês seguinte é sempre renderizado (`painel-financeiro.tsx:55`): dá para chegar a dezembro de 2027 clicando, e a tela mostra um mês vazio sem dizer que ele está no futuro — empurra para o estado vazio genérico ("Nenhum lançamento neste mês") uma informação que ele não carrega | Travar o "próximo" no mês corrente (`currentPeriodSaoPaulo()`), renderizando-o desabilitado ou ausente | **aberto** |
| B161 | 2026-08-13 | 🔴 | admin/financeiro · foco no envio | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · WCAG 2.4.3 · Épico 25 | **O foco caía no `<body>` ao enviar, nos três diálogos.** `<Button type="submit" disabled={isPending ou validade}>` nos rodapés de `lancamento-dialog.tsx`, `repasse-dialog.tsx` e `lista-de-lancamentos.tsx`. `disabled` num botão **que está com o foco** tira o elemento da árvore de acessibilidade e o navegador joga o foco no `<body>`: a pessoa aperta Enter em "Lançar", perde o lugar, o "Lançando…" nunca é lido, e ao terminar precisa tabular a página inteira para voltar. É **regressão**, não descuido: o defeito foi fechado no Épico 25 e está documentado em `packages/ui/src/button.tsx` (que cita *"diálogos do financeiro"* entre os afetados) e em `announcement-actions.tsx:48-52`; os quinze outros envios do painel usam `loading={isPending}` e estes três eram os únicos com `disabled` | **CORRIGIDO no gate.** `loading={isPending}` + `disabled` só para a validade, mais `if (isPending) return;` no `onSubmit` — que assume o único papel que o `disabled` tinha aqui (barrar reentrância) sem levar o foco junto. Comportamento observável inalterado; coberto por `apps/admin/test/financeiro-gate-a11y.test.tsx` | **corrigido** |
| B162 | 2026-08-13 | 🟡 | admin/financeiro · campo obrigatório | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · WCAG 3.3.2 | **Campo obrigatório não era anunciado como obrigatório.** "Valor" (lançamento), "Sócio" e "Valor repassado" (repasse) e "Por que está estornando?" (estorno) não tinham `required`, `aria-required` nem `*`. O único sinal era o botão de envio ficar inerte — e o `suspension-dialog.tsx:243-250` já registrou por escrito, no mesmo painel, que *"controle desabilitado não é a mesma informação que campo obrigatório"*. O `<Label required>` existe desde o Épico 25 e é usado em seis lugares do admin; estes quatro campos eram a exceção | **CORRIGIDO no gate.** `<Label required>` (o `*`, `aria-hidden`, para quem enxerga) + `required` no campo (o `aria-required`, para quem não enxerga). Verificado em jsdom. ⚠️ Os três `<input type="date">` **não** ganharam `required` — eles nascem preenchidos, e o caminho de campo de data limpo é o **B142**, que já tem fix próprio | **corrigido** |
| B163 | 2026-08-13 | 🟡 | admin/financeiro · anel de foco | SPEC-ADMIN-OPERACAO sprint 9 (9.4) · WCAG 2.4.7 | **Os links de mês eram os únicos controles da tela sem o anel de foco do projeto.** `painel-financeiro.tsx:189` tinha `hover:underline` sem `focus-visible:` equivalente e sem `focus-visible:ring-ring` — sobrava o contorno padrão do navegador, que não é controlado por token nenhum, enquanto o `--ring` foi calibrado exatamente para isso (3,79:1 no claro e 4,01:1 no escuro, ver o docblock do `theme.css`). São a navegação principal da tela, e o padrão está em 20 outros lugares do painel | **CORRIGIDO no gate.** `rounded-sm focus-visible:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring`. Invisível em repouso | **corrigido** |
| B164 | 2026-08-13 | 🟡 | admin/financeiro · envio desabilitado | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · `padroes-ui` | **CORRIGIDO nos três diálogos.** O envio deixou de nascer `disabled`: sempre responde, valida no envio, e o erro aparece POR CAMPO com `aria-invalid` + `aria-describedby`. As duas sondas que documentavam o antipadrão viraram travas do contrário, com nome novo | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: muda comportamento, precisa do dono |
| B165 | 2026-08-13 | 🟡 | admin/financeiro · foco no erro | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **CORRIGIDO junto com o B164.** `focarPrimeiroErro` no molde do `announcement-editor`: o foco vai ao primeiro campo inválido, ou ao `Alert` quando o erro é do servidor. Isso exigiu que o `Alert` de `packages/ui` aceitasse `ref` — em React 19 é prop normal, e o docblock lá explica por que ela existe | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: muda comportamento, precisa do dono |
| B166 | 2026-08-13 | 🟡 | admin/financeiro · `disabled` nos campos | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **CORRIGIDO nos oito campos e no `Select`.** `aria-busy={isPending}` no lugar de `disabled={isPending}`, e a receita `GATILHO_PENDENTE` saiu de dentro do `announcement-editor` para `_components/pendente.tsx`, exportada em vez de duplicada — a duplicata era metade do achado | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203). ⚠️ Ressalva preservada do status anterior: precisa do dono |
| B167 | 2026-08-13 | 🟡 | admin/financeiro · nome do botão na lista | SPEC-ADMIN-OPERACAO sprint 9 (9.3, 9.5) · WCAG 2.4.6 | **CORRIGIDO.** `aria-label={`Estornar: ${categoria}, ${valor}, ${data}`}` no gatilho. A sonda virou trava e exige mais que a existência do rótulo: os nomes de duas linhas têm de ser DIFERENTES entre si, que é o ponto inteiro do achado | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B168 | 2026-08-13 | 🔵 | admin/financeiro · rótulo do `Select` | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **CORRIGIDO.** `<Label htmlFor={catId}>` e `aria-labelledby` removido do `SelectTrigger`, como o `suspension-dialog.tsx` faz | **corrigido** | **corrigido** |
| B169 | 2026-08-13 | 🔵 | admin/financeiro · anúncio do carregamento | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | `loading.tsx:20-23`: `aria-busy` num `<div>` que não é live region (não faz nada sozinho) e um `role="status"` que **já nasce com o texto dentro** — região viva anuncia MUDANÇA de conteúdo, e conteúdo presente na montagem costuma passar em silêncio. A página é `force-dynamic`, então este estado aparece a **cada** navegação de mês, que é o gesto principal da tela | **CORRIGIDO.** `aria-live="polite"` explícito ao lado do `role="status"`, para o leitor de tela tratar a região como viva desde a inserção | **corrigido** |
| B170 | 2026-08-13 | 🔵 | admin/financeiro · landmarks e cabeçalho | SPEC-ADMIN-OPERACAO sprint 9 (9.5) | A ordem de cabeçalhos está correta e sem salto (`h1` do `PageHeader` → `h2` nos três indicadores → `h2` nos dois relatórios → `h3` "Por categoria" → `h2` nas duas listas). O que falta é o nome de região: o Início envolve a faixa de métricas em `<section aria-label="Indicadores de …">` e aqui as quatro regiões da página não têm nome. Junto disso, o indicador vira `<h2>` de **12px** (`CardTitle as="h2" className="text-overline"`) enquanto o `KpiCard` do Início usa `<span>` — duas gramáticas para a mesma faixa (a parte visual é o **B150**) | `<section aria-labelledby>` nas quatro regiões; e a semântica do rótulo do indicador resolve junto com o B150, ao adotar o `KpiCard` | **aberto** |
| B171 | 2026-08-13 | 🔵 | packages/core · teste de webhook | commit `bc087b8` (B116/B117) | **Uma linha duplicada em `stripe-payment.test.ts:306` quebrava o `check-types` do monorepo inteiro** (`TS1117: An object literal cannot have multiple properties with the same name`). Veio do próprio conserto do B116/B117: o script que acrescentou `created: CRIADO_EM_S` aos fixtures escreveu duas vezes no mesmo objeto. Os testes passavam — o Vitest transpila sem checar tipo —, então nada ficou vermelho na suíte; só o `tsc --noEmit`, que **não foi rodado antes daquele commit**. ⚠️ O achado real é o processo: sem CI, `check-types` é passo manual, e a suíte verde deu a sensação de cobertura que ela não tem | **CORRIGIDO.** Linha duplicada removida. A regra que fica: edição em massa por script pede `check-types` além de `test`, porque as duas ferramentas leem coisas diferentes do mesmo arquivo | **corrigido** |

## Linhas do `evaluator` do sprint 9 (2026-08-14)

Escritas pelo `evaluator` ao rodar os acceptance criteria das cinco features do
sprint 9 contra a árvore de `df0b9b1`. Faixa **B180+** por acordo de sessão: o
`B171` era o maior número, e outra auditoria em curso podia estar ocupando
`B172`–`B179`. **E estava**: a rerodada do `verificar-seguranca:piso` publicou
B172–B175 enquanto esta avaliação corria, e o **B180 colidiu com o B172** — o
mesmo defeito do Stripe, achado por dois caminhos independentes na mesma noite.
O ID que vale é o **B172**; o B180 virou ponteiro.

**Nenhuma correção foi aplicada** — o `evaluator` não conserta (regra do papel,
`.claude/agents/evaluator.md`). As três sondas usadas para provar os achados
foram apagadas depois de rodar; a árvore ficou como estava.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| ~~B180~~ → **B172** | 2026-08-14 | 🔴 | admin/stripe-admin · classificação de erro | SPEC-ADMIN-OPERACAO sprint 9 (9.2) — critério *"Chave sem permissão de ler fatura falha NOMEANDO a permissão que falta"* | **MESMO DEFEITO, ACHADO DUAS VEZES NA MESMA NOITE, POR DOIS CAMINHOS INDEPENDENTES.** O `evaluator` abriu como B180 ao rodar o critério 4 da 9.2; a rerodada do `verificar-seguranca:piso` abriu como **B172** ao auditar a superfície nova do `df0b9b1`. A regra do arquivo é não duplicar número — **o ID que vale é o B172**, que veio primeiro na numeração; esta linha fica como ponteiro para a busca não perder o rastro. O que o `evaluator` acrescenta ao B172, e que vale guardar: (a) foi provado por EXECUÇÃO com o erro fabricado pela fábrica real do SDK (`StripeError.generate`, `stripe@22.3.1/cjs/Error.js:6-27`), que devolve `{type:"StripePermissionError", rawType:"invalid_request_error", statusCode:403}` → `kind` sai `invalid` → a mensagem que chega à tela é `"Falha ao ler a lista de faturas pagas no Stripe."`, sem `invoices.read`; (b) o teste que dizia cobrir o critério (`financeiro-acoes.test.ts:722`) dubla o módulo `stripe-admin` inteiro e **fabrica à mão** um erro já com `kind:"auth"` e com o texto `invoices.read` dentro — ele afirma que uma string que ele mesmo escreveu chega intacta, e nunca exercita a classificação; (c) o 401 (`authentication_error`, chave inválida) alcança o ramo e passa, o que explica por que ninguém percebeu | Ver **B172** | **ponteiro** — o achado vive no B172 |
| B181 | 2026-08-14 | 🟡 | admin/financeiro · cobertura da ligação da 9.2 | SPEC-ADMIN-OPERACAO sprint 9 (9.2) | **CORRIGIDO.** Bloco novo em `financeiro-aba.test.tsx` que exige o botão da importação na tela montada. Validado pela mesma mutação que revelou o buraco — comentar `<ImportarReceitaButton />` agora deixa dois testes vermelhos. A lição fica escrita no arquivo: testar as duas pontas de um fio não prova que o fio existe, e foi assim que a ausência original passou por todos os gates | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B182 | 2026-08-14 | 🟡 | admin/financeiro · teste de reprodução vencido | SPEC-ADMIN-OPERACAO sprint 9 (9.4) · regra do B124 | **CORRIGIDO.** A sonda foi substituída por trava que ancora no HEADING "Por categoria" e lê os `<dd>` do quadro, em vez de um prefixo de texto que o próprio conserto moveu. Exige sinal em TODA linha e que os dois sinais sejam diferentes. Validada por mutação: apagar o `+`/`−` fica vermelho — o que a versão anterior não fazia | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B183 | 2026-08-14 | 🔵 | docs · contagem dos 🟡 abertos do sprint 9 | SPEC-ADMIN-OPERACAO sprint 9 · `docs/BUGS.md` | **CORRIGIDO.** A contagem virou "nove" e o **B167** entrou nas duas listas da SPEC. O item (3) já não existia: era resíduo transitório de outra sessão, revertido antes deste conserto | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |

## Linhas da RERODADA do gate `verificar-seguranca:piso` do sprint 9 (2026-08-14)

Escritas pelo `security-auditor` a partir de
`docs/gates/9-verificar-seguranca-rerun.md`, sobre o commit `df0b9b1` — o PR que
ligou a feature 9.2 (importação da receita do Stripe). A rerodada foi **exigida
pelo relatório anterior** (`docs/gates/9-verificar-seguranca.md`, item 2 da
correção do B141): o chamador novo amplia o escopo da chave restrita, põe dado de
faturamento em trânsito e cria um endpoint de escrita que não existia na árvore
auditada.

**O que a rerodada CONFIRMOU em ordem** (e por isso não virou achado): a mensagem
de erro do Stripe que vai inteira para a tela **não vaza** chave, id de cliente,
`requestId`, stack nem caminho de arquivo — testado com o erro fabricado pela
fábrica real do SDK carregando os quatro; o `stripeCustomerId` morre na fronteira
da camada de dados (não grava, não devolve, não entra na trilha); a falta da
permissão `invoices.read` **falha fechada**, sem lançamento parcial; e os dois
tetos novos são coerentes com a régua do painel.

**Dois 🔴** (B172, B173) e **dois 🔵** (B174, B175). Nenhum é explorável sem sessão
de `AdminUser` com 2FA; nenhum expõe dado pessoal, clínico ou credencial. Os dois
🔴 bloqueiam o `done` do sprint.

⚠️ **Convergência com o `evaluator`.** O achado da classificação do erro de
permissão do Stripe foi encontrado pelos DOIS gates na mesma noite, de forma
independente e com a mesma prova (o erro fabricado pela fábrica real do SDK). O
`evaluator` abriu como **B180** e cedeu o número; **o ID canônico é o B172**, e a
linha B180 ficou como ponteiro — nenhum número reciclado, como manda o cabeçalho
deste arquivo. **A severidade que vale é 🔴**: pelo eixo de segurança isolado eu
classifiquei 🟡 (falha fechado, não vaza, não expõe dado), mas ele reprova um
acceptance criterion literal da 9.2, e entre duas leituras da mesma evidência
prevalece a mais grave.

⚠️ Item (3) do **B183** (a linha órfã `B171-PLACEHOLDER-ANCORA`) **já não
existe**: foi um resíduo transitório de uma edição minha neste arquivo, revertido
na mesma sessão, que o `evaluator` capturou enquanto lia a árvore no meio da
escrita. Os itens (1) e (2) do B183 seguem válidos.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B172 | 2026-08-14 | 🔴 | admin/stripe-admin · classificação do erro de permissão | SPEC-ADMIN-OPERACAO sprint 9 (9.2) — critério *"Chave sem permissão de ler fatura falha NOMEANDO a permissão que falta"* · sprint 8 (8.3) · D68 · AGENTS.md (pendências estruturais) · **B80** | **CORRIGIDO.** A checagem de 401/403 subiu para DENTRO do `case "invalid_request_error"` de `classificarErroStripe`, antes do `return "invalid"` que a tornava inalcançável. Agora os dois helpers que nomeiam a permissão (`invoices.read` na leitura de fatura, `subscriptions.write` na suspensão) recebem o `kind: "auth"` que eles esperam. ⚠️ **A trava veio junto, e ela é o assunto**: `apps/admin/test/financeiro-faturas-stripe.test.ts` exercita a classificação de verdade, com o erro na MESMA forma que o SDK publica (os três campos), e o dublê incompleto de `suspensao-acoes.test.ts` — que omitia o `rawType` e por isso passava — foi corrigido. Os dois validados por mutação: sem o conserto, ficam vermelhos | **corrigido** | **fechado** — o corpo desta própria linha já dizia CORRIGIDO e a coluna de status não acompanhou. A checagem de 401/403 está dentro do `case "invalid_request_error"`, antes do `return "invalid"` que a tornava inalcançável. |
| B173 | 2026-08-14 | 🔴 | admin/financeiro · atomicidade da importação | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · D68 · **AGENTS.md invariante 8** | **CORRIGIDO.** `importarReceitaDoStripe` passou a rodar dentro de `prisma.$transaction`, com o `tx` repassado ao `recordAdminAudit` — igual às três irmãs. Trava em `financeiro-acoes.test.ts` (*"trilha que falha DESFAZ a importação"*), validada por mutação: escrevendo pelo cliente de fora, o teste acusa a receita órfã | **corrigido** | **fechado** — idem: o corpo dizia CORRIGIDO e o status ficou para trás, ainda anunciando que bloqueava o `done`. `importarReceitaDoStripe` roda dentro de `prisma.$transaction` com o `tx` repassado ao `recordAdminAudit`, e a trava está em `financeiro-acoes.test.ts`. |
| B174 | 2026-08-14 | 🔵 | contracts/financeiro · ano do período | SPEC-ADMIN-OPERACAO sprint 9 (9.4) · conserto do **B130** | **CORRIGIDO.** Segundo `.refine` no `PeriodoSchema`: `Number(v.slice(0, 4)) >= 2000`. O piso é 2000 e não 2025 de propósito — a régua é *"ano que a linguagem não reescreve"*, não *"ano em que a empresa existe"*. Trava com os três casos (`0050-03`, `0099-12`, `0000-01`) mais a prova de que a aritmética pura continua remapeando, que é por que a validação tem de estar na borda | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B175 | 2026-08-14 | 🔵 | admin/financeiro · travas que faltam | SPEC-ADMIN-OPERACAO sprint 9 (9.2, 9.5) · padrão **B124** | **CORRIGIDO, os três.** (1) O ramo fail-closed do selo ganhou trava com cinco valores que não são `live` (nulo, vazio, `sandbox`, `LIVE`, desconhecido) — os dois testes anteriores cobriam só `test` e `live`, os dois casos em que a versão bugada TAMBÉM acertava. (2) O teto da importação tem teste que prova que ele barra antes de o Stripe ser chamado, o que exigiu trocar o dublê de `rateLimit` por um interruptor. (3) O `falhaAuditoria` da importação é a trava do B173 | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |

## Linhas da RERODADA 2 do gate `verificar-seguranca:piso` do sprint 9 (2026-08-14)

Escritas pelo `security-auditor` a partir de
`docs/gates/9-verificar-seguranca-rerun-2.md`, sobre o commit `bd4bcb8` — o PR
que fechou os dois 🔴 da rerodada anterior **e** ligou a **D69** (receita de
contrato fechado fora do Stripe, lançável à mão em `CONTRATO_DIRETO`). A
rerodada existe por causa da D69: ela abre um caminho de ESCRITA DE RECEITA que
não existia na árvore auditada.

**Veredito: 🟢 APROVA — zero 🔴, zero 🟡, três 🔵.**

**Os quatro achados da rerodada anterior estão FECHADOS e RETESTADOS**: B172
(a checagem de 401/403 entrou dentro do `case "invalid_request_error"`, e a
classe está coberta para tudo que o Stripe consegue produzir — ver abaixo),
B173 (`importarReceitaDoStripe` roda em `prisma.$transaction` com o `tx`
repassado ao `recordAdminAudit`, que o aceita como 2º parâmetro por desenho),
B174 e B175. Suítes verdes: 848 testes do admin, 382 do contracts.

**Sobre a exaustividade do conserto do B172**, que o dono pediu para confirmar:
o SDK (`generateV1Error`) despacha **só pelo `statusCode`** — 403 é sempre
`StripePermissionError` e 401 sempre `StripeAuthenticationError`, e o
`statusCode` é a chave do despacho, então "403 sem `statusCode`" é impossível
por construção. Matriz executada contra a função real: a forma canônica e três
variantes degradadas do 403 **nomeiam** `invoices.read`, o 401 idem nas três
formas, e a contraprova segura (404/400/429/500/rede não ganham o texto).
Sobraram quatro combinações que ainda escapam — elas viram o **B210 🔵**, e
**não reabrem o B172**: exigem um 403 cujo corpo traga `code` ou outro `type`, o
que a API v1 não produz para recusa de permissão.

**O que a rerodada CONFIRMOU por execução** (e por isso não virou achado): os
dois payloads-alvo são recusados fora da tela (`RECEITA+ASSINATURA` e
`CUSTO+CONTRATO_DIRETO`), junto com enum hostil, `__proto__`, casing e arrays;
mass-assignment de `source`/`externalRef`/`stripeMode`/`createdByAdminId` é
fechado em DUAS camadas independentes (o Zod descarta, e a action enumera os
campos à mão), então **receita digitada não se disfarça de receita importada**;
`CATEGORIA_DE_RECEITA_MANUAL` é exaustivo e falha FECHADO no que não conhece
(categoria futura sem entrada no mapa nasce recusada para receita, não
liberada); a migration de enum **não mexe em GRANT nenhum** — `zyma_app`
continua sem acesso nenhum a `CompanyLedgerEntry` e `PartnerPayout`, provado no
catálogo real em leitura (`has_table_privilege` + `relacl`); e o `ref` novo do
`packages/ui/src/alert.tsx` é aditivo, sem capacidade nova em runtime e sem
consumidor fora do admin que o use.

⚠️ **A árvore estava sendo MUTADA durante esta auditoria.** Uma leitura de
`lancamento-dialog.tsx` pelo sistema de arquivos trouxe
`kind: "CUSTO", // MUTACAO M5` — que **não existe no commit auditado**
(`git status` limpo, `git show bd4bcb8:` mostra `kind: eReceita ? "RECEITA" :
"CUSTO"`, e `grep MUTACAO` não acha nada em código-fonte). Era o `qa-tester`
rodando campanha de mutação na mesma árvore. Foi descartado e o resto da
auditoria correu contra o blob do commit — mas o simétrico é o risco de
verdade, e vira o **B212**.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B210 | 2026-08-14 | 🔵 | admin/stripe-admin · ordem da classificação | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · sprint 8 (8.3) · resíduo do **B172** | A checagem `statusCode === 401/403 → "auth"` continua **subordinada** aos dois `return` por `e.code` (`resource_already_exists`, `resource_missing`) e aos ramos `api_error`/`idempotency_error`/`rate_limit` do `switch` — todos decidem ANTES dela. Matriz executada: um 403 com `code=resource_missing`, `code=resource_already_exists`, `rawType=api_error` ou `rawType=idempotency_error` volta a sair genérico; nos ramos `api_error`/`rate_limit` ainda queima o backoff de leitura (3 tentativas com jitter) antes de falhar. **Não reabre o B172** — provado pelo SDK que a API v1 não produz essas combinações num 403 (`generateV1Error` despacha só por `statusCode`; a recusa de chave restrita vem como `type: invalid_request_error` sem `code`). É a MESMA FORMA de armadilha que o B172 era: checagem correta morando abaixo de um `return` anterior, que é o padrão B42/B124 desta base | Hoistar `if (e.statusCode === 401 \|\| e.statusCode === 403) return "auth";` para ANTES dos dois `if (e.code === …)` e do `switch`. Uma linha movida, nenhuma semântica nova: nenhum 401/403 legítimo deve ser classificado por outro eixo. Trava: estender a matriz de `financeiro-faturas-stripe.test.ts` com as quatro combinações | **aberto** |
| B211 | 2026-08-14 | 🔵 | admin/financeiro · docblock contradiz a decisão | **D69** · SPEC-ADMIN-OPERACAO sprint 9 (9.5) · AGENTS.md regra 1 (divergência doc↔código se REPORTA) | O docblock de `apps/admin/lib/actions/finance.ts:51-59` continua afirmando *"Não lança RECEITA. Ela vem das faturas pagas do Stripe (9.2)… deixar um humano digitar receita abriria a porta para o relatório divergir do que o Stripe cobrou"* — e o próprio arquivo passou a lançar receita em 14/08 pela D69 (`CONTRATO_DIRETO`). O cabeçalho também segue dizendo "As três escritas", com quatro actions no arquivo. É o texto que um agente lê antes de mexer aqui, e ele instrui a FECHAR uma porta que o dono abriu de propósito — o caminho mais provável para a D69 ser desfeita por alguém "consertando" | Reescrever o parágrafo para o que a D69 decidiu: lança receita **de `CONTRATO_DIRETO`**, e `ASSINATURA` é que continua fechada, com o motivo (aquele número existe para BATER com a fatura). O docblock de `CATEGORIA_DE_RECEITA_MANUAL` em `packages/contracts/src/company-ledger.ts` já está certo e serve de fonte | **aberto** |
| B212 | 2026-08-14 | 🔵 | processo dos gates · isolamento de árvore | AGENTS.md regra 2 (gate sem relatório confiável bloqueia o fechamento) | Campanha de mutação rodando no **checkout compartilhado** enquanto outros gates leem a mesma árvore. Nesta sessão o `security-auditor` leu `lancamento-dialog.tsx` no meio de uma janela em que o `qa-tester` tinha injetado `kind: "CUSTO", // MUTACAO M5` — código que não está no commit auditado. Foi detectado (`git status` limpo + `git show` do blob) e descartado, e virou achado falso evitado. **O risco real é o simétrico**: uma mutação que MASCARE um defeito durante a leitura de outro gate produz relatório verde sobre código vermelho, e nada no processo detecta — o gate afirmaria uma garantia que não existe, que é exatamente o que o B172 ensinou a temer (*"dublê incompleto é pior que dublê ausente, porque ele tranquiliza"*) | Campanha de mutação roda em `git worktree` isolado, nunca no checkout compartilhado. Enquanto isso não for regra, todo gate que audita código deve ler pelo blob do commit (`git show <sha>:<path>`) e não pelo working tree, e registrar o `git status` no relatório. Precedente: o item (3) do B183, que foi o mesmo fenômeno em `docs/BUGS.md` | **aberto** — decisão de processo, não de código |

## Linhas da RERODADA do gate `testar-sistema:features` do sprint 9 (2026-08-14)

Escritas pelo `qa-tester` a partir de
`docs/gates/9-testar-sistema-features-rerun.md`, sobre o commit `bd4bcb8` — o PR
que fechou o B141 (a feature 9.2 sem chamador, que reprovou a rodada anterior) e
que ligou a **D69**. Faixa **B190–B195**, reservada pelo prompt; o maior ID no
momento da reserva era o B183, e a `RERODADA 2` do `verificar-seguranca:piso`
ocupou B200–B212 em paralelo, sem colisão.

**Veredito do gate: 🟡 passa com ressalvas.** As cinco features passam — a 9.2
saiu de 🔴 para 🟢, e a prova definitiva não veio da suíte e sim do BANCO: o
livro-caixa de dev tem **4 linhas reais** vindas do Stripe (`source=STRIPE`,
`stripeMode=test`, `externalRef=in_…`, autor preenchido) e uma linha de trilha
`finance.revenue_imported`. O caminho inteiro rodou de verdade.

**Nenhuma correção foi aplicada, e nenhum teste novo foi escrito** — ver o B213
abaixo: a working tree estava sendo reescrita por outra sessão enquanto este
gate rodava, e trava escrita contra componente em reescrita nasce vácuo, que é
exatamente a classe de defeito que este gate existe para caçar (B182).

**Os seis achados são de MALHA, não de comportamento.** Nenhum deles quebra o
produto hoje; todos descrevem uma regressão que voltaria **sem nada acender**.
Cinco vêm de mutação executada, um de leitura. As três travas que os gates
anteriores fecharam foram **revalidadas por mutação e acendem**: tirar
`<ImportarReceitaButton />` de `acoes.tsx` (2 vermelhos, B181), desfazer o
conserto do B172 em `classificarErroStripe` (3 vermelhos, incluindo o colateral
do sprint 8), e apagar o `+`/`−` das linhas de `porCategoria` (1 vermelho, B182).

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B190 | 2026-08-14 | 🟡 | admin/financeiro · solda da 9.2 com a página | SPEC-ADMIN-OPERACAO sprint 9 (9.2) · resíduo do **B141** · irmão do **B181** | **A trava do B181 cobre UM elo de TRÊS, e não o de cima.** O fio da 9.2 é `page.tsx → FinanceiroAcoes → ImportarReceitaButton → importarReceitaAction`. O B181 fechou o elo do meio (`acoes.tsx` contém o botão) e o teste acende — refiz a mutação do `evaluator` e ela ficou vermelha em 2 testes. Mas **remover `actions={<FinanceiroAcoes />}` de `page.tsx:73` deixa os 848 testes do `apps/admin` VERDES**: com essa única linha fora, os TRÊS botões da aba somem da tela (lançar, repassar e buscar receita), o painel volta a mostrar receita zero e nada acende — o modo de falha exato do B141, um elo acima. O `eslint` emite só um **warning** (`no-unused-vars`), que não reprova o `lint` do projeto e desaparece se o import for removido junto com o uso. O componente foi extraído para `acoes.tsx` justamente para dar um alvo renderizável, e o alvo ficou testado sem o chamador dele | Trava que renderize a PÁGINA e exija os três botões. O server component `async` É awaitable em teste: `render(await FinanceiroPage({ searchParams: Promise.resolve({}) }))` com `getPainelFinanceiro` e `requireAdminContext` dublados. **A mutação que precisa ficar vermelha**: remover `actions={<FinanceiroAcoes />}` | **aberto** |
| B191 | 2026-08-14 | 🟡 | admin/financeiro · o clique da importação | SPEC-ADMIN-OPERACAO sprint 9 (9.2) | **CORRIGIDO.** Dois testes que CLICAM no botão: um prova que a action foi chamada, outro que o resultado dela (3 novas, 2 já existentes) chega ao texto da tela — sem o segundo, a frase poderia ser fixa. O dublê passou a REGISTRAR o que recebeu em vez de só responder `ok`: dublê que responde prova que a tela não quebra; dublê que guarda prova que ela chamou. Validado por mutação (substituir a chamada por literal deixa 2 vermelhos) | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B192 | 2026-08-14 | 🟡 | admin/financeiro · seletor de categorias | **D69** · SPEC-ADMIN-OPERACAO sprint 9 (9.5) · classe do **B182** | **CORRIGIDO.** O teste ABRE o seletor e lê as opções renderizadas: exige `CONTRATO_DIRETO` presente, `ASSINATURA` ausente, e os custos todos lá — fechar receita não pode fechar despesa. Validado por mutação (trocar o filtro por `LedgerCategorySchema.options` fica vermelho), o que a versão que afirmava duas constantes não fazia | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B193 | 2026-08-14 | 🟡 | admin/financeiro · natureza derivada da categoria | **D69** · SPEC-ADMIN-OPERACAO sprint 9 (9.5) | **CORRIGIDO.** Dois testes de envio: escolher contrato direto manda `kind: "RECEITA"`, e a contraprova de que categoria de custo manda `CUSTO`. Validado por mutação — fixar `kind: "CUSTO"` fica vermelho | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B194 | 2026-08-14 | 🟡 | admin/financeiro · reset do diálogo de lançar | SPEC-ADMIN-OPERACAO sprint 9 (9.3, 9.5) · **D69** | **CORRIGIDO.** `onOpenChange(false)` passou a resetar categoria e as duas datas. O desfecho caro era o segundo: data do lançamento ANTERIOR parecendo "hoje", num campo preenchido que não desperta desconfiança. Trava que abre, troca para receita, cancela e reabre — validada por mutação | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B195 | 2026-08-14 | 🔵 | admin/financeiro · key do React no quadro por categoria | SPEC-ADMIN-OPERACAO sprint 9 (9.4) · resíduo do conserto do **B131** | **CORRIGIDO.** `key={`${l.kind}:${l.category}`}`, casando com a chave do mapa que o conserto do B131 introduziu | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |

## Linha de PROCESSO da rerodada do `testar-sistema:features` (2026-08-14)

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B213 | 2026-08-14 | 🟡 | processo dos gates · árvore compartilhada | AGENTS.md regra 2 · **B212** (o simétrico, aberto pelo `security-auditor` na mesma noite) | **A working tree foi reescrita POR OUTRA SESSÃO no meio desta rerodada, e a suíte do `apps/admin` passou por uma janela VERMELHA.** ⚠️ A outra sessão commitou duas vezes durante o gate (`f01a208`, `649f3a0`) e **varreu o relatório deste gate para dentro do commit dela, ainda pela metade** (`docs/gates/9-testar-sistema-features-rerun.md` entrou no `649f3a0`, que é um refactor de enum). A campanha de mutação foi **refeita inteira contra `649f3a0`** e os cinco resultados se repetiram — nenhum achado depende da árvore que sumiu —, mas isso custou a rodada dobrada. Enquanto este gate rodava, a rerodada do `conserta-design-ruim` trocou os dois cards empilhados por abas com busca e paginação (`movimentacoes.tsx` e `lista-de-repasses.tsx` novos, `painel-financeiro.tsx`, `lista-de-lancamentos.tsx` e `importar-receita-button.tsx` modificados, e modo `onPageChange` novo no `Pagination` do `packages/ui`). Efeitos concretos: (a) 5 testes de `financeiro-aba.test.tsx` (bloco `repasse`) ficaram vermelhos porque o histórico saiu do `Painel`; (b) uma das mutações deste gate (o `timeZone` do B132) caiu dentro da janela de reescrita e **ficou inconclusiva**; (c) o rótulo do botão da 9.2 virou "Buscar receita", o que **quebra a trava do B181 como ela está escrita** (`name: /buscar receita no stripe/i`); (d) a frase de resultado **perdeu** o *"Origem: Stripe em modo de teste — não é dinheiro real"*, e o critério 3 da 9.2 é literalmente *"a tela DIZ quando o número veio de modo de TESTE"* — o selo continua em cada linha da lista, mas quem acabou de clicar está olhando para a frase. É o **espelho do B212**: lá, mutação de um gate contaminou a LEITURA de outro; aqui, a reescrita de um gate contaminou a EXECUÇÃO de outro. Os dois são o mesmo defeito de processo | Gate que roda suíte ou campanha de mutação trabalha em `git worktree` isolado — a mesma conclusão do B212, pelo lado oposto. Enquanto não for regra: (1) todo relatório de gate registra o `git status` do início E do fim; (2) dois gates não escrevem código na mesma árvore ao mesmo tempo — quem chegar depois espera ou isola; (3) o veredito diz explicitamente contra qual COMMIT vale, e não contra "a árvore". Os itens (c) e (d) precisam da palavra do dono do `conserta-design-ruim`, não deste gate | **aberto** — decisão de processo |

## Rerodada do `conserta-design-ruim` do sprint 9 (2026-08-14)

Encomendada contra `dev` @ `bd4bcb8`; **terminada contra `f01a208`** — a árvore
avançou no meio da rodada (é o **B213**, e a atribuição dele está trocada: a
reescrita das abas **não** foi deste gate; ver `docs/gates/9-conserta-design-ruim-rerun.md` §
"Correção de atribuição"). Cada linha abaixo diz contra qual commit vale.

Diferença de método em relação à rodada de 13/08: **a tela foi aberta e medida**.
Sonda com o CSS compilado do próprio `apps/admin` e as fontes Inter reais do
repositório, servida em `localhost` e medida em 320/360/375/640px. A estimativa
de glifos que o relatório anterior marcou como o seu ponto fraco virou número.

Dos onze consertos encomendados: **8 fechados · 1 fechado por outra mão · 2 pela
metade** — e um dos dois abriu o 🔴 desta rodada. **1 correção aplicada (B202).**

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B200 | 2026-08-14 | 🔴 | admin/financeiro · cabeçalho da página | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **regressão do conserto do B151** | **O `<h1>Financeiro</h1>` é desenhado POR CIMA do botão "Lançar" entre 640px e 668px de largura** — faixa que inclui os 667px do iPhone SE/6/7/8 deitado. Medido em `bd4bcb8` a 640px: h1 em `left 24 → right 178`, botão em `left 100,5 → right 202,9`, mesma faixa vertical (`top 32` nos dois) — **sobreposição de 77,5 × 34,5 px**; a coluna do título cai a 60,5px e a descrição vira 210px de altura. Em `f01a208` o rótulo da 9.2 encolheu e a faixa de ações caiu de 515,5 para 451,0px: a sobreposição virou **13,0 × 34,5 px** e a faixa quebrada, 640–668px. Mecânica: (1) o slot de ações do `PageHeader` é `shrink-0`, então nunca cede largura; (2) `FinanceiroAcoes` vira `sm:flex` **sem `flex-wrap`** com três botões `whitespace-nowrap`, largura mínima inegociável; (3) o `<h1>` é item de flex **sem `min-w-0`**, então `break-words` não age e ele estoura a coluna em vez de quebrar. **Não existia antes**: as ações moravam num `<div>` solto ao lado da navegação de mês, e foi o conserto do B151 que as pôs no `PageHeader` | Quatro tentativas foram medidas na sonda a 640px e **só uma funciona**: `sm:flex-wrap` na faixa → ainda sobrepõe · `sm:contents` → ainda sobrepõe · só tirar `shrink-0` → ainda sobrepõe · **tirar `shrink-0` do slot do `PageHeader` E deixar a faixa quebrar → coluna do título 280,2px, sem sobreposição**. Como isso mexe no `PageHeader` (outras 6 telas usam `actions`), **não foi aplicado**. Alternativa sem tocar no compartilhado: encurtar dois rótulos (B201), o que derruba a faixa para ≈388px | **aberto** — dono designado: `frontend-developer` |
| B201 | 2026-08-14 | 🟡 | admin/financeiro · faixa de ações em 375px | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **B151 (metade 2, não fechada)** | **CORRIGIDO.** O rótulo virou "Repasse". O verbo não se perde: o diálogo que abre se chama "Registrar um repasse" | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B202 | 2026-08-14 | 🟡 | admin/financeiro · relatórios DRE/DFC | SPEC-ADMIN-OPERACAO sprint 9 (9.4) · **regressão do conserto do B152** | **O total do relatório saiu da coluna de dinheiro.** O conserto do B152 trocou `justify-between` por `min-w-0` + `ml-auto text-right` em **quatro** dos cinco lugares; no quinto — a linha "Resultado" de `relatorio-card.tsx:52-64` — ele **removeu o `justify-between` e não pôs o `ml-auto`**. Medido em 375px: borda direita do valor em "Entrou" **334px**, "Saiu" **334px**, **"Resultado" 292px** — 42px à esquerda da coluna. O estado depois do conserto é **pior que antes dele**: o `justify-between` pelo menos alinhava à direita enquanto coubesse, e agora o total — o número que a pessoa veio ver, em `text-h3` — fica colado no rótulo **sempre**, nas duas larguras e nos dois temas. Numa tela cujo trabalho é comparar números entre linhas, é o pior lugar possível para quebrar a coluna | `min-w-0` no `<dt>` e `ml-auto text-right` no `<dd>`, a mesma receita das outras quatro linhas. Verificado na sonda: desalinhamento **42px → 0px**. Só classes; nenhum comportamento muda | **corrigido** (2026-08-14, nesta rodada) |
| B203 | 2026-08-14 | 🟡 | admin/financeiro · esqueleto de carregamento | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **B154 não fecha** | **CORRIGIDO.** Os `min-h-*` viraram `h-*` com os números que a sonda do gate mediu, e o esqueleto passou a desenhar UM card no lugar de dois — desde as abas ele descrevia uma tela que não existe mais | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B204 | 2026-08-14 | 🟡 | admin/financeiro · estado "salvando" dos campos | SPEC-ADMIN-OPERACAO sprint 9 (9.3, 9.5) · **B166 (metade)** | **Os sete campos do formulário ficaram sem sinal visual nenhum de "salvando".** `GATILHO_PENDENTE` (`pendente.tsx:29`) é `aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70` — nasceu para o `SelectTrigger`, que tem um `<span>` dentro. Um `<input>` é elemento **vazio**: não tem `[&>span]` nem `[&>svg]` para atenuar. E a constante sequer está nos `<Input>`; eles levam só `aria-busy={isPending}`, e nem o `Input` nem o `Button` de `packages/ui` têm regra de estilo para `aria-busy`. Saldo do conserto: **quem usa leitor de tela ganhou** (o `aria-busy` é anunciado e o foco parou de cair — era o 🔴, e está certo); **quem enxerga perdeu**, porque o `disabled:opacity-40` anterior era feio (borda a 1,50:1) mas dizia "estou salvando". Agora os sete campos ficam idênticos durante a espera, e o único sinal é o spinner do botão de envio — que no celular está abaixo da dobra num formulário de sete campos | Uma regra `aria-busy` no `Input` de `packages/ui` que atenue **o texto e o cursor, nunca a borda** (`aria-busy:text-muted aria-busy:cursor-progress`), com o mesmo docblock do `pendente.tsx`. **Não aplicado: componente compartilhado + escolha de tratamento visual** | **aberto** |
| B205 | 2026-08-14 | 🟡 | admin · `KpiGrid` de 3 colunas | sprint 5 (`kpi-card.tsx`) · consequência do conserto do **B150** | **A faixa de KPIs vira três colunas de 187px entre 640px e 767px.** Medido a 640px: colunas de **186,7px** e cards de **251,6px de altura** — três torres estreitas de texto. O próprio docblock do componente registra a régua, na variante de 4 colunas: *"1 por linha no celular de propósito: o card tem delta + linha extra e NÃO cabe na variante compacta em ~165px"*. 186,7px é o mesmo problema com 20px a mais, e os cards do Financeiro têm **exatamente** o que a nota descreve — `semComparacao` com ícone e `hint` de duas linhas. Não é defeito criado pelo B150 (reusar o componente compartilhado foi a decisão certa, e o resultado é melhor que o `Indicador` privado): é uma fraqueza do `KPI_GRID[3]` que só apareceu agora porque é nesta tela que os três cards têm nota longa | `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` no `KPI_GRID[3]` de `kpi-card.tsx:177-182`, conferindo as outras telas que o consomem. **Não aplicado: componente compartilhado** | **aberto** |
| B206 | 2026-08-14 | 🟡 | admin/financeiro · rótulos da D69 | **D69** · SPEC-ADMIN-OPERACAO sprint 9 (9.3, 9.5) | **CORRIGIDO.** O verbo acompanha a natureza: "recebido em"/"prestado em" na receita, "pago em"/"consumido em" no custo | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B207 | 2026-08-14 | 🟡 | admin/financeiro · card de movimentações | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **superfície nova de `f01a208`, nunca revisada** | **CORRIGIDO.** `<h2 className="sr-only">Movimentações do mês</h2>` — a `TabsList` já diz visualmente do que se trata, e a ausência era silêncio só para quem navega por headings | **corrigido** | **fechado** — a própria linha já declarava o conserto (a coluna de causa começa com **CORRIGIDO** ou a de fix diz **corrigido**) e só a coluna de status ficou para trás. Conciliado em 14/08/2026, na varredura que fechou 23 linhas nessa condição; amostra de sete conferida contra o código antes da varredura (B153, B166, B167, B174, B194, B201, B203) |
| B208 | 2026-08-14 | 🟡 | admin/financeiro · barra de abas em 375px | SPEC-ADMIN-OPERACAO sprint 9 (9.5) · **superfície nova de `f01a208`, nunca revisada** | **A barra de abas estoura a largura útil do card no celular.** `TabsList` é `inline-flex`, `TabsTrigger` é `whitespace-nowrap`, e os dois selos de contagem são `Badge` (`px-2.5`, `text-xs`, `whitespace-nowrap`). Medido em 375px, card de 343px com `p-6` → **295px úteis**: contagem `3` → 287,3px (sobra +7,7) · contagem `128` → **299,9px (−4,9)** · contagem `1.284` → **311,7px (−16,7)**. A partir de **três dígitos** a barra invade o padding direito do card e deixa de alinhar com a lista abaixo; em **360px** (largura Android mais comum) o card tem 280px úteis e ela estoura **já com um dígito**. Não gera rolagem horizontal na página — o excesso é absorvido pelo padding —, mas a régua da barra e a da lista deixam de coincidir, que é a coisa que abas existem para fazer. E a contagem é `lancamentos.length`, o mês **inteiro**: quatro dígitos é cenário real | `TabsList` com `w-full` e `TabsTrigger` com `flex-1 min-w-0`, ou os selos de contagem só a partir do `sm` | **aberto** |
| B209 | 2026-08-14 | 🔵 | admin/financeiro · acabamento | SPEC-ADMIN-OPERACAO sprint 9 · absorve o **B157** | Quatro acabamentos, nenhum bloqueante. **(1)** `max-h-[90dvh] overflow-y-auto` **ainda duplicado no call-site** (`lancamento-dialog.tsx:232`, `repasse-dialog.tsx:162`): as duas classes já estão na base do `DialogContent` (`packages/ui/dialog.tsx:42`), o `cn` deduplica e o resultado é byte a byte o mesmo — era o B157, que nunca entrou na lista aprovada; o custo é a próxima pessoa achar que a tela precisou sobrepor o primitivo. **(2)** `sm:col-auto` é **classe morta** (`acoes.tsx:35`): do `sm` para cima o pai vira `flex`, e propriedade de grid não se aplica a item de flex. **(3)** **Indentação quebrada** em `lista-de-lancamentos.tsx`: a linha `l.source === "MANUAL" && (` está na coluna 0 no meio de um bloco indentado a 8 — resíduo visível de edição apressada. **(4)** Três textos: "Lançar" é verbo sem objeto numa faixa com "Registrar repasse" e "Buscar receita" · o `placeholder` do Motivo em receita diz *"…pago em boleto"*, quando quem pagou foi o cliente · e `dataSchema("Data do pagamento (caixa)")` (`company-ledger.ts:105-106`) devolve mensagem que **nomeia um campo que a tela não mostra** quando a categoria é receita — hoje quase inalcançável, porque a validação do cliente pega data vazia antes, mas o docblock daquele arquivo declara que toda mensagem dele **é texto de interface** | (1) remover as duas classes do call-site · (2) remover `sm:col-auto` · (3) reindentar · (4) "Novo lançamento"; "recebido em boleto"; mensagem de data neutra ou parametrizada pela natureza | **aberto** |

**Contraste dos elementos novos — medido no DOM renderizado, nos dois temas,
tudo passa:** erro por campo (`text-xs text-danger` × `--surface`) **6,46:1** /
**10,07:1** · "Entra como RECEITA/CUSTO" (`text-xs text-muted`) **5,63:1** /
**7,52:1** · `*` do `<Label required>` **6,46:1** / **10,07:1** · `hint` do
`KpiCard` (`text-small text-muted`) **5,63:1** / **7,52:1**. Mínimo AA 4,5:1.
Nenhuma cor crua nos arquivos novos e alterados.

**Fechados de verdade pela rodada anterior, e revalidados aqui:** B150 (o 🔴 — o
`Indicador` privado sumiu e o painel voltou a ter um vocabulário só), B153 (8 de
8 alvos ≥44px hoje; o `ImportarReceitaButton` foi o último, e fechou em
`f01a208`), B156, B164, B165, B167, B168, B169.

## Linhas do gate `verificar-seguranca:piso` do sprint 12 (2026-08-14)

Escritas pelo `security-auditor` a partir de
`docs/gates/12-verificar-seguranca.md`, sobre o commit `3d1e41c` — os custos
variáveis configuráveis (duas tabelas novas, uma action de escrita, uma tela, e
a troca da variável de ambiente pela regra do banco em três telas).

**Veredito: 🔴 REPROVA — um 🔴, dois 🟡, quatro 🔵.**

**Numeração**: começa em **B240** por pedido do dono — outros agentes estão
usando as faixas intermediárias (B214–B239) nesta mesma noite.

**O que a auditoria CONFIRMOU por execução** (e por isso não virou achado): o
`REVOKE ALL` da migration funcionou e o `zyma_app` está **sem acesso nenhum** às
duas tabelas, provado no catálogo real (`relacl` só com o owner,
`has_table_privilege` false nos quatro verbos, `check-app-write-grants.mts`
verde 11/11) — **a primeira vez neste projeto que a armadilha do
`ALTER DEFAULT PRIVILEGES` foi fechada na mesma migration que criou a tabela**,
sem precisar de migration corretiva depois; o índice único `(key, validFrom)`
existe no banco de dev e o `P2002` vira 409 de negócio sem vazar nada do Prisma
(inclusive o caso do segundo índice único da transação, que é inalcançável
porque faixas validadas são partição estrita); as 62 entradas hostis contra o
`FaixasSchema` (buraco, sobreposição, última fechada, `minQty` negativo/zero,
preço zero/negativo/absurdo/NaN/Infinity, 10.000 faixas em 7 ms, `key`
inventada, `2026-13`, `0050-03`, `__proto__`) são **todas recusadas com a
mensagem de negócio certa**; mass-assignment fechado — `createdByAdminId` vem da
sessão e o Zod descarta `id`/`createdAt`, logo **o autor de uma regra não é
forjável**; os dois tetos são os mesmos do resto do Financeiro, com namespace
próprio e rodando antes do parse (B143 mantido); a trilha de escrita é atômica
com a mutação (`recordAdminAudit(…, tx)` dentro da `$transaction`), provado no
banco — as duas regras de dev têm `finance.cost_rule_set` correspondente; sem
`$queryRaw`, sem `dangerouslySetInnerHTML`, sem dependência nova, sem secret
novo, sem PHI e sem `tenantId`.

⚠️ **A árvore estava sendo MUTADA durante esta auditoria — TERCEIRA ocorrência
da classe do B212/B213**, agora caminhando pelos arquivos deste sprint
(`M lib/actions/costs.ts` com `Math.max(consultasDeIa,1)` removido; minutos
depois, `M .../custos/_components/editor-de-faixas.tsx`). Nenhuma citação do
relatório vem do working tree — os oito arquivos do escopo foram conferidos
contra o blob do commit. **E as suítes não são usadas como prova ali**: elas
correram verdes (872 admin / 410 contracts) mas dentro da janela da campanha, e
suíte verde sobre árvore mutada não prova nada. Não abre linha nova: B212 e B213
já estão abertos com a correção certa (`git worktree` isolado) — o que muda é
que agora é recorrência, e recorrência vira sistema.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B240 | 2026-08-14 | 🔴 | admin/financeiro/custos · trilha de leitura | **AGENTS.md invariante 8** ("sem `recordAdminAudit`, sem dado" — e o preâmbulo diz que quebrar qualquer invariante é 🔴) · `docs/specs/SEGURANCA-ADMIN.md` sprint 3 ("TODA leitura de `business-data-access.ts` chama `recordAdminAudit` ANTES de devolver o dado") · docblock do próprio módulo (`business-data-access.ts:84-87`) | Abrir `/financeiro/custos` grava **zero** linhas em `AdminAuditLog`. `getPainelDeCustos` chama três leituras (`readRegrasDeCusto`, `consumoDeIaNoPeriodo`, `gastoDeIaNoPeriodo`) e nenhuma audita; a action não audita; a página não audita; o layout não audita. O sprint acrescentou `finance.cost_rule_set` (**escrita**, e ela está correta e atômica) e **nenhuma ação de leitura** — enquanto o enum `AdminAuditAction` tem uma para cada outra tela (`organizations.listed`, `client.viewed`, `plans.viewed`, `dashboard.viewed`, `coupons.viewed`, `finance.viewed`…). É a **única tela do admin que devolve dado de negócio sem rastro**. Peso real: a tela mostra a margem da empresa e o custo por consulta que alimenta o rateio entre sócios, e o `SEGURANCA-ADMIN.md` registra que a trilha é *"a única mitigação que existe hoje contra 'agir no escuro'"* porque **não há papéis no painel** (B3, diferido) — tirar a trilha aqui tira a única mitigação exatamente onde o dado é margem. ⚠️ **A SPEC do sprint 12 não pediu trilha de leitura** (pediu "trilha de quem mudou e quando", que existe): o 🔴 vem da constituição, não da SPEC | Acrescentar `"finance.costs_viewed"` ao `AdminAuditAction` (`admin-audit.ts`) e ao `CLASSE_DA_ACAO` como `"global"` (`timeline-acoes.ts`), e um `await recordAdminAudit({ adminUserId: ctx.adminUserId, action: "finance.costs_viewed", metadata: { periodo } })` no começo de `getPainelDeCustos`, **antes** do `Promise.all` e fail-closed como as irmãs. Três linhas. Efeito colateral bom: o teto `ADMIN_COUPON_LIST_LIMIT` da leitura recupera o motivo que o docblock de `finance.ts:314-324` dá para ele ("cada abertura grava numa tabela append-only"), que hoje não se aplica. **Alternativa legítima**: decisão `D*` registrada com data e dono declarando a tela de custos exceção à invariante 8, com o porquê | **fechado em `89e7e7a`** — `readRegrasDeCusto` chama `recordAdminAudit({ action: "finance.costs_viewed" })` fail-closed antes de devolver o dado (`business-data-access.ts:3401-3404`), e a ação nova entrou no `AdminAuditAction` e no `CLASSE_DA_ACAO`. A tela deixou de ser a única do painel sem rastro de leitura, e o teto de leitura recuperou o motivo original |
| B241 | 2026-08-14 | 🟡 | admin/financeiro/custos · validação de borda | SPEC-ADMIN-OPERACAO sprint 12 · **reintrodução da classe do B174** · padrão B42/B124/B172 | `getPainelDeCustos` (`costs.ts:166-179`) recebe `periodo` e chama `intervaloDoPeriodo(periodo)` **sem `PeriodoSchema.safeParse`**. A action irmã honra a lição do B174 (`finance.ts:330`, duas linhas) e o comentário do próprio `PeriodoSchema` diz *"é por isso que a validação tem de morar na borda"*. A tela valida antes de chamar, mas o arquivo é `"use server"`: toda exportada é endpoint HTTP e o `: string` é apagado na compilação. Executado: `"0050-03"` → janela **1950**-03-01→1950-04-01; `"0000-01"` → 1900; `"2026-13"` → 2027; `"2026-99"` → 2034; `"abc"`/`""` → `RangeError` → 500; `123`/`null` → `TypeError` → 500. **Impacto pequeno e medido**: sem escrita, sem vazamento, sem travessia de tenant — `gastoDeIaNoPeriodo` varre janela vazia (0), `consumoDeIaNoPeriodo` compara string literal (0), `regraVigenteEm` cai no fallback da env; o desfecho é painel plausível e errado, ou 500. É 🟡 pela CLASSE reaberta, não pelo estrago | Copiar as duas linhas de `finance.ts:330-334` para o começo do `try` (ou antes dele, junto do teto): `const parsed = PeriodoSchema.safeParse(periodo); if (!parsed.success) return { ok: false, code: "validation", error: "Período inválido — use AAAA-MM." };` e usar `parsed.data` daí para baixo. Trava: um teste que chame a action com `"0050-03"` e exija `code: "validation"` — o mesmo formato da trava do B174 | **fechado** — conferido na rerodada do gate (docs/gates/12-verificar-seguranca-rerun.md §1): `costs.ts:283-287` faz `PeriodoSchema.safeParse(rawPeriodo)` antes de `intervaloDoPeriodo`, com o comentário que explica a classe. Esta linha contradizia o próprio relatório que a mediu |
| B242 | 2026-08-14 | 🟡 | contracts/company-cost · admin/custos (tela) | SPEC-ADMIN-OPERACAO sprint 12 (`restricoes_inegociaveis` e a razão do modelo versionado) · contradiz 4 docblocks do próprio sprint | **O passado SE REESCREVE — por INSERT retroativo.** As duas pernas que o dono nomeou (ausência de `UPDATE`/`DELETE` no GRANT + busca por `validFrom <= periodo`) estão as duas corretas e conferidas, e **nenhuma delas fecha o `INSERT` com `validFrom` no passado**. Nada põe piso em `validFrom`: o `PeriodoDeVigenciaSchema` (`company-cost.ts:161-168`) exige só `AAAA-MM`, mês 01–12 e ano `>= 2000` — **não existe comparação com o mês corrente** em lugar nenhum (schema, action ou camada de dados) —, e a tela oferece `<Input type="month">` **sem `min`** (`custo-dialog.tsx:173-180`). Provado por execução sobre o estado real do banco de dev (regra `IA_POR_CONSULTA` em `2026-08`, 85 ¢): uma segunda INSERT em `2026-01` com 200 ¢ muda fevereiro, maio e julho de "85 ¢ (env)" para "200 ¢". O caso geral é pior — com regras em `2026-03` e `2026-08`, uma INSERT em `2026-05` reescreve maio, junho e julho, que **já tinham regra própria**: a janela reescrita vai do `validFrom` inserido até a próxima regra existente. O índice único `(key, validFrom)` só barra o mês que JÁ tem regra; não é trava de retroatividade. **E é caro depois**: sem `DELETE`, a linha retroativa errada não pode ser removida — o remédio é inserir uma regra por mês afetado para sombreá-la, e o histórico exibe o erro para sempre. Dobra com a ausência de teto superior: `9999-12` é aceito, então um erro de digitação no ano (`2260-09`) cria linha permanente e irremovível. Os docblocks afirmam o contrário em quatro lugares ("meses fechados ficam fechados", "a de agosto fica como está, para sempre", "a garantia é do GRANT, não da boa vontade deste arquivo", "reescreveria o passado em silêncio") | **Precisa da palavra do dono antes do código** — retroagir pode ser deliberado (na PRIMEIRA configuração é legítimo querer que os meses já passados peguem o valor certo). Se **permitido**: escrever isso na SPEC como decisão `D*` e corrigir os quatro docblocks, que hoje prometem o oposto. Se **proibido**: `.refine` no `SalvarCustoSchema` exigindo `validFrom >= currentPeriodSaoPaulo()` (+ teto de ano, ex.: `<= ano corrente + 1`), e `min={mesCorrente()}` no campo de mês. Trava, em qualquer dos dois caminhos: um teste que insira regra retroativa e afirme o que acontece com o mês fechado | **fechado pela D70** (`46e97be`) — a decisão do dono foi a TERCEIRA via: retroagir é permitido, mas nunca em silêncio. Preencher mês vazio é livre; substituir o que já valia exige `corrigeId` apontando para a regra revogada, que continua visível e marcada, e a tela é obrigada a listar quais meses fechados mudam ANTES de salvar (`mesesAfetados`). Os docblocks que afirmavam o contrário saíram em `f9a77bb` e neste lote (B298) |
| B243 | 2026-08-14 | 🔵 | db/grants · custos variáveis | SPEC-ADMIN-OPERACAO sprint 12 · `docs/specs/SEGURANCA-ADMIN.md` (condição de produção D5/D6) | O GRANT protege a LINHA da regra, não o SIGNIFICADO dela. `zyma_admin` tem `INSERT` em `CompanyCostTier` **sem restrição por `ruleId`** (`grant-admin-write.sql:283-284`), então uma faixa nova apontando para uma regra antiga muda o custo de um mês fechado **sem nenhum `UPDATE` e sem nenhum `DELETE`**. O único freio de banco é o único `(ruleId, minQty)`, que só impede repetir o mesmo ponto de partida. **Não há caminho de código hoje** — `salvarRegraDeCusto` sempre cria a regra antes e usa `regra.id`, e a varredura do repo inteiro achou exatamente dois pontos de escrita, os dois dentro da mesma `$transaction`. É 🔵 de defesa em profundidade, mas a frase do docblock de `costs.ts:47-48` (*"A garantia é do GRANT, não da boa vontade deste arquivo"*) afirma mais do que o GRANT entrega, e é ela que alguém vai citar ao escrever a próxima action. ⚠️ Nada disto é verificável por sonda em dev: `zyma_admin` **não existe** lá (`tem_zyma_admin=false`) e o painel conecta como `neondb_owner` com `arwdDxtm` — em dev o que impede a reescrita é a ausência de código, e só | Curto prazo: corrigir a frase do docblock para o que é verdade — o GRANT impede editar e apagar a REGRA; o que impede acrescentar faixa a uma regra antiga é não existir código que faça isso. Médio prazo, se a garantia tiver de ser de banco: `CHECK`/trigger que recuse `INSERT` em `CompanyCostTier` cujo `ruleId` aponte para regra já commitada, ou consolidar as faixas em coluna `jsonb` da própria regra (o que faz a linha da regra ser a unidade indivisível que o modelo já assume que ela é) | **aberto** |
| B244 | 2026-08-14 | 🔵 | admin/clientes · admin/início · fonte do custo | SPEC-ADMIN-OPERACAO sprint 12 (`escopo`: "A env var vira fallback… e a tela diz quando está usando") · classe do **B211** (docblock contradiz o código) | `custoDeConsultaNoPeriodo` devolve `{ centavos, daEnv }` e o docblock dela afirma: *"Quem exibe é obrigado a dizer de onde veio (`daEnv`), porque número sem origem visível é indistinguível de número configurado"*. Os **dois** consumidores criados no mesmo commit descartam o flag: `clients.ts:329` (`const { centavos: avgCostCentsPerConsult } = …`) e `business-data-access.ts:1355` (`avgCostCentsPerConsult: custoAtual.centavos`). Só a aba de custos usa `vemDaEnv`. Consequência: o Início e o detalhe do cliente mostram "R$ 0,85" sem dizer se veio do banco ou do `.env` — que é **exatamente a pergunta que originou o sprint** ("0,85 de onde?"), continuando sem resposta nas duas telas onde o dono a fez. Não é furo de segurança: é a divergência doc↔código que o `AGENTS.md` regra 1 manda REPORTAR | Propagar o `daEnv` nos dois retornos (`EstimatedApiCost` e `DashboardMetrics`) e exibir o mesmo aviso discreto que a aba de custos já tem, OU — se a decisão for que só a aba de custos declara a origem — corrigir o docblock de `custoDeConsultaNoPeriodo`, que hoje afirma uma obrigação que o próprio commit não cumpre | **aberto** |
| B245 | 2026-08-14 | 🔵 | admin/business-data-access · leitura sem teto | SPEC-ADMIN-OPERACAO sprint 12 · classe do **B143** (teto na leitura do painel) | `readRegrasDeCusto` (`business-data-access.ts:3330-3350`) faz `findMany` **sem `take`**, com `include` de todas as faixas, e o resultado inteiro vai para o payload da tela como `historico`. O docblock justifica ("o volume é de dezenas de linhas por ano"), e hoje é verdade (2 regras / 2 faixas no banco de dev) — mas a tabela é **append-only sem `DELETE`** e o teto de escrita permite 10 regras por 5 min por admin (~2.880/dia), então o crescimento é monotônico e não tem piso na leitura. 🔵 porque exige admin autenticado e é autoinfligido | `take` explícito (ex.: 60 regras, ~5 anos de histórico) com "ver mais" na tela, ou paginar o `historico` mantendo a vigente sempre no topo. A vigente já vem de `regraVigenteEm` sobre a mesma lista, então o teto não pode cortar antes dela — cortar por `key`, com `take` por chave, é o caminho simples | **aberto** |
| B246 | 2026-08-14 | 🔵 | admin/financeiro/custos · idioma da mensagem de erro | `AGENTS.md` → Restrições do projeto ("mensagem de erro em **pt-BR**") | `salvarCustoAction` devolve `parsed.error.issues[0]?.message` direto para a tela — decisão deliberada e certa para as regras de NEGÓCIO, que saem em português e explicam o problema ("buraco entre 100 e 200…"). Mas os erros de TIPO do Zod passam pelo mesmo cano, crus e em inglês: `"Invalid input: expected object, received string"`, `"Invalid input: expected int, received number"`, `"Too big: expected string to have <=280 characters"` e `"Invalid option: expected one of IA_POR_CONSULTA|ASSINATURA_DIGITAL"` — este último ainda enumera os membros do enum. **Não é vazamento com consequência**: varri as 62 mensagens da bateria e nenhuma leva caminho de arquivo, nome de tabela/coluna/índice, SQL, stack ou `requestId`, e os dois rótulos do enum já estão visíveis na tela. É quebra da regra de idioma num caminho alcançável | `message` nos schemas de tipo que faltam (`message` no `z.enum`, no `.int()` do `minQty` e no objeto raiz), OU um mapeamento na action que só repassa `issue.code === "custom"` (as regras de negócio) e cai no texto genérico para o resto. A segunda opção fecha a classe inteira de uma vez, inclusive para regra futura | **aberto** |

## Gate `testar-sistema:features` do sprint 12 (2026-08-14)

Encomendado contra `dev` @ **`3d1e41c`**, e terminado contra o mesmo commit —
`git diff --stat 3d1e41c -- .` **vazio** no fim. **Nenhuma correção foi aplicada
e nenhum teste novo foi escrito**, por decisão do prompt.

Método: campanha de **32 mutações** (harness que grava, roda e restaura no mesmo
processo) + sonda somente-leitura no banco de dev + render em jsdom do server
component da página. **23 mutantes mortos, 9 sobreviventes, 2 equivalentes.**
Faixa **B220–B228**, reservada pelo prompt a partir do B220 — a faixa
**B240–B246** já tinha sido ocupada pelo `verificar-seguranca:piso` do mesmo
sprint, em paralelo, sem colisão. O achado de mensagem de erro em inglês que este
gate encontrou **não virou número novo**: é o **B246**, e o que este gate
acrescenta é o caminho mais alcançável dele (apagar o campo "A partir de" de uma
faixa faz `maxQty` derivado virar `-1`, e o `issues[0]` que chega à tela é
*"Too small: expected number to be >0"*).

**A aritmética das faixas não tem defeito.** As duas bordas (100→101 e 500→501)
trocam de faixa no ponto exato, `custoEstimado` é `unit × volume` como a SPEC
documenta, e a mutação que a tornaria progressiva por degrau **morre**. Os nove
achados abaixo são **um comportamento de tela** e **oito buracos de malha ou de
prosa** — nenhum 🔴, porque nenhum número errado foi provado em uso.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B220 | 2026-08-14 | 🟡 | admin/financeiro/custos · o terceiro desfecho do custo medido | SPEC-ADMIN-OPERACAO sprint 12 · `restricoes_inegociaveis` nº 3 ("mês sem recarga não produz zero") · `escopo` item 4 | **O desfecho "sem recarga E sem consumo" não existe, e a frase que aparece no lugar dele afirma um fato que não aconteceu.** O `vazio` do card "Medido" (`page.tsx:118-122`) é um ternário de UM eixo: `gastoDeIaCents === 0 ? "Sem recarga neste mês — o crédito usado foi comprado antes." : "Sem consulta neste mês."`. Com gasto 0 **e** consumo 0 — o estado de qualquer mês novo, e o estado de **todo** mês no banco de dev hoje — cai no primeiro ramo e a tela afirma que *"o crédito usado foi comprado antes"* num mês em que **nenhum crédito foi usado**. Provado por render em jsdom, os três desfechos: (A) 800 consultas / R$ 0 → *"Sem recarga…"* ✓ · (B) 0 consultas / R$ 500 → *"Sem consulta neste mês."* ✓ · (C) 0 / 0 → *"Sem recarga neste mês — o crédito usado foi comprado antes."* ✗. A restrição da SPEC nomeia os três desfechos; o código trata dois. **Item 2, no mesmo card**: o rodapé imprime sempre `{money(gastoDeIaCents)} de recarga`, então nos casos (A) e (C) a tela mostra **"R$ 0,00 de recarga"** duas linhas abaixo da frase que diz que não houve recarga — o zero que a restrição existe para não exibir, entrando pela porta do rodapé. A aritmética a montante está **certa**: `custoMedidoPorUnidade` devolve `null` nos três casos e as duas mutações que a fariam devolver zero **morrem** | Ramo a mais, na ordem específica-primeiro: `gasto === 0 && consultas === 0` → *"Sem recarga e sem consulta neste mês."* · `gasto === 0` → a frase atual · senão → *"Sem consulta neste mês."*. E o rodapé só citar a recarga quando ela existe. Trava: os três render acima, com a asserção de que o texto do caso (C) **não** contém "comprado antes" | **fechado** — o terceiro desfecho existe em `custos/page.tsx`: `gasto === 0 && consultas === 0` → *"Mês sem recarga e sem consulta — nada a medir."*, na ordem específica-primeiro. |
| B221 | 2026-08-14 | 🟡 | admin/business-data-access · `gastoDeIaNoPeriodo` | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 4) · classe do **B182** (trava vazia) | **O numerador do custo medido não tem trava nenhuma: as TRÊS garantias do `where` sobrevivem à mutação com 872/872 verdes.** (M22) remover `voidedAt: null` → dinheiro estornado passa a contar como gasto, e o docblock diz *"estornado fica de fora: dinheiro que voltou não foi gasto"* · (M23) trocar `competenceDate` por `cashDate` → produz exatamente o desfecho que o docblock descreve para justificar a escolha (*"custo por consulta altíssimo no mês da compra e zero no mês do uso"*) · (M24) remover `category: "IA_RECARGA"` → **todo custo da empresa** (Neon, S3, contabilidade) vira recarga de IA e o custo/consulta explode. Nenhuma das três acende. A função não é importada por nenhum arquivo de `apps/admin/test/`. Some-se: `readRegrasDeCusto` e `salvarRegraDeCusto` também não têm teste, então a transação de três escritas e a linha de trilha `finance.cost_rule_set` nunca rodaram | Um arquivo de teste com o `prisma` dublado no padrão de `custos-fonte.test.ts`, mas com o dublê **honrando o `where` recebido** em vez de reimplementá-lo (ver B222): três lançamentos no período (um estornado, um de outra categoria, um bom) e a asserção de que a soma é só o bom; e um lançamento cuja competência e caixa caem em meses diferentes, provando qual das duas datas manda | **fechado** — e conferido por MUTAÇÃO em 14/08: apagar `voidedAt: null` ou a `category` de `gastoDeIaNoPeriodo` reprova a suíte do admin. O dublê de `custos-acoes.test.ts` honra o `where` recebido. |
| B222 | 2026-08-14 | 🟡 | admin/test · `custos-fonte.test.ts` | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 2) · **classe do B182**, dentro do arquivo escrito para fechar um B182 | **A garantia que o arquivo existe para trancar continua destrancada.** `custos-fonte.test.ts` nasceu de uma mutação que não acendeu, e o docblock dele promete: *"O dublê imita o `WHERE <= periodo` + `ORDER BY DESC` + `TAKE 1` inteiro, porque a ORDENAÇÃO é o que decide qual preço vale — dublê que devolvesse a lista crua deixaria justamente a garantia sem prova."* **O dublê não imita o `ORDER BY`: ele ordena por conta própria** (`.sort((a,b) => b.validFrom.localeCompare(a.validFrom))`, linha 72) e **ignora `args.orderBy`**. Provado por mutação (M17): trocar `orderBy: { validFrom: "desc" }` por `"asc"` em `custoDeConsultaNoPeriodo` (`business-data-access.ts:3314`) deixa os **872 testes verdes** — inclusive o teste chamado *"é a regra VIGENTE NO PERÍODO, e não a mais recente"*, que passa porque o **dublê** ordena, não porque a **query** ordena. Consequência real do defeito: com `asc` + `take: 1`, a regra **mais velha** vence para sempre — assim que a segunda regra for criada, as três telas congelam no primeiro preço e nada dá sintoma. É o mesmo defeito que o arquivo documenta, uma camada acima: *a peça existia, estava certa, e nada provava que era usada* | Uma linha no dublê: ordenar segundo `args.orderBy.validFrom` (`"asc"` ↔ `"desc"`) em vez do `.sort` fixo — ou, mais simples e igualmente eficaz, devolver a lista **crescente** e deixar o `take` cortar, de modo que `asc` produza a resposta errada e o teste fique vermelho. **A mutação que precisa acender**: `desc` → `asc` naquela linha. Mesma dívida vale para o `include: { faixas: { orderBy: { minQty: "asc" } } }`, que o dublê também não modela — e `faixas[0]` depende dele | **fechado** — o dublê de `custos-fonte.test.ts` LÊ o `orderBy` e o `where`, e explode em `orderBy` que não sabe interpretar. Virou a lição de método do projeto: ver B292, B293 e a quinta ocorrência tratada no sprint 13. |
| B223 | 2026-08-14 | 🟡 | admin/clientes · admin/início · os call sites da fonte única | SPEC-ADMIN-OPERACAO sprint 12 (`risco_razao`: "três telas passam a ler da mesma fonte") · classe do **B141**/**B190** (peça certa, chamador sem trava) | **Os dois call sites que o commit `3d1e41c` existe para ligar não são executados por teste nenhum.** (M20) trocar `const { centavos: avgCostCentsPerConsult } = await custoDeConsultaNoPeriodo(period)` por `getAvgCostCentsPerConsult()` em `clients.ts:329` deixa **872 verdes** — e o mutante **nem importa** `getAvgCostCentsPerConsult` naquele arquivo, então se a linha rodasse seria `ReferenceError`. Ela **nunca roda**: `getEstimatedApiCost` não tem executor. (M21) fazer o Início usar `custoDeConsultaNoPeriodo(period)` para os **dois** meses (`business-data-access.ts:1288-1291`) também fica verde — e é literalmente o cenário que a mensagem do commit descreve para justificar o código: *"o card diria 'o custo subiu 40%' quando o que mudou foi a régua, não o consumo"*. O `custos-fonte.test.ts` prova a **função**; nada prova os **chamadores** dela. É o mesmo formato do B141/B190, um elo acima do que foi trancado | Duas travas de chamador. (1) `getEstimatedApiCost` com o `custoDeConsultaNoPeriodo` dublado devolvendo um valor **diferente** do dublê da env, e asserção de que o que sai é o do banco. (2) O Início com **duas regras de custo em meses diferentes** e a asserção de que `apiCostCents` e `apiCostCentsAnterior` usam preços **diferentes** — a comparação é o ponto, e um dublê de valor único não distingue as duas mutações | **fechado** — `custos-fonte.test.ts` exercita os dois call sites da fonte única, e a rerodada do gate do sprint 12 remediu por mutação (M1/M2, as duas mortas). |
| B224 | 2026-08-14 | 🟡 | admin/lib/actions/costs.ts · sem teste nenhum | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` itens 1, 4 e 5) · classe do **B182** | **`getPainelDeCustos` e `salvarCustoAction` — as duas actions do sprint — não são importadas por nenhum teste.** `custos-editor.test.tsx` dubla `salvarCustoAction` (testa a tela, não a action). Três mutações verdes com 872/872: (M25) `vemDaEnv: false` fixo → a tela **para de avisar** que o número vem do servidor, que é o item 5 do escopo (*"a env var vira fallback… e a tela diz quando está usando"*) e a razão do alerta em `page.tsx:212-221` · (M26) `custoEstimadoDeIaCents = daEnv` sempre → a regra salva no banco **nunca aparece**, e o sprint inteiro vira decoração sem nada quebrar · (M27) `precoUnitario(faixas, consultasDeIa)` sem o `Math.max(…, 1)` → mês com zero consultas perde o estimado, porque `precoUnitario` devolve `null` em volume 0. Nenhuma acende. Fica sem trava também o `RegraDeCustoJaExisteError` → `code: "conflict"` (o duplo-clique / dois admins) e o repasse da mensagem do Zod para a tela | Um `costs-acoes.test.ts` no padrão de `financeiro-acoes.test.ts`: painel com regra × sem regra × sem regra e sem env (as três combinações de `vemDaEnv` e de estimado), painel com zero consultas, e `salvarCustoAction` com faixas inválidas (recusa com a mensagem de negócio) e com `P2002` dublado (recusa com `code: "conflict"`) | **fechado** — `custos-acoes.test.ts` importa e exercita `getPainelDeCustos` e `salvarCustoAction`; 23 referências às duas actions no arquivo. |
| B225 | 2026-08-14 | 🔵 | admin/financeiro/custos · editor de faixas (prosa × código) | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 3) · `AGENTS.md` regra 1 (divergência doc↔código se REPORTA) | **A afirmação "torna IMPOSSÍVEL produzir buraco ou sobreposição pela tela" é falsa, e ela aparece em três docblocks** (`editor-de-faixas.tsx:14-25`, `custo-dialog.tsx:105-109` e a mensagem do commit `32b02e1`), um deles concluindo que *"o contrato… nunca precisa recusar por esses dois motivos"*. Digitando os começos `1`, `500`, `200` — o campo aceita qualquer número e só a **primeira** linha é travada — o diálogo monta `[{1,499},{500,199},{200,null}]` e o contrato **recusa**: *"faixas se sobrepõem em 200: o mesmo volume teria dois preços"*. Executado. **O dado está protegido** (por isso 🔵, não 🟡): quem protege é o `FaixasSchema`, exatamente a recusa que a prosa declara inalcançável. Dois custos reais: (1) quem for simplificar o `FaixasSchema` um dia vai ler três docblocks garantindo que aquele ramo é morto; (2) **o "até" exibido diverge do que é enviado** — o display é `Math.max(Number(proxima.minQty) - 1, Number(l.minQty) \|\| 1)` (`editor-de-faixas.tsx:117`), e o `Math.max` **clampa**: com `1, 500, 200` a tela desenha "de 500 até 500" e "de 200 daí para cima", uma tabela plausível que **não é** o payload (`maxQty: 199`). O clamp esconde o erro em vez de mostrá-lo, e a pessoa só descobre no submit. O resto do ataque não passou: apagar a 1ª linha renumera o topo (M30 morre), a 1ª é `disabled` (M31 morre), a sugestão é `última+1` (M32 morre), não dá para esvaziar a tabela, `minQty` duplicado é recusado, e o único `(ruleId, minQty)` é a terceira rede | Corrigir a prosa para o que é verdade (a tela torna as duas tabelas quebradas **improváveis**, não impossíveis; a garantia é do contrato), **e** tirar o `Math.max` do display para que o "até" mostre o valor real — inclusive quando ele fica menor que o "de", que é justamente o sinal de que a ordem está errada. Melhor ainda: marcar a linha fora de ordem na hora da digitação, em vez de esperar o submit | **aberto** |
| B226 | 2026-08-14 | 🔵 | admin · duas implementações do "preço vigente" | SPEC-ADMIN-OPERACAO sprint 12 (`risco_razao`: "três telas passam a ler da mesma fonte") · vizinho do **B244** | **A "fonte única" tem duas aritméticas, e elas divergem no dia em que a IA ganhar faixas.** O Início e o detalhe do cliente passam por `custoDeConsultaNoPeriodo`, que pega **`regras[0].faixas[0]`** — a faixa que cobre o volume 1. A aba de custos **não usa essa função**: ela monta o próprio caminho (`readRegrasDeCusto` + `regraVigenteEm` + `precoUnitario(faixas, Math.max(consultas, 1))`), que pega a faixa **em que o volume do mês caiu**. Com uma faixa só — o caso de hoje — os dois dão o mesmo número, e por isso ninguém vê. Com duas ou mais, o Início mostraria o preço da 1ª faixa e a aba de custos o preço da faixa real: as três telas voltam a discordar, que é exatamente o defeito que o sprint existe para fechar. **É alcançável hoje**: `COBRA_POR_FAIXA.IA_POR_CONSULTA = false` governa só a TELA (se oferece o botão "acrescentar faixa"); `SalvarCustoSchema` aceita **até 12 faixas para qualquer chave**, e `salvarCustoAction` recebe `unknown` — é Server Action, logo endpoint. O docblock de `custoDeConsultaNoPeriodo` até antecipa o cenário (*"se um dia a API passar a cobrar por volume, esta função continua certa"*), mas ela continua certa **por um critério diferente** do da outra | Uma das duas: (a) `getPainelDeCustos` passar a consumir `custoDeConsultaNoPeriodo` para o estimado da IA, sobrando-lhe só o histórico e as faixas para exibir; ou (b) `custoDeConsultaNoPeriodo` receber o volume e chamar `precoUnitario`, ficando idêntica à outra. Enquanto nenhuma das duas: um `.max(1)` nas faixas quando a chave é `IA_POR_CONSULTA`, para que o cenário divergente não possa nascer | **aberto** |
| B227 | 2026-08-14 | 🔵 | admin · numerador e denominador do custo medido | SPEC-ADMIN-OPERACAO sprint 12 (`escopo` item 4) · `AGENTS.md` invariante 9 (fuso) | **Uma divisão, duas definições de mês.** O numerador (`gastoDeIaNoPeriodo`) recorta por `intervaloDoPeriodo(periodo)`, que é **UTC** por decisão registrada (`company-ledger.ts:241-248`: *"UTC e não São Paulo, de propósito"*, porque as duas datas do lançamento são digitadas por humano olhando a nota). O denominador (`consumoDeIaNoPeriodo`) compara `AiUsageEvent.period`, uma string **gravada no fuso de São Paulo** (`period.ts:1-11`: *"o MESMO fuso em que `UsageCounter.period` é gravado"*). As duas escolhas são certas **isoladas**; o sprint 12 as pôs numa mesma fração e ninguém declarou qual manda. Impacto hoje: **pequeno e não medido** — o numerador vem de data digitada à mão (tipicamente meia-noite UTC, dentro da janela) e o denominador de carimbo automático, então o descasamento de 3 h só morde consulta feita entre 21:00 e 00:00 de Brasília do último dia do mês, que muda o denominador em um punhado de consultas. Não vira número errado hoje; vira dívida com sintoma sazonal (sempre na virada do mês) e sem nada que a nomeie | Declarar a régua num comentário do `getPainelDeCustos` — "o mês do custo medido é o mês de São Paulo do consumo, e a janela do gasto é UTC porque a data é digitada" — ou alinhar os dois usando `saoPauloMonthStartUtc(periodo)` e o do mês seguinte como janela do gasto. A segunda muda o DRE do sprint 9 junto, então **precisa de decisão**, não de conserto | **aberto** |
| B228 | 2026-08-14 | 🔵 | contracts/company-cost · admin/financeiro/custos · acabamento | SPEC-ADMIN-OPERACAO sprint 12 | Dois acabamentos, nenhum bloqueante. **(1) A ordenação do `FaixasSchema` não é exercida.** M15 — trocar `[...faixas].sort((a,b) => a.minQty - b.minQty)` por `[...faixas]` — sobrevive aos 410 testes. O `.sort` é carga real no sentido **ACEITAR**: sem ele, uma tabela válida enviada fora de ordem (`[{101,null},{1,100}]`) passa a ser recusada por *"só a última faixa pode ser aberta"*. Inalcançável pela tela (o `maxQty` é derivado do vizinho **no mesmo array**, então ordem de exibição = ordem do payload), mas alcançável por `salvarCustoAction`, que recebe `unknown` — e será o caminho de qualquer importador ou script futuro. **(2) Regra futura aparece no histórico sem marca.** `readRegrasDeCusto` devolve **todas** as regras, e o card lista cada uma como *"desde \<mês\>"*. Vendo agosto com uma regra que só passa a valer em dezembro, a tela imprime *"desde dezembro de 2026"* — passado gramatical para um fato futuro. Provado por render. O que distingue é só a **ausência** do selo "vigente" na linha, o que exige comparar duas linhas para concluir | (1) Um caso no `company-cost.test.ts` com faixas válidas **fora de ordem**, afirmando `success: true` — é a asserção que M15 derruba. (2) Selo "a partir de dez." (ou `variant` distinto) nas linhas cujo `validFrom > periodo`, e não só a ausência do "vigente" | **aberto** |

**Veredito do gate: 🔴 reprova para `done`** — e não pela aritmética, que está
certa nas bordas e resistiu a oito mutações dirigidas. Reprovam **B220** (a tela
afirma um consumo que não houve) e o bloco **B221–B224** (nove mutantes vivos
concentrados na superfície nova de servidor, inclusive uma trava vazia **dentro**
do arquivo escrito para fechar uma trava vazia). Some-se o **B240 🔴** do
`verificar-seguranca:piso`, aberto em paralelo no mesmo sprint.

⚠️ **O indicador que dá nome ao sprint nunca produziu um número.** Não por
defeito: por ausência de executor nos três eixos ao mesmo tempo — sem teste
(B221/B224), sem sessão autenticada (o painel exige 2FA) e **sem dado**, porque
no banco de dev o único período com consulta de IA é `2099-01` (252 consultas) e
a única competência com recarga é `2026-09` (R$ 1.500,00): os conjuntos são
**disjuntos**, e o painel devolve `null` dos dois lados em todo mês que alguém
abrir. Relatório completo em `docs/gates/12-testar-sistema-features.md`.

---

## Sprint 12 · gates `acessibilidade` + `conserta-design-ruim` (design-review, 2026-08-14)

Escopo: `apps/admin/app/(admin)/financeiro/custos/` + a navegação de mês de
`_components/painel-financeiro.tsx`, contra `dev` @ `3d1e41c`. Relatórios
completos em `docs/gates/12-acessibilidade.md` (rodou primeiro — o contraste é
medido lá) e `docs/gates/12-conserta-design-ruim.md`.

**Vereditos:** acessibilidade 🟡 aprova com ressalva · design 🔴 reprova.
**Contraste: 16 pares, dois temas, lidos do DOM renderizado — zero reprovações.**
**Duas correções aplicadas** (B261, B272a), as duas só de atributo/classe, sem
mudança de comportamento; `tsc` e `lint` limpos, 884/884 testes do admin verdes.

⚠️ **Duas reintroduções confirmadas**: o `disabled={isPending}` que o B166/B204
fechou (B262) e o `required` de um lado só do B162 (B261). Medição de navegador
por sonda com o CSS compilado e as fontes reais (`localhost:4479`); 12 sondas de
DOM novas em `apps/admin/test/custos-gate-a11y.test.tsx`. **Sem sessão
autenticada**: leitor de tela, foco visível renderizado, zoom 200% e captura de
tela ficaram fora — o painel do navegador não compõe quadros.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|----|------|-----|--------|------------------|-----------|-----|--------|
| B260 | 2026-08-14 | 🔴 | admin/custos · editor de faixas | WCAG 2.1 AA **SC 2.4.3** · classe do **B161** (🔴 do sprint 9) | O botão de remover só existe sob `porFaixa && linhas.length > 1` (`editor-de-faixas.tsx:146`). Indo de DUAS faixas para UMA, a condição desmonta **os dois botões de uma vez** — inclusive o que acabou de ser acionado e está com o foco. O navegador joga o foco no `<body>`: num diálogo de cinco faixas são dezenas de Tabs para voltar, e nada anuncia a remoção (não há região viva). Provado em jsdom com estado real: `document.activeElement === document.body` | Mover o foco antes de o nó sumir, para o vizinho lógico — o "Acrescentar faixa" é o único controle que sempre existe: `if (restantes.length === 1) requestAnimationFrame(() => acrescentarRef.current?.focus())`. Vai junto do B264 (região viva anunciando a remoção). **Escolher o alvo do foco é decisão de interação — não aplicado** | **fechado em `8f29521`** — o foco vai para "Acrescentar faixa" via `requestAnimationFrame`, e o `Button` de `packages/ui` ganhou `ref` para isso ser alcançável. ⚠️ A trava do gate ficou 40 min afirmando o defeito e só passava por corrida — ver **B299** |
| B261 | 2026-08-14 | 🟡 | admin/custos · editor de faixas | WCAG 2.1 AA **SC 3.3.2** · **reintrodução invertida do B162** | `<Label required>` nos dois campos de toda faixa (o `*` desenhado, `aria-hidden` como manda o componente) mas **nenhum `<Input>` com o atributo `required`** — logo, nenhum `aria-required`. Quem enxerga via o asterisco; quem usa leitor de tela não recebia nada. O irmão `repasse-dialog.tsx:199-203` escreve a regra por extenso, e o campo "Vale a partir de" do MESMO diálogo já tinha os dois lados | `required` nos dois `<Input>` do editor. O formulário é `noValidate`, então não liga bolha nativa nem muda o que já era recusado no envio: acrescenta `aria-required` à árvore e nada mais | **corrigido** |
| B262 | 2026-08-14 | 🟡 | admin/custos · editor de faixas | **reintrodução do B166/B204** · `_components/pendente.tsx` (o arquivo que existe para proibir isto) | `custo-dialog.tsx:192` passa `disabled={isPending}` ao editor, que o aplica em `:105, 133, 153, 170`. Medido em jsdom: **7 controles saem da árvore de acessibilidade** e **zero** recebem `aria-busy`. O diretório irmão tem um arquivo cujo título é *"POR QUE ISTO EXISTE EM VEZ DE `disabled={isPending}`"*, com as duas razões medidas (o foco cai; `disabled:opacity-40` leva a borda a **1,50:1**), e `GATILHO_PENDENTE` está exportado de lá — 5 telas do painel o usam, esta é a única que voltou atrás. Caminho de perda de foco real: **Enter dentro do campo de preço envia o formulário** (submissão implícita), o `isPending` desabilita o `<input>` focado e o foco cai no `<body>` | **Não é só trocar por `GATILHO_PENDENTE`**: ele age em `[&>span]`/`[&>svg]` e `<input>` não tem filho — aplicá-lo devolveria o foco e deixaria os campos sem sinal visual de "salvando", que é o **B204**. A correção certa é a regra `aria-busy` no `Input` de `packages/ui` que o B204 já propôs (atenuar texto e cursor, nunca a borda); este achado fecha junto | **aberto — mesmo dono do B204 (`design-mobile`/`packages/ui`)** |
| B263 | 2026-08-14 | 🟡 | admin/custos · diálogo | **metade do B165** (fechado no sprint 9 nos dois diálogos irmãos) | O erro tem `role="alert"`, `ref` e `tabIndex={-1}`, e recebe o foco — as metades boas, verificadas. Falta a outra: **nenhum campo fica `aria-invalid`** (0 ocorrências em jsdom) e não há `focarPrimeiroErro`. A mensagem é *"Informe o preço de todas as faixas"* — com cinco faixas num diálogo que rola 864px (B270) ela não diz QUAL, e o foco no alerta põe a pessoa no topo, longe do campo vazio. Os irmãos têm `ORDEM` visual explícita e `propsErro` com `aria-invalid` + `aria-describedby` por campo | Reusar a receita dos irmãos: marcar a faixa culpada, `aria-invalid` no `<Input>` dela, e focar o campo em vez do alerta. **Muda comportamento — não aplicado** | **aberto — `frontend-developer`** |
| B264 | 2026-08-14 | 🟡 | admin/custos · editor de faixas | WCAG 2.1 AA (SC 4.1.2, contexto) · higiene de React | `key={i}` em `editor-de-faixas.tsx:94`. Remover uma faixa do MEIO faz o React reaproveitar o mesmo nó de DOM para a faixa seguinte. Provado em jsdom: o foco permanece no nó, e o `aria-label` dele passa de *"Remover a faixa que começa em 500"* para *"…em 2000"* — **sem anúncio**. O próximo Enter apaga uma linha diferente da que a pessoa pensava, num controle destrutivo | Chave estável por linha (um `id` gerado ao criar a faixa, não o índice) + região viva `polite` anunciando *"faixa removida — restam N"*. A chave estável é higiene de React independente de acessibilidade | **aberto — `frontend-developer`** |
| B265 | 2026-08-14 | 🟡 | admin/custos · editor de faixas | SPEC sprint 12 (o "até" derivado é a garantia central) | O `<p>` "até 499" é `aria-describedby` do campo da PRÓPRIA faixa e se recalcula a partir da SEGUINTE (verificado: mudar a faixa 2 de 500→800 muda a descrição da faixa 1 para "até 799"). Não é região viva (`aria-live`/`role` ausentes, conferidos). Quem digita na faixa 2 altera a descrição da faixa 1 e **não tem como saber** — e o campo que ela edita é descrito por *"daí para cima"*, que não menciona o intervalo que ela acabou de fechar | ⚠️ **`aria-live` aqui seria ruído e este gate NÃO o recomenda** — dispararia a cada tecla, em até cinco textos vivos no mesmo formulário. A correção é o campo descrever o PRÓPRIO efeito: a descrição da faixa *i* passa a ser o intervalo fechado dela (*"de 500 a 1.999"*), lido no foco. **Muda texto e semântica da ajuda — não aplicado** | **aberto — `frontend-developer` + produto** |
| B266 | 2026-08-14 | 🔵 | admin/custos · editor de faixas | WCAG 2.1 AA (SC 2.4.6) | O `aria-label` do botão de remover monta o nome com o valor CRU do campo. Campo vazio ⇒ botão chamado **"Remover a faixa que começa em "** (verificado em jsdom) — e é justamente quando a pessoa mais precisa saber qual linha apaga. Fora esse caso os nomes são distintos e corretos | Cair para o ordinal quando o valor está vazio (ex.: "— faixa 2") | **aberto** |
| B267 | 2026-08-14 | 🔵 | admin/custos · estrutura | WCAG 2.1 AA (SC 2.4.6/1.3.1) · **B170** alcançando a tela nova | A árvore de cabeçalhos está correta e sem salto (`h1` → `h2` do card do topo → `h2` por custo → `h3` "Histórico"). Duas coisas ficam: os dois primeiros `h2` são quase homônimos (*"Consulta com IA em agosto de 2026"* e *"Consulta com IA"*) e são coisas diferentes; e nenhuma das regiões tem nome, enquanto o Início envolve faixas equivalentes em `<section aria-label=…>` | Renomear o card do topo (ex.: *"Estimado × medido em agosto de 2026"*) e nomear as regiões | **aberto** |
| B268 | 2026-08-14 | 🔵 | admin/custos · aviso da env | classe do **B169** (região viva que não anuncia) | O `<Alert>` do `vemDaEnv` (`page.tsx:213`) traz `role="alert"` embutido do primitivo — região **assertiva** — mas é renderizado no servidor e está presente desde o load. Região viva anuncia MUDANÇA; conteúdo presente na montagem costuma passar em silêncio. E se anunciasse, interromperia o leitor por um aviso de transição permanente sem urgência | Um `<div>` com a mesma pintura (ou variante `role={undefined}`) para avisos estáticos, reservando `role="alert"` ao erro do formulário — onde já está certo | **aberto** |
| B269 | 2026-08-14 | 🔴 | admin/custos · editor de faixas (mobile) | `docs/DESIGN-ADMIN.md §A7` · `padroes-ui` (densidade mobile) | O bloco da faixa é `flex items-end` com três colunas: "A partir de" (`w-28`, 112px FIXOS), preço (`flex-1 min-w-0`) e remover (40px) — o preço recebe o que sobrar. **Medido: a 320px o campo de preço tem 36px, com 12px de interior útil; "2,90" precisa de 34,3px e o `placeholder` "0,33" de 33,6px.** O campo de moeda é mais estreito que o número que guarda; a primeira largura que mostra o valor é **345px**. Segunda metade, válida em TODO celular: `items-end` alinha as colunas pela base e elas têm alturas muito diferentes (o rótulo *"Preço por documento assinado"* precisa de 202,4px numa coluna de 91px e quebra em 3 linhas, 4 a 320px) — os topos das três colunas ficam em 13,0 / 80,8 / 126,6 px, uma **escada de 113,6px** (147,5 a 320px), com os dois campos da MESMA faixa **32px desalinhados** (48 a 320px). Não é quebra de `flex-wrap` — conferido, as três colunas compartilham a base. Agravante: `ASSINATURA_DIGITAL` é o único custo com faixas e tem a unidade mais longa — o pior caso é o único caso real | Três decisões, não uma classe: (1) `flex-col sm:flex-row` no bloco, dando largura inteira aos campos no celular; (2) rótulo curto **"Preço"**, com a unidade só na ajuda abaixo, onde ela já está; (3) `items-start` + grade para os dois `<input>` ficarem na mesma altura. **Layout + copy — não aplicado** | **fechado em `8f29521`** — o bloco da faixa virou `grid grid-cols-[1fr_auto]` com `sm:grid-cols-[6.5rem_1fr_auto]`, o rótulo encurtou para "Preço" com a unidade na linha de apoio, e o `items-end` saiu. Medido com o CSS e as fontes reais no gate de design, não deduzido. |
| B270 | 2026-08-14 | 🟡 | admin/custos · diálogo (mobile) | `padroes-ui` (modal que rola) | Medido a 375×812 com cinco faixas: cada faixa **183,6px**, editor **966,1px**, conteúdo do diálogo **1.593px** contra 729px de janela (`max-h-[90dvh]`) ⇒ **864px de rolagem interna**, com o rodapé em y=1.514 — **785px abaixo da dobra**. A 320px vai a 1.818px / 1.089px de rolagem. O rodapé não é fixo: o "Salvar" rola junto. Somado ao B263 (erro global), o ciclo de correção vira: envia no rodapé → foco no alerta do topo → a mensagem não diz qual faixa → rola 864px procurando | `sticky bottom-0` no `DialogFooter` do call-site com o fundo do `DialogContent` (o primitivo já é `flex-col` + `overflow-y-auto`); e com o B269 resolvido cada faixa cai para ~100px. **Mexe em padrão compartilhado — não aplicado** | **aberto — `frontend-developer`** |
| B271 | 2026-08-14 | 🟡 | admin/custos · tipografia (+ financeiro, pré-existente) | `AGENTS.md` (pt-BR) · acabamento visível | `text-transform: capitalize` maiúsculiza a inicial de **cada palavra**, não a da frase. `nomeDoMes()` devolve `"julho de 2026"`. Resultado: `page.tsx:267` renderiza **"Desde Julho De 2026"** (o `capitalize` pega a preposição da frase inteira) e `:227` renderiza **"Julho De 2026"**; o card do topo, sem a classe, sai correto. Três tratamentos do mesmo nome de mês na mesma página, dois deles em português errado. **Medido, não deduzido**: o elemento real do histórico tem 143,39px, idêntico ao literal "Desde Julho De 2026" com `text-transform:none` (135,73px com o texto todo minúsculo) | `first-letter:uppercase` onde a frase começa com o mês, ou — melhor — capitalizar na origem, dentro de `nomeDoMes()`, apagando a classe dos três lugares. ⚠️ Alcança `painel-financeiro.tsx:96,100,108`, que é pré-existente e está fora do escopo deste gate. **Copy — não aplicado** | **aberto — produto + `frontend-developer`** |
| B272 | 2026-08-14 | 🟡 | admin/custos + financeiro · alvo de toque | piso de 44px do projeto (**B153**) — *passa* na SC 2.5.8 (24px) da norma externa | `size="sm"` dá `px-3`; com um filho que é só o ícone de 16px a largura fecha em 12+16+12 = **40px**. Quem escreveu cuidou da altura (`h-11`) e não do outro eixo — e alvo só de ícone é onde o piso existe para valer. Dois casos: a **entrada dos custos** (40×44) e o **remover faixa** (40×44). A seta "mês anterior" fica em 43,7×44 (−0,3px, largura vinda do texto "jul.") | **(a) aplicado**: `w-11 sm:w-auto` na entrada dos custos (`painel-financeiro.tsx:134`) — 40→**44px**, linha ainda com 44px de altura, sem quebra, botão ainda na borda (76,1px de folga na linha). **(b) NÃO aplicado**: alargar o botão de remover rouba 4px da coluna do preço, que o B269 já mostra abaixo do mínimo utilizável — os dois têm de ser resolvidos na mesma passada. A seta de −0,3px fica registrada e não vira conserto | **(a) corrigido · (b) aberto com o B269** |
| B273 | 2026-08-14 | 🟡 | admin/custos · card do topo | `padroes-ui` (o número precisa dizer do que é) · divergência do `RelatorioCard` irmão | `desvioDaEstimativa` é `(medido − estimado)/estimado × 100` (`company-cost.ts:264-270`), logo **"+18%" significa custo real 18% ACIMA da estimativa** — a notícia ruim. A tela imprime o percentual com sinal em `text-h3 tabular-nums text-text`, **sem palavra, sem cor e sem nota** (a nota do card explica só o *medido*). É o número que o sprint inteiro existe para produzir, e sai sem direção: quem lê tem 50% de chance de entender ao contrário. O painel irmão, na mesma pasta, resolve exatamente isto com **"sobrou"/"faltou"** — escolha que o gate do sprint 9 registrou como o motivo de a tela passar no SC 1.4.1. Não é falha 1.4.1 aqui (não há cor a perder) | A palavra junto do número — *"18% acima do estimado"* / *"7% abaixo"* — e considerar o mesmo par de tokens do resultado do DRE (`text-danger`/`text-primary`), já medidos e aprovados. **Copy e regra de leitura — não aplicado** | **aberto — produto** |
| B274 | 2026-08-14 | 🟡 | admin/custos · histórico | SPEC sprint 12 (o histórico é metade do valor da tela) | `readRegrasDeCusto()` (`business-data-access.ts:3357`) faz `findMany` **sem filtro de período** e devolve todas as regras, `validFrom desc`; a tela joga a lista inteira num bloco intitulado **"Histórico"**, e o selo "vigente" só marca a que vale no mês aberto. O diálogo convida explicitamente a criar regra para o mês seguinte (*"Já existe regra neste mês? Escolha o mês seguinte"*) — aceito o convite, a regra FUTURA aparece **no topo de uma lista chamada "Histórico", sem selo nenhum**, indistinguível de uma regra antiga | Selo `neutral` "a partir de outubro" quando `validFrom > periodo`, ou separar em dois blocos ("Programado" / "Histórico"). **Cria vocabulário de produto — não aplicado** | **aberto — `frontend-developer` + produto** |
| B275 | 2026-08-14 | 🟡 | admin/custos · aviso da env | classe do **B159**/**B53** (caixa sem forma) · contradiz o docblock do próprio arquivo | O docblock de `page.tsx:206-211` é categórico (*"A TELA É OBRIGADA A DIZER QUANDO O NÚMERO VEM DA VARIÁVEL DE AMBIENTE […] número sem origem visível é indistinguível de número configurado"*), e o tratamento escolhido foi `<Alert>` na variante **`default`** = `bg-surface-2` + `border-border`. Medido dentro de um `Card` (`bg-surface`): **fundo do alerta × card 1,10:1 claro / 1,14:1 escuro**; borda 1,18 / 1,32. A caixa **não tem forma** — o aviso obrigatório é o bloco menos saliente do card mais denso da tela, ocupando 139,8px a 375px. O texto passa de sobra (15,49:1 / 12,13:1), então **não há falha WCAG**: é ritmo visual quebrado, que não acusa em ferramenta nenhuma | `variant="warning"` (o `color-mix` de `--warning` com a superfície, e `--warning-strong` calibrado para texto sobre ela), ou uma variante nova de aviso de transição — conferindo o par texto × fundo antes de subir. **Tratamento visual e peso semântico — não aplicado** | **aberto — `design`/`packages/ui`** |
| B276 | 2026-08-14 | 🔵 | admin/custos · tipografia de rótulo | **B150** (um vocabulário só) · `docs/design-system-app.md` | Medido no DOM: os rótulos "Estimado/Medido/Diferença" e o "Histórico" saem com `text-transform: none` e `--muted`. O `KpiCard` — o componente que o B150 obrigou esta área a adotar justamente para haver **um** vocabulário — escreve `text-overline uppercase text-text-2` (`kpi-card.tsx:99`). Duas gramáticas para o mesmo rótulo na mesma sessão: caixa alta e `text-2` na faixa de KPIs, caixa normal e `muted` um clique adiante. E `text-overline` carrega `letter-spacing: 0.08em` — tracking de caixa alta aplicado a caixa baixa | `uppercase` e `text-text-2` nos quatro rótulos, igualando ao `KpiCard` | **fechado** — os três rótulos do `Numero` (`page.tsx`) e o "Histórico" (agora em `_components/historico-de-regras.tsx`) usam `text-overline uppercase text-text-2` |
| B277 | 2026-08-14 | 🔵 | admin/custos · navegação | conferência do dono em 14/08 (o motivo do commit `fe4cca2`) | O commit `fe4cca2` existe porque o dono apontou que a entrada dos custos era *"link solto ocupando uma faixa inteira — espaço vertical demais"*. A correção foi certa e está medida. Mas a tela de DESTINO abre com a mesma construção na direção contrária: `<Link>` com `min-h-11 self-start` sozinho numa linha (`page.tsx:66-72`), logo abaixo de um `PageHeader` cujo breadcrumb **já liga "Financeiro" a `/financeiro`**. Dois links para o mesmo destino a menos de 60px, e o de baixo custa uma faixa inteira numa página que o mesmo dono chamou de densa | Apagar o link e confiar no breadcrumb (padrão das outras sub-rotas), ou trocá-lo por ícone de voltar dentro do `PageHeader`. **Decisão de navegação — não aplicado** | **aberto — `frontend-developer`** |
| B278 | 2026-08-14 | 🔵 | admin/financeiro + custos · dois acabamentos | medição do gate | **(a)** A navegação de mês com o 4º elemento **não transbordou** (375px: sobra +76,1; 320px: +21,1; 640px: +24,7) — mas no pior nome de mês possível (janeiro, com "dezembro de 2025" e "fevereiro de 2026") a soma dá **592,1 contra 592,0** e o rótulo vizinho quebra em duas linhas dentro do link, que as absorve por ter `min-h-11`. Janela de **5px: viewport 640–644, só em janeiro**. **(b)** `<input type="month">` (`custo-dialog.tsx:173-180`) não existe em Safari iOS nem Firefox: cai para texto livre, o formulário é `noValidate`, e a ajuda (*"Escolha o mês seguinte"*) pressupõe um seletor que ali não há — o `SalvarCustoSchema` protege o dado, mas a tela não funciona sem o widget nativo | (a) `whitespace-nowrap` nos dois `<span>` do `sm` fecharia, ao custo de o rótulo poder encostar no mês central — **registrado com a medida, não é defeito de entrega**. (b) Campo de mês com fallback (dois `<select>`, ou máscara + validação de cliente) | **aberto** |

---

## Sprint 12 — avaliação do `evaluator` (14/08/2026)

Escritas pelo `evaluator` ao rodar os acceptance criteria do sprint 12 contra a
árvore entregue (`dev` @ `0fb1264`), DEPOIS da rodada de correção e da D70.

**Veredito: 🔴 REPROVA para `done` — dois 🔴, cinco 🟡, dois 🔵.**

**Numeração**: começa em **B290** por pedido do dono (o maior existente era
B278; a faixa B279–B289 fica livre para outros agentes desta noite).

⚠️ **Contexto que condiciona tudo abaixo**: os quatro relatórios de gate deste
sprint auditam o commit **`3d1e41c`**. A D70 inteira (migration
`20260814030000`, coluna `corrigeId`, chave estrangeira, índice único parcial,
cálculo dos meses afetados no servidor e os avisos da tela) entrou em
`46e97be`, **depois** de todos eles. Os achados B290, B291 e B296 estão
exatamente nessa superfície não auditada — não é coincidência.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|---|---|---|---|---|---|---|---|
| B290 | 2026-08-14 | 🔴 | admin/business-data-access · Início + detalhe do cliente | SPEC sprint 12 escopo ("as três telas passam a ler o custo da MESMA fonte") · **D70** (a cadeia de correções) | **A correção da D70 não chega em duas das três telas.** `custoDeConsultaNoPeriodo` (`business-data-access.ts:3311-3328`) resolve a regra com `findMany({ where: { validFrom: { lte: periodo } }, orderBy: { validFrom: "desc" }, take: 1 })` e **não percorre a cadeia de `corrigeId`** — ao contrário de `getPainelDeCustos`, que usa `regraVigenteEm`. Como uma correção divide o MESMO `validFrom` com a regra que corrige (por construção da D70), o `take: 1` escolhe entre as duas por um desempate que o Postgres não promete. É a **mesma classe do defeito do selo que o dono achou** (comparar `validFrom` em vez de seguir a cadeia), sobrevivendo no caminho que alimenta o Início e o detalhe do cliente. **Provado por execução**: com agosto cadastrado errado a 85¢ e corrigido para 120¢, `/financeiro/custos` mostra **R$ 1,20** e `custoDeConsultaNoPeriodo("2026-08")` devolve **85** — `expected 85 to be 120`. O número que decide repasse e margem fica no valor que a correção existe para revogar. Nenhum teste pega: o dublê de `custos-fonte.test.ts` não modela `corrigeId` | `custoDeConsultaNoPeriodo` passa a ler o histórico da chave e resolver por `regraVigenteEm` (a mesma função de produção que a tela usa), em vez de `take: 1`. Trava: dublê com cadeia de correção afirmando que as três telas devolvem o MESMO centavo | **fechado em `f9a77bb`** — `custoDeConsultaNoPeriodo` REUSA `regraVigenteEm` em vez de repetir a resolução; o dublê de `custos-fonte` ganhou `id`/`corrigeId` para a cadeia ser resolvível |
| B291 | 2026-08-14 | 🔴 | contracts/company-cost · admin/actions/costs | **D70** ("o `validFrom` precisa ser o dela — corrigir agosto não move agosto") · docblock de `company-cost.ts:177-187` | **O `corrigeId` chega do cliente e ninguém o confere no servidor.** `SalvarCustoSchema` valida só `z.string().min(1).optional()`; `salvarCustoAction` repassa `d.corrigeId` direto para `salvarRegraDeCusto` sem verificar que o id **existe**, que é da **mesma `key`** e que tem o **mesmo `validFrom`**. A única coisa que hoje escolhe o alvo certo é o cliente (`custo-dialog.tsx:193`, `aCorrigir?.id`) — e o docblock do próprio arquivo diz que "cliente não é guarda". **Provado por execução**: o schema aceita `{ validFrom: "2026-11", corrigeId: "r_de_agosto" }`. Duas consequências, as duas verificadas: (a) a cadeia parte — a regra de agosto continua vigente em agosto, e a "correção" vira uma regra solta de novembro; (b) **o índice único parcial é contornável** — ele só vale `WHERE "corrigeId" IS NULL`, então uma segunda linha do mesmo mês carregando qualquer `corrigeId` escapa da trava que existe para garantir "uma ORIGINAL por mês", e `regraVigenteEm` passa a ter duas pontas no mesmo mês, decidindo por `id.localeCompare` — determinístico e arbitrário | A checagem é na action, porque o alvo mora no banco: carregar a regra apontada e recusar com `code: "validation"` se não existir, se a `key` diferir ou se o `validFrom` diferir. Trava: as três recusas, mais uma que prove que o único parcial não é contornável por `corrigeId` forjado | **fechado em `f9a77bb`** — três conferências no servidor (a regra existe · é do MESMO mês · ainda não foi corrigida), nenhuma delas expressável em Zod porque todas dependem do que está gravado |
| B292 | 2026-08-14 | 🟡 | admin/test/custos-historico.test.tsx | classe do **B222**/**B182** (dublê que testa a si mesmo) · o defeito que o dono achou em 14/08 | **A trava de regressão do defeito do dono guarda uma cópia, não a tela.** `custos-historico.test.tsx` declara sua própria `function Historico` (linhas 57-77) que **reimplementa o `<li>` do histórico**, incluindo a linha que continha o defeito (`const eVigente = r.id === vigente?.id`). O docblock afirma que "o que se dobra aqui é só a montagem do `<li>`" — mas a montagem do `<li>` **é onde o defeito estava**. **Provado por ausência**: nenhum teste do repositório importa ou renderiza `app/(admin)/financeiro/custos/page.tsx` (varredura em `apps/admin/test/`). Reverter a linha 321 da página para a comparação por `validFrom` — o bug exato que o dono viu no navegador — não acende teste nenhum; os seis testes do arquivo continuam verdes, porque testam a réplica | Extrair a lista do histórico para um componente cliente próprio (`_components/historico-de-regras.tsx`), renderizá-lo na página E no teste. Enquanto a página for um server component `async` inteiriço, a regressão do dono não tem trava | **fechado** — `_components/historico-de-regras.tsx` extraído, renderizado pela `page.tsx` E importado pelo teste; a réplica local morreu. Validado por mutação: trocar o `r.id === vigente?.id` do componente acende 3 dos 8 testes. Dois casos novos entraram junto (o selo segue o MÊS EXIBIDO, e regra multifaixa não imprime preço) |
| B293 | 2026-08-14 | 🟡 | admin/test/custos-acoes.test.ts | classe do **B222**, no arquivo escrito para fechar o B222 | **Sobrou um quarto dublê que decide sozinho.** O `companyCostRule.findMany` (linhas 137-154) tipa `orderBy?: unknown` e **nunca o lê**: no ramo com `where` ele ordena por conta própria (`b.validFrom.localeCompare(a.validFrom)`), e no ramo `if (!args.where) return todas` devolve na ordem de inserção, ignorando o `orderBy` por completo. É o ramo que `regrasDeCustoParaCalculo` usa (`orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }]`), e é o que alimenta o **histórico da tela**, cujo contrato documentado é "mais nova primeiro". Trocar `desc` por `asc` ali não acende nada. O arquivo irmão `custos-fonte.test.ts` faz certo — lê o `orderBy` e explode no que não sabe interpretar — e a `licao_do_sprint` da SPEC afirma que "agora eles LEEM o `where` e o `orderBy` que recebem": vale para dois dos três, não para este | Mesmo tratamento do `custos-fonte.test.ts`: ler `args.orderBy`, aplicar os dois níveis (`validFrom` e `createdAt`), e lançar em `orderBy` não reconhecido | **fechado em `f9a77bb`** |
| B294 | 2026-08-14 | 🟡 | admin/actions/costs · mensagem de conflito | **regra do B124** (texto/nome que descreve o mundo errado) · **D70** | **A mensagem de erro ensina o que a D70 proibiu.** `salvarCustoAction` responde ao 409 com *"Já existe uma regra deste custo valendo a partir desse mês. Para corrigir, crie uma regra a partir do mês seguinte."* (`costs.ts:127`). Sob a D70 isso é o conselho errado: corrigir agosto é gravar uma **correção em agosto** (`corrigeId`), e criar regra em setembro **deixa agosto errado** — que é exatamente o desfecho que a D70 existe para evitar. O texto sobreviveu à decisão que o invalidou. E o teste consagra o texto vencido: `it("duas regras para o mesmo mês viram CONFLITO, com a saída na mensagem")` afirma `expect(r.error).toMatch(/mês seguinte/i)` (`custos-acoes.test.ts:353-364`) — o nome promete "a saída" e a trava fixa uma saída que não é mais a saída | Reescrever a mensagem para o caminho da D70 (o diálogo já detecta o mês ocupado e vira correção sozinho — o 409 hoje só alcança corrida entre dois admins), e atualizar a asserção e o nome do teste junto | **fechado** — a mensagem passou a mandar reabrir o formulário, que com o mês ocupado oferece a correção. E a asserção deixou de ser só "tem mais de 20 caracteres": agora exige `/corre[çc]ão|corrigi/` e PROÍBE `/mês seguinte/`, senão o conselho vencido volta sem acender nada |
| B295 | 2026-08-14 | 🟡 | processo · `docs/gates/12-*.md` | **AGENTS.md REGRA 2** ("gate vermelho ou sem relatório bloqueia o fechamento"; "o relatório é um arquivo") | **A entrega não tem gate sobre a árvore entregue.** Os quatro relatórios declaram commit `3d1e41c`; a árvore em avaliação é `0fb1264`, quatro commits adiante. Entre os dois entrou a D70 — **migration nova** (`20260814030000`: coluna, FK `ON DELETE RESTRICT`, `DROP INDEX` do único total, `CREATE UNIQUE INDEX` parcial), um **campo novo vindo do cliente numa tabela que decide dinheiro** (`corrigeId`) e blocos novos de tela. Nada disso passou por `verificar-seguranca`, e o veredito registrado no arquivo dele continua sendo **🔴 REPROVA**. O fechamento dos 🔴 está narrado no campo `gates_resultado` da SPEC — que não é relatório de gate, por definição da própria REGRA 2 ("relato em conversa não é relatório"). Os achados B290, B291 e B296 desta avaliação caem todos na superfície que ficou sem auditoria | Reemitir os gates que a D70 tocou sobre `0fb1264` — no mínimo `verificar-seguranca:piso` (migration + `corrigeId` na borda) e `testar-sistema:features` (a cadeia de correções) — como arquivos novos (`12-verificar-seguranca-rerun.md` etc.) com veredito próprio | **fechado** — os dois gates reemitidos sobre `dc6acbf`, a árvore final: `docs/gates/12-verificar-seguranca-rerun.md` (🟢, zero 🔴 — os três achados que reprovaram a rodada anterior conferidos fechados um a um) e `docs/gates/12-testar-sistema-features-rerun.md` (🟢, 13 mutações). Os dois foram rodados DEPOIS das correções B292/B294/B296/B298, de propósito: rodá-los antes teria reproduzido este próprio achado. Saíram deles o B300, o B301 e o B302 |
| B296 | 2026-08-14 | 🔵 | contracts/company-cost · aviso da D70 | **D70** ("a tela é obrigada a CALCULAR e MOSTRAR quais meses mudam de valor") | O aviso "N mês(es) já fechado(s) mudam de valor: Março (era R$ 0,33)" tira o `antesCents` de `antes.faixas[0]?.unitCents` (`company-cost.ts:310`) — o preço da **primeira faixa**, não o que o mês custava. Para `IA_POR_CONSULTA` (faixa única) coincide; para `ASSINATURA_DIGITAL`, que é justamente o custo que o sprint modelou com faixas, o mês pode ter caído em qualquer faixa. **Provado por execução**: regra com faixas `1–100 = 33¢` e `101+ = 22¢` reporta `antesCents = 33` independentemente do volume. O aviso não mente sobre QUAIS meses mudam (essa parte está certa e é o que a D70 exige) — mente sobre o valor entre parênteses | Ou calcular o `antesCents` com o volume real do mês (exige o consumo por período dentro do cálculo), ou trocar o parêntese por texto que não prometa preço unitário quando a regra tem mais de uma faixa | **fechado** — e o achado era mais fundo do que o parêntese: a tela separava "substituir" de "preencher" por `antesCents !== null`, então zerar o preço da regra multifaixa mandaria um mês que MUDA para o texto que diz "nenhum relatório muda de valor". `MesAfetado` ganhou `tinhaRegra` (classifica) separado de `antesCents` (cita), o parêntese só sai quando há um preço, e a trava nova afirma as duas coisas |
| B297 | 2026-08-14 | 🔵 | docs/BUGS.md | higiene de documentação | Dois achados do gate de segurança continuam com status **"aberto"** embora estejam fechados no código: **B240** ("aberto — bloqueia o `done` do sprint 12") foi resolvido por `readRegrasDeCusto` chamando `recordAdminAudit({ action: "finance.costs_viewed" })` fail-closed (`business-data-access.ts:3401-3404`), e **B242** ("aberto — precisa de decisão do dono") foi resolvido pela D70, que É a palavra do dono. Quem ler o BUGS.md para decidir o fechamento do sprint conclui que há um 🔴 em aberto que não existe — e, pior, pode parar de procurar os que existem | Fechar as duas linhas apontando o commit (`89e7e7a` e `46e97be`) e a decisão. Tarefa do `docs-writer` no gate `sincronizar-docs` | **fechado** — B240 e B242 fechados com commit e decisão; B260 e B276 também estavam fechados no código e ainda diziam "aberto" |
| B298 | 2026-08-14 | 🟡 | admin/custos · copy do diálogo + docblock + teste | **`pendencia_da_D70` item 4** da SPEC sprint 12 ("Quatro docblocks meus afirmam que 'o passado não se reescreve'. Eles precisam passar a dizer o que É verdade") · regra do **B124** | **O item 4 da D70 não foi feito — e sobrou uma contradição VISÍVEL ao operador.** Dos quatro textos, só `company-cost.ts:205-215` foi corrigido ("meses fechados não mudam SOZINHOS"). Continuam prometendo o oposto: **(a)** a `DialogDescription` de `custo-dialog.tsx:222-226`, que é **copy de interface**, não comentário — *"Isto não altera o que já passou. Salvar cria uma regra que vale a partir do mês escolhido; os meses anteriores continuam com o custo que tinham."* Ela é renderizada **no mesmo diálogo, poucas linhas acima** do alerta obrigatório da D70 que diz *"N mês(es) já fechado(s) mudam de valor: Março (era R$ 0,33)"*. O operador lê as duas afirmações opostas no momento exato da decisão, e a que está em texto normal é a falsa. **(b)** `costs.ts:44-49` — *"a de agosto fica como está, para sempre. Editar abriria exatamente o buraco que o versionamento fecha — o relatório de agosto […] passaria a mostrar outro número sem nada indicando que mudou"*; sob a D70 uma correção **faz** o relatório de agosto mostrar outro número, com a trilha e o selo indicando que mudou. **(c)** e a copy vencida está **travada por teste**: `it("ensina o modelo ANTES de salvar: não altera o que já passou")` afirma `findByText(/não altera o que já passou/i)` e `getByText(/os meses anteriores continuam com o custo que tinham/i)` (`custos-editor.test.tsx:269-274`) — o nome do teste e as duas asserções fixam o mundo anterior à decisão, exatamente a forma do B124 | Reescrever a `DialogDescription` para a régua da D70 ("preencher vazio é livre; substituir o que já valia exige dizer o quê"), condicionando-a ao caso: sem histórico alcançado, "não altera o que já passou" continua verdadeiro; com meses substituídos, o texto precisa ceder ao alerta. Corrigir o docblock de `costs.ts`. Atualizar nome e asserções do teste no mesmo passo — senão a correção da copy reprova a suíte | **fechado** — (a) e (c) em `f9a77bb`; **(b)** neste lote: o docblock de `costs.ts` deixou de prometer "a de agosto fica como está, para sempre" e passou a dizer o que É verdade — o modelo não garante imutabilidade do VALOR, garante que nenhuma mudança acontece em silêncio. E a frase "a garantia é do GRANT" saiu com um aviso de não reescrevê-la: foi confiar só nela que produziu o B291 e o B243 |
| B299 | 2026-08-14 | 🟡 | admin/test/custos-gate-a11y · gestão de foco | **AGENTS.md regra 2** (o gate é evidência) · classe do **B124** (texto que descreve o mundo errado), agora em forma de asserção | **Uma trava AFIRMAVA o defeito que o sprint já tinha consertado — e só passava por corrida.** `custos-gate-a11y.test.tsx:203` nasceu em `89e7e7a` documentando o B260 como aberto (`expect(document.activeElement).toBe(document.body)`). Quarenta minutos depois, `8f29521` **consertou** o B260: o foco passa a ir para "Acrescentar faixa" dentro de um `requestAnimationFrame`. O teste não foi apagado, e a asserção lia `document.activeElement` **sem esperar pelo rAF**. **Medido com sonda de 25 rodadas: 12 vezes o foco já estava no destino certo (teste REPROVAVA) e 13 vezes ainda no `<body>` (teste PASSAVA)** — a suíte inteira alternava entre 916/917 e 917/917 sem nenhuma mudança de código. Trava invertida é pior que trava ausente: ela absolve quem quebrar e reprova quem consertar. E o custo maior é de método — enquanto ela existiu, "suíte verde" deixou de ser um fato conferível, o que atinge todo gate que cite a suíte como evidência (foi o que o `12-verificar-seguranca.md` §0.2 já tinha recusado fazer, por outro motivo) | Reescrever a asserção para o comportamento CONSERTADO, dentro de `vi.waitFor` — o mesmo formato da trava irmã em `custos-editor.test.tsx:191`, que já era determinística. Confirmado: 5 rodadas do arquivo e 3 da suíte cheia, 917/917 em todas | **fechado** |

---

## Sprint 12 — rerodada dos gates sobre a árvore final (14/08/2026)

Os dois gates que o **B295** exigia, reemitidos sobre `dc6acbf` —
`docs/gates/12-verificar-seguranca-rerun.md` (🟢) e
`docs/gates/12-testar-sistema-features-rerun.md` (🟢). Os três achados abaixo
saíram deles.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|---|---|---|---|---|---|---|---|
| B300 | 2026-08-14 | 🟡 | contracts/company-cost · admin/actions/costs · migration `20260814030000` | **D70** (a cadeia de correções) · classe do **B243**/**B291** (docblock que promete garantia de banco inexistente) | **A cadeia de correções BIFURCA sob concorrência.** A conferência "esta regra já foi corrigida" (`costs.ts:147`) lê `regrasDeCustoParaCalculo()` **fora** da `$transaction` que escreve — TOCTOU — e **o banco não tem trava**: conferido no catálogo, nenhum índice único toca `corrigeId`; o único que existe é parcial em `(key, validFrom) WHERE "corrigeId" IS NULL` e por construção **ignora toda correção**. **Provado por execução**: sequencialmente a segunda correção é recusada (`conflict`); **concorrentemente as duas passam**, e ficam duas linhas com `corrigeId` do mesmo alvo. Aí `regraVigenteEm` tem duas pontas e escolhe por `b.id.localeCompare(a.id)` — mediu **999¢ contra 120¢**, determinístico e arbitrário em relação à intenção. `mesesAfetados` cita o mesmo valor arbitrário no aviso. Sem `DELETE`, a linha perdedora é irremovível. **Agravante**: `company-cost.ts:262-266` afirma que *"o índice único parcial impede isso no banco"* — não impede, e é a terceira vez neste sprint que um docblock promete garantia de banco que não existe. Foi por acreditar nessa frase que ninguém modelou a cadeia bifurcada em teste (a mutação M13 do gate de features sobrevive por isso) | `CREATE UNIQUE INDEX "CompanyCostRule_corrigeId_key" ON "CompanyCostRule" ("corrigeId") WHERE "corrigeId" IS NOT NULL` — "uma regra é corrigida no máximo uma vez". A conferência da action vira caminho rápido com mensagem boa, e a garantia passa a ser do banco, que é o que o docblock já dizia. O `P2002` precisa de ramo próprio, distinto do de "duas originais no mesmo mês" | **fechado** — migration `20260814050000_company_cost_correcao_unica`: `CREATE UNIQUE INDEX "CompanyCostRule_corrigeId_key" ON "CompanyCostRule"("corrigeId") WHERE "corrigeId" IS NOT NULL`, aplicada em dev e conferida no catálogo (3 únicos, o novo entre eles). A conferência da action virou caminho rápido; a GARANTIA passou a ser do banco, que é o que o docblock já afirmava sem ser verdade. O `P2002` ganhou ramo próprio lido por `meta.target`, porque as duas colisões pedem providências OPOSTAS — "a regra do mês já existe" (corrija-a) e "ela já foi corrigida" (corrija a correção). Duas travas novas, as duas validadas por mutação. ⚠️ Falta aplicar em produção, junto com as outras seis |
| B301 | 2026-08-14 | 🟡 | `packages/db/package.json` · `scripts/check-app-write-grants.mts` | **AGENTS.md** ("toda operação de banco é arriscada") · a armadilha do `ALTER DEFAULT PRIVILEGES`, décima mordida | **`db:grants` derrubava dez paredes de uma vez, em silêncio.** O script era `prisma db execute` sobre a migration `20260721000001_app_role_grants`, cujo corpo é `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO zyma_app` — **`ON ALL TABLES`**, desfazendo os `REVOKE` de dez migrations. O nome descreve o que ele concede e esconde o que ele desfaz; o irmão `db:rls` tem a mesma forma. **Aconteceu**: rodado por engano durante a rerodada do gate de segurança, no banco de dev, com saída *"Script executed successfully."* — `zyma_app` voltou a ter `arwd` em `CompanyCostRule`, `CompanyCostTier`, `CompanyCashBalance`, `CompanyLedgerEntry`, `PartnerPayout` e escrita em outras seis. **E nada acusou**: o `check-app-write-grants.mts` existia para exatamente isto, estava correto, e **não era chamado por nada** — nem `lint`, nem `test`, nem CI. Guard que ninguém roda é documentação. Nenhum dado alterado, nenhuma DDL, produção intocada (bloco `#Prod` comentado, conferido) | Três coisas: (a) `db:grants` aponta para `scripts/reabrir-grants-do-app.mts`, que **recusa sem `--sim-eu-quero-reabrir`** e imprime as dez paredes que vai derrubar; (b) `db:check-grants` novo, com o nome que descreve o que faz; (c) o guard entrou no `lint` do `@repo/db` com `--pular-sem-banco` (sem `DIRECT_URL` ele pula dizendo que pulou, para CI sem segredo não ficar vermelho; com banco o veredito é o de sempre, e a flag nunca silencia parede aberta). Mais `prisma/sql/restaurar-revokes-zyma-app.sql`, a soma dos dez `REVOKE`, idempotente | **fechado** — restaurado e conferido pelo próprio guard, **12/12** |
| B302 | 2026-08-14 | 🟡 | admin/custos · `_components/formato.ts` · `custo-dialog.tsx` | **D70** ("a tela é obrigada a CALCULAR e MOSTRAR quais meses mudam") · **B278(b)** (o `type="month"` que não existe em Firefox/Safari iOS) · classe do **B174** (remap de ano de dois dígitos) | **Esvaziar o campo de mês derruba o diálogo, e digitá-lo parcialmente faz o aviso MENTIR.** `nomeDoMes` lança `RangeError: Invalid time value` para `""`, `"2"`, `"2026"` e `"abc"`; e devolve texto **silenciosamente errado** para os parciais que parseiam: `"2026-"` e `"2026-0"` → *"Dezembro de 2025"*, `"2026-13"` → *"Janeiro de 2027"*, `"0000-01"` → *"Janeiro de 1900"*. `mesesAfetados(…, "")` devolve 2 meses sem sentido. **Dois caminhos, os dois reais**: em Chrome o `<input type="month">` pode ser esvaziado (`validFrom = ""` → o render cai e o operador perde o formulário); em **Firefox e Safari iOS o campo degrada para texto livre** (B278b), e aí digitar `"2026-"` faz a tela afirmar que **dezembro de 2025** muda de valor. O `SalvarCustoSchema` protege o DADO — nada disso é gravável. O que não está protegido é a EXIBIÇÃO, que é precisamente a obrigação que a D70 criou | `nomeDoMes` devolve o período cru quando não parseia — o `formatPeriodLabel` de `lib/period.ts` já faz isso há dois sprints (`if (!year \|\| !month) return period`) —, e o diálogo só calcula os avisos sob `PeriodoSchema.safeParse(validFrom).success`. Trava: as sete entradas medidas, mais uma que renderize o diálogo com o campo vazio e afirme que ele continua de pé. ⚠️ Consertar o **B278(b)** (campo de mês com fallback) resolve os dois de uma vez, e é a ordem certa | **fechado** — `nomeDoMes` devolve o período CRU quando não parseia, como o irmão `formatPeriodLabel` já fazia há dois sprints, e o diálogo só calcula os avisos sob `PeriodoDeVigenciaSchema.safeParse` — o MESMO schema da borda, não uma segunda régua que possa divergir. As dez entradas medidas viraram trava (`custos-formato.test.ts`), mais duas de tela: esvaziar o campo não derruba o diálogo, e `"2026-"` não vira "Dezembro de 2025". Três mutações, três mortas. ⚠️ A CAUSA de fundo continua no **B278(b)**: em Firefox e Safari iOS o campo degrada para texto livre, e o que este conserto protege é a EXIBIÇÃO — o dado sempre esteve guardado pelo schema |

---

## Avaliação do `evaluator` — sprints 9, 10, 12 e 13 (14/08/2026)

Árvore: `dev` @ `5a80156`. Suítes na árvore limpa e RESTAURADA depois das mutações:
**admin 969 ✓ · contracts 448 ✓ · ui 77 ✓**. O `pnpm test` da RAIZ falha antes de testar,
no `@repo/db#db:generate`, por `EPERM` do engine do Prisma preso pelo dev server — não é
defeito de código, e por isso cada pacote foi rodado pelo bin local.

**Numeração**: começa em **B303**, como o dono pediu (o maior existente era B302).

⚠️ **Conferido e NÃO é achado**: a varredura de higiene de 14/08 se sustenta — zero linhas
do `BUGS.md` dizem "aberto" declarando conserto na mesma linha (verificado por parser sobre
as 68 linhas abertas). E o **B190** foi RECONFIRMADO ABERTO por mutação nesta avaliação:
remover `actions={<FinanceiroAcoes />}` de `financeiro/page.tsx:73` deixa **973/973** verdes
(969 + 4 sondas do evaluator). A linha dele está certa.

| ID | Data | Sev | Módulo | SPEC/US afetado | Causa raiz | Fix | Status |
|---|---|---|---|---|---|---|---|
| B303 | 2026-08-14 | 🔴 | admin/financeiro · solda do card do capital de giro | SPEC-ADMIN-OPERACAO sprint 13 (`entregavel`) · **terceira ocorrência** do **B141** → **B190** | **O sprint 13 inteiro pode sumir da tela sem nada acender.** Mutação executada: remover `<CapitalDeGiroCard dados={capitalDeGiro} acao={<SaldoDialog metaAtual={…} />} />` de `_components/painel-financeiro.tsx:83-86` — o card com as três leituras E o gatilho do diálogo de saldo desaparecem da aba Financeiro — e a suíte do `apps/admin` fica **973/973 VERDE**. É o modo de falha do B141 (a 9.2 sem chamador, 838 verdes) e do B190 (o `actions=` da página, 848 verdes), pela terceira vez, na mesma aba. ⚠️ **O agravante é o gate**: `docs/gates/13-testar-sistema-features.md` ABRE nomeando esta lição — *"o sprint 9 entregou uma feature inteira sem chamador e 884 travas não notaram… cobrir as duas pontas não prova o fio"* — e conclui daí que `montarCapitalDeGiro` deveria nascer função pura em `@repo/contracts`. As 20 mutações cobriram a função pura (uma ponta) e o `CapitalDeGiroCard` isolado (a outra), e **nenhuma tocou o fio**. Três das 20 foram REFEITAS por este evaluator com mutações próprias (mês corrente de volta à média · `voidedAt` fora do filtro do divisor · `orderBy` do saldo por `createdAt`) e as três morrem: a campanha é rigorosa no que mediu, e o buraco é de ESCOPO, não de método | Trava que renderize `PainelFinanceiro` (componente cliente, testável em jsdom — a `page.tsx` é server component `async`) e exija o card e o gatilho do diálogo. **A mutação que precisa ficar vermelha**: remover a linha 83. Dono: `qa-tester` | **fechado** — três travas novas em `financeiro-aba.test.tsx`: o painel renderiza o card com as três leituras, o gatilho do diálogo vem junto (sem saldo o card é ausência, e o botão é a ÚNICA saída dela), e a posição. A mutação do evaluator — apagar o `<CapitalDeGiroCard>` — agora fica VERMELHA, e a de apagar só o `acao` também. ⚠️ A régua que fica: **feature nova só está entregue quando existe uma mutação que a APAGA da tela e reprova.** Cobertura das partes não substitui — foi a terceira ocorrência da forma (B141, B190, B303) |
| B304 | 2026-08-14 | 🟡 | admin/financeiro · posição do card do capital de giro | SPEC-ADMIN-OPERACAO sprint 13 (`decisoes_tomadas_na_implementacao`, item 7) | **A decisão de posição não tem trava, e o gate de design a declara ao dono como fato conferido.** A SPEC diz, e o docblock de `capital-de-giro.tsx:11-17` repete: *"O card fica ACIMA da navegação de mês… abaixo do seletor seria lido como 'o caixa de julho'"*. Mutação executada: mover o bloco para DEPOIS do `<nav aria-label="Mês do relatório">` — **973/973 verdes**. Nenhum teste do repositório afirma ordem no DOM (varredura por `compareDocumentPosition` em `apps/admin/test/`: zero ocorrências). E o resumo executivo do `docs/gates/13-conserta-design-ruim.md` (item 2) apresenta a propriedade ao dono como verificada. A consequência que a própria SPEC nomeia é leitura errada de DINHEIRO — o saldo de hoje lido como o caixa do mês navegado | Asserção de ordem no DOM entre o card e o `<nav>` da navegação de mês, no mesmo teste que fechar o B303. Dono: `qa-tester` / `design-review` | **fechado** — asserção de ORDEM no DOM por `compareDocumentPosition` (os dois não são irmãos diretos, e a pergunta é de ordem no documento). Mutação conferida: mover o bloco para depois do `<nav>` reprova com a mensagem "o card do capital de giro precisa vir ANTES da navegação de mês". A decisão saiu de comentário e virou trava |
| B305 | 2026-08-14 | 🟡 | admin/financeiro · caminho de escrita do sprint 13 nunca exercido | SPEC-ADMIN-OPERACAO sprint 13 · `conferencia_do_dono` | **`CompanyCashBalance` tem ZERO linhas no banco de dev.** Sonda somente-leitura: `SELECT count(*) FROM "CompanyCashBalance"` → **0**, contra 6 linhas em `CompanyLedgerEntry` (4 do Stripe + 2 manuais) e 3 em `CompanyCostRule`. Ou seja: `informarSaldoAction` **nunca rodou com sucesso ponta a ponta** contra banco nenhum, e a trilha `finance.cash_balance_reported` não tem uma única linha — as sete ações `finance.*` da `AdminAuditLog` foram contadas (`viewed` 298 · `costs_viewed` 12 · `cost_rule_set` 3 · `entry_created` 2 · `entry_voided` 1 · `payout_recorded` 1 · `revenue_imported` 1) e esta não aparece. Consequência sobre a `conferencia_do_dono` registrada na SPEC (*"Fiz a conferencia visual e pode seguir"*): o que esteve na tela foi necessariamente o **estado de AUSÊNCIA** — "Informe o saldo para calcular", traço nas três leituras. O card POPULADO (os três valores em `R$`, o "N,N meses", o `role="alert"` de saldo velho, que exige observação com mais de `SALDO_VELHO_DIAS`=45 dias) nunca foi renderizado em navegador por ninguém. ✅ Ressalva justa: o rótulo que o gate mandou olhar (*"Meta de N meses"*) renderiza nos DOIS estados — `capital-de-giro.tsx:149` não depende de `saldoCents` —, então ESSE ponto está coberto | Informar um saldo pela tela e reconferir o card populado em 375px e tema escuro — é o que fecha as duas medições que o `13-conserta-design-ruim.md` declarou fora de alcance. Compare com o sprint 9, cujo gate provou a importação com **4 linhas reais** no livro-caixa. Dono: o dono | **aberto** |
| B306 | 2026-08-14 | 🟡 | processo · `docs/specs/SPEC-ADMIN-OPERACAO.json` sprint 13 | **regra 3 do AGENTS.md** ("trabalhe pela SPEC… com seus acceptance criteria") · `gap_de_spec_registrado` do sprint 12 | **O sprint 13 nasceu SEM `acceptance_criteria`, e é a terceira vez no épico.** O sprint 12 registrou o mesmo gap e escreveu a prescrição: *"É o SEGUNDO sprint deste épico a voltar do evaluator por isso… Antes de girar o ciclo de novo, vale o `product-manager` na abertura do sprint 13."* O sprint 13 abriu sem ele. Consequência prática nesta avaliação: não havia critério para executar, então ela rodou contra `escopo` (4 itens), `restricoes_inegociaveis` (3) e `decisoes_tomadas_na_implementacao` (7) — todos escritos pelo próprio coder, DEPOIS de implementar. Critério que o autor escreve a partir do que construiu não é contrato, é descrição. E foi exatamente nessa costura que o B303 e o B304 passaram: nenhum dos três blocos exige que o card ESTEJA na tela, nem onde | `product-manager` escreve os `acceptance_criteria` do sprint 13 antes do próximo ciclo, e a régua vira permanente: nenhum sprint entra em `review` sem eles. Dono: `product-manager` | **aberto** |
| B307 | 2026-08-14 | 🟡 | processo · `docs/gates/12-conserta-design-ruim.md` e `12-acessibilidade.md` | **AGENTS.md REGRA 2** · o próprio **B295**, fechado pela metade | **A rerodada que o B295 exigiu cobriu 2 dos 4 gates do sprint 12.** O B295 está marcado **fechado** porque `12-verificar-seguranca-rerun.md` e `12-testar-sistema-features-rerun.md` foram reemitidos sobre `dc6acbf`. Mas o argumento dele — *"a D70 inteira entrou DEPOIS deles… blocos NOVOS de tela"* — vale igual para os dois gates de UI, e nenhum foi reemitido: `12-conserta-design-ruim.md` segue no disco com veredito **🔴 REPROVA** sobre `3d1e41c`, e `12-acessibilidade.md` (🟡) auditou a mesma árvore pré-D70. Conferido arquivo a arquivo: nenhum dos dois tem adendo, reemissão ou 2ª assinatura. O 🔴 que motivou o vermelho (**B269**, campo de preço mais estreito que o número que guarda) está fechado no código — mas *relato em conversa não é relatório*, e o precedente é do próprio projeto: `8-10-conserta-design-ruim.md` foi reemitido em 13/08 exatamente por isto (*"o veredito nunca foi reassinado — era isso que bloqueava o `done` dos dois sprints"*) | Reemitir `conserta-design-ruim` do sprint 12 sobre a árvore entregue, e uma passada de `acessibilidade` sobre os blocos de tela que a D70 acrescentou. Dono: `design-review` | **aberto — bloqueia o `done` do sprint 12** |
| B308 | 2026-08-14 | 🟡 | processo · `docs/gates/8-10-testar-sistema-features.md` | **AGENTS.md REGRA 2** · mesma classe do **B307** | **O gate de features do sprint 10 nunca foi reassinado, e segue 🔴 no disco.** O arquivo diz, literalmente, *"o sprint 10 reprova por B91 e B90"*. Os dois estão fechados na árvore, e o **B100** — o 🔴 do gate de design irmão, que já tinha sido dado por corrigido uma vez SEM estar — foi **reconferido por RENDER nesta avaliação**: `<Timeline pagina={{eventos:[], temMais:false, proximoCursor:null}} temPaginaAnterior />` devolve **1 link** (*"← Voltar ao mais recente"*), contra os ZERO medidos em 13/08; o controle sem cursor devolve a outra frase, com o aviso de início. O gate de design do par 8+10 FOI reemitido (🟡, 0 🔴); o de features, não. O sprint 8, que divide o arquivo, passou nele — o vermelho é só do 10, e é o único item que separa o sprint 10 do `done` | Adendo ou reemissão de `testar-sistema:features` para o sprint 10 sobre a árvore de hoje. Dono: `qa-tester` | **aberto — bloqueia o `done` do sprint 10** |
