/**
 * O QUE `AiCallUsage` REGISTROU — leitura crua, para o relatório do gate
 * (Sprint 8, AC-8.1.1 e AC-8.1.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE SCRIPT JÁ MENTIU UMA VEZ, EM 24/08/2026, E O DEFEITO DUROU 4 MINUTOS.
 *
 * A primeira versão importava o `prisma` do `@repo/db` e o docblock afirmava,
 * com todas as letras, "lê como owner". **Não lia.** O `DATABASE_URL` do
 * `packages/db` é o `zyma_app`, que é NOBYPASSRLS — e `AiCallUsage` tem RLS por
 * `tenantId`. Sem `app.current_tenant` o predicado é `NULL`, nunca `TRUE`, e o
 * `SELECT` volta **vazio com sucesso**.
 *
 * O sintoma foi perfeito: o script imprimiu *"nenhuma linha desde 2026-08-22"*
 * sobre uma tabela que eu estava investigando justamente para saber se ela
 * tinha linhas. Uma conclusão de "o runner não grava consumo" sairia daí
 * inteirinha, e estaria errada.
 *
 * ✅ **A CORREÇÃO É DUPLA, e a segunda metade é a que importa**: conecta pelo
 * `DIRECT_URL` (owner em dev) **e ABORTA se o papel resolvido for NOBYPASSRLS**.
 * Trocar a URL sem a trava só move o momento em que o zero volta a enganar
 * alguém — é a lição do `AGENTS.md` por extenso ("em toda conferência de tabela
 * com RLS, tenha ao lado uma asserção que EXIGE conteúdo").
 *
 * ⛔ Só LÊ. A tabela é append-only com muro de banco (B385).
 *
 * Uso:
 *   pnpm --filter web ler-consumo -- --desde 2026-08-22
 *   pnpm --filter web ler-consumo -- --desde 2026-08-24 --prefixo s8-conv
 */
import { PrismaClient } from "@repo/db";

/**
 * ⛔ FUSÍVEL DE HOST — a `P8`, aberta no gate de segurança do sprint 2 e decidida
 * pelo dono em 24/08/2026.
 *
 * ☠️ **O MODO DE FALHA SEM ELE É SILENCIOSO, e é isso que o justifica num script
 * que só LÊ**: o `packages/db/.env` tem o bloco de produção comentado logo
 * abaixo do de dev, e descomentá-lo é um ato de UMA LINHA. Rodado contra a base
 * errada, o script imprime NÚMERO em vez de erro — ninguém percebe, e a
 * conclusão sai sobre a base errada.
 *
 * ⚠️ **Imprimir o host não bastava**, e era o que o gate do sprint 8 tinha
 * decidido (🔵 "o host na tela resolve"). O dono decidiu o contrário, e o
 * argumento contra é bom: imprimir depende de alguém LER a tela. O fusível não
 * depende.
 *
 * Mesmo desenho do `canarias-de-voz.mts`, do `migrate-prod.mts` e da purga.
 */
function exigirHost(url: string, nomeado: string | undefined): string {
  const host = url.replace(/^.*@/, "").replace(/[./].*$/, "") || "?";
  if (!nomeado) {
    console.error(
      `\n  ⛔ nomeie o host, e o nome tem de bater com o do .env\n\n` +
        `  Este .env resolveu para: ${host}\n\n` +
        `  Esta leitura enxerga o consumo de TODAS as clínicas.\n` +
        `    --aplicar-em ${host}\n`,
    );
    process.exit(1);
  }
  if (nomeado !== host) {
    console.error(
      `\n  ⛔ o host nomeado NÃO é o do .env\n\n` +
        `  o .env resolveu:  ${host}\n` +
        `  você digitou:     ${nomeado}\n`,
    );
    process.exit(1);
  }
  return host;
}

const args = process.argv.slice(2);
const valor = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const desde = valor("desde") ?? "2026-08-01";
const prefixo = valor("prefixo");

const url = process.env.DIRECT_URL;
if (!url) {
  console.error("\n  ⛔ DIRECT_URL ausente — é ela que carrega o papel de owner em dev.\n");
  process.exit(1);
}
const prisma = new PrismaClient({ datasources: { db: { url } } });

/*
 * ⛔ A TRAVA. `rolbypassrls` é a pergunta certa: não "qual é o nome do papel"
 * (que muda entre dev e produção — `neondb_owner` lá, `zyma_admin` cá), e sim
 * "este papel enxerga a tabela inteira?". Papel que não enxerga produz zero sem
 * erro, e zero sem erro é indistinguível de "não há dado".
 */
