# SPEC — Zyma · apps/admin (operação) (v2.0 · rascunho)

> Fonte canônica: `SPEC-ADMIN-OPERACAO.json` · PRD: `docs/PRD-ADMIN.md` (cobre só o painel v1 — ver gaps)
> Escopo: lançamento de avisos, controle do suporte, controle de cupons, revisão de UI/UX e pentest do painel — mais a **fase de operação** (sprints 8 a 15): suspensão, linha do tempo, financeiro, custos variáveis, capital de giro e cobrança.
> `apps/web` e `apps/site` têm SPEC própria: `SPEC-WEB-SITE.json`. Contexto e inventário: `docs/DESIGN-ADMIN.md`.

⚠️ **Dependência dura:** o **Sprint 3** precisa de `SupportTicket` e `SupportMessage`, criados no **Sprint 4 de `SPEC-WEB-SITE`**. Sem eles não há o que operar. Rodar esta SPEC antes daquela deixa a fase parada.

---

## Princípios herdados

- **O admin não vê dado clínico.** O guard `apps/admin/scripts/check-admin-access.mjs` reprova o **lint** — não o build; `:45-46` declara isso — se qualquer arquivo importar `@repo/db` fora de `lib/business-data-access.ts`. Há 4 exceções registradas. **Toda tabela nova entra na allowlist.**
- **Auditoria é fail-closed.** `recordAdminAudit` roda *antes* de toda leitura e na mesma transação de toda escrita. Sem auditoria, sem dado.
- **`AdminUser` não tem `role`.** Todo admin tem os mesmos poderes. Vira dívida crítica quando entrar suporte (D53, DIV1).
- Entra o que alguém vai usar numa segunda-feira, não o que fica bonito num print.

## Quem roda o quê (convenção de avaliação)

O `evaluator` **executa** os acceptance criteria e **cobra** que os gates rodaram — mas não roda os gates nem conserta nada (`.claude/agents/evaluator.md:20-28`). Donos: `testar-sistema:*` → `qa-tester` · `verificar-seguranca:*` → `security-auditor` · `conserta-design-ruim` e `acessibilidade` → `design-review` + o coder de frontend.

Nos sprints 1 e 5 o `design-review` aparece como avaliador porque a entrega **é** visual — mas quem fecha o `progress` continua sendo o `evaluator`.

**Nenhum sprint entra em `review` sem `acceptance_criteria`**, e quem os escreve é o `product-manager` na **abertura** do sprint. A regra mora na **regra 3 do `AGENTS.md`** (vale para toda SPEC do projeto) — aqui fica só o ponteiro. Nesta SPEC: os sprints 12 e 13 abriram sem critério, e o 13 abriu assim **depois** de o 12 ter escrito a prescrição; os dois receberam critérios em 14/08, **escritos após a implementação**, e cada um declara isso em `origem_dos_criterios` — o `evaluator` os trata como prova mais fraca. O **sprint 14** é o primeiro a abrir com critério antes do código.

**Relatório de gate é arquivo:** `docs/gates/<sprint>-<gate>.md`. A convenção mora na **regra 2 do `AGENTS.md`** (vale para toda SPEC do projeto, não só esta) — aqui fica só o ponteiro. Índice do que existe e do que **não** existe: `docs/gates/README.md`. Só o **sprint 4** tem relatório retroativo; os sprints 1, 2, 3 e 7 fecharam sem artefato e a ausência ficou registrada em vez de fabricada.

## Decisões

| # | Decisão | Razão curta | Dono |
|---|---|---|---|
| **D50** | `Announcement` é modelo **global**, não reuso de `Notification`; entrega é fan-out na **leitura** | `Notification` (`schema.prisma:587-604`) é escopada a `tenantId` **e** `userId`, gerada por regra diária, sem autoria, janela, segmentação ou estado. Aviso global exigiria uma linha por usuário de cada clínica — e está sob RLS, fora do alcance do admin | Zyma 29/07 |
| **D51** | Cupom com **CRUD completo**, mas o Stripe continua sendo a verdade — **nenhuma tabela local** | Decisão do dono. Duplicar cupom no banco = duas fontes de verdade para algo que cobra dinheiro. **Preço:** herda o órfão de `plans.ts:188-211`, e aqui o órfão é um **desconto ativo invisível** | Zyma 29/07 |
| **D52** | `packages/ui/src/table.tsx` entra **antes** das telas | Três telas desta SPEC precisam de tabela, e a de clientes já reescreve `<table>` à mão (`clients-table.tsx:8`). O componente serve o `apps/web` também — o sprint 6 daquela SPEC depende dele | Zyma 29/07 |
| **D54** | **Qualquer `AdminUser` cria cupom** — RBAC não é antecipado | Com três sócios não há "menor confiança" para separar: o RBAC protegeria contra ninguém. As proteções que importam já estão no sprint 4 — auditoria com payload completo, desativar em vez de deletar, confirmação dupla, badge test/live, reconciliação de órfãos | Zyma 31/07 · resolve **P23** |
| **D55** | **Entra biblioteca de gráfico**, em `packages/ui`, com cores de série vindas de **token** | Trocar gráfico improvisado por lib depois de ter dez é retrabalho; entrar com dois é o momento mais barato. **Movido para o sprint 1** — mesma natureza do `table.tsx`, e evita introduzir dependência no meio de uma revisão de design | Zyma 31/07 · resolve **P20** |
| **D53** | RBAC **não** entra nesta fase, mas **bloqueia** a entrada da primeira pessoa de suporte | Hoje quem responde ticket também altera preço, concede entitlement e — do sprint 4 — cria cupom. Com três sócios é aceitável; com a primeira contratação, não | Zyma 29/07 |
| **D57** | **Filtros novos em `/clientes` NÃO entram no sprint 5** — viram **DIV8** com gatilho de volume. Do pedido de 06/08, o sprint 5 leva **só a contagem visível** | **(1) Natureza:** filtro por plano e período exige estender `ListClientsSchema` e a query — é fullstack num sprint com `design-review` de evaluator e zero gate de backend; é o mesmo erro que a `nota_de_sequencia` do sprint 1 evitou ao tirar o gráfico do sprint de design. **(2) Baseline:** 27 clínicas, uma página só — filtro que reparte 27 linhas em três grupos não resolve o que o olho resolve na mesma tela, e há forte suspeita de que o que ele sentiu como falta de filtro foi **não saber o tamanho da lista**, que o sprint 5 corrige. **(3) Custo conjunto:** tocam o mesmo arquivo do **B48** e da paginação com filtro, hoje feita **em memória** com `.slice()` — somar um segundo filtro **multiplica** o defeito. Os três andam juntos ou não andam | `product-manager` 06/08 · **proposta**, aguarda o dono |
| **D58** | A normalização de busca mora no **código**, não no banco — coluna `searchKey` derivada, preenchida por **extensão do Prisma Client** | Decisão do dono: centralizar no código. Três coisas fecham esse caminho: **(1)** o Prisma não tem regex para Postgres, e o `search` de full-text é preview e depende de dicionário no banco; **(2)** normalizar só o TERMO não resolve — a comparação acontece no banco contra o dado como está gravado, então `clinica` continuaria não casando com `Clínica`; os dois lados precisam estar normalizados; **(3)** o guard `check-admin-access.mjs` barra SQL cru no admin, e a solução com `unaccent` exigiria abrir exceção — enfraquecer o guard para melhorar uma busca é mau negócio. **Por que `$extends` e não hook:** o Better Auth escreve por `prismaAdapter(prisma)`, o mesmo cliente do `onboarding.ts` — a extensão cobre todos os caminhos de uma vez, inclusive os que alguém escrever depois sem saber da coluna. É a garantia do trigger, em TypeScript | Zyma 06/08 · **sprint 7** |
| **D60** | **`primeiraCompraApenas` é escolha por cupom — obrigatória, sem default.** `z.boolean()` sem `.default()`; payload sem o campo é 400, o rádio nasce sem preseleção e a etapa 2 mostra a escolha no resumo | Um `.default(false)` faria o **silêncio virar "aberto para todo mundo"** — e silêncio é justamente o estado de quem não pensou no assunto. Foi esse o mecanismo do **B42**. **É permanente:** `restrictions[first_time_transaction]` e `max_redemptions` do Promotion Code **não são editáveis** na API do Stripe (só aceitos no POST de criação; o `update` aceita `active` e `metadata`, mais nada) — cupom que nascer sem a trava fica sem ela **para sempre**, e a única correção é desativar e criar outro com código diferente. Por isso a decisão mora na **borda**, não em "ajustar depois". Registrada a pedido do `security-auditor`: sem ela, o próximo agente relê `stripe-admin.ts:813` como código a simplificar. **Ajuste de 09/08 — segunda metade da mesma decisão:** com `primeiraCompraApenas: false`, `maxRedemptions` passa a ser **obrigatório** (regra 3 do `superRefine`) — é a única barreira que sobra contra o replay. Com `true` continua opcional: a trava já contém o replay sozinha. Dos quatro cruzamentos **só `false`+sem teto reprova**. Não virou `D*` nova porque **não se re-decidiu nada** — é o princípio da própria D60 (silêncio não vira valor permissivo) aplicado um campo à direita, fechando o 🟡 que ela tinha deixado anotado como consequência | Zyma 09/08 · fecha o 🔴 do gate (`5819ce4`) |

| **D71** | O histórico de cobrança guarda faturas **pagas E tentativas que falharam** | A denúncia de cobrança dupla costuma vir de tentativa **recusada** e recobrada, e a recusada aparece como lançamento pendente no cartão do cliente. Só com as pagas, a tela mostra **uma** cobrança para quem está vendo **duas** — não explica o caso de uso que originou o sprint. Guardar só o que deu certo é guardar a metade que ninguém contesta. **Consequência de modelo:** derruba `stripeInvoiceId @unique` (mais de uma linha por fatura) e obriga a separar "tentativa recusada" de "cobrança duplicada" na tela, porque as ações são opostas — explicar × estornar | Zyma 14/08 · resolve a pendência do **sprint 14** |
| **D76** | A cobrança fica **separada** da linha do tempo | Palavras do dono: *"n é necessário colocar na timeline do cliente as cobranças, pode deixar separado até para facilitar a consulta ao longo do tempo ja que é uma parte mais sensível (envolve dinheiro)"*. A razão é de **sensibilidade**, e ela vem primeiro: dinheiro se consulta ao longo do tempo, e diluir as movimentações numa lista que também tem suspensão, troca de plano e resposta de suporte faria a consulta mais sensível do painel depender de garimpo. A razão técnica (a linha do tempo é cronológica e **não sabe agrupar**, e o critério 2 exige as linhas da mesma fatura juntas) vira consequência, não justificativa. ⚠️ **Separado ≠ escondido**: o alerta de duplicata continua no TOPO da ficha, fora das abas, porque o escopo manda a duplicata SALTAR | Zyma 15/08 · arbitra o ponto que o coder levantou ao entregar o **sprint 14** |
| **D72** | **O webhook escreve** o histórico de cobrança; a varredura por botão fica como conciliação de faturas pagas | O fato é um **evento**, não um estado: `invoices.list` devolve `paid` para a fatura que falhou e depois foi paga, e a tentativa recusada não está lá — reconstruí-la por varredura seria N+1 sobre `charges`/`payment_intents` e ainda chegaria depois do fato. ⚠️ **O argumento da D68 não vale aqui:** ele fala do livro-caixa, que não tem tenant; `TenantCharge` tem tenant e vive sob RLS — é o mesmo domínio em que o webhook já escreve. **Efeito colateral bom:** webhook é entrega autenticada por assinatura, não leitura por API, então o caminho das tentativas deixa de depender de `Invoices: Read`, que está pendurado no CNPJ | `product-manager` 14/08 · **não exige o dono** (arquitetura dentro de fronteira já decidida); o dono precisa **saber** que em produção o histórico nasce vazio |

> **A tabela acima não lista D56, D59 e as D61–D70** — todas existem só no `.json` canônico (`decisoes`). Defasagem do espelho, registrada aqui para não passar por "não existe". As mais citadas fora dela: **D67** (RBAC não é antecipado), **D68** (as quatro escolhas que abrem o Financeiro), **D69** (`CONTRATO_DIRETO`) e **D70** (regra de custo retroativa).

---

## Stack

| Tecnologia | Versão | Razão | Decisão |
|---|---|---|---|
| Next.js | 16.2.0 | mesma do web; app separado na porta 3002 com auth própria | — |
| Stripe SDK | em `apps/admin/lib/stripe-admin.ts` | cupom é criado e desativado direto na API; a verdade mora lá | D51 |
| packages/ui | workspace | o admin importa o **mesmo** `theme.css` do web (`globals.css` tem 6 linhas) e usa 15 dos 26 componentes; componente novo serve os dois apps | D52 |

---

## Data Models

```prisma
/// Aviso de plataforma. GLOBAL de propósito: sem tenantId (D50). RLS não se
/// aplica — a entrega é fan-out na LEITURA, o app resolve quais avisos valem
/// para o tenant. Mesma justificativa de AdminAuditLog, que também é global.
model Announcement {
  id               String   @id @default(cuid())
  title            String
  /// TEXTO PURO (D56). Nunca markdown, nunca HTML — vai renderizado no app
  /// de toda a base, e escapar por JSX é o que elimina o XSS na raiz.
  body             String
  /// Par OPCIONAL de link. Andam juntos ou nenhum dos dois. `linkUrl` é
  /// validada por `new URL()` e só aceita https: — barra javascript:/data:.
  linkLabel        String?
  linkUrl          String?
  kind             AnnouncementKind
  /// { tipo: 'TODOS' } | { tipo: 'PLANO', planos: string[] }
  /// | { tipo: 'STATUS_ASSINATURA', status: string[] }
  audience         Json
  startsAt         DateTime
  endsAt           DateTime?
  state            AnnouncementState @default(RASCUNHO)
  /// AdminUser.id. Sem cascade: a autoria sobrevive à remoção da conta,
  /// mesmo padrão de AdminAuditLog.
  createdByAdminId String
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt

  reads AnnouncementRead[]

  @@index([state, startsAt])
}

/// Só existe se P21 for SIM. Sem ela, o dispensar vive em localStorage.
///
/// ⚠️ ASSIMETRIA com Announcement (corrigida no sprint 2): TEM tenantId e ENTRA
/// na RLS. O aviso é global, mas a leitura dele guarda userId — dado de tenant.
/// O unique inclui tenantId porque o mesmo usuário pode ser membro de duas
/// clínicas, e sem ele o dispensar na segunda ficaria travado pela linha da
/// primeira, que a RLS esconde.
model AnnouncementRead {
  id             String   @id @default(cuid())
  tenantId       String // → organization.id (RLS)
  announcementId String
  userId         String
  readAt         DateTime @default(now())

  announcement Announcement @relation(fields: [announcementId], references: [id], onDelete: Cascade)

  @@unique([tenantId, announcementId, userId])
  @@index([tenantId, userId])
  @@index([announcementId])
}

enum AnnouncementKind  { NOVIDADE MANUTENCAO AVISO }
enum AnnouncementState { RASCUNHO PUBLICADO ARQUIVADO }
```

