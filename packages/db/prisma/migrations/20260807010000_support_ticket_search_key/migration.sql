-- Coluna de busca derivada de `SupportTicket` (SPEC-ADMIN-OPERACAO sprint 3,
-- feature 3.2). Irmã da `20260807000000_organization_search_key`, mesma técnica.
--
-- ADITIVA: uma coluna nula, um índice e um UPDATE. Nenhum DROP, nenhuma
-- reescrita destrutiva — desfazer é `ALTER TABLE "SupportTicket" DROP COLUMN
-- "searchKey"`, que não perde informação nenhuma (a coluna é 100% derivável do
-- `subject` a qualquer momento).
--
-- Por que a coluna existe: a fila do admin busca por ASSUNTO, e o sprint 7
-- resolveu o acento do B48 só para o NOME DA CLÍNICA — `organization.searchKey`
-- não alcança o assunto de um chamado. Sem esta coluna, "manutenção" e
-- "manutencao" voltariam a devolver conjuntos diferentes, porque
-- `mode: "insensitive"` do Prisma é case-insensitive e NUNCA
-- accent-insensitive.
ALTER TABLE "SupportTicket" ADD COLUMN "searchKey" TEXT;

CREATE INDEX "SupportTicket_searchKey_idx" ON "SupportTicket"("searchKey");

-- Backfill das linhas que já existem.
--
-- ⚠️ Isto é a SEGUNDA cópia da regra fora do TypeScript (a primeira é a
-- migration de `organization`), e existe pelo mesmo motivo: sem ela os chamados
-- já abertos ficariam invisíveis para a busca até alguém lembrar de rodar um
-- script. A fonte da verdade continua sendo `packages/db/src/search-key.ts`
-- (`buildTicketSearchKey`): daqui para frente quem preenche é a extensão do
-- Prisma Client, e `support-ticket-search-key.test.ts` compara o que ESTE
-- UPDATE gravou com o que o normalizador de TypeScript produz para as MESMAS
-- linhas — divergência entre as duas cópias falha o teste.
--
-- Acentuação sem `unaccent`: a extensão não está instalada e instalá-la seria
-- justamente a decisão que a D58 recusou. `translate()` resolve o alfabeto
-- pt-BR com uma tabela de-para, e o `lower()` vem antes para a tabela precisar
-- só das minúsculas. Idêntico ao da migration de `organization`, de propósito —
-- duas técnicas diferentes para a mesma regra divergiriam.
--
-- `coalesce(..., '')` e não `nullif`: aqui há UMA parte só, e a chave de um
-- assunto que normalize para vazio é a string vazia (o que `buildTicketSearchKey`
-- devolve), não NULL. NULL significa "linha nunca backfilada", e é o que a rede
-- de `readSupportTickets` procura — os dois estados precisam continuar
-- distinguíveis.
UPDATE "SupportTicket"
SET "searchKey" = coalesce(
  btrim(
    regexp_replace(
      translate(
        lower("subject"),
        'áàâãäéèêëíìîïóòôõöúùûüçñ',
        'aaaaaeeeeiiiiooooouuuucn'
      ),
      '\s+', ' ', 'g'
    )
  ),
  ''
);
