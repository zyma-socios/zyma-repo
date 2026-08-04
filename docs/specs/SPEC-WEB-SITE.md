# SPEC — Zyma · apps/web e apps/site (v2.0 · rascunho)

> Fonte canônica: `SPEC-WEB-SITE.json` · PRD: **não existe** (ver gaps)
> Escopo: migração de dados (foto de prontuário + planilha), canal de suporte, pentest, revisão de UI/UX.
> `apps/admin` tem SPEC própria: `SPEC-ADMIN-OPERACAO.json`.

⚠️ **Sequência entre as duas SPECs:** os modelos de suporte nascem no **Sprint 4** desta. O admin (sprint 3 da outra) os consome. Rodar o admin antes trava a fase.

---

## Decisões

| # | Decisão | Razão curta | Dono |
|---|---|---|---|
| **D40** | Prontuário físico fotografado **não** vira `ProntuarioEntry` — o arquivo é o registro, a extração é índice editável | `ProntuarioEntry` é imutável e `approvedBy` afirma autoria de um ato que não aconteceu na Zyma. O produto já recusou gravar `Consent` num encontro digitado pelo mesmo motivo (`scribe.ts:345-362`) | Zyma 29/07 |
| **D41** | Badge de origem obrigatória em **4 superfícies**: ficha, visualizador, PDF, pacote de exportação | Pedido do dono. Padrão já existe: a tarja de `mock-signature.ts:62-68` | Zyma 29/07 |
| **D42** | `ImportedRecord` é modelo novo, não um `DocumentKind` | `Document` é "documento médico **emitido**" (`schema.prisma:380`) e não tem `updatedAt`; a extração precisa ser editável. Preço: entra na exportação e no FHIR explicitamente | Zyma 29/07 |
| **D43** | A porta de LLM aceita imagem (união discriminada) | Visão faz OCR + estruturação numa chamada; duas custam o dobro e perdem o layout. Gemini já monta `parts:[]`; Anthropic precisa virar array de blocos | Zyma 29/07 |
| **D44** | Suporte sem anexo na v1 | Anexo convida print com dado de paciente, e o admin tem guard contra tabela clínica | Zyma 29/07 |
| **D46** | `ai_imports_per_month` deixa de ser `"unlimited"` e ganha **número padrão** (sugestão: **100/mês por clínica**), igual em todos os planos, com **override por tenant no admin** | Não há dado para calibrar por plano — inventar tabela agora é falsa precisão. Mas ilimitado com orçamento de free tier é surpresa esperando acontecer. O teto hoje não precifica: impede estouro. E o `entitlement-editor` do admin já existe, então ninguém fica bloqueado sem um humano decidir | Zyma 31/07 · resolve **P10** |
| **D47** | `apps/web` ganha **runner de teste** (vitest + Testing Library), antes da feature 4.2 | RTL e jsdom já existem no monorepo via `packages/ui`. Sem runner, todo AC de componente virava manual — e o "human step" acumulado dos sprints 1 e 2 é exatamente a fresta por onde o B34 passou: transporte quebrado atravessou três gates verdes | Zyma 31/07 · resolve **P14** · ✅ **IMPLEMENTADO** (ver abaixo) |

> **D47 — estado de implementação**, verificado pelo `evaluator` em 03/08/2026: **implementado e em uso**. `apps/web/vitest.config.ts` existe e `pnpm --filter web test` roda **194 testes em 17 arquivos**. O runner já sustenta ACs que antes seriam manuais — estado vazio com CTA funcional, foco devolvido ao botão que abriu o diálogo, `aria-describedby` do contador, debounce da busca, e a regressão do **B35** (falha de transporte). `test/runner-canario.test.tsx` guarda a própria configuração. **Duas lacunas conhecidas:** `loading.tsx` e `error.tsx` de `/suporte` não são montados por teste nenhum, e jsdom não mede 375px.
| **D45** | Visibilidade de chamado **por papel**: MEDICO e SECRETARIA veem só o que abriram; ADMIN e ADMIN,MEDICO veem todos do tenant | Não inventa conceito — é a matriz que já existe, e o produto já modela leitura em dois níveis (`prontuario: ["read_metadata","read_content"]`). Erra para a privacidade, default certo em sistema de saúde. Vira `support: ["create","read_own","read_all"]` | Zyma 30/07 |

**Consequência aceita em D45:** um chamado **sobre a gestão** não pode ser privado da gestão — "não consigo virar profissional de saúde" e "removeram meu acesso" (casos B3 e B11) são dos mais comuns em suporte, e quem abre sabe que o gestor lê. Numa clínica de três pessoas não pesa, e o admin da Zyma vê tudo de qualquer forma. Custo do outro lado: duas secretárias com o mesmo problema abrem dois chamados — custo da Zyma, não da clínica.

*Alternativa descartada:* visibilidade por **categoria** (cobrança e acesso são da clínica; dúvida pessoal é de quem abriu) seria mais justa, mas depende do usuário classificar certo. Fora da v1.

## Quem roda o quê (convenção de avaliação)

O `evaluator` **executa** os acceptance criteria e testa os casos alternativos, e **cobra** que os gates rodaram — mas não roda os gates nem conserta nada (`.claude/agents/evaluator.md:20-28`). Cada gate tem dono:

| Gate | Dono |
|---|---|
| `testar-sistema:*` | `qa-tester` |
| `verificar-seguranca:*` | `security-auditor` |
| `conserta-design-ruim` · `acessibilidade` | `design-review` + o coder de frontend |

**Ordem:** coder → `design-review` se houver UI → `qa-tester` + `security-auditor` conforme os gates → `evaluator` fecha e atualiza `progress` → `docs-writer` se contrato mudou.

Gate vermelho ou sem relatório **bloqueia o `done`** em qualquer modo de sessão.

## Invariantes que esta SPEC não pode quebrar

- `ProntuarioEntry` só nasce de `approveDraft`, com `contentHash`, e não tem `updatedAt`.
- Conteúdo clínico só sai de `lib/clinical-access.ts` — `scripts/check-clinical-access.mjs` **falha o build** se `ProntuarioDraft`/`ProntuarioEntry` for lido fora dali.
- Consentimento só é gravado quando o ato aconteceu, com `scope` e `termVersion` próprios.
- Toda operação sobre prontuário/documento gera `AuditLog` na mesma transação.
- Prontuário e documento nunca são apagados — CFM 1.821/2007, 20 anos.
- A regra de ESLint do B9 proíbe `toLocaleDateString`/`format`/`startOf*` crus em `app/**` e `lib/**` — datas passam por `lib/date-format.ts`.

---

## Stack

| Tecnologia | Versão | Razão | Decisão |
|---|---|---|---|
| Gemini 2.x vision / Claude vision | adapters em `packages/core/src/adapters` | OCR + estruturação numa chamada; provedor já integrado | D43 |
| QStash | em produção | fila do scribe já verifica HMAC e tem retry; job type distinto | — |
| AWS S3 | em produção | bucket único já hospeda áudio, PDF, ZIP e comprovante; prefixo novo | — |
| papaparse + SheetJS | já no import-wizard | CSV e XLSX já parseados; o sprint 3 estende, não troca | — |

---

## Data Models

