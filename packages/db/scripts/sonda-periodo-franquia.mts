#!/usr/bin/env -S node --import tsx
/**
 * SONDA DO PERÍODO DA FRANQUIA — quanto do B352 já está gravado no banco.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELA EXISTE
 *
 * O `gaps_conhecidos` da `SPEC-PRE-PENTEST` manda, com todas as letras: *"se já
 * houver `UsageCounter` gravado com período errado, ele precisa ser conferido
 * ANTES de a regra mudar"*. O conserto do B352 (`usagePeriod` passando a
 * recortar o mês em São Paulo) muda o que será escrito daqui para a frente —
 * ele **não** reescreve nada que já está lá.
 *
 * ⚠️ ELA SÓ LÊ. Nenhum INSERT, UPDATE ou DELETE. É o oposto da
 * `sonda-rls-tenant-charge.mts`, que escreve de propósito e explica por quê.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ A ARMADILHA QUE ESTA SONDA QUASE CAIU, E POR QUE ELA CONFERE A VISIBILIDADE
 *
 * `AiUsageEvent` e `UsageCounter` têm **FORCE ROW LEVEL SECURITY**. A conexão
 * padrão do `.env` é a do `zyma_app`, que é NOBYPASSRLS — e sem
 * `app.current_tenant` setado a policy não casa com nada e o `SELECT` devolve
 * **zero linhas**. Uma sonda ingênua imprimiria "✅ tabela vazia, nada a
 * reparar" com a base cheia. Falso negativo é pior que erro: ele encerra a
 * investigação.
 *
 * Por isso o primeiro passo daqui NÃO é ler as tabelas — é descobrir se este
 * papel enxerga alguma coisa. Sem `BYPASSRLS`, a sonda varre **tenant a
 * tenant**, setando o contexto em cada um, e diz quantos varreu. "Vazio" só é
 * afirmado depois de provar que havia como ver.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * COMO DÁ PARA DETECTAR, E POR QUE SÓ POR UM LADO
 *
 * As duas tabelas que `usagePeriod` alimenta NÃO são simétricas:
 *
 *   • `AiUsageEvent` tem `createdAt` — o INSTANTE real do consumo. Dá para
 *     recalcular o período correto a partir dele e comparar com o que foi
 *     gravado. É a fonte da verdade;
 *   • `UsageCounter` **não tem `createdAt`** (nem `updatedAt`): é um agregado
 *     `(tenantId, kind, period) → count`. Olhando só para ele é IMPOSSÍVEL
 *     saber se um `period` foi derivado certo — não há instante a conferir.
 *
 * Consequência prática, e é ela que o dono precisa saber: **o estrago se mede
 * pelo `AiUsageEvent`, e é por ele que um eventual reparo do `UsageCounter`
 * teria de ser recalculado.** Não existe atalho pelo agregado.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A JANELA DO DEFEITO É ESTREITA, E ISSO É BOA NOTÍCIA
 *
 * `usagePeriod` errava só quando o mês em UTC já tinha virado e o de São Paulo
 * não — ou seja, entre 21:00 e 23:59:59 (horário de Brasília) do ÚLTIMO dia de
 * cada mês. Três horas por mês. Fora dessa faixa, o valor gravado está certo,
 * mesmo tendo saído do código defeituoso.
 *
 * Uso (a partir de packages/db):
 *   node --env-file=.env --import tsx scripts/sonda-periodo-franquia.mts
 *
 * Para conferir PRODUÇÃO: descomente o bloco `#Prod` do `.env`, rode, e
 * **comente de volta na mesma hora** (AGENTS.md).
 */
import { PrismaClient } from "@prisma/client";
import { withTenant } from "../src/tenant";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL ausente — rode com --env-file=.env a partir de packages/db.");
  process.exit(1);
}

/** O mesmo recorte que `mesNoFusoDoNegocio` faz, sem importar do contracts. */
const MES_EM_SAO_PAULO = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
});

function periodoCorreto(instante: Date): string {
  // en-CA devolve "2026-08-31"; o mês é o prefixo até o segundo hífen.
  return MES_EM_SAO_PAULO.format(instante).slice(0, 7);
}

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

interface EventoLido {
  id: string;
  tenantId: string;
  kind: string;
  period: string;
  createdAt: Date;
}

interface ContadorLido {
  tenantId: string;
  kind: string;
  period: string;
  count: number;
}

const COLUNAS_EVENTO = {
  id: true,
  tenantId: true,
  kind: true,
  period: true,
  createdAt: true,
} as const;

const COLUNAS_CONTADOR = {
  tenantId: true,
  kind: true,
  period: true,
  count: true,
} as const;

/**
 * Lê AS DUAS tabelas COM A VISIBILIDADE PROVADA — ver o cabeçalho.
 *
 * As duas juntas de propósito: elas têm a MESMA RLS e o mesmo modo de falhar em
 * silêncio. Ler uma sob a guarda e a outra sem seria deixar metade da sonda
 * mentindo — e seria a metade que o relatório imprime por último, onde ninguém
 * olha duas vezes.
 *
 * Devolve `escopo`, que é o que permite ao relatório dizer a verdade sobre um
 * resultado vazio.
 */
