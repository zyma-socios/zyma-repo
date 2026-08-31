/**
 * ☠️ A PROMESSA DE APPEND-ONLY ESCRITA NO SCHEMA TEM DE TER PAREDE DE BANCO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE — e por que ele NÃO é sobre `AiCallUsage`
 *
 * `AiCallUsage` foi a **sétima** vez que uma tabela nasceu gravável pelo
 * `zyma_app` neste repositório. Antes dela: `PlanEntitlement`/
 * `TenantEntitlementOverride`, `PlanPricing`, `Announcement`,
 * `support_reply_recipient`, `TenantSuspension`, `SubscriptionEvent`,
 * `CompanyLedgerEntry`/`PartnerPayout`, `CompanyCostRule`/`CompanyCostTier`,
 * `CompanyCashBalance`, `TenantCharge`, `AdminAuditLog` — cada uma descoberta
 * por auditoria, depois de a tabela já existir.
 *
 * O guard `check-app-write-grants.mts` já existia, já funcionava e já estava
 * certo. **O que falha não é o guard: é alguém lembrar de acrescentar a tabela
 * a ele.** Consertar `AiCallUsage` e parar ali seria consertar o caso e deixar
 * a classe de pé para a oitava vez.
 *
 * Então este teste inverte o sentido da cobrança. Em vez de partir da lista e
 * conferir o banco (é o que o outro guard faz), ele parte do **`schema.prisma`**
 * — que é onde a promessa de append-only está ESCRITA, em português, pela
 * pessoa que criou a tabela — e cobra que cada promessa dessas tenha uma
 * entrada correspondente em `TABELAS_SO_LEITURA` com UPDATE e DELETE proibidos.
 *
 * Escrever "APPEND-ONLY" no comentário do model passa a ser um ATO com
 * consequência mecânica. Não dá mais para prometer imutabilidade e entregar
 * convenção.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A HEURÍSTICA, E OS FUROS DELA (o AGENTS.md exige de toda trava por varredura)
 *
 * O marcador aparece de formas diferentes no schema — `⚠️ APPEND-ONLY,`,
 * `APPEND-ONLY:`, e prosa minúscula `a trilha é append-only.` — então a
 * detecção é **case-insensitive e tolerante à pontuação** entre as duas
 * palavras (`/append[\s\-_]*only/i`).
 *
 * O escopo é estreito de propósito: só conta comentário `///` **na coluna 0**
 * (sem indentação) que forma um bloco contíguo imediatamente antes de um
 * `model X {`. Isso exclui, corretamente:
 *
 *   · `///` de CAMPO (indentado) — ex.: `TenantChargeKind.ESTORNO` e
 *     `AiCallUsage.priceRuleId` mencionam append-only para explicar OUTRA
 *     coisa, e não são declarações sobre a tabela em que estão;
 *   · `///` de `enum` — ex.: `TenantSuspensionReason` cita o append-only da
 *     `AdminAuditLog`; enum não é tabela e não tem GRANT;
 *   · bloco separado do `model` por linha em branco — não é doc do model.
 *
 * ☠️ ONDE ELA ERRA, DECLARADO:
 *
 *  1. **Erra para o lado BARULHENTO, de propósito.** Um model cujo comentário
 *     apenas MENCIONA append-only de outra tabela ("diferente da `AdminAuditLog`,
 *     esta tabela não é append-only imutável…") seria capturado, e o conserto é
 *     humano: reescrever o comentário ou entrar na lista. Falso positivo custa
 *     uma conversa; falso negativo custa a oitava ocorrência descoberta por
 *     pentest. A troca é deliberada.
 *  2. **Cobre a DECLARAÇÃO, não o catálogo.** Quem lê `has_table_privilege` no
 *     banco real é `check-app-write-grants.mts`. Este teste garante que a tabela
 *     está sendo COBRADA; aquele garante que a parede está DE PÉ. Os dois juntos
 *     fecham; nenhum sozinho.
 *  3. **Não entende `///` sobre `view`**, porque o Prisma não declara as views
 *     usadas aqui (`support_reply_recipient` mora só em SQL). View append-only
 *     nova continuaria dependendo de memória.
 *  4. **Depende do texto do comentário.** Apagar a palavra "append-only" do
 *     schema desarma a cobrança daquela tabela — por isso o caso anti-vácuo
 *     abaixo trava o PISO de quantas tabelas a varredura tem de achar.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// ⚠️ O especificador é `.mjs` e o arquivo no disco é `.mts` — é assim que o TS
// resolve ESM (`allowImportingTsExtensions` está desligado neste tsconfig, e
// escrever `.mts` aqui quebra o `check-types` com TS5097).
import { TABELAS_SO_LEITURA, WRITE_PRIVS } from "../scripts/tabelas-so-leitura.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const SCHEMA = join(AQUI, "..", "prisma", "schema.prisma");

/** Tolerante à pontuação e ao caixa: `APPEND-ONLY:`, `append only`, `Append_Only`. */
const MARCADOR_APPEND_ONLY = /append[\s\-_]*only/i;

