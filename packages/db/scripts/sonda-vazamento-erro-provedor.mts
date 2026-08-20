#!/usr/bin/env -S node --import tsx
/**
 * SONDA DO VAZAMENTO DA B373 — quanto já está GRAVADO no banco.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELA EXISTE
 *
 * O **P7** da `SPEC-PRE-PENTEST` (sprint 4) pergunta o que fazer com o
 * `ProntuarioDraft.errorMessage` e o `ImportedRecord.extractionError` já
 * gravados. Consertar os adapters não reescreve nada que já está lá, e a
 * recomendação escrita na SPEC é **medir primeiro, decidir depois** — escolher
 * entre apagar, neutralizar por padrão ou travar só o futuro sem o número é
 * escolher no escuro.
 *
 * Os dois campos recebem `error.message` (`failDraft` no worker do scribe,
 * `markFailed` no de importação), e a mensagem podia trazer 300 caracteres do
 * corpo do erro do provedor — que a API do Google ecoa em 400 de schema.
 *
 * ⚠️ ELA SÓ LÊ. Nenhum INSERT, UPDATE ou DELETE. No molde da
 * `sonda-periodo-franquia.mts`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ ARMADILHA 1 — A MESMA DA SONDA DA FRANQUIA: RLS PRODUZ VAZIO FALSO
 *
 * As tabelas de domínio têm **FORCE ROW LEVEL SECURITY**. A conexão padrão do
 * `.env` é a do `zyma_app`, que é NOBYPASSRLS — e sem `app.current_tenant`
 * setado a policy não casa com nada e o `SELECT` devolve **zero linhas**.
 *
 * Uma sonda ingênua imprimiria "✅ nada gravado, P7 é irrelevante" com a base
 * cheia, e o dono decidiria a remediação a partir de um número inventado.
 * **Falso negativo é pior que erro: ele encerra a investigação.**
 *
 * Por isso o primeiro passo NÃO é ler as tabelas — é perguntar ao `pg_roles` se
 * este papel enxerga algo. Sem `BYPASSRLS`, varre tenant a tenant e DIZ quantos
 * varreu. "Vazio" só se afirma depois de provar que havia como ver.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ ARMADILHA 2 — ESTA SONDA NÃO PODE IMPRIMIR O QUE ENCONTRA
 *
 * O conteúdo que ela procura É o vazamento: ditado clínico e prontuário
 * importado. Imprimir a linha no terminal move PHI para o log da sessão, para o
 * scrollback e para onde mais esse texto for colado — a sonda viraria o mesmo
 * defeito que está medindo, só que com outro nome.
 *
 * Então ela imprime **contagem, comprimento e um sinal de forma** (qual padrão
 * casou), nunca o texto. O único trecho que sai é o PREFIXO ESTÁVEL da mensagem
 * até o primeiro `:` — que é a parte nossa, não a do provedor.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * COMO CLASSIFICA
 *
 * Três baldes, e a ordem importa porque o terceiro é o que não dá para provar:
 *
 *   • LIMPA        — casa uma das mensagens nossas conhecidas, sem cauda.
 *   • VAZAMENTO    — casa a assinatura do corpo de provedor (`HTTP <n>: {`,
 *                    `"error"`, `contents[`, `Invalid JSON payload`...).
 *   • INDETERMINADA — não casa nem uma nem outra. ⚠️ É o balde honesto: prosa
 *                    clínica dentro de um 400 pode não ter NENHUM marcador
 *                    reconhecível, e é exatamente por isso que a opção (b) do
 *                    P7 ("neutralizar só o que casa o padrão") tem furo.
 *
 * Uso: `pnpm --filter @repo/db exec node --import tsx scripts/sonda-vazamento-erro-provedor.mts`
 */
import { PrismaClient } from "@prisma/client";
import { withTenant } from "../src/tenant";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL ausente — rode com o .env do packages/db carregado.");
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

