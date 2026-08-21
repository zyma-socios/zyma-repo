// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/*
 * O registry importa os executores, que importam `../data`, que importa
 * `@repo/db`. Nada aqui toca banco: os testes deste arquivo param no `can()` ou
 * na tradução de resultado. O mock existe para o import não arrastar o cliente
 * Prisma para dentro do runner de componente.
 */
vi.mock("@repo/db", () => ({ withTenant: vi.fn() }));
vi.mock("@/lib/ai-quota", () => ({ getAiQuota: vi.fn(), getImportsQuota: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ entitlementLimit: vi.fn() }));
vi.mock("@/lib/billing", () => ({ countMedicoSeats: vi.fn() }));

const lerFichaDoPaciente = vi.hoisted(() => vi.fn());
vi.mock("./data", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lerFichaDoPaciente,
}));

const { buildRegistry, executarFerramenta, TODOS_OS_EXECUTORES } = await import("./registry");
const { PUBLIC_TOOL_RESOURCE } = await import("@repo/contracts");

/** Registry, filtro por papel e os dez executores (feature 3.2). */

const PAPEIS = ["MEDICO", "SECRETARIA", "ADMIN", "ADMIN,MEDICO"] as const;

/**
 * A tabela da verdade: 4 papéis × 10 ferramentas = 40 asserções.
 *
 * ⚠️ Escrita À MÃO de propósito. Derivá-la do `can()` faria o teste repetir a
 * implementação e passar junto com ela quando a matriz mudasse por engano —
 * seria um espelho, não uma trava.
 */
const ESPERADO: Record<string, Record<(typeof PAPEIS)[number], boolean>> = {
  buscar_ajuda: { MEDICO: true, SECRETARIA: true, ADMIN: true, "ADMIN,MEDICO": true },
  resumo_da_agenda: { MEDICO: true, SECRETARIA: true, ADMIN: true, "ADMIN,MEDICO": true },
  buscar_paciente: { MEDICO: true, SECRETARIA: true, ADMIN: true, "ADMIN,MEDICO": true },
  ficha_do_paciente: { MEDICO: true, SECRETARIA: false, ADMIN: true, "ADMIN,MEDICO": true },
  resumo_financeiro: { MEDICO: false, SECRETARIA: false, ADMIN: true, "ADMIN,MEDICO": true },
  meu_resumo_financeiro: { MEDICO: true, SECRETARIA: false, ADMIN: true, "ADMIN,MEDICO": true },
  contas_a_vencer: { MEDICO: false, SECRETARIA: false, ADMIN: true, "ADMIN,MEDICO": true },
  meus_chamados: { MEDICO: true, SECRETARIA: true, ADMIN: true, "ADMIN,MEDICO": true },
  estado_do_plano: { MEDICO: false, SECRETARIA: false, ADMIN: true, "ADMIN,MEDICO": true },
  pendencias_de_revisao: { MEDICO: true, SECRETARIA: false, ADMIN: true, "ADMIN,MEDICO": true },
};

