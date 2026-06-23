// Carrega packages/db/.env (Node 20.12+/24) para que DATABASE_URL exista nos
// testes. @prisma/client NÃO carrega .env em runtime (só o CLI do Prisma carrega).
try {
  process.loadEnvFile?.();
} catch {
  // .env ausente — os testes que exigem banco serão pulados/falharão com mensagem clara.
}