/** Assinaturas de corpo de provedor. Casar UMA já é vazamento. */
const ASSINATURAS_DE_VAZAMENTO: { nome: string; re: RegExp }[] = [
  { nome: "corpo JSON do provedor", re: /HTTP\s+\d{3}\s*:\s*[[{]/i },
  { nome: 'envelope "error"', re: /"error"\s*:/ },
  { nome: "echo de contents[] (Gemini)", re: /contents\[\d+\]/ },
  { nome: "Invalid JSON payload (Gemini)", re: /Invalid JSON payload/i },
  { nome: "candidates/parts (Gemini)", re: /\b(candidates|parts)\[\d+\]/ },
  { nome: "cauda depois do status", re: /HTTP\s+\d{3}\s*:\s*\S/i },
];

/**
 * Mensagens NOSSAS conhecidas. Lista deliberadamente curta e literal: inflar
 * isso com regex frouxa transformaria INDETERMINADA em LIMPA por otimismo, que
 * é a direção perigosa.
 */
const MENSAGENS_NOSSAS = [
  "Falha no processamento.",
  "Falha ao extrair o prontuário.",
  "Falha ao estruturar a transcrição.",
  "franquia_ia_esgotada",
];

type Balde = "LIMPA" | "VAZAMENTO" | "INDETERMINADA";

interface Achado {
  tabela: string;
  balde: Balde;
  /** Só o prefixo estável até o primeiro `:` — a parte NOSSA da mensagem. */
  prefixo: string;
  comprimento: number;
  assinatura: string | null;
}

function classificar(tabela: string, texto: string): Achado {
  const assinatura = ASSINATURAS_DE_VAZAMENTO.find((a) => a.re.test(texto)) ?? null;
  const nossa = MENSAGENS_NOSSAS.some((m) => texto.trim() === m || texto.includes(m));

  const balde: Balde = assinatura ? "VAZAMENTO" : nossa ? "LIMPA" : "INDETERMINADA";

  // O prefixo até o primeiro `:` é a parte que NÓS escrevemos ("Gemini HTTP
  // 400"). Depois dele começa o corpo do provedor — e esse não sai daqui.
  const corte = texto.indexOf(":");
  const prefixo = (corte > 0 ? texto.slice(0, corte) : texto).slice(0, 60);

  return {
    tabela,
    balde,
    prefixo,
    comprimento: texto.length,
    assinatura: assinatura?.nome ?? null,
  };
}

async function lerTudo(): Promise<{ achados: Achado[]; escopo: string }> {
  const [{ rolbypassrls, usuario }] = await prisma.$queryRaw<
    { rolbypassrls: boolean; usuario: string }[]
  >`SELECT rolbypassrls, current_user AS usuario FROM pg_roles WHERE rolname = current_user`;

  const achados: Achado[] = [];

  if (rolbypassrls) {
    const [rascunhos, importados] = await Promise.all([
      prisma.prontuarioDraft.findMany({
        where: { errorMessage: { not: null } },
        select: { errorMessage: true },
      }),
      prisma.importedRecord.findMany({
        where: { extractionError: { not: null } },
        select: { extractionError: true },
      }),
    ]);
    for (const r of rascunhos) achados.push(classificar("ProntuarioDraft.errorMessage", r.errorMessage!));
    for (const i of importados) {
      achados.push(classificar("ImportedRecord.extractionError", i.extractionError!));
    }
    return { achados, escopo: `${usuario} (BYPASSRLS — base inteira)` };
  }

  /*
   * Papel restrito: a RLS esconde tudo sem contexto. `organization` é da camada
   * de auth e fica FORA do RLS de domínio, então a lista de clínicas é legível.
   */
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  for (const org of orgs) {
    const [rascunhos, importados] = await withTenant(org.id, async (tx) => [
      await tx.prontuarioDraft.findMany({
        where: { errorMessage: { not: null } },
        select: { errorMessage: true },
      }),
      await tx.importedRecord.findMany({
        where: { extractionError: { not: null } },
        select: { extractionError: true },
      }),
    ]);
    for (const r of rascunhos) achados.push(classificar("ProntuarioDraft.errorMessage", r.errorMessage!));
    for (const i of importados) {
      achados.push(classificar("ImportedRecord.extractionError", i.extractionError!));
    }
  }
  return {
    achados,
    escopo: `${usuario} (sob RLS — varridos ${orgs.length} tenant(s), um a um)`,
  };
}

async function main(): Promise<void> {
  const { achados, escopo } = await lerTudo();

  console.log("\nSONDA DO VAZAMENTO DA B373 — o que já está gravado");
  console.log("═".repeat(66));
  console.log(`Escopo de leitura: ${escopo}`);

  // Quantas linhas existem NO TOTAL, para o zero ter significado.
  const totais = await (async () => {
    const [{ rolbypassrls }] = await prisma.$queryRaw<
      { rolbypassrls: boolean }[]
    >`SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    if (!rolbypassrls) return null;
    const [d, i, o] = await Promise.all([
      prisma.prontuarioDraft.count(),
      prisma.importedRecord.count(),
      prisma.organization.count(),
    ]);
    return { rascunhos: d, importados: i, clinicas: o };
  })();

  if (totais) {
    console.log(
      `Universo: ${totais.clinicas} clínica(s) · ${totais.rascunhos} rascunho(s) · ${totais.importados} registro(s) importado(s)`,
    );
    if (totais.rascunhos === 0 && totais.importados === 0) {
      console.log(
        "\n⚠️  As DUAS tabelas estão vazias. O zero abaixo é 'nada gravado',\n" +
          "    não 'nada visível' — o universo foi contado com o mesmo papel.",
      );
    }
  } else {
    console.log(
      "⚠️  Papel sem BYPASSRLS: o universo não foi contado. Um zero abaixo\n" +
        "    significa 'nada visível tenant a tenant', que é mais fraco.",
    );
  }

  console.log("─".repeat(66));

  if (achados.length === 0) {
    console.log("Nenhum campo de erro preenchido. Nada a remediar (P7 opção c, por vacuidade).");
  } else {
    const porBalde = { LIMPA: 0, VAZAMENTO: 0, INDETERMINADA: 0 };
    for (const a of achados) porBalde[a.balde] += 1;

    console.log(`${achados.length} campo(s) de erro preenchido(s):`);
    console.log(`  🟢 LIMPA         ${porBalde.LIMPA}  (mensagem nossa, sem cauda)`);
    console.log(`  🔴 VAZAMENTO     ${porBalde.VAZAMENTO}  (assinatura de corpo de provedor)`);
    console.log(`  🟡 INDETERMINADA ${porBalde.INDETERMINADA}  (nenhum marcador — o balde honesto)`);
    console.log("\nDetalhe (prefixo NOSSO até o primeiro ':', jamais o corpo):");
    for (const a of achados) {
      const marca = a.balde === "VAZAMENTO" ? "🔴" : a.balde === "LIMPA" ? "🟢" : "🟡";
      console.log(
        `  ${marca} ${a.tabela.padEnd(34)} ${String(a.comprimento).padStart(5)} chars  ${a.prefixo}${a.assinatura ? `  [${a.assinatura}]` : ""}`,
      );
    }
    if (porBalde.INDETERMINADA > 0) {
      console.log(
        "\n⚠️  INDETERMINADA > 0 é o argumento CONTRA a opção (b) do P7:\n" +
          "    'neutralizar só o que casa o padrão' deixaria essas linhas de fora,\n" +
          "    e prosa clínica pode não ter nenhum marcador reconhecível.",
      );
    }
  }

  console.log("═".repeat(66));
  console.log("Esta sonda NÃO escreveu nada. Decisão do P7 continua sendo do dono.\n");
}

main()
  .catch((e) => {
    console.error("sonda falhou:", e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
