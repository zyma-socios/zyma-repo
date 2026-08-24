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
 *   pnpm --filter @repo/db ai-usage:report 2026-08 --aplicar-em <host>
 *
 * Sem argumento ele usa o mês corrente NO FUSO DO NEGÓCIO e diz qual escolheu —
 * o mesmo recorte que a gravação usa, senão o relatório e a linha discordariam
 * na virada do mês (é literalmente o defeito do B352, na franquia).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ ESTE ARQUIVO É SÓ A CASCA (desde 20/08/2026, B380–B383 e B396)
 *
 * Conexão, RLS e impressão moram aqui; **toda decisão mora em
 * `../src/ai-usage-report`**, que é typechecado e testado
 * (`test/ai-usage-report.test.ts`). A divisão não é gosto: `scripts/` está FORA
 * do `include` do `tsconfig.json` deste pacote, então nada aqui é typechecado —
 * e este arquivo atravessou três gates sem uma linha de teste, acumulando quatro
 * defeitos que eram todos de decisão pura. Lógica nova vai para o núcleo.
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
 * ⚠️ E MESMO ASSIM A VARREDURA NÃO VÊ TUDO — ver `descreverEscopo` no núcleo, que
 * é onde essa fronteira está escrita por extenso (B382).
 *
 * Para conferir PRODUÇÃO: descomente o bloco `#Prod` do `.env`, rode, e
 * **comente de volta na mesma hora** (AGENTS.md).
 */
import { PrismaClient } from "@prisma/client";
import {
  MEDICAO_DE_RACIOCINIO_COMECOU_EM,
  descreverEscopo,
  emReais,
  explicarSemPreco,
  resolverPeriodo,
  somarPor,
  type LinhaLida,
  type Soma,
} from "../src/ai-usage-report";
import { withTenant } from "../src/tenant";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL ausente — rode com --env-file=.env a partir de packages/db.");
  process.exit(1);
}

/**
 * ⛔ FUSÍVEL DE HOST — a `P8`, aberta desde o gate de segurança do sprint 2 e
 * decidida pelo dono em 24/08/2026.
 *
 * ☠️ **O MODO DE FALHA SEM ELE É SILENCIOSO, e é isso que o justifica num script
 * que só LÊ**: o `packages/db/.env` tem o bloco de produção comentado logo
 * abaixo do de dev, e descomentá-lo é um ato de UMA LINHA. Rodado contra a base
 * errada, o script imprime NÚMERO em vez de erro — ninguém percebe, e a conclusão
 * sai sobre a base errada.
 *
 * ⚠️ **Imprimir o host não bastava**, e foi o que o gate do sprint 8 tinha
 * decidido: o host na tela depende de alguém LER a tela. O fusível não depende.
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

const hostConferido = exigirHost(
  DATABASE_URL,
  process.argv.includes("--aplicar-em")
    ? process.argv[process.argv.indexOf("--aplicar-em") + 1]
    : undefined,
);
console.log(`  banco: ${hostConferido}`);

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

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
  /* B396: sem a data não há como separar "não pensou" de "não foi medido". */
  createdAt: true,
} as const;

/**
 * Lê as linhas do período COM A VISIBILIDADE PROVADA — ver o cabeçalho.
 *
 * Devolve `escopo`, que é o que permite ao relatório dizer a verdade sobre um
 * resultado vazio.
 */
