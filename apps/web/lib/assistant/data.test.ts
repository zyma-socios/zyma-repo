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
    /*
     * ☠️ RESPONDE POR JANELA, e não um valor fixo — senão o período atual e o
     * anterior voltariam IGUAIS e o teste da comparação passaria por construção
     * sem nunca provar que são duas consultas diferentes.
     *
     * O corte é agosto/2026: dentro dele é o mês atual, antes é o anterior.
     */
    groupBy: vi.fn().mockImplementation((args: { where: { competenceAt: { gte: Date } } }) => {
      const ehAtual = args.where.competenceAt.gte >= new Date("2026-08-01T00:00:00Z");
      return Promise.resolve(
        ehAtual
          ? [
              { type: "RECEITA", _sum: { amountCents: 120_000 } },
              { type: "DESPESA", _sum: { amountCents: 45_000 } },
            ]
          : [
              { type: "RECEITA", _sum: { amountCents: 200_000 } },
              { type: "DESPESA", _sum: { amountCents: 50_000 } },
            ],
      );
    }),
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
  /* `member`/`user` são da camada de AUTH, fora da RLS — por isso `prisma` cru
     na leitura, e por isso o dublê é separado do `tx`. */
  prisma: {
    member: {
      findMany: async () => [
        { userId: "d1", user: { name: "João Pedro Alves" } },
        { userId: "d2", user: { name: "Ana Souza" } },
      ],
    },
  },
}));
vi.mock("@/lib/ai-quota", () => ({
  getAiQuota: vi.fn().mockResolvedValue({ used: 12, limit: 50, exhausted: false }),
  getImportsQuota: vi.fn().mockResolvedValue({ used: 1, limit: 10, exhausted: false }),
}));
vi.mock("@/lib/entitlements", () => ({
  entitlementLimit: vi.fn().mockResolvedValue(4),
  /* O plano RESOLVIDO — sem ele a assistente não sabe responder "em que plano
     a clínica está?" e recita as franquias (a causa do AC-4.4.6 vermelho). */
  entitlements: vi.fn().mockResolvedValue({ planId: "CLINICA" }),
}));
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

/* ── B402: hora de parede, um relógio só ──────────────────────────────── */

/**
 * ☠️ O DEFEITO QUE ESTES DOIS TESTES SEGURAM (B402).
 *
 * A camada recortava a JANELA do dia no fuso da clínica e devolvia o INSTANTE
 * em UTC. O envelope, do outro lado, manda o relógio local sem marca de fuso —
 * dois relógios no mesmo prompt, e nada declarando o fuso ao modelo. Ele lia o
 * `Z` ao pé da letra: consulta das 9h em São Paulo era anunciada como 12h.
 *
 * ⚠️ TODA FIXTURE DESTE ARQUIVO GRAVA `12:00Z` DE PROPÓSITO. É 09:00 em
 * `America/Sao_Paulo`, então os números 12 e 09 são diferentes e a asserção
 * separa o certo do errado. Uma fixture em `09:00Z` faria os dois coincidirem
 * às 06:00 e o teste passaria igual sobre o código bugado — que foi exatamente
 * como o defeito atravessou 40 canárias e cinco gates.
 *
 * ⚠️ E o primeiro teste é de RUNTIME, não varredura de texto: ele olha o que
 * SAI, então pega também o campo novo que ninguém lembrou de converter e a
 * conversão feita por caminho indireto. O furo que sobra é o campo que nenhuma
 * fixture exercita — por isso a contagem mínima no fim, que reprova se as
 * leituras pararem de produzir parede.
 */
