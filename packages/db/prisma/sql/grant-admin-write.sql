-- ============================================================================
-- GRANTs escopados do ADMIN (D6) — least-privilege. ARTEFATO DE PRODUÇÃO.
-- ============================================================================
--
-- ⚠️ NÃO É MIGRATION. Precisa ser aplicado À MÃO, como owner (DIRECT_URL).
--
-- ⚠️⚠️ E O RELÓGIO JÁ VIROU (confirmado pelo dono em 08/08/2026): **produção já
-- usa o `zyma_admin`**, enquanto dev continua no `neondb_owner` (D5). Isto
-- deixou de ser "aplicar antes de produção algum dia" e virou **PRÉ-CONDIÇÃO DO
-- PRIMEIRO DEPLOY DO PAINEL**. Este arquivo NUNCA foi aplicado; subir o
-- `apps/admin` sem rodá-lo entrega um painel cego — toda tela de dado volta
-- vazia ou em erro, e nenhum sintoma aparece antes.
--
-- ⚠️ E é justamente essa assimetria (owner em dev, role escopada em produção)
-- que torna a classe de defeito INVISÍVEL no desenvolvimento: em dev tudo
-- funciona porque o owner pode tudo. O único guarda contra isso é o
-- `apps/admin/scripts/check-grants-vs-code.mjs`, que roda no `lint` e cruza
-- estas linhas com o que o código de fato executa. Ele já pegou seis
-- privilégios faltando que teriam quebrado a resposta a chamado em produção.
--
-- Espelha a migration de grants do zyma_app (20260721000001_app_role_grants),
-- mas com a filosofia INVERTIDA: em vez de GRANT em TODAS as tabelas (o zyma_app
-- roda dentro do RLS, então o RLS é quem restringe), aqui a role tem BYPASSRLS,
-- então o GRANT é a ÚNICA parede de banco. Por isso é um ALLOWLIST explícito, e
-- NÃO há ALTER DEFAULT PRIVILEGES: uma tabela nova (clínica, por exemplo) NÃO
-- deve nascer acessível ao Admin — o acesso é concedido a dedo, revisado.
--
-- Idempotente: pode rodar de novo. Rodar como owner (DIRECT_URL). PlanPricing é
-- criada no Sprint 6 (Feature 6.1) — a linha correspondente só terá efeito
-- depois disso; aplicar este arquivo ANTES de produção (fim do épico) já a
-- encontra criada.
-- ----------------------------------------------------------------------------

-- 0) Cria o papel sem LOGIN se faltar (para CI / banco descartável conseguir
--    aplicar os grants). LOGIN + senha vêm de provision-admin-role.sql.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zyma_admin') THEN
    CREATE ROLE zyma_admin NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Invariante VERIFICADO: o Admin PRECISA de BYPASSRLS para ler Subscription /
-- UsageCounter / TenantEntitlementOverride (FORCE RLS) cross-tenant. Sem isto a
-- role veria ZERO linha e o Admin ficaria cego em silêncio — falha ALTO.
DO $$
DECLARE
  r record;
BEGIN
  SELECT rolbypassrls INTO r FROM pg_roles WHERE rolname = 'zyma_admin';
  IF NOT r.rolbypassrls THEN
    RAISE EXCEPTION
      'zyma_admin sem BYPASSRLS: leituras cross-tenant do Admin retornariam vazio. Rode provision-admin-role.sql / ALTER ROLE zyma_admin BYPASSRLS.';
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO zyma_admin;

-- ── LEITURA (allowlist de negócio) ──────────────────────────────────────────
-- Exatamente o que business-data-access.ts lê. Nenhuma tabela clínica. Sem
-- SELECT em Patient/ProntuarioEntry/ProntuarioDraft/Document/ConsultationSession
-- de propósito: o banco NEGA a leitura clínica mesmo que o código tente.
GRANT SELECT ON "organization"                TO zyma_admin;
GRANT SELECT ON "member"                      TO zyma_admin;
GRANT SELECT ON "Subscription"                TO zyma_admin;
GRANT SELECT ON "UsageCounter"                TO zyma_admin;
GRANT SELECT ON "PlanChangeIntent"            TO zyma_admin;
GRANT SELECT ON "AiUsageEvent"                TO zyma_admin;
GRANT SELECT ON "PlanEntitlement"             TO zyma_admin;
GRANT SELECT ON "TenantEntitlementOverride"   TO zyma_admin;

