// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

/**
 * AS TRAVAS ONDE A DECISÃO É TOMADA — não no consumidor.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, e o diagnóstico não é meu
 *
 * O gate `testar-sistema:features` do sprint 2 rodou 15 sabotagens DIFERENTES
 * das 37 minhas e matou **5 de 15**. As dez sobreviventes tinham todas o mesmo
 * padrão, e ele foi enunciado melhor do que eu teria enunciado:
 *
 *   *"as travas estão no CONSUMIDOR, nenhuma em quem DECIDE."*
 *
 * Eu havia testado `signatureCallbackErrorMessage` (a tradução) e lido
 * "AC-2.2.2 coberto" — mas desligar o bloco que a RENDERIZA deixava 58 casos
 * verdes. Eu havia testado `mensagemSemCreditoNoPsc` (o formatador) e lido
 * "AC-2.3.2 coberto" — mas trocar a linha que a CHAMA por "Fale com o suporte
 * da Zyma" deixava tudo verde.
 *
 * É a minha classe de erro dominante nesta base, e a terceira vez que ela
 * aparece: **asserção sobre o objeto errado**. Cada caso aqui existe porque
 * uma sabotagem específica sobreviveu.
 */

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

/* ── A4 — a mensagem do callback CHEGA à tela ─────────────────────────── */

describe("o retorno do PSC vira tela, não só tradução", () => {
  async function montar(props: { assinatura?: string; motivo?: string }) {
    const { AvisoRetornoDoPsc } = await import(
      "@/components/assinatura/aviso-retorno-do-psc"
    );
    return render(<AvisoRetornoDoPsc {...props} />);
  }

  it("🔴 cada motivo que a rota emite VIRA TEXTO na tela @spec:AC-2.2.2", async () => {
    /*
     * A trava que faltava. Percorre os motivos lidos do ARQUIVO DA ROTA —
     * fonte independente da minha lista — e exige que cada um RENDERIZE.
     * Apagar o componente, ou fazê-lo devolver `null`, reprova aqui.
     */
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    const fonte = await fs.readFile(
      path.join(process.cwd(), "app/api/assinatura/callback/route.ts"),
      "utf8",
    );
    const naRota = [...fonte.matchAll(/fail\("([a-z_]+)"\)/g)].map((m) => m[1]!);
    expect(naRota.length).toBeGreaterThanOrEqual(7);

    for (const motivo of naRota) {
      const { unmount } = await montar({ assinatura: "erro", motivo });
      expect(
        screen.queryByText(/não foi possível conectar o certificado/i),
        `o motivo "${motivo}" não renderizou nada`,
      ).toBeTruthy();
      /* E o texto ESPECÍFICO dele, não só o cabeçalho genérico. */
      expect(screen.getByRole("alert").textContent!.length).toBeGreaterThan(60);
      unmount();
    }
  });

  it("o sucesso também chega @spec:AC-2.2.2", async () => {
    await montar({ assinatura: "conectada" });
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText(/certificado conectado/i)).toBeTruthy();
  });

  it("🔴 motivo desconhecido NÃO vira texto na tela @spec:AC-2.2.2", async () => {
    /* Trava de segurança: ecoar `?motivo=` seria conteúdo do cliente
       renderizado como se fosse nosso. Aqui é sobre o DOM, não sobre a
       função — é a metade que faltava. */
    const { container } = await montar({
      assinatura: "erro",
      motivo: "<script>alert(1)</script>",
    });
    expect(container.textContent).toBe("");
  });

  it("sem params, não renderiza nada @spec:AC-2.2.2", async () => {
    const { container } = await montar({});
    expect(container.textContent).toBe("");
  });
});

/* ── A2 — a 4ª superfície de download ─────────────────────────────────── */

