# Épico 13 — Correções do QA manual da Onda 2

> Branch: `fix/qa-onda-2` (base: `dev`)
> Origem: sessão de QA de 20/07 com conta real (`fabioyan2@gmail.com`, org "Clínica Yan").
> Regras globais valem (ver `00-LEIA-PRIMEIRO.md`): `requireAppContext` → Zod → `withTenant` + AuditLog → `revalidatePath` → `ActionResult`; componentes de `@repo/ui`; tokens do DS, nunca hex; pt-BR na UI; sem travessão em string de UI.

Ordem obrigatória: **Bloco 1 primeiro** (o app está quebrado), depois 2, 3 e 4.

---

## Bloco 1 (P0) — `patientId` cross-tenant derruba o app inteiro

### Sintoma

```
PrismaClientUnknownRequestError
Error in batch request 1: Inconsistent query result:
Field patient is required to return data, got null instead.
```

Reproduz em `/` (`app/(app)/page.tsx:53` e `:56`) e `/agenda` (`app/(app)/agenda/page.tsx:20`).

### Causa (já investigada — não repita a investigação)

`Appointment.patient` é relação **obrigatória** (`schema.prisma:223`). O Prisma resolve `include` com queries separadas, ambas sob o mesmo `app.current_tenant`. Se a linha `Appointment` é visível mas a `Patient` referenciada não é, a relação obrigatória volta `null` e o Prisma estoura.

O banco **não impede** isso: a FK é simples (`patientId → Patient.id`), não composta por `(tenantId, patientId)`. No PostgreSQL a checagem de integridade referencial **ignora RLS por design**, então gravar um `patientId` de outro tenant passa pela FK, e a policy do `Appointment` (`enable-rls.sql:54-55`) só valida o `tenantId` da própria linha.

O caminho de código que produz o dado ruim é `updateAppointment` (`apps/web/lib/actions/appointments.ts:112-123`):

```ts
await tx.appointment.update({
  where: { id: appointmentId },
  data: { patientId: data.patientId, ... },   // sem guarda
```

`patientId` é obrigatório no `UpdateAppointmentSchema` (`packages/contracts/src/appointment.ts:38`), ou seja **toda edição reescreve o `patientId`**. O irmão `createAppointment` faz a guarda certa em `appointments.ts:36-40` — copie de lá. Server action é endpoint público: aceita qualquer id.

### Passo 1.1 — diagnosticar o banco antes de corrigir

Rode as três e **reporte o resultado no relatório final**:

```sql
-- H1: FK cross-tenant (hipótese principal)
SELECT a.id, a."tenantId" AS appt_tenant, p."tenantId" AS pat_tenant
FROM "Appointment" a JOIN "Patient" p ON p.id = a."patientId"
WHERE a."tenantId" IS DISTINCT FROM p."tenantId";

-- H2: RLS assimétrico (produz o mesmo erro sem nenhuma linha divergente)
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class WHERE relname IN ('Appointment','Patient','ProntuarioDraft','ConsultationSession');
SELECT current_user, (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user);

-- H3: órfão de FK (só possível se a FK não existir no banco)
SELECT a.id FROM "Appointment" a
LEFT JOIN "Patient" p ON p.id = a."patientId" WHERE p.id IS NULL;
```

Se **H2** vier com `relrowsecurity = false` em alguma tabela, o conserto é rodar `pnpm --filter @repo/db db:rls` e reavaliar — pode ser a causa inteira. Se **H1** vier com linhas, siga para 1.2 e 1.4.

### Passo 1.2 — fechar o furo na escrita

Em `appointments.ts`, antes do `update`, valide que o `patientId` pertence ao tenant, espelhando `:36-40`. Faça o mesmo para qualquer outra action que aceite `patientId`/`appointmentId` vindo do cliente e grave sem checar.

### Passo 1.3 — blindagem estrutural (fecha a classe do problema)

Adicione `@@unique([tenantId, id])` em `Patient` e troque a FK de `Appointment` para composta `(tenantId, patientId)` → `Patient(tenantId, id)`. Faça o mesmo raciocínio para `ProntuarioDraft → Appointment` (`schema.prisma:264`, também obrigatória). Gere migration.

⚠️ **Não existe pasta `packages/db/prisma/migrations` no repo**, apesar de `package.json` declarar `migrate:dev`/`migrate:deploy`. Antes de gerar a migration, verifique se o histórico foi perdido ou se o projeto usa `db push`. Se não houver histórico, **pare e reporte** — criar a primeira migration sobre um banco existente exige baseline (`migrate resolve --applied`), e errar isso quebra produção.

### Passo 1.4 — reparar os dados existentes

Script idempotente com dry-run default (padrão do `migrate-finance-v1.ts`), que lista os `Appointment` com paciente de outro tenant e, com `--apply`, os cancela ou os reaponta — **proponha a política e pergunte antes de escolher**, não decida sozinho: apagar consulta é destrutivo.

