-- ============================================================================
-- UMA sessão de certificado ATIVA por médico — a garantia dura do D1.
-- ============================================================================
--
-- Sprint 2 da SPEC-ICP-CERTILLION, achado D1 do DELTA do gate
-- `verificar-seguranca:full` (26/08/2026). Decisão do dono na mesma data.
--
-- A camada de aplicação já expira as sessões ATIVAS anteriores do médico quando
-- ele reconecta (`app/api/assinatura/callback/route.ts`) — e isso funciona **em
-- série**. Esta é a camada 2, a que enxerga DUAS transações ao mesmo tempo.
--
-- ☠️ POR QUE A APLICAÇÃO SOZINHA NÃO BASTA, e o gate mediu em vez de deduzir:
--
-- Sob READ COMMITTED (o default do Postgres, e o que este projeto usa), o
-- `updateMany` do callback avalia `status = 'ATIVA'` contra a versão COMMITTED
-- da linha do colega — que, no instante da corrida, ainda é `PENDENTE`. Nenhuma
-- linha casa, nenhum lock é tomado, ninguém falha, e as duas transações gravam
-- `ATIVA`. É lost update clássico, não deadlock.
--
--   Medido pelo gate: **6 corridas de 6** terminaram com DUAS sessões `ATIVA`
--   guardando `accessToken` do PSC + CPF do médico.
--
-- ⚠️ E a órfã era invisível dos DOIS lados, que é o que a tornava perigosa:
--   - o produto lê `orderBy createdAt desc` e nunca a mostra;
--   - o saneamento a POUPA de propósito, porque `ATIVA` com janela aberta ainda
--     "dá para usar" — o predicado está certo, e é justamente por isso que ele
--     não é o lugar de consertar isto.
--
-- Ela vivia até o PSC vencer a janela: até 24 h com credencial e dado pessoal.
--
-- ============================================================================
-- POR QUE ÍNDICE PARCIAL, E POR QUE ELE NÃO MORA NO schema.prisma
-- ============================================================================
--
-- `@@unique([tenantId, userId])` no Prisma geraria um índice unique TOTAL, que
-- proibiria o médico de ter qualquer segunda linha — inclusive as `EXPIRADA`,
-- que existem de propósito para responder "por que este certificado
-- desconectou no dia 12?". Medido: o `migrate diff` do Prisma gera exatamente
-- isso, sem o `WHERE`.
--
-- Índice PARCIAL não é expressável no schema do Prisma, então ele vive só aqui
-- — mesma disciplina do `EXCLUDE` de `20260804030000_appointment_no_overlap`,
-- que também é constraint que o modelo não representa.
--
-- ⚠️ CONSEQUÊNCIA PARA QUEM LÊ O SCHEMA: `schema.prisma` NÃO mostra esta
-- garantia. Quem for mexer em `SignatureSession` precisa saber que ela existe —
-- por isso há um comentário no model apontando para esta migration.
--
-- ============================================================================
-- O QUE ACONTECE COM QUEM PERDE A CORRIDA
-- ============================================================================
--
-- Recebe violação de unicidade (P2002) em vez de gravar a segunda linha. Isso é
-- MELHOR que o estado silencioso de hoje: uma falha visível, num fluxo que o
-- médico pode repetir, em vez de credencial retida que ninguém enxerga.
--
-- ⛔ O código NÃO trata P2002 aqui ainda, e isso é deliberado: a corrida exige
-- duas abas autorizando no mesmo segundo, e o comportamento atual (erro genérico
-- + "tente de novo") é aceitável para essa raridade. Se o caso aparecer em
-- produção, o conserto é tratar P2002 no callback como `autorizacao_falhou`.
--
-- ============================================================================
-- LIMPEZA ANTES DA CONSTRAINT
-- ============================================================================
--
-- Se já houver duplicata em algum banco (a corrida é antiga — o `deleteMany` de
-- `startSignatureAuth` tem o mesmo defeito, medido em 5 de 6 rodadas), o CREATE
-- INDEX falharia. O UPDATE abaixo mantém a MAIS RECENTE de cada par e expira as
-- outras, que é exatamente o que o produto já considera verdade ao ler
-- `orderBy createdAt desc`.
--
-- Idempotente: rodar duas vezes não muda nada na segunda.

UPDATE "SignatureSession" s
SET    "status"     = 'EXPIRADA',
       "credential" = NULL,
       "codeVerifier" = NULL,
       "updatedAt"  = NOW()
WHERE  s."status" = 'ATIVA'
  AND  EXISTS (
         SELECT 1 FROM "SignatureSession" mais_nova
         WHERE  mais_nova."tenantId"  = s."tenantId"
           AND  mais_nova."userId"    = s."userId"
           AND  mais_nova."status"    = 'ATIVA'
           AND  (mais_nova."createdAt" > s."createdAt"
                 OR (mais_nova."createdAt" = s."createdAt" AND mais_nova."id" > s."id"))
       );

-- O desempate por `id` no `OR` acima existe para o caso de duas linhas com o
-- MESMO `createdAt` (a corrida produz exatamente isso, com precisão de ms):
-- sem ele, nenhuma das duas seria "a mais nova" e as duas sobreviveriam.

CREATE UNIQUE INDEX "signature_session_uma_ativa_por_medico"
    ON "SignatureSession" ("tenantId", "userId")
    WHERE "status" = 'ATIVA';