describe("todo instante sai em hora de PAREDE da clínica @spec:B402", () => {
  /** Toda string que aparece no objeto, em qualquer profundidade. */
  function stringsProfundas(valor: unknown, achadas: string[] = []): string[] {
    if (typeof valor === "string") achadas.push(valor);
    else if (Array.isArray(valor)) for (const item of valor) stringsProfundas(item, achadas);
    else if (valor && typeof valor === "object") {
      for (const dentro of Object.values(valor)) stringsProfundas(dentro, achadas);
    }
    return achadas;
  }

  const PAREDE = /^\d{2}\/\d{2}\/\d{4}( \d{2}:\d{2})?$/;

  it("nenhuma leitura devolve instante em ISO", async () => {
    let paredes = 0;

    for (const [nome, rodar] of LEITURAS) {
      for (const texto of stringsProfundas(await rodar())) {
        expect(
          texto,
          `${nome} devolveu "${texto}", que é instante em ISO. O modelo lê o "Z" ` +
            "ao pé da letra e anuncia a hora de UTC — em São Paulo, sempre +3h " +
            "(B402). Converta com `parede()`/`diaDeParede()` antes de sair daqui, " +
            "e NÃO mande as duas formas: dois relógios no prompt devolvem a " +
            "escolha ao modelo, que já mostrou qual escolhe.",
        ).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
        if (PAREDE.test(texto)) paredes += 1;
      }
    }

    /* ⚠️ ANTI-VÁCUO. Sem esta linha, uma camada que parasse de devolver data
       nenhuma passaria com louvor no teste acima. */
    expect(paredes, "nenhuma parede saiu — o teste acima passou por vácuo").toBeGreaterThanOrEqual(
      5,
    );
  });

  it("o instante gravado em 12:00Z sai como 09:00, com o dia certo", async () => {
    const agenda = await data.lerResumoDaAgenda(ctx, {
      de: "2026-08-21",
      ate: "2026-08-21",
      profissionalId: null,
    });
    expect(agenda[0]?.inicio).toBe("21/08/2026 09:00");

    const ficha = await data.lerFichaDoPaciente(ctx, { pacienteId: "p1" });
    expect(ficha?.ultimoEncontro).toBe("01/08/2026 09:00");
    expect(ficha?.proximoEncontro).toBe("01/08/2026 09:00");

    const pendencias = await data.lerPendenciasDeRevisao(ctx);
    expect(pendencias.maisAntigo).toBe("19/08/2026 09:00");

    const chamados = await data.lerMeusChamados(ctx, { apenasAbertos: null });
    expect(chamados[0]?.ultimaMensagem).toBe("20/08/2026 09:00");
  });

  it("vencimento sai só com o DIA — a hora dele é artefato de gravação", async () => {
    const contas = await data.lerContasAVencer(ctx, { dias: 7 });
    expect(contas[0]?.vence).toBe("25/08/2026");
  });
});

/* ── AC-4.4.7: o comparativo que a Gestão precisa para não inventar ────── */

/**
 * ☠️ ESTA LEITURA DEVOLVIA UM PERÍODO SÓ, e o `AC-4.4.7` pedia que a resposta de
 * ADMIN citasse comparação com o mês anterior.
 *
 * O modelo nunca recebia o número de julho. Sobravam duas saídas: chamar a
 * ferramenta uma SEGUNDA vez (o schema aceita, mas nada no prompt manda) ou
 * **inventar**. A segunda é a classe do horário alucinado, com dinheiro.
 *
 * Decisão do dono em 22/08/2026: a ferramenta passa a entregar o dado.
 */
