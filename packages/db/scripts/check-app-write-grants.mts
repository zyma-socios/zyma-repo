#!/usr/bin/env -S node --import tsx
/**
 * GUARD DOS MUROS DE ESCRITA DA ROLE DE APLICAÇÃO (`zyma_app`).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O GOTCHA QUE ESTE ARQUIVO EXISTE PARA MATAR
 *
 * A migration `20260721000001_app_role_grants` tem um `ALTER DEFAULT PRIVILEGES`
 * que concede SELECT/INSERT/UPDATE/DELETE ao `zyma_app` em TODA tabela criada
 * depois dela. Isso é o que faz tabela de domínio nova nascer funcionando — e é
 * uma armadilha para tabela que o app só deve LER.
 *
 * Já mordeu TRÊS vezes, sempre do mesmo jeito e sempre descoberto por auditoria
 * depois de a tabela já existir:
 *
 *   1. `PlanEntitlement` / `TenantEntitlementOverride` — `20260721184213_entitlements`
 *   2. `PlanPricing`  — achado F1/D9.5, fechado por `20260726120000_plan_pricing_revoke_app_write`
 *   3. `Announcement` — achado do gate `verificar-seguranca:piso` do sprint 2 de
 *      SPEC-ADMIN-OPERACAO, fechado por `20260806010000_announcement_revoke_app_write`
 *   4. `AdminAuditLog` — achado B376, pentest do sprint 6 de SPEC-ADMIN-OPERACAO,
 *      fechado por `20260820120000_admin_audit_log_revoke_app_write`
 *
 * ⚠️ `AiModelPrice` (SPEC-ASSISTENTE-IA sprint 2, D111) é a PRIMEIRA entrada
 * desta lista escrita ANTES de a tabela existir: o REVOKE nasceu junto da
 * migration que a cria, e o par "guard reprova antes / passa depois" foi rodado
 * de propósito para provar o muro em vez de presumi-lo (AC-2.1.3). É o que a
 * lição abaixo pede — a lista é o passo que fecha, e ele não precisa esperar a
 * próxima auditoria.
 *
 * Este script substitui o `check-plan-pricing-grants.mts`, que provava o mesmo
 * para UMA tabela. A lição da terceira ocorrência é que o problema não é a
 * tabela: é a classe. Acrescentar a tabela nova a `TABELAS_SO_LEITURA` é o
 * passo que fecha a quarta.
 *
 * ⚠️ E ELE CONTINUOU MORDENDO. `AiCallUsage` (achado S1 do gate
 * `verificar-seguranca:full` do mesmo sprint 2 da SPEC-ASSISTENTE-IA) foi a
 * SÉTIMA ocorrência — e a primeira em que a tabela ficou de fora da lista **por
 * decisão escrita e errada**, não por esquecimento: a justificativa registrada
 * era "quem isola é a RLS por tenant", que separa tenant A de tenant B e não
 * impede A de reescrever as próprias linhas. Fechada por `20260820130200`.
 *
 * ⚠️⚠️ DEPOIS DELA, A LISTA DEIXOU DE DEPENDER DE MEMÓRIA. O passo que faltava
 * não era mais uma tabela: era um mecanismo. `test/append-only-tem-muro.test.ts`
 * lê o `schema.prisma`, coleta TODO model cujo comentário de doc se declare
 * APPEND-ONLY e exige que ele esteja em `TABELAS_SO_LEITURA` com UPDATE e
 * DELETE proibidos. A promessa escrita no schema passou a ser cobrada pelo CI —
 * a próxima tabela append-only não depende de alguém lembrar deste arquivo.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ONDE A LISTA MORA
 *
 * `TABELAS_SO_LEITURA` foi extraída para `./tabelas-so-leitura.mts` — dado puro,
 * sem efeito colateral — para que o teste acima possa importá-la. Este arquivo
 * FAZ COISAS ao ser carregado (lê `DIRECT_URL`, pode `process.exit`, conecta e
 * roda `main()`), então não é importável. Acrescentar tabela: mexe LÁ.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE COBRA, POR TABELA
 *
 *   · `zyma_app` NÃO pode INSERT/UPDATE/DELETE — quem escreve é o Admin, por
 *     `apps/admin/lib/business-data-access.ts`, com auditoria atômica;
 *   · `zyma_app` PODE SELECT — o app lê todas elas em caminho de request, e um
 *     REVOKE largo demais derrubaria o produto em silêncio.
 *
 * PROVA, não presunção: lê `has_table_privilege` no catálogo real, rodando como
 * OWNER (`DIRECT_URL`). REPORT-ONLY — não muta nada.
 *
 * Uso (a partir de packages/db):
 *   node --env-file=.env --import tsx scripts/check-app-write-grants.mts
 *
 * Tabela ainda não criada é PULADA com aviso, não falha: o script precisa rodar
 * em banco descartável de CI que talvez esteja numa migration anterior.
 */
import { PrismaClient } from "@prisma/client";
import { TABELAS_SO_LEITURA, WRITE_PRIVS } from "./tabelas-so-leitura.mts";