describe("o painel de documentos da revisão também avisa", () => {
  async function montarPainel(docs: unknown[]) {
    vi.doMock("@/lib/actions/documents", () => ({
      getDocumentUrl: vi.fn(async () => ({ ok: true, data: { url: "https://x/y.pdf" } })),
      issueDocument: vi.fn(),
    }));
    vi.doMock("next/navigation", () => ({
      useRouter: () => ({ refresh: () => {}, push: () => {} }),
    }));
    const { DocumentsPanel } = await import("@/components/scribe/documents-panel");
    return render(
      <DocumentsPanel
        sessionId="s1"
        patientId="p1"
        entryId="e1"
        structured={{} as never}
        documents={docs as never}
        enabled
        encounterType={"CONSULTA" as never}
      />,
    );
  }

  const doc = {
    id: "d1",
    kind: "RECEITA" as const,
    title: "Receita",
    createdAtISO: "2026-08-25T12:00:00.000Z",
    signatureAdapter: "mock",
  };

  it("🔴 baixar do painel da revisão avisa que é teste @spec:AC-2.2.1", async () => {
    /*
     * Achado A2 do gate: esta é a QUARTA superfície de download, e fica na
     * MESMA TELA do painel de assinatura — o médico via o aviso de um lado e
     * baixava sem aviso do outro.
     */
    const avisos: string[] = [];
    vi.doMock("sonner", () => ({
      toast: { error: () => {}, success: () => {}, warning: (t: string) => avisos.push(t) },
    }));
    vi.stubGlobal("open", () => null);
    const { fireEvent, waitFor } = await import("@testing-library/react");

    await montarPainel([doc]);
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));

    await waitFor(() => expect(avisos).toHaveLength(1));
    expect(avisos[0]).toMatch(/sem validade/i);
  });

  it("documento da Certillion não avisa @spec:AC-2.2.1", async () => {
    const avisos: string[] = [];
    vi.doMock("sonner", () => ({
      toast: { error: () => {}, success: () => {}, warning: (t: string) => avisos.push(t) },
    }));
    vi.stubGlobal("open", () => null);
    const { fireEvent, waitFor } = await import("@testing-library/react");

    await montarPainel([{ ...doc, signatureAdapter: "certillion" }]);
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /baixar/i })).toBeTruthy());
    expect(avisos).toHaveLength(0);
  });
});

/* ── B2 — as duas TELAS do share, e não só a decisão ──────────────────── */

describe("o aviso de documento sem validade CHEGA às duas telas", () => {
  /*
   * ☠️ É o defeito da 1ª rodada com os papéis TROCADOS, e o gate nomeou assim.
   *
   * Eu havia consertado o A1 provando a ACTION nas duas pontas — e nenhum caso
   * MONTAVA o diálogo do médico nem a página do paciente. `N6` (o diálogo para
   * de renderizar o aviso) e `N7` (a página do paciente para de renderizar a
   * pílula) sobreviviam a 1049 casos verdes.
   *
   * A página do paciente é a que a própria SPEC chama de *"a pessoa com menos
   * condição de saber que aquele PDF é de teste"*.
   */

  it("🔴 o MÉDICO vê o aviso no diálogo, depois de gerar o link @spec:AC-2.2.1", async () => {
    vi.doMock("@/lib/actions/share", () => ({
      createShareLink: async () => ({
        ok: true,
        data: {
          url: "https://app/p/tok",
          code: "123456",
          linkId: "l1",
          temDocumentoSemValidade: true,
        },
      }),
      revokeShareLink: vi.fn(),
    }));
    const { ShareDialog } = await import("@/components/scribe/share-dialog");
    const { fireEvent, waitFor } = await import("@testing-library/react");

    render(
      <ShareDialog
        patientId="pac_1"
        patientHasBirthDate
        entryId="ent_1"
        existing={[]}
        enabled
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /gerar link seguro/i }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialogo).getByRole("button", { name: /gerar link|compartilhar/i }),
    );

    await waitFor(() =>
      expect(screen.getByText(/assinado em modo de teste neste link/i)).toBeTruthy(),
    );
    expect(screen.getByText(/sem validade jurídica/i)).toBeTruthy();
  });

  it("sem documento de mock, o diálogo NÃO avisa @spec:AC-2.2.1", async () => {
    /* A contraprova: aviso em todo link é ruído, e ruído se ignora. */
    vi.doMock("@/lib/actions/share", () => ({
      createShareLink: async () => ({
        ok: true,
        data: {
          url: "https://app/p/tok",
          code: "123456",
          linkId: "l1",
          temDocumentoSemValidade: false,
        },
      }),
      revokeShareLink: vi.fn(),
    }));
    const { ShareDialog } = await import("@/components/scribe/share-dialog");
    const { fireEvent, waitFor } = await import("@testing-library/react");

    render(
      <ShareDialog
        patientId="pac_1"
        patientHasBirthDate
        entryId="ent_1"
        existing={[]}
        enabled
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /gerar link seguro/i }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialogo).getByRole("button", { name: /gerar link|compartilhar/i }),
    );

    await waitFor(() => expect(screen.getByText(/copiar/i)).toBeTruthy());
    expect(screen.queryByText(/assinado em modo de teste neste link/i)).toBeNull();
  });
});