-- ── ESCRITA COMERCIAL (D6) ──────────────────────────────────────────────────
-- A escrita que hoje é REVOKE para o zyma_app (Épico 21). Sem DELETE: o Admin
-- edita e concede exceção, não apaga catálogo/exceção.
GRANT INSERT, UPDATE ON "PlanEntitlement"           TO zyma_admin;
GRANT INSERT, UPDATE ON "TenantEntitlementOverride" TO zyma_admin;
-- PlanPricing: criada no Sprint 6 (Feature 6.1). Descomentar/aplicar quando existir.
-- ⚠️ O SELECT faltava e o catálogo é LIDO em três pontos de
-- business-data-access.ts (readPlanCatalog e as duas escritas, que releem antes
-- de gravar). Achado pelo gate verificar-seguranca:full do sprint 3, pelo mesmo
-- cruzamento GRANT×código que pegou as linhas do suporte abaixo.
GRANT SELECT, INSERT, UPDATE ON "PlanPricing"       TO zyma_admin;

-- ── AVISOS DE PLATAFORMA (SPEC-ADMIN-OPERACAO Sprint 2) ─────────────────────
-- Lembrete de por que estas duas linhas existem: NÃO há ALTER DEFAULT
-- PRIVILEGES para o zyma_admin (ver o cabeçalho), então tabela nova não nasce
-- acessível ao Admin. Toda migration que cria tabela do domínio comercial
-- precisa passar por aqui a dedo — é o preço, consciente, de o allowlist ser
-- explícito.
--
-- Announcement: o painel cria, edita, publica e arquiva. SEM DELETE — arquivar
-- tira o aviso do app e mantém a linha (a auditoria referencia o id).
GRANT SELECT, INSERT, UPDATE ON "Announcement" TO zyma_admin;
-- AnnouncementRead: SELECT e mais nada. O painel só CONTA quantos leram cada
-- aviso; quem escreve aqui é o app da clínica (zyma_app), sob a policy de RLS.
-- Sem INSERT/UPDATE/DELETE o banco impede o Admin de forjar ou apagar leitura —
-- uma métrica que o próprio medidor pode reescrever não mede nada.
GRANT SELECT ON "AnnouncementRead" TO zyma_admin;

-- ── SUPORTE (SPEC-ADMIN-OPERACAO Sprint 3) ──────────────────────────────────
-- Mesmo lembrete das duas linhas acima: sem ALTER DEFAULT PRIVILEGES, tabela
-- nova NÃO nasce acessível ao Admin. Estas duas foram criadas pelo sprint 4 da
-- SPEC-WEB-SITE e ficaram sem GRANT até aqui — e a falta NÃO aparece em dev,
-- porque em dev o painel conecta como `neondb_owner`. Ela aparece no corte para
-- produção, com a fila de suporte cega.
--
-- ⚠️ TRATE O CORPO COMO DADO PESSOAL SENSÍVEL. O assunto e as mensagens são
-- texto LIVRE da clínica e PODEM conter dado de paciente. A ausência de anexo
-- (D44), o aviso na tela e o teto de 5.000 caracteres são MITIGAÇÃO de uma
-- porta, não classificação do dado. O que estas duas linhas concedem é o
-- MÍNIMO para operar a fila — e o painel nunca edita nem apaga mensagem.
--
-- SupportTicket: SELECT para a fila e o detalhe; UPDATE para status, atribuição
-- (`assignedAdminId`) e `lastMessageAt`. SEM INSERT — quem abre chamado é a
-- clínica, pelo app; um painel que abre chamado em nome de alguém falsifica a
-- origem da conversa. SEM DELETE, como no resto do domínio.
GRANT SELECT, UPDATE ON "SupportTicket" TO zyma_admin;
-- SupportMessage: SELECT para ler a thread e INSERT para responder. SEM UPDATE
-- e SEM DELETE de propósito: mensagem de suporte é registro de conversa, e a
-- SPEC é explícita em que não existe editar mensagem alheia. O banco garante
-- isso mesmo que alguém escreva o código um dia.
GRANT SELECT, INSERT ON "SupportMessage" TO zyma_admin;

