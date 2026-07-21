# Relatório - RBAC e autorização no servidor (Épico 14)

Data: 2026-07-20 · Branch: `fix/rbac-seguranca` (base: `dev`) · Origem: auditoria de autorização de 20/07.

Verificação pelo turbo, tudo verde: `pnpm lint` (6/6), `pnpm check-types` (7/7), `pnpm test` (4/4 — 85 core, 14 contracts, suíte RLS skip por design), `pnpm build` (3/3). O `db:generate` voltou a rodar porque o dev server foi reiniciado (era o lock do engine no Windows).

---

## Bloco 0 (P0) — `/agenda` quebrada. Causa registrada.

**Diagnóstico (as 3 queries pedidas, papel owner):**

1. **RLS:** `CalendarFeed` tem `relrowsecurity=true` **e** `relforcerowsecurity=true`, com DUAS políticas: `tenant_isolation` (`tenantId = current_setting('app.current_tenant')`) e `public_token_lookup` (`SELECT` onde `token = current_setting('app.feed_token')`).
2. **GRANTs:** `zyma_app` tem SELECT/INSERT/UPDATE/DELETE na tabela. **Não era GRANT faltando.** O `provision-app-role.sql` do repo *já* usa `ALTER DEFAULT PRIVILEGES` (mas provisiona um papel chamado `app_user`, enquanto o runtime usa `zyma_app` — drift documentado abaixo).
3. **Unique:** o composto existe como **índice** (`CalendarFeed_tenantId_userId_key`), não como constraint — por isso não aparecia em `pg_constraint`. O `where: { tenantId_userId }` do código está correto.

**Causa raiz: drift entre o banco e o repo, não o `db push`.** As duas políticas do `CalendarFeed` **não existem em nenhum SQL do repositório** (`enable-rls.sql` nem lista a tabela, então o `db:rls` do épico anterior não as criou). Alguém desenhou um RLS proper para essa tabela em algum momento, fora de banda, e o código nunca foi adaptado: `agenda/page.tsx`, `rotateCalendarFeed` e a rota ICS usavam o client **base** (sem GUC nenhum). Sob RLS o `findUnique` voltava vazio → o código caía no `upsert` → o `upsert` era rejeitado. **A rota do feed ICS estava quebrada junto**, pelo mesmo motivo.

Evidência de que o `db push` **não** causou: a tabela não foi recriada (as 3 linhas antigas continuam lá) e o `enable-rls.sql` não a inclui.

**Correção** — alinhar o código ao desenho do banco (mais seguro que remover o RLS):
- novo helper `withFeedToken(token, fn)` em `packages/db/src/tenant.ts`, espelhando o `withTenant` (`set_config(..., true)` transaction-local, token como parâmetro vinculado);
- rota ICS passa a usar `withFeedToken`; `agenda/page.tsx` e `rotateCalendarFeed` passam a usar `withTenant`;
- as duas políticas foram **versionadas** em `enable-rls.sql` (o estado do banco agora é reproduzível a partir do repo);
- o comentário do `schema.prisma` que dizia "SEM RLS de propósito" estava obsoleto e foi corrigido.

**Verificado**: (a) no banco — upsert sob tenant OK, lookup anônimo por `app.feed_token` OK, e sem GUC nenhum a tabela devolve **0 linhas** (fail-closed preservado); (b) ao vivo — `/agenda` responde 124 KB, **zero** `PrismaClientUnknownRequestError`, zero redirect.

---

## Bloco 1 (CRÍTICO) — Recepção lia prontuário completo

- **1.1** `pacientes/[id]/page.tsx`: o `include: { draft: { include: { entry: true } } }` vinha incondicional (transcrição + prontuário estruturado + nota assinada no payload RSC). Agora os rascunhos são buscados **à parte**, só com `prontuario:read`, e casados por mapa.
- **1.2** Gate de papel no servidor (`if (!can(ctx.memberRole, "prontuario", "read")) redirect("/")`) em `consultas/page.tsx`, `consultas/[sessionId]/page.tsx` e `consultas/[sessionId]/revisao/page.tsx`. `canRecord`/`canApprove`/`canStart` continuam existindo, mas como o que sempre foram: decoração de UI.
- **1.3 (varredura)** — 6 achados novos, todos corrigidos:

| Arquivo | O que vazava | Correção |
|---|---|---|
| `app/api/dev-storage/[key]/route.ts` | **Nenhuma autenticação**: GET servia áudio de consulta por chave, PUT sobrescrevia qualquer objeto. Só havia o check de `NODE_ENV === production` — qualquer staging/homolog com dado real entregava PHI | Exige sessão com clínica ativa (GET e PUT) |
| `app/api/consulta/[id]/stream/route.ts` | SSE com `state`, `draftState` e `errorMessage` do pipeline, por `sessionId` enumerável | `prontuario:read` → 403 |
| `app/api/deepgram/token/route.ts` | Token efêmero que habilita **streaming de transcrição** para qualquer usuário autenticado | `prontuario:create` → 403 |
| `(app)/page.tsx` (Início) | Fila de rascunhos com nome de paciente + contadores de prontuário assinado | Queries condicionadas a `prontuario:read`; `draftReady` idem |
| `(app)/pacientes/page.tsx` | `draftReady` por paciente (metadado de prontuário) | Condicionado a `prontuario:read` |
| `(app)/consultas/[sessionId]/revisao/page.tsx` | Lista de links de compartilhamento ativos | Novo `share:read` (ver Bloco 6) |

Para isso foi criado `getApiContext()` em `lib/app-context.ts` — o equivalente do `requireAppContext` para rotas de API, que devolve `Response` (401/403) em vez de `redirect()`.

**Verificado ao vivo como SECRETARIA** (`secretaria-qa@zyma.dev`): `/consultas` e `/consultas/*/revisao` redirecionam; `/api/consulta/*/stream` → **403**; `/api/deepgram/token` → **403**; `/api/dev-storage/*` sem sessão → **401**; e o Início renderiza a fila **vazia** ("Nenhum rascunho aguardando revisão") em vez dos rascunhos da clínica.

---

## Bloco 2 (ALTO) — Qualquer médico aprovava o prontuário de outro

`ConsultationSession.professionalId` era gravado e nunca mais consultado. Novo helper `assertSessionAuthor(session, ctx)` aplicado em **todas** as actions afetadas: `chooseCapture`, `startManualEntry`, `createPairingToken`, `finalizeRecording`, `retryProcessing`, `discardSession`, `saveDraftEdits`, `approveSession` — e também em `getAudioUploadUrl`, que não estava na lista mas monta a chave do áudio.

`createPairingToken` fazia um `update` **cego** (sem buscar a sessão), então passou a buscar antes de checar. E `approveSession` validava `prontuario:create` quando a ação correta é **`prontuario:approve`** — corrigido.

Por que importa além do óbvio: `approveDraft` grava `approvedBy`, e `signature.ts` só deixa **o aprovador** assinar via ICP. Médico B aprovando a nota de A travaria a assinatura no nome errado, e isso é médico-legal.

---

## Bloco 3 (ALTO) — Auto-rebaixamento e o último ADMIN

Guardas em `updateMemberRole` (`team.ts`), antes do update:
- ninguém remove o próprio acesso de gestão;
- não dá para rebaixar quando é a última pessoa na gestão.

A regra virou uma função **pura e testável** em contracts: `removesLastAdmin(currentRole, nextRole, adminCount)`, que usa o mesmo `parseMemberRoles` do `can()` (com `.trim()`). O guard do Better Auth faz `role.split(",").includes("ADMIN")` **sem** trim: um papel gravado como `"MEDICO, ADMIN"` concede ADMIN no nosso `can()` e **não** conta como ADMIN para o plugin — era o caminho para lockout real da clínica.

Na UI, "Trocar papel" sumiu da própria linha (`team-client.tsx`), no mesmo espírito do "Remover" que já era escondido.

**4 testes novos** em `permissions.test.ts`, incluindo explicitamente o caso do papel com espaço.

---

## Bloco 4 (MÉDIO-ALTO) — Saldos da clínica vazavam

Em `financeiro/page.tsx`, as transações eram corretamente filtradas por papel, mas o `groupBy` de saldo por conta rodava sobre **todas** as linhas e ia como prop para todos os papéis — o filtro era só visual na aba. Agora o agregado só é calculado com `permissions.readAll`, e `initialCents`/`balanceCents` vão zerados para os demais (a conta continua listável como rótulo de lançamento).

**Verificado ao vivo:** payload do `/financeiro` da SECRETARIA traz `balanceCents:0` e `initialCents:0`.

---

## Bloco 5 (MÉDIO) — Actions sem `can()` e ids livres