```prisma
/// Registro clínico IMPORTADO de papel. O arquivo é a verdade; `extraction`
/// é índice auxiliar, editável para sempre (D40). Tem `updatedAt` de
/// propósito — ao contrário de ProntuarioEntry, que é imutável por ser o
/// registro médico-legal produzido DENTRO da Zyma.
model ImportedRecord {
  id              String   @id @default(cuid())
  tenantId        String
  patientId       String
  title           String
  /// Chave no storage. Prefixo imported/{tenantId}/{patientId}/.
  fileKey         String
  mimeType        String
  pageCount       Int      @default(1)
  /// Data escrita no papel, quando legível. NÃO é createdAt.
  sourceDate      DateTime?
  uploadedBy      String
  extraction      Json?
  extractionState ImportedRecordState @default(PENDENTE)
  extractionError String?
  extractedAt     DateTime?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  patient Patient @relation(fields: [patientId], references: [id], onDelete: Restrict)

  @@index([tenantId, patientId])
  @@index([tenantId, extractionState])
}

enum ImportedRecordState {
  PENDENTE
  EXTRAINDO
  PRONTA
  FALHOU
  SEM_EXTRACAO
}

/// Chamado de suporte. Escopado por tenant (RLS). Sem anexo por decisão D44.
model SupportTicket {
  id              String   @id @default(cuid())
  tenantId        String
  openedByUserId  String
  category        SupportCategory
  subject         String
  status          SupportStatus @default(ABERTO)
  /// AdminUser.id. Sem FK: AdminUser vive em outro domínio de auth.
  assignedAdminId String?
  lastMessageAt   DateTime @default(now())
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  messages SupportMessage[]

  @@index([tenantId, status])
  @@index([status, lastMessageAt])
}

model SupportMessage {
  id         String   @id @default(cuid())
  ticketId   String
  authorType SupportAuthorType
  authorId   String
  body       String
  createdAt  DateTime @default(now())

  ticket SupportTicket @relation(fields: [ticketId], references: [id], onDelete: Cascade)

  @@index([ticketId, createdAt])
}

enum SupportCategory { PROBLEMA SUGESTAO DUVIDA COBRANCA }
enum SupportStatus   { ABERTO EM_ANDAMENTO RESPONDIDO FECHADO }
enum SupportAuthorType { USUARIO ADMIN }
```

**Relações**

- `Patient 1:N ImportedRecord` — `onDelete: Restrict` (retenção CFM; `deletePatient` conta 8 vínculos hoje em `patients.ts:361-441` e passa a contar 9)
- `SupportTicket 1:N SupportMessage` — `onDelete: Cascade`
- `SupportTicket N:1 organization` por `tenantId`, sem FK explícita (padrão das outras tabelas multi-tenant)
- `ImportedRecord` **não** se relaciona com `ProntuarioEntry`, `ProntuarioDraft` nem `Document` — isolado por D40

**Alterações em modelos existentes:** nenhuma. `UsageCounter` passa a receber `kind='ai_imports'` — o modelo já é genérico por `kind`. Zero mudança em `ProntuarioEntry`, `ProntuarioDraft`, `DraftState`, `ConsultationSession`, `CaptureMethod` ou `Document`.

**RLS:** as três tabelas entram na migration de RLS por tenant, junto das 22 já cobertas. `SupportMessage` herda o escopo via `ticketId`.

---

## API

O app usa **server actions**, não REST — cada entrada abaixo é uma action, com o mesmo rigor de contrato.

### `uploadImportedRecord(FormData)` · `lib/actions/imported-records.ts`
`auth:` sessão + `can(role, 'prontuario', 'create')` — só MEDICO e ADMIN,MEDICO

**Request:** `{ patientId, title, sourceDate: ISO8601|null, files: File[] (1-20) }`
**Response:** `{ ok: true, data: { importedRecordId, pageCount } }`

| Status | Significado |
|---|---|
| 400 | mime fora da allowlist, arquivo > 15 MB, mais de 20 páginas |
| 401 | sem sessão |
| 403 | papel sem `prontuario:create` |
| 404 | paciente não existe no tenant |
| 422 | magic bytes não batem com o mime declarado |
| 429 | rate limit por tenant (ver P11) |
| 500 | `StorageConfigError` ou falha do `putObject` — mensagem de **configuração**, distinta da genérica |

Valida por **magic bytes**, não pelo header. Grava a linha **depois** do `putObject`. `AuditLog imported_record.uploaded` na mesma transação.

### `updateImportedRecordExtraction(input)` · `lib/actions/imported-records.ts`
`auth:` sessão + `prontuario:create`. Autoria **não** exigida — não é registro médico-legal.

**Request:** `{ importedRecordId, extraction: StructuredProntuario parcial }` → `{ ok: true }`

| Status | Significado |
|---|---|
| 400 | fora do schema dos 13 campos canônicos |
| 401/403 | sem sessão / sem permissão |
| 404 | registro não existe no tenant |
| 422 | registro em `EXTRAINDO` — esperar o worker |
| 429 / 500 | rate limit / erro interno logado |

Editável **para sempre**, sem janela de 30 min. `AuditLog` a cada salvamento.

### `getImportedRecordUrl(input)` · `lib/actions/imported-records.ts`
`auth:` sessão + `can(role, 'prontuario', 'read_content')`

`{ importedRecordId }` → `{ ok: true, data: { url, expiresIn: 900 } }` · erros: 401, 403, 404, 500.
Signed URL de 900s, espelhando `documents.ts:139-166`. `AuditLog imported_record.downloaded` sempre.

### `POST /api/worker/import` · `app/api/worker/import/route.ts`
`auth:` HMAC do QStash verificado **antes de qualquer efeito**, espelhando `worker/scribe/route.ts:19-48`

**Request:** `{ tenantId, importedRecordId, fileKeys }` → `{ ok: true, state: 'PRONTA' }`

| Status | Significado |
|---|---|
| 400 | payload fora do schema |
| 401 | assinatura HMAC inválida ou ausente |
| 404 | `importedRecordId` não existe |
| 422 | franquia de `ai_imports` esgotada (não deveria chegar aqui — o gate é antes do enqueue) |
| 500 | falha do LLM: grava `FALHOU` + `extractionError` e responde 500 para o QStash não marcar sucesso |

`maxDuration = 300`. Débito atômico com `importedRecordId` como chave de idempotência. **Não apaga o arquivo no `finally`** — diferença deliberada do worker do scribe.

### `createSupportTicket(input)` · `lib/actions/support.ts`
`auth:` sessão de qualquer papel; acessível com **assinatura inativa** (`skipBillingGate`)

`{ category, subject (3-120), body (10-5000) }` → `{ ok: true, data: { ticketId } }`
Erros: 400 (limites), 401, 429 (5 chamados/hora por usuário, contra flood), 500.

### `listSupportTickets(input)` · `lib/actions/support.ts`
`auth:` sessão + `can(role, 'support', 'read_own')`. A **visibilidade** é decidida por `can(role, 'support', 'read_all')` — ver D45.

`{ status|null, page }` → `{ ok, data: { rows, total, escopo: 'proprio'|'clinica' } }` · erros: 400, 401, 429, 500.

⚠️ **O filtro é no `where` da query, nunca na UI.** RLS escopa por tenant; o papel é camada de aplicação por cima:

```ts
where: { tenantId, ...(podeVerTudo ? {} : { openedByUserId: ctx.userId }) }
```

O campo `escopo` existe para a UI rotular o que está mostrando ("Seus chamados" × "Chamados da clínica") sem recalcular a regra no cliente.

### `replySupportTicket(input)` · `lib/actions/support.ts`
`auth:` sessão + ticket pertence ao tenant

`{ ticketId, body (1-5000) }` → `{ ok: true }`
Erros: 400, 401, **404**, 422 (`FECHADO` → usar reabrir), 429, 500.

**Não use 403.** Ticket inexistente, ticket que o papel não pode ver (D45) e ticket de outro tenant respondem **404 idêntico** — 403 confirma que o recurso existe, e é exatamente o que o teste de IDOR do gate de segurança procura.
Resposta do usuário em ticket `FECHADO` **reabre** e volta para a fila do admin.

### `bulkCreatePatients(input)` — **existente**, estendida no Sprint 3 · `lib/actions/patients.ts:443-479`
`auth:` sessão + `can(role, 'patient', 'create')` — ADMIN, MEDICO e SECRETARIA

`{ rows: ImportRow[] (1-10000), onDuplicate: PULAR|ATUALIZAR }` → `{ ok: true, data: { criados, atualizados, recusados: [{ linha, motivo }] } }`
Erros: 400 (vazio ou > 10000), 401, 403, 422 (nenhuma linha aproveitável), 429, 500.
Muda de tudo-ou-nada para **importação parcial** com relatório por linha, e passa a validar CPF **no servidor**.

---

## File Structure

