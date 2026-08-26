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

async function montar(doc: Doc | null, medico: unknown = { name: "Dra. Ana Souza", crm: "123456", crmUf: "SP" }) {
  selectUsado = undefined;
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
    prisma: { user: { findUnique: async () => medico } },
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