- **5.1** Gates aplicados nas 8 actions que só tinham `requireAppContext` (que **resolve** o papel, não o aplica): `createAppointment` (`appointment:create`), `updateAppointment`/`rescheduleAppointment` (`update`), `cancelAppointment` (`delete`), `movePatientStage`/`updatePatient` (`patient:update`), `createPatient`/`bulkCreatePatients` (`patient:create`).
- **5.2** Novo `assertTenantMember(tenantId, userId)` em `lib/authz.ts`, aplicado em **todo** id de pessoa vindo do cliente: `doctorId` em create/update de agendamento, `professionalId` em `createTransaction` e em `upsertPayoutRule` (que é a base do cálculo de repasse).
- **5.3** `stageId` validado sob RLS no `createPatient`; `sessionId` da chave do S3 restringido ao charset de cuid (`/^[A-Za-z0-9_-]+$/`) contra path traversal, mais validação de existência/autoria da sessão; `share.ts` passou a validar `patientId`/`entryId` sob o tenant **antes** de criar o link — essa tabela não tem RLS, então ali o RLS não salvava.
- **5.4** `onboarding.ts` passou a chamar `assertDoctorWithinPlan` antes da auto-promoção a MEDICO (furava o teto de assentos, virando médico extra não cobrado); `getDocumentUrl` passou a gravar `document.downloaded` no AuditLog; `issueReceipt` deixou de usar `document:read` (recurso errado, que deixava qualquer MEDICO emitir recibo de receita alheia) e passou a exigir permissão financeira **+ checagem de dono** para quem só tem `read_own`.

---

## Bloco 6 — Matriz de permissões

**Feito (sem mudar comportamento, sem relaxar nada):**
- **6.4** `assertCanManageTeam` passou a receber a ação (`create`/`update`/`delete`) em vez de usar `team:create` para tudo. Como só ADMIN tem as quatro, o comportamento é idêntico; o que muda é a expressividade, para quando existir um papel intermediário.
- **6.5** `appointment` e `patient` deixaram de ser declarados e nunca aplicados (Bloco 5.1).
- **6.6** Ações v1 do financeiro (`read`/`record`/`manage`) **removidas** — nenhum código de produção as usava (só os testes, atualizados).
- **6.7** Recursos que faltavam: `auditLog:read` (ADMIN), `share:read` (MEDICO, já aplicado na revisão) e `organization:update` (ADMIN). O `onboarding.ts` trocou o `role.includes("ADMIN")` ad-hoc por `can(..., "organization", "update")` — que também trata o papel com espaço corretamente.

**Não feito, porque é decisão de produto (ver abaixo).**

---

## `/security-review` no diff

Rodado sobre o diff completo do épico. **Um achado acima do limiar de confiança**, e ele coincide com a decisão de produto nº 2 abaixo:

> **MEDIUM (impacto ALTO, PHI) — os gates novos de `prontuario:read` admitem o ADMIN puro.**
> `permissions.ts:9-10` declara como regra de produto que "ADMIN puro é gestor: lê METADADOS de prontuário, nunca o conteúdo clínico", mas `ROLE_GRANTS.ADMIN` mantém `prontuario: ["read"]`. Como só existe **uma** ação `read`, os gates que adicionei não conseguem distinguir metadado de conteúdo — então um gerente de clínica com papel exatamente `ADMIN` abre `/consultas/<id>/revisao` e recebe transcrição bruta + prontuário estruturado, além da `ProntuarioEntry` assinada em `/pacientes/<id>` e o `errorMessage` do pipeline via SSE. **A matriz e o código se contradizem, e o gate seguiu o lado mais fraco.**
> Correção sugerida: separar a ação (`read_metadata` vs `read_content`), deixando ADMIN só com metadado — ou, se o ADMIN *deve* ler conteúdo clínico, corrigir o comentário da matriz para os dois pararem de se contradizer.

Importante para calibrar: **isto não é regressão deste épico** — antes destas mudanças a rota `/consultas/*/revisao` não tinha gate nenhum, então ADMIN *e* SECRETARIA entravam. O épico fechou a SECRETARIA; e o ADMIN foi fechado depois, com a decisão nº 1 abaixo (`read_metadata`/`read_content`). **Achado endereçado.**

**Áreas verificadas e limpas** (sem achado): `withFeedToken` (token vai como parâmetro vinculado, fail-closed confirmado, token vazio não casa nada); as políticas novas do `CalendarFeed` (a `public_token_lookup` é `FOR SELECT` e exige um segredo de 128+ bits); `dev-storage` (o `encodeURIComponent` no `pathFor` achata `/` e `..`, sem traversal, e o guard cobre GET e PUT); o regex do `sessionId`; as 12 actions do scribe (as 3 sem checagem de autoria estão corretas por construção); `assertTenantMember`; `getApiContext`; `team.ts`/`removesLastAdmin` (sem escalação nem lockout); e a remoção das ações v1 do financeiro (zero call sites órfãos — e o tipo `ActionOf<R>` transformaria qualquer sobra em erro de compilação, não em `false` silencioso).