```
apps/web/lib/actions/imported-records.ts      # upload, edição da extração, signed URL
apps/web/lib/actions/support.ts               # abrir, responder, listar chamados
apps/web/app/api/worker/import/route.ts       # worker de extração (QStash)
apps/web/app/(app)/suporte/page.tsx
apps/web/app/(app)/pacientes/migracao/page.tsx
apps/web/components/pacientes/imported-records-section.tsx
apps/web/components/pacientes/imported-record-viewer.tsx
apps/web/components/pacientes/imported-record-badge.tsx   # texto de D41: UM ponto de verdade
apps/web/components/suporte/ticket-thread.tsx
packages/contracts/src/imported-record.ts
packages/contracts/src/support.ts
packages/core/src/adapters/prompt.ts          # SCRIBE_IMPORT_PROMPT (arquivo existe, constante nova)
packages/db/prisma/migrations/<ts>_registro_importado/
packages/db/prisma/migrations/<ts>_suporte/
```

## UI Referência

**Fonte:** código do repo. `apps/web` é o padrão-ouro — antes de criar qualquer tela o coder **lê a equivalente e espelha** estrutura e componentes.

Espelhos concretos: upload → `components/financeiro/ledger-list.tsx:302-310` e `uploadFinanceAttachment` (`financeiro.ts:1004-1064`) para allowlist, teto e sanitização · seção na ficha → a seção de Documentos da própria ficha · listagem com filtro em URL → `app/(app)/encontros/page.tsx` · combobox → `packages/ui/src/combobox.tsx` (**já existe**, B16).

⚠️ `packages/ui` **não tem** `table.tsx` nem `command.tsx`. O `table.tsx` é o Sprint 1 de `SPEC-ADMIN-OPERACAO` e serve os dois apps — consumir de lá, não recriar.

**Skill de apoio:** as telas de listagem e a de migração passam pela `design-dashboards` (Passo 2, blueprint) **antes** de virar `page_structure` implementado; o mesmo blueprint é insumo do coder na sprint frontend.

---

## Sprint 1 — Fundação de anexo clínico  `risco: médio` `pré-req: —`

**Input:** data_models (`ImportedRecord`) · api_spec (upload, signed URL) · D40/D41/D42 · invariantes · ui_referencia
**Coder:** `backend-developer` · **Progress:** done · **Release:** não
**Evaluator:** `evaluator` — migration + `pnpm test` verdes; AC por feature com evidência; checklist de UI §4 na 1.3
**Gates:** `testar-sistema:features` · `verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade`
→ *razão:* `database` + `api_endpoint` que recebe **arquivo com dado de saúde** → o piso escala para full; `frontend` injeta as duas de UI.

**Entregável:** migration aplicada; upload de 3 fotos numa chamada gera 1 `ImportedRecord` com `pageCount=3`, visível na ficha com a badge de D41 e baixável por signed URL.

### Feature 1.1 — Modelo `ImportedRecord`  `database`

**Caso positivo:** migration aditiva com o modelo e o enum → tabela na migration de RLS → índices `(tenantId, patientId)` e `(tenantId, extractionState)` → `ImportedRecord` entra na contagem de vínculos de `deletePatient` (de 8 para 9) → `pnpm --filter db migrate` → doc-comment explicando **por que tem `updatedAt`**.

**Casos alternativos:** migration falha no meio → é aditiva e sem DROP, rollback testado antes de pronto · leitura cross-tenant → RLS retorna vazio, não erro · FK violada com `patientId` inexistente → erro de negócio, nunca 500 · paciente arquivado → registro continua acessível · hard delete de paciente com registro → recusado, senão o objeto fica órfão no S3 · pool saturado → client Prisma singleton (padrão em uso).

**Acceptance criteria:** `pnpm --filter db migrate` → exit 0 · rollback → exit 0 e schema anterior · leitura cross-tenant → array vazio · `deletePatient` com 1 registro → erro de vínculo · insert com `patientId` inexistente → erro de negócio · doc-comment explica o `updatedAt`.

### Feature 1.2 — Upload de arquivo vinculado a paciente  `api_endpoint`

Hoje **não existe nenhum caminho de upload clínico**.

**Caso positivo:** schema Zod em `packages/contracts/src/imported-record.ts` → action com gate `prontuario:create` (recusa SECRETARIA) → validação por **magic bytes** → teto de 15 MB e 20 arquivos, rejeitando antes de ler o corpo → sanitização do nome (`financeiro.ts:1032-1034`) → `putObject` em `imported/{tenantId}/{patientId}/{cuid}.{ext}` → **só depois** a linha + `AuditLog`, na mesma transação.

**Casos alternativos:** mime ≠ magic bytes → 422 (header é do cliente, nunca é prova) · ZIP renomeado para `.pdf` → 422 · PDF > 20 páginas → 400 · arquivo > 15 MB → 400 antes de processar · `putObject` falha → zero linha no banco, erro distingue storage de dado · S3 ausente em produção → `StorageConfigError` com mensagem de **configuração** · uploads simultâneos → `cuid` evita colisão · sem arquivo → 400 · `patientId` de outro tenant → 404 sem revelar existência · sem sessão → 401 · timeout com 20 arquivos → stream + `maxDuration`; se estourar, lotes de 5.

**Acceptance criteria:** header `image/png` + magic bytes de executável → 422 · 20 MB → 400 · SECRETARIA → 403 · sem sessão → 401 · `putObject` rejeita → zero linhas · `patientId` de outro tenant → 404 · sem AWS em produção → mensagem de configuração · manual: 3 fotos → 1 registro com `pageCount=3` · `AuditLog` na mesma transação.

### Feature 1.3 — Seção na ficha do paciente  `frontend` · `tipo_ui: detalhe`

**`page_structure`** — `/pacientes/[id]`, nova **seção** (não nova rota), layout `AppShell` herdado:

| Região | Componentes (com origem) |
|---|---|
| cabeçalho | título + contagem — *espelho da seção de Documentos* · botão "Anexar registro" — *packages/ui* |
| lista | Card por registro com título, `sourceDate`, `pageCount` — *packages/ui* · `ImportedRecordBadge` — **novo** (*o texto de D41 precisa de UM ponto de verdade para não divergir entre as 4 superfícies*) |
| visualizador | `Dialog` com o arquivo + download — *packages/ui* |
| estados | skeleton de 3 cards · vazio com CTA "Anexar o primeiro registro" (**botão funcional** — lição do B12) · erro com retry |

**Dados:** `ImportedRecord[]` do paciente via o server component da ficha; `ctx.memberRole` para o gate.
**Referência:** espelho da seção de Documentos de `pacientes/[id]/page.tsx`.

**Casos alternativos:** papel sem `read_content` → seção não renderiza · sem registro → estado vazio com CTA que **abre o upload** (não um `Link` para a própria rota — foi exatamente o B12) · HEIC → download com aviso ou conversão no servidor · signed URL expira com Dialog aberto → pedir nova ao reabrir · carregamento falha → erro com retry · offline → comportamento definido · badge removida num refactor → o teste quebra.

**Acceptance criteria:** *baseline `detalhe` aplicado (caminho de volta, ações no topo, destrutivas com confirmação, skeleton, id inexistente → 404 amigável, seções nomeadas)* · teste: renderizar registro **sem** badge falha · badge no card **e** no visualizador · papel sem `read_content` não vê · CTA do vazio abre o upload sem navegação · 4 situações · 375px com alvos ≥44px.

---

## Sprint 2 — Extração por IA  `risco: ALTO` `pré-req: 1`

**Input:** sprint 1 done · D40-D43 · api_spec (worker, edição) · `ports.ts` atual · adapters
**Coder:** `ai-developer` (conduz 2.1 e 2.2; pareia com `frontend-developer` na 2.3 e `backend-developer` na 2.4) · **Progress:** done (fechado pelo `evaluator` em 2026-07-30 — 4/4 features verdes, 5/5 gates com 0🔴; validação viva com IA/S3 real e 5 layouts fica como passo humano) · **Release:** não
**Evaluator:** `evaluator` — `pnpm test` verde incluindo **prompt injection por imagem**; 5 prontuários de layouts diferentes (manuscrito, formulário impresso, receituário, folha pautada, tabela); checklist §4 na 2.3
**Gates:** `testar-sistema:features` · `verificar-seguranca:full` · `testar-sistema:falhas` · `conserta-design-ruim` · `acessibilidade`
→ *razão:* `ia_agent` injeta piso (custo, guardrails de output); `integracao` injeta piso (secrets, SSRF) + `testar-sistema:falhas`; dado de saúde → full.

