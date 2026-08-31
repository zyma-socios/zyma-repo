import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * A ROTA PÚBLICA `/verificar/[protocolo]` — sprint 3 da `SPEC-ICP-CERTILLION`,
 * feature 3.3. Carrega as tags AC-3.3.3, AC-3.3.4 e AC-3.3.5.
 *
 * 🔴 B424 — CONFIRA POR ARQUIVO: a tag `AC-3.x.y` colide com a
 * `SPEC-ASSISTENTE-IA`, que também tem sprint 3 e testes em `apps/web`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTA SUÍTE PROVA, E EM DOIS NÍVEIS DE PROPÓSITO
 *
 * O AC-3.3.3 pede para inspecionar o PAYLOAD, não a tela — e os dois lados
 * importam por motivos diferentes:
 *
 *  1. **O `select`** (a decisão): se `title` ou `pdfKey` entram na consulta, eles
 *     chegam ao servidor de renderização mesmo que ninguém os desenhe. A trava
 *     vai onde a decisão é tomada.
 *  2. **O HTML emitido** (a consequência): o que de fato viaja para quem abriu a
 *     página. Travar só o `select` deixaria livre quem RENDERIZA outra coisa —
 *     é o padrão de erro que o sprint 2 repetiu quatro vezes.
 *
 * ⚠️ `Document.title` é `"Receita de <NOME COMPLETO>"`. Ele vive na MESMA linha
 * que o protocolo destranca (D66), então "não selecionar" é uma escolha ativa,
 * não um acidente favorável.
 *
 * ⚠️ O QUE ISTO NÃO PROVA: que a rota responde 200 SEM cookie. Isso é o
 * AC-3.3.1 e só se mede SERVINDO — o `proxy.ts` roda antes de qualquer coisa
 * aqui e não participa deste runner.
 */

const PROTOCOLO = "CBH0G41PAM56C7RB3F6D5NP64R";

type Doc = {
  kind: string;
  patientInitials: string | null;
  createdBy: string;
  createdAt: Date;
  signatureStatus: string;
  signatureAdapter: string | null;
};

const docPadrao: Doc = {
  kind: "RECEITA",
  patientInitials: "M. S.",
  createdBy: "user_1",
  createdAt: new Date("2026-08-26T14:00:00Z"),
  signatureStatus: "ASSINADO",
  signatureAdapter: "certillion",
};

/** Captura o `select` que a página manda ao banco — o nível 1 do AC-3.3.3. */
let selectUsado: Record<string, unknown> | undefined;
/**
 * O MESMO, para a SEGUNDA consulta da rota.
 *
 * ☠️ ACHADOS M32 E n41 DO GATE `testar-sistema:discriminacao`: *"o AC-3.3.3
 * trava UM dos dois `select` que a rota faz. O segundo (`prisma.user.findUnique`)
 * está livre."* Medido pelo gate: acrescentar `email: true` ao `select` do médico
 * passa nos 61 casos, e apagar o `select` inteiro também.
 */
let selectDoMedico: Record<string, unknown> | undefined;

/**
 * A linha INTEIRA do médico, como o Postgres a devolve.
 *
 * ☠️ O DUBLÊ TEM DE SE COMPORTAR COMO O PRISMA, e isto é o que faz o caso
 * discriminar: `findUnique` **sem** `select` devolve a linha completa. Um dublê
 * que devolvesse sempre `{ name, crm, crmUf }` tornaria apagar o `select` em
 * produção uma mudança INOBSERVÁVEL — o teste concordaria com o defeito, que é
 * a classe de erro mais cara deste projeto.
 *
 * ⚠️ Os campos são os do `model user` do schema, não inventados: `email` é
 * `@unique` (dá para procurar a pessoa por ele), `image` é URL externa e `id` é
 * o que amarra esta linha a todo o resto do sistema.
 */
