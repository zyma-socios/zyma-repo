// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * AS SUPERFÍCIES QUE O SPRINT 6 CRIOU (feature 6.1, D145/D147).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O ALVO Nº 1 DESTE ARQUIVO É A SEGUNDA TRAVA DA `dashboard.kpis`
 *
 * Ela é a única superfície com DUAS decisões de exposição: o `can()` do
 * registro, que é o par declarado, e um recorte por papel DENTRO do resolvedor,
 * que esconde o caixa de quem não tem `financeiro:read_all` (D147). A segunda
 * não é coberta por nenhuma trava do registro, e apagá-la não deixa o `can()`
 * vermelho — o pedido continua sendo aceito, só passa a devolver dinheiro para
 * quem a própria tela esconde o cartão.
 *
 * ⚠️ Por isso as asserções são sobre o TEXTO RESOLVIDO, papel por papel, e não
 * sobre "o resolvedor foi chamado". A prova de que elas mordem está no fim do
 * arquivo, por mutação.
 */

const lerKpisDoPainel = vi.hoisted(() => vi.fn());
const lerFunilDePacientes = vi.hoisted(() => vi.fn());

vi.mock("@repo/db", () => ({ withTenant: vi.fn() }));
vi.mock("@/lib/ai-quota", () => ({ getAiQuota: vi.fn(), getImportsQuota: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ entitlementLimit: vi.fn() }));
vi.mock("@/lib/billing", () => ({ countMedicoSeats: vi.fn() }));
vi.mock("./data", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lerKpisDoPainel,
  lerFunilDePacientes,
}));

const { IDS_REGISTRADOS, resolverContexto } = await import("./surfaces");
const { IDS_DE_SUPERFICIE, PARES_DE_SUPERFICIE } = await import("@repo/contracts");

/*
 * ⚠️ SEM ISTO OS CASOS DE `toHaveBeenCalledWith` MENTEM. O dublê é de módulo e
 * acumula chamadas entre casos: um `not.toHaveBeenCalled()` no fim do arquivo
 * reprovaria por causa dos casos ANTERIORES, e — pior — um
 * `toHaveBeenCalledWith` passaria por uma chamada de outro caso mesmo que o
 * caso atual não chamasse nada.
 */
beforeEach(() => {
  vi.clearAllMocks();
});

const gestao = { tenantId: "t1", userId: "u1", memberRole: "ADMIN" };
const medico = { tenantId: "t1", userId: "u2", memberRole: "MEDICO" };
const recepcao = { tenantId: "t1", userId: "u3", memberRole: "SECRETARIA" };

/**
 * O que o leitor devolveria. ⚠️ O `caixaDeHojeCents` vem SEMPRE preenchido de
 * propósito: se o dublê já devolvesse `null` para quem não pode ver, ele estaria
 * fazendo o trabalho que o resolvedor deve fazer, e o teste concordaria com o
 * defeito. Quem decide o recorte é o código sob teste, não a fixture.
 */
function kpisCrus() {
  return {
    caixaDeHojeCents: 4200,
    faltasHoje: 2,
    pacientes: 130,
    consultasNaSemana: 41,
    consultasAgendadas: 12,
    rascunhosParaRevisar: 3,
    documentadasNaSemana: 7,
    prontuariosAssinados: 88,
    href: "/",
  };
}

describe("as quatro superfícies do critério existem (AC-6.1.1)", () => {
  it("@spec:AC-6.1.1 as quatro estão no registro do servidor", () => {
    for (const id of [
      "dashboard.kpis",
      "financeiro.resumo",
      "agenda.dia",
      "pacientes.funil",
    ]) {
      expect(IDS_REGISTRADOS).toContain(id);
    }
  });

  it("@spec:AC-6.1.1 ☠️ o registro e a tabela de pares batem NOS DOIS SENTIDOS", () => {
    /*
     * ☠️ O TIPO SÓ FECHA UM DOS LADOS. `definirSuperficie(id, ...)` recebe
     * `SuperficieId`, então registrar aqui um id sem par no contrato não
     * compila. O inverso passa liso: uma entrada em `PARES_DE_SUPERFICIE` sem
     * resolvedor compila, o botão da tela APARECE, e a rota responde 400
     * "superfície desconhecida" — um beco sem saída que nenhum tipo pega.
     *
     * Por isso a comparação é de conjunto, e não `toContain` em uma direção.
     */
    expect([...IDS_REGISTRADOS].sort()).toEqual([...IDS_DE_SUPERFICIE].sort());
  });

  it("@spec:AC-6.1.1 os pares das duas superfícies novas são os que a D147 decidiu", () => {
    expect(PARES_DE_SUPERFICIE["dashboard.kpis"]).toEqual({
      resource: "appointment",
      action: "read",
    });
    expect(PARES_DE_SUPERFICIE["pacientes.funil"]).toEqual({
      resource: "patientStage",
      action: "manage",
    });
  });
});

