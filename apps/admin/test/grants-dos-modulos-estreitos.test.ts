import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseGrantLine } from "../scripts/grant-line.mjs";

/**
 * ✅ TRAVA — O PONTO CEGO DO GUARD DE GRANTS: OS MÓDULOS ESTREITOS DE `@repo/db`.
 * Achado do gate `verificar-seguranca:full` do sprint 14 (15/08/2026).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O BURACO, E POR QUE ELE É ESTRUTURAL E NÃO UM ESQUECIMENTO
 *
 * `check-grants-vs-code.mjs` cruza `grant-admin-write.sql` com o que o painel
 * escreve — e ele varre `apps/admin` procurando `prisma.<model>`.
 *
 * Mas o painel **não pode rodar SQL cru** (o próprio guard reprova o lint), e
 * por isso três capacidades foram movidas para módulos ESTREITOS em
 * `packages/db`: `recordAdminSupportReply`, `resolveTenantAdminEmails` e, no
 * sprint 14, `chargeRegistryStart`. Cada uma delas toca uma tabela que o guard
 * **não enxerga** — ela não aparece como `prisma.<model>` em `apps/admin`.
 *
 * O custo estava registrado em prosa desde o sprint 3 ("a capacidade SUMIU do
 * allowlist que alguém audita"). O sprint 14 mostrou o preço: `chargeRegistryStart`
 * lê `_prisma_migrations`, que **não estava** no `grant-admin-write.sql`. Em dev
 * o painel roda como `neondb_owner` — DONO da tabela — e funcionava; em produção
 * ele roda como `zyma_admin`, e falharia com `permission denied`. O acceptance
 * criterion 12 do sprint (a tela DIZ desde quando registra) nunca seria
 * satisfeito em produção, e nada ficaria vermelho.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE UM TESTE QUE LÊ ARQUIVO NÃO É "TRAVA TEXTUAL" AQUI (B321)
 *
 * A lição do B321 é que `expect(ler("arquivo")).toContain("string")` é fraco
 * QUANDO o comportamento mora em outro lugar — a string fica e o evento nunca é
 * gravado.
 *
 * Aqui o artefato **é** o texto: `grant-admin-write.sql` não é executado por
 * nenhum teste porque o papel `zyma_admin` **não existe em dev** (medido: 0
 * linhas em `pg_roles`). Não há catálogo a consultar. O arquivo é a única fonte
 * de verdade dos privilégios de produção, e conferi-lo é a prova mais forte
 * disponível — não um substituto barato de uma prova melhor.
 */

const raiz = [process.cwd(), `${process.cwd()}/../..`]
  .map((b) => b.replace(/\\/g, "/").replace(/\/$/, ""))
  .find((b) => existsSync(`${b}/packages/db/prisma/sql/grant-admin-write.sql`))!;

const ler = (rel: string) => readFileSync(`${raiz}/${rel}`, "utf8");

/** Os alvos com SELECT concedido ao `zyma_admin`, lidos do arquivo de grants. */
function alvosComSelect(): Set<string> {
  const linhas = ler("packages/db/prisma/sql/grant-admin-write.sql").split("\n");
  const alvos = new Set<string>();
  for (const linha of linhas) {
    const g = parseGrantLine(linha);
    if (g && g.privilegios.includes("SELECT")) alvos.add(g.alvo);
  }
  return alvos;
}

/**
 * As tabelas que os módulos estreitos de `@repo/db` tocam em nome do painel, e
 * o arquivo onde a leitura vive.
 *
 * ⚠️ LISTA MANUAL, E ISSO É DELIBERADO. Derivá-la por regex sobre `packages/db`
 * traria também o que o `apps/web` lê — que roda como `zyma_app` e tem outro
 * allowlist. Quem acrescentar um módulo estreito novo acrescenta a linha aqui;
 * é o mesmo contrato do `MODELOS_PERMITIDOS` do `check-admin-access.mjs`.
 */
const TABELAS_DOS_MODULOS_ESTREITOS: { tabela: string; modulo: string; porque: string }[] = [
  {
    tabela: "support_reply_recipient",
    modulo: "packages/db/src/tenant-notice.ts",
    porque:
      "a view que substituiu o GRANT SELECT em `user` (D59) — o painel resolve por ela quem avisar na clínica",
  },
  {
    tabela: "_prisma_migrations",
    modulo: "packages/db/src/charge-registry-start.ts",
    porque:
      "responde DESDE QUANDO esta base registra cobrança (Sprint 14, critério 12). Achado do gate de segurança: faltava o grant, e em dev o painel é dono da tabela — o defeito só apareceria em produção",
  },
];

describe("as tabelas dos módulos estreitos estão no grant do zyma_admin", () => {
  for (const { tabela, modulo, porque } of TABELAS_DOS_MODULOS_ESTREITOS) {
    it(`\`${tabela}\` (${modulo}) tem SELECT concedido`, () => {
      expect(alvosComSelect(), porque).toContain(tabela);
    });
  }

  /**
   * O outro lado: a lista acima só vale enquanto o módulo existir. Um módulo
   * removido deixaria um GRANT órfão em produção — privilégio concedido e não
   * exercido, que é exatamente o que o `check-grants-vs-code.mjs` já avisa.
   */
  it("cada módulo estreito da lista ainda existe e ainda toca a tabela declarada", () => {
    for (const { tabela, modulo } of TABELAS_DOS_MODULOS_ESTREITOS) {
      const fonte = ler(modulo);
      expect(fonte, `${modulo} não menciona mais ${tabela}`).toContain(tabela);
    }
  });

  /**
   * ⚠️ E a trava que impede a próxima ocorrência: `charge-registry-start.ts` é o
   * ÚNICO lugar que pode ler `_prisma_migrations` em nome do painel. Se a
   * leitura for copiada para dentro de `apps/admin`, o `check-admin-access.mjs`
   * reprova por SQL cru; se aparecer num segundo módulo de `packages/db`, esta
   * lista deixa de descrever a superfície e ninguém percebe.
   */
  it("`_prisma_migrations` é lido de UM lugar só em `packages/db/src`", () => {
    const fontes = ["charge-registry-start.ts", "tenant-notice.ts", "support-reply.ts", "index.ts"];
    /*
     * ⚠️ O padrão procura a LEITURA (`FROM _prisma_migrations`), não a menção.
     * A primeira versão procurava o nome solto e reprovou por causa do docblock
     * do `index.ts`, que explica por que o módulo existe — teste vermelho por
     * causa de um comentário correto é ruído, e ruído é como um vermelho de
     * verdade passa despercebido.
     */
    const quemLe = fontes.filter((f) =>
      /from\s+_prisma_migrations/i.test(ler(`packages/db/src/${f}`)),
    );

    expect(quemLe).toEqual(["charge-registry-start.ts"]);
  });
});
