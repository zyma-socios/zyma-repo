# Épico 14 — RBAC e autorização no servidor (auditoria de segurança)

> Branch: `fix/rbac-seguranca` (base: `dev`)
> Origem: auditoria de autorização de 20/07, feita action por action. Os achados abaixo **já estão verificados no código** — não repita a investigação, vá direto ao conserto.
> Regras globais de `00-LEIA-PRIMEIRO.md` valem. Ao final, rode `/security-review` no diff.

**Contexto que define a régua:** este é um app médico com PHI, pré-lançamento, com LGPD aplicável e retenção CFM. Nada aqui é "hardening depois" — são coisas que não podem ir para produção com paciente real.

Ordem: Bloco 0 (desbloqueia QA) → 1 → 2 → 3 → 4 → 5 → 6.

---

## Bloco 0 (P0) — `/agenda` está quebrada, desbloqueie antes de tudo

```
PrismaClientUnknownRequestError
Invalid `prisma.calendarFeed.upsert()` invocation
Error occurred during query execution
```
em `apps/web/app/(app)/agenda/page.tsx:49`.

Apareceu **depois** da sessão que rodou `prisma db push --skip-generate` (FKs compostas) e re-aplicou `enable-rls.sql`. Não é perda geral de permissão: `/ajustes` e `/financeiro` abrem normalmente. O que é específico do `CalendarFeed`: é a única tabela com `tenantId` acessada pelo cliente Prisma **base** (sem contexto de tenant) e deliberadamente **fora** do RLS (ver comentário em `schema.prisma:232-235`).

Diagnostique nesta ordem, com o papel owner (`DIRECT_URL`):

```sql
-- 1. O db push ligou RLS nessa tabela? (se sim, upsert sem tenant é rejeitado)
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class WHERE relname = 'CalendarFeed';

-- 2. O zyma_app perdeu GRANT nela? (tabela recriada sem re-rodar provision-app-role.sql)
SELECT grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_name = 'CalendarFeed';

-- 3. O unique composto sobreviveu? (o código usa where: { tenantId_userId: ... })
SELECT conname, contype FROM pg_constraint
WHERE conrelid = '"CalendarFeed"'::regclass;
```

Conserte a causa que aparecer. Se for GRANT faltando, verifique se `provision-app-role.sql` usa `ALTER DEFAULT PRIVILEGES` — se não usar, **toda** tabela criada depois dele nasce sem permissão, e isso vai repetir. Nesse caso adicione DEFAULT PRIVILEGES e registre no relatório.

**Não** reconstrua o baseline de migrations neste épico (fica na lista de pendências), mas registre no relatório se o `db push` tiver causado isto — é evidência para aquela decisão.

---

## Bloco 1 (CRÍTICO) — Recepção lê prontuário completo

O servidor entrega PHI que a UI apenas esconde. Está no payload RSC: basta abrir o DevTools.

**1.1** `apps/web/app/(app)/pacientes/[id]/page.tsx:63-68`

```ts
db.appointment.findMany({
  where: { patientId: id },
  include: { draft: { include: { entry: true } } },   // ← sem gate de papel
```

A linha 61 já calcula `canSeeDocuments = can(ctx.memberRole, "document", "read")` e condiciona os `Document` corretamente — o `draft`+`entry`, que carregam transcrição e prontuário estruturado, vêm incondicionalmente. Torne o include condicional no mesmo padrão já usado para `patientDocs`.

**1.2** `apps/web/app/(app)/consultas/[sessionId]/revisao/page.tsx:25-44` não tem **nenhum** gate de papel — só `requireAppContext`. A única menção a permissão é a prop `canApprove` (`:162`), que é decoração de UI. Idem `consultas/page.tsx:69-90` (`canRecord` é só prop) e `consultas/[sessionId]/page.tsx`.

SECRETARIA não tem nenhuma concessão em `prontuario` na matriz (`packages/contracts/src/permissions.ts:82-87`) e mesmo assim navega pela URL e lê tudo.

Adicione no topo das três páginas: `if (!can(ctx.memberRole, "prontuario", "read")) redirect("/")`.

**1.3** Varra o resto do app pelo mesmo padrão: **toda** página que carrega conteúdo clínico precisa de gate no servidor, não prop de UI. Liste no relatório o que encontrar.

---

## Bloco 2 (ALTO) — qualquer médico aprova o prontuário de outro

`ConsultationSession.professionalId` é gravado na criação (`apps/web/lib/actions/scribe.ts:112`) e **nunca mais consultado**. O RLS garante a clínica, não a autoria. Afetadas:

| Action | Linha |
|---|---|
| `approveSession` | `scribe.ts:503-544` |
| `saveDraftEdits` | `scribe.ts:466` |
| `discardSession` | `scribe.ts:426` |
| `createPairingToken` | `scribe.ts:248` |
| `finalizeRecording`, `retryProcessing`, `chooseCapture`, `startManualEntry` | `scribe.ts:339, 397, 152, 203` |

