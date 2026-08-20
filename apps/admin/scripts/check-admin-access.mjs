#!/usr/bin/env node
/**
 * GUARD DE ACESSO A DADO DO ADMIN (G1, D5) — entrypoint.
 *
 * Implementa a invariante 7 do AGENTS.md ("o `apps/admin` não vê dado
 * clínico") e espelha `scripts/check-clinical-access.mjs` (o guard
 * equivalente do `apps/web`, endurecido pela B37). A LÓGICA (o que é acesso
 * do Admin, quais são as regras, o que está no escopo) mora em
 * `admin-access-rules.mjs`, separada para poder ser testada — ver
 * `apps/admin/test/admin-access-guard.test.ts`.
 *
 * Este arquivo é só a casca: varre, imprime e escolhe o código de saída.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ Em dev o Admin conecta como owner (BYPASSRLS): NÃO há RLS embaixo. Este
 * guard é a barreira ESTRUTURAL principal contra ler dado clínico do painel.
 *
 * B375 (Sprint 6, pentest): o guard tinha o MESMO furo que a B37 já achou e
 * corrigiu no guard do `apps/web` — nunca herdado aqui. Duas variantes
 * escapavam da checagem de allowlist, DENTRO do próprio
 * `lib/business-data-access.ts`: notação de colchete (`prisma["patient"]`) e
 * alias local (`const db = prisma; db.patient.findFirst(...)`). A regra 1
 * (model-fora-allowlist) em `admin-access-rules.mjs` agora rastreia o
 * CONJUNTO de identificadores que apontam para o client `prisma` (o literal
 * mais qualquer alias achado no arquivo) e casa tanto ponto quanto colchete
 * contra esse conjunto.
 *
 * CI: este guard roda no `lint`, não no `build` — condição de produção já
 * registrada (DIV6/B37/`docs/specs/SEGURANCA-ADMIN.md`). O pipeline de
 * produção PRECISA rodar `pnpm --filter admin lint`.
 * ─────────────────────────────────────────────────────────────────────────
 */
import process from "node:process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { varrer } from "./admin-access-rules.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), ".."); // apps/admin

const achados = varrer(RAIZ);

if (achados.length === 0) {
  console.log(
    "✓ acesso a dado do Admin: @repo/db só no helper, models dentro do allowlist, sem SQL cru nem dado clínico",
  );
  process.exit(0);
}

console.error("");
console.error("  ⛔ ACESSO A DADO FORA DA REGRA DO ADMIN");
console.error("");
console.error("  D5: só lib/business-data-access.ts toca @repo/db.");
console.error("  REGRA-ACESSO-DADO-CLINICO.md: o Admin só toca models de NEGÓCIO,");
console.error("  nunca clínicos, e nunca por SQL cru.");
console.error("");
for (const a of achados) {
  console.error(`  ${a.rel}:${a.linha}  [${a.regra}]`);
  console.error(`    ${a.msg}`);
  console.error(`    trecho: ${a.trecho}`);
  console.error("");
}
console.error(`  ${achados.length} ocorrência(s).`);
console.error("");
console.error("  Uso legítimo de @repo/db com motivo próprio? Acrescente o");
console.error("  arquivo a EXCECOES em admin-access-rules.mjs COM o motivo. Model clínico e");
console.error("  SQL cru NÃO têm exceção (fora o SELECT 1 do health).");
console.error("");
process.exit(1);
