/**
 * json-schema.ts — JSON Schema do Zod no dialeto que os provedores de IA
 * aceitam em *strict mode*.
 *
 * PAPEL: uma definição só, usada pelo `IntentPort` (DeepSeek) e pelo catálogo de
 * ferramentas do assistente. Mora em `@repo/contracts` porque é PURA (só mexe em
 * objeto simples) e porque o catálogo do assistente vive aqui: `@repo/core`
 * depende de `@repo/contracts` e o contrário criaria ciclo. Antes morava em
 * `core/src/adapters/deepseek-intent.ts` — o `adapters/index.ts` mantém um
 * re-export para não quebrar quem já a importava de lá.
 *
 * CUIDADO: a saída é a que vai NO FIO. Ela não valida nada sozinha — quem valida
 * é o Zod de origem, revalidando a resposta do modelo na fronteira.
 */

/** Chaves de JSON Schema que o strict mode aceita. */
const ALLOWED_SCHEMA_KEYS = new Set([
  "type",
  "enum",
  "anyOf",
  "items",
  "properties",
  "required",
  "additionalProperties",
  "description",
]);

/**
 * JSON Schema do Zod → dialeto aceito pelo strict mode.
 *
 * Cópia por whitelist: `$schema`, `pattern`, `format`, `minLength` e afins são
 * **recusados** pelo strict mode e ficam de fora por construção. Não perdemos
 * validação — o schema Zod de origem revalida a resposta do modelo com todas as
 * regras, inclusive as regex que não foram enviadas.
 *
 * Também garante as duas exigências do modo: todo objeto declara
 * `additionalProperties: false` e lista **todas** as propriedades em
 * `required`. É por isso que o contrato usa `nullable` e nunca `optional`.
 */
export function toStrictJsonSchema(node: unknown): Record<string, unknown> {
  const source = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(source)) {
    if (!ALLOWED_SCHEMA_KEYS.has(key)) continue;

    if (key === "properties") {
      const properties = value as Record<string, unknown>;
      out.properties = Object.fromEntries(
        Object.entries(properties).map(([name, schema]) => [name, toStrictJsonSchema(schema)]),
      );
      continue;
    }

    if (key === "items") {
      out.items = toStrictJsonSchema(value);
      continue;
    }

    if (key === "anyOf") {
      out.anyOf = (value as unknown[]).map((schema) => toStrictJsonSchema(schema));
      continue;
    }

    out[key] = value;
  }

  if (out.type === "object" && out.properties) {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as Record<string, unknown>);
  }

  return out;
}