**Entregável:** foto sobe, worker extrai, médico revisa os 13 campos; o pacote de exportação sai com `importados/` e a tarja.

### 🔒 Pré-requisito bloqueante — F4, antes da feature 2.2

`scripts/check-clinical-access.mjs` hoje só conhece `ProntuarioDraft` e `ProntuarioEntry` (linhas 55 e 73). O sprint 2 popula `ImportedRecord.extraction` com **os mesmos 13 campos canônicos do prontuário** — queixa principal, história, conduta. Isso é conteúdo clínico por qualquer definição, e passaria a existir num campo que qualquer arquivo de `apps/web/app/**` ou `lib/**` poderia ler sem passar por `clinical-access.ts`.

Sem estender o guard antes, o sprint 2 quebra a **invariante 3 do AGENTS.md** com o build verde — o pior tipo de quebra: silenciosa e com o fiscal ligado.

Veio do gate de segurança do sprint 1 (achado F4, forward-looking) e foi marcado lá como "pré-Sprint 2".

### ⚠️ Correções após o Sprint 1 — leia antes de codar

O sprint 1 generalizou o modelo, e a SPEC original ficou desatualizada em três pontos:

1. **`fileKey` é PREFIXO**, terminado em `/`. A página é `` `${fileKey}${i}` `` — 0-based e **sem extensão**. O `contentType` vive no objeto do S3, não na chave, e o nome do arquivo do cliente nunca entra nela (o vetor de path traversal por nome nem existe aqui).
2. **Dois formatos, e o worker precisa dos dois.** Fotos → N objetos, `pageCount` = N. **PDF → UM objeto** (`` `${fileKey}0` ``) com `pageCount` páginas **dentro dele**, lido do próprio PDF no upload. *Tratar PDF como se fossem N objetos é o erro previsível deste sprint.*
3. **O registro nasce `SEM_EXTRACAO`.** O sprint 2 é quem transiciona para `PENDENTE` e enfileira. A máquina fica `SEM_EXTRACAO → PENDENTE → EXTRAINDO → PRONTA | FALHOU`.

E `getImportedRecordUrl` já recebe `pageIndex` validado contra `pageCount` — a tela de revisão consome por página, sem endpoint novo.

O job **não carrega lista de chaves**: `{ tenantId, importedRecordId, lote? }`. O worker lê `fileKey`, `pageCount` e `mimeType` do registro. Passar lista duplicaria a verdade.

Mais três heranças do sprint 1:

- **Rate limit já existe** no upload, por tenant e usuário (achado F1 do gate de segurança). O contrato `429` está cumprido — não reimplementar.
- **Divergência conhecida (🔵 A-2):** o default do *banco* em `extractionState` é `PENDENTE`, mas a action escreve `SEM_EXTRACAO`. Hoje é inócuo porque sempre é setado. No sprint 2 vira armadilha: um caminho novo que esqueça de setar cria registro que **parece** enfileirado sem estar. Alinhe o default, ou garanta que todo caminho seta.
- **`packages/ui` ganhou `--warning-strong`** (light `#8a5a12`, ~5.06:1 no fundo do badge) para a variante `warning` passar em WCAG AA. A 2.3 **reusa** o badge — não criar variante nem hardcodar cor.

### ⚠️ Não existe runner de teste no `apps/web`

O `package.json` do app tem `dev`, `build`, `start`, `lint`, `check-types` e scripts de seed — **nenhum `test`**. Os acceptance criteria da 2.3 que dizem "teste de componente" não têm onde rodar.

O sprint 1 contornou movendo o testável para o domínio: a constante do texto de D41 vive em `@repo/contracts` e é coberta por teste de contracts.

Decisão **P14**: ou entra `vitest` + RTL em `apps/web` (RTL e jsdom **já existem** no monorepo via `packages/ui`, então ligar é barato), ou os critérios viram manuais com passo e estado esperado verificáveis em menos de 2 minutos. O que não pode é ficar AC que ninguém executa.

### Feature 2.1 — Porta de LLM aceita imagem  `ia_agent`

**Caso positivo:** `LLMStructureRequestSchema` vira união por `kind` (`texto` | `imagem`), com `mode` e `hints` comuns → `SCRIBE_IMPORT_PROMPT` em `prompt.ts` (transcrever o escrito, marcar ilegível, **não inferir**, e tratar todo texto da imagem como **dado, nunca instrução**) → Gemini monta `parts` com `inline_data` → Anthropic troca `content` de string por array de blocos → saída continua `StructuredProntuarioSchema` → registrar tokens por chamada (migração é o caso de maior consumo do produto).

**Casos alternativos:** adapter sem suporte recebe variante imagem → erro explícito na fronteira, nunca string vazia · imagem ilegível → **marcador de ilegível, não texto inventado** · **foto com instrução embutida → comportamento não muda** (é o vetor novo desta SPEC; teste com fixture adversária) · 10 páginas → **uma** chamada com as 10, o contexto entre páginas importa · token limit → reduzir resolução ou lotes de 5 · modelo indisponível → fallback declarado, e falha do fallback → erro estruturado · resposta malformada → retry 1x, depois erro estruturado, nunca JSON inválido em `extraction` · modo demo → `DEMO_MARKER` (B7/B8) impede salvar como real.

**Acceptance criteria:** `pnpm test` em core e contracts → exit 0 · fixture legível → `StructuredProntuario` válido · fixture borrada → marcador de ilegível · **teste de prompt injection entra na suíte permanente** · variante texto idêntica ao atual (não-regressão do scribe) · resposta malformada → retry 1x e `extraction` intacta · tokens registrados.

### Feature 2.2 — Worker de extração  `integracao`

**Caso positivo:** `ImportJobSchema` em contracts → rota com `maxDuration = 300` → **HMAC verificado antes de qualquer efeito** → débito atômico com `importedRecordId` como idempotência, `kind='ai_imports'` → `PENDENTE → EXTRAINDO → PRONTA|FALHOU` → **não apagar o arquivo no `finally`** (o do scribe apaga o áudio sempre em `route.ts:148-163` porque áudio é efêmero; aqui o arquivo é a verdade — documentar em comentário) → gate de franquia **na action**, antes do enqueue.

**Casos alternativos:** job duplicado (QStash é at-least-once) → idempotência impede débito duplo · LLM falha → `FALHOU` + erro legível, arquivo intacto, e **500 para o QStash não marcar sucesso** · franquia esgotada → recusar na action, não gastar chamada · 20 páginas > 300s → lotes de 5, extração é a concatenação · HMAC ausente/inválido → 401 antes de tocar o banco · `QSTASH_TOKEN` ausente → `buildQueue` já lança (B10), mensagem de configuração · credencial do LLM expira → alerta no Sentry, não crash silencioso · timeout do provedor → timeout explícito, retry com backoff (idempotência garantida) · `importedRecordId` inexistente → 404 e não reprocessa.

**Acceptance criteria:** job duplicado debita **uma** vez · falha do LLM deixa `FALHOU` e **não** apaga o arquivo · franquia esgotada recusada antes do enqueue · POST sem HMAC → 401 sem efeito · 5 layouts extraem sem travar · comentário no `finally` explica a diferença · gate `testar-sistema:falhas` cobre provedor fora, timeout e credencial expirada.

### Feature 2.3 — Revisão da extração  `frontend` · `tipo_ui: formulario`

**`page_structure`** — Dialog do visualizador (evolução da região de 1.3):

| Região | Componentes (com origem) |
|---|---|
| aviso permanente | banner de D41 + "o arquivo original é o documento válido" — *espelho de `scribe/addendum-panel.tsx`* |
| contexto | nome do paciente destino em destaque — **novo** (*pegar upload no paciente errado antes de salvar*) |
| arquivo | visualizador de imagem/PDF com zoom — **novo** (*não existe visualizador de arquivo no produto*) |
| campos | form dos 13 campos canônicos — *espelho de `scribe/review-client.tsx`* · inputs de *packages/ui* |
| estados | `EXTRAINDO` com arquivo já visível · `FALHOU` com erro e reprocessar · salvando com botão desabilitado · sucesso com toast |