const LINHA_INTEIRA_DO_MEDICO = {
  id: "user_1",
  name: "Dra. Ana Souza",
  email: "ana.souza@clinica-boa-saude.example",
  emailVerified: true,
  image: "https://cdn.example/avatares/ana-souza.jpg",
  createdAt: new Date("2026-01-02T10:00:00Z"),
  updatedAt: new Date("2026-08-01T10:00:00Z"),
  crm: "123456",
  crmUf: "SP",
  acceptedTermsVersion: "2026-01-15",
};

async function montar(doc: Doc | null, medico?: unknown) {
  selectUsado = undefined;
  selectDoMedico = undefined;
  vi.resetModules();
  vi.doMock("@repo/db", () => ({
    withVerificationProtocol: async (
      _p: string,
      fn: (tx: unknown) => Promise<unknown>,
    ) =>
      fn({
        document: {
          findFirst: async (args: { select?: Record<string, unknown> }) => {
            selectUsado = args?.select;
            return doc;
          },
        },
      }),
    prisma: {
      user: {
        findUnique: async (args: { select?: Record<string, unknown> }) => {
          selectDoMedico = args?.select;
          if (medico !== undefined) return medico;
          const select = args?.select;
          if (!select) return LINHA_INTEIRA_DO_MEDICO;
          return Object.fromEntries(
            Object.entries(LINHA_INTEIRA_DO_MEDICO).filter(([k]) => select[k]),
          );
        },
      },
    },
  }));
  vi.doMock("next/navigation", () => ({
    notFound: () => {
      const e = new Error("NEXT_NOT_FOUND");
      (e as Error & { digest?: string }).digest = "NEXT_NOT_FOUND";
      throw e;
    },
  }));
  const mod = await import("@/app/(public)/verificar/[protocolo]/page");
  const elemento = await mod.default({ params: Promise.resolve({ protocolo: PROTOCOLO }) });
  return renderToStaticMarkup(elemento);
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

/* ── AC-3.3.3 — o payload ───────────────────────────────────────────────── */

describe("o payload da rota pública", () => {
  it("🔴 o select NÃO pede `title` nem `pdfKey` @spec:AC-3.3.3", async () => {
    await montar(docPadrao);
    expect(selectUsado).toBeDefined();
    expect(selectUsado).not.toHaveProperty("title");
    expect(selectUsado).not.toHaveProperty("pdfKey");
    expect(selectUsado).not.toHaveProperty("signedPdfKey");
    expect(selectUsado).not.toHaveProperty("patientId");
  });

  it("🔴 o select é explícito e mínimo — nada além do que a D55 permite @spec:AC-3.3.3", async () => {
    /*
     * ☠️ A sabotagem que este caso mata é a mais barata de todas: APAGAR o
     * `select` inteiro. Sem ele o Prisma devolve a linha completa — `title`,
     * `pdfKey`, `patientId`, tudo — e a página continuaria desenhando os mesmos
     * quatro campos, verde em todos os outros casos.
     */
    await montar(docPadrao);
    expect(Object.keys(selectUsado ?? {}).sort()).toEqual(
      ["createdAt", "createdBy", "kind", "patientInitials", "signatureAdapter", "signatureStatus"],
    );
  });

  it("🔴 a rota faz DOIS `select` e os dois são mínimos — o do médico também @spec:AC-3.3.3", async () => {
    /*
     * ☠️ ACHADOS M32 E n41, faixa 5 🟡 do gate `testar-sistema:discriminacao`,
     * sobreviventes das DUAS rodadas. O caso acima trava o `select` do
     * documento; a rota faz **dois**, e o do médico estava livre. Acrescentar
     * `email: true` (n41) ou apagar o `select` inteiro (M32) passava nos 61
     * casos.
     *
     * 🔴 O PESO AQUI É OUTRO: esta rota é ANÔNIMA. Não há sessão, não há tenant,
     * não há RLS no caminho (`user` é camada de auth e não tem `tenantId`) — o
     * que entrar neste payload entra para QUALQUER UM que tenha o protocolo. E o
     * protocolo circula impresso, no bolso do paciente, num papel que passa pela
     * mão do farmacêutico.
     *
     * ⚠️ A régua é a MESMA do `select` do documento: conjunto FECHADO. Não é uma
     * lista de campos proibidos — essa envelhece a cada coluna nova e o
     * `AGENTS.md` já registra a classe ("predicado escrito como lista de estados
     * mortos envelhece; por negação, não"). Campo novo no `select` reprova aqui
     * até alguém dizer por que o farmacêutico precisa dele.
     */
    await montar(docPadrao);
    expect(selectDoMedico, "a consulta do médico não passa `select` — devolve a linha inteira").toBeDefined();
    expect(Object.keys(selectDoMedico ?? {}).sort()).toEqual(["crm", "crmUf", "name"]);
  });

  it("🔴 nada do médico além do que a D55 permite chega ao HTML @spec:AC-3.3.3", async () => {
    /*
     * O nível 2, e ele não é redundante com o de cima: travar só o `select`
     * deixa livre quem RENDERIZA outra coisa — é o padrão de erro que o sprint 2
     * repetiu quatro vezes e que o `AGENTS.md` registra como regra permanente.
     *
     * O dublê devolve a linha INTEIRA quando não há `select`, como o Prisma faz.
     * Então este caso reprova tanto quem pede demais quanto quem desenha demais.
     */
    const html = await montar(docPadrao);
    expect(html, "o e-mail do médico vazou para a página pública").not.toContain("ana.souza@");
    expect(html, "o e-mail do médico vazou para a página pública").not.toContain("example");
    expect(html, "o id interno do médico vazou").not.toContain("user_1");
    expect(html, "a URL do avatar vazou").not.toContain("avatares");
    // E o contra-caso: o que a D55 PERMITE continua lá, senão a página não serve.
    expect(html).toContain("Dra. Ana Souza");
  });

  it("🔴 o HTML não carrega o nome completo do paciente @spec:AC-3.3.3", async () => {
    const html = await montar(docPadrao);
    expect(html).toContain("M. S.");
    expect(html).not.toContain("Maria");
    expect(html).not.toContain("Aparecida");
    expect(html).not.toContain("Silva");
  });

  it("🔴 o HTML não carrega URL de PDF nem chave de storage @spec:AC-3.3.3", async () => {
    const html = await montar(docPadrao);
    expect(html).not.toContain(".pdf");
    expect(html).not.toContain("documents/");
    expect(html).not.toContain("signed/");
    expect(html).not.toContain("amazonaws");
  });

  it("🔴 o HTML não carrega campo clínico nenhum @spec:AC-3.3.3", async () => {
    const html = await montar(docPadrao);
    for (const campo of ["prescricoes", "conduta", "evolucao", "queixa", "diagnostic", "transcript"]) {
      expect(html.toLowerCase()).not.toContain(campo);
    }
  });

  it("mostra o que a D55 PERMITE — senão a página não serve para nada @spec:AC-3.3.3", async () => {
    const html = await montar(docPadrao);
    expect(html).toContain("Receita");
    expect(html).toContain("Dra. Ana Souza");
    expect(html).toContain("CRM 123456/SP");
  });
});

/* ── AC-3.3.4 — o 404 genérico ─────────────────────────────────────────── */

describe("o segmento da rota", () => {
  it("🔴 NÃO tem loading.tsx — é ele que transforma o 404 em 200 @spec:AC-3.3.4", () => {
    /*
     * ☠️ MEDIDO SERVINDO, em 26/08/2026, e o resultado inverteu a decisão de
     * layout. O baseline `detalhe` pede estado de carregando, e eu escrevi um
     * `loading.tsx` aqui. Com ele:
     *
     *   protocolo inexistente → **status 200**, corpo da página "não encontrado"
     *
     * Sem ele:
     *
     *   protocolo inexistente → **status 404**  ·  válido → 200
     *
     * A causa: `loading.tsx` faz o Next COMEÇAR a transmitir a resposta antes de
     * a consulta terminar. O status já foi para a rede quando o `notFound()`
     * dispara, e trocar o corpo depois não retroage o cabeçalho.
     *
     * 🔴 O status ganha do esqueleto. Um "404" que se anuncia 200 é mentira na
     * camada que máquina lê — monitor, crawler e qualquer automação de farmácia
     * leem sucesso. O esqueleto compra pouco aqui: é UMA consulta por índice
     * único. ⛔ Quem for reintroduzir `loading.tsx` neste segmento reabre o
     * defeito EM SILÊNCIO — o corpo continua certo e só o cabeçalho mente. Ver
     * D67.
     */
    const dir = join(process.cwd(), "app", "(public)", "verificar", "[protocolo]");
    expect(existsSync(join(dir, "loading.tsx"))).toBe(false);
    expect(existsSync(join(dir, "page.tsx"))).toBe(true);
    // O estado vazio/erro continua existindo — ele é que não pode ser streamado.
    expect(existsSync(join(process.cwd(), "app", "(public)", "verificar", "not-found.tsx"))).toBe(true);
  });
});


describe("protocolo inexistente", () => {
  it("🔴 devolve 404, sem revelar se já existiu @spec:AC-3.3.4", async () => {
    await expect(montar(null)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("documento anterior ao QR também cai no MESMO 404 (D56) @spec:AC-3.3.4", async () => {
    /*
     * Pela D56 não há backfill, então o acervo antigo não tem protocolo e a
     * consulta não o acha. A resposta tem de ser idêntica à de um protocolo
     * inventado — distinguir as duas confirmaria de graça quais códigos valem.
     */
    await expect(montar(null)).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

/* ── AC-3.3.5 — o aviso de modo teste ──────────────────────────────────── */

describe("documento assinado pelo mock", () => {
  it("🔴 exibe o aviso de SEM VALIDADE JURÍDICA @spec:AC-3.3.5", async () => {
    const html = await montar({ ...docPadrao, signatureAdapter: "mock" });
    expect(html).toContain("Sem validade jurídica");
    expect(html).toContain("MODO DE TESTE");
    expect(html).not.toContain("Assinatura ICP-Brasil");
  });

  it("🔴 adapter NULO também avisa — `null` é 'não sabemos', nunca 'certillion' @spec:AC-3.3.5", async () => {
    /*
     * A leitura que a D63 fixou para o manifesto de exportação, valendo aqui: o
     * acervo do beta tem `signatureAdapter` nulo. Tratar nulo como válido faria
     * esta página declarar todo documento antigo como assinado de verdade — para
     * um farmacêutico, na hora de dispensar um remédio.
     */
    const html = await montar({ ...docPadrao, signatureAdapter: null });
    expect(html).toContain("Sem validade jurídica");
  });

  it("assinado pela certillion NÃO leva o aviso @spec:AC-3.3.5", async () => {
    // O contra-caso: sem ele, "avisa sempre" passaria nos dois acima.
    const html = await montar(docPadrao);
    expect(html).toContain("Assinatura ICP-Brasil");
    expect(html).not.toContain("Sem validade jurídica");
  });

  it("não assinado diz isso, e não é erro @spec:AC-3.3.5", async () => {
    const html = await montar({
      ...docPadrao,
      signatureStatus: "NAO_ASSINADO",
      signatureAdapter: null,
    });
    expect(html).toContain("Sem assinatura digital");
    expect(html).not.toContain("Sem validade jurídica");
  });
});

/* ── Bordas que não podem derrubar a página ────────────────────────────── */

describe("bordas", () => {
  it("médico sem crmUf: mostra só o CRM", async () => {
    const html = await montar(docPadrao, { name: "Dra. Ana", crm: "123456", crmUf: null });
    expect(html).toContain("CRM 123456");
    expect(html).not.toContain("CRM 123456/");
  });

  it("médico apagado da base não derruba a rota pública", async () => {
    const html = await montar(docPadrao, null);
    expect(html).toContain("Verificação de documento");
  });

  it("documento sem iniciais (acervo) omite o bloco em vez de mostrar vazio", async () => {
    const html = await montar({ ...docPadrao, patientInitials: null });
    expect(html).not.toContain("Paciente");
    expect(html).toContain("Verificação de documento");
  });
});
