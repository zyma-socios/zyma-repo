#!/usr/bin/env node
/**
 * check-gate-universal — todo sprint que ainda vai fechar declara o gate
 * universal `sincronizar-docs` no array `gates`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTA TRAVA NASCEU DE UM CASO CONCRETO, NÃO DE ZELO
 *
 * No sprint 1 da `SPEC-ICP-CERTILLION` (24/08/2026) o `sincronizar-docs` **não
 * rodou**. O sprint foi para `done`, foi mergeado e foi EMPURRADO sem ele. Quem
 * percebeu foi o dono, perguntando *"rodou sincronizar docs?"* — não o fluxo.
 *
 * E o motivo de o fluxo não perceber é o ponto: o `evaluator` confere que
 * "todos os gates do sprint rodaram" **contra a lista declarada** no array
 * `gates`. Os três declarados tinham rodado, então a lista estava completa. O
 * `sincronizar-docs` é gate UNIVERSAL — a skill diz que roda "ao fim de todo
 * sprint, independentemente do modo de trabalho" — mas **universal na skill não
 * é declarado na SPEC**, e gate não declarado é gate que ninguém cobra.
 *
 * Medido no dia: de todos os sprints do repositório, só SEIS declaravam o gate,
 * e havia NOVE relatórios dele em `docs/gates/`. Ou seja: ele normalmente roda.
 * O que faltava era a rede para quando não roda. Esta trava é a rede.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ELA É A TERCEIRA CAMADA, NÃO A PRIMEIRA — e confundir isso seria pior que
 * não ter trava nenhuma.
 *
 * ☠️ **A causa-raiz do caso que a originou não foi a SPEC: foi pular o
 * `/fechar-sprint`.** O comando existe no pacote e faz a ordem inteira — gates
 * → `sincronizar-docs` → `verificar_projeto` → `gates_executados` → `evaluator`
 * — e o **passo 3 dele roda o `sincronizar-docs` INCONDICIONALMENTE**, sem
 * consultar o array `gates`. Ou seja: se o comando tivesse sido usado, esta
 * trava não teria mudado nada. Ela só age na camada do `evaluator`, que é quem
 * lê o array.
 *
 * ⚠️ **E ela DIVERGE do modelo do pacote, de propósito e declaradamente.** No
 * `fechar-sprint`, o gate universal é o passo 3 — FIXO, fora do array; o array
 * `gates` é o passo 2, dos gates por categoria. Pôr o universal dentro do array
 * é invenção local. O ganho é real (o `evaluator` passa a cobrá-lo junto dos
 * outros), o custo é este: quem seguir o comando pode rodá-lo duas vezes. É
 * duplicação inofensiva, e a alternativa — depender só de alguém lembrar do
 * comando — foi exatamente o que falhou.
 *
 * ⛔ **Não leia esta trava como "agora está garantido".** A garantia de verdade
 * é usar `/fechar-sprint`. Esta é a rede de quem esqueceu.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ELA NÃO OLHA, E POR QUÊ (os furos, declarados como manda a casa)
 *
 *  1. **Ela não sabe se o gate RODOU.** Ela confere que ele está DECLARADO.
 *     Quem cobra a execução é o `evaluator`, e é justamente por isso que a
 *     declaração importa: sem ela, ele não tem o que cobrar. Trava de
 *     declaração, não de execução.
 *  2. **Ela ignora sprint `done` e `archived`.** São 25 hoje, e reescrever a
 *     lista deles seria preencher `gates` retroativamente — exatamente o que o
 *     `AGENTS.md` proíbe em "Não repetir", com o motivo escrito. História não
 *     se reescreve para satisfazer trava nova.
 *  3. **Ela ignora sprint SEM `gates` nenhum.** É a exceção declarada da
 *     `SPEC-admin` e da `SPEC-CORRECOES-BETA` (7/7 `done` as duas). O achado do
 *     `spec_audit` sobre elas é ESPERADO.
 *  4. **Ela não cria SPEC nem gate.** Se uma SPEC nova nascer sem o gate, ela
 *     acusa — não conserta. Inventar conteúdo de SPEC é pior que a lacuna.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** O gate que roda ao fim de TODO sprint, em qualquer modo de trabalho. */
export const GATE_UNIVERSAL = "sincronizar-docs";

