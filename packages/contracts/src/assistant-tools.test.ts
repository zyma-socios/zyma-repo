import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ASSISTANT_TOOLS,
  PUBLIC_TOOL_RESOURCE,
  WRITE_TOOLS,
  defineTool,
  findAssistantTool,
  isWriteTool,
} from "./assistant-tools";
import { toStrictJsonSchema } from "./json-schema";

/**
 * O catálogo de ferramentas do assistente (SPEC-ASSISTENTE-IA, feature 1.1).
 *
 * Os quatro critérios travam coisas que só falhariam em produção: par de
 * permissão inválido (compilador), dialeto do strict mode, a lista fechada de
 * escrita (D105) e o `optional` que sumiria do `required`.
 */

/** Anda a árvore do JSON Schema chamando `visit` em todo nó de objeto. */
function walkObjectNodes(node: unknown, visit: (node: Record<string, unknown>) => void): void {
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  if (record.type === "object") visit(record);
  if (record.properties && typeof record.properties === "object") {
    for (const child of Object.values(record.properties as Record<string, unknown>)) {
      walkObjectNodes(child, visit);
    }
  }
  if (record.items) walkObjectNodes(record.items, visit);
  if (Array.isArray(record.anyOf)) {
    for (const child of record.anyOf) walkObjectNodes(child, visit);
  }
}

describe("ToolDefinition — o par {resource, action} é checado pelo COMPILADOR", () => {
  it("recusa par resource/action inválido @spec:AC-1.1.1", () => {
    /*
     * A PROVA deste critério é o `pnpm --filter @repo/contracts check-types`:
     * se `{resource:'appointment', action:'manage'}` passasse a compilar, o
     * `@ts-expect-error` viraria diretiva não usada e o tsc reprovaria. O corpo
     * do teste existe para o runner registrar o critério; quem o executa de
     * verdade é o compilador.
     */
    const invalido = defineTool({
      name: "ferramenta_invalida",
      descricao: "não deveria compilar",
      input: z.object({}),
      resource: "appointment",
      // @ts-expect-error 'manage' não é ação de 'appointment' (PERMISSION_RESOURCES)
      action: "manage",
      risco: "leitura",
    });
    expect(invalido.name).toBe("ferramenta_invalida");

    // O par VÁLIDO do mesmo recurso compila — senão o teste acima passaria por
    // o tipo estar quebrado para tudo, e não por recusar o par errado.
    const valido = defineTool({
      name: "ferramenta_valida",
      descricao: "compila",
      input: z.object({}),
      resource: "appointment",
      action: "update",
      risco: "leitura",
    });
    expect(valido.action).toBe("update");
  });

  it("a ferramenta pública tem ação nula e é a ÚNICA (D118) @spec:AC-1.1.1", () => {
    const publicas = ASSISTANT_TOOLS.filter((t) => t.resource === PUBLIC_TOOL_RESOURCE);
    expect(publicas.map((t) => t.name)).toEqual(["buscar_ajuda"]);
    expect(publicas[0]!.action).toBeNull();
  });
});

describe("toStrictJsonSchema sobre o catálogo", () => {
  it("converte todo schema sem lançar e põe additionalProperties:false em todo objeto @spec:AC-1.1.2", () => {
    expect(ASSISTANT_TOOLS.length).toBeGreaterThan(0);

    for (const tool of ASSISTANT_TOOLS) {
      const strict = toStrictJsonSchema(z.toJSONSchema(tool.input));

      expect(strict.type, `${tool.name}: a entrada precisa ser um objeto`).toBe("object");

      const objetos: Record<string, unknown>[] = [];
      walkObjectNodes(strict, (node) => objetos.push(node));
      expect(objetos.length, `${tool.name}: nenhum objeto encontrado`).toBeGreaterThan(0);

      for (const objeto of objetos) {
        expect(objeto.additionalProperties, `${tool.name}: objeto sem additionalProperties`).toBe(
          false,
        );
      }
    }
  });

  it("não deixa passar chave fora da whitelist do strict mode @spec:AC-1.1.2", () => {
    // `pattern`/`format`/`minimum` existem no schema do Zod e o provedor os
    // recusa — a conversão tem que comê-los, e o Zod REVALIDA com eles depois.
    const cru = JSON.stringify(z.toJSONSchema(findAssistantTool("contas_a_vencer")!.input));
    expect(cru).toContain("minimum");

    const strict = JSON.stringify(
      toStrictJsonSchema(z.toJSONSchema(findAssistantTool("contas_a_vencer")!.input)),
    );
    for (const proibida of ["$schema", "pattern", "format", "minimum", "maximum", "minLength"]) {
      expect(strict, `chave ${proibida} vazou para o payload`).not.toContain(proibida);
    }
  });
});

