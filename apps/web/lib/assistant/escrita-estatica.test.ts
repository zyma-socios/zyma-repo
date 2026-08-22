// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WRITE_TOOLS } from "@repo/contracts";

/**
 * A SEPARAÇÃO ENTRE PROPOR E EXECUTAR, provada por varredura (Sprint 5, feature
 * 5.2 — D101/D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ AS DUAS PILHAS, E POR QUE ELAS NÃO PODEM SE TOCAR
 *
 *   propor:    laço → registry → tools/escrita.ts → propostas.ts → AssistantProposal
 *   executar:  clique → actions/assistant.ts → executores.ts → as 7 actions
 *
 * O laço alcança a PRIMEIRA e não pode alcançar a segunda. Se `executores.ts`
 * for importável a partir de qualquer nó do caminho do laço, existe um caminho
 * de código em que o modelo escreve sem humano nenhum — e a invariante 3 vira
 * prosa.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ OS FUROS DESTA TRAVA, DECLARADOS (regra permanente do AGENTS.md: varredura
 * de texto cobre GRAFIA, não COMPORTAMENTO — quem propõe uma declara os furos)
 *
 * 1. **Não pega indireção.** Um módulo do caminho do laço que importe um
 *    terceiro que por sua vez importe `executores.ts` passa verde aqui.
 * 2. **Não entende import dinâmico com nome montado.** `await import(caminho)`
 *    com `caminho` em variável some da varredura.
 * 3. **Não prova que o executor NÃO escreve** — prova que ele não abre o banco
 *    por conta própria. Escrever pela action é justamente o que ele deve fazer.
 * 4. **Enxerga COMENTÁRIO**, e isso já mordeu na primeira rodada: a primeira
 *    versão de `tools/escrita.ts` reprovou por CITAR o nome da função proibida
 *    numa frase explicando que não a usa. É o lado barulhento do erro, e ele é
 *    deliberado — falso positivo custa uma conversa, falso negativo custa a
 *    escrita que ninguém autorizou. Quem escrever prosa aqui evita o literal.
 *
 * ☠️ Quem cobre o COMPORTAMENTO é `test/assistant-escrita.db.test.ts`, que
 * roteira o stub para chamar `agendar_consulta` e confere que a agenda continua
 * VAZIA. Esta trava aqui é a que falha primeiro e mais barato; aquela é a que
 * vale.
 */

const ASSISTENTE = __dirname;
const TOOLS = join(ASSISTENTE, "tools");

/** Os módulos que o laço alcança, direta ou transitivamente, hoje. */
const CAMINHO_DO_LACO = [
  join(ASSISTENTE, "loop.ts"),
  join(ASSISTENTE, "registry.ts"),
  join(ASSISTENTE, "service.ts"),
  join(ASSISTENTE, "data.ts"),
  join(ASSISTENTE, "propostas.ts"),
  ...readdirSync(TOOLS)
    .filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))
    .map((n) => join(TOOLS, n)),
];

function fonte(caminho: string): string {
  return readFileSync(caminho, "utf8");
}

describe("propor e executar são pilhas separadas", () => {
  it("☠️ NENHUM módulo do caminho do laço importa os executores de produção @spec:AC-5.2.2", () => {
    // Sem esta linha, um caminho que mudasse de lugar faria o teste passar vazio.
    expect(CAMINHO_DO_LACO.length, "não achei o caminho do laço").toBeGreaterThanOrEqual(9);

    for (const caminho of CAMINHO_DO_LACO) {
      expect(
        fonte(caminho),
        `${caminho} referencia \`executores\`. O laço alcança este módulo, e ` +
          "os executores de produção são a pilha da CONFIRMAÇÃO. Um import aqui " +
          "cria caminho de código em que o modelo escreve sem clique humano — a " +
          "invariante 3 (D104) é justamente a ausência desse caminho.",
      ).not.toMatch(/["'][^"']*executores["']/);
    }
  });

  it("os executores de produção não abrem o banco por conta própria @spec:AC-5.2.1", () => {
    /*
     * A D101 inteira: o invólucro chama a MESMA action que a tela chama, e ela
     * já carrega `requireAppContext`, `can()`, Zod de borda, RLS e AuditLog. Um
     * invólucro com query própria nasceria sem as cinco.
     */
    const fonteDosExecutores = fonte(join(ASSISTENTE, "executores.ts"));

    expect(fonteDosExecutores).not.toMatch(/from\s+["']@repo\/db["']/);
    expect(fonteDosExecutores).not.toMatch(/withTenant/);
    expect(fonteDosExecutores).not.toMatch(/\bprisma\s*\./);
  });

  it("as 7 ferramentas de escrita chamam as 7 actions de produção @spec:AC-5.2.1", () => {
    /*
     * ⚠️ A lista de actions NÃO é uma constante minha: cada nome é conferido
     * contra o arquivo que o exporta, logo abaixo. Escrever os sete nomes aqui e
     * só aqui provaria que eu sei digitar.
     */
    const ESPERADO: Record<string, { action: string; arquivo: string }> = {
      agendar_consulta: { action: "createAppointment", arquivo: "appointments.ts" },
      remarcar_consulta: { action: "rescheduleAppointment", arquivo: "appointments.ts" },
      cancelar_consulta: { action: "cancelAppointment", arquivo: "appointments.ts" },
      cadastrar_paciente: { action: "createPatient", arquivo: "patients.ts" },
      mover_paciente_de_estagio: { action: "movePatientStage", arquivo: "patients.ts" },
      lancar_recebimento: { action: "recordPayment", arquivo: "financeiro.ts" },
      abrir_chamado_de_suporte: { action: "createSupportTicket", arquivo: "support.ts" },
    };

    // O conjunto tem de ser exatamente o da lista fechada da D105.
    expect(Object.keys(ESPERADO).sort()).toEqual([...WRITE_TOOLS].sort());

    const fonteDosExecutores = fonte(join(ASSISTENTE, "executores.ts"));
    const ACTIONS = join(ASSISTENTE, "..", "actions");

    for (const [ferramenta, { action, arquivo }] of Object.entries(ESPERADO)) {
      // 1. o executor cita a ferramenta e a action
      expect(fonteDosExecutores, `executores.ts não cobre ${ferramenta}`).toContain(ferramenta);
      expect(
        fonteDosExecutores,
        `executores.ts não chama ${action} — a ferramenta ${ferramenta} teria de ` +
          "reimplementar a escrita, e reimplementar é o que a D101 proíbe.",
      ).toContain(action);

      // 2. e a action existe MESMO, com esse nome, no arquivo de produção.
      //    Sem esta metade, um erro de digitação passaria: o teste conferiria
      //    que eu escrevi a mesma palavra duas vezes.
      expect(
        fonte(join(ACTIONS, arquivo)),
        `${arquivo} não exporta ${action}`,
      ).toMatch(new RegExp(`export async function ${action}\\b`));
    }
  });

  it("os executores de PROPOSTA continuam sem falar com o banco @spec:AC-5.2.1", () => {
    /*
     * A mesma trava do AC-3.2.5, agora com a escrita dentro. `tools/escrita.ts`
     * grava proposta — mas pela camada de serviço (`propostas.ts`), como as
     * leituras fazem por `data.ts`. Abrir `withTenant` aqui seria a ferramenta
     * falando com o banco, que a invariante 2 proíbe.
     */
    const escrita = fonte(join(TOOLS, "escrita.ts"));
    expect(escrita).not.toMatch(/from\s+["']@repo\/db["']/);
    expect(escrita).not.toMatch(/withTenant/);
    expect(escrita).not.toMatch(/\bprisma\s*\./);
  });
});