type ModeloDeclarado = {
  /** Nome do model no Prisma. */
  modelo: string;
  /** Nome FÍSICO da tabela — `@@map` quando existe, senão o próprio nome. */
  tabela: string;
  /** Linha (1-based) do `model X {`, para a mensagem de falha apontar o lugar. */
  linha: number;
  /** O bloco `///` inteiro que documenta o model. */
  doc: string;
};

/**
 * Varre o `schema.prisma` e devolve todo `model` cujo bloco de doc `///` de
 * coluna 0, contíguo e imediatamente anterior, se declare append-only.
 */
function modelosAppendOnly(fonte: string): ModeloDeclarado[] {
  const linhas = fonte.split(/\r?\n/);
  const achados: ModeloDeclarado[] = [];
  let bloco: string[] = [];

  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i] ?? "";

    // Só doc de coluna 0 acumula. `///` indentado é comentário de CAMPO e
    // quebra o bloco — é o que impede `AiCallUsage.priceRuleId` de contaminar o
    // model seguinte.
    if (linha.startsWith("///")) {
      bloco.push(linha);
      continue;
    }

    const abreModel = /^model\s+([A-Za-z0-9_]+)\s*\{/.exec(linha);
    if (abreModel) {
      const doc = bloco.join("\n");
      bloco = [];
      if (!MARCADOR_APPEND_ONLY.test(doc)) continue;

      const modelo = abreModel[1] as string;
      achados.push({ modelo, tabela: nomeFisico(linhas, i, modelo), linha: i + 1, doc });
      continue;
    }

    // Qualquer outra linha — `enum`, `}`, linha em branco, campo — encerra o
    // bloco. Doc que não encosta num `model` não documenta model nenhum.
    bloco = [];
  }

  return achados;
}

/** Resolve `@@map("…")` dentro do corpo do model; sem `@@map`, o nome é o do model. */
function nomeFisico(linhas: string[], inicio: number, modelo: string): string {
  for (let i = inicio + 1; i < linhas.length; i += 1) {
    const linha = linhas[i] ?? "";
    if (linha === "}") break; // fim do corpo do model (fecha na coluna 0)
    const map = /^\s*@@map\("([^"]+)"\)/.exec(linha);
    if (map) return map[1] as string;
  }
  return modelo;
}

/**
 * PISO ANTI-VÁCUO. Se a heurística quebrar (regex, formato do schema, refactor
 * do parser), ela para de achar tabela nenhuma — e um teste que exige "toda
 * tabela achada está na lista" passaria VERDE varrendo zero. Este número trava
 * isso. Ele SOBE quando uma tabela append-only nova entra; nunca desce sem uma
 * migration que apague uma tabela e a explicação do porquê.
 *
 * ⚠️ **4 → 5 em 23/08/2026**, com a `AiSpendAlert` (sprint 7 da
 * `SPEC-ASSISTENTE-IA`, D154). ☠️ Ela entrou na `TABELAS_SO_LEITURA` no mesmo
 * commit da migration e **este número ficou para trás** — achado do `evaluator`,
 * e é a `P12` disparando. Enquanto o piso estava desatualizado, ele tolerava uma
 * tabela PERDER a declaração de append-only antes de reprovar: exatamente o
 * vácuo que ele existe para fechar.
 */
