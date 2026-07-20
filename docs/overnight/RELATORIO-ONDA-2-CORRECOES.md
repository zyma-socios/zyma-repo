# Relatório - Correções do QA da Onda 2 (Épico 13)

Data: 2026-07-20 · Branch: `fix/qa-onda-2` (base: `dev`) · Origem: QA manual com conta real (`fabioyan2@gmail.com`, org "Clínica Yan").

Verificação: `pnpm lint` verde, `pnpm check-types` verde, testes verdes (core 85, contracts 10, RLS suite skip por design), `next build` verde em web e site. (O passo `db:generate` do turbo não roda enquanto o `next dev` do usuário está no ar — trava o engine do Prisma no Windows; o client gerado já está atual, então lint/types/build rodaram direto nos pacotes.)

Skill `conserta-design-ruim`: instalada de `E:\Skills Claude\conserta-design-ruim.zip` em `~/.claude/skills/`. Como skills são carregadas no início da sessão, ela não vira comando `/` nesta sessão, mas apliquei a metodologia dela (mobile-first, contraste objetivo, espaçamento, branding) no Bloco 3. O `scripts/contrast_check.py` precisa de Python (ausente nesta máquina) — recalculei os mesmos rácios WCAG por fora e reporto abaixo.

---

## Bloco 1 (P0) — patientId cross-tenant

### Diagnóstico (as 3 queries pedidas)

Rodadas com a conexão DIRECT (owner, BYPASSRLS) em `scripts/diag-cross-tenant.mjs`:

- **H1 (FK cross-tenant): CONFIRMADO — 3 linhas.** Três `Appointment` da clínica `fkQEYTdU7AxPZttb3YrOFNaWpiaCOCo3` ("Clínica Yan") apontam para `Patient` de outras duas clínicas (`fmmrvujk...` ×2, `rggS8kpV...` ×1). Essa clínica tem 0 pacientes próprios. Cada um dos 3 agendamentos tem um ProntuarioDraft anexado; nenhum tem pagamento nem lançamento no ledger.
- **H2 (RLS assimétrico): descartado.** `Appointment`, `Patient`, `ProntuarioDraft`, `ConsultationSession` todas com `relrowsecurity=true` e `relforcerowsecurity=true`. Role de runtime `zyma_app` com `rolbypassrls=false` (correto); owner `neondb_owner` com bypass (esperado).
- **H3 (órfão de FK): 0 linhas.** A FK simples está intacta — é justamente por ela ser simples (`patientId → Patient.id`, não composta por `(tenantId, patientId)`) que o dado cross-tenant passou.

Causa raiz confirmada: a checagem de integridade referencial do Postgres ignora RLS, então gravar um `patientId` de outra clínica passa pela FK; sob RLS a relação obrigatória `Appointment.patient` volta `null` e o Prisma estoura na desserialização, derrubando `/`, `/agenda` etc.

### 1.2 — Furo na escrita (corrigido)

- `updateAppointment` (`apps/web/lib/actions/appointments.ts`) reescrevia `patientId` sem checar (o `UpdateAppointmentSchema` exige `patientId`, então **toda** edição reescrevia). Adicionada a guarda de tenant espelhando `createAppointment` (busca o paciente sob o tenant, lança se não existir). O `catch` genérico passou a propagar a mensagem específica.
- `createTransaction` (`financeiro.ts`) aceitava `patientId` do cliente sem checar — mesma guarda adicionada.
- Outras actions que aceitam `patientId` já guardavam (`createAppointment`, `startSession` do scribe).

### 1.5 — Resiliência (corrigido) — o que transformava 1 linha ruim em app inteiro fora do ar

- `ensureDailyNotifications` (`lib/notifications.ts`) roda no **layout do grupo (app)**; a query de retornos faz `include: patient` (relação obrigatória). Uma linha cross-tenant derrubava **todas** as páginas autenticadas. Agora é **não fatal** (try/catch com log) — notificação é acessório.
- Leituras de lista com relação obrigatória blindadas com o filtro `patient: { is: {} }`, que sob RLS **exclui** o agendamento cujo paciente é invisível em vez de estourar (validado empiricamente contra a clínica ruim: `include` cru estoura, com o filtro retorna 0 linhas sem erro): `page.tsx` (consultas de hoje + drafts em dois níveis), `agenda/page.tsx`.
- `recordPayment` (`financeiro.ts`, ex-`:1161`) usava `findUnique` com `include: patient`; reescrito para buscar o paciente à parte e falhar com mensagem clara ("Paciente do agendamento indisponível.") em vez de estourar.