describe("☠️ o caixa NÃO vaza pela `dashboard.kpis` (D147, a segunda trava)", () => {
  it("@spec:AC-6.1.3 a gestão vê o caixa, porque tem `financeiro:read_all`", async () => {
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    const r = await resolverContexto(gestao, { id: "dashboard.kpis", params: {} });

    expect(r.ok).toBe(true);
    expect(r.ok && r.texto).toContain("caixa de hoje");
    expect(r.ok && r.texto).toContain("R$ 42,00");
    /* E o leitor foi chamado COM a permissão ligada, que é o que faz a query
       rodar em vez de o valor ser descartado depois de lido. */
    expect(lerKpisDoPainel).toHaveBeenCalledWith(
      expect.objectContaining({ memberRole: "ADMIN" }),
      { caixa: true, prontuario: true },
    );
  });

  it("@spec:AC-6.1.1 ☠️ os OITO KPIs da faixa chegam inteiros a quem pode ver todos", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DO SENSOR DE DISCRIMINAÇÃO, e o buraco que ele fecha é
     * do tipo que não dói: dois dos oito números podiam SUMIR do envelope sem
     * nenhum teste ficar vermelho. Os casos anteriores afirmavam a AUSÊNCIA do
     * que não pode vazar, e nenhum afirmava a PRESENÇA do que tem de estar lá.
     * Negar `if (k.documentadasNaSemana !== null)` deixava a suíte inteira verde
     * com a assistente recebendo seis números onde a tela mostra oito.
     *
     * ⚠️ E o estrago é o que o "Não repetir" descreve por três IDs: ferramenta
     * que não devolve aquilo sobre o que a pergunta é faz a assistente
     * IMPROVISAR. Perguntada sobre a semana, ela responderia com o que sobrou,
     * com a mesma confiança de quem tem o dado na frente.
     *
     * ⚠️ A asserção é sobre os oito, um a um, e não sobre o tamanho da lista:
     * contar partes passaria se alguém trocasse um número por outro.
     */
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    const r = await resolverContexto(gestao, { id: "dashboard.kpis", params: {} });
    const texto = r.ok ? r.texto : "";

    for (const esperado of [
      "caixa de hoje R$ 42,00",
      "2 falta(s) hoje",
      "41 consulta(s) na semana",
      "12 consulta(s) agendada(s)",
      "130 paciente(s) no cadastro",
      "3 rascunho(s) esperando revisão",
      "7 documentada(s) na semana",
      "88 prontuário(s) assinado(s)",
    ]) {
      expect(texto, esperado).toContain(esperado);
    }
    /* E a tela, para a assistente poder devolver o link (o entregável). */
    expect(texto).toContain("Tela: /");
  });

  it("@spec:AC-6.1.3 ☠️ a SECRETARIA recebe os KPIs SEM uma palavra sobre o caixa", async () => {
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    const r = await resolverContexto(recepcao, { id: "dashboard.kpis", params: {} });

    /* Ela PASSA no par declarado (`appointment:read`) — o pedido é aceito. */
    expect(r.ok).toBe(true);
    /*
     * ☠️ AS DUAS ASSERÇÕES, E A SEGUNDA É A QUE IMPORTA. Conferir só o rótulo
     * ("caixa de hoje") deixaria passar um resolvedor que trocasse a palavra e
     * mantivesse o número. O que não pode vazar é o VALOR.
     */
    expect(r.ok && r.texto).not.toContain("caixa");
    expect(r.ok && r.texto).not.toContain("42,00");
    /* E o que ela PODE ver continua lá: recorte, não recusa. */
    expect(r.ok && r.texto).toContain("2 falta(s) hoje");
  });

  it("@spec:AC-6.1.3 ☠️ e ela também não recebe NADA de prontuário", () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UMA MUTAÇÃO QUE SOBREVIVEU, e vale registrar como.
     *
     * São DOIS recortes dentro deste resolvedor, não um: o caixa
     * (`financeiro:read_all`) e as três contagens de prontuário
     * (`prontuario:read_metadata`, que a SECRETARIA não tem). Os casos acima
     * cobriam só o primeiro — trocar `if (podeVerProntuario)` por `if (true)`
     * deixava a suíte inteira VERDE, com a recepção recebendo quantos rascunhos
     * clínicos esperam revisão.
     *
     * ⚠️ Em produção não vazava, porque o leitor honra o flag e devolve `null`.
     * Mas "não vaza porque a OUTRA camada está certa" é precisamente o que uma
     * trava deveria tornar desnecessário, e um teste que não distingue as duas
     * situações não é trava. Foi a mutação que separou as duas, não a leitura.
     */
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    return resolverContexto(recepcao, { id: "dashboard.kpis", params: {} }).then((r) => {
      expect(r.ok && r.texto).not.toContain("rascunho");
      expect(r.ok && r.texto).not.toContain("documentada");
      expect(r.ok && r.texto).not.toContain("prontuário");
      /* Os números crus também não, por outro nome que seja. */
      expect(r.ok && r.texto).not.toMatch(/\b(3|7|88)\b/);
    });
  });

  it("@spec:AC-6.1.3 ☠️ a query do caixa NEM RODA para quem não pode vê-lo", async () => {
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    await resolverContexto(recepcao, { id: "dashboard.kpis", params: {} });

    /*
     * ☠️ LER E DESCARTAR NÃO É A MESMA COISA QUE NÃO LER, e é por isso que este
     * caso existe além do de cima. Com o valor já na memória, um `if` esquecido
     * num refactor futuro o coloca de volta na frase, e nenhum teste de texto
     * escrito hoje pega isso. A página diz o mesmo com outras palavras: "sem
     * ela, a query sequer roda e o agregado não entra no payload".
     */
    expect(lerKpisDoPainel).toHaveBeenCalledWith(expect.anything(), {
      caixa: false,
      prontuario: false,
    });
  });

  it("@spec:AC-6.1.3 o MEDICO vê prontuário mas não o caixa — os dois recortes são independentes", async () => {
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    const r = await resolverContexto(medico, { id: "dashboard.kpis", params: {} });

    expect(lerKpisDoPainel).toHaveBeenCalledWith(expect.anything(), {
      caixa: false,
      prontuario: true,
    });
    expect(r.ok && r.texto).not.toContain("42,00");
    expect(r.ok && r.texto).toContain("3 rascunho(s) esperando revisão");
  });

  it("☠️ ausência é ausência: sem o caixa, a frase não anuncia o que ela não pode saber", async () => {
    lerKpisDoPainel.mockResolvedValue({ ...kpisCrus(), caixaDeHojeCents: null });
    const r = await resolverContexto(recepcao, { id: "dashboard.kpis", params: {} });

    /*
     * Uma frase como "caixa: sem permissão" contaria à assistente (e por ela ao
     * usuário) que existe um número que ele não pode ver. Some, e pronto.
     */
    expect(r.ok && r.texto).not.toMatch(/permiss|acesso|oculto|restrito/i);
  });
});

