#!/usr/bin/env -S node --import tsx
/**
 * RELATÓRIO DO CONSUMO DE IA MEDIDO — soma por `kind` e por modelo (AC-2.3.4).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE EXISTE ANTES DA TELA
 *
 * A tela que mostra medido ao lado de estimado é a D116, sprint 7. Até lá o
 * `AiCallUsage` acumula série histórica que ninguém consegue olhar — e série
 * que ninguém olha é série que ninguém percebe estar errada. Este script é a
 * conferência manual do intervalo: ele responde "quanto a Zyma pagou de IA neste
 * mês, por tipo de chamada e por modelo", que é a pergunta que a D110 abriu.
 *
 * ⚠️ ELE SÓ LÊ. Nenhum INSERT, UPDATE ou DELETE.
 *
 * Uso (a partir de `packages/db`):
 *   pnpm --filter @repo/db ai-usage:report 2026-08
 *
 * Sem argumento ele usa o mês corrente NO FUSO DO NEGÓCIO e diz qual escolheu —
 * o mesmo recorte que a gravação usa, senão o relatório e a linha discordariam
 * na virada do mês (é literalmente o defeito do B352, na franquia).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ A ARMADILHA DA RLS, A MESMA DA `sonda-periodo-franquia.mts`
 *
 * `AiCallUsage` tem RLS por tenant. A conexão padrão do `.env` é a do `zyma_app`,
 * que é NOBYPASSRLS: sem `app.current_tenant` setado, a policy não casa com nada
 * e o `SELECT` devolve ZERO linhas. Um relatório ingênuo imprimiria "R$ 0,00 no
 * mês" com a base cheia — e falso negativo é pior que erro, porque encerra a
 * investigação.
 *
 * Então o primeiro passo NÃO é somar: é descobrir se este papel enxerga alguma
 * coisa. Sem `BYPASSRLS`, o script varre tenant a tenant e diz quantos varreu.
 * "Zero" só é afirmado depois de provar que havia como ver.
 *
 * ⚠️ E MESMO ASSIM A VARREDURA POR TENANT NÃO VÊ TUDO: linha de `tenantId` NULO
 * (chamada que não é de clínica) é invisível a QUALQUER sessão sob RLS. O
 * cabeçalho do relatório declara isso em vez de fingir totalidade — quem precisa
 * do total da empresa roda com o `DIRECT_URL` (`neondb_owner` em dev,
 * `zyma_admin` em produção).
 *
 * Para conferir PRODUÇÃO: descomente o bloco `#Prod` do `.env`, rode, e
 * **comente de volta na mesma hora** (AGENTS.md).
 */
import { PrismaClient } from "@prisma/client";
import { mesNoFusoDoNegocio, microsEmReais } from "@repo/contracts";
import { withTenant } from "../src/tenant";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL ausente — rode com --env-file=.env a partir de packages/db.");
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

/** `2026-08`. O mesmo formato do `period` gravado e do `UsageCounter`. */
const FORMATO_DE_PERIODO = /^\d{4}-\d{2}$/;

/** Uma linha do relatório: a soma de um grupo (um `kind`, ou um modelo). */
interface Soma {
  rotulo: string;
  chamadas: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Quanto da SAÍDA foi raciocínio. JÁ ESTÁ dentro de `outputTokens` (B388). */
  thinkingTokens: number;
  costMicros: number;
  /** Chamadas sem preço cadastrado — custo 0 que NÃO significa "de graça". */
  semPreco: number;
}

const COLUNAS = {
  kind: true,
  provider: true,
  model: true,
  inputTokens: true,
  outputTokens: true,
  cacheWriteTokens: true,
  cacheReadTokens: true,
  thinkingTokens: true,
  costMicros: true,
  priceRuleId: true,
} as const;

type LinhaLida = {
  kind: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  thinkingTokens: number;
  costMicros: number;
  priceRuleId: string | null;
};

/**
 * Lê as linhas do período COM A VISIBILIDADE PROVADA — ver o cabeçalho.
 *
 * Devolve `escopo`, que é o que permite ao relatório dizer a verdade sobre um
 * resultado vazio.
 */
async function lerPeriodo(period: string): Promise<{ linhas: LinhaLida[]; escopo: string }> {
  const [{ rolbypassrls, usuario }] = await prisma.$queryRaw<
    { rolbypassrls: boolean; usuario: string }[]
  >`SELECT rolbypassrls, current_user AS usuario FROM pg_roles WHERE rolname = current_user`;

  if (rolbypassrls) {
    const linhas = await prisma.aiCallUsage.findMany({ where: { period }, select: COLUNAS });
    return { linhas, escopo: `${usuario} (BYPASSRLS — base inteira, inclusive tenant nulo)` };
  }

  const orgs = await prisma.organization.findMany({ select: { id: true } });
  const linhas: LinhaLida[] = [];
  for (const org of orgs) {
    const doTenant = await withTenant(org.id, (tx) =>
      tx.aiCallUsage.findMany({ where: { period }, select: COLUNAS }),
    );
    linhas.push(...doTenant);
  }
  return {
    linhas,
    escopo:
      `${usuario} (sob RLS — ${orgs.length} clínica(s) varrida(s); ` +
      "linhas de tenant NULO ficam de fora)",
  };
}