Todas fazem só `assertCanRecord(ctx)`, que verifica "é MEDICO?" e nada mais.

**Por que é grave além do óbvio:** `approveDraft(..., { userId: ctx.userId })` (`scribe.ts:532`) grava quem aprovou, e `signature.ts:322` só deixa **o aprovador** assinar via ICP. Ou seja, o médico B aprovando o prontuário do médico A trava a assinatura do documento no nome errado. Em contexto médico-legal isso não se desfaz depois.

**A referência de como fazer certo está no próprio repo:** `signature.ts:216` e `:322` fazem a checagem de autoria corretamente. Espelhe.

Adicione após buscar a sessão, em cada action:
```ts
if (session.professionalId !== ctx.userId)
  return { ok: false, error: "Somente quem conduziu a consulta pode revisar este prontuário." };
```

Se houver requisito clínico de cobertura entre médicos (plantão, férias), **não invente a regra** — implemente o bloqueio e registre a pergunta no relatório.

Corrija também: `approveSession` valida `prontuario:create` quando a ação correta na matriz é `prontuario:approve`.

---

## Bloco 3 (ALTO) — auto-rebaixamento e a rede de proteção terceirizada

`apps/web/lib/actions/team.ts:186-228` (`updateMemberRole`) não tem checagem de "não pode mudar o próprio papel" nem de "não pode rebaixar o último ADMIN". O comentário em `:22-24` delega isso ao Better Auth, e o plugin **de fato** bloqueia (`better-auth/dist/plugins/organization/routes/crud-members.mjs:296-305`) — mas só quando há **um único** ADMIN.

Com dois ou mais ADMINs, o fundador se rebaixa para SECRETARIA com sucesso, perde acesso à gestão e ao financeiro, e não consegue reverter sozinho. Sem confirmação, sem aviso.

Pior, a proteção depende de um detalhe frágil: o plugin usa `member.role.split(",").includes("ADMIN")` **sem `.trim()`**, enquanto `packages/contracts/src/permissions.ts:94-100` (`parseMemberRoles`) **usa** `.trim()`. Se um papel algum dia for gravado como `"MEDICO, ADMIN"` — edição manual, import, API futura — o `can()` de vocês concede ADMIN e o guard do plugin não conta essa pessoa como ADMIN. Aí o lockout total passa a ser real.

Implemente defesa em profundidade em `team.ts`, antes do update:

```ts
if (member.userId === ctx.userId && !role.includes("ADMIN"))
  return { ok: false, error: "Você não pode remover o próprio acesso de gestão. Peça a outra pessoa da gestão." };
if (member.role.includes("ADMIN") && !role.includes("ADMIN")) {
  const admins = await prisma.member.count({
    where: { organizationId: ctx.tenantId, role: { contains: "ADMIN" } },
  });
  if (admins <= 1)
    return { ok: false, error: "A clínica precisa de ao menos uma pessoa na gestão." };
}
```

Esconda "Trocar papel" da própria linha em `apps/web/components/ajustes/team-client.tsx:200-202` — hoje a UI oferece a ação e ela falha com erro genérico, enquanto "Remover" já é corretamente escondido com `{!self && ...}` na linha 203.

Adicione teste em `packages/contracts/src/permissions.test.ts` cobrindo "último ADMIN não pode ser rebaixado" e o caso do papel com espaço (`"MEDICO, ADMIN"`).

---

## Bloco 4 (MÉDIO-ALTO) — saldos da clínica vazam para médico e recepção

`apps/web/app/(app)/financeiro/page.tsx:136-161`. As transações são corretamente filtradas por papel (`isProfessionalOnly` → `professionalId: ctx.userId`, `:66`), mas logo abaixo:

```ts
const byAccount = await db.financeTransaction.groupBy({
  by: ["accountId", "type"],
  where: { status: "REALIZADO", accountId: { not: null } },   // ← TODAS
```

e `accounts` (com `balanceCents` por conta) vai como prop para `<FinanceTabs>` (`:294`) **para todos os papéis**. O único filtro é visual: `finance-tabs.tsx:319-327` renderiza os badges dentro de `{showVisao && ...}`.

Viola diretamente o que a própria matriz declara (`permissions.ts:12`: "SECRETARIA … sem agregados") e o `read_own` do MEDICO. Envolva `:139-161` em `if (permissions.readAll)` e passe `accounts` sem `balanceCents` para os demais papéis.

---

## Bloco 5 (MÉDIO) — actions sem `can()` e ids de usuário livres

**5.1 Nove actions sem nenhuma checagem de papel:** `appointments.ts:25, 102, 154, 185` e `patients.ts:189, 226, 263, 302`. O cabeçalho de `appointments.ts:16-17` afirma "RBAC no server", mas `requireAppContext` só **resolve** o papel, não o **aplica**. Caso concreto de furo: `cancelAppointment` é `appointment:delete`, que MEDICO não possui (`permissions.ts:72-81`), e executa mesmo assim.