### Passo 1.5 — resiliência (o que transformou um dado ruim em app inteiro fora do ar)

`apps/web/lib/notifications.ts:74` faz `include` de `appointment → patient` e é chamada por `ensureDailyNotifications` **no layout do grupo `(app)`** (`app/(app)/layout.tsx:2`). Uma única linha inconsistente derruba **todas** as páginas autenticadas, inclusive as que não têm nada a ver com agenda.

Torne essa chamada não fatal (try/catch com log; a notificação é acessório, não pode derrubar o app) e revise as demais queries com relação obrigatória: `page.tsx:53`, `page.tsx:56-62` (dois níveis), `agenda/page.tsx:22`, `financeiro.ts:1151-1153`.

---

## Bloco 2 (P1) — 404 e loop de redirect em `/consultas`

### 2.1 — o 404 não é rota faltando

`/consultas/[sessionId]/revisao` **existe** e está no manifesto de rotas. O 404 é `notFound()` em runtime, e como o app **não tem `not-found.tsx`**, aparece a página crua do Next ("This page could not be found") — foi o que enganou o diagnóstico.

Dois disparos em `apps/web/app/(app)/consultas/[sessionId]/revisao/page.tsx`:
- `:27` — `if (!session) notFound();`
- `:41` — `if (!draft || !patient) notFound();` ← **suspeito principal**, provavelmente o mesmo paciente invisível do Bloco 1

Troque o `:41` por um estado explicativo (ou redirect para `/consultas/${sessionId}` com aviso), não 404: o registro existe, o que falta é uma dependência.

### 2.2 — 404 personalizada

Crie `apps/web/app/not-found.tsx` no padrão do DS (o usuário notou que a 404 é a crua do Next). O site (`apps/site`) já tem uma — use como referência de tom, adaptando para o app autenticado (links úteis: Início, Agenda, Pacientes).

### 2.3 — loop de redirect

- `revisao/page.tsx:28` → se `!session.draftId`, redireciona para `/consultas/${sessionId}`
- `revisao/page.tsx:42-44` → se `draft.state ∉ {AGUARDANDO_REVISAO, APROVADO}`, mesmo redirect
- `[sessionId]/page.tsx:59-61` → se `session.state ∈ {PRONTA, APROVADA}`, redireciona **de volta** para `/revisao`

Com `session.state = PRONTA` e `draftId` nulo (ou draft em `PROCESSANDO`/`FALHOU`), as duas páginas se redirecionam para sempre → `ERR_TOO_MANY_REDIRECTS`. `SessionState` (`schema.prisma:760-769`) e `DraftState` (`:749-757`) não têm invariante que os amarre. Quebre o ciclo em um dos lados e documente a invariante.

---

## Bloco 3 (P1) — página `/ajustes`

**Use a skill `conserta-design-ruim`** (o usuário a instalou para isto). Se ela não estiver disponível na sessão, reporte e siga o checklist abaixo, que já é o diagnóstico fechado.

Arquivo: `apps/web/app/(app)/ajustes/page.tsx` (73 linhas).

1. **A "caixa sem sentido"** (`:66-70`): é um `EmptyState` usado como aviso de roadmap. Semanticamente errado — `EmptyState` significa "não há nada aqui", mas há 3 cards logo acima. No DS esse papel é do **Alert/Banner** (`docs/design-system-app.md:100`). Além disso está sem `action`, e o DS (`:101`) exige CTA em empty state. Decisão sugerida: **remover** — não agrega nada ao usuário; se mantiver, vira Alert discreto.
2. **Largura inconsistente** (o que mais salta aos olhos): o `AppShell` já dá `max-w-[1200px]` (`app-shell.tsx:103`), e a página aplica `max-w-3xl` (768px) **só no bloco dos cards** (`:43`). O EmptyState estica nos 1200px e fica ~1.5× mais largo que os cards, sem alinhar com nada.
3. **Fora do shell de página do app**: é a **única** página do grupo `(app)` sem `PageBackdrop` e sem `Reveal` (compare `page.tsx:94-95`, `consultas/page.tsx:93-94`, `documentos/page.tsx:110-111`, `financeiro/page.tsx:275-277`). Usa margens (`mb-6`) em vez de `flex flex-col gap-6`.
4. **Espaçamento**: `gap-4` (16px) entre cards; o gutter de seção do DS é 24px (`docs/design-system-app.md:44`). 16px é gap de formulário.
5. **Grid**: hub de 3 destinos curtos empilhados verticalmente a 768px cada. O padrão do app seria `grid gap-4 md:grid-cols-3` (ver `pacientes/[id]/page.tsx:270`).
6. **Não regride**: tokens, ícones `strokeWidth={1.5}` e ausência de breadcrumb no nível 1 já estão corretos — não mexa.

