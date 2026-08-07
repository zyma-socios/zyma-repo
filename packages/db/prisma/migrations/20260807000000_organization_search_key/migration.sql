-- Coluna de busca derivada de `organization` (D58, sprint 7, feature 7.1).
--
-- ADITIVA: uma coluna nula, um índice e um UPDATE. Nenhum DROP, nenhuma
-- reescrita de dado existente — desfazer é `ALTER TABLE ... DROP COLUMN
-- "searchKey"`, que não perde informação nenhuma (a coluna é 100% derivável de
-- name/slug/cnpj a qualquer momento).
--
-- Por que a coluna existe: `mode: "insensitive"` do Prisma é case-insensitive e
-- NUNCA accent-insensitive. Medido no banco de dev com 22 clínicas, "clinica"
-- alcançava 11 e "clínica" alcançava 10 — conjuntos DIFERENTES, e o CNPJ só era
-- encontrável com a pontuação exata (B48).
ALTER TABLE "organization" ADD COLUMN "searchKey" TEXT;

CREATE INDEX "organization_searchKey_idx" ON "organization"("searchKey");

-- Backfill das linhas que já existem.
--
-- ⚠️ Isto é a ÚNICA cópia da regra fora do TypeScript, e existe só porque a
-- alternativa seria deixar 22 linhas invisíveis para a busca até alguém lembrar
-- de rodar um script. A fonte da verdade continua sendo
-- `packages/db/src/search-key.ts`: daqui para frente quem preenche a coluna é a
-- extensão do Prisma Client, e um teste compara o que ESTE UPDATE gravou com o
-- que o normalizador de TypeScript produz para as MESMAS linhas — divergência
-- entre as duas cópias falha o teste, não passa despercebida.
--
-- Acentuação sem `unaccent`: a extensão não está instalada e instalá-la seria
-- justamente a decisão que a D58 recusou. `translate()` resolve o alfabeto
-- pt-BR com uma tabela de-para de 24 caracteres, e o `lower()` vem antes para a
-- tabela precisar só das minúsculas.
UPDATE "organization"
SET "searchKey" = concat_ws(
  ' ',
  nullif(
    btrim(
      regexp_replace(
        translate(
          lower("name"),
          'áàâãäéèêëíìîïóòôõöúùûüçñ',
          'aaaaaeeeeiiiiooooouuuucn'
        ),
        '\s+', ' ', 'g'
      )
    ),
    ''
  ),
  nullif(
    btrim(
      regexp_replace(
        translate(
          lower("slug"),
          'áàâãäéèêëíìîïóòôõöúùûüçñ',
          'aaaaaeeeeiiiiooooouuuucn'
        ),
        '\s+', ' ', 'g'
      )
    ),
    ''
  ),
  nullif(regexp_replace("cnpj", '\D', '', 'g'), '')
);