const PISO_DE_TABELAS_APPEND_ONLY = 5;

describe("append-only declarado no schema tem muro de banco", () => {
  const fonte = readFileSync(SCHEMA, "utf8");
  const achados = modelosAppendOnly(fonte);
  const porTabela = new Map(TABELAS_SO_LEITURA.map((e) => [e.tabela, e]));

  it("a varredura acha as tabelas append-only do schema (piso anti-vácuo) @spec:AC-2.1.3", () => {
    expect(
      achados.length,
      `A varredura de APPEND-ONLY achou ${achados.length} model(s), abaixo do piso de ` +
        `${PISO_DE_TABELAS_APPEND_ONLY}. Isso quase sempre significa que a HEURÍSTICA quebrou — ` +
        `não que o schema melhorou. Confira ${SCHEMA} e o parser deste arquivo antes de baixar o piso.\n` +
        `Achados: ${achados.map((a) => a.modelo).join(", ") || "(nenhum)"}`,
    ).toBeGreaterThanOrEqual(PISO_DE_TABELAS_APPEND_ONLY);
  });

  it("toda tabela declarada APPEND-ONLY está em TABELAS_SO_LEITURA sem UPDATE/DELETE @spec:AC-2.1.3", () => {
    const faltando: string[] = [];

    for (const achado of achados) {
      const entrada = porTabela.get(achado.tabela);

      if (!entrada) {
        faltando.push(
          `· ${achado.modelo} (tabela "${achado.tabela}", schema.prisma:${achado.linha})\n` +
            `    O comentário do model promete APPEND-ONLY e não há entrada nenhuma em\n` +
            `    TABELAS_SO_LEITURA — ou seja, NADA confere essa promessa no banco.\n` +
            `    Feche com uma migration NOVA:\n` +
            `      REVOKE UPDATE, DELETE ON "${achado.tabela}" FROM zyma_app;\n` +
            `    e acrescente a entrada em packages/db/scripts/tabelas-so-leitura.mts\n` +
            `    (use \`proibidos: ["UPDATE", "DELETE"]\` se o app legitimamente INSERE).`,
        );
        continue;
      }

      // `semLeitura` não estreita `proibidos`: a entrada sem `proibidos` já
      // proíbe as três escritas. O que importa aqui é só o par UPDATE/DELETE.
      const proibidos = entrada.proibidos ?? WRITE_PRIVS;
      const abertos = (["UPDATE", "DELETE"] as const).filter((p) => !proibidos.includes(p));
      if (abertos.length > 0) {
        const concorda = abertos.length > 1 ? "não estão" : "não está";
        faltando.push(
          `· ${achado.modelo} (tabela "${achado.tabela}", schema.prisma:${achado.linha})\n` +
            `    Está em TABELAS_SO_LEITURA, mas ${abertos.join(" e ")} ${concorda} na lista de\n` +
            `    proibidos — append-only com ${abertos.join("/")} liberado é promessa sem parede.\n` +
            `    Corrija \`proibidos\` em packages/db/scripts/tabelas-so-leitura.mts.`,
        );
      }
    }

    expect(
      faltando,
      `\n\n☠️ PROMESSA DE APPEND-ONLY SEM PAREDE DE BANCO — ${faltando.length} tabela(s):\n\n` +
        `${faltando.join("\n\n")}\n\n` +
        `Toda tabela nova nasce GRAVÁVEL pelo zyma_app: o ALTER DEFAULT PRIVILEGES de\n` +
        `20260721000001_app_role_grants concede arwd em tudo que vier depois dele. Um\n` +
        `comentário dizendo "nunca é editada nem apagada" não revoga privilégio nenhum.\n` +
        `Esta trava existe porque a mesma classe de defeito já reincidiu SETE vezes\n` +
        `neste repositório, sempre descoberta por auditoria depois do fato.\n`,
    ).toEqual([]);
  });
});