/** Agrupa por uma chave e soma. A ordem de saída é do mais caro para o mais barato. */
function somarPor(linhas: LinhaLida[], chave: (l: LinhaLida) => string): Soma[] {
  const mapa = new Map<string, Soma>();
  for (const linha of linhas) {
    const rotulo = chave(linha);
    const atual =
      mapa.get(rotulo) ??
      {
        rotulo,
        chamadas: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        thinkingTokens: 0,
        costMicros: 0,
        semPreco: 0,
      };
    atual.chamadas += 1;
    atual.inputTokens += linha.inputTokens;
    atual.outputTokens += linha.outputTokens;
    atual.cacheWriteTokens += linha.cacheWriteTokens;
    atual.cacheReadTokens += linha.cacheReadTokens;
    atual.thinkingTokens += linha.thinkingTokens;
    atual.costMicros += linha.costMicros;
    if (linha.priceRuleId === null) atual.semPreco += 1;
    mapa.set(rotulo, atual);
  }
  return [...mapa.values()].sort((a, b) => b.costMicros - a.costMicros);
}

/**
 * Micros → "R$ 0,0027". QUATRO casas de propósito: uma mensagem barata do
 * assistente custa menos de um centavo, e duas casas transformariam o mês inteiro
 * em R$ 0,00 — que é exatamente a cegueira que esta SPEC existe para fechar.
 */
function emReais(micros: number): string {
  return microsEmReais(micros).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

const n = (valor: number) => valor.toLocaleString("pt-BR");

function imprimirTabela(titulo: string, somas: Soma[], larguraRotulo: number): void {
  console.log(`\n${titulo}`);
  if (somas.length === 0) {
    console.log("   (nenhuma chamada no período)");
    return;
  }
  console.log(
    `   ${"".padEnd(larguraRotulo)}  ${"chamadas".padStart(9)}  ${"entrada".padStart(12)}  ` +
      `${"saída".padStart(12)}  ${"└─ raciocínio".padStart(14)}  ${"cache".padStart(12)}  ` +
      `${"custo".padStart(14)}`,
  );
  for (const s of somas) {
    console.log(
      `   ${s.rotulo.padEnd(larguraRotulo)}  ${n(s.chamadas).padStart(9)}  ` +
        `${n(s.inputTokens).padStart(12)}  ${n(s.outputTokens).padStart(12)}  ` +
        `${n(s.thinkingTokens).padStart(14)}  ` +
        `${n(s.cacheWriteTokens + s.cacheReadTokens).padStart(12)}  ` +
        `${emReais(s.costMicros).padStart(14)}` +
        (s.semPreco > 0 ? `  ⚠️ ${s.semPreco} sem preço cadastrado` : ""),
    );
  }
}

async function main(): Promise<void> {
  const argumento = process.argv[2];
  if (argumento && !FORMATO_DE_PERIODO.test(argumento)) {
    console.error(`Período inválido: "${argumento}". Use AAAA-MM (ex.: 2026-08).`);
    process.exit(1);
  }
  const period = argumento ?? mesNoFusoDoNegocio(new Date());

  const { linhas, escopo } = await lerPeriodo(period);

  console.log(`\n📊 Consumo de IA MEDIDO — período ${period}${argumento ? "" : " (mês corrente)"}`);
  console.log(`   Papel: ${escopo}`);
  console.log(`   ${linhas.length} chamada(s) em \`AiCallUsage\`.`);

  /* ⚠️ O `└─` da coluna de raciocínio não é enfeite: ele diz que a coluna está
     DENTRO da de saída, não ao lado. Sem essa marca, quem lê a tabela soma
     "saída + raciocínio" e conclui um total que ninguém cobrou (B388). */
  console.log(
    "   ⚠️  `raciocínio` está DENTRO de `saída`, não ao lado — é quanto da saída\n" +
      "      cobrada o modelo gastou pensando. Somar as duas conta duas vezes.\n" +
      "      Linhas anteriores a 2026-08-20 trazem 0 aqui porque a coluna não\n" +
      "      existia: 0 nelas significa \"não medido\", não \"não pensou\".",
  );

  imprimirTabela("Por TIPO DE CHAMADA (`kind`):", somarPor(linhas, (l) => l.kind), 14);
  imprimirTabela(
    "Por MODELO (`provider/model` — versão de modelo tem preço próprio):",
    somarPor(linhas, (l) => `${l.provider}/${l.model}`),
    34,
  );

  const total = linhas.reduce((acc, l) => acc + l.costMicros, 0);
  const semPreco = linhas.filter((l) => l.priceRuleId === null).length;
  console.log(`\n   TOTAL do período: ${emReais(total)} (${n(total)} micros)`);
  if (semPreco > 0) {
    console.log(
      `\n   ⚠️  ${semPreco} chamada(s) com \`priceRuleId\` NULO — não havia preço\n` +
        "      cadastrado no instante em que ocorreram. Os TOKENS estão gravados e o\n" +
        "      custo delas saiu 0, que aqui significa \"não sabíamos o preço\", não\n" +
        "      \"foi de graça\" — as duas coisas somariam igual e significam o oposto.\n" +
        "      Cadastrar o preço agora NÃO reescreve o passado (D110): o carimbo é na\n" +
        "      escrita, e o conserto de um mês já fechado é conta à mão.",
    );
  }
  if (linhas.length === 0) {
    console.log(
      "\n   ℹ️  Zero linhas. Confira o escopo impresso acima antes de concluir que\n" +
        "      não houve gasto — sob RLS, um papel sem contexto de tenant vê zero\n" +
        "      com a base cheia.",
    );
  }
  console.log("");
}

main()
  .catch((erro) => {
    console.error("\n❌ O relatório falhou:", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
