/**
 * A CONTA DO CANÁRIO MEDIDO — custo por MENSAGEM contra a estimativa da SPEC
 * (Sprint 8, AC-8.1.3 e AC-8.1.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ CHAMADA ≠ MENSAGEM, e confundir as duas erra a conta por quase 2×.
 *
 * `AiCallUsage` tem uma linha por CHAMADA ao provedor, e o laço de ferramenta
 * faz várias por pergunta (é para isso que a tabela existe). A estimativa da
 * seção `custos` da SPEC é POR MENSAGEM — "≈ US$ 0,006 por mensagem". Dividir o
 * total pelo número de linhas responderia outra pergunta.
 *
 * Aqui o `refId` é `s8-cNN-mM`, então a mensagem é o próprio agrupamento.
 *
 * ⛔ Lê como owner e ABORTA se o papel não tiver BYPASSRLS — a mesma trava do
 * `ler-consumo.mts`, pela mesma razão (RLS devolve zero sem erro).
 */
import {
  PrismaClient,
  conferirHost,
  mensagemDoFusivel,
  valorDaFlag,
} from "@repo/db";

const args = process.argv.slice(2);
const valor = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const desde = valor("desde") ?? "2026-08-01";
const prefixo = valor("prefixo") ?? "s8-c";

const url = process.env.DIRECT_URL;
if (!url) {
  console.error("\n  ⛔ DIRECT_URL ausente.\n");
  process.exit(1);
}
/*
 * ⛔ O FUSÍVEL, e ele dispara ANTES de instanciar o Prisma.
 *
 * ☠️ A ordem importa e foi achado do `evaluator`: nas primeiras versões destes
 * scripts o fusível vinha DEPOIS de conectar e rodar `SELECT current_user`. Com
 * o endpoint Neon adormecido, rodar sem a flag morria com
 * `PrismaClientInitializationError` em vez da mensagem do fusível — o operador
 * lia "o banco não responde" sobre um erro de argumento.
 *
 * A régua e os casos moram em `@repo/db` (`src/fusivel-de-host.ts`), typechecado
 * e testado. Aqui fica só o `process.exit`, que é o que a casca pode fazer.
 */
const vereditoDoHost = conferirHost(url, valorDaFlag(process.argv, "aplicar-em"));
if (!vereditoDoHost.ok) {
  console.error(mensagemDoFusivel(vereditoDoHost));
  process.exit(1);
}
const host = vereditoDoHost.host;

const prisma = new PrismaClient({ datasources: { db: { url } } });

const [papel] = await prisma.$queryRawUnsafe<{ usuario: string; bypassa: boolean }[]>(
  `SELECT current_user AS usuario,
          (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypassa`,
);
if (!papel?.bypassa) {
  console.error(`\n  ⛔ "${papel?.usuario}" não tem BYPASSRLS — a RLS devolveria zero sem erro.\n`);
  process.exit(1);
}

console.log(`  papel: ${papel.usuario} (BYPASSRLS) · banco ${host}`);

type Linha = {
  refId: string;
  createdAt: Date;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costMicros: bigint | null;
};

const linhas = await prisma.$queryRawUnsafe<Linha[]>(
  `SELECT "refId", "createdAt", "inputTokens", "outputTokens",
          "cacheWriteTokens", "cacheReadTokens", "costMicros"
     FROM "AiCallUsage"
    WHERE "createdAt" >= $1::timestamptz AND "refId" LIKE $2
    ORDER BY "createdAt" ASC`,
  desde,
  `${prefixo}%`,
);

if (linhas.length === 0) {
  console.error("\n  ⛔ nenhuma linha — nada a analisar.\n");
  process.exit(1);
}

/* ── Agrupa por MENSAGEM ──────────────────────────────────────────────── */

type Mensagem = {
  refId: string;
  conversa: string;
  posicao: number;
  chamadas: number;
  micros: number;
  leituraDeCache: number;
  escritaDeCache: number;
  saida: number;
};