### 1.3 — Blindagem estrutural (FK composta): **PARADO E REPORTADO** (precisa de decisão)

O prompt mandou verificar o histórico de migrations antes de gerar qualquer migration. Achado: **não existe a pasta `packages/db/prisma/migrations`**, mas há um `_prisma_migrations` no banco com **uma** linha (`0_init`, 08/07/2026). Ou seja: houve um baseline, os arquivos não estão no repo, e todas as mudanças desde então (inclusive as tabelas do financeiro v2) foram por `db push`. **Não gerei migration** — criar a primeira migration sobre um banco existente com histórico quebrado exige baseline (`migrate resolve --applied`) e errar isso quebra produção.

Como o projeto usa `db push`, a FK composta pode ser aplicada por `db push` **depois do reparo dos dados** (o push falharia com as 3 linhas ruins presentes). Proposta de schema (a aplicar após decisão + reparo):
- `Patient`: `@@unique([tenantId, id])`.
- `Appointment`: FK composta `(tenantId, patientId)` → `Patient(tenantId, id)`.
- Mesmo raciocínio para `ProntuarioDraft → Appointment` (relação obrigatória).

### 1.4 — Reparo dos dados: **script pronto (dry-run), aguardando escolha de política**

`packages/db/prisma/repair-cross-tenant-appointments.ts` — idempotente, dry-run por default, achou os 3 agendamentos. Duas políticas:
- **reassign (RECOMENDADO, não destrutivo)**: cria um paciente placeholder "Paciente indisponível (dado migrado)" **na clínica dona** do agendamento e reaponta o `patientId`. Preserva o agendamento, o rascunho e a sessão. Como os 3 têm ProntuarioDraft anexado, deletar destruiria trabalho clínico — por isso a recomendação.
- **delete (destrutivo)**: remove o agendamento e dependentes (draft, pagamento) e desanexa ledger/sessão.

Comando (após decisão): `pnpm --filter @repo/db exec tsx prisma/repair-cross-tenant-appointments.ts --apply --policy=reassign`

### Teste automatizado (DoD)

`packages/db/test/rls.isolation.test.ts` ganhou um caso (roda com `RUN_DB_TESTS=1`): A grava um `Appointment` apontando para o `Patient` de B (reproduz a brecha), o `include` cru estoura, e o filtro `patient: { is: {} }` o exclui sem estourar. Comentário marca que, aplicada a FK composta, a primeira asserção vira `.rejects.toThrow()`.

---

## Bloco 2 (P1) — 404 e loop de redirect em /consultas

- **2.1** `revisao/page.tsx:41` trocou `notFound()` por um **estado explicativo** (EmptyState com título/descrição por caso — "Paciente indisponível" vs "Rascunho ainda não está pronto" — e botões "Voltar para a consulta" / "Todas as consultas"). O registro existe; o que falta é uma dependência, não é 404.
- **2.2** Criado `apps/web/app/not-found.tsx` no padrão do DS (backdrop molecular, logo, "404", links Início/Agenda/Pacientes). **Verificado ao vivo**: `GET /rota-inexistente` → HTTP 404, título "Página não encontrada | Zyma".
- **2.3** Loop quebrado do lado da **sessão** (`[sessionId]/page.tsx`): o redirect `PRONTA/APROVADA → /revisao` agora só dispara quando existe um rascunho **revisável** (`draft.state ∈ {AGUARDANDO_REVISAO, APROVADO}`). Sem isso, `state=PRONTA` com `draftId` nulo (ou draft em PROCESSANDO/FALHOU) fazia a revisão redirecionar de volta → `ERR_TOO_MANY_REDIRECTS`. Invariante documentada no código: revisão exige rascunho revisável.

---

## Bloco 3 (P1) — página /ajustes (skill conserta-design-ruim)

Auditoria e correções em `apps/web/app/(app)/ajustes/page.tsx` + novo `components/dashboard/link-card.tsx`:

