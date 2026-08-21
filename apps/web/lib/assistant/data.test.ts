// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/**
 * A camada de leitura do assistente: nenhum campo clínico sai, e todo resultado
 * de leitura leva `href` (AC-3.2.6 / AC-3.2.8, D103 / D123).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE TESTE É DE RUNTIME E NÃO UMA VARREDURA DE TEXTO
 *
 * Trava por `grep` cobre GRAFIA, não COMPORTAMENTO (regra permanente do
 * AGENTS.md). Uma varredura por "transcript" nos arquivos passaria verde diante
 * de um `...linha` que espalha a linha inteira do banco para dentro da resposta
 * — que é exatamente o jeito mais provável de o vazamento acontecer, porque é o
 * atalho que parece limpo.
 *
 * Então o dublê do banco devolve linhas COM os campos clínicos dentro. Se o
 * mapeamento espalhar em vez de escolher campo a campo, eles aparecem no
 * resultado e o teste morre nomeando o campo.
 */

/** Campos que NUNCA podem sair de uma ferramenta (D103, invariante 3). */
const LISTA_NEGRA = [
  "transcript",
  "structured",
  "queixaPrincipal",
  "conduta",
  "extraction",
  "contentHash",
  "audioKey",
  "editedFields",
  "errorMessage",
] as const;

/** Tudo que o dublê enfia nas linhas, para provar que não atravessa. */
const SUJEIRA_CLINICA = {
  transcript: "paciente relata dor há três dias",
  structured: { queixaPrincipal: "cefaleia", conduta: "dipirona" },
  contentHash: "abc123",
  audioKey: "s3://audio/1",
  editedFields: ["conduta"],
  errorMessage: "falhou",
  extraction: { texto: "laudo" },
};

const linhaDeConsulta = {
  id: "a1",
  startsAt: new Date("2026-08-21T12:00:00Z"),
  status: "AGENDADO",
  type: "ROTINA",
  doctorId: "d1",
  patientId: "p1",
  patient: { name: "Maria Aparecida Silva" },
  ...SUJEIRA_CLINICA,
};

const linhaDePaciente = {
  id: "p1",
  name: "Maria Aparecida Silva",
  archived: false,
  ...SUJEIRA_CLINICA,
};

const tx = {
  appointment: {
    findMany: vi.fn().mockResolvedValue([linhaDeConsulta]),
    count: vi.fn().mockResolvedValue(3),
    findFirst: vi.fn().mockResolvedValue({ startsAt: new Date("2026-08-01T12:00:00Z") }),
  },
  patient: {
    findMany: vi.fn().mockResolvedValue([linhaDePaciente]),
    findFirst: vi.fn().mockResolvedValue(linhaDePaciente),
  },
  prontuarioEntry: { count: vi.fn().mockResolvedValue(2) },
  /* Passa pelos leitores de `lib/clinical-access.ts`, que é o ponto único da
     invariante 3. A linha vem com `errorMessage` (que é METADADO no select de
     lá, e mesmo assim está na lista negra daqui) para provar que a camada não
     a repassa. */
  prontuarioDraft: {
    count: vi.fn().mockResolvedValue(4),
    findMany: vi.fn().mockResolvedValue([
      {
        id: "d1",
        tenantId: "t1",
        appointmentId: "a1",
        state: "AGUARDANDO_REVISAO",
        templateId: null,
        createdAt: new Date("2026-08-19T12:00:00Z"),
        updatedAt: new Date("2026-08-19T12:00:00Z"),
        ...SUJEIRA_CLINICA,
      },
    ]),
  },
  financeTransaction: {
    groupBy: vi.fn().mockResolvedValue([
      { type: "RECEITA", _sum: { amountCents: 120_000 } },
      { type: "DESPESA", _sum: { amountCents: 45_000 } },
    ]),
    findMany: vi.fn().mockResolvedValue([
      {
        id: "f1",
        description: "Aluguel",
        amountCents: 300_000,
        dueDate: new Date("2026-08-25T12:00:00Z"),
        ...SUJEIRA_CLINICA,
      },
    ]),
  },
  supportTicket: {
    findMany: vi.fn().mockResolvedValue([
      {
        id: "s1",
        subject: "Não consigo assinar",
        category: "TECNICO",
        status: "ABERTO",
        lastMessageAt: new Date("2026-08-20T12:00:00Z"),
        ...SUJEIRA_CLINICA,
      },
    ]),
  },
};

