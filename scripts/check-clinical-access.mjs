#!/usr/bin/env node
/**
 * GUARD DE ACESSO A DADO CLÍNICO — entrypoint.
 *
 * Implementa o item 4 de `docs/REGRA-ACESSO-DADO-CLINICO.md` e a invariante 3
 * do AGENTS.md ("o build fiscaliza"). A LÓGICA (o que é acesso clínico, quais
 * são as regras, o que está no escopo) mora em `clinical-access-rules.mjs`,
 * separada para poder ser testada — ver `apps/web/test/clinical-access-guard.test.ts`.
 *
 * Este arquivo é só a casca: varre, imprime e escolhe o código de saída.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UM SCRIPT E NÃO UMA REGRA DE ESLINT
 *
 * A regra que interessa é "este MODELO do Prisma só é lido em UM arquivo".
 * Isso é uma restrição de arquitetura, não de sintaxe: uma regra de ESLint
 * precisaria de plugin próprio no monorepo para dizer a mesma coisa, e o custo
 * de manter o plugin é maior do que o de manter estas linhas.
 *
 * ONDE ELE RODA: no `lint` (feedback rápido de quem está codando) E no `build`
 * (a trava estrutural — `apps/web` roda `guard:clinical` antes do `next build`,
 * então o build da Vercel falha se o guard falhar). O B37 nasceu porque ele só
 * rodava no lint, e o `build` não dependia de lint: uma regressão de acesso
 * clínico chegava a produção sem trava.
 * ─────────────────────────────────────────────────────────────────────────
 */
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { varrer } from "./clinical-access-rules.mjs";

/**
 * A raiz vem da POSIÇÃO DESTE SCRIPT, não de `process.cwd()`.
 *
 * O guard era invocado de dois lugares com cwd diferente: da raiz (root
 * `lint:clinical`) e de dentro de `apps/web` (o `lint` do app faz
 * `node ../../scripts/... && eslint`). Confiando em `cwd`, a segunda invocação
 * procurava `apps/web/apps/web/app` — que não existe —, não achava nada e
 * passava VAZIO: o guard do lint do app era um no-op silencioso (parte do B37).
 * Como este arquivo mora em `<raiz>/scripts/`, a raiz é o pai de `scripts/`,
 * e aí ele fiscaliza igual de qualquer cwd — inclusive no `build` do app.
 */
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

const achados = varrer(RAIZ);

if (achados.length === 0) {
  console.log("✓ acesso a dado clínico: nenhuma leitura fora de lib/clinical-access.ts");
  process.exit(0);
}

console.error("");
console.error("  ⛔ ACESSO A DADO CLÍNICO FORA DO PONTO ÚNICO");
console.error("");
console.error("  docs/REGRA-ACESSO-DADO-CLINICO.md — nenhuma consulta devolve conteúdo");
console.error("  clínico sem passar por lib/clinical-access.ts.");
console.error("");
for (const a of achados) {
  console.error(`  ${a.rel.split(sep).join("/")}:${a.linha}`);
  console.error(`    ${a.msg}`);
  console.error(`    trecho: ${a.trecho}`);
  console.error("");
}
console.error(`  ${achados.length} ocorrência(s).`);
console.error("");
console.error("  Se for um caminho legítimo com gate PRÓPRIO (como o link do");
console.error("  paciente), acrescente-o a EXCECOES em clinical-access-rules.mjs COM o motivo.");
console.error("");
process.exit(1);
