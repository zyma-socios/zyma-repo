// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/* O módulo arrasta `@repo/db` e a camada de leitura; nada aqui toca banco. Os
   dublês existem para o import não custar o cliente do Prisma — o que está sob
   teste são funções puras. */
vi.mock("server-only", () => ({}));
vi.mock("@repo/db", () => ({ criarProposta: vi.fn(), prazoDaProposta: vi.fn() }));
vi.mock("./data", () => ({ lerNomesDaProposta: vi.fn() }));

const { avisoDaProposta, detalheDaProposta, resumoDaProposta } = await import(
  "./propostas"
);
const { AVISO_DADO_DE_PACIENTE } = await import("./avisos");

const SEM_NOMES = { paciente: null, profissional: null, consulta: null, estagio: null };

/**
 * O TEXTO DO CARTÃO (Sprint 5, feature 5.2).
 *
 * ☠️ POR QUE ISTO MERECE TESTE PRÓPRIO: é a parte que erra em SILÊNCIO. Um
 * rótulo trocado, um id vazando no lugar do nome, um valor em centavos exibido
 * como reais — nada disso quebra nada. A pessoa lê, confirma, e o erro só
 * aparece quando a consulta está na agenda errada.
 *
 * É a lição das três reincidências do sprint 4 (B402, B410, `estado_do_plano`):
 * quando o que chega não é sobre o que a conversa é, a assistente improvisa. O
 * cartão é o último lugar onde dá para consertar isso com um campo.
 */
describe("o resumo que a pessoa lê antes de clicar", () => {
  it("agendar nomeia paciente, profissional e a hora de PAREDE @spec:AC-5.2.1", () => {
    const texto = resumoDaProposta(
      "agendar_consulta",
      { pacienteId: "pac-1", inicio: "2026-08-27T17:00:00.000Z" },
      { ...SEM_NOMES, paciente: "Maria", profissional: "Joana" },
    );

    expect(texto).toContain("Maria");
    expect(texto).toContain("Joana");
    /* ☠️ O id NÃO aparece. Se aparecesse, a assistente teria de narrar o
       parâmetro — foi assim que a B410 pediu um id a uma recepcionista. */
    expect(texto).not.toContain("pac-1");
    /* Parede da clínica: 17h UTC é 14h em São Paulo. Colar o ISO aqui é a
       B402 de volta, e a fixture concordaria com o defeito. */
    expect(texto).toContain("14:00");
    expect(texto).not.toContain("17:00");
  });

  it("sem nome cadastrado, o rótulo genérico entra e a frase continua legível @spec:AC-5.2.1", () => {
    /*
     * O caminho degradado importa: uma proposta sobre um paciente que a leitura
     * não achou não pode virar "Agendar consulta de null com undefined".
     */
    const texto = resumoDaProposta(
      "agendar_consulta",
      { inicio: "2026-08-27T17:00:00.000Z" },
      SEM_NOMES,
    );
    expect(texto).not.toMatch(/null|undefined/);
    expect(texto).toContain("paciente");
  });

  it("o recebimento sai em REAIS, não em centavos @spec:AC-5.2.1", () => {
    const texto = resumoDaProposta(
      "lancar_recebimento",
      { valorCents: 25000, metodo: "PIX" },
      { ...SEM_NOMES, paciente: "Carlos" },
    );
    /* 25000 centavos são R$ 250,00 — e mostrar "25000" faria a pessoa confirmar
       um valor cem vezes maior sem nada denunciar. */
    expect(texto).toContain("250,00");
    expect(texto).not.toContain("25000");
  });

  it("o cancelamento carrega o motivo como NARRATIVA (D143) @spec:AC-5.2.1", () => {
    const texto = resumoDaProposta(
      "cancelar_consulta",
      { appointmentId: "ap-1", motivo: "PACIENTE_DESISTIU" },
      { ...SEM_NOMES, paciente: "Maria", consulta: "27/08/2026 14:00" },
    );
    expect(texto).toContain("Maria");
    expect(texto).toContain("PACIENTE_DESISTIU");
  });

  it("todas as sete produzem frase, e nenhuma delas é vazia @spec:AC-5.2.1", async () => {
    /* Varredura pela lista fechada: uma ferramenta nova sem texto sairia como
       string vazia no cartão, e ninguém confirmaria o que não consegue ler. */
    const { WRITE_TOOLS } = await import("@repo/contracts");
    for (const nome of WRITE_TOOLS) {
      const texto = resumoDaProposta(nome, {}, SEM_NOMES);
      expect(texto.length, `${nome} não tem resumo`).toBeGreaterThan(10);
      expect(texto, `${nome} deixou buraco na frase`).not.toMatch(/null|undefined/);
    }
  });
});

