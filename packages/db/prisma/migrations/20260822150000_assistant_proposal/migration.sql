-- Proposta de escrita do assistente (SPEC-ASSISTENTE-IA Sprint 5, feature 5.1 — D104).
--
-- É a tabela que separa "a IA sugeriu" de "a IA fez". Ferramenta de escrita não
-- executa quando o modelo a chama: grava uma linha aqui, devolve id + resumo, e
-- quem executa é o clique de um humano — que relê os argumentos DESTA LINHA.
--
-- Migration ADITIVA: só CREATE, sem DROP e sem ALTER destrutivo. Nenhuma tabela
-- existente é alterada. O rollback é:
--
--   DROP TABLE IF EXISTS "AssistantProposal";
--   DROP TYPE  IF EXISTS "AssistantProposalState";
--
-- Nessa ordem (o tipo só cai depois da coluna que o usa). Índices, policy e FK
-- caem junto com a tabela.
--
-- ⚠️ SQL GERADO PELA FORMA OFFLINE do AGENTS.md, sem conectar em banco nenhum:
--
--   prisma migrate diff \
--     --from-schema-datamodel <cópia do schema ANTES desta feature>.prisma \
--     --to-schema-datamodel prisma/schema.prisma --script
--
-- NUNCA com `--shadow-database-url`: foi assim que o banco deste projeto foi
-- APAGADO em 06/08/2026. O hook `.claude/hooks/bloqueia-reset-de-banco.mjs`
-- barra a flag, e o motivo inteiro está no AGENTS.md.
--
-- ⚠️ NÃO HÁ REVOKE AQUI, e é decisão e não esquecimento. A tabela nasce gravável
-- pelo `zyma_app` (pelo `ALTER DEFAULT PRIVILEGES` da 20260721000001) e é o que
-- se quer: quem grava a proposta é o RUNTIME da clínica, a cada proposta, e quem
-- a toma na confirmação também. Compare com `AiModelPrice`, que nasceu gravável
-- e teve o muro levantado na migration seguinte — lá o app não tinha caminho
-- legítimo de escrita, aqui ele é o único que escreve. Consequência prática:
-- esta tabela NÃO entra em `scripts/tabelas-so-leitura.mts`, e o
-- `check-app-write-grants.mts` continua verde de propósito.

-- CreateEnum
--
-- ⚠️ 'EXPIRED' não é escrito por nada hoje. A expiração é do RELÓGIO, lida na
-- consulta (AC-5.1.2); o valor existe para uma varredura FUTURA carimbar o
-- vencido, que é otimização de armazenamento e nunca a fonte da verdade. Uma
-- proposta que só expirasse quando um cron passasse teria a doença da B415: a
-- janela de 10 minutos que o cartão promete ficaria de pé por horas.
CREATE TYPE "AssistantProposalState" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'EXPIRED');

-- CreateTable
CREATE TABLE "AssistantProposal" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "args" JSONB NOT NULL,
    "resumo" TEXT NOT NULL,
    "state" "AssistantProposalState" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "executedAt" TIMESTAMP(3),
    "resultRef" TEXT,
    "motivo" TEXT,

    CONSTRAINT "AssistantProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
--
-- AC-5.1.1 — o índice da varredura de expiradas. Sem ele a varredura vira scan
-- de tabela conforme a base cresce, e o critério pede o índice NA MIGRATION,
-- não num TODO.
CREATE INDEX "AssistantProposal_state_expiresAt_idx" ON "AssistantProposal"("state", "expiresAt");

-- CreateIndex
--
-- A FK abaixo tem ON DELETE CASCADE, e o Postgres não indexa o lado que aponta
-- sozinho: sem este índice, cada thread apagada varre a tabela inteira — e a
-- purga apaga em LOTE, por clínica. Índice de exclusão, não de leitura de tela.
CREATE INDEX "AssistantProposal_tenantId_threadId_idx" ON "AssistantProposal"("tenantId", "threadId");

-- AddForeignKey
--
-- ☠️ FK COMPOSTA `(threadId, tenantId)`, e a razão foi MEDIDA na
-- `AssistantMessage` no sprint 4, contra o banco: checagem de integridade
-- referencial no Postgres NÃO passa por RLS. Com a FK simples (`threadId` →
-- `id`), a clínica A grava proposta dentro da thread de B — a policy aprova,
-- porque a linha vai carimbada como A; e a FK aprova, porque ela enxerga a
-- thread de B mesmo quando a sessão de A não enxerga. O furo passa pelo MEIO
-- de duas travas legítimas. Com o par, o banco procura `(thread-de-B, tenant-A)`
-- e simplesmente não acha.
--
-- ⚠️ O CASCADE também é o que faz a retenção de 30 dias (D115) alcançar a
-- proposta sem predicado próprio: purgada a conversa, as propostas dela vão
-- junto. Proposta não sobrevive à conversa que a gerou.
ALTER TABLE "AssistantProposal" ADD CONSTRAINT "AssistantProposal_threadId_tenantId_fkey" FOREIGN KEY ("threadId", "tenantId") REFERENCES "AssistantThread"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- RLS
-- ============================================================================
--
-- Regra da casa (README do @repo/db e 00-LEIA-PRIMEIRO): tabela nova com
-- `tenantId` nasce com policy na MESMA migration. A 20260721000000_security_rls
-- já está APLICADA e migration aplicada não se edita — então a policy vem aqui,
-- idêntica em forma e motivo à das duas tabelas da conversa.
--
-- Fail-closed: sem `app.current_tenant` setado, `current_setting(..., true)`
-- devolve NULL e NENHUMA linha casa — consulta sem contexto de tenant volta
-- VAZIA, nunca vaza a tabela. FORCE é obrigatório: o owner ignora RLS por
-- padrão, e as migrations rodam como owner.
--
-- ⚠️ `tenantId` PRÓPRIO em vez de depender da thread por junção, pela mesma
-- razão da `AssistantMessage`: RLS não atravessa junção sozinha. Com a coluna
-- própria, a proposta se defende sozinha, e o isolamento não depende de a thread
-- estar visível — isto é, de outra policy.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE 'ALTER TABLE "AssistantProposal" ENABLE ROW LEVEL SECURITY;';
  EXECUTE 'ALTER TABLE "AssistantProposal" FORCE  ROW LEVEL SECURITY;';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation ON "AssistantProposal";';
  EXECUTE
    'CREATE POLICY tenant_isolation ON "AssistantProposal" '
    || 'USING ("tenantId" = current_setting(''app.current_tenant'', true)) '
    || 'WITH CHECK ("tenantId" = current_setting(''app.current_tenant'', true));';
END
$$;