**Dois pontos abaixo do limiar, um já corrigido:**
- `share.ts`: o `entryId` não era amarrado ao `patientId` — dava para publicar o registro do paciente Y protegido pelo 2º fator do paciente X. Não cruza fronteira de privilégio (só MEDICO cria link, e ele já lê o prontuário da clínica), mas é errado. **Corrigido** nesta branch.
- `dev-storage`: a chave não é escopada por tenant. Mitigado pelo 404 em produção e por chaves com dois cuids + timestamp (não adivinháveis). Fica anotado.

## Decisões de produto (tomadas em 21/07)

**1. ADMIN puro lê metadado, nunca conteúdo clínico — APLICADO.**
A ação única `prontuario:read` virou **`read_metadata`** e **`read_content`**. ADMIN fica só com `read_metadata`; MEDICO tem as duas; `ADMIN,MEDICO` (fundador médico) mantém tudo. Mapeamento dos gates:

| Superfície | Ação | ADMIN puro |
|---|---|---|
| `/consultas` (lista: existe, quando, estado) | `read_metadata` | entra |
| Início: fila de rascunhos e contadores | `read_metadata` | entra |
| `/pacientes`: flag `draftReady` | `read_metadata` | entra |
| `/consultas/[id]` (sessão) | `read_content` | **barrado** |
| `/consultas/[id]/revisao` (transcrição + estruturado) | `read_content` | **barrado** |
| Ficha do paciente: rascunho + nota assinada | `read_content` | **barrado** |
| `/api/consulta/[id]/stream` | `read_content` | **403** |

Efeito colateral aceito: a gestão vê a lista de consultas, mas clicar em uma leva a redirect. É o modelo pedido (sabe que aconteceu, não lê o que foi dito).

**2. ADMIN não baixa documento clínico — APLICADO.** `document` saiu dos grants do ADMIN: atestado e receita são conteúdo clínico. Isso barra o gestor em `/documentos`, na aba de documentos da ficha e no `getDocumentUrl`. Um efeito colateral foi corrigido junto: a flag de UI do botão de recibo no financeiro usava `document:read` — passou a espelhar a regra financeira que o servidor aplica, senão a gestão perderia o recibo sem motivo.

**3. Médico cancela a própria consulta — APLICADO.** `appointment:delete` adicionado ao MEDICO. Cancelar é fluxo clínico normal; a matriz é que estava incompleta, e o gate continua sendo o `can()`.

**4. Cobertura entre médicos (plantão/férias) — MANTIDO BLOQUEADO.** Só quem conduziu a consulta mexe no prontuário dela. Consequência assumida: médico de férias com prontuário pendente exige processo manual. Se um dia precisar, o desenho certo é a dimensão de propriedade (`approve_own` vs `approve_any`) com registro de quem aprovou por quem — épico próprio.

Tudo isso está fixado em **testes** (`permissions.test.ts`, 16 casos): `can("ADMIN","prontuario","read_content")` é `false`, `can("ADMIN","document","read")` é `false`, `can("ADMIN,MEDICO","prontuario","read_content")` é `true` e `can("MEDICO","appointment","delete")` é `true`.

> Nota de verificação: os gates de SECRETARIA foram confirmados ao vivo (redirects, 403, 401, payload). Para o ADMIN puro não há conta com senha conhecida no banco dev, então a prova é por teste unitário sobre o `can()` que os gates chamam — não por request real.

### Ainda em aberto

- **`notes` do agendamento.** Campo livre que na prática carrega queixa/motivo, e a recepção lê e escreve. Se for conteúdo clínico, precisa de tratamento próprio — não mexi.

---

## Dívidas e observações (fora do escopo, anotadas em vez de corrigidas)

- **Drift banco↔repo:** as políticas do `CalendarFeed` existiam só no banco (agora versionadas). Vale auditar se há outras diferenças; hoje não há como reproduzir o banco a partir do repo com confiança.
- **`provision-app-role.sql` provisiona `app_user`, mas o runtime é `zyma_app`.** O script do repo não corresponde ao que está no banco. Ele já usa `ALTER DEFAULT PRIVILEGES` (bom), mas precisa ser reconciliado com o papel real.
- **Baseline de migrations** continua quebrado (`0_init` stale, sem pasta `migrations/`) — o prompt pediu para não reconstruir aqui. As políticas novas do `CalendarFeed` foram para o `enable-rls.sql`, que é o caminho atual.
- **Início da recepção** agora mostra o painel de rascunhos **vazio** em vez de escondê-lo. É cosmético (não vaza nada), mas a seção poderia sumir para quem não tem `prontuario:read`.
- `api/calendar/[token]` não expõe PHI por desenho (`SUMMARY:Consulta (Zyma)`), mas o token do feed é entregue a qualquer papel que abra a Agenda — expõe só a agenda do próprio usuário.