describe("o funil de pacientes (AC-6.1.1) recusa quem não gere o quadro", () => {
  it("@spec:AC-6.1.3 ☠️ a SECRETARIA recebe 403, e o resolvedor NÃO roda", async () => {
    lerFunilDePacientes.mockResolvedValue({ etapas: [], semEtapa: 0, href: "/pacientes" });
    const r = await resolverContexto(recepcao, { id: "pacientes.funil", params: {} });

    expect(r).toMatchObject({ ok: false, status: 403 });
    /* Recusa ANTES de ler: um 403 que já leu o dado é um 403 que já pagou o
       preço, e num resolvedor com efeito seria pior que isso. */
    expect(lerFunilDePacientes).not.toHaveBeenCalled();
  });

  it("@spec:AC-6.1.1 a gestão recebe as etapas com a contagem de cada uma", async () => {
    lerFunilDePacientes.mockResolvedValue({
      etapas: [
        { nome: "Novo", total: 4 },
        { nome: "Em tratamento", total: 11 },
      ],
      semEtapa: 2,
      href: "/pacientes",
    });
    const r = await resolverContexto(gestao, { id: "pacientes.funil", params: {} });

    expect(r.ok && r.texto).toContain("Novo: 4");
    expect(r.ok && r.texto).toContain("Em tratamento: 11");
    expect(r.ok && r.texto).toContain("sem etapa: 2");
  });

  it("☠️ NENHUM NOME DE PACIENTE sai daqui (D132) — só a forma da distribuição", async () => {
    lerFunilDePacientes.mockResolvedValue({
      etapas: [{ nome: "Novo", total: 1 }],
      semEtapa: 0,
      href: "/pacientes",
    });
    const r = await resolverContexto(gestao, { id: "pacientes.funil", params: {} });

    /*
     * A tela carrega até mil pacientes para desenhar o quadro. Se um dia
     * alguém "melhorar" o resolvedor devolvendo quem está em cada coluna, o
     * cadastro inteiro da clínica passa a viajar ao provedor em TODO turno
     * seguinte. O contrato é contagem.
     */
    expect(r.ok && r.texto).toMatch(/^Funil de pacientes\. Novo: 1\. Tela: \/pacientes$/);
  });
});