async function lerTudo(): Promise<{
  eventos: EventoLido[];
  contadores: ContadorLido[];
  escopo: string;
}> {
  const [{ rolbypassrls, usuario }] = await prisma.$queryRaw<
    { rolbypassrls: boolean; usuario: string }[]
  >`SELECT rolbypassrls, current_user AS usuario FROM pg_roles WHERE rolname = current_user`;

  if (rolbypassrls) {
    // Papel privilegiado (owner em dev, `zyma_admin` em produção): vê a base
    // inteira de uma vez, e um resultado vazio significa vazio mesmo.
    const [eventos, contadores] = await Promise.all([
      prisma.aiUsageEvent.findMany({
        select: COLUNAS_EVENTO,
        orderBy: { createdAt: "asc" },
      }),
      prisma.usageCounter.findMany({
        select: COLUNAS_CONTADOR,
        orderBy: [{ period: "asc" }, { kind: "asc" }],
      }),
    ]);
    return { eventos, contadores, escopo: `${usuario} (BYPASSRLS — base inteira)` };
  }

  /*
   * Papel restrito: a RLS esconde tudo sem contexto. Varre tenant a tenant.
   * `organization` é da camada de auth e fica FORA do RLS de domínio, então a
   * lista de clínicas é legível daqui.
   */
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  const eventos: EventoLido[] = [];
  const contadores: ContadorLido[] = [];
  for (const org of orgs) {
    const [doTenant, contadoresDoTenant] = await withTenant(org.id, async (tx) => [
      await tx.aiUsageEvent.findMany({ select: COLUNAS_EVENTO }),
      await tx.usageCounter.findMany({ select: COLUNAS_CONTADOR }),
    ]);
    eventos.push(...doTenant);
    contadores.push(...contadoresDoTenant);
  }
  eventos.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  contadores.sort((a, b) => a.period.localeCompare(b.period) || a.kind.localeCompare(b.kind));
  return {
    eventos,
    contadores,
    escopo: `${usuario} (sob RLS — varridos ${orgs.length} tenant(s), um a um)`,
  };
}

async function main(): Promise<void> {
  const host = new URL(DATABASE_URL!.replace(/^postgres/, "http")).hostname;
  console.log(`\n🔎 Sonda do período da franquia (B352) — banco: ${host}`);

  const { eventos, contadores, escopo } = await lerTudo();
  console.log(`   visibilidade: ${escopo}\n`);

  if (eventos.length === 0) {
    console.log("✅ `AiUsageEvent` está VAZIA — não há consumo gravado nesta base.");
    console.log("   Nada a conferir, nada a reparar. O conserto do B352 vale");
    console.log("   integralmente daqui para a frente.\n");
  } else {
    const divergentes = eventos.filter((e) => e.period !== periodoCorreto(e.createdAt));
    console.log(`   ${eventos.length} evento(s) de consumo gravado(s).`);
    if (divergentes.length === 0) {
      console.log("✅ Nenhum com período divergente — todos caíram fora da janela");
      console.log("   das 21h–24h do último dia do mês.\n");
    } else {
      console.log(`\n🔴 ${divergentes.length} evento(s) com o período ERRADO:\n`);
      for (const e of divergentes) {
        console.log(
          `   ${e.id}  tenant=${e.tenantId}  kind=${e.kind}\n` +
            `      gravado: ${e.period}   correto: ${periodoCorreto(e.createdAt)}   ` +
            `(createdAt ${e.createdAt.toISOString()})`,
        );
      }
      console.log(
        "\n   ⚠️ Cada linha acima debitou a franquia do mês ERRADO. O reparo do\n" +
          "   `UsageCounter` correspondente tem de ser recalculado a partir destes\n" +
          "   eventos — o agregado não tem instante para conferir sozinho.\n",
      );
    }
  }

  /*
   * O agregado entra no relatório mesmo sem dar para auditá-lo: é ele que a
   * franquia lê, e o dono precisa ver o tamanho do que existe antes de decidir
   * se vale reparar.
   */
  console.log(`   ${contadores.length} linha(s) em \`UsageCounter\` (o agregado que a franquia lê):`);
  for (const c of contadores) {
    console.log(`      ${c.period}  ${c.kind.padEnd(12)} tenant=${c.tenantId}  count=${c.count}`);
  }
  if (contadores.length === 0) {
    console.log("      (vazio)");
  }
  console.log(
    "\n   ℹ️  `UsageCounter` NÃO tem `createdAt`: não dá para auditar o período\n" +
      "      dele isoladamente. A auditoria é pelo `AiUsageEvent`, acima.\n",
  );
}

main()
  .catch((erro) => {
    console.error("\n❌ A sonda falhou:", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
