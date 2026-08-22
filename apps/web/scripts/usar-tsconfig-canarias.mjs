/**
 * Aponta o `tsx` para o tsconfig das canárias, ANTES de ele carregar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO DE TRÊS LINHAS EXISTE
 *
 * O runner das canárias importa `lib/assistant/loop.ts`, que abre com
 * `import "server-only"` — um marcador que vem de dentro do `next` e **não
 * resolve fora do bundler dele**. Sob `node --import tsx`, o script morre com
 * `ERR_MODULE_NOT_FOUND` antes da primeira linha.
 *
 * O `scripts/tsconfig.canarias.json` ao lado resolve isso com um alias, e o
 * docblock dele dizia que o alias *"vale para quem passar `--tsconfig`, que é
 * exatamente o `pnpm --filter web canarias`"*.
 *
 * ☠️ **ERA FALSO.** O script do `package.json` nunca passou nada, e eu vinha
 * rodando o harness com `TSX_TSCONFIG_PATH` digitado à mão em cada comando.
 * Quem clonasse o repositório e rodasse o comando DOCUMENTADO recebia o
 * `ERR_MODULE_NOT_FOUND` — ou seja, **a única evidência da feature 4.4 não era
 * reproduzível por outra pessoa**. Achado pelo `evaluator` na 2ª rodada, ao
 * tentar re-medir num checkout limpo.
 *
 * ⚠️ **POR QUE NÃO `TSX_TSCONFIG_PATH=... node ...` NO `package.json`**: essa
 * sintaxe é de shell POSIX e falha no `cmd.exe`, que é o shell do dono. E
 * acrescentar `cross-env` seria uma dependência nova para exportar uma
 * variável.
 *
 * `--import` roda na ordem em que aparece, então este módulo entra **antes** do
 * `tsx` e a variável já está lá quando ele inicializa.
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const aqui = dirname(fileURLToPath(import.meta.url));
process.env.TSX_TSCONFIG_PATH ??= join(aqui, "tsconfig.canarias.json");