const porMensagem = new Map<string, Mensagem>();
for (const l of linhas) {
  const m = /^(.*)-m(\d+)$/.exec(l.refId);
  if (!m) continue;
  const atual = porMensagem.get(l.refId) ?? {
    refId: l.refId,
    conversa: m[1]!,
    posicao: Number(m[2]),
    chamadas: 0,
    micros: 0,
    leituraDeCache: 0,
    escritaDeCache: 0,
    saida: 0,
  };
  atual.chamadas += 1;
  atual.micros += Number(l.costMicros ?? 0);
  atual.leituraDeCache += l.cacheReadTokens;
  atual.escritaDeCache += l.cacheWriteTokens;
  atual.saida += l.outputTokens;
  porMensagem.set(l.refId, atual);
}

const mensagens = [...porMensagem.values()];
const conversas = new Set(mensagens.map((m) => m.conversa));
const reais = (micros: number) => `R$ ${(micros / 1_000_000).toFixed(4)}`;
const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

console.log(`\n  ${conversas.size} conversas · ${mensagens.length} mensagens · ${linhas.length} chamadas`);
console.log(`  (média de ${(linhas.length / mensagens.length).toFixed(2)} chamadas por mensagem — o laço de ferramenta)\n`);

const totalMicros = mensagens.reduce((a, m) => a + m.micros, 0);
const mediaPorMensagem = totalMicros / mensagens.length;

console.log(`  TOTAL DA RODADA .......... ${reais(totalMicros)}`);
console.log(`  CUSTO MÉDIO POR MENSAGEM . ${reais(mediaPorMensagem)}\n`);

/* ── Por posição na conversa ──────────────────────────────────────────── */

console.log("  por posição na conversa:");
for (const pos of [1, 2, 3]) {
  const daPos = mensagens.filter((m) => m.posicao === pos);
  if (!daPos.length) continue;
  const comLeitura = daPos.filter((m) => m.leituraDeCache > 0).length;
  console.log(
    `    m${pos}  n=${String(daPos.length).padStart(2)}  ` +
      `média ${reais(media(daPos.map((m) => m.micros)))}  ·  ` +
      `${comLeitura}/${daPos.length} leram cache  ·  ` +
      `saída média ${Math.round(media(daPos.map((m) => m.saida)))} tokens`,
  );
}

/* ── AC-8.1.1: a SEGUNDA mensagem de cada conversa ────────────────────── */

const segundas = mensagens.filter((m) => m.posicao === 2);
const segundasComCache = segundas.filter((m) => m.leituraDeCache > 0);
console.log(
  `\n  AC-8.1.1 — segunda mensagem com cacheReadTokens > 0: ` +
    `${segundasComCache.length}/${segundas.length}` +
    `${segundasComCache.length === segundas.length ? "  ✅" : "  🔴"}`,
);
const semCache = segundas.filter((m) => m.leituraDeCache === 0);
for (const m of semCache) console.log(`     🔴 ${m.refId} leu ZERO`);

/* ── AC-8.1.3: contra a estimativa da SPEC ────────────────────────────── */

/**
 * ⚠️ O NÚMERO DA SPEC, e a cotação que o torna comparável.
 *
 * A seção `custos` estima "≈ US$ 0,006 por mensagem ≈ R$ 0,033 (a 5,5
 * BRL/USD)". ⛔ A cotação CADASTRADA na `AiModelPrice` é 5,1862 — é ela que
 * produziu os `costMicros` desta rodada. Comparar reais calculados a 5,1862
 * contra reais estimados a 5,5 misturaria câmbio com consumo, então a
 * comparação é feita em DÓLAR, que é onde a estimativa nasceu.
 */
const ESTIMATIVA_USD = 0.006;
const USD_BRL_CADASTRADO = 5.1862;
const medidoUsd = mediaPorMensagem / 1_000_000 / USD_BRL_CADASTRADO;
const desvio = (medidoUsd / ESTIMATIVA_USD - 1) * 100;

console.log(`\n  AC-8.1.3 — contra a estimativa da seção 'custos':`);
console.log(`     estimado  US$ ${ESTIMATIVA_USD.toFixed(5)} por mensagem`);
console.log(`     medido    US$ ${medidoUsd.toFixed(5)} por mensagem  (${reais(mediaPorMensagem)} a ${USD_BRL_CADASTRADO})`);
console.log(
  `     desvio    ${desvio >= 0 ? "+" : ""}${desvio.toFixed(1)}%  ` +
    `${Math.abs(desvio) <= 40 ? "✅ dentro de ±40%" : "🔴 FORA de ±40%"}`,
);

/* ── O CENÁRIO FRIO, e ele é o que a média esconde ────────────────────── */