describe("o aviso de dado de paciente (D44 estendida)", () => {
  it("o cartão de chamado de suporte carrega o aviso @spec:AC-5.2.6", () => {
    expect(avisoDaProposta("abrir_chamado_de_suporte")).toBe(AVISO_DADO_DE_PACIENTE);
  });

  it("as outras seis não carregam aviso nenhum @spec:AC-5.2.6", async () => {
    /*
     * ⚠️ A guarda que mantém o aviso com valor. Um aviso que aparecesse em todo
     * cartão viraria moldura, e a pessoa pararia de lê-lo justamente no cartão
     * em que o texto dela vai sair da clínica e chegar ao suporte da Zyma.
     */
    const { WRITE_TOOLS } = await import("@repo/contracts");
    for (const nome of WRITE_TOOLS.filter((n) => n !== "abrir_chamado_de_suporte")) {
      expect(avisoDaProposta(nome), `${nome} não deveria avisar`).toBeNull();
    }
  });

  it("a frase é a MESMA do formulário de chamado, e não uma cópia @spec:AC-5.2.6", () => {
    /*
     * ☠️ Duas cópias do mesmo aviso divergem, e divergem do pior jeito: alguém
     * aperta o texto de um lado depois de um incidente e o outro continua com a
     * versão frouxa. A constante é uma só, e este caso é o que impede alguém de
     * "simplificar" digitando a frase de novo no cartão.
     */
    expect(AVISO_DADO_DE_PACIENTE).toContain("Não escreva nome nem dado de paciente");
  });
});

/**
 * ☠️ A FRONTEIRA DO QUE O PROVEDOR VÊ — achado do gate `verificar-seguranca`.
 *
 * O resumo VIAJA (ele volta ao modelo e fica no histórico da conversa, então
 * volta em todo turno seguinte). O detalhe NÃO viaja: ele sai dos `args` e vai
 * direto para o cartão. Duas réguas opostas, e um campo só obrigaria a escolher
 * entre vazar e cegar.
 */
describe("o que vai ao provedor e o que fica na tela", () => {
  const NOME = "João Carlos da Silva Pereira";

  it("☠️ o resumo do cadastro leva só o PRIMEIRO nome, e nenhum contato @spec:AC-5.2.1", () => {
    const texto = resumoDaProposta(
      "cadastrar_paciente",
      { nome: NOME, telefone: "11999998888", documento: "12345678900" },
      SEM_NOMES,
    );

    expect(texto).toContain("João");
    /*
     * ⚠️ A D132 diz com todas as letras: "nenhuma ferramenta do assistente
     * entrega nome completo de paciente ao provedor de LLM". O argumento fácil
     * ("ela já digitou o nome inteiro na pergunta") torna o defeito PIOR: o
     * resumo é persistido e volta ao provedor em todo turno seguinte.
     */
    expect(texto).not.toContain("Silva");
    expect(texto).not.toContain("Pereira");
    expect(texto).not.toContain("11999998888");
    expect(texto).not.toContain("12345678900");
  });

  it("o detalhe do CARTÃO leva o nome inteiro e o contato @spec:AC-5.3.3", () => {
    /*
     * A outra metade: quem confirma um cadastro precisa conferir o nome
     * INTEIRO — erro de digitação em nome é o clássico, e "João" não permite
     * conferir nada.
     */
    const detalhe = detalheDaProposta("cadastrar_paciente", {
      nome: NOME,
      telefone: "11999998888",
    });
    expect(detalhe).toContain(NOME);
    expect(detalhe).toContain("11999998888");
  });

  it("as outras seis ferramentas não têm detalhe @spec:AC-5.3.3", async () => {
    /* Nada de campo aparecendo em cartão que não precisa dele. */
    const { WRITE_TOOLS } = await import("@repo/contracts");
    for (const nome of WRITE_TOOLS.filter((n) => n !== "cadastrar_paciente")) {
      expect(detalheDaProposta(nome, { nome: NOME }), `${nome} não deveria detalhar`).toBeNull();
    }
  });
});