const [papel] = await prisma.$queryRawUnsafe<{ usuario: string; bypassa: boolean }[]>(
  `SELECT current_user AS usuario,
          (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypassa`,
);
if (!papel?.bypassa) {
  console.error(
    `\n  ⛔ conectado como "${papel?.usuario}", que NÃO tem BYPASSRLS.\n\n` +
      `  Esta tabela tem RLS por tenant: por aqui o SELECT devolveria ZERO\n` +
      `  sem erro nenhum, e o zero passaria por "não há consumo registrado".\n`,
  );
  process.exit(1);
}
/*
 * ⛔ FUSÍVEL DE HOST — a `P8`, decidida pelo dono em 24/08/2026.
 *
 * ⚠️ **A primeira versão deste bloco só IMPRIMIA o host**, com o argumento de
 * que o script só lê. O dono decidiu o contrário, e o argumento contra é bom:
 * imprimir depende de alguém LER a tela, e o modo de falha é silencioso — o
 * `.env` tem o bloco de produção comentado logo abaixo do de dev, e o script
 * devolve NÚMERO em vez de erro quando roda na base errada.
 */
const host = exigirHost(url, valor("aplicar-em"));
console.log(
  `\n  papel: ${papel.usuario} (BYPASSRLS) · banco ${host} — a leitura enxerga todas as clínicas.`,
);


type Linha = {
  id: string;
  createdAt: Date;
  provider: string;
  model: string;
  kind: string;
  refId: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costMicros: bigint | null;
};

const linhas = await prisma.$queryRawUnsafe<Linha[]>(
  `SELECT id, "createdAt", provider, model, kind, "refId",
          "inputTokens", "outputTokens", "cacheWriteTokens", "cacheReadTokens",
          "costMicros"
     FROM "AiCallUsage"
    WHERE "createdAt" >= $1::timestamptz
      ${prefixo ? `AND "refId" LIKE $2` : ""}
    ORDER BY "createdAt" ASC`,
  ...(prefixo ? [desde, `${prefixo}%`] : [desde]),
);

if (linhas.length === 0) {
  console.log(`\n  nenhuma linha desde ${desde}${prefixo ? ` com refId ${prefixo}*` : ""}.\n`);
  process.exit(0);
}

const reais = (micros: bigint | null) =>
  micros === null ? "     —" : `R$ ${(Number(micros) / 1_000_000).toFixed(4)}`;

console.log(`\n  ${linhas.length} linha(s) desde ${desde}\n`);
console.log(
  "  hora      provider   modelo            kind       entrada saida  escrita leitura   custo        refId",
);
for (const l of linhas) {
  console.log(
    `  ${l.createdAt.toISOString().slice(11, 19)}  ${l.provider.padEnd(10)} ${l.model.padEnd(17)} ` +
      `${l.kind.padEnd(10)} ${String(l.inputTokens).padStart(6)} ${String(l.outputTokens).padStart(5)} ` +
      `${String(l.cacheWriteTokens).padStart(7)} ${String(l.cacheReadTokens).padStart(7)}   ` +
      `${reais(l.costMicros)}   ${l.refId ?? "—"}`,
  );
}

const soma = (f: (l: Linha) => number) => linhas.reduce((a, l) => a + f(l), 0);
const totalMicros = soma((l) => Number(l.costMicros ?? 0));
const comLeitura = linhas.filter((l) => l.cacheReadTokens > 0).length;
const comEscrita = linhas.filter((l) => l.cacheWriteTokens > 0).length;

console.log(`\n  TOTAL  ${reais(BigInt(Math.round(totalMicros)))}  em ${linhas.length} chamadas`);
console.log(`  média por chamada  ${reais(BigInt(Math.round(totalMicros / linhas.length)))}`);
console.log(
  `  cache: ${comEscrita} escrita(s) · ${comLeitura} leitura(s) · ` +
    `${linhas.length - comEscrita - comLeitura} sem cache`,
);
console.log(
  `  tokens: ${soma((l) => l.inputTokens)} entrada · ${soma((l) => l.outputTokens)} saída · ` +
    `${soma((l) => l.cacheWriteTokens)} escritos · ${soma((l) => l.cacheReadTokens)} lidos\n`,
);

await prisma.$disconnect();
