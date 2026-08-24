/**
 * QUANTO MEDE O PREFIXO CONGELADO, PELO CONTADOR DA ANTHROPIC (Sprint 8,
 * AC-8.1.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE SCRIPT NÃO GASTA. O endpoint `messages.count_tokens` é gratuito — ele
 * conta o que a requisição custaria e não gera resposta. É a diferença entre
 * "medido pelo contador do provedor" (o que o critério pede) e "estimado por
 * quem escreveu o teste" (o que ele proíbe).
 *
 * ⚠️ POR QUE NÃO BASTA A MEDIÇÃO DE 22/08. Aquela leu
 * `cache_creation_input_tokens` de três chamadas pagas e deu 9.514. É um número
 * REAL e continua valendo como história — mas o prefixo MUDOU depois dela: a
 * feature 5.2 acrescentou sete ferramentas de proposta de escrita ao registry
 * em 22/08 às 16:47, quatro horas DEPOIS da rodada das 15:48Z. E `tools` vem
 * ANTES de `system` no prefixo cacheável (D107), então o número de ontem não
 * descreve o payload de hoje.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O PREFIXO É POR CARGO, E ISSO NÃO ESTAVA MEDIDO EM LUGAR NENHUM.
 *
 * O `system` é o mesmo para todos (D125: os quatro registros de cargo moram
 * dentro dele, de propósito, para não haver um prefixo por papel). Mas
 * `buildRegistry(cargo)` devolve conjuntos DIFERENTES de ferramentas por papel
 * — e ferramenta é prefixo. Consequência prática: cada cargo tem a sua própria
 * entrada de cache, e uma clínica com quatro papéis paga quatro escritas de
 * cache, não uma. O script mede os quatro para isso ficar escrito.
 *
 * Uso (a partir da raiz):
 *   pnpm --filter web medir-prefixo
 */
/*
 * ⚠️ QUEM CONTA É O ADAPTER DE PRODUÇÃO, pelo mesmo caminho do `callOnce`
 * (`systemBlocks` + `toAnthropicTool`, mesmo cliente, mesmo modelo). Montar o
 * corpo aqui mediria uma requisição que ninguém envia — a classe de erro
 * dominante nesta base ("asserção verdadeira sobre o objeto errado").
 */
import { AnthropicAssistantAdapter } from "@repo/core/adapters";
import { montarSystemPrompt } from "@repo/core";
import { buildRegistry } from "@/lib/assistant/registry";

/** O piso da D107: abaixo disto o cache simplesmente não acontece, e não dá erro. */
const PISO_DA_D107 = 4_096;

const CARGOS = ["ADMIN", "MEDICO", "ADMIN,MEDICO", "SECRETARIA"] as const;

const chave = process.env.ANTHROPIC_API_KEY;
if (!chave) {
  console.error("\n  ⛔ ANTHROPIC_API_KEY ausente. Nada a medir.\n");
  process.exit(1);
}

const modelo = process.env.ASSISTANT_ANTHROPIC_MODEL ?? "claude-haiku-4-5";
const adapter = new AnthropicAssistantAdapter({ model: modelo });
const system = montarSystemPrompt();

console.log(`\n  Contador: messages.count_tokens (gratuito) · modelo ${modelo}`);
console.log(`  Medido em ${new Date().toISOString()}\n`);

const linhas: { cargo: string; ferramentas: number; tokens: number }[] = [];

for (const cargo of CARGOS) {
  const tools = buildRegistry(cargo);
  const tokens = await adapter.contarTokensDeEntrada({
    system,
    tools,
    // Uma mensagem mínima: o que se mede é o PREFIXO, e ela não faz parte dele.
    messages: [{ role: "user", content: "." }],
  });
  linhas.push({ cargo, ferramentas: tools.length, tokens });
}

const largura = Math.max(...CARGOS.map((c) => c.length));
for (const l of linhas) {
  const folga = (l.tokens / PISO_DA_D107).toFixed(2);
  const marca = l.tokens > PISO_DA_D107 ? "✅" : "🔴";
  console.log(
    `  ${marca} ${l.cargo.padEnd(largura)}  ${String(l.tokens).padStart(6)} tokens` +
      `  ·  ${String(l.ferramentas).padStart(2)} ferramentas  ·  ${folga}× o piso de ${PISO_DA_D107}`,
  );
}

const menor = Math.min(...linhas.map((l) => l.tokens));
console.log(
  `\n  O CARGO MAIS MAGRO mede ${menor} tokens — é ele que decide se o piso da ` +
    `D107 é respeitado.\n`,
);
process.exit(menor > PISO_DA_D107 ? 0 : 1);
