# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 3 · Controle do suporte

> Pré-requisito satisfeito: o sprint 7 fechou `done` e está mergeado em `dev`
> (`feat/admin-s7-busca`). A cadeia 1 → 2 → 7 → 3 está íntegra.
>
> Este é o sprint que fecha o laço aberto desde o sprint 4 do web: hoje a clínica
> abre chamado e **não existe ninguém do outro lado para responder**.

---

## O que já existe — e é mais do que parece

Levantado por varredura no código antes de escrever este prompt. Cada item
abaixo é coisa pronta que o sprint **reusa**, não constrói.

**1. A transação de resposta já existe, testada, e foi escrita para você.**
`apps/web/lib/support-service.ts:229` — `recordAdminSupportReply`, com doc-comment
que diz literalmente "PORTA DO PAINEL ADMIN … assinatura estável, pensada para
ser chamada de fora do `apps/web`". Contrato:
`{ tenantId, ticketId, adminUserId, body }`, validado por
`AdminReplySupportTicketSchema` (`packages/contracts/src/support.ts:270`). Numa
transação: mensagem ADMIN · `lastMessageAt` por comparação · status →
RESPONDIDO · `Notification` `suporte_respondido` · `AuditLog`. O e-mail sai fora
da transação, por `after()`.

**2. O índice da fila já existe.** `schema.prisma:506` —
`@@index([status, lastMessageAt])`, com comentário que nomeia este uso: "Fila do
admin (cross-tenant): abertos, mais antigos sem resposta primeiro."

**3. `supportTicket` e `supportMessage` já estão no allowlist do guard**
(`check-admin-access.mjs:112-113`), pré-autorizados com o motivo escrito (D44:
ticket é só texto, sem anexo).

**4. As regras de transição de status são compartilhadas** e importáveis pelos
dois apps: `packages/contracts/src/support.ts` — `nextStatusAfterAdminReply`,
`aceitaRespostaDoUsuario`, `nextLastMessageAt`, `SUPPORT_BODY_MAX`,
`SUPPORT_PAGE_SIZE`. **Não reimplemente nenhuma.**

**5. O normalizador de busca do sprint 7** — `packages/db/src/search-key.ts`:
`normalizeText`, `buildSearchKey`, `searchTermVariants`. Mais
`apps/admin/lib/like-escape.ts` (`escapeLikeWildcards`), do sprint 1.

**6. O mecanismo de navegação em voo** — `apps/admin/lib/navegacao-em-voo.ts`,
extraído no sprint 2, com `test/navegacao-em-voo.test.tsx`. A fila tem dois
filtros, busca e paginação em `searchParams`. **Reuse; não escreva um segundo.**

---

## A pegadinha da ordenação — leia, é o motivo deste sprint vir depois do 7

O sprint 7 rodou antes **para que a busca desta tela não nascesse com o bug de
acento do B48**. Mas o sprint 7 resolveu isso para o nome da **clínica** — a
coluna `searchKey` foi criada em `organization`, e só lá.

**A busca desta tela é por ASSUNTO do chamado, e `SupportTicket.subject` não tem
`searchKey` nenhuma.** Se você só chamar `searchTermVariants` e comparar contra
`subject` cru, o bug volta inteiro: "manutenção" não acha "manutencao". `ILIKE`
é case-insensitive, nunca accent-insensitive.

O que herdar do sprint 7 é o **método**, não a coluna: `SupportTicket` ganha sua
própria `searchKey`, derivada do assunto, preenchida pela mesma extensão de
Prisma Client (`packages/db/src/client.ts:117-149`, que hoje só cobre
`organization`). Índice junto, backfill na migration, e o mesmo cuidado do
sprint 7 — a lógica em TypeScript, a migration só aplica.

⚠️ Aquela extensão tem um buraco documentado em `client.ts:111-115`: **não cobre
`updateMany`**. Herde o buraco conscientemente ou feche-o; não descubra depois.

---

## Três bloqueios reais que o SPEC não registra