describe("a tela do PACIENTE marca o documento sem validade", () => {
  /** Monta a página `/p/[token]` já validada, com UM documento. */
  async function montarPaginaDoPaciente(semValidade: boolean) {
    vi.doMock("@/lib/actions/share", () => ({
      validateShareAccess: async () => ({
        ok: true,
        data: {
          patientName: "Maria",
          clinicName: "Clínica",
          scope: "DOCUMENTOS",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          documents: [
            {
              title: "Receita",
              kind: "RECEITA",
              url: "https://x/y.pdf",
              semValidade,
            },
          ],
          orientacoes: null,
          prontuario: null,
        },
      }),
    }));
    const { ShareAccess } = await import("@/components/scribe/share-access");
    const { fireEvent, waitFor } = await import("@testing-library/react");
    render(<ShareAccess token="tok3nDeTeste123456" />);

    /* O 2º fator é o portão: sem passar por ele, a lista não existe. */
    const campo = screen.getByRole("textbox");
    fireEvent.change(campo, { target: { value: "123456" } });
    fireEvent.submit(campo.closest("form")!);
    await waitFor(() => expect(screen.getByText("Receita")).toBeTruthy());
  }

  it("🔴 o PACIENTE vê a marca no documento assinado por mock @spec:AC-2.2.1", async () => {
    /*
     * A tarja existe DENTRO do arquivo; quem olha a lista de links não vê
     * nada. E quem abre esta página é a pessoa que levaria o papel à farmácia.
     */
    await montarPaginaDoPaciente(true);
    expect(screen.getByText(/sem validade/i)).toBeTruthy();
  });

  it("documento válido NÃO ganha a marca @spec:AC-2.2.1", async () => {
    await montarPaginaDoPaciente(false);
    expect(screen.queryByText(/sem validade/i)).toBeNull();
  });
});

describe("as DUAS páginas de retorno leem o param (achado A15)", () => {
  it("🔴 a revisão do encontro é o destino COMUM, e não pode descartar o param", async () => {
    /*
     * ☠️ O gate mediu: o painel manda `from: /encontros/${sessionId}/revisao`,
     * o callback redireciona para lá com `?assinatura=conectada`, e aquela
     * página **não declarava `searchParams`**. O médico voltava do provedor
     * exatamente para a tela de onde saiu, sem confirmação nenhuma — e sem
     * explicação nenhuma quando dava errado.
     *
     * É o MESMO defeito que a `/encontros` tinha, e o conserto de lá não
     * alcançou aqui: quem conecta certificado está no meio de uma revisão,
     * então esta é a página que recebe o retorno no caso COMUM, não a outra.
     *
     * ⚠️ A asserção lê os ARQUIVOS — a página é Server Component com contexto
     * de app, banco sob tenant e acesso clínico, e montá-la num teste custa
     * mais do que ela vale. O que se prova aqui é a FIAÇÃO: as duas páginas
     * que o `returnTo` pode apontar declaram o param e renderizam o aviso.
     */
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);

    for (const rel of [
      "app/(app)/encontros/page.tsx",
      "app/(app)/encontros/[sessionId]/revisao/page.tsx",
    ]) {
      const fonte = await fs.readFile(path.join(process.cwd(), rel), "utf8");
      const semComentarios = fonte
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
      expect(semComentarios, `${rel} não declara assinatura no searchParams`).toMatch(
        /assinatura\?: string/,
      );
      expect(semComentarios, `${rel} não renderiza AvisoRetornoDoPsc`).toMatch(
        /<AvisoRetornoDoPsc/,
      );
    }
  });

  it("o `returnTo` que o painel manda é uma das duas páginas cobertas", async () => {
    /*
     * A metade que fecha o laço: sem ela, as duas páginas acima poderiam estar
     * corretas e o painel apontar para uma TERCEIRA. O gate chamou isso de
     * "aviso inerte no returnTo", e a causa era exatamente essa divergência.
     */
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    const painel = await fs.readFile(
      path.join(process.cwd(), "components/scribe/signature-panel.tsx"),
      "utf8",
    );
    expect(painel).toMatch(/from: `\/encontros\/\$\{sessionId\}\/revisao`/);
  });
});