**5.2 `doctorId` / `professionalId` crus do cliente:** `appointments.ts:44` e `:126` gravam `doctorId` sem validar. A validação de tenant foi feita para `patientId` — com um comentário explicando exatamente o risco — e **esquecida para `doctorId`**. Dá para agendar em nome de user de outra clínica, e essa consulta vira `professionalId` no ledger (`:75`) e entra no cálculo de repasse (`financeiro.ts:820-828`). Mesmo padrão em `financeiro.ts:117` (`createTransaction`) e `:730, :761` (regras de repasse).

Crie um helper `assertTenantMember(tenantId, userId)` e aplique em **todo** id de pessoa vindo do cliente.

**5.3 Ids sem dono, restantes:** `patients.ts:245` (`stageId`), `documents.ts:65` (`entryId`), `scribe.ts:331` (`sessionId` concatenado cru na chave do S3 — sanitize), `share.ts:70` (`patientId`/`entryId` gravados sem validar numa tabela **sem RLS**, então aqui o RLS não te salva).

**5.4 Menções que também são reais:**
- `onboarding.ts:57` — ADMIN se auto-promove a MEDICO **sem passar por `assertDoctorWithinPlan`**, furando o teto de assentos que `team.ts:202-205` aplica corretamente. Vira médico extra não cobrado.
- `documents.ts:96` — download de PHI sem AuditLog. Numa auditoria LGPD, acesso a documento clínico sem trilha é achado.
- `financeiro.ts:1062` (`issueReceipt`) — valida `can(..., "document", "read")`, recurso errado. Efeito: qualquer MEDICO emite recibo de receita de outro profissional.

---

## Bloco 6 — a matriz de permissões precisa crescer

`packages/contracts/src/permissions.ts`. A implementação está correta (`can()` faz OR sobre papel composto; `parseMemberRoles` descarta segmento desconhecido — menor privilégio, bom design). O problema é de **expressividade**, e cada item abaixo é causa-raiz de um bloco anterior:

1. **Não existe dimensão de propriedade** (próprio vs. de qualquer um). É a razão do Bloco 2 ter sido resolvido à mão em `signature.ts` e esquecido em `scribe.ts`. Adicione algo como `approve_own` / `approve_any`.
2. **`ADMIN: prontuario: ["read"]` é frouxo demais.** O comentário `:9-10` diz que ADMIN lê "METADADOS, nunca o conteúdo clínico" — mas `can()` não distingue. A intenção declarada não é aplicável por código hoje. Crie `read_metadata`.
3. **`ADMIN: document: ["read"]` contradiz o item 2** — permite baixar o PDF de atestado e receita, que é conteúdo clínico.
4. **`team` é grosso demais:** `assertCanManageTeam` usa `team:create` para convidar, trocar papel **e** remover. As ações `update`/`delete` existem na matriz e nunca são usadas. Não dá para conceder "convidar" sem conceder "promover e remover".
5. **`appointment` e `patient` declarados e nunca aplicados** (Bloco 5.1).
6. **Ações v1 do financeiro (`read`, `record`, `manage`) coexistem com as v2** — dívida do Épico 12, limpe.
7. **Faltam recursos inteiros:** `auditLog` (quem lê a trilha), `share:read` (listar links ativos de outro médico), `organization:update` — hoje `onboarding.ts` decide com `role.includes("ADMIN")` ad-hoc, exatamente o que `apps/web/lib/permissions.ts:12-13` proíbe.

Ao mexer na matriz, **não relaxe nada**. Se alguma mudança exigir decisão de produto (ex.: médico pode ver prontuário de colega em plantão?), pare e pergunte.

---

## Verificação (DoD)

- [ ] `/agenda` abre (Bloco 0), com a causa registrada no relatório
- [ ] Testes de autorização por papel: para cada rota e action sensível, um teste que prova que SECRETARIA e MEDICO recebem negativa **no servidor** — não basta a UI esconder
- [ ] Teste que prova que médico B não aprova sessão do médico A
- [ ] Teste que prova que o último ADMIN não é rebaixado, incluindo papel com espaço
- [ ] Teste que prova que agregados do financeiro não vão no payload para papel sem `readAll`
- [ ] Nenhum id de pessoa vindo do cliente é gravado sem `assertTenantMember`
- [ ] `/security-review` rodado no diff completo, achados endereçados ou justificados
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes **pelo turbo** (reinicie o dev server antes; o lock do Prisma engine derrubou o `db:generate` no épico anterior)
- [ ] Relatório em `docs/overnight/RELATORIO-RBAC-SEGURANCA.md`, com uma seção "decisões de produto pendentes" para o que você não puder decidir sozinho

---

## Fora do escopo deste épico (não faça)

Design do app, redesign do site, financeiro ERP, página de tutorial/FAQ, tooltips, assistente de IA, ICP. Todos já estão na fila e viram épicos próprios. Se esbarrar em algo deles, **anote no relatório em vez de consertar** — este épico precisa ficar revisável.