**Relações**

- `Announcement 1:N AnnouncementRead` — `onDelete: Cascade`
- `Announcement N:1 AdminUser` por `createdByAdminId`, **sem FK e sem cascade** — a autoria sobrevive à remoção da conta, mesmo padrão de `AdminAuditLog` (`schema.prisma:1469-1471`)
- `Announcement` **não** se relaciona com `organization` nem com `user` do web — é global e resolvido na leitura (D50)
- `SupportTicket` / `SupportMessage`: definidos em `SPEC-WEB-SITE`. Esta SPEC apenas **lê** e escreve mensagens de `authorType=ADMIN`.

**Alterações em modelos existentes:** nenhuma. Cupom não tem tabela (D51). `AdminUser` **não** ganha `role` nesta fase (D53).

**RLS:** `Announcement` é **global** e **não** entra na migration de RLS por tenant (D50) — não tem coluna de dono e não carrega dado de clínica nenhuma. Documentar no doc-comment para não parecer esquecimento, seguindo `AdminAuditLog` (`schema.prisma:1460-1463`).

`AnnouncementRead` **entra** (`ENABLE` + `FORCE` + policy `tenant_isolation`, migration `20260806000000_avisos`): ela guarda `userId`, que é dado de tenant. A assimetria é deliberada e foi **corrigida no sprint 2** — a versão original desta SPEC punha as duas fora, o que deixaria o `userId` de uma clínica legível pelo `zyma_app` de outra.

Ambas entram na allowlist do guard. E o `zyma_app` tem `SELECT` mas **não** tem escrita em `Announcement` (migration `20260806010000_announcement_revoke_app_write`): o `ALTER DEFAULT PRIVILEGES` de `20260721000001` concede DML a toda tabela nova, e sem o `REVOKE` o runtime do web publicaria aviso para toda a base sem passar pelo Zod, pela action nem pelo `AdminAuditLog`.

---

## API

Server actions do admin. **Toda** leitura passa por `lib/business-data-access.ts` — o único ponto autorizado a importar `@repo/db`. `auth` de todas: `requireAdminContext()` (sessão de `AdminUser` + 2FA TOTP ativo, fail-closed em `admin-context.ts:58-59`).

### `saveAnnouncement(input)` · `lib/actions/announcements.ts`

`{ id|null, title (3-120), body (10-2000), kind, audience, startsAt, endsAt|null }` → `{ ok, data: { id, clinicasAlcancadas } }`

| Status | Significado |
|---|---|
| 400 | título/corpo fora dos limites, `audience` malformada |
| 401 | sem sessão de admin ou 2FA inativo |
| 403 | **não se aplica** — não há RBAC no admin (DIV1) |
| 404 | `id` informado não existe |
| 422 | `endsAt` anterior a `startsAt` |
| 429 / 500 | rate limit / erro interno — **se a auditoria falhar, a escrita não acontece** |

`recordAdminAudit announcement.created|.updated` na mesma transação. Adicionar as ações ao union de `admin-audit.ts:35-48`.

### `publishAnnouncement(input)` · `lib/actions/announcements.ts`

`{ id }` → `{ ok, data: { clinicasAlcancadas } }` · erros: 400, 401, 404, 422 (já publicado ou arquivado), 500.
Retorna a contagem **antes** de confirmar, para a UI mostrar quantas clínicas recebem.

### `listSupportTickets(input)` · `lib/actions/support.ts`

`{ status|null, category|null, page, pageSize (1-200, default 50) }` → `{ ok, data: { rows, total } }` · erros: 400, 401, 429, 500.

**Ordenação padrão: mais antigo sem resposta primeiro.** Paginação **real no banco** — não repetir o `slice` em memória de `business-data-access.ts:231-250`. `recordAdminAudit support.listed` **antes** da query. **Nenhuma leitura de tabela clínica.**

### `replyToTicket(input)` · `lib/actions/support.ts`

`{ ticketId, body (1-5000), novoStatus|null }` → `{ ok: true }`

| Status | Significado |
|---|---|
| 400 | corpo vazio ou acima do teto |
| 401 | sem sessão/2FA |
| 404 | ticket não existe |
| 422 | **não se aplica** — admin responde em qualquer status |
| 500 | erro interno; **falha do e-mail não derruba a resposta** (vai para o Sentry) |

Cria `SupportMessage` com `authorType=ADMIN`, atualiza `lastMessageAt` e status na mesma transação, e dispara e-mail + `Notification` do lado do web (`SPEC-WEB-SITE` 4.3).

> ⚠️ **As quatro actions de cupom foram reconciliadas com o implementado em 09/08/2026** (sprint 4, fechamento). A régua de erro agora é **mecânica e vale nas quatro**: **502 é DELES** (falha do Stripe — rede, timeout, 5xx, credencial recusada) e **500 é NOSSO** (auditoria que não gravou, banco fora). O contrato anterior usava 502 na criação e 500 na listagem para a *mesma* causa, de modo que o código de erro dizia qual **função** quebrou em vez de **o quê**. Régua escrita em `coupons.ts:96-119`.

### `listCoupons(input)` · `lib/actions/coupons.ts`

`{ cursor?: string|null }` → `{ ok, data: { modo: 'test'|'live', rows, hasMore, nextCursor } }` · erros: 400 (cursor malformado), 401, 429 (teto **nosso**, 120/min por admin, **ou** rate limit do Stripe), **502** (erro **traduzido**, nunca a mensagem crua da API).

`rows`: `{ promotionCode, promotionCodeId, couponId, desconto, duracao, resgates, maxResgates, validoAte, ativo, origem, primeiraCompraApenas, criadoEm }`.

`modo` vem da chave, viaja no **mesmo payload** da lista (não em chamada separada — senão existe um instante com a tabela na tela e o badge ainda não, e é nesse instante que alguém clica) e é exibido **em destaque**.
**Paginação por cursor**, 20 por página: `cursor` é o **ID do último item** da página anterior (`starting_after`), nunca um número de página — o Stripe responde `has_more` e jamais contagem total. `recordAdminAudit coupons.viewed` **antes** da chamada (fail-closed).

### `createCoupon(input)` · `lib/actions/coupons.ts`

`{ code (3-40, A-Z0-9), percentOff|null, amountOffCents|null, duration, durationInMonths|null, maxRedemptions|null, redeemBy|null, primeiraCompraApenas, criadoEm }` → `{ ok, data: { couponId, promotionCode } }`

- **`primeiraCompraApenas: boolean`** — **obrigatório, sem default** (**D60**). Vira `restrictions[first_time_transaction]` e é **imutável** depois da criação.
- **`maxRedemptions: number | null`** — **obrigatório quando `primeiraCompraApenas === false`** (ajuste da **D60**, 09/08). Com a trava ligada continua **opcional**, `null` = sem teto. O **tipo não muda** (`number().int().min(1).nullish() → null`): a obrigatoriedade é **condicional** e vive no `superRefine`, não no campo. `max_redemptions` também é **imutável** no Stripe — teto que não nascer aqui não nasce nunca.
- **`criadoEm: ISO8601`** — obrigatório, carimbo do **cliente** (nasce ao confirmar a etapa 2). É material da chave de idempotência e a base da janela anti-replay (1h para trás, 5min para frente). **Não é a hora oficial da criação** — essa é o `createdAt` da `AdminAuditLog`.

| Status | Significado |
|---|---|
| 400 | **As três regras entre campos do `superRefine`**, todas bloqueadas no zod: (1) `percentOff` **e** `amountOffCents` juntos (ou nenhum dos dois); (2) `duration=repeating` sem `durationInMonths` — e o inverso, `once`/`forever` **com** ele; (3) **`primeiraCompraApenas: false` sem `maxRedemptions`** → `path: ['maxRedemptions']`, mensagem `COUPON_TETO_SEM_TRAVA_MSG` (constante exportada, a UI **importa** em vez de copiar). Mais: **`primeiraCompraApenas` ausente**; código fora de A-Z0-9. As duas primeiras são regras de **forma** (o Stripe recusaria de qualquer jeito); a terceira é de **risco** — o Stripe aceita a combinação de bom grado, e ela é o replay do B42 de volta sem limite |
| 401 | sem sessão/2FA |
| 409 | promotion code já existe (pré-checagem **ou** corrida na criação) — **traduzir**, não vazar a mensagem da API. Também `idempotency_error`: a mesma confirmação em voo, e a resposta manda **não repetir** |
| 422 | `redeemBy` no passado, ou `criadoEm` fora da janela — **antes** de tocar o Stripe |
| 429 | teto **nosso** (10 por 5 min, por admin e por ação) ou rate limit do Stripe |
| 502 | o Stripe recusou ou não respondeu na criação — nada foi criado do nosso lado |
| 500 | **Stripe criou mas a auditoria falhou → órfão.** É o **único** 500 desta action, e é o que a régua reserva para falha nossa. Registrar para reconciliação e devolver erro explícito dizendo que o cupom **pode** ter sido criado |

Cria com `metadata { origem: 'admin', adminUserId, criadoEm }` **no Coupon e no Promotion Code irmão** — é o que permite a reconciliação. São **duas escritas**, com `idempotencyKey` derivada e distinta por escrita. `recordAdminAudit coupon.created` com o payload **inteiro**.
⚠️ Quando o Coupon nasce e o Promotion Code falha, a trilha recebe **`coupon.creation_partial`** — literal **própria**, nunca `coupon.created`: reusar aquela faria o `couponId` entrar em `readCouponCreationIds()` e o cupom parcial **sumir** do cruzamento da reconciliação.

### `deactivateCoupon(input)` · `lib/actions/coupons.ts`

`{ promotionCode }` → `{ ok: true, data: null }` · erros: 400, 401, 404, 422 (já inativo — clicar duas vezes não devolve sucesso nas duas), 429, **502** (Stripe falhou na busca ou na desativação; **nada foi alterado**) e **500** (desativou no Stripe e a auditoria não gravou — menos grave que o órfão da criação, porque a porta ficou **fechada**, e a resposta diz que repetir é seguro).

Seta `active=false` no Promotion Code. **Nunca deleta o Coupon** — deletar afeta assinaturas que já o usam. A confirmação da UI diz explicitamente que quem já aplicou **mantém** o desconto. A trilha `coupon.deactivated` leva o **estado do cupom no momento** (`resgatesNoMomento`, `maxResgates`, `desconto`, `duracao`, `validoAte`, `modo`).

### `listOrphanCoupons()` · `lib/actions/coupons.ts`

`{}` → `{ ok, data: { orfaos, varreduraCompleta } }` · erros: 401, 429, **502** (Stripe), 500 (falha nossa — a leitura da `AdminAuditLog` caiu).

`orfaos`: `[{ couponId, promotionCode: string|null, criadoEm: string|null, tipo: 'sem_trilha'|'sem_codigo' }]`.

Lista cupons do Stripe com `metadata.origem='admin'` **sem** `coupon.created` correspondente no `AdminAuditLog`. É a mitigação **obrigatória** do cenário de órfão de D51.

⚠️ **A varredura tem dois lados**, não um:

| `tipo` | O que é | Urgência |
|---|---|---|
| `sem_trilha` | existe código de resgate e **não** existe linha de auditoria | **desconto ativo que ninguém registrou** — é o passo 5 de `createCoupon` falhando depois de o Stripe confirmar |
| `sem_codigo` | o Coupon nasceu e o Promotion Code **falhou** (criação parcial) | ninguém resgata (não há o que digitar no checkout), mas o cupom está na conta |

Achatar os dois num número só faria a tela dizer "2 órfãos" escondendo que **só um está sangrando**. O cruzamento é por `couponId` e **nunca** pelo código: código pode ser reaproveitado depois de uma desativação, e cruzar por ele casaria cupons diferentes — o falso **negativo**, que esconde órfão em vez de inventar um.

`varreduraCompleta: false` significa **teto de páginas atingido** (500 registros por lado — ver **DIV9**): lista vazia com varredura incompleta **não é** "não há órfãos", é "não olhei tudo", e a tela precisa dizer isso. É **leitura**, não correção — reconciliação automática é **DIV5**.

---

## File Structure

```
packages/ui/src/table.tsx                                    # D52 — serve os dois apps
apps/admin/app/(admin)/avisos/page.tsx
apps/admin/app/(admin)/avisos/_components/announcement-editor.tsx
apps/admin/app/(admin)/avisos/_components/announcement-preview.tsx
apps/admin/app/(admin)/avisos/loading.tsx
apps/admin/app/(admin)/suporte/page.tsx
apps/admin/app/(admin)/suporte/[ticketId]/page.tsx
apps/admin/app/(admin)/suporte/loading.tsx
apps/admin/app/(admin)/planos/_components/coupons-section.tsx
apps/admin/app/(admin)/planos/_components/coupon-editor.tsx
apps/admin/app/(admin)/planos/loading.tsx                    # AUSENTE hoje
apps/admin/lib/actions/announcements.ts
apps/admin/lib/actions/support.ts
apps/admin/lib/actions/coupons.ts
apps/web/lib/announcements.ts                                # fan-out na leitura, lado do usuário
packages/contracts/src/announcement.ts
packages/contracts/src/coupon.ts
packages/db/prisma/migrations/<ts>_avisos/
```

## UI Referência

**Fonte:** código do repo. Espelhos concretos: lista com filtro e paginação em URL → `clientes/page.tsx:42-43` · diálogo de edição com motivo obrigatório → `clientes/[tenantId]/_components/entitlement-editor.tsx` · badge de estado → `clientes/_components/status-badge.tsx` · shell → `(admin)/layout.tsx`.

✅ **Gráfico resolvido.** P20 virou **D55** em 31/07 e a lib entrou no **sprint 1** (done em 06/08): wrapper em `packages/ui`, variáveis de série no `theme.css` (light e dark), e os dois gráficos do Início já fora das `<div>` com altura calculada. A restrição que **sobra** é de cor e de motor: série vem de **token**, nunca literal, e **não se introduz uma segunda lib** — visualização nova usa o wrapper existente.

**Skill de apoio:** as telas desta SPEC passam pela `design-dashboards` (Passo 2, blueprint) — é literalmente um painel admin, o caso de uso central da skill. Mas **uma vez por redesenho de painel, não por sprint** (regra 6 do `AGENTS.md`, emendada em 09/08): ela desenha o **conjunto** das telas, e sprint que acrescenta seção a um painel já desenhado herda o blueprint em vez de refazê-lo. Por isso a skill está nos `gates` do **sprint 5** — que É o redesenho das 6 telas — e não nos dos sprints 1-4. O blueprint é insumo do coder, e o Passo 7 (autoauditoria) entra no evaluator.

---

## Sprint 1 — Fundação de design system: tabela e gráfico  `risco: baixo` `pré-req: —`