describe("registry do assistente", () => {
  it("filtra o catálogo por papel nas 40 combinações @spec:AC-3.2.1", () => {
    for (const papel of PAPEIS) {
      const nomes = buildRegistry(papel).map((t) => t.name);
      for (const [ferramenta, porPapel] of Object.entries(ESPERADO)) {
        expect(
          nomes.includes(ferramenta),
          `${papel} × ${ferramenta}: esperado ${porPapel[papel] ? "PRESENTE" : "AUSENTE"}`,
        ).toBe(porPapel[papel]);
      }
    }
  });

  it("SECRETARIA não recebe as quatro de gestão; ADMIN,MEDICO recebe as 10 @spec:AC-3.2.1", () => {
    const secretaria = buildRegistry("SECRETARIA").map((t) => t.name);
    for (const proibida of [
      "resumo_financeiro",
      "contas_a_vencer",
      "estado_do_plano",
      "pendencias_de_revisao",
    ]) {
      expect(secretaria, `SECRETARIA não pode ver ${proibida}`).not.toContain(proibida);
    }
    expect(buildRegistry("ADMIN,MEDICO")).toHaveLength(10);
    // E o catálogo de quem tem menos é ESTRITAMENTE menor, não só diferente.
    expect(secretaria.length).toBeLessThan(10);
    expect(secretaria.every((n) => buildRegistry("ADMIN,MEDICO").some((t) => t.name === n))).toBe(
      true,
    );
  });

  it("a lista __publica tem EXATAMENTE um item @spec:AC-3.2.2", () => {
    const publicas = TODOS_OS_EXECUTORES.filter(
      (e) => e.definicao.resource === PUBLIC_TOOL_RESOURCE,
    ).map((e) => e.definicao.name);

    /*
     * ☠️ TESTE DE CONJUNTO, não de contagem mínima. É a trava que a D118
     * deixou: uma ferramenta nova sem par `{resource, action}` cai neste rótulo
     * por conveniência, e a partir daí o rótulo deixa de significar "não toca
     * dado de clínica".
     */
    expect(publicas).toEqual(["buscar_ajuda"]);
  });

  it("nenhuma ferramenta de estoque existe no catálogo @spec:AC-3.2.3", () => {
    const nomes = TODOS_OS_EXECUTORES.map((e) => e.definicao.name);
    for (const nome of nomes) {
      expect(nome, `${nome} parece ferramenta de estoque, e a D118 deixou estoque fora`).not.toMatch(
        /estoque|insumo|movimenta/i,
      );
    }
    expect(nomes).not.toContain("estoque_em_alerta");
  });

  it("o executor recusa papel sem permissão MESMO chamado direto @spec:AC-3.2.4", async () => {
    /*
     * ☠️ O TESTE CHAMA POR FORA DO FILTRO DE PROPÓSITO. Gate único é gate
     * nenhum: se a segurança dependesse só de a ferramenta não estar no
     * payload, bastaria o histórico da conversa carregar uma chamada de quando
     * o papel era outro para o dado sair.
     */
    const ctx = { tenantId: "t1", userId: "u1", memberRole: "SECRETARIA" };

    for (const proibida of ["resumo_financeiro", "contas_a_vencer", "estado_do_plano"]) {
      const executor = TODOS_OS_EXECUTORES.find((e) => e.definicao.name === proibida);
      expect(executor, `${proibida} não está registrado`).toBeDefined();

      // Direto no executor, pulando `executarFerramenta` e o registry inteiro.
      const resultado = await executor!.executar(ctx, { periodo: "2026-08", dias: 7 });
      expect(resultado).toEqual({ ok: false, reason: "forbidden" });
    }
  });

  it("o gate roda ANTES da validação de argumento @spec:AC-3.2.4", async () => {
    /*
     * Argumento propositalmente inválido: quem não alcança a ferramenta recebe
     * `forbidden`, não `invalid_args`. A mensagem de schema já conta o formato
     * do que existe do outro lado.
     */
    const resultado = await executarFerramenta(
      { tenantId: "t1", userId: "u1", memberRole: "SECRETARIA" },
      "resumo_financeiro",
      { lixo: true },
    );
    expect(resultado).toEqual({ ok: false, reason: "forbidden" });
  });

  it("paciente de OUTRO tenant é não-encontrado, nunca sem-permissão @spec:AC-3.2.7", async () => {
    /*
     * ☠️ A DIFERENÇA É DE SEGURANÇA, NÃO DE ESTILO. Responder "sem permissão"
     * para um id que o RLS não devolveu CONFIRMA que o registro existe em
     * alguma clínica. O RLS já filtrou; o que se prova aqui é a TRADUÇÃO.
     */
    lerFichaDoPaciente.mockResolvedValueOnce(null);

    const resultado = await executarFerramenta(
      { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO" },
      "ficha_do_paciente",
      { pacienteId: "paciente-de-outra-clinica" },
    );

    expect(resultado).toEqual({ ok: false, reason: "not_found" });
    expect(resultado).not.toMatchObject({ reason: "forbidden" });
  });

  it("☠️ banco fora do ar vira resultado ruim, não conversa derrubada", async () => {
    /*
     * Achado do gate de falhas: sem contenção, a exceção da camada de leitura
     * atravessa o executor e mata o laço inteiro. Uma ferramenta que falha
     * precisa ser um RESULTADO — o modelo diz que não conseguiu e a pessoa
     * segue perguntando.
     *
     * ⚠️ E a mensagem do erro NÃO viaja para o modelo: erro de banco carrega
     * nome de coluna e, às vezes, o valor que falhou.
     */
    lerFichaDoPaciente.mockRejectedValueOnce(new Error('relation "Patient" does not exist'));

    const resultado = await executarFerramenta(
      { tenantId: "t1", userId: "u1", memberRole: "ADMIN,MEDICO" },
      "ficha_do_paciente",
      { pacienteId: "p1" },
    );

    expect(resultado).toEqual({ ok: false, reason: "failed" });
    expect(JSON.stringify(resultado)).not.toContain("relation");
  });

  it("☠️ mês que não existe é recusado, não respondido com outro mês", async () => {
    /*
     * ACHADO DO GATE DE FALHAS (21/08), família do B381/F2.
     *
     * `^\d{4}-\d{2}$` aceitava "2026-13". Medido: `zonedMonthRange(2026, 13)`
     * rola em silêncio para JANEIRO DE 2027, e "2026-99" para março de 2034 —
     * a ferramenta devolveria o faturamento de outro mês e a assistente o diria
     * com a mesma confiança de quando acerta. Erro não é o problema; resposta
     * errada com cara de certa é.
     */
    const ctx = { tenantId: "t1", userId: "u1", memberRole: "ADMIN" };
    for (const periodo of ["2026-13", "2026-00", "2026-99"]) {
      const r = await executarFerramenta(ctx, "resumo_financeiro", { periodo });
      expect(r, `${periodo} não pode ser aceito`).toMatchObject({
        ok: false,
        reason: "invalid_args",
      });
    }
    // E o mês legítimo continua passando, senão o teste acima é vazio.
    const bom = await executarFerramenta(ctx, "resumo_financeiro", { periodo: "2026-12" });
    expect(bom).not.toMatchObject({ reason: "invalid_args" });
  });

  it("ferramenta inventada pelo modelo não derruba o laço", async () => {
    const resultado = await executarFerramenta(
      { tenantId: "t1", userId: "u1", memberRole: "ADMIN" },
      "apagar_tudo",
      {},
    );
    expect(resultado.ok).toBe(false);
    expect(resultado).toMatchObject({ reason: "not_found" });
  });

  it("os dez executores de leitura estão registrados, e nenhum de escrita", async () => {
    const { isWriteTool } = await import("@repo/contracts");
    expect(TODOS_OS_EXECUTORES).toHaveLength(10);
    for (const executor of TODOS_OS_EXECUTORES) {
      expect(executor.definicao.risco).toBe("leitura");
      expect(
        isWriteTool(executor.definicao.name),
        `${executor.definicao.name} é de escrita e escrita é o sprint 5 (D104)`,
      ).toBe(false);
    }
  });
});