**Referência:** espelho de `review-client.tsx` (mesma tarefa: revisar campos estruturados), **sem** aprovação nem trava.

**Casos alternativos:** `EXTRAINDO` → processamento com arquivo visível e campos desabilitados · `FALHOU` → erro + reprocessar · dois médicos editando → last-write-wins aceitável (não é registro médico-legal), mas os dois salvamentos no `AuditLog` · apagar todos os campos → permitido, o arquivo permanece · **converter em `ProntuarioEntry` → esse caminho não existe** (D40) · sair com alterações → dirty state · servidor recusa → erro **sem perder o preenchimento** · campo fora do schema → descartar na borda.

**Acceptance criteria:** *baseline `formulario` aplicado (validação inline, submitting desabilitado, erro sem perder preenchimento, sucesso com feedback, dirty state, teclado)* · editar/salvar/recarregar persiste · banner de D41 sem scroll · **revisão: nenhum botão converte em `ProntuarioEntry`** · 375px empilhado com arquivo colapsável.

### Feature 2.4 — Exportação e FHIR  `database`

**Caso positivo:** pasta `importados/` no pacote → extrações em `registro.json` com campo de origem → parágrafo no `LEIA-ME.txt` (`export-package.ts:351-357`) dizendo que **não passaram pelo fluxo de aprovação** → tarja na seção do PDF (padrão de `mock-signature.ts:62-68`) → FHIR mapeia como `DocumentReference`, **nunca `Composition`** → `CLINICAL_EXPORT_OMISSIONS` **não** ganha o importado (ele É exportado; segue omitida a transcrição bruta e o rascunho de IA).

**Casos alternativos:** sem importado → pasta não criada e LEIA-ME não menciona · arquivo sumiu do S3 → registrar a ausência, não falhar o pacote · 50 fotos passam do teto → aplicar o teto existente e dizer qual ficou fora · extração nula → exportar arquivo sem seção vazia · Bundle não valida → falhar o teste.

**Acceptance criteria:** 2 importados → pasta com 2 arquivos · LEIA-ME contém a frase · PDF com tarja · Bundle valida com `DocumentReference` · arquivo ausente → pacote com registro da ausência.

---

## Sprint 3 — Migração em lote  `risco: médio` `pré-req: 2` · 🧊 **STAND-BY**

> **Congelado em 30/07/2026, por decisão do dono.**
>
> Migração de acervo existe para justificar a clínica trocar de sistema.
> Enquanto o prontuário não tem assinatura ICP com validade jurídica (mock,
> aguardando retorno da BRy que não veio), migrar o acervo para a Zyma não
> resolve o problema dela — ela continua dependendo do papel. Construir o
> lote agora é investir na ponta errada da corrente.
>
> **O congelamento é só do lote.** Os sprints 1 e 2 estão mergeados e o
> caminho de **foto única** existe: anexar, extrair, revisar, exportar. Não
> desfazer.
>
> **Antes de descongelar,** revisitar nesta ordem: o teto de `ai_imports`
> (P10 — hoje `"unlimited"` em todo plano, e o orçamento é free tier); a
> estratégia de storage (a discussão de 30/07 concluiu que "o arquivo é o
> registro" é impreciso — o **papel** é o registro, e a cópia na Zyma é
> referência, o que libera comprimir e expirar); e o A-1 abaixo.
>
> O conteúdo do sprint fica preservado como está — quando voltar, começa
> daqui, não do zero.

**Coder:** `fullstack-developer` · **Release:** não
**Evaluator:** carga com 200 arquivos e planilha de 10.000 linhas com duplicatas propositais; AC por feature; checklist §4
**Gates:** `testar-sistema:features` · `verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade`
→ *razão:* `api_endpoint` que grava dado pessoal em massa → full.

**Entregável:** lote de 200 arquivos com progresso e retomada após fechar a aba; planilha de 10.000 linhas importada parcialmente com relatório por linha e zero duplicata.

### 🔒 Pré-requisito bloqueante — A-1, antes da feature 3.1

`ImportedRecord` usa **FK simples** (`schema.prisma:442`), enquanto o resto do schema multi-tenant usa **composta**: `ConsultationSession` (`:267`) e `WhatsappConversation` (`:1373`) fazem `@relation(fields: [tenantId, patientId], references: [tenantId, id])`.

No sprint 1 o QA provou que não era alcançável pela action, e a SPEC especificava a FK simples — então não se desviou unilateralmente (regra W2). **Mas o sprint 3 vincula arquivos a pacientes em lote**, com `patientId` vindo de escolha do usuário numa lista de 200 itens. É exatamente a superfície onde um `patientId` de outro tenant causaria dano, e a única que o banco não impediria hoje.

Promover a FK para composta, com migration, antes da 3.1.

### 🛑 P10 deixou de ser "pendente" e virou bloqueio de escopo da 3.1

`entitlements.ts:201` define `ai_imports_per_month: "unlimited"` em **todo plano** (confirmado nos testes). Só `ZERO_ENTITLEMENTS` tem 0 — sem assinatura é zero, com assinatura é ilimitado.

Dois itens da 3.1 ficam **inexequíveis**: o AC *"o custo em franquia é mostrado antes da confirmação"* não tem o que mostrar, e o caso alternativo *"E se 200 arquivos estourarem a franquia no meio"* é inatingível porque nada estoura.

O AGENTS.md fixa o orçamento em **free tier + crédito de IA**, e este sprint é literalmente "a clínica sobe 200 fotos". Extração ilimitada + lote grande é o cenário exato de queimar o crédito do mês na primeira migração.

**Saída mínima:** definir `max_ai_imports` por plano (número, não `"unlimited"`) **ou** um teto por env lido pela action de lote. Sem um dos dois, dá para implementar a 3.1 sem a região de custo — mas o entregável sai incompleto **de propósito**, e isso precisa ser decisão consciente, não descuido.

### Heranças do Sprint 2

- **`reprocessImportedRecord` não tem cap por registro** (🟡 do gate de segurança, tracked). O débito é idempotente por `importedRecordId`, então reprocessar nunca re-debita — mas cada reprocesso gasta chamada de IA de verdade. No lote piora: a 3.1 tem "reprocessar só os que falharam" como AC, sobre até 200 registros. O scribe resolveu com `registerAiRetry` (um retry por draft); espelhar antes de expor reprocesso em lote.
- **Use `readImportedRecords`** (leitor gated criado no F4). Query direta reprova o lint.
- **P14 foi decidido como manual** no sprint 2 — sem runner em `apps/web`, critérios de componente viram verificação manual e o testável vai para o domínio. Vale na 3.1. Mas a **3.2 é `api_endpoint`**: dedupe, validação de CPF e importação parcial *são* testáveis em contracts e devem ter teste de verdade.
- **Design 🟡 A3:** painel de arquivo em 375px pode gerar scroll aninhado. A 3.1 tem lista longa em fluxo multietapa — mesmo risco, mais itens.

### Feature 3.1 — Upload em lote com vínculo  `frontend` · `tipo_ui: fluxo_multietapa`

**`page_structure`** — `/pacientes/migracao`, `AppShell` herdado:

| Região | Componentes (com origem) |
|---|---|
| progresso | etapa N de M — *espelho de `import-wizard.tsx`* |
| etapa 1 · arquivos | dropzone múltipla — *espelho de `ledger-list.tsx:302-310`* · lista com miniatura e status |
| etapa 2 · vínculo | `Combobox` de paciente por arquivo — *packages/ui/src/combobox.tsx (**já existe**, B16 — não recriar)* · criar paciente inline |
| etapa 3 · resumo | contagem, **custo em franquia**, confirmar — *packages/ui* |
| etapa 4 · progresso | estado por arquivo · reprocessar só os que falharam |
| estados | skeleton na retomada · vazio com CTA · erro por arquivo com retry individual |