1. **EmptyState "sem sentido" removido** — era `EmptyState` ("Mais ajustes em construção") usado como aviso de roadmap, semanticamente errado (havia 3 cards acima) e sem CTA. Removido.
2. **Largura consistente** — antes o bloco de cards tinha `max-w-3xl` e o EmptyState esticava nos 1200px do shell. Agora a página inteira usa a largura do shell com grid, sem descompasso.
3. **Shell de página** — passou a usar `PageBackdrop` + `Reveal` + `flex flex-col gap-6`, como as demais páginas do grupo (app) (antes era a única fora do padrão, com `mb-6`).
4. **Grid responsivo (mobile-first)** — 3 destinos empilhados a 768px viraram `grid gap-4 sm:grid-cols-2 lg:grid-cols-3` (1 coluna no celular, cheia; 2/3 colunas acima).
5. **LinkCard extraído** — o markup ad-hoc de card-com-chevron virou componente reutilizável (ícone + título h3 + descrição + chevron com micro-hover), pronto para outros hubs.
6. **Não regrediu** — só tokens, ícones `strokeWidth={1.5}`, sem breadcrumb no nível 1, PageHeader com h1 único.

**Contraste (WCAG, recalculado — Python ausente)**: todos os pares de token da página passam AA nos dois temas — text-2/surface 9.35:1 (claro) / 10.04:1 (escuro), muted/surface 5.63:1 / 7.52:1, primary/surface 6.74:1 / 10.32:1, text/bg 16.22:1 / 15.44:1. Mínimos: 4.5:1 (texto normal), 3:1 (UI/ícone).

---

## Bloco 4 (P2) — FAB e decisões (não implementar, registrar)

- **FAB escondido atrás de flag**: `AssistantFab` (maquete — só `setMessages` fixo, sem rota de chat/tools/histórico/streaming) agora só renderiza com `ASSISTANT_FAB=1` (`app/(app)/layout.tsx`). Padrão: escondido, para não prometer o que não existe.
- **Env documentadas**: `LLM_ADAPTER` e `GEMINI_API_KEYS` adicionadas ao `.env.example` (estavam só em `turbo.json`/código). `ASSISTANT_FAB` declarada em `turbo.json`.
- **Provedor de IA (decisão do usuário)**: o `LLM_ADAPTER` já troca por env; dá para medir qualidade em português clínico com o scribe real antes de casar com fornecedor. Dois pesos acima do preço: (a) **para onde o dado trafega** — subprocessador de IA entra na análise de transferência internacional (`03-validacao-juridica.md`, lacuna 3); DeepSeek adiciona jurisdição chinesa, conversa com o advogado antes de preço; (b) **qualidade em PT-BR clínico**. O FAB, mesmo com backend, tem modelo de segurança mais difícil que o scribe (tools escolhem argumentos → cada tool reaplica RBAC + filtro de tenant no servidor) — é design de segurança do zero, não fiação.

### Decisões de billing (registrar, não implementar)

1. **Trial repetível**: `startCheckout` passa `trialDays: TRIAL_DAYS` sem condição — cancelar e reassinar concede outros 14 dias, indefinidamente. Definir: trial por clínica ou por assinatura?
2. **Semântica de `quantity`**: `startCheckout` grava médicos reais; `snapshotFromSubscription` grava inclusos + extras. Diverge (1 → 3 no Clínica) e faz `syncSeatQuantity` oscilar a cada convite.

---

## Pendências (precisam de você)

1. **Escolher a política de reparo (Bloco 1.4)** e rodar o script com `--apply`. Recomendação: `reassign` (os 3 têm rascunho clínico anexado).
2. **Aplicar a FK composta (Bloco 1.3)** via `db push` **depois** do reparo. Antes disso, decidir o que fazer com o histórico de migrations quebrado (baseline com `migrate resolve --applied` se um dia adotarem migrations de verdade).
3. Decisões de provedor de IA e de billing acima.
4. Seu `next dev` na porta 3000 + `stripe listen` continuam rodando (teste do Stripe). Rodei `next build` em `apps/web` para validar — isso compartilha o diretório `.next` com o seu dev server; se ele ficar estranho, reinicie (o servidor respondeu HTTP 200 na verificação, então deve estar ok).