describe("☠️ o texto da superfície tem TETO antes de virar prompt (gate de segurança)", () => {
  it("uma clínica com centenas de etapas não empurra o envelope inteiro ao provedor", async () => {
    /*
     * ☠️ ACHADO DO GATE `verificar-seguranca:full`. O campo `mensagem` da rota
     * tem `.max(2_000)` porque "um cliente pode empurrar megabytes para dentro
     * do prefixo do provedor, que cobra por token". O texto da superfície ia
     * para o MESMO prompt, pela porta ao lado, sem teto.
     *
     * ⚠️ O NÚMERO SEMEADO É REALISTA NO LIMITE, não absurdo: 300 colunas de 40
     * caracteres (o teto do `StageNameSchema`). Nada no produto impede uma
     * clínica de criar isso, e nada impedia o resultado de virar prompt.
     */
    lerFunilDePacientes.mockResolvedValue({
      etapas: Array.from({ length: 300 }, (_, i) => ({
        nome: `Etapa ${String(i).padStart(35, "x")}`,
        total: i,
      })),
      semEtapa: 0,
      href: "/pacientes",
    });
    const r = await resolverContexto(gestao, { id: "pacientes.funil", params: {} });

    expect(r.ok).toBe(true);
    const texto = r.ok ? r.texto : "";
    /* O teto é 2000; a marca de corte é o que sobra além dele. */
    expect(texto.length).toBeLessThan(2_150);
    /*
     * ☠️ E ELE DIZ QUE CORTOU. Cortar em silêncio faria o modelo concluir que
     * viu o funil inteiro e responder sobre uma distribuição que não existe —
     * a mesma família do improviso que o "Não repetir" lista por três IDs.
     */
    expect(texto).toContain("cortado");
  });

  it("o que cabe no teto passa INTEIRO, sem marca de corte", async () => {
    /* A guarda anti-vácuo: um teto que cortasse sempre também passaria no caso
       de cima, e estragaria as cinco superfícies existentes. */
    lerFunilDePacientes.mockResolvedValue({
      etapas: [
        { nome: "Novo", total: 4 },
        { nome: "Em tratamento", total: 11 },
      ],
      semEtapa: 2,
      href: "/pacientes",
    });
    const r = await resolverContexto(gestao, { id: "pacientes.funil", params: {} });

    expect(r.ok && r.texto).not.toContain("cortado");
    expect(r.ok && r.texto).toContain("Em tratamento: 11");
  });
});

describe("`params` estrito continua estrito nas superfícies novas (AC-3.3.3)", () => {
  it("@spec:AC-6.1.2 ☠️ número da tela mandado como `params` é REPROVADO, não ignorado", async () => {
    lerKpisDoPainel.mockResolvedValue(kpisCrus());
    /*
     * ☠️ ESTE É O LADO SERVIDOR DO `AC-6.1.2`. O cliente não é trava: quem
     * garante que um número enfiado no envelope não vira contexto é o
     * `.strict()` daqui. Sem ele o Zod IGNORA o campo em silêncio, e "ignorado"
     * e "descartado" só parecem a mesma coisa até alguém ler o objeto cru.
     */
    const r = await resolverContexto(gestao, {
      id: "dashboard.kpis",
      params: { caixaDeHojeCents: 999_999 },
    });

    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(lerKpisDoPainel).not.toHaveBeenCalled();
  });
});