-- ── AS DUAS TABELAS DO TENANT QUE A RESPOSTA ESCREVE ────────────────────────
--
-- ⚠️ LEIA ISTO ANTES DE ACHAR QUE FOI DESCUIDO. `Notification` e `AuditLog` são
-- tabelas DO TENANT e ficam fora do `MODELS_PERMITIDOS` do guard do painel de
-- propósito. Ainda assim o painel as escreve — porque responder um chamado é UMA
-- transação de cinco escritas, e ela mora em `packages/db/src/support-reply.ts`,
-- compartilhada com o `apps/web` (decisão do dono, 07/08/2026).
--
-- O acesso continua ESTREITO onde importa: o módulo tem assinatura fixa
-- (`{ tenantId, ticketId, adminUserId, body }`) e corpo literal — não há
-- parâmetro que escolha tabela, tipo de aviso ou ação de auditoria. O GRANT
-- abaixo concede o mínimo que aquela transação executa, e nada além.
--
-- Sem estas quatro linhas a resposta ao chamado NÃO FUNCIONA EM PRODUÇÃO — nem
-- uma vez. O primeiro `findUnique` em `Notification` volta `permission denied`,
-- a transação inteira faz rollback e a tela diz "não foi possível enviar".
-- E não aparece em dev, porque em dev o painel conecta como `neondb_owner`.
-- Achado pelo gate `verificar-seguranca:full` do sprint 3, com o cruzamento
-- GRANT×código que virou `apps/admin/scripts/check-grants-vs-code.mjs`.
--
-- Notification: SELECT+DELETE+INSERT. O aviso do sino é UMA linha por chamado
-- (`dedupeKey`), apagada e recriada a cada resposta para o aviso novo não ficar
-- enterrado — `Notification` não tem `updatedAt` e o sino ordena por `createdAt`.
-- Sem UPDATE: o módulo não edita aviso, recria.
GRANT SELECT, INSERT, DELETE ON "Notification" TO zyma_admin;
-- AuditLog: INSERT e mais nada. É a trilha DA CLÍNICA ("o suporte respondeu
-- aqui"), distinta da `AdminAuditLog` ("o que a Zyma fez"). Sem SELECT: o painel
-- grava a linha e nunca lê a trilha do tenant — ler seria enxergar a atividade
-- interna da clínica, que não é dado de negócio dela. Sem UPDATE/DELETE pelo
-- mesmo motivo da AdminAuditLog: append-only garantido pelo BANCO.
GRANT INSERT ON "AuditLog" TO zyma_admin;

-- ── O DESTINATÁRIO DO AVISO DE RESPOSTA — pela view, nunca pela tabela ──────
--
-- ⚠️ NOTE O QUE **NÃO** ESTÁ AQUI: `GRANT SELECT ON "user"`. A ausência é
-- decisão, não esquecimento — do dono, em 07/08/2026.
--
-- `resolverDestinatario` (packages/db/src/support-reply.ts) precisa do e-mail de
-- quem abriu o chamado. Enquanto a função vivia em `apps/web` ela rodava como
-- `zyma_app`; o sprint 3 a moveu para `packages/db` (a transação de resposta
-- virou UMA só, compartilhada) e ela passou a rodar também sob a conexão do
-- painel.
--
-- Conceder a tabela resolveria em uma linha e daria muito mais do que o código
-- pede: `user` tem `name`, `email`, `crm` e `acceptedTermsVersion`, não está sob
-- RLS, e o painel já tem SELECT em `member` — que liga pessoa a clínica. Somando
-- as duas, o painel veria a identidade de todo médico de todas as clínicas,
-- cross-tenant e permanentemente. O código precisa de UMA coluna de UMA linha.
--
-- A view (`20260807020000_support_reply_recipient_view`) devolve `id` e `email`
-- de quem tem vínculo, e mais nada. Leitura que peça `name` ou `crm` falha com
-- `permission denied` em vez de funcionar em silêncio — que é o ponto de existir
-- um objeto estreito em vez de um GRANT largo.
GRANT SELECT ON "support_reply_recipient" TO zyma_admin;

-- TenantSuspension (Sprint 8, D61-D66): o painel suspende e reativa clínica.
--
-- SELECT + INSERT: cada suspensão é um EVENTO novo, nunca uma edição — o
-- histórico é o produto (ver o docblock do modelo).
--
-- ⚠️ O UPDATE é POR COLUNA, e é a parte que importa. Reativar escreve
-- `reactivatedAt`/`reactivatedByAdminId` e MAIS NADA. Com UPDATE de tabela
-- inteira, um admin poderia reescrever o `reason` de uma suspensão antiga ou
-- trocar quem a aplicou — apagando do registro justamente o que uma investigação
-- de denúncia vai procurar. O evento fica imutável no que importa.
--
-- SEM DELETE: suspensão não se apaga, se reativa.
--
-- ⚠️ NOTE O QUE NÃO MUDOU: `organization` continua `GRANT SELECT` puro (linha
-- 65). A suspensão morar em tabela própria é o que permitiu manter aquela
-- parede intacta — se fosse coluna, o painel precisaria de UPDATE em
-- `organization` inteira.
GRANT SELECT, INSERT ON "TenantSuspension" TO zyma_admin;
GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- SubscriptionEvent (Sprint 10): o que a ASSINATURA fez, do lado do Stripe.
--
-- SELECT e MAIS NADA. Quem escreve é o webhook do `apps/web` (role `zyma_app`),
-- porque o fato é do Stripe, não do painel. O painel LÊ para montar a linha do
-- tempo da ficha do cliente.
--
-- A separação não é burocrática: se o painel pudesse escrever aqui, a mesma
-- tabela passaria a misturar "o que aconteceu com a assinatura" com "o que o
-- admin disse que aconteceu" — e a primeira perderia o valor que tem numa
-- denúncia justamente por poder ter sido escrita por quem está sendo auditado.
-- O que o admin faz vira linha na `AdminAuditLog`, que é outra trilha.
-- ----------------------------------------------------------------------------
GRANT SELECT ON "SubscriptionEvent" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- TenantCharge (Sprint 14): quantas vezes o cartão do cliente foi movimentado.
--
-- SELECT e MAIS NADA, e aqui a regra vale ainda mais que na tabela de cima. Esta
-- é a tabela que o painel lê quando um cliente diz "vocês me cobraram duas
-- vezes" — o valor dela numa denúncia vem de ela NÃO poder ter sido escrita por
-- quem está sendo questionado. Quem grava é o webhook do `apps/web` (role
-- `zyma_app`), a partir do que o Stripe entregou assinado.
--
-- ⚠️ Não confundir com `CompanyLedgerEntry` logo abaixo: aquele é o caixa da
-- EMPRESA e não tem `tenantId`; este é do CLIENTE e vive sob RLS. A fronteira
-- entre os dois é o que impede receita digitada de se disfarçar de importada, e
-- o sprint 14 foi construído para não atravessá-la.
-- ----------------------------------------------------------------------------
GRANT SELECT ON "TenantCharge" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- ⚠️ `_prisma_migrations` — E ESTA LINHA É UM ACHADO DE GATE, NÃO CONVENIÊNCIA.
--
-- Achada pelo `verificar-seguranca:full` do sprint 14 (15/08/2026), e é a MESMA
-- armadilha dev × produção que este arquivo já descreve no cabeçalho: em DEV o
-- painel roda como `neondb_owner`, que é DONO desta tabela e enxerga tudo; em
-- PRODUÇÃO ele roda como `zyma_admin`, cujos privilégios saem exclusivamente
-- daqui (o `provision-admin-role.sql` só concede CONNECT, e não há
-- `ALTER DEFAULT PRIVILEGES`, de propósito).
--
-- Sem esta linha, `chargeRegistryStart()` — que responde "desde quando esta base
-- registra cobrança" — falharia com `permission denied for table
-- _prisma_migrations` na primeira leitura real em produção. E falharia de um
-- jeito que ninguém investiga: desde o gate `testar-sistema:falhas` a leitura
-- DEGRADA para "não sei desde quando" em vez de derrubar o histórico. O
-- acceptance criterion 12 do sprint 14 — a tela DIZ a data — simplesmente nunca
-- seria satisfeito em produção, e nada ficaria vermelho.
--
-- ⚠️ POR QUE NENHUM GUARD PEGARIA: `check-grants-vs-code.mjs` varre `apps/admin`
-- procurando `prisma.<model>`. Esta leitura é `$queryRaw` dentro de um módulo
-- estreito de `packages/db` (o painel não pode rodar SQL cru), então ela é
-- INVISÍVEL para o guard — o mesmo custo consciente já registrado para o
-- `recordAdminSupportReply`. A trava que fecha a classe é
-- `apps/admin/test/grants-dos-modulos-estreitos.test.ts`.
--
-- O que se expõe: nome, checksum e data das migrations desta base. É metadado da
-- própria infraestrutura do painel, e SELECT é o mínimo que satisfaz o critério.
-- Escrita continua fora de questão — reescrever `_prisma_migrations` é como se
-- corrompe um histórico de schema.
-- ----------------------------------------------------------------------------
GRANT SELECT ON "_prisma_migrations" TO zyma_admin;

-- ── AUDITORIA ───────────────────────────────────────────────────────────────
-- AdminAuditLog é APPEND-ONLY (US4): só INSERT + SELECT, SEM UPDATE/DELETE —
-- a imutabilidade fica garantida pelo BANCO, não só por convenção da app.
-- (Nota: o founder listou "INSERT/UPDATE" para AdminAuditLog; UPDATE foi
--  deliberadamente omitido por causa de US4 — ver relatório/SEGURANCA-ADMIN.md.)
GRANT SELECT, INSERT ON "AdminAuditLog" TO zyma_admin;

-- ── AUTENTICAÇÃO DO ADMIN (Better Auth) ─────────────────────────────────────
-- A instância adminAuth precisa de DML completo nas tabelas Admin* (cria
-- sessão no login, apaga no logout/expiração, atualiza conta no change-password,
-- grava/verifica o segundo fator). Não incluído na lista do founder, mas sem
-- isto o LOGIN quebra — ver relatório (decisão de completude).
GRANT SELECT, INSERT, UPDATE, DELETE ON "AdminUser"         TO zyma_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON "AdminSession"      TO zyma_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON "AdminAccount"      TO zyma_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON "AdminVerification" TO zyma_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON "AdminTwoFactor"    TO zyma_admin;

-- Sequences: o schema usa ids cuid()/text (sem serial), então não há sequence a
-- conceder hoje. Deixado explícito para quem revisar não procurar o que não há.

-- ── O QUE FICA DE FORA, DE PROPÓSITO ────────────────────────────────────────
--  · Nenhuma tabela clínica (PHI) — nem SELECT.
--  · Nenhum DELETE em lugar nenhum do domínio comercial/auditoria.
--  · Sem ALTER DEFAULT PRIVILEGES — tabela nova não nasce acessível ao Admin.
--  · O zyma_app continua como está (SELECT-only em PlanEntitlement/
--    TenantEntitlementOverride, escrita REVOKE — Épico 21). Este arquivo NÃO o
--    altera; a separação de papéis é justamente o ponto do D6.

-- ----------------------------------------------------------------------------
-- Financeiro DA ZYMA (Sprint 9, D68): `CompanyLedgerEntry` e `PartnerPayout`.
--
-- ⚠️ NÃO é o financeiro da clínica. Aquele (`FinanceTransaction` e irmãos) é por
-- tenant, sob RLS, e o painel não toca. Estes dois são da EMPRESA e o `zyma_app`
-- não tem privilégio NENHUM neles — nem SELECT (ver o REVOKE ALL na migration
-- `20260813000000`).
--
-- ── POR QUE O UPDATE É POR COLUNA ──
--
-- Livro-caixa em que se EDITA valor não serve para transparência entre sócios: o
-- número muda e ninguém sabe que mudou. O certo é ESTORNAR e lançar de novo,
-- deixando os dois registros — mesma régua da D51 ("desativar em vez de
-- deletar"), aplicada a dinheiro.
--
-- Por isso o painel pode escrever SÓ `voidedAt` e `voidReason`. Valor, data,
-- categoria e autor ficam imutáveis pelo BANCO, não pela boa vontade do código.
-- E não há DELETE: linha apagada de livro-caixa é a diferença entre um erro e
-- um erro escondido.
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT ON "CompanyLedgerEntry" TO zyma_admin;
GRANT UPDATE ("voidedAt", "voidReason") ON "CompanyLedgerEntry" TO zyma_admin;

-- O repasse é registro simples: lança e lê. Sem estorno por coluna porque não há
-- o que estornar — se o valor estiver errado, o conserto é lançar a correção,
-- que é como se corrige repasse na vida real.
GRANT SELECT, INSERT ON "PartnerPayout" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- CUSTOS VARIÁVEIS (Sprint 12) — INSERT, nunca UPDATE.
--
-- A regra de custo é VERSIONADA: mudar o custo cria uma linha nova com o mês a
-- partir do qual ela vale. Dar UPDATE aqui abriria exatamente o buraco que o
-- versionamento existe para fechar — editar a linha de agosto faria o relatório
-- de agosto passar a mostrar outro número, sem nada indicando que mudou.
--
-- Sem DELETE pelo mesmo motivo: apagar a regra de um mês fechado deixaria
-- aquele mês sem custo nenhum, e o relatório voltaria a dizer "indisponível"
-- para um período que já foi lido e usado.
--
-- ⚠️ E AQUI ESTÁ O QUE ESTE GRANT **NÃO** GARANTE (B243).
--
-- Ele protege a LINHA da regra, não o SIGNIFICADO dela. `zyma_admin` tem INSERT
-- em `CompanyCostTier` **sem restrição por `ruleId`**: uma faixa NOVA apontando
-- para uma regra ANTIGA muda o custo de um mês já fechado, e nenhuma coluna
-- registra que isso aconteceu — o versionamento da REGRA não alcança as faixas
-- dela.
--
-- Quem impede hoje é a APLICAÇÃO: `salvarCustoAction` sempre cria regra nova com
-- as faixas juntas, e não existe caminho de UI que acrescente faixa a uma regra
-- existente. Ou seja, a garantia é de código, não de banco — e a diferença
-- importa porque este arquivo é lido como se fosse a última parede.
--
-- O fecho de verdade seria uma constraint que amarre a faixa à regra no ato da
-- criação (ou um gatilho que recuse INSERT em regra já referenciada por
-- relatório fechado). Registrado como B243; não fechado porque exige migration
-- e decisão de modelo.
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT ON "CompanyCostRule" TO zyma_admin;
GRANT SELECT, INSERT ON "CompanyCostTier" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- SALDO EM CAIXA (Sprint 13) — INSERT, nunca UPDATE nem DELETE.
--
-- Append-only pela mesma razão do livro-caixa: informar de novo cria linha
-- nova. Editar apagaria a série histórica, e é a série que mostra se o caixa
-- cresce ou mingua — a pergunta por trás de "quanto tenho".
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT ON "CompanyCashBalance" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- CONSUMO MEDIDO DE IA (SPEC-ASSISTENTE-IA sprint 2, D110/D111/D120).
--
-- ⚠️ ACHADO S2 do gate `verificar-seguranca:full` do sprint. O sprint fez duas
-- coisas assimétricas: abriu `aiCallUsage`/`aiModelPrice` na allowlist de
-- CÓDIGO do painel (`apps/admin/scripts/admin-access-rules.mjs`) e revogou a
-- escrita do `zyma_app` em `AiModelPrice` por migration — que VAI para
-- produção. O terceiro passo, este arquivo, ficou de fora. Resultado sem estas
-- linhas: em produção o `zyma_admin` teria privilégio ZERO nas duas tabelas
-- novas, e o `zyma_app` acabou de perder a escrita numa delas — não sobraria
-- ninguém capaz de cadastrar preço.
--
-- ⚠️ POR QUE O `lint` DO ADMIN NÃO PEGOU: `check-grants-vs-code.mjs` cruza os
-- GRANTs com o que o código de fato EXECUTA, não com a allowlist de models.
-- Nenhuma tela toca estas tabelas ainda (é o sprint 7), então não havia
-- operação a cobrar. O guard está certo; a lacuna é que ainda não tem
-- consumidor — e por isso ela só apareceria em produção, em silêncio.
-- ----------------------------------------------------------------------------

-- O painel SOMA o consumo e NÃO o escreve: quem grava é o runtime que fez a
-- chamada, no instante dela — é isso que permite carimbar o preço vigente. E é
-- justamente por a linha não poder ter sido escrita por quem está sendo medido
-- que ela vale como base de repasse (ver `20260820130200`, que fecha o
-- UPDATE/DELETE do `zyma_app` aqui).
--
-- BYPASSRLS é necessário para somar cross-tenant E para enxergar a linha de
-- `tenantId` NULO, que é o consumo da própria Zyma.
GRANT SELECT ON "AiCallUsage" TO zyma_admin;

-- O preço é da EMPRESA e é o painel quem o cadastra. O `zyma_app` teve a
-- escrita revogada em `20260820130100` justamente para que a fonte do
-- `costMicros` não seja editável por quem está sendo medido — sem este GRANT
-- não sobra ninguém que possa cadastrar preço em produção.
--
-- ⚠️ UPDATE deliberadamente FORA (decisão do dono, 20/08/2026). Preço se
-- corrige criando linha de VIGÊNCIA nova, não editando a antiga — é para isso
-- que o `effectiveFrom` existe. Editar apagaria a série histórica que a D111
-- foi desenhada para preservar, e o relatório de um mês fechado passaria a
-- mostrar outro número sem nada indicando que mudou. Mesma disciplina do
-- `CompanyCostRule` acima, do `CompanyCashBalance` e do `costMicros` carimbado
-- (D110). Sem DELETE pela mesma razão.
GRANT SELECT, INSERT ON "AiModelPrice" TO zyma_admin;

-- ----------------------------------------------------------------------------
-- CONSUMO DE ASSINATURAS ICP-BRASIL (SPEC-ICP-CERTILLION sprint 5, feature 5.2).
--
-- O painel SOMA os atos cobrados (linhas com "transactionId", INV-4) e agrupa
-- por tenant — e NÃO escreve: quem grava a tentativa é a orquestração do
-- apps/web (4.1), no instante do ato. É a mesma forma de "AiCallUsage" acima:
-- o valor do número vem de ele não poder ter sido escrito por quem o exibe.
--
-- BYPASSRLS é necessário para agrupar cross-tenant — a tabela tem RLS por
-- tenant e o painel responde pela credencial da instalação inteira (D57).
-- Não há campo clínico na tabela (ver o comentário estrutural na allowlist do
-- admin, apps/admin/scripts/admin-access-rules.mjs).
--
-- A view agregada "signature_monthly_consumption" JÁ tem SELECT para o
-- zyma_admin (migration 20260830150000); esta linha cobre a leitura direta da
-- tabela, que a view não substitui (a view não tem tenant nem bytes).
GRANT SELECT ON "SignatureAttempt" TO zyma_admin;