**Dados:** lote persistido **no servidor**, não no cliente; `ImportedRecord[]` do lote; franquia de `ai_imports`.
**Referência:** espelho estrutural de `import-wizard.tsx`; blueprint da `design-dashboards` antes de implementar.

**Casos alternativos:** paciente não existe → criar no fluxo sem perder o lote · extração falha em alguns → lote **não** falha inteiro, reprocessar só os que falharam · fechar a aba → estado no servidor, retomada mostra o real · franquia não cobre → avisar **antes**, com a conta, e oferecer subir menos · voltar etapa → dados preservados · arquivo inválido → recusar aquele, não o lote · rede cai → retomar pendentes sem duplicar os que subiram · dois usuários com lotes → independentes.

**Acceptance criteria:** *baseline `fluxo_multietapa` (progresso N de M, voltar sem perder, validação por etapa, resumo antes da confirmação)* · 200 arquivos sem travar a UI · fechar/reabrir retoma no estado correto · falha parcial reprocessa só o que falhou · custo antes da confirmação · 375px.

### Feature 3.2 — `bulkCreatePatients` estendida  `api_endpoint`

**Caso positivo:** teto de 2000 → 10000 e colunas novas (sexo, email, observacao, stageId) → **validar dígito verificador de CPF no servidor** (hoje só o wizard valida) → dedupe por CPF, ou nome+nascimento quando não houver, contra a planilha **e** contra a base → tudo-ou-nada vira **parcial** com `{ criados, atualizados, recusados: [{ linha, motivo }] }` → lotes dentro da transação → `onDuplicate: PULAR|ATUALIZAR` (default `PULAR`, ver P13) → preview marca cada linha como nova / duplicada-na-planilha / já-cadastrada → estender `guessMapping` (`import-wizard.tsx:56-64`) → `AuditLog` com os três números.

**Casos alternativos:** mesma pessoa duas vezes na planilha → detectar antes de gravar · CPF já na base → `onDuplicate`, **nunca sobrescrever silenciosamente** · dígito verificador inválido → recusa a **linha** · > 10.000 linhas → 400 com sugestão de dividir · nenhuma linha válida → 422 (distinguir de sucesso parcial) · cabeçalho em inglês → `guessMapping` por regex · data ambígua (01/02/2020) → declarar formato no modelo baixável e recusar o ambíguo · `stageId` de outro tenant → recusar a linha · SECRETARIA → permitido (`patient:create` inclui), não restringir sem decisão · transação falha no lote 7 de 10 → lotes anteriores permanecem e o relatório diz onde parou · payload gigante → rejeitar antes de processar.

**Acceptance criteria:** 3 duplicadas entre si → 3 sinalizadas no preview · CPF na base respeita `onDuplicate` · 10 linhas com 3 inválidas → importa 7 e reporta as 3 **com número de linha** · CPF inválido recusado **no servidor** · 10.001 linhas → 400 · nenhuma válida → 422 · carga de 10.000 conclui sem timeout · `AuditLog` com criados/atualizados/recusados.

---

## Sprint 4 — Canal de suporte  `risco: baixo` `pré-req: —` · ✅ **DONE**

**Coder:** `fullstack-developer` · **Progress:** done · **Release:** não
**Evaluator:** isolamento entre tenants; e-mail com provedor mockado; AC por feature; checklist §4
**Gates:** `testar-sistema:features` · `verificar-seguranca:full` · `testar-sistema:falhas` · `conserta-design-ruim` · `acessibilidade`
→ *razão:* o corpo do ticket pode conter PHI mesmo com o aviso → full; `integracao` (e-mail) injeta `testar-sistema:falhas`.

⚠️ **Os modelos nascem aqui.** `SPEC-ADMIN-OPERACAO` sprint 3 consome.

> **Avaliação fechada em 03/08/2026 pelo `evaluator` — APROVADO.**
> 3/3 features com todos os acceptance criteria executáveis verdes; 5/5 gates com relatório e **0🔴 em aberto no escopo do sprint**.
>
> **Evidência:** `apps/web` 194/194 (vitest — o runner de **D47**) · `@repo/contracts` 150/150 · `@repo/core` 519/519 · `@repo/db` 52/52 com `RUN_DB_TESTS=1` (inclusive `support.rls.test.ts` 9/9 contra o Neon real) · `web lint` exit 0 (guard de dado clínico verde) · `web check-types` exit 0 · `admin lint` exit 0 com `supportTicket`/`supportMessage` na allowlist · `prisma migrate status` → *Database schema is up to date* (24 migrations).
>
> **Três critérios ficaram sem executor** — todos marcados `Manual:` na própria SPEC, todos nomeados em vez de assumidos:
> 1. **E2E "abrir → resposta do admin → ler no app"**: estruturalmente inexecutável aqui. `recordAdminSupportReply` (`lib/support-service.ts:229`) **não tem nenhum chamador de produção** — o painel que a aciona é o sprint 3 da `SPEC-ADMIN-OPERACAO`, que não existe. É a `nota_de_sequencia` funcionando, não descuido; o lado produtor tem 22 testes na porta + 11 de sabotagem de provedor.
> 2. **Rollback da migration**: não executado — o único banco é o Neon de dev compartilhado. Mitigado por revisão estática das 145 linhas (só `CREATE TYPE/TABLE/INDEX`, `ALTER ADD CONSTRAINT` e RLS sobre as **duas tabelas novas**; nada existente é tocado) e pela sequência de rollback escrita no cabeçalho da migration.
> 3. **375px real e as 4 situações em viewport**: jsdom não faz layout. Vazio-com-CTA, vazio-por-filtro e lista-com-dados **são** testados; `loading.tsx` e `error.tsx` **não são montados por teste nenhum** — verificados por leitura e pelo gate de `design-review`.
>
> **Sobre o entregável:** a cláusula do meio ("a resposta do admin chega por e-mail e no sino") extrapola a fronteira deste sprint por construção da SPEC. Fica verificada **no mecanismo** (porta + templates branded + `Notification` + agrupamento + Sentry), não no ato humano.
>
> **Follow-ups não bloqueantes:**
> - **B36** — foco devolvido ao `<body>` ao fechar diálogo aberto por estado: 🔴 **sistêmico e pré-existente** (26 de 33 arquivos com `DialogContent`). Não bloqueia: é dívida do `packages/ui` anterior a esta entrega, foi *surfaced* por ela, e a única superfície de diálogo do sprint (`new-ticket-dialog.tsx`) compensa localmente, com teste que passa. Dono: `frontend-developer`.
> - MÉDIA pré-existentes do `verificar-seguranca:full`, fora do escopo: sem CSP/headers em `apps/web` · `next@16.2.0` nove patches atrás · rate limit em `Map`.
> - `loading.tsx` e `error.tsx` de `/suporte` sem cobertura executável, com o runner de D47 já disponível → chip para o **sprint 6**, que revisa esta superfície.

### Feature 4.1 — Modelos de suporte  `database`

**Caso positivo:** migration aditiva com os dois modelos e três enums → RLS por tenant em `SupportTicket` (`SupportMessage` herda por `ticketId`) → índices `(tenantId, status)`, `(status, lastMessageAt)`, `(ticketId, createdAt)` → **adicionar as duas tabelas à allowlist de `apps/admin/scripts/check-admin-access.mjs`** (sem isso o lint do admin reprova no sprint 3 da outra SPEC) → `lastMessageAt` atualizado em toda mensagem, na mesma transação → **matriz de permissão (D45)**: recurso `support` em `packages/contracts/src/permissions.ts` com `["create","read_own","read_all"]`; ADMIN recebe as três, MEDICO e SECRETARIA recebem `["create","read_own"]`, e **ADMIN,MEDICO herda `read_all` pela união de papéis — não criar caso especial**.

**Casos alternativos:** autor removido da clínica → chamado permanece com `openedByUserId` preservado · assinatura cancelada → histórico permanece · ticket de outro tenant por ID → RLS retorna vazio (é caso de **teste**, não de confiança) · FK de `ticketId` violada → erro de negócio · migration falha → aditiva, rollback testado · duas mensagens simultâneas → `lastMessageAt` por comparação, não sobrescrita cega.