**Input:** ui_referencia · código atual de `clients-table.tsx` e dos dois gráficos de `(admin)/page.tsx` · `theme.css`
**Coder:** `frontend-developer` · **Progress:** done *(evaluator, 06/08/2026 — 2ª rodada)* · **Release:** não
**Evaluator:** `design-review` — clientes antes/depois lado a lado; checklist §4; teclado com `aria-sort`; slots de vazio e loading; 375px real; **dark mode nos gráficos**
**Gates:** `testar-sistema:features` 🟢 · `conserta-design-ruim` 🟢 · `acessibilidade` 🟢 — resultados e corroboração em `sprints[0].gates_resultado` do `.json`

> **Fechamento (06/08/2026).** Os dois motivos da reprovação de 04/08 estão fechados e reproduzidos: os três gates têm dono e resultado verde (dois com artefato durável em `docs/BUGS.md` — B48 e B49), e o estouro de 375px foi medido em zero nos dois temas com nome de 66 caracteres e slug de 61. Sete dos oito acceptance criteria passaram com evidência do evaluator. **Pendências que saem do sprint, não bloqueantes:** (1) o critério "lado a lado com o antes" continua **não executado** — o B47 já não bloqueia (corrigido em 05/08, migration aplicada), mas a verificação exige autenticar e capturar tela, e fica com **dono humano**; (2) achado novo 🟡 — token contíguo de ~28+ caracteres sem espaço nem hífen ainda estoura o card em 375px (falta `break-words`), **não alcançável na base real** (maior token hoje: 15 caracteres); (3) ~~`ui_referencia.restricao` e o sprint 5 continuam mandando "DECIDIR P20"~~ — ✅ **corrigido em 06/08** pelo `product-manager`.
>
> **O 8º critério fechou em 07/08/2026 — ✅ APROVADO pelo dono, autenticado no painel.** As capturas antes/depois (320, 375, 1024, 1280px) foram feitas na sessão do sprint 7 — a única diferença introduzida é `pageSize` 50→10 mais o rodapé de paginação, que passou a aparecer. O julgamento "igual ou melhor" é humano por definição do critério, e o veredito é: **ficou melhor**. Ver `sprints[0].avaliacao_fechada.veredito_humano` no `.json`. **8 de 8 acceptance criteria, sprint fechado sem pendência.**

> **Divergências arbitradas — textos já corrigidos (06/08/2026).** As três divergências que o evaluator arbitrou a favor da implementação foram aplicadas **no texto original**, não só no registro: o caso positivo e o caso alternativo de teclado da feature 1.1, o acceptance criterion de Enter/Espaço, a `UI Referência`, e a região de gráficos e o caso alternativo do sprint 5 — mais `docs/DESIGN-ADMIN.md` §5 e §7. O registro em `sprints[0].avaliacao_fechada.divergencias_arbitradas` do `.json` fica como **histórico**. **Quem ler aquilo não precisa corrigir de novo.**

> **Nota de sequência:** o gráfico (**D55**) estava previsto para o sprint 5, na revisão de design. **Movido para cá** — é a mesma natureza de trabalho (primitivo de design system em `packages/ui`), o mesmo coder, e evita introduzir dependência nova **no meio** de uma revisão. Quando o sprint 5 chegar, a ferramenta já existe e a revisão só usa.

**Entregável:** `packages/ui/src/table.tsx` consumido por `clients-table.tsx`, com a tela visualmente igual ou melhor e navegável por teclado. **Mais** o wrapper de gráfico em `packages/ui`, com as variáveis de série no `theme.css` (light e dark), e os dois gráficos do Início migrados das `<div>` para ele — **sem inventar visualização nova**, só trocando o motor.

**Sobre a lib (D55):** Recharts é a escolha natural — React, composicional, e aceita `var(--token)` direto em `fill`/`stroke`, que é o que garante o critério de cor. ⚠️ **Confirme no `peerDependencies` a versão que declara suporte a React 19 antes de instalar.** Alternativa equivalente: o padrão de chart do shadcn (wrapper fino sobre Recharts com CSS variables), que encaixa porque o design system já é Radix + cva + variáveis CSS.

**Critério inegociável:** cor de série vem de **token**, nunca literal. O AGENTS.md regra 6 proíbe hardcode de cor e o `conserta-design-ruim` reprova. Dark mode íntegro é acceptance criterion, não detalhe.

### Feature 1.1 — Tabela reutilizável  `frontend` · `tipo_ui: listagem`

**`page_structure`** — componente de biblioteca, não página:

| Região | Componentes (com origem) |
|---|---|
| API | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` — **novo** em `packages/ui` (*não existe, e três telas dos sprints 2-4 precisam; `clients-table.tsx:8` documenta a ausência*) |
| slots | estado vazio · skeleton com número de colunas correto |
| comportamento | cabeçalho fixo em lista longa · zebra sutil via token · alinhamento numérico à direita · linha clicável com foco visível · coluna ordenável expondo estado + `aria-sort` |

**Referência:** estrutura atual de `clients-table.tsx` como ponto de partida; blueprint da `design-dashboards` para o padrão de tabela rica.

**Caso positivo:** criar o componente → cabeçalho fixo e zebra por **token**, nunca cor literal → alinhamento numérico por prop, não classe no call-site → **linha inteira clicável por acionador NATIVO** (`<a>` ou `<button>`) na célula principal, com overlay estendendo o alvo à linha e foco visível no acionador — **nunca** `onClick` cru no `<tr>`, **nunca** `<tr role="button" tabIndex={0}>` (o evaluator mediu com axe-core: esse desenho produz `aria-required-children` e `aria-required-parent`, ambos **critical**). `<a>` quando a linha navega — é o caso de clientes, que preserva Ctrl+clique — e `<button>` quando dispara ação → coluna ordenável expõe estado e emite `aria-sort`, a ordenação em si é do call-site → **escolher um** padrão mobile abaixo de 640px (cards empilhados **ou** colunas secundárias colapsando) e **documentar no arquivo** → migrar `clients-table.tsx` sem regressão.

**Casos alternativos:** vazia → slot de vazio, não `<tbody>` em branco · carregando → skeleton com colunas corretas, não spinner de página · célula longa → truncar com `title` · teclado → Tab alcança o **acionador** da linha, que responde **conforme seu papel**: link por Enter, botão por Enter **e** Espaço (link não aciona por Espaço, por desenho do HTML — forçar quebra a expectativa de quem usa leitor de tela) · 200 linhas → cabeçalho fixo legível, scroll do container não da página · sem coluna ordenável → sem affordance de ordenação · dark mode → zebra e borda por token, legíveis · consumidor é o `apps/web` → **o componente não importa nada de `apps/`**, senão o build do pacote quebra.

**Acceptance criteria:** *baseline `listagem` aplicado ao call-site migrado* · clientes igual ou melhor lado a lado · 375px **sem scroll horizontal** · Tab alcança o acionador e ele responde conforme seu papel — link por Enter, botão por Enter e Espaço (**exigir Espaço de um link reprova a tela errada**) · `aria-sort` nas ordenáveis · slots renderizam · `grep 'apps/' packages/ui/src/table.tsx` → zero · dark mode íntegro · o padrão mobile está documentado no topo do arquivo.

---

## Sprint 2 — Lançamento de avisos  `risco: médio` `pré-req: 1`

**Coder:** `fullstack-developer` · **Progress:** done *(evaluator, 06/08/2026 — 2ª rodada; a 1ª devolveu)* · **Release:** não
**Evaluator:** migration + rollback verdes; `pnpm --filter admin lint` verde com a tabela na allowlist; teste de segmentação (clínica dentro e fora); checklist §4 nas features 2.2 e 2.3
**Gates:** `testar-sistema:features` · `verificar-seguranca:piso` · `conserta-design-ruim` · `acessibilidade`
→ *razão:* `database` injeta o piso. O aviso **não** carrega dado pessoal, então não escala para full — mas o corpo é renderizado no app de **toda a base**, o que faz do XSS armazenado o risco principal, e ele está no piso (área 3, injeção).

**Resultado dos gates (06/08/2026): os quatro 🟢.** `verificar-seguranca:piso` · `conserta-design-ruim` (B50, B52, B53) · `acessibilidade` na 2ª rodada (o 🔴 `aria-required-children` corrigido e o gate **revalidou**) · `testar-sistema:features` na **2ª rodada**: a 1ª ficou 🟡 CONDICIONAL porque as quatro correções R1–R4 entraram **depois** que ele rodou e nunca foram re-executadas — o evaluator devolveu o sprint por isso. Fechado com 36 testes novos que montam o editor e o diálogo de publicar, validados por mutação. Detalhe em `sprints[1].gates_resultado` e `sprints[1].avaliacao_fechada` no `.json`.

**O que o evaluator provou** (banco (um só: dev e prod são a mesma instância Neon) real, que estava vazio — 0 `organization`, 0 `AdminUser`): o `entregavel` inteiro, com duas clínicas descartáveis, uma dentro e uma fora do segmento; migration aditiva e aplicada; índice e assimetria de RLS conferidos no catálogo; **726 testes**, `lint` e `check-types` verdes nos cinco pacotes. E repetiu por conta própria duas mutações do `qa-tester` (`agendado = !aviso.noAr` → 2 vermelhos; remover `if (sujo)` → 4 vermelhos), restaurando os arquivos byte-idênticos.

⚠️ **O que ninguém executou:** a conferência **visual autenticada de `/avisos` em 375px**. Não é o 2FA nem o browser pane — o banco (um só: dev e prod são a mesma instância Neon) **não tem `AdminUser` nem clínica**, então não há conta com que abrir o painel. Precede um seed do ambiente; é insumo para o dono, não pendência de agente.

### Feature 2.1 — Modelo `Announcement`  `database`

**Caso positivo:** migration aditiva com o modelo, `AnnouncementRead` (P21 = sim) e os dois enums → `Announcement` **sem `tenantId` e fora da RLS**, `AnnouncementRead` **com `tenantId` e dentro dela** (ver "RLS" acima — a assimetria é o ponto) → índice `(state, startsAt)` para o fan-out ser barato → allowlist do guard → doc-comment explicando **por que** o `Announcement` não tem `tenantId` nem RLS, seguindo `AdminAuditLog` (senão parece esquecimento numa auditoria futura).

**Casos alternativos:** `endsAt` nulo → vale indefinidamente · `startsAt` futuro → agendado · admin autor removido → aviso permanece, sem cascade · audience sem clínica → publicar é permitido, a UI mostra 0 antes de confirmar · FK de `AnnouncementRead` violada → erro de negócio · migration falha → aditiva, rollback testado · fan-out lento com 100 avisos → o índice cobre; medir antes de otimizar mais.

**Acceptance criteria:** `migrate` → exit 0 e rollback limpo · `pnpm --filter admin lint` → exit 0 · doc-comment explica a ausência de `tenantId` e RLS · índice `(state, startsAt)` presente.

### Feature 2.2 — Tela de avisos  `frontend` · `tipo_ui: listagem`

**`page_structure`** — `/avisos`, shell do admin herdado:

| Região | Componentes (com origem) |
|---|---|
| header | `PageHeader` com título e contagem — *espelho de `clientes/page.tsx`* · "Novo aviso" — *packages/ui* |
| toolbar | filtro de estado — *espelho de `status-filter.tsx`* · filtro de tipo |
| conteúdo | `Table` — *packages/ui/src/table.tsx (sprint 1, **não recriar**)* · `Badge` — *espelho de `status-badge.tsx`* · paginação — *packages/ui/pagination* |
| editor | `Dialog` — *espelho de `entitlement-editor.tsx`* · inputs — *packages/ui* · `AnnouncementPreview` — **novo** (*o admin precisa ver como o usuário vê antes de publicar para toda a base*) |
| confirmação | `Dialog` com contagem de clínicas alcançadas — *packages/ui* |
| estados | skeleton de 5 linhas · vazio com CTA "Criar o primeiro aviso" · erro com retry — *espelho de `retry-button.tsx`* |

**Caso positivo:** "Avisos" no `NAV_ITEMS` de `admin-nav.tsx` — o nav vai de 3 para **4** → listar com estado, janela, audiência e alcance → editor com prévia → publicar mostra a contagem e exige confirmação → criar `avisos/loading.tsx` → `recordAdminAudit` em toda ação, com as 4 ações novas no union de `admin-audit.ts:35-48`.

**Casos alternativos:** corpo vazio → erro por campo, não alert · `endsAt` < `startsAt` → 422 · editar publicado → permitido, registrar e **avisar que quem já leu não vê a correção** · arquivar → some do app na hora, linha permanece · dois admins no mesmo aviso → sem lock otimista (DIV4), a segunda vence; registrar e **não simular garantia que não existe** · audiência de 0 clínicas → mostrar 0 e deixar publicar (pode ser intencional) · **corpo com HTML → escapar na renderização** (é o vetor de XSS de maior alcance do painel, sprint 6) · auditoria falha → escrita não acontece · sair com alterações → dirty state.

**Acceptance criteria:** *baseline `listagem`* · criar/agendar/publicar e ver no sino de uma clínica do segmento · clínica **fora** do segmento não recebe · agendado não aparece antes de `startsAt` nem depois de `endsAt` · **teste: corpo com `<script>` é escapado no lado do usuário** · `endsAt < startsAt` → 422 · toda ação no `AdminAuditLog` · 4 situações · 375px.

### Feature 2.3 — Entrega no `apps/web`  `frontend` · `tipo_ui: notificacoes`

**`page_structure`** — extensão do `NotificationsMenu` existente:

| Região | Componentes (com origem) |
|---|---|
| sino | `NotificationsMenu` — *`app-shell.tsx:598` (**existente**, estender e não substituir)* |
| item de aviso | visual distinto de notificação de clínica — **novo** (*aviso de plataforma e notificação de tenant têm urgência diferente e não podem parecer a mesma coisa*) · ação de dispensar |
| estados | sem aviso nem notificação → vazio já existente · carregando → skeleton do menu |

**Caso positivo:** criar `apps/web/lib/announcements.ts` resolvendo na **leitura** quais avisos valem para o tenant, por `state`, janela e `audience` (D50) → renderizar no menu existente com visual distinto → dispensar grava `AnnouncementRead` (se P21) ou `localStorage` → indicador de não lidas somando avisos e notificações.

**Casos alternativos:** 10 avisos ativos → mostrar os mais recentes e **não empurrar as notificações do tenant para fora** (a notificação da clínica é mais urgente que a novidade do produto) · sem dispensar → aviso que não some vira ruído, dispensar é requisito · resolução cara → a consulta é global e cacheável, medir antes · aviso arquivado com o menu aberto → some no próximo render, sem erro · nada a mostrar → reusar o vazio existente.

**Acceptance criteria:** *baseline `notificacoes` (indicador de não lidas, marcar como lida/todas, tempo relativo, vazio tratado)* · aviso aparece no sino da clínica do segmento · notificações do tenant **priorizadas acima** · dispensar persiste entre sessões · 375px.

---

## Sprint 7 — Busca, paginação e leitura da lista de clientes  `risco: médio` `pré-req: 1`

> **Roda ENTRE o sprint 2 e o 3.** A numeração é 7 só para não renumerar o que
> já existe. A ordem tem razão: a feature 3.2 (fila de suporte) tem **busca por
> assunto** no baseline, e com o **B48** aberto essa segunda busca nasceria com
> o mesmo defeito de acento — dois lugares com o mesmo bug e o dobro do custo.
> É o raciocínio da D55 sobre a lib de gráfico: fazer com um consumidor é
> barato, fazer com três é retrabalho. O sprint 2 não tem busca textual, então
> nada atrasa.

**Coder:** `fullstack-developer` · **Progress:** done *(evaluator, 07/08/2026 — 1ª rodada)* · **Release:** não
**Gates:** `testar-sistema:features` · `verificar-seguranca:piso` — a busca é
entrada de usuário chegando numa cláusula de comparação, então a área 3
(injeção) é o alvo. As skills de UI **não** entram: a única mudança visual é o
tamanho da página.

**Resultado dos gates (07/08/2026): os dois 🟢.** `testar-sistema:features` — 7
mutações, log com `LIMIT $13 OFFSET $14` e a contraprova sem `skip`/`take`;
achados A1 🟡 fechado, A2 🔵 → B59. `verificar-seguranca:piso` — 30 termos
hostis, `NFD` × `NFKD` documentado como parede; dois 🟡 **preexistentes do
sprint 1** (NUL e par substituto cortado ao meio) corrigidos no commit
`37d5589` com teste de regressão.

**Fechamento (evaluator, 07/08/2026):** 15 acceptance criteria executados
contra o banco de dev **real** e a função **real** — `clinica` × `clínica` =
13 e 13 com ids idênticos (era 11 × 10); CNPJ com e sem pontuação idem; `?q=%`
e `?q=_` = 0; varredura de todas as páginas com `status=ACTIVE` (35 linhas, 4
páginas de 10, e de novo com páginas de 3) sem perda nem duplicata; `LIMIT/
OFFSET` e `ORDER BY "createdAt" DESC, "id" ASC` lidos no log de query.
**Uma metade de critério NÃO foi executada:** a DDL de rollback — sem banco
descartável nesta máquina, e o Neon de dev não serve para isso. Em troca, o
catálogo prova que o `DROP COLUMN` é inócuo (coluna nula, sem default, sem
constraint, sem view/trigger/policy dependente, só o índice que cai junto) e
que as 22 linhas são 100% deriváveis. Detalhe em `sprints[6].gates_resultado`
e `sprints[6].avaliacao_fechada` no `.json`.

**Entregável:** buscar `clinica` acha as clínicas escritas com acento; buscar o
CNPJ sem pontuação acha; a lista mostra 10 por página; e paginar com filtro de
status não carrega mais a base inteira em memória.

### 7.1 · `database` — coluna `searchKey` preenchida no código (D58)

Migration aditiva com `searchKey String?` e índice. O normalizador vive em
módulo próprio e testável: nome e slug sem acento e em minúsculas, CNPJ
reduzido a dígitos, concatenados. **Cada parte tem tratamento próprio** —
aplicar o filtro de dígitos na string inteira apagaria o nome.

O preenchimento é por **`$extends` no `packages/db/src/client.ts`**,
interceptando `create`, `update` e `upsert` de `organization`. É o que cobre
todos os caminhos de uma vez: o Better Auth escreve por `prismaAdapter(prisma)`
— o mesmo cliente que o `onboarding.ts:57` usa.

**Casos alternativos:** nome **editado** → a chave se refaz (chave que só nasce
na criação mente a partir da primeira edição) · CNPJ nulo → sem `'null'` nem
espaço duplo · **`$extends` quebrando o tipo do cliente exportado** → recuo
registrado: normalizador chamado nos dois pontos de escrita conhecidos, com a
perda anotada no arquivo (volta a depender de ninguém esquecer) · `withTenant`
derivando do cliente → conferir que a extensão se propaga · migration contra o
banco compartilhado → aditiva, sem DROP, rollback testado.

### 7.2 · `api_endpoint` — busca contra a chave, paginação real

Um `contains` só, no lugar dos três `OR` de hoje. O termo recebe a mesma
normalização, e ganha a variante só-dígitos quando tem número — é o que faz o
CNPJ funcionar digitado de qualquer jeito. O **escape de curinga de LIKE** do
sprint 1 continua aplicado antes da comparação.

E o caminho com filtro de status deixa de cortar em memória. O desempate
`{ id: 'asc' }` continua nos dois caminhos: sem ele, `LIMIT/OFFSET` usa outro
plano de sort e a mesma linha fecha uma página e abre a seguinte — medido no
sprint 1 em 25 de 80 rodadas.

**Acceptance criteria:** `clinica` e `clínica` devolvem o mesmo conjunto · CNPJ
com e sem pontuação idem · `?q=%` devolve zero, não a base · varredura de todas
as páginas com filtro → zero perda e zero duplicata · `skip`/`take` no banco,
provado pelo log de query · a auditoria continua gravando o termo.

### 7.3 · `frontend` — 10 por página

**A razão registrada é rolagem, não velocidade.** Página menor não acelera a
busca: o banco varre o recorte inteiro de qualquer jeito, e o `LIMIT` só reduz
o que trafega e o que a tela desenha. Registrar a razão errada faria alguém
medir daqui a seis meses, não achar ganho e desfazer.

---

## Sprint 3 — Controle do suporte  `risco: médio` `pré-req: 7` + `SPEC-WEB-SITE 4.1`

**Coder:** `fullstack-developer` · **Release:** não
**Evaluator:** `pnpm --filter admin lint` verde (nenhuma tabela clínica); ordenação por mais antigo sem resposta; falha de e-mail não perde a resposta; checklist §4
**Gates:** `testar-sistema:features` · `verificar-seguranca:full` · `testar-sistema:falhas` · `conserta-design-ruim` · `acessibilidade`
→ *razão:* lê corpo de ticket, que **pode conter PHI** mesmo com o aviso do lado do usuário → o piso escala para full. `integracao` (e-mail) injeta `testar-sistema:falhas`.

🔒 **Bloqueado** por `SPEC-WEB-SITE` 4.1 — sem os modelos não há o que operar.

### Feature 3.1 — Leitura da fila e resposta  `api_endpoint`

**Caso positivo:** actions em `lib/actions/support.ts` → **toda** leitura por `business-data-access.ts` → `recordAdminAudit` **antes** da query (fail-closed) → ordenação **mais antigo sem resposta primeiro** → paginação **real** com `skip`/`take` (não repetir o `slice` em memória de `business-data-access.ts:231-250` — com 30 clientes ninguém nota, com 300 vira o B22) → `replyToTicket` cria a mensagem, atualiza status e `lastMessageAt` na mesma transação, e dispara e-mail + `Notification` → 5 ações novas no union de `admin-audit.ts`.

**Casos alternativos:** e-mail falha → ticket atualizado do mesmo jeito e falha no Sentry; **não perder a resposta por causa do provedor** · ticket inexistente → 404 · corpo > 5.000 → 400 · auditoria falha → leitura não retorna e escrita não acontece · fechar sem responder → permitido com confirmação · usuário responde depois de fechado → o web reabre e volta para a fila · dois admins respondendo → as duas mensagens entram em ordem; sem lock (DIV4), a UI mostra quem está atribuído · corpo com dado de paciente → o admin pode fechar e orientar, mas **não existe editar mensagem alheia** (é registro de conversa) · tenant cancelado → ticket continua na fila, marcado (P22) · rate limit do e-mail → retry com backoff, resposta já salva.

**Acceptance criteria:** `pnpm --filter admin lint` → exit 0 · fila ordenada por `lastMessageAt` ascendente entre os não respondidos · paginação usa `skip`/`take`, verificado pelo log de query · falha de e-mail mantém a mensagem e captura no Sentry · auditoria que falha impede a leitura · corpo de 5.001 → 400 · as 5 ações no union tipado.

### Feature 3.2 — Fila de chamados  `frontend` · `tipo_ui: listagem`

**`page_structure`** — `/suporte`, shell herdado:

| Região | Componentes (com origem) |
|---|---|
| header | `PageHeader` com contagem de abertos — *espelho de `clientes/page.tsx`* |
| toolbar | filtro de status — *espelho de `status-filter.tsx`* · filtro de categoria · busca por assunto |
| conteúdo | `Table` — *packages/ui (sprint 1)* · `Badge` — *espelho de `status-badge.tsx`* · destaque de SLA para >48h sem resposta — **novo** (*é o único sinal que evita o ticket esquecido*) · paginação — *packages/ui/pagination* |
| estados | skeleton de tabela · vazio dizendo **"está tudo respondido"** (não uma tabela vazia) · erro com retry |

**Caso positivo:** "Suporte" no nav — vai a **5** itens → colunas: clínica, categoria, assunto, status, tempo desde a última mensagem, responsável → filtros com estado na URL como `clientes/page.tsx:42-43` → destacar >48h sem resposta → criar `suporte/loading.tsx`.

**Casos alternativos:** fila vazia → "está tudo respondido" · 3 dias sem resposta → destaque visual · clínica cancelada → continua marcada (P22) · 500 chamados → paginação real, sem `slice` · filtro inválido na URL → cair em "todos" sem derrubar, como `clientes/page.tsx:37-40` já faz · dois admins no mesmo chamado → mostrar o atribuído; sem lock (DIV4), a UI **não promete exclusividade**.

**Acceptance criteria:** *baseline `listagem`* · fila abre ordenada por mais antigo sem resposta · >48h destacado · filtro e paginação na URL · `pnpm --filter admin lint` → exit 0 · 375px.

### Feature 3.3 — Thread e resposta  `frontend` · `tipo_ui: detalhe`

**`page_structure`** — `/suporte/[ticketId]`, shell herdado:

| Região | Componentes (com origem) |
|---|---|
| cabeçalho | voltar para a fila — *espelho de `clientes/[tenantId]/page.tsx`* · assunto, categoria, `Badge` · ações: mudar status, atribuir |
| thread | mensagens em ordem com autor e data — **novo** (*não existe componente de conversa em nenhum dos apps*) |
| resposta | `Textarea` + botão — *packages/ui* |
| contexto da clínica | plano, status de assinatura, cadastro, link para `/clientes/[tenantId]` — *espelho de `client-detail.tsx`*. **Nenhum dado clínico.** |
| estados | skeleton da thread · `ticketId` inexistente → 404 amigável · erro de envio **sem perder o texto** |

**Casos alternativos:** `ticketId` inexistente → 404 amigável · envio falha → erro **sem perder o texto digitado** · fechar sem responder → confirmação · 50 mensagens → rolagem com a mais recente visível ao abrir · contexto do tenant não carrega → **mostrar a thread de todo jeito** (responder importa mais que o contexto) · tentar renderizar dado clínico → o lint reprova; é garantia estrutural, não disciplina.

**Acceptance criteria:** *baseline `detalhe`* · responder chega ao usuário por e-mail e no app · falha de e-mail não perde a resposta · resposta do usuário em ticket fechado reabre · toda ação no `AdminAuditLog` · `pnpm --filter admin lint` → exit 0 · 375px.

---

## Sprint 4 — Controle de cupons  `risco: ALTO` `pré-req: 1`

**Escreve em cobrança real. É o sprint de maior consequência desta SPEC.**

**Coder:** `backend-developer` · **Progress:** **done** *(evaluator, 09/08/2026 — 1ª rodada; `review` até a verificação humana do mesmo dia)* · **Release:** não
**Evaluator:** criar cupom pela UI e conferir no Stripe com o metadata; aplicar num checkout de teste e ver o desconto; desativar e confirmar que quem já usa mantém; `repeating` sem `durationInMonths` recusado **antes** de chamar o Stripe; checklist §4
**Gates:** `testar-sistema:features` · `verificar-seguranca:full` · `testar-sistema:falhas` · `conserta-design-ruim` · `acessibilidade` — **os cinco verdes** (o de segurança foi 🔴→🟢: reprovou por reintroduzir o replay do **B42** e passou sobre `5819ce4`)
→ *razão:* `integracao` que **mexe em pagamento** → o piso escala para full sem discussão.

> ✅ **`done` em 09/08/2026 — a verificação humana rodou e o sprint passou.** Este bloco dizia que `review` não é `done`, e estava certo enquanto durou: os **sete** acceptance criteria `Manual:` exigiam **escrever numa conta real do Stripe**, coisa que nem o `qa-tester` nem o `evaluator` estavam autorizados a fazer, e marcar `done` teria sido assinar o entregável sem tê-lo visto. O dono rodou o roteiro **autenticado no painel, com a chave de teste**, e exerceu por **caminho real**: badge TEST na tela · criação pela UI com as **duas etapas** e os rádios **sem preseleção** · a regra nova da **D60** recusando teto em branco com `primeiraCompraApenas: false` · `metadata.origem=admin` no dashboard do Stripe · desconto num **checkout real de teste** · desativação refletida na lista · a reconciliação listando o órfão plantado **e não listando** o cupom legítimo · `coupon.created` e `announcement.created` na trilha com payload completo. Registro item a item em `sprints[3].avaliacao_do_evaluator.nao_executado` e o veredito em `.veredito_humano`, no `.json`.
>
> ⚠️ **O achado que vale mais que o critério do sprint: a auditoria foi confirmada do lado da ESCRITA pela primeira vez.** O `admin:audit-tail` mostrou que a `AdminAuditLog` de dev tinha **382 linhas e nenhuma de escrita** — o caminho de escrita **nunca** havia sido exercido ponta a ponta neste banco. Tudo que existia antes media o lado da **leitura** (fail-closed) ou usava dublê. Esta foi a primeira confirmação de que a **invariante 8 do `AGENTS.md`** ("sem `recordAdminAudit`, sem dado") vale nos **dois** sentidos. Vale para toda ação auditada do painel, não só para cupom.
>
> ❌ **Dois itens continuam provados SÓ por teste unitário, e isso é dito com todas as letras:** o **estado vazio** da lista — o `FUNDADOR` sempre existe na conta de teste, então a tela vazia **não tem caminho real** — e o ramo **`live`** do Badge, porque `lib/env.ts:52-62` recusa o boot com chave live (controle **Y1**; destravá-lo é decisão de **D8**, go-live). Nenhum dos dois foi coberto pela passada humana.
>
> 🐛 **Achado colateral, fora do escopo:** a verificação encontrou o **B67** (laço infinito de server action no diálogo de troca de plano, `apps/web`), do **épico 21**. Corrigido em branch própria **`fix/B67-plan-change-loop`** (base `dev`, commit `a473f7c`), **não** nesta — o B67 não tem relação com cupom e misturá-lo aqui tornaria o histórico mentiroso. Detalhe em `docs/BUGS.md` **naquela branch**. Fica registrado como evidência a favor da verificação humana: ela achou um 🔴 de outro épico que **nenhum gate automático** tinha pego.

### Feature 4.1 — CRUD contra a API do Stripe  `integracao`

**Caso positivo:** schemas Zod em `packages/contracts/src/coupon.ts` com as regras mutuamente exclusivas → 4 actions → criar com `metadata { origem: 'admin', adminUserId, criadoEm }` (é o que permite reconciliação) → desativar seta `active=false`, **nunca deletar** → `recordAdminAudit` com o payload **inteiro** → expor o modo (`test|live`) → timeout explícito, retry com backoff **só em leitura** (escrita sem idempotency key não tem retry automático).

**Ações de auditoria: são CINCO, não quatro** — `coupons.viewed` · `coupons.reconciliation_viewed` · `coupon.created` · **`coupon.creation_partial`** · `coupon.deactivated` (union tipado de `admin-audit.ts`). A quinta nasceu do gate `testar-sistema` e é **deliberadamente separada** de `coupon.created`: reusar aquela literal faria o `couponId` do cupom parcial entrar em `readCouponCreationIds()` e **sumir** do cruzamento da reconciliação — a trilha esconderia o defeito. Consulta de auditoria de cupom precisa das **duas**.

**Casos alternativos:** `percentOff` + `amountOffCents` juntos → 400 no zod · `repeating` sem `durationInMonths` → 400 no zod, antes do Stripe · code duplicado → 409 **traduzido** · `redeemBy` no passado → 422 · **Stripe cria e a auditoria falha → órfão**: é `plans.ts:188-211`, e aqui o órfão é um **desconto ativo invisível**; registrar para reconciliação e devolver erro dizendo que o cupom **pode** ter sido criado · desativar cupom em uso → quem já aplicou **continua** com desconto, e a confirmação diz isso (senão alguém acha que desativou a cobrança) · chave em test mode → **em destaque na tela** · Stripe fora → erro claro, tela não quebrada · 429 → traduzido, retry em leitura · credencial expira → alerta, não crash silencioso.

**Acceptance criteria:** criar pela UI e ver no Stripe **com o metadata** · promotion code aplica desconto num checkout de teste · desativar impede novo uso e **não** afeta quem já usa · os dois casos de 400 **sem chamar o Stripe** · code duplicado → 409 em português · modo visível · `listOrphanCoupons` lista um criado com metadata e sem auditoria correspondente · toda ação no `AdminAuditLog` com payload completo.

### Feature 4.2 — Seção de cupons em `/planos`  `frontend` · `tipo_ui: listagem`

**`page_structure`** — `/planos`, nova **seção**:

| Região | Componentes (com origem) |
|---|---|
| cabeçalho | título "Cupons" + `Badge` do modo (`test|live`) — **novo** (*o modo tem que ser impossível de não ver antes de criar cupom*) · "Novo cupom" — *packages/ui* |
| conteúdo | `Table` — *packages/ui (sprint 1)* · colunas: código, desconto, duração, resgates/limite, validade, estado · paginação — **componente próprio** (`coupons-pagination.tsx`), ver a exceção abaixo |
| editor | `Dialog` em **duas etapas** — *espelho de `entitlement-editor.tsx` com etapa extra* · prévia em português — **novo** (*"repeating, 3, 50" não é legível; "50% por 3 meses, até 100 usos" é*) |
| reconciliação | lista de órfãos com ação de investigar — **novo** (*mitigação obrigatória de D51*) |
| estados | skeleton · vazio explicando que o `FUNDADOR` é criado pelo script · erro do Stripe com retry |

**Caso positivo:** seção na página de planos → tabela com as 6 colunas → diálogo em duas etapas com resumo em português ("50% de desconto por 3 meses, até 100 usos, válido até 31/12") → desativar com confirmação sobre quem já usa → bloco de reconciliação → criar `planos/loading.tsx` (ausente hoje, enquanto Início, Clientes e detalhe têm skeleton).

**Casos alternativos:** sem cupom → vazio explicando o script `stripe-setup.mjs` · Stripe fora → erro na seção, resto da página funcionando · 50 cupons → paginação · fechar na etapa 2 → nada é criado · modo `live` → o `Badge` é **visualmente alarmante**, não decorativo · sem órfão → o bloco **não aparece**, em vez de lista vazia.

> **Exceção de paginação, registrada em 09/08/2026 — é exceção, não desvio.** Este `page_structure` dizia "paginação — *packages/ui/pagination*". O `<Pagination>` do design system pede `{ page, totalPages, hrefFor(page) }`, e sob **cursor** as duas premissas são falsas: o Stripe responde `has_more` e **nunca** contagem total, e "a página 3" só existe depois de percorrer a 1 e a 2. Reusar exigiria **inventar** `totalPages` e desenhar links numerados que o backend não sabe atender. O componente próprio **reusa a classe de estilo** de `packages/ui` (`alvoClass` ≡ `linkClass` de lá), então não há fork visual — que é o que a regra 6 do AGENTS.md protege. Justificativa em `coupons-pagination.tsx:17-29`. Fica um 🔵 para o **sprint 5**: essa string agora é cópia e pode divergir.

> **Alcance do baseline de listagem.** Filtro e ordenação valem para a **página carregada**, não para a conta inteira — o `promotionCodes.list` do Stripe não aceita nenhum dos dois. É limitação da **API**, não da implementação, e **a tela diz isso**, em vez de deixar concluir que "1 cupom ativo" é o total da conta. O estado dos controles vive na URL sob o prefixo `c` (`cest`, `cval`, `cord`, `cc`) porque a seção é **hóspede** de `/planos`.

**Acceptance criteria:** *baseline `listagem`* (com o alcance acima) · lista os cupons reais incluindo o `FUNDADOR` · criação exige as duas etapas e mostra o resumo · desativar mostra a confirmação · o `Badge` de modo é impossível de não ver · 4 situações · 375px.

---

## Sprint 5 — Revisão de UI/UX do admin  `risco: médio` `pré-req: 4`

**Coder:** `frontend-developer` · **Release:** não
**Evaluator:** `design-review` — checklist §4 em **todas as 6 telas**, mais a autoauditoria do Passo 7 da `design-dashboards` (regiões implementadas, 4 situações por bloco, tokens, cards com CTA ≤2 palavras, gráfico com título-pergunta **visível**, tabela com piso mínimo, 375px real, interativo funcionando); dark mode tela por tela
**Gates:** `testar-sistema:features` · **`design-dashboards`** · `conserta-design-ruim` · `acessibilidade`

`design-dashboards` entra **aqui e só aqui**: pela regra 6 do `AGENTS.md` ela roda uma vez por **redesenho de painel**, não por sprint — e este sprint **é** o redesenho das 6 telas. Não é aplicação retroativa: os sprints 1-4 não foram dispensados da regra, ela nunca pediu uma passada por sprint.

**Risco subiu de baixo para médio (06/08):** deixou de ser só polimento. O redesenho de `/clientes/[tenantId]` mexe em estrutura numa tela que contém uma ação de mutação auditada — o `EntitlementEditor` não pode perder o **motivo obrigatório** nem a escrita em `AdminAuditLog` ao mudar de lugar.

> ### 🗣️ Crítica do dono — verificação visual de 06/08/2026
>
> *"Olhei a pagina inicio, está ok. Olhei a pagina de clientes e está melhor, porém filtros escassos e sem paginação. Sobre a pagina do cliente em si ao clicar na seta, continua ainda bem fraco sendo necessário scrollar para baixo e parecer um mosaico de cards sem sentido. Seria interessante ser similar a propria pagina de paciente especifica."*
>
> **Traduzido em escopo — quatro coisas, e este sprint recebe duas:**
>
> 1. **Início: aprovado.** Não redesenhar sem motivo novo. O esforço vai para onde ele reprovou.
> 2. **"sem paginação" → é a CONTAGEM, não a paginação.** A `<Pagination>` some com `totalPages <= 1` (comportamento correto, não se mexe) e o total só vive numa região `sr-only`: quem enxerga não sabe quantos clientes existem. **Entra** — ver a região *contagem em listagem*.
> 3. **"filtros escassos" → FORA deste sprint** por **D57**. É fullstack (`ListClientsSchema` + query) num sprint de design, e agrava a paginação em memória. Virou **DIV8** com gatilho.
> 4. **"mosaico de cards sem sentido" em `/clientes/[tenantId]` → a crítica forte.** Vira **redesenho estrutural** com referência nomeada. **Entra.**
>
> A citação fica registrada porque **é a autoridade do redesenho**: sem ela, "melhorar o detalhe do cliente" vira gosto do agente da vez; com ela, o critério é o que o dono não conseguiu fazer na tela.

### Feature 5.1 — Passada de design no painel  `frontend` · `tipo_ui: dashboard`

**`page_structure`** — `/` (Início) para KPI e gráfico; **`/clientes/[tenantId]` é redesenho com blueprint próprio**; as demais telas são revisão, não criação:

| Região | Componentes (com origem) |
|---|---|
| KPIs | 4 cards com comparação de período — *evolução dos atuais de `(admin)/page.tsx:76-100`*. **Armadilha:** seta verde em "Gastos" é ambígua — gasto subindo pode ser bom (mais uso) ou ruim (custo fora de controle). **Rotular a direção, não só a cor.** |
| estado indisponível | KPI de custo sem env → hoje parece **erro**, deve parecer **configuração pendente com caminho para resolver**. O comportamento atual é correto e honesto e **não pode regredir** para número inventado |
| gráficos | **nada a decidir** — a lib entrou pela **D55** e os dois gráficos já foram migrados no sprint 1. Aqui é só design em cima do wrapper de `packages/ui`: título-pergunta visível, tooltip com valor exato, cor de série por token. **Não** reintroduzir `<div>` com altura calculada nem instalar uma segunda lib |
| tabelas | densidade sobre o `table.tsx` do sprint 1 · **B49 aterrissa aqui**: 7 colunas dão 927px de largura intrínseca e rolam 243px num notebook de 1024px — escolher qual coluna cai é a decisão de densidade deste sprint |
| contagem em listagem | a contagem total precisa estar **visível para quem enxerga**, inclusive com **uma página só**. A `<Pagination>` some com `totalPages <= 1` (correto — não mexer no componente) e hoje o total só vive em `sr-only`. Corrigir na **apresentação** da lista (ex.: "N clientes" junto do cabeçalho ou dos filtros). Vale para `/clientes`, `/avisos`, `/suporte` e `/planos` — é o baseline de listagem, não caso especial de uma tela |
| **detalhe do cliente** (`/clientes/[tenantId]`) | **redesenho, não polimento.** Referência concreta e viva, dada pelo próprio dono: a ficha de paciente em `apps/web/app/(app)/pacientes/[id]/page.tsx`. As **sete diferenças** estão na tabela abaixo |
| estados | **por widget** — um widget lento não trava a página |

#### O que a ficha de paciente faz e o detalhe do cliente não faz

Tudo verificável no código — é isto que substitui "deixar mais bonito".

| # | A ficha de paciente (`apps/web`) | O detalhe do cliente (`apps/admin`) hoje |
|---|---|---|
| 1 | **Hero de identidade**: `Avatar` + `initials`, nome em `text-h2`, `Badge` de estágio e linha de metadados numa `<section>` própria | `<header>` com `<h1>` + `StatusBadge` e nada mais — **CNPJ, slug e data de cadastro**, que *são* a identidade do tenant, estão sepultados no 1º card |
| 2 | **Ações no topo, com hierarquia**: primária (`NewEncounterButton`), tonal ("Editar"), utilitária (`ExportRecordButton`) e overflow destrutivo em `DropdownMenu` com `Dialog` de confirmação | a **única** ação de mutação ("Editar exceção") está no rodapé do **6º de 7 cards** (`entitlement-editor.tsx`) — o operador rola a tela inteira para achar o único botão que faz algo |
| 3 | **Navegação interna com estado na URL**: `Tabs` de `@repo/ui/tabs` via `patient-tabs.tsx`, `?tab=` por `history.replaceState`, conteúdo server-rendered passado como prop | **zero tabs, zero âncoras.** `packages/ui/src/tabs.tsx` **existe** e o `apps/admin` não o usa em lugar nenhum. Abas candidatas: *Visão geral · Assinatura e cobrança · Capacidades · Custos · Histórico*. **Isto sozinho resolve o "necessário scrollar para baixo"** |
| 4 | **Faixa de métricas**: `MetricGrid columns={4}` com `MetricCard` | um `Card` inteiro de meia largura para "Uso do período" e outro para "Assentos", **cada um exibindo um inteiro**, com o custo de API num terceiro card longe — é a origem literal da sensação de **mosaico** |
| 5 | **Coluna secundária**: `grid lg:grid-cols-[1fr_20rem]` tira 3 cards da pilha e os reordena no mobile | abandona o grid de 2 colunas **depois do 4º card** e empilha os três blocos mais pesados em largura total |
| 6 | **Listas com teto e escape**: `RECENT_LIMIT = 3` + "Ver todos (n)" | "Capacidades" itera `ENTITLEMENT_KEYS` **inteiro** e "Histórico de plano" **não tem limite nem paginação** — o scroll cresce sem teto conforme o cliente envelhece |
| 7 | **Breadcrumb padronizado**: `PageHeader` + `@repo/ui/breadcrumb` com `aria-current` | o mesmo link "Voltar para clientes" com `ArrowLeft` repetido **à mão em dois arquivos** (`page.tsx` e `client-detail.tsx`), classes copiadas |

⚠️ **Não copiar a ficha de paciente literalmente.** O admin **não vê dado clínico** (guard de `check-admin-access.mjs`) e o conteúdo é outro. O que se copia é a **estrutura**: identidade no topo, ações no topo, abas no lugar de scroll, métricas em faixa, listas com teto.

**Caso positivo:** rodar `design-dashboards` Passos 1-2 sobre o Início, gerando blueprint **antes** de mexer → KPIs com comparação (a do custo já é calculada) → corrigir a apresentação do "Indisponível" → densidade da tabela de clientes, resolvendo o B49 → **contagem total visível em `/clientes` mesmo com uma página só** → **redesenhar `/clientes/[tenantId]`** contra a ficha de paciente, com **blueprint próprio** da `design-dashboards` (é redesenho, não polimento; as sete diferenças são a lista de verificação) → revisar as telas novas (avisos, suporte fila e thread, cupons) → 375px em todas, a tabela é o teste real → `conserta-design-ruim` e `acessibilidade` como passada final.

**Casos alternativos:** algum gráfico ainda como `<div>` com altura calculada → **é regressão do sprint 1**, não decisão pendente: migrar para o wrapper e registrar em `docs/BUGS.md` · o redesenho mover o `EntitlementEditor` → **o motivo obrigatório e a auditoria vão junto**; mudar de lugar é design, perder a auditoria é regressão de segurança e **bloqueia o `done`** · vontade de resolver "filtros escassos" aqui → **não**, a **D57** tirou do sprint (é fullstack e agrava a paginação em memória); está em **DIV8** com gatilho · a contagem exigir query nova → então **não é deste sprint**: o total já é conhecido pela região `sr-only`; se algum call-site não tiver, registrar e deixar para o sprint fullstack da DIV8 · blueprint divergir do implementado → **o blueprint vence** · dark mode regride → **bloqueia o `done`**, incluindo a scrollbar · problema estrutural (não cosmético) → linha em `docs/BUGS.md`, não gambiarra de CSS · KPI de custo continuar "Indisponível" → **está correto**; o comportamento honesto não vira número inventado, só a apresentação melhora · gráfico que não responde a uma pergunta nomeável → **ele não deveria existir**; propor substituição, não embelezar.

**Acceptance criteria:** *baseline `dashboard` (hierarquia KPIs → gráficos → tabelas, filtro global de período afetando todos os widgets, estados por widget, todo gráfico respondendo uma pergunta nomeável com tooltip)* · as 6 telas com evidência antes/depois em 375px e desktop · KPIs com direção **rotulada** · "Indisponível" parece configuração pendente · zero hardcode fora dos tokens · 4 situações em toda tela · dark mode íntegro incluindo scrollbar · **`/clientes`: a contagem total é visível para quem enxerga com uma página só** (não vale só a região `sr-only`) · **`/clientes/[tenantId]`: as sete diferenças endereçadas uma a uma**, com a evidência dizendo qual virou o quê — piso objetivo: a tela cabe em **~2 telas de scroll** em 1280px (hoje são 3 a 5), a identidade do tenant está **acima da dobra** e existe **pelo menos uma ação no topo** · **`/clientes/[tenantId]`: navegação interna com estado na URL**, linkável direto para uma seção (hoje a URL só carrega o `tenantId`).

---

## Sprint 6 — Pentest do admin  `risco: ALTO` `pré-req: 5` · **RELEASE**

**Coder:** `security-auditor` · **Modo: OPT-IN**, contra preview do próprio time
**Evaluator:** relatório com verdicto por alvo; conclusão explícita sobre o XSS em `Announcement` (o de maior alcance) e sobre o guard rodar no lint e não no build
**Gates:** `testar-sistema:features` · `verificar-seguranca:auth`
→ *`release: true`* — fecha a fase inteira e ganha o bloco de fechamento em full.

### Feature 6.1 — Fronteira de dado clínico e superfícies novas  `auth`

1. **Fronteira de dado clínico** — chegar a `Patient`, `ProntuarioEntry`, `Document`, `ConsultationSession` ou `ImportedRecord` por qualquer caminho, **inclusive pelas tabelas de suporte**, que são o vetor mais provável (o usuário cola dado no ticket).
2. **O guard roda no lint, não no build** (`check-admin-access.mjs:45-46`). Verificar se o CI garante o lint antes do deploy; se não, é contornável.
3. **XSS armazenado em `Announcement`** — o corpo é renderizado no app de **toda a base**.
4. **Escrita no Stripe** (sprint 4) — CSRF nas actions de cupom; payload manipulado criando cupom fora dos limites.
5. **Ausência de RBAC** — qualquer admin altera preço, concede entitlement e cria cupom. Hoje não existe "menor confiança", o que **é** o achado.
6. **2FA TOTP** — contornar o gate de `admin-context.ts:58-59`, fail-closed no servidor.
7. **Sessão** — cookie `zyma-admin` com segredo próprio: um cookie do web serve no admin? E vice-versa?
8. **Lockout** de 5 tentativas / 15 min.
9. **`AdminAuditLog`** continua append-only, e nenhuma action nova escreve fora de transação.
10. **IDOR em `/suporte/[ticketId]`** — um admin acessa qualquer ticket por desenho; confirmar que é intencional e auditado, não acidental.

*Alternativos:* guard contornável por import indireto → 🔴 (única garantia estrutural da fronteira) · XSS em `Announcement` explorável → 🔴 imediato, atinge toda a base de uma vez · CI sem lint antes do deploy → 🔴 e DIV6 ganha data · alvo não reproduzível → **inconclusivo com o que foi tentado**, nunca "seguro" sem prova · achado que exige segunda conta de admin → criar pelo script, não usar credencial real · alvo já coberto pelo pentest do web → **referenciar em vez de repetir**.

**Acceptance criteria:** os 10 alvos com verdicto · conclusões explícitas sobre o XSS, sobre o guard/CI e sobre a fronteira via tabelas de suporte · achados 🔴/🟡 com linha em `docs/BUGS.md` e reprodução · nenhum dado real de paciente nem credencial real · **release:** bloco de fechamento em full — `testar-sistema` 1-4 + `verificar-seguranca` completa + `configurar-ci-cd` se a pipeline não garantir lint antes do deploy.

---

## Sprints 8 a 15 — a fase de operação

> ⚠️ **Estas oito seções estavam AUSENTES do espelho até 14/08/2026.** O `.md`
> parava no sprint 6 enquanto o `.json` já tinha oito sprints a mais, três
> deles em `review` ou `in_progress`. Quem lesse este arquivo para se situar
> concluía que a fase terminava no pentest — e a divergência não estava
> registrada em lugar nenhum.
>
> O `.json` continua sendo a **fonte canônica**: features, acceptance criteria,
> casos alternativos, decisões bloqueantes e `gates_resultado` moram lá. O que
> segue é o mapa para achar o caminho, não a substituição do conteúdo.

### Sprint 8 — Suspensão de clínica  `risco: ALTO` `pré-req: 5` · **done**

Cortar o acesso de uma clínica ao app **e** pausar a cobrança dela como uma
operação só. Nasceu do pedido do dono de "controle quase completo do cliente", e
a proposta **derrubou a premissa com argumento**: suspender é o ato, não o
inventário de botões.

**Gates:** `testar-sistema:features` · `verificar-seguranca:full` ·
`testar-sistema:falhas` · `conserta-design-ruim` · `acessibilidade`

| Feature | O quê |
|---|---|
| 8.1 | O estado de suspensão como **evento**, com os muros de banco |
| 8.2 | O gate no `apps/web` — e **as duas portas que nunca fecham** |
| 8.3 | A ação: dois sistemas, uma ordem por sentido, idempotência explícita |
| 8.4 | A tela: confirmação em duas etapas e o estado visível nas duas listagens |

⚠️ **As duas portas que nunca fecham** — exportar o acervo e abrir chamado —
continuam abertas para clínica suspensa, e estão protegidas por teste. Prontuário
é do paciente e retenção é de 20 anos (CFM 1.821/2007): cortar o acesso ao
próprio acervo por inadimplência seria transformar cobrança em retenção de
documento clínico.

⚠️ **D67 (11/08):** suspender **não** antecipa o RBAC, e o RBAC saiu da ordem da
fase. A ordem é **8 → 9 → 6**.

### Sprint 10 — Linha do tempo do cliente  `risco: baixo` `pré-req: 8` · **done**

Uma aba na ficha do cliente que responde "o que já aconteceu com ESTA clínica":
suspensões e reativações com motivo, exceções concedidas, respostas de suporte, e
o que a assinatura fez do lado do Stripe.

**Gates:** `testar-sistema:features` · `verificar-seguranca:piso` ·
`conserta-design-ruim` · `acessibilidade`

| Feature | O quê |
|---|---|
| 10.1 | `SubscriptionEvent`: o que a assinatura fez, derivado do diff no webhook |
| 10.2 | A leitura que funde as três fontes numa lista só |
| 10.3 | A aba, absorvendo a de "Histórico de plano" |

⚠️ **A armadilha de retroatividade está registrada no `.json`**: o
`SubscriptionEvent` passa a ser gravado **a partir de agora**. A linha do tempo
não reconstrói o passado do Stripe, e a tela precisa dizer isso — senão o
silêncio antes da data de corte se lê como "não aconteceu nada".

### Sprint 9 — Financeiro da Zyma  `risco: médio` `pré-req: 10` · **done**

DRE, DFC, margem e custos — para transparência entre os três sócios.

**Gates:** `testar-sistema:features` · `verificar-seguranca:piso` ·
`conserta-design-ruim` · `acessibilidade`

| Feature | O quê |
|---|---|
| 9.1 | `CompanyLedgerEntry` — o lançamento, com **duas** datas |
| 9.2 | Receita: faturas **pagas** do Stripe viram lançamento |
| 9.3 | Custo de IA medido + lançamento manual do resto |
| 9.4 | DRE (competência) e DFC (caixa) sobre o mesmo lançamento |
| 9.5 | A aba, e o repasse como **registro** |

⚠️ **D68:** o Financeiro lê **faturas pagas**, e não plano × assentos × preço. A
segunda conta é o que *deveria* ser cobrado e ignora inadimplência, cupom e
reembolso — as três coisas que corroem margem. Consequência fora do código: a
chave restrita do Stripe precisa de `Invoices: Read`.

⚠️ **O consumo de IA NÃO entra nos relatórios** (decisão do dono, 13/08): o
dinheiro saiu na recarga, que já está lançada. Somar contaria a mesma saída duas
vezes.

⚠️ **O repasse é registro, não cálculo.** Não há "valor sugerido" nem percentual
por sócio: distribuição de lucros e pró-labore têm tratamento fiscal distinto no
Brasil, e um número calculado aqui pareceria oficial sem ser.

### Sprint 11 — Resolver acesso sem abrir o banco  `risco: ALTO` · **archived**

Ver os membros de uma clínica, reenviar verificação, disparar reset de senha pelo
fluxo que já existe, e listar convites pendentes.

⚠️ **Arquivado em 14/08/2026 — por MOMENTO, não por mérito.** As palavras do
dono estão no `.json` e reconhecem o valor. O que decidiu foi outra coisa: a
exposição é permanente (é dado de acesso de médico), a dor ainda não existe (o
produto não está no ar), o B1 que motivou o sprint já foi corrigido, e a causa
real daquele relato era outra — conta verificada via Google.

O `.json` guarda o gatilho para desarquivar e os três caminhos de volta. **Quem
ler "archived" e concluir "não servia" leu errado**, e é para evitar isso que o
motivo está escrito.

### Sprint 12 — Custos variáveis configuráveis  `risco: médio` `pré-req: 9` · **review**

Quanto a Zyma paga por consulta com IA e por assinatura digital — versionado por
período, e o custo **medido** ao lado do estimado.

**Gates:** `testar-sistema:features` · `verificar-seguranca:piso` ·
`conserta-design-ruim` · `acessibilidade` — os quatro rodados sobre `3d1e41c`, e
**os dois primeiros reemitidos** sobre a árvore entregue (`dc6acbf`) por causa do
**B295**.

⚠️ **D70 — a régua que o sprint precisou ganhar no meio do caminho:**
*preencher vazio é livre; substituir o que já valia exige dizer o quê.* O gate de
segurança provou que uma regra retroativa reescrevia meses fechados em silêncio
(B242). A decisão não proibiu retroagir — obrigou a **corrigir** em vez de
sobrescrever: linha nova com o mesmo `validFrom` e um `corrigeId` apontando para
a revogada, que continua na tela marcada, e a tela é obrigada a **listar quais
meses fechados mudam de valor** antes de salvar.

⚠️ **O que o modelo garante não é imutabilidade do valor — é que nenhuma mudança
acontece em silêncio.** Quatro docblocks afirmavam o contrário e foram corrigidos
(B298).

⚠️ **Aberto e não bloqueante:** **B300** — a cadeia de correções bifurca sob
concorrência, porque a conferência de "já foi corrigida" lê fora da transação e
nenhum índice único toca `corrigeId`. Merece a migration antes de produção.

### Sprint 13 — Capital de giro  `risco: baixo` `pré-req: 12` · **review**

Quanto tem, quanto tempo aguenta e quanto precisa ficar parado — num card só.

**Gates:** `testar-sistema:features` · **`verificar-seguranca:piso`** ·
`conserta-design-ruim` · `acessibilidade`

⚠️ **O único número desta tela que não é medido.** Não há integração bancária: o
saldo vem de alguém olhando o extrato. Por isso `observedAt` existe separado de
`createdAt` — conferir o extrato de sexta na segunda produz um saldo de **sexta**
—, e por isso toda leitura derivada carrega a data ao lado.

**Opção C, escolhida pelo dono em 14/08:** saldo, meses de folga e meta **lado a
lado**. As opções A ("só aguenta N meses") e B ("só quanto deixar parado") foram
apresentadas e descartadas: cada uma sozinha responde metade da pergunta.

**As três restrições inegociáveis:**

1. saldo digitado **envelhece** — passados 45 dias entra selo e alerta, e o
   número continua exibido;
2. saldo ausente **não vira zero** — "R$ 0,00 em caixa" diria que a empresa
   quebrou;
3. a recarga de IA **distorce** o custo médio, e a defesa acordada não é
   consertar a aritmética (exigiria um rateio que o contador não deu) — é
   **declarar a base**: "média de 2 meses fechados".

⚠️ **Três decisões no divisor, todas errando para o lado que faz conferir:**
regime de **caixa** (o que esvazia a conta é dinheiro saindo), o **mês corrente
fica de fora** (está pela metade), e **mês zerado sai da média** (confirmado pelo
dono — mês sem custo quase sempre significa "ainda não lançaram", e incluí-lo
inflaria a folga).

**Gates rodados em 14/08 — os três 🟢:** `13-testar-sistema-features.md` (20
mutações, 20 mortas), `13-acessibilidade.md` (um 🟡 corrigido no próprio gate) e
`13-conserta-design-ruim.md` (com a ressalva declarada: contraste e 375px reais
ficaram fora do alcance).

✅ **Divergência RESOLVIDA em 14/08 pelo `product-manager`: o piso entra.** A
`gates_razao` original ("sem escrita sensível nova") descreve o sprint como ele
foi **imaginado**; o que foi construído tem `informarSaldoAction`, tabela nova e
um `amountCents` vindo do formulário que decide, por divisão, se há folga para
repasse. Duas superfícies não são cobertas por nenhum dos três gates que rodaram:
o **GRANT/REVOKE de tabela recém-criada** (a armadilha do `ALTER DEFAULT
PRIVILEGES`, fechada certo uma única vez neste projeto) e uma escrita
**irreversível pela tela**, porque o GRANT não tem `DELETE`. O sprint 12 tinha
esta mesma forma, teve o piso, e o piso achou **dois 🔴 que os outros três gates
não acharam**. Não escala para `full`: não há dado de paciente, pagamento de
terceiro nem credencial nova. Artefato esperado: `docs/gates/13-verificar-seguranca.md`,
rodado sobre a árvore **entregue** (a lição do B295).

⚠️ **O sprint ganhou `acceptance_criteria` — 18, escritos DEPOIS (B306).** É a
terceira vez no épico, e desta vez contra prescrição por escrito: o
`gap_de_spec_registrado` do sprint 12 mandava chamar o `product-manager` na
abertura do 13. Os critérios foram derivados do escopo, das restrições e das sete
decisões de implementação — **e seis deles a árvore entregue não satisfaz**. Três
já provados pelo `evaluator` (**B303** o card some sem nada acender · **B304** a
posição não tem trava · **B305** o card populado nunca rodou em navegador) e três
novos desta leitura:

- **a data NÃO está ao lado de cada leitura** — ela aparece uma vez, no cabeçalho;
  a restrição inegociável nº 1 diz "todo número derivado carrega a data ao lado",
  e dois docblocks afirmam que ela está. Mesma classe do B298: o texto descreve a
  garantia pretendida, não a dada. Em 375px as leituras empilham e a terceira
  fica longe da data;
- **o padrão da meta não foi decidido pelo dono** — o escopo diz "padrão a decidir
  com o dono" e `META_MESES_PADRAO = 6` saiu da implementação. Virou **P31**;
- **a tela promete uma série que não existe** — o diálogo diz que "a série de todas
  as observações mostra se o caixa cresce ou mingua", e `readSaldoMaisRecente`
  devolve **uma** linha. Ou a série vira legível, ou a frase muda.

O `.json` é canônico para a lista inteira (`acceptance_criteria`,
`origem_dos_criterios`, `criterios_que_a_arvore_atual_NAO_satisfaz`).

### Sprint 14 — Histórico de cobrança do cliente  `risco: ALTO` `pré-req: 9 done` · **done** (`evaluator`, 15/08 — 2ª rodada)

Responder "fui cobrado duas vezes" sem abrir o Stripe.

**Gates:** `testar-sistema:features` · `testar-sistema:falhas` ·
`verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade` ·
**`sincronizar-docs`** (novo — o sprint cria contrato; ver a régua nos gaps)

**Aberto direito em 14/08/2026**: pendência do dono respondida (**D71**), quem
escreve decidido (**D72**), desenho de modelo revisado, **14 `acceptance_criteria`
escritos ANTES do código** — o primeiro sprint deste épico a começar assim.

- Onde a cobrança por cliente é guardada, e sob qual isolamento — **a decisão de
  modelo é o primeiro item**, não um detalhe.
- As cobranças na linha do tempo do cliente: quando, quanto, qual fatura.
- **As tentativas que FALHARAM aparecem junto das pagas** (D71), com o motivo em
  português.
- Cobrança duplicada precisa **saltar**, não precisar ser garimpada — é o caso de
  uso que originou o sprint.
- **A tela diz DESDE QUANDO registra.** Lista vazia calada responde "nunca foi
  cobrado" a uma pergunta em que isso é falso.

⚠️ **D71 derruba `stripeInvoiceId @unique`.** Guardar tentativas significa **mais
de uma linha por fatura**: uma recusada e sua recobrança são a MESMA fatura e DUAS
linhas, e o único faria a segunda colidir com a primeira — apagando exatamente o
par que o sprint existe para mostrar. A chave de deduplicação é a **entrega do
evento** (`externalRef` com o `evt_…`, o padrão que o livro-caixa já usa para
receita e o `StripeEvent` do `apps/web` para não reprocessar); `stripeInvoiceId`
vira coluna **indexada**, porque agrupar por fatura é o mecanismo da detecção.
Outras quatro correções ao desenho proposto no `.json` (`desenho_do_modelo`):
`ESTORNADA` não pode ser status num log append-only · falta o **período de
serviço**, sem o qual não há regra estrutural de duplicata · falta dizer de onde a
linha veio (`origem`) · a mensagem de recusa é lida por quem **não é o dono**, então
guarda-se o código do Stripe e mostra-se a frase em pt-BR.

**As três perguntas que decidiam o modelo — respostas e custo:**

1. **Quem escreve? O webhook** (D72). O fato é um **evento**, não um estado:
   `invoices.list` devolve `paid` para a fatura que falhou e depois foi paga, e a
   tentativa recusada — a linha que explica a duplicata — não está lá. Custo
   **baixo**: `invoice.payment_failed` e `invoice.payment_succeeded` já chegam ao
   endpoint e a dedupe por id de evento já existe. ⚠️ **A armadilha:** o handler
   tem dois `return` cedo (o descarte de evento fora de ordem do **B117** e o
   `!event.tenantId || !event.subscription`), que protegem um snapshot **mutável**
   de assinatura. Log append-only não tem esse problema, e a tentativa atrasada é
   a mais provável em cobrança recusada e recobrada — a escrita vai **antes** dos
   dois, com trava própria. **Não precisa do dono.**
2. **A permissão pendente — o webhook dissolve a dependência.** Evento é entrega
   autenticada por assinatura, não leitura por API: `Invoices: Read` é necessário
   para a **varredura**, não para o webhook. **O sprint 14 é acionável agora**, em
   dev, ponta a ponta. O que espera o CNPJ é a **ativação em produção** — a mesma
   espera que os sprints 8 e 9 já carregam, e que não impediu nenhum dos dois. O
   que **não** é acionável e não deve ser construído: importação **retroativa**,
   porque não há o que importar (a conta live não existe e o banco de produção
   está vazio de clínicas). Se um dia for pedida, faturas pagas custam a permissão
   já enfileirada e tentativas falhas custariam uma **terceira** — não pedir agora.
   **Não precisa do dono para decidir; precisa que ele saiba** que o histórico
   nasce vazio em produção.
3. **Como a duplicata salta — ✅ respondida pelo dono em 14/08 (D73).** Duas
   leituras, duas palavras, e só a segunda é alerta: **tentativa recusada** (a
   tela explica) e **cobrança duplicada** (a tela alerta). ⚠️ **A régua do dono
   corrige a recomendação num ponto estreito e caro: a duplicata é de DINHEIRO,
   não de fatura.** O classificador conta cobranças **bem-sucedidas** — dois
   sucessos são duplicata, na mesma fatura ou não. Classificar por fatura deixava
   escapar o cenário que ele descreveu com todas as letras (assinatura que "deu
   erro", usuário tentou de novo, cartão debitado duas vezes na MESMA fatura):
   ele não casava com "uma paga e as outras falhas" nem com "duas faturas
   distintas", e seria lido como tentativa recusada — o suporte explicaria um
   dinheiro que de fato saiu duas vezes. O agrupamento por fatura **continua**,
   como mecanismo de EXPLICAÇÃO. E a **D74** (o estorno entra) tem efeito de
   volta: duplicata já estornada não pode continuar dizendo "estorne" — o alerta
   olha o **saldo**, sucessos menos estornos.

**Os SEIS gates rodaram em 15/08/2026** — relatórios em `docs/gates/14-*.md`.
Veredito: 🟢 features · 🟡 falhas · 🟡 segurança · 🟡 design · 🟡 acessibilidade ·
🟢 docs. **Nenhum 🔴.** ⚠️ Rodados pelo mesmo agente que codou, a pedido do dono,
e os seis declaram isso.

> 🔴 **O `evaluator` DEVOLVEU o sprint em 15/08/2026 — e o achado dele era real.**
> Os seis gates tinham artefato e nenhum vermelho; 13 dos 14 critérios passaram
> por execução independente dele (duas sondas próprias: 15 cenários de render + 8
> do webhook com dublê próprio) e nove mutações fora da lista das 28 acharam
> **dois sobreviventes**. O que bloqueou foi outra coisa: **a recusa era lida de
> `invoice.last_finalization_error`**, que o SDK documenta como erro de
> **finalização** da fatura — não é onde o Stripe põe a recusa de cartão de um
> `invoice.payment_failed`. Em produção, os critérios **1 e 13** exibiriam sempre
> "o Stripe não informou o motivo" e nunca guardariam o código para escalar, sem
> nada ficar vermelho.
>
> ⚠️ **E o conserto de verdade foi a FIXTURE.** Os 19 testes que o gate de
> features exigiu confirmavam a SUPOSIÇÃO de quem escreveu código e fixture
> juntos — payload construído à mão com o campo que o código esperava. Foi
> preciso alguém de FORA ler o SDK. É o argumento mais forte desta sessão a favor
> de o `evaluator` não ser quem codou.
>
> ✅ **Os quatro achados foram fechados no mesmo dia** (**A1** 🔴, **A2** 🟡,
> **A3** e **A4** 🔵), e as quatro mutações do `evaluator` foram reaplicadas e
> **as quatro reprovam** agora. Detalhe em `sprints[14].avaliacao_do_evaluator`
> e na `resposta_do_coder_a_avaliacao`, no `.json`. O sprint voltou para
> `review`.
>
> ✅ **E o resíduo fechou na 2ª rodada (15/08).** Os critérios **8 e 9**
> (isolamento por sonda e muros de escrita) tinham ficado com a execução do
> CODER como única prova, porque a sessão do `evaluator` estava **sem rede**. Na
> reavaliação havia rede, e ele **executou os dois**: `db:sonda-rls-cobranca`
> (seis verificações verdes contra o banco de dev, como `zyma_app` — incluindo
> "o tenant B NÃO vê a linha do tenant A" e o append-only pelo banco) e
> `db:check-grants` (catálogo real: `TenantCharge  SELECT, sem UPDATE/DELETE`).
> Era o único pedaço da prova sem par independente, e deixou de ser.
>
> ⚠️ **Dois 🔵 novos**, achados por mutação na superfície que o conserto do A1
> criou: **B334** (o ramo LEGADO do `paymentIntentIdFromInvoice` não tem trava —
> mesma classe do A4, e a deriva de versão da API do Stripe o transforma no A1
> de novo) e **B335** (a retaguarda de finalização, realismo baixo). Nenhum
> bloqueia: o par da era ATUAL do payload está travado dos dois lados.

**Três achados mudaram o código**, e é o que os gates entregaram de mais valioso:

1. **features** — `chargeFactFromInvoice`/`chargeFactFromRefund` não tinham **um
   teste**, e três mutações sobreviveram: tentativa recusada gravada com **R$
   0,00** (`amount_paid` é zero numa fatura recusada), `decline_code` específico
   trocado pelo `code` genérico, e o estorno usando `amount_refunded`
   **cumulativo** (o segundo parcial contaria o primeiro de novo). Nenhuma quebra
   nada — as três **mentem um número** na tela que responde uma disputa de
   dinheiro. Ponto cego exato ENTRE as duas camadas testadas.
2. **falhas** — uma consulta ao **catálogo** do banco (`_prisma_migrations`, para
   uma frase de rodapé) derrubava o histórico inteiro. O suporte veria "não foi
   possível carregar" com as cobranças existindo no banco.
3. **segurança** — o `zyma_admin` **não tinha grant** em `_prisma_migrations`. Em
   dev o painel é dono da tabela; em produção falharia — e, depois do conserto do
   item 2, falharia **em silêncio**, deixando o critério 12 nunca satisfeito lá.

Três achados 🔵 ficaram **registrados sem conserto** (**B331**, **B332**,
**B333**): os três são de `packages/ui`/design system e alcançam telas fora deste
sprint — a lição do B66 é que token e componente compartilhado não se mexem
dentro de um sprint.

**Entregue pelo coder em 15/08/2026; `done` pelo `evaluator` no mesmo dia, na 2ª rodada.**
Tabela `TenantCharge` + migration com RLS aplicada em dev, ingestão pelos três
eventos (`invoice.payment_succeeded`, `invoice.payment_failed`,
`charge.refunded`), classificador puro em `@repo/contracts`, recusa em pt-BR, e a
seção **Histórico de cobrança** na aba Histórico da ficha, com o aviso de
duplicata no **topo** da ficha (fora das abas, para ele saltar em qualquer aba).
Isolamento e append-only **provados por sonda** contra o banco de dev
(`pnpm --filter @repo/db db:sonda-rls-cobranca`), não por leitura de código.
Vinte e sete mutações aplicadas e revertidas para provar que os testes matam —
inclusive "remover a seção da aba", que era a classe do B320.

✅ **A decisão de desenho foi arbitrada pelo dono** (**D76**, 15/08): a cobrança
fica **separada** da linha do tempo, e a razão dele é de sensibilidade —
*"envolve dinheiro"*, e dinheiro se consulta ao longo do tempo. A razão técnica
do coder (a linha do tempo é cronológica e não sabe agrupar) vira consequência,
não justificativa. Onde o escopo e os critérios dizem "na linha do tempo",
leia-se "na aba Histórico, em seção própria" — nenhum critério perdeu efeito.

⚠️ **O que continua fora do alcance dos gates** (declarado nos seis relatórios e
em `gates_resultado`, no `.json`): carga e stress de arquitetura, leitor de tela
de verdade, a ficha inteira a 375px com sessão autenticada, captura de tela, e a
entrega real do Stripe para duas cobranças na mesma fatura.

### Sprint 15 — Playbook técnico do suporte  `risco: baixo` `pré-req: 14` · **review**

O que fazer quando um chamado técnico chega — **para quem responde não ser o
dono**.

**Gates:** `sincronizar-docs`

- O roteiro: como conferir, o que responder, quando escalar.
- O que a pessoa de suporte pode fazer sozinha e o que exige o dono.
- Onde o roteiro vive para ser achado na hora, e não num doc que ninguém abre.

**Entregue.** O roteiro é dado tipado (`apps/admin/lib/playbook.ts`) e chega pelo
botão **Playbook** na fila do suporte e no chamado, numa gaveta lateral. Sete
sintomas: cobrança duplicada, clínica bloqueada, assento inativo, IA que não
gerou o texto, lentidão, lembrete de WhatsApp e agenda no calendário.

⚠️ **O nome do sprint mudou, e a mudança é do dono.** A primeira entrega foi um
`.md` só de cobrança, e ele devolveu com duas correções: *"isso não fica
acessível para quem acessa o admin"* e *"não é nada exclusivamente de cobrança,
mas um playbook geral de passos para possíveis coisas técnicas"*. O `escopo`
original continua valendo palavra por palavra — o que mudou foi a superfície e a
abrangência.

⚠️ **E o `gates_razao` dizia "não há código".** Há: o dado, a gaveta e duas
travas. Sem código o item 3 do escopo ficaria aspiracional, que foi exatamente o
que o `evaluator` reprovou na primeira volta (B340).

**Travas.** `playbook.test.ts` executa as `provas` de cada sintoma — pares
arquivo+trecho — contra o código; `playbook-na-tela.test.tsx` prova que a gaveta
chega às duas telas e que nenhuma action do painel estorna no Stripe. As 14
provas foram verificadas por mutação, uma a uma: 14 de 14 morreram.

⚠️ **Duas fraquezas foram achadas e fechadas no caminho**, e as duas eram da
mesma família — trava que prova prosa em vez de código. A prova de
`/ajustes/cobranca` apontava para o `app-context.ts`, onde a string só existe
num docblock; e a de `charge.refunded` procurava no arquivo inteiro, onde ela
aparece cinco vezes, então tirar a entrada da lista de eventos tratados passava
batido. Daí o campo `dentroDe`, que recorta o bloco antes de procurar.

🔴 **2ª avaliação (17/08/2026) — REPROVADO, volta para `in_progress`.** Caíram os
bloqueios da 1ª volta: o gate `sincronizar-docs` existe e passa, o **item 3 está
cumprido** (botão nomeado nas duas telas, sem condicional) e o **B339 foi
consertado de verdade** — a mutação da 1ª rodada agora reprova. O que bloqueia:
(1) o sprint entrou em `review` **pela segunda vez sem `acceptance_criteria`**,
contra a REGRA 3 do `AGENTS.md`; (2) as 14 `provas` são `readFileSync` +
`includes` — **grep de fonte, não de comportamento**. Seis mutações cirúrgicas
(comportamento quebrado, literal preservado) deixam 26/26 verdes, e **três delas
não acendem nada no repositório inteiro**: matar o gate de assinatura, remover o
descarte do áudio na recusa por franquia e inverter a decisão do feed ICS deixam
`web` em 445/445. (3) A trava da ligação com as telas é vencida por um comentário
JSX: comentado o `<PlaybookSheet />` nas duas páginas, a suíte dá 9/9 verde com o
playbook inalcançável — o B340 reaberto sem nada acender. Achados: **B343–B350**.

---

## Dívidas registradas, com gatilho

| # | Item | Gatilho |
|---|---|---|
| DIV1 | RBAC no admin (`AdminUser.role`) | primeira pessoa de suporte que não seja sócia — **ou a aba Financeiro (A7)**, o que vier primeiro. ⚠️ **O ramo do sprint 4 caiu:** P23 respondeu que cupom não exige (**D54**), e os gates do sprint 4 reconfirmaram em 09/08 que o gatilho **não foi atingido**. Hoje quem dispara primeiro é o **Financeiro**. ⚠️ **O ramo do sprint 8 também caiu, em 11/08** (**D67**, no `.json`): suspender NÃO antecipa o RBAC, e o RBAC saiu da ordem da fase — a fase é **8 → 9 → 6**. O dono não pretende criar várias contas de admin agora; com uma conta só, papéis separariam a pessoa dela mesma. A dívida continua, o gatilho continua o mesmo |
| DIV2 | Snapshot mensal de MRR e contagem por plano | quando a série histórica importar — gravar agora dá a série em seis meses |
| DIV3 | MRR contando assentos extras | quando o número for usado para decisão (`business-data-access.ts:961-969`) |
| DIV4 | Lock otimista nas escritas concorrentes | mais de um admin operando ao mesmo tempo (`business-data-access.ts:504`) |
| DIV5 | Reconciliação **automática** de órfão no Stripe | primeiro órfão real — o sprint 4 entrega só a listagem manual |
| DIV6 | Guard de acesso no build, não só no lint | antes do primeiro deploy que pule o lint |
| DIV7 | Tela de leitura do `AdminAuditLog` | quando três pessoas operarem o painel sem RBAC — a auditoria é gravada e ninguém consegue ler sem SQL |
| DIV8 | **Sprint fullstack de `/clientes`**: paginação real com filtro + **B48** (busca acento-insensível, CNPJ normalizado) + filtros de plano e período de cadastro — **nessa ordem**, porque os dois primeiros são correção e o terceiro é feature em cima deles (**D57**) | a lista passar de **uma página** (>50 clínicas) **ou** pedido explícito do dono mantido depois da D57 |
| DIV9 | **Os dois tetos da reconciliação de cupons, e o índice que falta embaixo deles.** `readCouponCreationIds()` lê no máximo **1000** linhas `coupon.created` (`business-data-access.ts:2407`) e `listStripeCouponsByOrigin()` varre no máximo **500 registros por lado** (5 páginas × 100, `stripe-admin.ts:458` e `:473`). Agravante: **`AdminAuditLog.action` não tem índice** — o schema indexa `targetTenantId` e `createdAt`, e é o `orderBy createdAt desc` + `take` que segura o custo enquanto a tabela é pequena. A correção certa (índice em `action`, ou composto `[action, createdAt]`) exige **migration**. **Modo de falha:** passando do teto de auditoria, cupons antigos e legítimos viram **falso órfão em silêncio** — alarme que dispara sem incidente é como a tela de alarme deixa de ser lida; e do lado do Stripe, `varreduraCompleta: false` **permanente** faz a mitigação obrigatória da **D51** deixar de mitigar | o que vier primeiro: a **milésima** criação de cupom pelo painel, **ou** a conta passar de **400 promotion codes** (80% do teto — ponto de atenção fixado pelo `qa-tester` no gate do sprint 4, não o ponto de falha) |

## Decisões pendentes do dono

| # | Sprint · Feature | Pergunta | Impacto |
|---|---|---|---|
| ~~P20~~ | 5 · 5.1 | ~~Biblioteca de gráfico agora, ou os dois seguem como `<div>`?~~ | ✅ **resolvida 31/07** → **D55**, e o trabalho foi movido para o **sprint 1** |
| ~~P21~~ | 2 · 2.1 | ~~Quer saber quem leu cada aviso?~~ | ✅ **resolvida 31/07** → **sim, tabela no banco**. Ver a nota de desenho sobre `tenantId` + RLS |
| ~~P22~~ | 3 · 3.2 | ~~Chamado de clínica cancelada continua na fila ou vai para arquivo?~~ | ✅ **resolvida 07/08** → **continua na fila**, com selo de "assinatura cancelada". Quem cancelou pode ter cancelado **por causa** do problema do chamado; arquivar esconderia justamente o caso que mais importa entender. O selo calibra o tom da resposta, não despriorizar |
| ~~P23~~ | 4 · 4.1 | ~~Quem pode criar cupom?~~ | ✅ **resolvida 31/07** → **D54**: qualquer `AdminUser`. O gatilho de DIV1 segue igual |
| ~~P24–P30~~ | 8 | ~~As sete perguntas da abertura da suspensão~~ | ✅ **resolvidas 09/08 e 11/08** → **D61–D67**. ⚠️ Nunca apareceram nesta tabela: nasceram em `docs/prompt-claude-code-admin-sprint-8.md`, e as `D*` as citam por número. Registradas em bloco em 14/08 porque a numeração **aparentava** pular de P23 para P31 — e as perguntas novas abaixo nasceram P25–P27, colidindo, antes de serem renumeradas |
| **P31** | 13 | **Qual é o padrão da meta de folga em meses?** O escopo diz "padrão a decidir com o dono" e `META_MESES_PADRAO = 6` saiu da implementação | **baixo** — a meta é editável na primeira observação; o padrão só decide o que a tela sugere. **Recomendação:** manter 6 e **registrar** em vez de deixar como acaso. ⚠️ Ao confirmar, notar que o 6 da meta e o 6 da janela da média são coisas diferentes e hoje coincidem por acaso |
| ~~P32~~ | 14 | ~~A regra que faz a duplicata saltar~~ | ✅ **resolvida 14/08** → **D73**, e a régua do dono **corrigiu** a recomendação: a duplicata é de **dinheiro**, não de fatura — o classificador conta cobranças **bem-sucedidas**, e dois sucessos são duplicata na mesma fatura ou não. A recomendação por fatura deixava escapar o cenário 2 do dono (retentativa na MESMA fatura com as duas passando), que seria lido como "tentativa recusada" — o suporte explicaria um dinheiro que saiu duas vezes. O agrupamento por fatura continua, como mecanismo de **explicação** |
| ~~P33~~ | 14 | ~~O estorno entra no histórico?~~ | ✅ **resolvida 14/08** → **D74: entra**, como linha própria, nunca como status (status quebraria o append-only). ⚠️ E ele muda a leitura da duplicata: uma duplicata **já estornada** não pode continuar dizendo "estorne", senão o suporte devolve duas vezes — o alerta olha o **saldo**, sucessos menos estornos |

## Gaps conhecidos

- O `PRD-ADMIN` cobre o painel v1; avisos, suporte e cupons não estão nele. `user_stories_ref` vazio — D50-D53 substituem a rastreabilidade. Retroalimentar quando a fase fechar.
- `coder_agent_id` usa nomes genéricos. Confirmar que `frontend-developer`, `fullstack-developer`, `backend-developer`, `security-auditor` e `design-review` existem em `.claude/agents/`.
- O **sprint 3 está bloqueado** por `SPEC-WEB-SITE` 4.1 — dependência declarada, mas se a ordem for invertida a fase para.
- ⚠️ **Atualizado em 15/08: NENHUMA pergunta do dono continua aberta.** As três de 14/08 foram respondidas: **P31** → **D75** (meta de folga = 6 meses), **P32** → **D73** (a duplicata é de dinheiro, não de fatura) e **P33** → **D74** (o estorno entra). As três nasceram **com recomendação escrita**, para o dono confirmar ou recusar em vez de decidir em folha em branco — e a **P32 é o caso que justifica o formato**: o dono não confirmou, corrigiu. O que continua verdade: P20, P21 e P23 foram resolvidas em 31/07 e P22 em 07/08 — quem encontrar texto mandando "decidir P20" encontrou **defasagem, não bloqueio**. E **P24–P30 existem e estão resolvidas** (D61–D67), mas nasceram fora desta tabela: por isso as novas começam em **P31**. Quem abrir a próxima confere a tabela **e** as `decisoes`, porque as `D*` citam `P*` por número.
- **Processo — ✅ RESOLVIDO em 09/08 (`docs-writer`): relatório de gate agora é artefato.** `docs/gates/<sprint>-<gate>.md`, com data, veredito, o que foi exercido e achados; convenção na **regra 2 do `AGENTS.md`**, ponteiro na convenção de avaliação acima. **Por que no `AGENTS.md` e não na SPEC:** `docs/gates/` é caminho do repositório e o problema é de todo sprint de todo projeto — copiar a convenção para cada SPEC nova seria o mesmo fato em N lugares, decaindo em N ritmos. Não entrou regra nova: entraram 4 linhas **dentro** da regra 2, que já dizia "gate sem relatório bloqueia" e citava um artefato sem lugar definido — estava incumprível, não incompleta. **Retroatividade:** só o **sprint 4** ganhou relatório (reconstruído do registro denso de `sprints[3]`, declarando no cabeçalho que é reconstrução). Sprints 1, 2, 3 e 7 **não** ganharam — relatório fabricado de gate que rodou em julho tem aparência de prova e conteúdo de lembrança, o que é pior que a ausência; a ausência está registrada em `docs/gates/README.md`. **Fica aberto:** (a) `sprints[3].gates_resultado` não aponta para os cinco arquivos — é campo do `evaluator`; (b) ✅ **fechado no mesmo dia** — os 3 🟡 do gate de acessibilidade do sprint 4 **não estavam perdidos**, estavam com o `design-review`: um **corrigido** (`<label>` sem `htmlFor` em `coupon-filters.tsx`), um **investigado e fechado como provável falso positivo** (`aria-invalid` em `packages/ui/src/input.tsx` **vence** na folha compilada — o que se viu foi o atributo omitido fora do erro), e um **confirmado**, que virou **B66** (borda de campo a **2,91:1** sobre `--bg`, só no tema claro, vale para toda lista do painel, conserto do DS no sprint 5). Detalhe em `docs/gates/4-acessibilidade.md`. **Lição de processo:** o conteúdo existia e mesmo assim ficou irrecuperável por um dia, porque morava só na conversa de quem rodou o gate — o buraco exato que o artefato fecha.
- **Processo — ✅ RESOLVIDO em 09/08 (`docs-writer`): `design-dashboards` × regra 6.** A skill entrou nos `gates` do **sprint 5** e a regra 6 do `AGENTS.md` foi emendada para "uma vez por **redesenho de painel**, não por sprint". **A leitura que resolve:** `design-dashboards` desenha o **conjunto** das telas, não uma seção; rodá-la por sprint faria cada sprint redesenhar o painel inteiro para acrescentar uma tabela — trabalho jogado fora e fonte de deriva visual. O sprint 5 **é** o redesenho das 6 telas: o momento para o qual a skill foi feita. **Os sprints 1-4 não foram dispensados da regra** — a regra nunca quis dizer o que a leitura literal sugeria, e a emenda alinhou o texto ao uso real em vez de alinhar o passado a um texto ambíguo. **Sem aplicação retroativa:** reprovar quatro sprints aceitos por motivo **formal**, sem defeito encontrado em nenhum, custaria a confiança nos gates sem melhorar uma tela. Defeito de painel que apareça nos sprints 1-4 entra por `BUGS.md` e se resolve no sprint 5.
- **Processo — ✅ RESOLVIDO em 14/08 (`product-manager`), aberto desde 09/08: `sincronizar-docs` nos `gates`.** A régua: sprint que **cria ou muda** contrato (`data_models` ou `api_spec`) leva o gate na lista; sprint que só **consome** contrato existente, não. Universal continua universal (regra 7 do AGENTS.md) — o que a lista acrescenta é o **artefato cobrável**, do mesmo jeito que a regra 2 fez com os relatórios de gate: obrigação sem artefato é obrigação que ninguém consegue provar que cumpriu. Foi essa ausência que deixou **onze** divergências de `api_spec` chegarem juntas ao fechamento do sprint 4. **Primeira aplicação: sprint 14.** **Sem retroatividade**, pelo mesmo raciocínio do gap do `design-dashboards` — os sprints 9, 10, 12 e 13 estão em voo e não ganham gate no meio do caminho.
- **Processo — ✅ RESOLVIDO em 14/08 (`product-manager`): nenhum sprint entra em `review` sem `acceptance_criteria`.** Mora na **regra 3 do `AGENTS.md`**, com ponteiro na convenção de avaliação acima — mesmo desempate do relatório de gate: o problema é de toda SPEC do projeto. **Não entrou regra nova:** entraram linhas **dentro** da regra 3, que já mandava implementar "com seus casos alternativos e acceptance criteria" e não dizia **quem** os escreve nem **quando** — pressupunha um artefato cujo dono ninguém tinha nomeado. **O que a motivou:** três sprints deste épico abriram sem critério (10, 12 e 13), e o `evaluator` avaliou os três contra `escopo` + `restricoes_inegociaveis`, que é avaliar contra a **intenção** em vez de contra a **promessa**. O caso do 13 fecha o argumento: o sprint 12 tinha **escrito** a prescrição e o 13 abriu sem ela mesmo assim — prescrição em campo de texto não é régua; régua é o que bloqueia uma transição de estado. **Sem retroatividade punitiva:** 12 e 13 receberam critérios escritos depois, declarados como tal.
- **D57 aguarda o dono.** Ele pediu filtros em 06/08 e recebeu contraproposta (DIV8 com gatilho). Se mantiver o pedido, o caminho é **acionar o gatilho e abrir o sprint fullstack** — nunca injetar no sprint 5.
- **Processo — ✅ RESOLVIDO em 14/08: o espelho parou de mentir por omissão.** Este `.md` terminava no **sprint 6** enquanto o `.json` já tinha oito sprints a mais — três deles em `review` ou `in_progress`, com decisões (D67, D68, D70) que não existiam em lugar nenhum fora do JSON. Quem abrisse o espelho para se situar concluía que a fase acabava no pentest. **A divergência não estava registrada**, o que é o agravante: doc defasada com aviso é mapa incompleto; sem aviso, é mapa errado. As oito seções entraram acima, em nível de mapa — o `.json` continua canônico para features, acceptance criteria e `gates_resultado`. ⚠️ **O que fica de lição de processo:** o gate `sincronizar-docs` não aparece em `gates` de nenhum sprint (ver o item acima, aberto desde 09/08), e foi exatamente por isso que a defasagem atravessou sete sprints sem ninguém notar.