describe("o resumo financeiro traz o período anterior", () => {
  it("@spec:AC-4.4.7 ☠️ devolve o mês anterior, com o rótulo pronto para citar", async () => {
    const r = await data.lerResumoFinanceiro(ctx, { periodo: "2026-08" });
    expect(r.receitaCents).toBe(120_000);
    expect(r.anterior).not.toBeNull();
    /* ⚠️ Números DIFERENTES: se o dublê devolvesse o mesmo para as duas janelas,
       este caso passaria sem provar que houve duas consultas. */
    expect(r.anterior?.receitaCents).toBe(200_000);
    expect(r.anterior?.saldoCents).toBe(150_000);
    expect(r.anterior?.rotulo).toBe("julho");
  });

  it("@spec:AC-4.4.7 a virada de ANO não vira mês 0 — dezembro do ano anterior", async () => {
    const r = await data.lerResumoFinanceiro(ctx, { periodo: "2026-01" });
    expect(r.anterior?.rotulo).toBe("dezembro");
  });

  it("@spec:AC-4.4.7 intervalo compara com janela do MESMO tamanho, não com o mês", async () => {
    /*
     * "Como foi a semana?" comparado com o mês passado não responderia nada. O
     * rótulo aqui é genérico de propósito: não existe nome para "a semana
     * passada" que sirva para todo intervalo.
     */
    const r = await data.lerResumoFinanceiro(ctx, {
      periodo: { de: "2026-08-10", ate: "2026-08-16" },
    });
    expect(r.anterior).not.toBeNull();
    expect(r.anterior?.rotulo).toBe("o período anterior");
  });

  it("@spec:AC-4.4.7 ☠️ período inválido devolve `anterior: null` — ausência NÃO é zero", async () => {
    /*
     * A `voz.md` manda parar de comparar quando o `anterior` vem vazio. Se aqui
     * saísse `{0,0,0}`, a assistente diria "zero em julho" sobre um mês que
     * ninguém consultou — que é a invenção com outra roupa.
     */
    const r = await data.lerResumoFinanceiro(ctx, { periodo: "sem-sentido" });
    expect(r.anterior).toBeNull();
  });

  it("@spec:AC-4.4.7 ☠️ o `meu_resumo_financeiro` NÃO ganha comparativo — a D125 modula assim", async () => {
    /*
     * O AC-4.4.7 pede que ADMIN compare e MEDICO não. Com o dado ausente do lado
     * do profissional, a modulação deixa de depender do prompt: ela passa a
     * estar no que cada um CONSEGUE VER. Prompt não é trava; ausência de dado é.
     */
    const meu = await data.lerMeuResumoFinanceiro(ctx, { periodo: "2026-08" });
    expect(Object.keys(meu)).not.toContain("anterior");
  });
});

/* ── B410: a assistente precisa saber QUEM atende, não só o id ─────────── */

describe("a agenda diz o NOME de quem atende", () => {
  it("@spec:AC-4.4.4 ☠️ devolve o primeiro nome do profissional, não só o id", async () => {
    /*
     * Sem isto ela tinha ids sem gente. Perguntada "quantas consultas o Dr.
     * João fez esse mês?", narrou a própria encanação ("o parâmetro
     * profissionalId veio null") e PEDIU O ID a uma recepcionista — pergunta sem
     * resposta possível. É a B410, e o jargão era o sintoma.
     */
    const agenda = await data.lerResumoDaAgenda(ctx, {
      de: "2026-08-21",
      ate: "2026-08-21",
      profissionalId: null,
    });
    expect(agenda[0]?.profissional).toBe("João");
    /* O id continua ali: é ele que desambigua homônimo. */
    expect(agenda[0]?.profissionalId).toBe("d1");
  });

  it("primeiro nome também aqui — a régua da D132 vale para o profissional", async () => {
    const agenda = await data.lerResumoDaAgenda(ctx, {
      de: "2026-08-21",
      ate: "2026-08-21",
      profissionalId: null,
    });
    expect(JSON.stringify(agenda)).not.toContain("Pedro");
    expect(JSON.stringify(agenda)).not.toContain("Alves");
  });
});

/* ── AC-4.4.6: a resposta de 3 parágrafos era um NOME faltando ─────────── */

describe("o estado do plano diz o NOME do plano", () => {
  it("@spec:AC-4.4.6 ☠️ devolve o rótulo, não só as franquias", async () => {
    /*
     * Perguntada "em que plano a clínica está?", ela recebia assentos e
     * franquias e NENHUM nome. Descrevia o plano recitando tudo o que tinha:
     * 315 caracteres onde cabiam 60, e o AC-4.4.6 reprovava por tamanho.
     *
     * ⚠️ Terceira vez que a mesma causa aparece neste sprint (B402, B410, esta):
     * a ferramenta não devolve aquilo sobre o que a pergunta É, e ela improvisa.
     */
    const estado = await data.lerEstadoDoPlano(ctx);
    expect(estado.plano).toBe("Clínica");
  });

  it("sem assinatura resolvida, `plano` é null — ausência é resposta", async () => {
    const { entitlements } = await import("@/lib/entitlements");
    vi.mocked(entitlements).mockResolvedValueOnce({ planId: null } as never);
    expect((await data.lerEstadoDoPlano(ctx)).plano).toBeNull();
  });
});