vi.mock("@repo/db", () => ({
  withTenant: (_tenantId: string, fn: (tx: unknown) => Promise<unknown>) => fn(tx),
}));
vi.mock("@/lib/ai-quota", () => ({
  getAiQuota: vi.fn().mockResolvedValue({ used: 12, limit: 50, exhausted: false }),
  getImportsQuota: vi.fn().mockResolvedValue({ used: 1, limit: 10, exhausted: false }),
}));
vi.mock("@/lib/entitlements", () => ({ entitlementLimit: vi.fn().mockResolvedValue(4) }));
vi.mock("@/lib/billing", () => ({ countMedicoSeats: vi.fn().mockResolvedValue(3) }));

const data = await import("./data");

const ctx = { tenantId: "t1", userId: "u1" };

/** Junta toda chave que aparece no objeto, em qualquer profundidade. */
function chavesProfundas(valor: unknown, achadas = new Set<string>()): Set<string> {
  if (Array.isArray(valor)) {
    for (const item of valor) chavesProfundas(item, achadas);
  } else if (valor && typeof valor === "object" && !(valor instanceof Date)) {
    for (const [chave, dentro] of Object.entries(valor)) {
      achadas.add(chave);
      chavesProfundas(dentro, achadas);
    }
  }
  return achadas;
}

/** Cada leitura, com o argumento que ela espera. */
const LEITURAS: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
  ["lerResumoDaAgenda", () => data.lerResumoDaAgenda(ctx, { de: "2026-08-21", ate: "2026-08-21", profissionalId: null })],
  ["buscarPacientes", () => data.buscarPacientes(ctx, { termo: "maria", incluirArquivados: null })],
  ["lerFichaDoPaciente", () => data.lerFichaDoPaciente(ctx, { pacienteId: "p1" })],
  ["lerPendenciasDeRevisao", () => data.lerPendenciasDeRevisao(ctx)],
  ["lerResumoFinanceiro", () => data.lerResumoFinanceiro(ctx, { periodo: "2026-08" })],
  ["lerMeuResumoFinanceiro", () => data.lerMeuResumoFinanceiro(ctx, { periodo: "2026-08" })],
  ["lerContasAVencer", () => data.lerContasAVencer(ctx, { dias: 7 })],
  ["lerMeusChamados", () => data.lerMeusChamados(ctx, { apenasAbertos: null })],
  ["lerEstadoDoPlano", () => data.lerEstadoDoPlano(ctx)],
];