/**
 * Estados em que o sprint já fechou — a lista dele é história.
 * ⚠️ `review` NÃO está aqui de propósito: sprint em review ainda vai fechar, e
 * é exatamente nele que a ausência do gate ainda pode fazer estrago.
 */
export const ESTADOS_FECHADOS = new Set(["done", "archived"]);

/**
 * @param {{sprints?: Array<{id?: unknown, gates?: unknown, progress?: unknown}>}} spec
 * @param {string} nomeDaSpec
 * @returns {Array<{spec: string, sprint: string, progress: string}>}
 */
export function varrerSpec(spec, nomeDaSpec) {
  const achados = [];
  for (const sprint of spec?.sprints ?? []) {
    const gates = sprint?.gates;
    /* Sem `gates` nenhum: furo 3 — exceção declarada, não é assunto daqui. */
    if (!Array.isArray(gates) || gates.length === 0) continue;

    const progress = String(sprint?.progress ?? "");
    /* Já fechou: furo 2 — não se reescreve a lista de sprint encerrado. */
    if (ESTADOS_FECHADOS.has(progress)) continue;

    const temUniversal = gates.some(
      (g) => typeof g === "string" && g.includes(GATE_UNIVERSAL),
    );
    if (!temUniversal) {
      achados.push({
        spec: nomeDaSpec,
        sprint: String(sprint?.id ?? "?"),
        progress: progress || "sem progress",
      });
    }
  }
  return achados;
}

/* ── execução ─────────────────────────────────────────────────────────── */

/*
 * ⚠️ Tudo dentro de `main()`, chamada só quando o arquivo é EXECUTADO — nunca
 * no import. A suíte que testa esta trava importa `varrerSpec`; sem a guarda, o
 * `process.exit(0)` do caminho verde matava o runner com "process.exit
 * unexpectedly called" e o arquivo ficava SEM TESTE NENHUM — a trava sem trava
 * que o AGENTS.md chama de decoração. Mesmo padrão do
 * `check-provider-error-body.mjs`, pelo mesmo motivo.
 */
function main() {


  const PASTA = "docs/specs";

  let arquivos = [];
  try {
    arquivos = readdirSync(PASTA).filter(
      (f) => f.startsWith("SPEC-") && f.endsWith(".json"),
    );
  } catch {
    console.log(`✓ check-gate-universal: ${PASTA} não existe — nada a conferir`);
    process.exit(0);
  }

  const achados = [];
  for (const arquivo of arquivos) {
    const caminho = join(PASTA, arquivo);
    let spec;
    try {
      spec = JSON.parse(readFileSync(caminho, "utf8"));
    } catch (erro) {
      console.error(`\n⛔ ${caminho} não é JSON válido: ${erro.message}\n`);
      process.exit(1);
    }
    achados.push(...varrerSpec(spec, arquivo));
  }

  if (achados.length > 0) {
    const linhas = achados
      .map((a) => `  · ${a.spec}#${a.sprint}  (progress: ${a.progress})`)
      .join("\n");
    /* Template SEM indentação de propósito: o que está aqui dentro é o que
       aparece no terminal, e indentar o código indentaria a mensagem. */
    console.error(`
─────────────────────────────────────────────────────────────────────
${achados.length} sprint(s) que ainda vão fechar declaram \`gates\` SEM o gate
universal \`${GATE_UNIVERSAL}\`:

${linhas}

O \`${GATE_UNIVERSAL}\` roda ao fim de TODO sprint, em qualquer modo de
trabalho — mas o \`evaluator\` só cobra o que está DECLARADO no array
\`gates\`. Não declarado, ele não é cobrado: foi assim que o sprint 1 da
SPEC-ICP-CERTILLION foi para \`done\`, mergeado e empurrado sem ele.

Acrescente ao array \`gates\` do sprint:

    "gates": […, "${GATE_UNIVERSAL}"]

⚠️ Esta trava confere DECLARAÇÃO, não execução — quem cobra o gate rodado
é o \`evaluator\`. E ela ignora sprint \`done\`/\`archived\` de propósito:
preencher \`gates\` retroativamente é o que o AGENTS.md proíbe.
─────────────────────────────────────────────────────────────────────`);
    process.exit(1);
  }

  console.log(
    `✓ check-gate-universal: todo sprint em aberto declara \`${GATE_UNIVERSAL}\``,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