Considere extrair um componente `LinkCard` em `@repo/ui` ou `components/dashboard` — o markup de card-com-chevron (`:52-59`) é ad-hoc e vai se repetir.

---

## Bloco 4 (P2) — assistente de IA (FAB): **não implementar ainda, decidir**

O botão flutuante do canto inferior direito **não é um cliente esperando backend — é uma maquete**. `components/dashboard/assistant-fab.tsx:34-47` só faz `setMessages` com uma string fixa. Não há rota de API, system prompt, tools, histórico nem streaming. Plugar uma API key **não faz nada** por ele.

O que existe e é bom é o harness do **scribe** (outra feature): `LLMPort` (`packages/core/src/ports/llm.ts`), adapters Anthropic e Gemini, saída estruturada validada por Zod nas duas pontas, system prompt com guardrails anti-alucinação e CFM (`packages/core/src/adapters/prompt.ts`), RBAC, tenant, AuditLog e franquia de IA com gate transacional. **Esse sim** sai do modo demonstração ao plugar `ANTHROPIC_API_KEY`.

Para o FAB funcionar faltam 7 peças: rota de chat, método de conversação no `LLMPort` (o `structure()` atual não serve), system prompt próprio, camada de tools de verdade (a única tool existente é coerção de JSON, não tool-use), histórico persistido, RBAC/tenant/quota/audit nesse caminho novo, e streaming.

**Não construa isso neste épico.** O ponto delicado: um assistente com tools de busca em dados de paciente tem modelo de segurança mais difícil que o scribe. No scribe o PHI enviado é delimitado (uma transcrição, com consentimento registrado); com tools, o LLM escolhe os argumentos, e cada tool precisa reaplicar RBAC e filtro de tenant **no servidor**. Isso é design de segurança do zero, não fiação.

Ação deste épico: **esconder o FAB atrás de uma flag** (ou removê-lo do layout) até existir backend. Hoje ele promete ao usuário algo que não existe ("Em breve vou resumir históricos, buscar pacientes...").

### Insumo para a decisão de provedor (preços de julho/2026, confirmar na página oficial)

| Modelo | Input /M | Output /M |
|---|---|---|
| DeepSeek V4 Flash | US$ 0,14 | US$ 0,28 |
| Gemini 3.1 Flash-Lite | US$ 0,10 | US$ 0,40 |
| Gemini 2.5 Flash | US$ 0,30 | US$ 2,50 |
| Claude Haiku 4.5 | US$ 1,00 | US$ 5,00 |

Preço não deveria decidir sozinho aqui. Dois pesos maiores para o caso da Zyma: (a) **onde o dado trafega** — a validação jurídica (`03-validacao-juridica.md`, lacuna 3) já trata transferência internacional a subprocessadores de IA como sistemática, e o provedor precisa entrar na lista de categorias e nas salvaguardas contratuais; DeepSeek adiciona jurisdição chinesa a essa análise, o que é conversa com o advogado antes de ser conversa de preço. (b) **qualidade em português clínico**, que muda mais o produto do que a diferença de centavos por consulta. O `LLM_ADAPTER` já permite trocar por env — dá para medir com o scribe real antes de casar com um fornecedor.

Registre também que `LLM_ADAPTER` e `GEMINI_API_KEYS` **não estão no `.env.example`** (só em `turbo.json`, docs e código). Adicione.

---

## Decisões de billing que ficaram abertas no QA (registrar, não implementar)

1. **Trial repetível**: `startCheckout` passa `trialDays: TRIAL_DAYS` sem condição (`lib/actions/billing.ts:66`), e o adapter repassa direto (`stripe-payment.ts:137`). Cancelar e reassinar concede outros 14 dias grátis, indefinidamente. Trial é por clínica ou por assinatura?
2. **Semântica de `quantity`**: `startCheckout` grava médicos reais; `snapshotFromSubscription` grava inclusos + extras (`stripe-payment.ts:377`). Diverge (1 → 3 no plano Clínica) e faz `syncSeatQuantity` oscilar a cada convite.

---

## Verificação (DoD)

- [ ] Resultado das três queries de diagnóstico no relatório
- [ ] `/`, `/agenda` e `/consultas` abrem sem erro com a conta `fabioyan2@gmail.com`
- [ ] Guarda de tenant em toda action que aceita id vindo do cliente
- [ ] Teste automatizado: tentar gravar `Appointment` com `patientId` de outro tenant tem que falhar
- [ ] 404 personalizada renderizando no app
- [ ] Sem loop de redirect em nenhuma combinação de `SessionState` × `DraftState`
- [ ] `/ajustes` alinhada ao DS
- [ ] FAB atrás de flag ou removido
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes
- [ ] Relatório em `docs/overnight/RELATORIO-ONDA-2-CORRECOES.md`
