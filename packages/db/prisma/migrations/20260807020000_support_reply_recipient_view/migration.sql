-- ============================================================================
-- View `support_reply_recipient` — o destinatário do aviso de resposta, e SÓ ele.
-- ============================================================================
--
-- SPEC-ADMIN-OPERACAO sprint 3. Fecha o `bloqueio_do_done` registrado na SPEC:
-- decisão do dono em 07/08/2026, opção B (view) sobre a opção C (conceder a
-- tabela `user` ao painel).
--
-- ─────────────────────────────────────────────────────────────────────────
-- O PROBLEMA
--
-- `resolverDestinatario` (packages/db/src/support-reply.ts) precisa do e-mail de
-- quem abriu o chamado para mandar o aviso "o suporte respondeu". Enquanto essa
-- função vivia em `apps/web` ela rodava como `zyma_app`; o sprint 3 a moveu para
-- `packages/db` — a transação de resposta passou a ser UMA só, compartilhada
-- pelos dois apps — e com isso ela passou a rodar TAMBÉM sob a conexão do
-- painel.
--
-- Conceder `SELECT ON "user"` ao `zyma_admin` resolveria em uma linha, e é o que
-- foi RECUSADO. A tabela tem `name`, `email`, `crm` (registro profissional do
-- médico) e `acceptedTermsVersion`, não está sob RLS, e o painel já tem SELECT
-- em `member` — que liga pessoa a clínica. Somando as duas, o painel passaria a
-- ver a identidade completa de todo médico de todas as clínicas, cross-tenant e
-- para sempre. O código precisa de UMA coluna de UMA linha.
--
-- ⚠️ E o guard não pegaria: `check-admin-access.mjs` só varre `apps/admin`, e a
-- leitura mora em `packages/db`. Concedido, o acesso ficaria disponível para
-- qualquer feature futura sem revisão.
--
-- ─────────────────────────────────────────────────────────────────────────
-- O QUE ESTA VIEW DÁ, E O QUE ELA NEGA
--
-- Duas colunas — `id` e `email` — de quem TEM vínculo com alguma clínica.
-- `name`, `crm` e `acceptedTermsVersion` ficam fora; conta sem `member` fica
-- fora. Uma leitura que peça qualquer outra coisa falha com `permission denied`
-- em vez de funcionar em silêncio, que é o ponto inteiro de existir um objeto
-- estreito em vez de um GRANT largo.
--
-- O nome também é parte da defesa: `support_reply_recipient` explica sozinho por
-- que existe. Um `GRANT SELECT ON "user"` não explica nada, e daqui a um ano
-- seria lido como "abriram o user para o painel".
--
-- ─────────────────────────────────────────────────────────────────────────
-- SEM `security_invoker`, E ISSO É DELIBERADO
--
-- Por padrão a view executa com os privilégios de QUEM A CRIOU (o owner), não de
-- quem a consulta. É o que se quer aqui, por dois motivos:
--
--   1. o painel (`zyma_admin`) não tem — e não deve ter — SELECT em `user`. Com
--      `security_invoker = true` a view herdaria a falta e não serviria para
--      nada;
--   2. o `EXISTS` sobre `member` precisa enxergar o vínculo INDEPENDENTE do
--      `app.current_tenant`. Sob invoker, o `zyma_app` (que roda dentro da RLS)
--      avaliaria o EXISTS sem contexto de tenant e a view voltaria vazia — o
--      e-mail do lado da CLÍNICA pararia de sair, trocando um problema por dois.
--
-- A contrapartida está declarada: quem tem SELECT na view lê o e-mail de
-- qualquer pessoa com vínculo, sem recorte de clínica. É o mínimo que a função
-- exige (o painel é cross-tenant por natureza), e o recorte por clínica continua
-- sendo feito no código, pelo `member.findFirst` do tenant do chamado.
--
-- ─────────────────────────────────────────────────────────────────────────
-- ADITIVA. Desfazer é `DROP VIEW support_reply_recipient;` — nenhum dado é
-- perdido, porque a view não guarda dado nenhum: é uma consulta com nome.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE VIEW support_reply_recipient AS
  SELECT u."id", u."email"
  FROM "user" u
  WHERE EXISTS (SELECT 1 FROM "member" m WHERE m."userId" = u."id");

-- ── O muro de escrita, pela QUARTA vez ──────────────────────────────────────
--
-- `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES` que concede
-- SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em toda RELAÇÃO criada depois dele —
-- e "relação" inclui VIEW, não só tabela. Já mordeu em `PlanEntitlement`,
-- `PlanPricing` e `Announcement`; aqui morderia pior.
--
-- Esta view é AUTO-ATUALIZÁVEL pelo Postgres (um único `FROM`, sem agregação,
-- sem DISTINCT, sem GROUP BY — o `WHERE ... EXISTS` não desqualifica). Quer
-- dizer que, sem o REVOKE abaixo, um `UPDATE support_reply_recipient SET email =
-- '...'` do runtime do web REESCREVERIA `user.email` — a coluna de LOGIN, por
-- uma porta que não passa por auth, por validação nem por auditoria.
--
-- Nenhum código faz isso hoje. É parede de profundidade, não correção de
-- vazamento ativo — e é exatamente o tipo de porta que ninguém procura.
REVOKE INSERT, UPDATE, DELETE ON support_reply_recipient FROM zyma_app;

-- Leitura o `zyma_app` PRECISA: o `apps/web` chama a MESMA
-- `recordAdminSupportReply`, e é ela que resolve o destinatário. Reafirmado aqui
-- por clareza — o GRANT já veio do default privileges, e GRANT é idempotente.
GRANT SELECT ON support_reply_recipient TO zyma_app;

-- O GRANT do `zyma_admin` NÃO mora aqui, de propósito: os privilégios do painel
-- são allowlist revisado à mão em `packages/db/prisma/sql/grant-admin-write.sql`,
-- que não é migration e só é aplicado no corte para produção (o papel nem existe
-- em dev). A linha correspondente já está lá.
