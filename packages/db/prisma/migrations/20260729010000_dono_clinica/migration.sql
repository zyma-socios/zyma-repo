-- Dono da clínica (B23): aponta para quem a criou. Protege o fundador/pagante
-- de ser removido ou rebaixado por outros ADMINs. Um único campo garante o
-- invariante "1 dono por clínica".
ALTER TABLE "organization" ADD COLUMN "ownerUserId" TEXT;

-- Backfill das clínicas existentes: o dono é o ADMIN mais antigo (o criador
-- entra como ADMIN via creatorRole, então é o member ADMIN de menor createdAt).
UPDATE "organization" o
SET "ownerUserId" = (
  SELECT m."userId"
  FROM "member" m
  WHERE m."organizationId" = o.id
    AND m.role LIKE '%ADMIN%'
  ORDER BY m."createdAt" ASC
  LIMIT 1
);