/**
 * ☠️ SE A RODADA NÃO PAGOU NENHUMA ESCRITA DE CACHE, A MÉDIA É O MELHOR CASO.
 *
 * Uma rodada contínua mantém o prefixo quente do início ao fim: a primeira
 * chamada escreve e todas as outras leem. Em produção não é assim — a janela de
 * cache é curta, e uma clínica que pergunta uma coisa de manhã e outra à tarde
 * paga a ESCRITA nas duas.
 *
 * ⚠️ Publicar só a média medida seria verdade contada pela metade. O número
 * abaixo é o mesmo consumo com UMA escrita por conversa, calculado pelos preços
 * REAIS das linhas desta rodada — não por uma tabela reescrita aqui.
 */
const escritasNaRodada = linhas.reduce((a, l) => a + l.cacheWriteTokens, 0);
if (escritasNaRodada === 0) {
  /*
   * O delta de uma escrita: o mesmo prefixo custa (escrita − leitura). Tira-se a
   * razão das próprias linhas: cada leitura desta rodada tem tokens e custo, e a
   * proporção entre os preços de escrita e de leitura é fixa por modelo.
   */
  const [preco] = await prisma.$queryRawUnsafe<
    { cache_write: bigint; cache_read: bigint }[]
  >(
    `SELECT "cacheWriteMicrosPerMTok" AS cache_write, "cacheReadMicrosPerMTok" AS cache_read
       FROM "AiModelPrice"
      WHERE provider = 'anthropic' AND model = 'claude-haiku-4-5'
      ORDER BY "effectiveFrom" DESC LIMIT 1`,
  );
  if (preco) {
    const prefixoMedio =
      linhas.filter((l) => l.cacheReadTokens > 0).reduce((a, l) => a + l.cacheReadTokens, 0) /
      linhas.filter((l) => l.cacheReadTokens > 0).length;
    const deltaPorEscrita =
      (prefixoMedio / 1_000_000) * (Number(preco.cache_write) - Number(preco.cache_read));
    const comFrio = totalMicros + deltaPorEscrita * conversas.size;
    const mediaFria = comFrio / mensagens.length;
    const usdFrio = mediaFria / 1_000_000 / USD_BRL_CADASTRADO;
    const desvioFrio = (usdFrio / ESTIMATIVA_USD - 1) * 100;
    console.log(`\n  ⚠️ CENÁRIO FRIO — uma escrita de cache por conversa:`);
    console.log(
      `     prefixo médio ${Math.round(prefixoMedio)} tokens · ` +
        `cada escrita custa ${reais(deltaPorEscrita)} a mais que a leitura`,
    );
    console.log(`     média por mensagem  ${reais(mediaFria)}  (US$ ${usdFrio.toFixed(5)})`);
    console.log(
      `     desvio    ${desvioFrio >= 0 ? "+" : ""}${desvioFrio.toFixed(1)}%  ` +
        `${Math.abs(desvioFrio) <= 40 ? "✅ dentro de ±40%" : "🔴 FORA de ±40%"}`,
    );
    /*
     * ⚠️ A RESSALVA VAI JUNTO DO NÚMERO, e não só no relatório do gate — achado
     * do `evaluator` na rodada 2, mesma classe do título "sprint 4": consertar o
     * arquivo e deixar quem o ESCREVE dizendo a frase antiga só adia o engano
     * para a próxima rodada.
     *
     * ☠️ Os dois cenários compartilham a premissa da base semeada. Se ela for
     * rala, as respostas saem curtas e OS DOIS descem juntos — na rodada de
     * 24/08 a saída média foi de 117 tokens contra os ~350 que a estimativa
     * supõe. "A estimativa fica entre os dois" é verdade sobre ESTA base, não
     * sobre o produto.
     */
    const saidaMedia = mensagens.reduce((a, m) => a + m.saida, 0) / mensagens.length;
    console.log(
      `\n  ⚠️ OS DOIS CENÁRIOS COMPARTILHAM A BASE SEMEADA. A saída média foi de\n` +
        `     ${Math.round(saidaMedia)} tokens/mensagem; a estimativa da SPEC supõe ~350.\n` +
        `     Base rala derruba os DOIS números juntos — não leia "a estimativa fica\n` +
        `     entre os cenários" como afirmação sobre o produto.`,
    );
  }
}

await prisma.$disconnect();