describe("camada de leitura do assistente", () => {
  it("nenhuma leitura devolve campo clínico @spec:AC-3.2.6", async () => {
    for (const [nome, rodar] of LEITURAS) {
      const chaves = chavesProfundas(await rodar());
      for (const proibido of LISTA_NEGRA) {
        expect(
          chaves.has(proibido),
          `${nome} devolveu o campo "${proibido}". Conteúdo clínico não sai de ` +
            "ferramenta do assistente (D103, invariante 3 do AGENTS.md): ele só " +
            "sai por apps/web/lib/clinical-access.ts, e o consentimento do " +
            "paciente cobriu a estruturação do prontuário dele, não uma segunda " +
            "ida ao provedor de LLM para responder pergunta de outra pessoa.",
        ).toBe(false);
      }
    }
  });

  it("todo resultado de leitura traz href @spec:AC-3.2.8", async () => {
    for (const [nome, rodar] of LEITURAS) {
      const resultado = await rodar();
      const itens = Array.isArray(resultado) ? resultado : [resultado];
      expect(itens.length, `${nome} não devolveu nada para conferir`).toBeGreaterThan(0);
      for (const item of itens) {
        expect(
          (item as { href?: string }).href,
          `${nome}: item sem href. Toda resposta que cita um dado leva o link da ` +
            "tela onde ele mora (D123), e o link é montado pelo executor, nunca " +
            "pelo modelo, porque link alucinado é 404 na cara do usuário.",
        ).toBeTruthy();
      }
    }
  });

  it("☠️ a agenda devolve só o PRIMEIRO nome, nunca o sobrenome", async () => {
    /*
     * Minimização (LGPD art. 6º, III): "quantos pacientes amanhã?" não precisa
     * de sobrenome nenhum, e a agenda levava o nome COMPLETO de todo o
     * intervalo. O primeiro nome cobre a voz da D125 ("uma delas é retorno da
     * Maria") e corta o resto.
     *
     * ⚠️ Esta trava NÃO é sobre o P13. A pergunta de contrato com o provedor
     * continua aberta e é dela que depende o go-live; isto reduz o volume, não
     * a natureza do dado.
     */
    const consultas = await data.lerResumoDaAgenda(ctx, {
      de: "2026-08-21",
      ate: "2026-08-21",
      profissionalId: null,
    });

    expect(consultas[0]?.paciente).toBe("Maria");
    expect(
      JSON.stringify(consultas),
      "o sobrenome atravessou a minimização",
    ).not.toContain("Aparecida");
    expect(JSON.stringify(consultas)).not.toContain("Silva");

    /* E a capacidade de desambiguar sobrevive: sem o id, duas Marias no mesmo
       dia ficariam indistinguíveis e a conversa morreria ali. */
    expect(consultas[0]?.pacienteId).toBe("p1");
  });

  it("☠️ a busca e a ficha TAMBÉM devolvem só o primeiro nome (D132)", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠️ ESTE CASO AFIRMAVA O CONTRÁRIO ATÉ 21/08/2026, e a razão de antes
     * estava escrita: "a pessoa perguntou por alguém específico, e um resultado
     * de busca sem sobrenome não serve para escolher entre homônimos".
     *
     * A D132 reverteu por um motivo que a razão antiga não cobria: com a
     * minimização valendo só para a agenda, a exposição do nome passava a
     * depender de QUAL ferramenta o modelo escolhesse para responder. A mesma
     * pergunta mandava `Maria` ou `Maria Aparecida Silva` conforme um sorteio
     * que ninguém controla nem observa.
     *
     * ☠️ O CUSTO CONTINUA REAL, e está aceito, não resolvido: com homônimos, o
     * resultado da busca fica textualmente idêntico. Quem desambigua agora é o
     * `pacienteId` mais as contagens e datas da ficha. Se um dia isto voltar a
     * doer na prática, a saída NÃO é devolver o sobrenome caladamente — é
     * reabrir a D132.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const achados = await data.buscarPacientes(ctx, { termo: "maria", incluirArquivados: null });
    expect(achados[0]?.nome).toBe("Maria");
    expect(
      JSON.stringify(achados),
      "o sobrenome atravessou a busca",
    ).not.toContain("Aparecida");
    expect(JSON.stringify(achados)).not.toContain("Silva");
    /* O id sobrevive: é ele que liga o resultado à ficha, sob o mesmo `can()`. */
    expect(achados[0]?.id).toBe("p1");

    const ficha = await data.lerFichaDoPaciente(ctx, { pacienteId: "p1" });
    expect(ficha?.nome).toBe("Maria");
    expect(JSON.stringify(ficha)).not.toContain("Aparecida");
    expect(JSON.stringify(ficha)).not.toContain("Silva");
  });

  it("☠️ NENHUMA ferramenta devolve sobrenome — é a trava que não envelhece (D132)", async () => {
    /*
     * O caso anterior nomeia duas ferramentas; este varre o conjunto. A D132 diz
     * "nenhuma ferramenta entrega nome completo ao provedor", e uma trava que
     * cite ferramentas por nome cobre as de hoje e aprova em silêncio a
     * DÉCIMA-PRIMEIRA que alguém acrescentar amanhã.
     *
     * ⚠️ A varredura é por SOBRENOME conhecido da fixture, não por "tem espaço":
     * o teste precisa reprovar quando o sobrenome vaza, e não quando um campo
     * qualquer contém espaço — que é quase todo campo de texto.
     */
    const saidas = JSON.stringify([
      await data.lerResumoDaAgenda(ctx, {
        de: "2026-08-21",
        ate: "2026-08-21",
        profissionalId: null,
      }),
      await data.buscarPacientes(ctx, { termo: "maria", incluirArquivados: null }),
      await data.lerFichaDoPaciente(ctx, { pacienteId: "p1" }),
    ]);
    expect(saidas).toContain("Maria");
    expect(saidas, "sobrenome vazou por alguma ferramenta").not.toContain("Aparecida");
    expect(saidas).not.toContain("Silva");
  });

  it("a ficha traz CONTAGEM de prontuário, não o texto", async () => {
    const ficha = await data.lerFichaDoPaciente(ctx, { pacienteId: "p1" });
    expect(ficha?.prontuariosAprovados).toBe(2);
    expect(Object.keys(ficha ?? {})).not.toContain("prontuarios");
  });

  it("paciente que o RLS não devolveu vira null, não erro", async () => {
    tx.patient.findFirst.mockResolvedValueOnce(null);
    await expect(data.lerFichaDoPaciente(ctx, { pacienteId: "x" })).resolves.toBeNull();
  });
});