**BLOQUEIO 1 — o GRANT. É o mais perigoso porque não falha em dev.**

`packages/db/prisma/sql/grant-admin-write.sql` **não concede `SupportTicket` nem
`SupportMessage`** ao `zyma_admin`. O arquivo é allowlist explícito de propósito
(cabeçalho, linhas 12-14: "a role tem BYPASSRLS, então o GRANT é a ÚNICA parede
de banco… uma tabela nova NÃO deve nascer acessível ao Admin").

A armadilha: em dev o painel conecta como `neondb_owner`, então **tudo funciona
e nada avisa**. A falha aparece no dia do corte para produção, com o painel cego.
E existe uma assimetria que ninguém checa: o **guard do lint já diz sim**
(item 3 acima), o **banco diz não**, e nenhum CI cruza os dois.

Acrescente as duas linhas ao arquivo, no bloco de negócio, com o comentário do
motivo. `SupportTicket` precisa de SELECT + UPDATE (status, atribuição,
`lastMessageAt`); `SupportMessage` de SELECT + INSERT.

**BLOQUEIO 2 — o e-mail de chamado aberto não tem link, e não é esquecimento.**

`supportTicketOpenedEmail` (`apps/web/lib/email-templates.ts:183`) não tem `<a>`,
não tem botão, não tem URL. O doc-comment (linhas 160-167) explica: a fila do
admin não existia, então o botão apontaria para o nada. **Agora existe — o
template ganha o link.**

Cuidado: `appBaseUrl()` (`:38`) resolve `NEXT_PUBLIC_APP_URL`, que é o **web**.
O link precisa apontar para o **admin**. Isso é env nova (ex.:
`ADMIN_BASE_URL`), com fallback consciente e documentada em
`docs/ENVS-POR-APP.md`. Compare com `supportReplyEmail:138`, que já monta link
do lado do web e serve de modelo de estrutura.

**BLOQUEIO 3 — os rótulos em pt-BR moram no app errado para reuso.**

`apps/web/components/suporte/support-labels.ts` tem `SUPPORT_CATEGORY_LABEL`,
`SUPPORT_STATUS_LABEL`, `SUPPORT_STATUS_BADGE`. O admin **não pode importar de
`apps/web`**. Duplicar significa duas listas de rótulos que divergem no dia em
que uma categoria nova entrar — e o usuário lê "Cobrança" numa tela e "Financeiro"
na outra. Mova para `packages/contracts` (onde o resto do vocabulário de suporte
já mora) e faça o web importar de lá.

---

## A decisão de arquitetura deste sprint — já tomada, não reabra

O admin precisa escrever `Notification` e `AuditLog`, que são **tabelas do
tenant** e **não estão** no `MODELS_PERMITIDOS` do guard — de propósito.

**Decisão do dono (07/08/2026): MOVER `recordAdminSupportReply` para
`packages/db`**, num módulo próprio e estreito, e o
`apps/admin/lib/business-data-access.ts` passa a chamá-lo. O `apps/web` passa a
importar do mesmo lugar — uma implementação só.

As duas alternativas e por que foram recusadas, para você não "melhorar" isso no
meio do caminho:

- **Duplicar no admin** (com `notification`/`auditLog` no allowlist): põe uma
  transação de cinco escritas em dois lugares. Um dia o web muda
  `nextStatusAfterAdminReply` e o admin não acompanha, e o desencontro cai na
  trilha de auditoria — que é justamente o registro que precisa estar certo.
- **Admin chama o web por HTTP**: é o mais fiel à invariante, mas troca uma
  transação atômica por um pedido de rede. Resposta perdida no caminho = o admin
  não sabe se a resposta do suporte chegou. Inaceitável numa tela de suporte.

**A ressalva da decisão, e a mitigação obrigatória:** o guard só varre
`apps/admin`, então mover o código faz a capacidade **sumir do allowlist** que
alguém audita depois. Duas exigências, não opcionais:

1. O módulo em `packages/db` faz **só a resposta de suporte**. Nada genérico,
   nada que aceite "escreva qualquer Notification". A assinatura continua
   `{ tenantId, ticketId, adminUserId, body }`.
2. `check-admin-access.mjs` ganha um **comentário** no `MODELS_PERMITIDOS`
   registrando que a resposta de suporte escreve `Notification` e `AuditLog` do
   tenant por esse módulo, e por quê. Quem auditar a lista precisa achar isso
   sem ler o código todo.

---

## Cole isto na sessão de código

```
Sprint 3 — Controle do suporte · projeto Zyma (admin)

1. Rode `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.

2. Leia, nesta ordem:
   - AGENTS.md — regra 6 e as invariantes clínicas. O admin NÃO vê dado
     clínico; o guard reprova o LINT.
   - docs/specs/SPEC-ADMIN-OPERACAO.json, sprint 3 completo (features 3.1,
     3.2, 3.3), mais P22 (RESOLVIDA: chamado de clínica cancelada CONTINUA
     na fila, com selo) e `convencao_de_avaliacao`.
   - apps/web/lib/support-service.ts — recordAdminSupportReply e o doc-comment
     dela. É a função que você vai MOVER, não reescrever.
   - packages/contracts/src/support.ts — o vocabulário compartilhado inteiro.
   - packages/db/src/search-key.ts e packages/db/src/client.ts:111-149 — o
     método de normalização de busca e o buraco documentado do updateMany.
   - apps/admin/lib/business-data-access.ts (readAnnouncements/readOrganizations
     como molde) e apps/admin/lib/admin-audit.ts.
   - apps/admin/app/(admin)/clientes/ inteiro — a fila é espelho estrutural
     dessa tela, incluindo os filtros em searchParams.

3. ANTES DAS FEATURES — três bloqueios, na ordem:
   3a. grant-admin-write.sql: SELECT+UPDATE em SupportTicket, SELECT+INSERT em
       SupportMessage, com comentário do motivo. NÃO falha em dev (o painel
       conecta como owner) — falha no corte para produção. Não pule.
   3b. Mover recordAdminSupportReply para packages/db, módulo estreito, e o
       apps/web passa a importar de lá. Comentário no MODELS_PERMITIDOS do
       check-admin-access.mjs registrando que a resposta escreve Notification
       e AuditLog do tenant por esse módulo.
   3c. Mover SUPPORT_CATEGORY_LABEL / SUPPORT_STATUS_LABEL / SUPPORT_STATUS_BADGE
       de apps/web/components/suporte/support-labels.ts para
       packages/contracts, e o web importa de lá.

4. FEATURE 3.1 — leitura da fila e resposta (api_endpoint):
   - readSupportTickets e writeSupportReply em business-data-access.ts. É o
     ÚNICO arquivo do admin que importa @repo/db.
   - recordAdminAudit ANTES da query (fail-closed: sem auditoria, sem dado) —
     mesmo padrão de business-data-access.ts:337.
   - Ordenação padrão: mais ANTIGO sem resposta primeiro, usando o índice
     @@index([status, lastMessageAt]) que JÁ existe. Não é o mais recente —
     o que dói é o ticket esquecido.
   - Paginação REAL com skip/take. NÃO repita o .slice() em memória que o
     caminho com filtro de clientes fazia; o sprint 7 acabou de consertar
     aquilo, não reintroduza o padrão aqui.
   - Desempate { id: 'asc' } no orderBy (herança do sprint 1: sem ele, o
     LIMIT/OFFSET perde linha entre páginas — 25 de 80 rodadas medidas).
   - Acrescente ao union tipado de admin-audit.ts: support.queue_listed,
     support.ticket_viewed, support.replied, support.status_changed,
     support.assigned.

5. FEATURE 3.2 — a fila (/suporte, listagem):
   - searchKey em SupportTicket, derivada do assunto, pela MESMA extensão de
     Prisma Client do sprint 7. Ler a seção "pegadinha da ordenação" acima:
     o sprint 7 resolveu isso para organization, NÃO para o assunto do ticket.
   - filtros de status e categoria + busca + paginação em searchParams, USANDO
     apps/admin/lib/navegacao-em-voo.ts. Não escreva um segundo mecanismo.
   - Table do sprint 1; destaque para >48h sem resposta; vazio dizendo "está
     tudo respondido", não tabela vazia.
   - Clínica com assinatura cancelada: CONTINUA na fila, com selo (P22). O
     selo calibra o tom da resposta, não despriorizada.
   - "Suporte" no nav (apps/admin/app/(admin)/_components/admin-nav.tsx:28) —
     vai a 5 itens. ATENÇÃO: o B50 registra que com 4 itens a tira já nasce
     ~78px fora da tela em 375px, e o B57 diz que o padrão (tira rolável) está
     errado. NÃO conserte aqui — é o sprint 5. Mas registre em docs/BUGS.md
     o número novo com 5 itens, medido.

6. FEATURE 3.3 — thread e resposta (/suporte/[ticketId], detalhe):
   - thread cronológica, campo de resposta, mudança de status, atribuição
     (o campo assignedAdminId JÁ existe em schema.prisma:494, sem uso).
   - contexto da clínica ao lado: plano, status, cadastro, link para
     /clientes/[tenantId]. NENHUM dado clínico.
   - erro de envio NÃO perde o texto digitado. Este é literalmente o B35 do
     sprint 4 do web: falha de TRANSPORTE rejeita a promessa e o
     setEnviando(false) nunca roda. try/catch em volta do await da action,
     não só o tratamento do {ok:false}.
   - responder usa o módulo movido em 3b. A resposta é salva MESMO se o
     e-mail falhar (o e-mail sai fora da transação, e
     entregarAvisoDeResposta nunca lança — packages/core/src/support/
     reply-delivery.ts:160-167).

7. Gates (ver convencao_de_avaliacao):
   - testar-sistema:features → qa-tester
   - verificar-seguranca:full → security-auditor (o piso ESCALA para full:
     é api_endpoint que lê corpo de ticket, que pode conter PHI apesar do
     aviso na tela do usuário)
   - testar-sistema:falhas → qa-tester (integração de e-mail)
   - conserta-design-ruim e acessibilidade → design-review

8. Feche com evaluator e boas-praticas-git-codigo: branch
   feat/admin-s3-suporte, base dev.

Gate vermelho → corrigir-bugs e o sprint volta a in_progress.
```

---

## O que o evaluator vai cobrar (é critério, não extra)

- `pnpm --filter admin lint` → exit 0. Nenhuma tabela clínica tocada.
- A fila volta ordenada por `lastMessageAt` ascendente entre os não respondidos.
- Paginação com `skip`/`take` provada no log de query — não `.slice()`.
- Falha de e-mail mantém a `SupportMessage` gravada e captura no Sentry.
- Auditoria que falha **impede** a leitura (fail-closed).
- Corpo de 5.001 caracteres → 400.
- Buscar "manutenção" e "manutencao" devolve o **mesmo** conjunto. É o critério
  que prova que a herança do sprint 7 foi aplicada ao assunto, e não só copiada.
- Resposta do usuário em ticket fechado reabre e volta para a fila.
- As 5 ações novas no union tipado de `admin-audit.ts`.

## O que fica de fora de propósito

- **Consertar o nav em 375px** — B50 e B57, sprint 5. Aqui só se mede e registra.
- **Lock entre dois admins no mesmo ticket** — DIV4. A UI mostra quem está
  atribuído e não promete exclusividade.
- **RBAC** — DIV1. Todo `AdminUser` continua vendo tudo.

## Depois deste

Sprint 4 (cupons), que tem `pre_requisito: 1` e já estava liberado. Depois o 5
(redesenho das 6 telas, onde caem B49, B50, B52, B53, B56 e B57) e o 6 (pentest
do admin, `release: true`, que fecha a fase).