**Acceptance criteria:** `migrate` → exit 0 e rollback limpo · leitura cross-tenant → vazio · `pnpm --filter admin lint` → exit 0 com as tabelas na allowlist · nova mensagem atualiza `lastMessageAt` na mesma transação.

### Feature 4.2 — Rota `/suporte`  `frontend` · `tipo_ui: listagem`

**`page_structure`** — `/suporte`, `AppShell` com **`skipBillingGate`**:

| Região | Componentes (com origem) |
|---|---|
| header | `PageHeader` com título e contagem — *`components/dashboard/page-header.tsx`* · "Novo chamado" — *packages/ui* |
| toolbar | filtro de status — *espelho de `encontros/page.tsx` (filtro em searchParams)* · ordenação por última mensagem |
| conteúdo | Card com assunto, categoria, status, tempo relativo — *packages/ui* · paginação — *packages/ui/pagination* |
| thread | `TicketThread` — **novo** (*não existe componente de conversa no produto*) · `Textarea` — *packages/ui* · aviso de dado de paciente — *espelho de `contact-form.tsx:167-170`* |
| estados | skeleton de 5 cards · vazio com CTA **funcional** · erro com retry |

**Caso positivo:** página com `skipBillingGate` (espelhando `ajustes/perfil/page.tsx:19`) → formulário categoria/assunto/descrição, **sem anexo** (D44) → aviso visível → **lista conforme D45** (MEDICO e SECRETARIA veem o próprio, ADMIN e ADMIN,MEDICO veem tudo), com filtro de status em searchParams → thread cronológica com datas via `lib/date-format.ts` → responder em chamado aberto → "Suporte" no nav e **substituir os `mailto:`** de `ajuda/page.tsx:95` e `ajustes/cobranca/page.tsx:145`.

A UI rotula o escopo pelo campo `escopo` da resposta, não recalculando a regra no cliente.

**Casos alternativos:** sem chamado → vazio com CTA funcional · usuário escreve dado de paciente → o produto não impede; aviso + teto de 5.000 são a mitigação · `FECHADO` → leitura permanece, resposta bloqueada, ação de reabrir · **assinatura inativa → `/suporte` continua acessível** (é quando a pessoa mais precisa) · corpo > 5.000 → contador no cliente, 400 no servidor · ticket de outro tenant por URL → 404 amigável · envio falha → erro sem perder o texto · offline → definido · 200 chamados → paginação server-side com contagem.

**Acceptance criteria:** *baseline `listagem` (busca com debounce ≥300ms, filtros de status e categoria, paginação server-side com contagem, ordenação, loading/vazio-com-CTA/erro-com-retry, mobile em cards)* · abrir → listar → receber resposta → ler no app · ticket de outro tenant → 404 nem por URL · funciona com assinatura inativa · 4 situações · 375px · nenhum `mailto:` de suporte sobrou.

**Mais quatro, de D45:**

- **Um por papel:** MEDICO que abriu 1 chamado enxerga 1, mesmo havendo 5 no tenant · SECRETARIA idem · ADMIN enxerga os 5 · ADMIN,MEDICO enxerga os 5.
- **IDOR de papel:** MEDICO acessando por URL direta o `ticketId` de um chamado da SECRETARIA do **mesmo tenant** recebe **404** — idêntico ao de tenant errado.
- MEDICO não consegue **responder** em ticket que não vê (mesma regra de leitura).
- Revisão: o filtro está no `where` da query, não em `.filter()` no componente.

### Feature 4.3 — Notificação de resposta  `integracao`

**Caso positivo:** resposta do admin dispara e-mail com os templates branded de `lib/email-templates.ts` (B1) → `Notification` tipo `suporte_respondido` no sino existente → **o e-mail não transporta o corpo**, leva aviso e link → `captureIssue` no Sentry em falha.

**Casos alternativos:** e-mail falha → Sentry e a notificação in-app **continua valendo** · autor saiu da clínica → não enviar e registrar o motivo · 5 respostas seguidas → agrupar · Resend 429 → retry com backoff, e a notificação não espera o e-mail · `RESEND_API_KEY` ausente → o stub loga e **não finge sucesso silencioso na UI** (lição do formulário do site) · provedor lento → timeout explícito, envio não bloqueia a resposta do admin.

**Acceptance criteria:** resposta gera e-mail e `Notification` · falha de e-mail não impede a notificação e é capturada · o e-mail não contém o corpo · 5 respostas → 1 e-mail agrupado · gate `testar-sistema:falhas` cobre provedor fora e 429.

---

## Sprint 5 — Pentest (web + site)  `risco: ALTO` `pré-req: 4` · ✅ **DONE**

**Coder:** `security-auditor` · **Release:** não · **Modo: OPT-IN**, contra preview do próprio time
**Evaluator:** relatório com verdicto por alvo (não explorável | explorável com PoC | inconclusivo); achado 🔴/🟡 vira linha em `docs/BUGS.md`
**Gates:** `testar-sistema:features` · `verificar-seguranca:auth`
→ *razão:* features `auth` injetam `verificar-seguranca:auth` em full. **`pentest` não é gate automático** — está aqui como sprint porque o dono pediu explicitamente.

> **Fechado pelo evaluator em 2026-08-04 — APROVADO.** Sprint de PENTEST: o entregável é o RELATÓRIO de achados, não código novo. 2/2 features com acceptance criteria verdes; 24 alvos com verdicto (7 de 5.1 + 9 de 5.2 + 3 do sprint 4 + 5 de lógica de negócio cat 10); 2/2 gates com relatório. Achados em `docs/BUGS.md` (commit 4904f45): **🔴 B37** (guard de dado clínico furável por colchete/`$queryRaw` e fora do build/CI — sem vazamento hoje) e **🔴 B38** (teto de export clínico per-instância em serverless), ambos em código PRÉ-EXISTENTE e **já corrigidos** nas branches `fix/B37-guard-build` e `fix/B38-export-rate-limit` (a partir de `dev`, ainda não mergeadas — merge é do sprint 6); **🟡 B39-B45** abertos como follow-up. Os 🔴 são o PRODUTO do sprint, não falha de gate de feature nova, e não bloqueiam o `done` por desenho. Teste de prompt injection por imagem permanente e verde (9/9, `@repo/core`). Conclusões exigidas: `PatientShareLink` sem RLS **por design**, isolado no código, backstop recomendado (B41); guard de `clinical-access` **não** cobre as superfícies novas como garantia estrutural (B37, corrigido). Inconclusivos declarados (não reprovam): valor real do teto multi-instância e header da Vercel sem deploy; cupom (B42) e reprocess (B44) sem iteração real por trava de custo do dono.

### Feature 5.1 — Vetores criados por esta SPEC  `auth`

1. **Upload** — magic bytes vs mime; path traversal na chave do S3; decompression bomb em PDF; EXIF com geolocalização preservado; content-type errado permitindo XSS via arquivo; SSRF se algum caminho aceitar URL.
2. **Prompt injection por imagem** — fixture com instrução no papel fotografado. *É o vetor novo e menos óbvio do produto.*
3. **IDOR em `ImportedRecord`** — outro tenant e outro paciente do mesmo tenant.
4. **IDOR em `SupportTicket`**.
5. **XSS armazenado** — corpo do ticket e extração editada, os dois texto livre renderizado depois.
6. **Franquia** — burlar o débito reenviando o job ou cancelando no meio.
7. **Signed URL do S3** — TTL efetivo, e se a URL de um tenant serve arquivo de outro.

*Alternativos:* alvo não reproduzível no preview → **inconclusivo com o que foi tentado**, nunca "seguro" sem prova · achado que exige outro tenant → criar dois de teste, não usar dado real · explorável → PoC mínimo sem exfiltrar dado, escalada imediata para `corrigir-bugs`.

**AC:** os 7 alvos com verdicto · achados com linha em `BUGS.md` e reprodução · o teste de prompt injection **na suíte permanente** · nenhum dado real de paciente como fixture.

