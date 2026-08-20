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
 * Este script substitui o `check-plan-pricing-grants.mts`, que provava o mesmo
 * para UMA tabela. A lição da terceira ocorrência é que o problema não é a
 * tabela: é a classe. Acrescentar a tabela nova a `TABELAS_SO_LEITURA` abaixo é
 * o passo que fecha a quarta.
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

/**
 * As tabelas que o app LÊ e NÃO escreve. Cada uma com o motivo — muro sem motivo
 * é muro que alguém derruba na próxima migration achando que foi engano.
 */
const TABELAS_SO_LEITURA: {
  tabela: string;
  porque: string;
  /**
   * Quais escritas são PROIBIDAS. Ausente = todas (o caso comum). Presente =
   * o app grava alguma coisa aqui legitimamente, e só o resto está fechado.
   */
  proibidos?: readonly ("INSERT" | "UPDATE" | "DELETE")[];
  /**
   * `true` = o app não deve NEM LER. Classe nova, criada no sprint 9.
   *
   * As outras entradas desta lista mantêm SELECT porque o produto depende dele —
   * e o guard REPROVA se ele sumir, para um REVOKE largo demais não derrubar o
   * app em silêncio. Aqui é o contrário: leitura nenhuma é o estado correto, e é
   * a PRESENÇA dela que precisa reprovar.
   */
  semLeitura?: true;
}[] = [
  {
    tabela: "PlanEntitlement",
    porque: "Catálogo de capacidade por plano. Escrita é ato comercial do Admin (D6).",
  },
  {
    tabela: "TenantEntitlementOverride",
    porque: "Exceção negociada por cliente. Escrita é ato comercial do Admin (D6).",
  },
  {
    tabela: "PlanPricing",
    porque:
      "Fronteira de COBRANÇA desde D9.2 — o web resolve a base de preço por aqui. Escrita indevida = preço errado cobrado.",
  },
  {
    tabela: "Announcement",
    porque:
      "O corpo é renderizado no app de TODA a base (D56). Escrita pelo runtime publicaria para todo mundo sem passar pelo Zod, pela action nem pelo AdminAuditLog — e a trilha é a mitigação declarada do DIV1.",
  },
  {
    tabela: "support_reply_recipient",
    porque:
      "A QUARTA ocorrência, e a primeira que não é tabela: é VIEW, e o ALTER DEFAULT PRIVILEGES alcança view igual. Esta é AUTO-ATUALIZÁVEL pelo Postgres (um FROM, sem agregação), então escrita aqui reescreveria `user.email` — a coluna de LOGIN — por uma porta que não passa por auth, validação nem auditoria. Leitura o app PRECISA: ele chama a mesma recordAdminSupportReply do painel.",
  },
  {
    tabela: "TenantSuspension",
    porque:
      "A QUINTA, e a mais irônica: a RLS isola por tenant, mas a linha de suspensão É do tenant — então RLS não salva. Com escrita, o runtime da clínica SUSPENSA poderia apagar a própria suspensão e voltar a usar o app. Quem impede é a ausência de INSERT/UPDATE/DELETE, não a policy. Leitura o app PRECISA: é ela que alimenta o gate de suspensão (D66) e a exceção do export (D65).",
  },
  {
    tabela: "AdminAuditLog",
    semLeitura: true,
    porque:
      "Trilha de auditoria do que um ADMIN fez (invariante 8 do AGENTS.md: fail-closed, sem recordAdminAudit não há dado). Sem tenantId, sem RLS — o GRANT é o único freio. O runtime da clínica (zyma_app) não lê nem escreve aqui: quem grava e lê é só o painel (owner em dev, zyma_admin em produção, allowlist própria em grant-admin-write.sql). Achado B376, pentest do sprint 6 de SPEC-ADMIN-OPERACAO.",
  },
  {
    tabela: "CompanyCashBalance",
    semLeitura: true,
    porque:
      "Saldo em caixa da Zyma (Sprint 13). Mesma classe do CompanyLedgerEntry: quanto a empresa tem no banco não é assunto do runtime da clínica. A NONA vez que o ALTER DEFAULT PRIVILEGES morde, e a quarta em que nem SELECT pode ficar.",
  },
  {
    tabela: "CompanyCostRule",
    semLeitura: true,
    porque:
      "Custos variáveis da Zyma (Sprint 12). Mesma classe do CompanyLedgerEntry: quanto a empresa paga por consulta não é assunto do runtime da clínica. A OITAVA vez que o ALTER DEFAULT PRIVILEGES morde, e a terceira em que nem SELECT pode ficar.",
  },
  {
    tabela: "CompanyCostTier",
    semLeitura: true,
    porque:
      "As faixas de volume da regra de custo. Sem a regra elas não dizem nada, mas o preço unitário sozinho já é margem exposta — e o app nunca precisou de nenhum dos dois.",
  },
  {
    tabela: "CompanyLedgerEntry",
    semLeitura: true,
    porque:
      "Financeiro DA ZYMA (Sprint 9). A SÉTIMA vez que o ALTER DEFAULT PRIVILEGES morde — e a primeira em que nem SELECT pode ficar. O runtime da clínica não tem nada que ver com a contabilidade da empresa: uma falha de autorização no apps/web que hoje vazaria dado de outra clínica passaria a poder vazar margem, custo e repasse entre sócios. Porta que nunca precisou existir.",
  },
  {
    tabela: "PartnerPayout",
    semLeitura: true,
    porque:
      "Repasse entre sócios. Mesmo raciocínio do CompanyLedgerEntry, e aqui o dado é ainda mais claramente de fora do produto.",
  },
  {
    tabela: "SubscriptionEvent",
    // A SEXTA, e a primeira que NÃO é só-leitura: o webhook do `apps/web` grava
    // aqui, então INSERT é legítimo e barrá-lo quebraria o produto.
    //
    // O que precisa ficar fechado é o par UPDATE/DELETE, e por isso esta entrada
    // existe: sem ela, a tabela não seria verificada por nada, e a promessa de
    // append-only viveria só no texto da migration.
    //
    // Evento que se edita depois não responde "o que aconteceu com esta
    // clínica", que é a única razão de a tabela existir — e ela vai ser lida
    // numa denúncia, onde "o registro pode ter sido alterado" derruba o valor
    // dele inteiro.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "Registro append-only do que a assinatura fez (Sprint 10). O webhook INSERE — isso é esperado. UPDATE/DELETE não: evento que muda de opinião depois não serve para responder o que aconteceu com a clínica, que é a única razão de a tabela existir.",
  },
  {
    tabela: "TenantCharge",
    // A DÉCIMA, e a segunda da forma "INSERT sim, o resto não": o webhook do
    // `apps/web` grava cada movimentação do cartão, então barrar INSERT quebraria
    // o produto.
    //
    // UPDATE é o privilégio perigoso AQUI, e não por simetria com a tabela de
    // cima. Uma tentativa que falhou continua tendo falhado depois de a fatura
    // ser paga — é esse par que explica ao cliente os dois lançamentos no cartão.
    // Com UPDATE, o runtime da própria clínica poderia reescrever `kind` e virar
    // uma FALHA em SUCESSO (ou o contrário), que é mexer no registro de uma
    // disputa de dinheiro pelo lado de quem está na disputa.
    proibidos: ["UPDATE", "DELETE"],
    porque:
      "Histórico de cobrança por cliente, append-only (Sprint 14). O webhook INSERE — esperado. UPDATE/DELETE não: é o registro que o painel lê numa denúncia de cobrança duplicada, e ele vale por não poder ser reescrito por quem está sendo questionado.",
  },
];

const WRITE_PRIVS = ["INSERT", "UPDATE", "DELETE"] as const;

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