describe("WRITE_TOOLS — a lista fechada da D105", () => {
  it("é exatamente o conjunto de ferramentas de risco 'escrita' do catálogo @spec:AC-1.1.3", () => {
    const noCatalogo = ASSISTANT_TOOLS.filter((t) => t.risco === "escrita").map((t) => t.name);
    expect(new Set(noCatalogo)).toEqual(new Set(WRITE_TOOLS));
    // Sem duplicata: um Set igual esconderia nome repetido dos dois lados.
    expect(noCatalogo).toHaveLength(WRITE_TOOLS.length);
  });

  it("tem exatamente os 7 nomes aprovados na D105 @spec:AC-1.1.3", () => {
    // A lista é decisão de produto: crescer exige `D` novo, não PR de rotina.
    expect(new Set(WRITE_TOOLS)).toEqual(
      new Set([
        "agendar_consulta",
        "remarcar_consulta",
        "cancelar_consulta",
        "cadastrar_paciente",
        "mover_paciente_de_estagio",
        "lancar_recebimento",
        "abrir_chamado_de_suporte",
      ]),
    );
    expect(WRITE_TOOLS).toHaveLength(7);
  });

  it("nenhuma ferramenta de LEITURA se declara escrita, e vice-versa @spec:AC-1.1.3", () => {
    for (const tool of ASSISTANT_TOOLS) {
      expect(isWriteTool(tool.name), `${tool.name}: risco e lista fechada discordam`).toBe(
        tool.risco === "escrita",
      );
    }
  });
});

describe("nullable, nunca optional", () => {
  it("todo objeto do catálogo lista TODAS as propriedades em required @spec:AC-1.1.4", () => {
    /*
     * Esta é a pegadinha que só apareceria no primeiro 400 do provedor: o
     * strict mode exige `required` com todas as propriedades, então um campo
     * `.optional()` sumiria de lá. `.nullable()` continua obrigatório e aceita
     * `null` — é a forma que o strict mode pede.
     *
     * A varredura é sobre o JSON Schema CRU, antes do `toStrictJsonSchema`:
     * ele reescreve `required` com todas as chaves e apagaria a evidência.
     */
    for (const tool of ASSISTANT_TOOLS) {
      walkObjectNodes(z.toJSONSchema(tool.input), (node) => {
        const propriedades = Object.keys((node.properties ?? {}) as Record<string, unknown>);
        const obrigatorias = new Set((node.required ?? []) as string[]);
        const faltando = propriedades.filter((p) => !obrigatorias.has(p));
        expect(
          faltando,
          `${tool.name}: campo(s) ${faltando.join(", ")} usam .optional(); troque por .nullable()`,
        ).toEqual([]);
      });
    }
  });

  it("o teste acima PEGA um .optional() — prova do detector @spec:AC-1.1.4", () => {
    // Trava do detector: sem isto, uma varredura que nunca acha nada passaria
    // igual se o walker estivesse quebrado.
    const comOptional = z.object({ a: z.string(), b: z.string().optional() });
    const faltando: string[] = [];
    walkObjectNodes(z.toJSONSchema(comOptional), (node) => {
      const propriedades = Object.keys((node.properties ?? {}) as Record<string, unknown>);
      const obrigatorias = new Set((node.required ?? []) as string[]);
      faltando.push(...propriedades.filter((p) => !obrigatorias.has(p)));
    });
    expect(faltando).toEqual(["b"]);
  });
});