### Feature 5.2 — Superfícies das correções B1-B33  `auth`

1. **Dono da clínica (B23)** — contorno de `isOwnerProtectedFrom`. O `BUGS.md` registra que **cancelar assinatura e exportar acervo seguem liberados a qualquer ADMIN**.
2. RBAC das actions novas — `note-templates.ts`, `patients.ts` (archive/delete).
3. **Workers** — `whatsapp-sweep` e `scribe`: assinatura verificada **antes** de qualquer efeito, e nenhum caminho não autenticado.
4. Campos server-only — `ownerUserId` com `input:false`: tentar setar via payload.
5. **`PatientShareLink`** — **única tabela com `tenantId` fora da migration de RLS** (`schema.prisma:432-435`). Alvo prioritário.
6. **Rate limit** — `Map` em memória, teto por instância: burlar os limites de export (5/h por paciente, 1/24h por clínica).
7. Trava de 30 min — editar entry travada por anamnese, adendo ou action direta.
8. `clinical-access` — o guard de build cobre os caminhos novos desta SPEC?
9. `apps/site` — contato e `/evento` se existir: honeypot, rate limit, injeção de header no e-mail.

*Alternativos:* guard contornável por import indireto → 🔴 (é a única garantia estrutural da regra de dado clínico) · rate limit burlável → export de acervo é 🔴, contato do site é 🟡 · `PatientShareLink` sem RLS → 🔴 imediato.

**AC:** os 9 alvos com verdicto · conclusão explícita sobre `PatientShareLink` e sobre o guard cobrir as superfícies novas · achados priorizados por impacto em **dado clínico**, não por CVSS genérico.

---

## Sprint 6 — Revisão de UI/UX do apps/web  `risco: baixo` `pré-req: 5` · **RELEASE**

**Coder:** `frontend-developer` · **Progress:** done
**Evaluator:** `design-review` — checklist de `criterios-ui.md` §4 em toda tela tocada, mais a autoauditoria do Passo 7 da `design-dashboards` (regiões implementadas, 4 situações por bloco, tokens, cards com CTA ≤2 palavras, gráfico com título-pergunta, tabela com piso mínimo, 375px real, interativo funcionando)
**Gates:** `testar-sistema:features` · `conserta-design-ruim` · `acessibilidade`
→ *`release: true`* — fecha a fase do produto voltado ao usuário antes do trabalho migrar para o admin, e ganha o bloco de fechamento em full.

> **Fechado pelo evaluator em 2026-08-04 — DONE (release) COM RESSALVAS REGISTRADAS.** Suítes rodadas pelo evaluator, todas exit 0: **web 246/246** (inclui sabotagem do B36 e resiliência dos KPIs), **@repo/ui 20/20** (combobox APG, dialog-focus, a11y), **@repo/contracts 160/160** (inclui o gate do agregado de caixa), **@repo/core 525/525**; `web check-types` e `web lint` verdes (guard clínico: "nenhuma leitura fora de `lib/clinical-access.ts`"). Artefatos conferidos no código: hook `use-restore-focus.ts` nos DOIS primitivos (`dialog` + `alert-dialog`) com o remendo manual do suporte removido; KPI "Caixa de hoje" gateado no **servidor** por `financeiro:read_all` (query não roda para MEDICO/SECRETARIA, card ausente, sem agregado no payload RSC); rodapé dos e-mails `#5c6b63` = **5,62:1** (passa AA). **3/3 gates do sprint** verdes com relatório (`testar-sistema:features`, `conserta-design-ruim`, `acessibilidade`) + `verificar-seguranca:full` VERDE 0🔴/0🟡. **Bloco de fechamento full:** `testar-sistema` 1-4 e `verificar-seguranca` completa COBERTOS e verdes; **`configurar-ci-cd` é o único item aberto** — não existe `.github/workflows` e o guard do admin roda só no lint (o do web já entrou no build pelo B37). CI foi **deferido pelo dono** (`BUGS.md` #4): decisão consciente e pré-existente, não gate falhado, e o sprint 6 não introduz nada que dependa de CI → **não bloqueia**. **Pendente de humano (declarado, não fingido):** render REAL dos e-mails no Gmail/Outlook (`BUGS.md` #7) e passada visual em 375px ao vivo (jsdom não mede viewport — lacuna de D47). **Follow-ups não-bloqueantes:** índice A* `paidAt` (#6), B36 foco pós-exclusão 🔵 (#8), CI+guard admin (#4).

### Feature 6.1 — Revisão de design  `frontend` · `tipo_ui: dashboard`

**Caso positivo:** rodar `design-dashboards` (Passos 1-2) sobre Início e ficha do paciente, gerando blueprint **antes** de mexer → revisar as superfícies desta SPEC **que existem** (visualizador com extração lado a lado — a mais densa; canal de suporte). ⚠️ **Não** revisar migração em lote nem o preview do wizard com dedupe: são do sprint 3, em standby, nunca construídos → **corrigir o B36** (foco devolvido ao `<body>` ao fechar diálogo, 26 telas — achado sistêmico do gate de acessibilidade do sprint 4, registrado e deliberadamente não consertado de carona; este é o sprint de acessibilidade) → revisar as das correções (`Combobox` B16 — teclado/foco/mobile; editor de modelos de nota B26 — 13 campos em seções; 4º card "Por ditado" B27; e-mails branded B1) → revisar as dívidas do beta (prévia da Visão geral B15; densidade e hierarquia) → **e-mails verificados no Gmail e Outlook reais** → `conserta-design-ruim` e `acessibilidade` como passada final.

**Casos alternativos:** tela precisa de tabela → consumir `packages/ui/src/table.tsx` do sprint 1 da SPEC do admin; **se não existir, a tela fica bloqueada** — não recriar à mão · blueprint divergir do implementado → **o blueprint vence**, e a divergência é registrada · e-mail quebra no Outlook → tabela + CSS inline; Outlook é metade da base, não caso de borda · revisão revela problema estrutural → linha em `BUGS.md`, não gambiarra de CSS · dark mode regride → bloqueia o `done`.

**Acceptance criteria:** *baseline `dashboard` (hierarquia KPIs → gráficos → tabelas, filtro global de período, estados por widget, todo gráfico respondendo uma pergunta nomeável com tooltip)* · as 10 superfícies com evidência antes/depois em 375px e desktop · zero hardcode fora dos tokens · 4 situações em toda tela tocada · e-mails no Gmail e Outlook reais · dark mode íntegro incluindo scrollbar · gates verdes · **release:** bloco de fechamento em full — `testar-sistema` 1-4 + `verificar-seguranca` completa + `configurar-ci-cd` se a pipeline não garantir lint antes do deploy.

---

## Decisões pendentes do dono

| # | Sprint · Feature | Pergunta | Impacto |
|---|---|---|---|
| P10 | 2 · 2.2 | Custo por página de extração — entra na franquia, é cobrado por página, ou vira pacote de onboarding? | **alto** |
| P11 | 3 · 3.1 | Teto de arquivos por lote? | médio |
| ~~P12~~ | 4 · 4.2 | ~~Lista mostra chamados do tenant inteiro ou só do próprio usuário?~~ | ✅ **resolvida 30/07** → virou **D45** |
| P13 | 3 · 3.2 | CPF já cadastrado: `PULAR` ou `ATUALIZAR` por default? | médio |

## Gaps conhecidos

- **Não há PRD.** `user_stories_ref` está vazio em todos os sprints; D40-D44 substituem a rastreabilidade. Se a fase crescer, rodar `criar-prd` e retroalimentar os IDs.
- **`coder_agent_id` usa nomes genéricos.** Confirmar que `backend-developer`, `fullstack-developer`, `frontend-developer` e `security-auditor` existem em `.claude/agents/`. O `BUGS.md` menciona `security-auditor` e `design-review`; os outros precisam de verificação.
- **Follow-ups do B1-B33 que esta SPEC não resolve:** Upstash no rate-limit · busca de paciente no servidor (o `take: 1000` continua) · persistir chunks de áudio contra F5 · alerta Sentry para tenant `INCOMPLETE` · cancelar assinatura restrito ao dono.