async function lerPeriodo(period: string): Promise<{ linhas: LinhaLida[]; escopo: string[] }> {
  const [{ rolbypassrls, usuario }] = await prisma.$queryRaw<
    { rolbypassrls: boolean; usuario: string }[]
  >`SELECT rolbypassrls, current_user AS usuario FROM pg_roles WHERE rolname = current_user`;

  if (rolbypassrls) {
    const linhas = await prisma.aiCallUsage.findMany({ where: { period }, select: COLUNAS });
    return {
      linhas,
      escopo: descreverEscopo({ usuario, bypassrls: true, organizacoesVarridas: 0 }),
    };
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
    escopo: descreverEscopo({ usuario, bypassrls: false, organizacoesVarridas: orgs.length }),
  };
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
    const avisos: string[] = [];
    if (s.semPreco > 0) avisos.push(`⚠️ ${s.semPreco} sem regra de preço`);
    /* B396: o marcador vive na LINHA porque é nela que o zero é lido. */
    if (s.anterioresAMedicaoDeRaciocinio > 0) {
      avisos.push(`⚠️ ${s.anterioresAMedicaoDeRaciocinio} com raciocínio NÃO MEDIDO`);
    }
    console.log(
      `   ${s.rotulo.padEnd(larguraRotulo)}  ${n(s.chamadas).padStart(9)}  ` +
        `${n(s.inputTokens).padStart(12)}  ${n(s.outputTokens).padStart(12)}  ` +
        `${n(s.thinkingTokens).padStart(14)}  ` +
        `${n(s.cacheWriteTokens + s.cacheReadTokens).padStart(12)}  ` +
        `${emReais(s.costMicros).padStart(14)}` +
        (avisos.length > 0 ? `  ${avisos.join("  ")}` : ""),
    );
  }
}

async function main(): Promise<void> {
  const periodo = resolverPeriodo(process.argv[2], new Date());
  if (!periodo.ok) {
    console.error(periodo.erro);
    process.exit(1);
  }
  const { period, origem } = periodo;

  const { linhas, escopo } = await lerPeriodo(period);

  console.log(
    `\n📊 Consumo de IA MEDIDO — período ${period}${origem === "mes-corrente" ? " (mês corrente)" : ""}`,
  );
  for (const [i, linha] of escopo.entries()) {
    console.log(i === 0 ? `   Papel: ${linha}` : `   ${linha}`);
  }
  console.log(`   ${linhas.length} chamada(s) em \`AiCallUsage\` DENTRO deste escopo.`);

  /* ⚠️ O `└─` da coluna de raciocínio não é enfeite: ele diz que a coluna está
     DENTRO da de saída, não ao lado. Sem essa marca, quem lê a tabela soma
     "saída + raciocínio" e conclui um total que ninguém cobrou (B388). */
  console.log(
    "   ⚠️  `raciocínio` está DENTRO de `saída`, não ao lado — é quanto da saída\n" +
      "      cobrada o modelo gastou pensando. Somar as duas conta duas vezes.",
  );

  /* B396: a regra do zero só serve a quem sabe QUANTAS linhas caem de cada lado. */
  const naoMedidas = linhas.filter((l) => l.createdAt < MEDICAO_DE_RACIOCINIO_COMECOU_EM).length;
  if (naoMedidas > 0) {
    console.log(
      `   ⚠️  ${naoMedidas} de ${linhas.length} linha(s) são ANTERIORES a ` +
        `${MEDICAO_DE_RACIOCINIO_COMECOU_EM.toISOString().slice(0, 10)}, quando a coluna\n` +
        "      de raciocínio passou a existir. Nelas o 0 significa NÃO MEDIDO, não\n" +
        "      \"não pensou\" — e as duas causas de zero convivem nesta mesma tabela.\n" +
        "      O agregado de raciocínio abaixo mistura as duas populações; as linhas\n" +
        "      afetadas estão marcadas em cada tabela.",
    );
  } else if (linhas.length > 0) {
    console.log(
      "   ✅ Todas as linhas deste período são posteriores à medição de raciocínio:\n" +
        "      aqui um 0 significa mesmo \"não pensou\".",
    );
  }

  imprimirTabela("Por TIPO DE CHAMADA (`kind`):", somarPor(linhas, (l) => l.kind), 14);
  imprimirTabela(
    "Por MODELO (`provider/model` — versão de modelo tem preço próprio):",
    somarPor(linhas, (l) => `${l.provider}/${l.model}`),
    34,
  );

  const total = linhas.reduce((acc, l) => acc + l.costMicros, 0);
  const semPreco = linhas.filter((l) => l.priceRuleId === null).length;
  console.log(`\n   TOTAL do período NESTE ESCOPO: ${emReais(total)} (${n(total)} micros)`);
  if (semPreco > 0) {
    console.log(`\n   ${explicarSemPreco(semPreco)}`);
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
