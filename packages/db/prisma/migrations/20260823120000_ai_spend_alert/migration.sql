-- ============================================================================
-- AiSpendAlert: o registro de que o teto de gasto de IA foi cruzado
-- (SPEC-ASSISTENTE-IA Sprint 7, feature 7.4 — D130/D154).
-- ============================================================================
--
-- UMA LINHA POR (mês, limiar). É ela que faz o alerta de 75% e o de 95%
-- dispararem UMA vez cada por mês, e o mês novo rearmar os dois — a chave muda,
-- a linha não existe, o e-mail sai.
--
-- POR QUE UMA TABELA, E NÃO DEDUZIR A TRAVESSIA DO PRÓPRIO DADO (D154):
-- a alternativa era comparar o gasto ANTES e DEPOIS de cada chamada e disparar
-- quando o limiar ficasse no meio. Ela dispensaria esta migration e quebra de
-- duas formas que nenhum teste de mesa pega: duas requisições simultâneas veem a
-- MESMA travessia (e mandam dois e-mails), e o cache de 60s do gasto (D113)
-- deixa o "antes" defasado por até um minuto — então a travessia pode ser vista
-- duas vezes ou nenhuma. O UNIQUE faz o banco decidir, uma vez, quem chegou
-- primeiro: quem perder recebe 23505 e não manda nada.
--
-- SEM `tenantId` E SEM RLS, de propósito: o teto da D113 é da EMPRESA, não da
-- clínica. Mesma família de `AiModelPrice`, `CompanyLedgerEntry` e
-- `CompanyCostRule` — não há tenant a isolar.
--
-- QUEM ESCREVE É O RUNTIME (`zyma_app`), e não o painel: é o runtime que soma o
-- gasto e descobre a travessia, no instante em que ela acontece. Por isso o
-- INSERT fica; o que sai é UPDATE e DELETE (ver o REVOKE no fim).
--
-- Roda como OWNER (migrations usam DIRECT_URL).
--
-- ROLLBACK: `DROP TABLE "AiSpendAlert";` — a tabela é registro operacional, não
-- evidência fiscal nem clínica. Perder as linhas re-arma os limiares do mês
-- corrente, o que no pior caso manda um e-mail repetido.
-- ----------------------------------------------------------------------------

CREATE TABLE "AiSpendAlert" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "spentMicros" INTEGER NOT NULL,
    "budgetCents" INTEGER NOT NULL,
    "emailSent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiSpendAlert_pkey" PRIMARY KEY ("id")
);

-- ☠️ A IDEMPOTÊNCIA INTEIRA MORA NESTE ÍNDICE.
--
-- Um limiar dispara UMA vez por mês. Sem ele, nada quebra de forma visível — o
-- alerta simplesmente vira um e-mail por chamada de IA depois que o teto for
-- cruzado, e a caixa de entrada de três sócios recebe centenas. É o mesmo
-- desenho do débito de franquia (`AiUsageEvent_tenantId_kind_refId_key`), pela
-- mesma razão: a corrida morre no banco, não numa checagem de aplicação.
CREATE UNIQUE INDEX "AiSpendAlert_period_threshold_key"
    ON "AiSpendAlert"("period", "threshold");

-- ============================================================================
-- O MURO: toda tabela nova nasce GRAVÁVEL pelo `zyma_app` neste banco.
-- ============================================================================
--
-- `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES` (linhas
-- 52-53) que concede SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em toda tabela
-- que nascer depois. Esta é a décima segunda vez que o gotcha aparece; a
-- diferença, como em `AiModelPrice`, é que desta vez o muro foi previsto ANTES
-- de a tabela existir, na mesma migration que a cria.
--
-- POR QUE SÓ UPDATE E DELETE (e não `REVOKE ALL`, como em `CompanyLedgerEntry`):
-- o INSERT é caminho de request do `apps/web` — é ele que registra a travessia
-- do limiar no instante em que ela acontece, e barrá-lo quebraria a feature
-- inteira. O SELECT também: é ele que responde "este limiar já disparou este
-- mês?" antes de mandar o e-mail.
--
-- O que UPDATE e DELETE abririam é o oposto do que a tabela existe para dar: um
-- runtime que pudesse apagar a linha de "já avisei" mandaria o e-mail de novo a
-- cada chamada; um que pudesse editá-la poderia marcar `emailSent = true` sobre
-- um aviso que nunca saiu. Idempotência que se pode desfazer não é idempotência.
--
-- Idempotente: REVOKE de privilégio já ausente é no-op no Postgres.
--
-- ⚠️ ESTA TABELA PRECISA ENTRAR EM `TABELAS_SO_LEITURA`
-- (`packages/db/scripts/check-app-write-grants.mts`) — e entra, com
-- `proibidos: ["UPDATE", "DELETE"]`. O comentário `/// ⚠️ APPEND-ONLY` no
-- `schema.prisma` faz o `test/append-only-tem-muro.test.ts` COBRAR essa entrada:
-- prometer imutabilidade no schema passou a ser um ato com consequência
-- mecânica, e não mais convenção.
REVOKE UPDATE, DELETE ON "AiSpendAlert" FROM zyma_app;

-- Reafirmados por clareza (o GRANT já existe do default privileges; GRANT é
-- idempotente). Os dois são caminho de request.
GRANT SELECT, INSERT ON "AiSpendAlert" TO zyma_app;

-- O GRANT do `zyma_admin` NÃO mora aqui: o papel não existe em dev, e uma
-- migration que o mencione falha com `42704` e reverte inteira. Ele vive em
-- `prisma/sql/grant-admin-write.sql`, aplicado à parte em produção — e HOJE o
-- painel não lê esta tabela, então não há nada a conceder.