/**
 * ⚠️ `--pular-sem-banco` EXISTE PARA ESTE GUARD PODER MORAR NO `lint`.
 *
 * Ele estava escrito, correto e provado — e não rodava em lugar nenhum. Em
 * 14/08/2026 as dez paredes caíram de uma vez (`db:grants` executado por
 * engano durante a rerodada do gate 12) e **nada acusou**: o único jeito de
 * descobrir foi ler o catálogo à mão. Guard que ninguém chama é documentação.
 *
 * Sem a flag, ausência de `DIRECT_URL` continua ABORTANDO — invocação
 * explícita que não consegue medir precisa falhar alto. COM a flag, ela é
 * "pulei, e digo que pulei": o `lint` roda em máquina sem `.env` e em CI sem
 * segredo, e não pode virar vermelho por isso. O que a flag NUNCA faz é
 * silenciar uma parede aberta — havendo banco, o veredito é o mesmo.
 */
const PULAR_SEM_BANCO = process.argv.includes("--pular-sem-banco");

const DIRECT_URL = process.env.DIRECT_URL;
if (!DIRECT_URL) {
  if (PULAR_SEM_BANCO) {
    console.log(
      "  ⏭️  muros de escrita do zyma_app: PULADO (sem DIRECT_URL).\n" +
        "     Rode `pnpm --filter @repo/db db:check-grants` numa máquina com .env.\n",
    );
    process.exit(0);
  }
  console.error("ABORT: DIRECT_URL ausente — necessário para ler o catálogo como owner.");
  process.exit(1);
}

const ROLE = "zyma_app";


async function main(): Promise<void> {
  const prisma = new PrismaClient({ datasources: { db: { url: DIRECT_URL } } });
  const falhas: string[] = [];

  try {
    console.log(`\nMuros de escrita de \`${ROLE}\` (has_table_privilege, catálogo real)\n`);

    for (const entrada of TABELAS_SO_LEITURA) {
      const { tabela, porque } = entrada;
      const existe = await prisma.$queryRawUnsafe<{ presente: boolean }[]>(
        `SELECT to_regclass($1) IS NOT NULL AS presente`,
        `public."${tabela}"`,
      );
      if (!existe[0]?.presente) {
        console.log(`  ⚠ ${tabela.padEnd(28)} ainda não existe neste banco — pulada.`);
        continue;
      }

      // O nome vai com aspas: identificador é case-sensitive no Postgres, e sem
      // elas `Announcement` resolve como `announcement` e a checagem estoura.
      const alvo = `"${tabela}"`;
      const priv = async (p: string) => {
        const r = await prisma.$queryRawUnsafe<{ granted: boolean }[]>(
          `SELECT has_table_privilege($1, $2, $3) AS granted`,
          ROLE,
          alvo,
          p,
        );
        return r[0]?.granted ?? false;
      };

      // Por padrão, TODA escrita é proibida. A entrada pode estreitar isso
      // quando o app legitimamente grava (ver `SubscriptionEvent`).
      const proibidos = entrada.proibidos ?? WRITE_PRIVS;
      const escrita: string[] = [];
      for (const p of proibidos) if (await priv(p)) escrita.push(p);
      const leitura = await priv("SELECT");

      if (escrita.length > 0) {
        console.error(`  ✗ ${tabela.padEnd(28)} ${ROLE} PODE ${escrita.join(", ")}`);
        falhas.push(
          `${tabela}: ${ROLE} pode ${escrita.join(", ")}. ${porque}\n` +
            `      Feche com uma migration:  REVOKE ${escrita.join(", ")} ON "${tabela}" FROM ${ROLE};`,
        );
        continue;
      }
      // Classe nova (sprint 9): aqui a PRESENÇA de leitura é que reprova.
      if (entrada.semLeitura) {
        if (leitura) {
          console.error(`  ✗ ${tabela.padEnd(28)} ${ROLE} PODE SELECT (não deveria)`);
          falhas.push(
            `${tabela}: ${ROLE} pode SELECT. ${porque}
` +
              `      Feche com uma migration:  REVOKE ALL ON "${tabela}" FROM ${ROLE};`,
          );
          continue;
        }
        console.log(`  ✓ ${tabela.padEnd(28)} sem acesso nenhum`);
        continue;
      }

      if (!leitura) {
        console.error(`  ✗ ${tabela.padEnd(28)} ${ROLE} NÃO pode SELECT`);
        falhas.push(
          `${tabela}: ${ROLE} perdeu o SELECT. O app LÊ esta tabela em caminho de request — ` +
            `um REVOKE largo demais derruba o produto em silêncio.\n` +
            `      Corrija com:  GRANT SELECT ON "${tabela}" TO ${ROLE};`,
        );
        continue;
      }
      console.log(
        `  ✓ ${tabela.padEnd(28)} SELECT, sem ${proibidos.join("/")}`,
      );
    }

    if (falhas.length > 0) {
      console.error("\n  ⛔ MURO DE ESCRITA ABERTO\n");
      for (const f of falhas) console.error(`    · ${f}\n`);
      console.error(
        "  Tabela nova herda escrita do ALTER DEFAULT PRIVILEGES de\n" +
          "  20260721000001_app_role_grants. Se a tabela é só de leitura para o app,\n" +
          "  a migration que a cria (ou a seguinte) precisa revogar — e ela entra na\n" +
          "  lista TABELAS_SO_LEITURA deste script.\n",
      );
      process.exit(1);
    }

    console.log(`\n  OK: nenhuma tabela de leitura está gravável por ${ROLE}.\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("\nABORT (erro não tratado):", err);
  process.exit(1);
});
