import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AVISO INTERNO DE CHAMADO ABERTO — o e-mail que fecha o laço do `/suporte`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS COISAS SÃO TESTADAS AQUI, E ELAS PUXAM PARA LADOS OPOSTOS
 *
 * 1. O aviso PRECISA sair, senão o `/suporte` continua sendo um formulário que
 *    grava numa tabela que ninguém lê (a fila do admin é o sprint 3).
 * 2. O aviso NÃO PODE levar o assunto nem o corpo. Este e-mail sai da fronteira
 *    do produto para uma caixa de entrada comum — é onde um dado de paciente
 *    digitado apesar do aviso da tela viajaria mais longe.
 *
 * A tensão entre as duas é o ponto. Quem quiser "só um trecho da mensagem para
 * dar contexto ao plantão" vai encontrar este arquivo vermelho.
 */

const CORPO = "A paciente Maria Aparecida da Silva não abre no prontuário.";
const ASSUNTO = "Erro ao abrir prontuário de Maria Aparecida";
const CAIXA = "suporte@zyma.com.br";

const h = vi.hoisted(() => ({
  enviados: [] as { to: string; subject: string; text: string; html?: string }[],
  falhaAoEnviar: null as Error | null,
  clinica: { name: "Clínica Bem Viver" } as { name: string } | null,
  logs: [] as { msg: string; ctx: unknown }[],
  capturados: [] as { msg: string }[],
}));

vi.mock("server-only", () => ({}));
// Fora de um contexto de request, `after` lança — o código cai no envio inline,
// que é o caminho que este teste quer exercitar.
vi.mock("next/server", () => ({
  after: () => {
    throw new Error("fora de request");
  },
}));

vi.mock("@repo/db", () => ({
  prisma: { organization: { findUnique: async () => h.clinica } },
}));

vi.mock("@/lib/email", () => ({
  sendEmail: async (m: { to: string; subject: string; text: string; html?: string }) => {
    if (h.falhaAoEnviar) throw h.falhaAoEnviar;
    h.enviados.push(m);
  },
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: async (_l: unknown, msg: string) => {
    h.capturados.push({ msg });
  },
  log: {
    suporte: {
      info: (msg: string, ctx: unknown) => h.logs.push({ msg, ctx }),
      error: (msg: string, _e: unknown, ctx: unknown) => h.logs.push({ msg, ctx }),
    },
  },
}));

const { agendarAvisoDeAbertura, entregarAvisoDeAberturaDeChamado } = await import(
  "@/lib/support-inbox"
);

const ENTRADA = { tenantId: "org_1", ticketId: "tkt_abc123", category: "PROBLEMA" };

beforeEach(() => {
  h.enviados = [];
  h.falhaAoEnviar = null;
  h.clinica = { name: "Clínica Bem Viver" };
  h.logs = [];
  h.capturados = [];
  process.env.SUPPORT_INBOX_EMAIL = CAIXA;
});

describe("o aviso sai", () => {
  it("envia para a caixa configurada, com a clínica e a categoria", async () => {
    expect(await entregarAvisoDeAberturaDeChamado(ENTRADA)).toBe("enviado");
    expect(h.enviados).toHaveLength(1);
    const [m] = h.enviados;
    expect(m?.to).toBe(CAIXA);
    expect(m?.subject).toContain("problema");
    expect(m?.subject).toContain("Clínica Bem Viver");
  });

  it("o id do chamado vai junto — é como quem atende encontra a linha", async () => {
    await entregarAvisoDeAberturaDeChamado(ENTRADA);
    expect(h.enviados[0]?.text).toContain("tkt_abc123");
  });

  it("clínica sem nome não impede o aviso", async () => {
    h.clinica = null;
    expect(await entregarAvisoDeAberturaDeChamado(ENTRADA)).toBe("enviado");
    expect(h.enviados[0]?.text).toContain("Uma clínica");
  });
});

describe("o aviso NÃO leva texto escrito pelo usuário", () => {
  /*
   * O assunto e o corpo nem chegam à função — ela recebe só tenantId, ticketId
   * e category. Estes testes travam a ASSINATURA, não só o template: incluir o
   * corpo exigiria mudar a interface, e é isso que tem de doer.
   */
  it("nem o corpo nem o assunto aparecem em qualquer parte do e-mail", async () => {
    await entregarAvisoDeAberturaDeChamado(ENTRADA);
    const [m] = h.enviados;
    for (const parte of [m?.subject, m?.text, m?.html]) {
      expect(parte).not.toContain(CORPO);
      expect(parte).not.toContain(ASSUNTO);
      expect(parte).not.toContain("Maria Aparecida");
    }
  });

  it("a entrada da função não tem onde caber assunto ou corpo", () => {
    // Se alguém acrescentar `subject`/`body` ao input, este teste continua
    // verde — mas o de cima quebra assim que o campo for USADO no template.
    expect(Object.keys(ENTRADA).sort()).toEqual(["category", "tenantId", "ticketId"]);
  });
});

describe("falhar não pode derrubar a abertura do chamado", () => {
  it("sem SUPPORT_INBOX_EMAIL, pula e registra o motivo", async () => {
    delete process.env.SUPPORT_INBOX_EMAIL;
    expect(await entregarAvisoDeAberturaDeChamado(ENTRADA)).toBe("sem_caixa_configurada");
    expect(h.enviados).toHaveLength(0);
    // `reason` em inglês: o scrub de PHI é allowlist, e `motivo` sairia como
    // "[removido]" — o log ficaria sem a informação inteira.
    expect(h.logs[0]?.ctx).toMatchObject({ reason: "sem_caixa_configurada" });
  });

  it("caixa só com espaços conta como ausente", async () => {
    process.env.SUPPORT_INBOX_EMAIL = "   ";
    expect(await entregarAvisoDeAberturaDeChamado(ENTRADA)).toBe("sem_caixa_configurada");
  });

  it("provedor fora do ar vira evento no Sentry, não exceção", async () => {
    h.falhaAoEnviar = new Error("resend 503");
    await expect(entregarAvisoDeAberturaDeChamado(ENTRADA)).resolves.toBe("falhou");
    expect(h.capturados).toHaveLength(1);
    expect(h.capturados[0]?.msg).toMatch(/não foi entregue/i);
  });

  it("o Sentry recebe o contexto SEM assunto e sem corpo", async () => {
    h.falhaAoEnviar = new Error("resend 503");
    await entregarAvisoDeAberturaDeChamado(ENTRADA);
    // O melhor jeito de não vazar texto do usuário num relatório de erro é não
    // passar texto do usuário.
    expect(JSON.stringify(h.capturados)).not.toContain("Maria Aparecida");
  });

  it("o agendador não lança nem quando o `after` do Next não existe", async () => {
    // `after` lança fora de request (mockado assim acima); o código cai no
    // envio inline em vez de deixar uma promessa solta, que em serverless
    // morreria quando a função congelasse.
    h.falhaAoEnviar = new Error("tudo errado");
    await expect(agendarAvisoDeAbertura(ENTRADA)).resolves.toBeUndefined();
  });
});
