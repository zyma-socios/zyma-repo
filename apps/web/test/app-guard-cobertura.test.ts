import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * COBERTURA DAS DUAS PORTAS DO APP — a trava que existe porque a mesma falha
 * aconteceu DUAS VEZES (B79).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O PADRÃO QUE ESTE ARQUIVO EXISTE PARA QUEBRAR
 *
 * O `apps/web` tem DUAS portas de entrada, e elas são fáceis de confundir com
 * uma:
 *
 *   • `requireAppContext` .. páginas e server actions. Redireciona.
 *   • `getApiContext` ...... rotas de API. Devolve 403.
 *
 * Cada bloqueio novo entrou na primeira e esqueceu a segunda:
 *
 *   1. ASSENTO INATIVO (Épico 21) — o comentário em `app-context.ts` conta que
 *      um médico desativado continuava cunhando token do Deepgram e lendo o
 *      stream da consulta pela porta de API.
 *   2. CLÍNICA SUSPENSA (sprint 8, D66) — MESMO furo, MESMAS rotas, um épico
 *      depois. E aqui foi pior: como `pause_collection` não muda o status da
 *      assinatura no Stripe, o gate de cobrança também deixava passar, então a
 *      clínica suspensa consumia ASR e IA com a cobrança pausada.
 *
 * A lição já estava escrita no código quando o defeito se repetiu — prova de que
 * comentário não segura padrão. Uma TABELA que reprova quando uma célula fica
 * vazia segura: quem acrescentar um bloqueio novo é obrigado a declarar o que
 * cada porta faz com ele, e o teste falha se ele não fizer.
 *
 * ⚠️ COMO ACRESCENTAR UM BLOQUEIO NOVO: some uma linha em `BLOQUEIOS` com o
 * estado que o dispara e o que cada porta deve responder. Se a porta não trata,
 * o teste reprova — e é isso que se quer. NÃO marque `paginas`/`api` como
 * `"passa"` para o teste ficar verde: aí você está registrando um furo, com
 * assinatura.
 */

const h = vi.hoisted(() => ({
  sessao: null as
    | {
        user: { id: string; name: string; email: string };
        session: { activeOrganizationId: string | null };
      }
    | null,
  membership: null as { role: string; seatState: string } | null,
  org: null as { id: string; name: string } | null,
  suspensao: null as { id: string } | null,
  gateDeCobranca: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`REDIRECT:${destino}`);
  },
}));

vi.mock("@repo/db", () => ({
  prisma: {
    member: { findFirst: async () => h.membership },
    organization: { findUnique: async () => h.org },
    tenantSuspension: { findFirst: async () => h.suspensao },
  },
}));

vi.mock("@/lib/tenant", () => ({ getSession: async () => h.sessao }));

vi.mock("@/lib/billing", () => ({
  enforceSubscriptionGate: async () => {
    h.gateDeCobranca += 1;
    throw new Error("REDIRECT:/ajustes/cobranca");
  },
}));

const { requireAppContext, getApiContext } = await import("@/lib/app-context");

/** O estado que dispara o bloqueio, e o que cada porta deve fazer com ele. */
/**
 * ⚠️ B98 — EXISTE UMA TERCEIRA PORTA, E A TABELA SÓ CONHECIA DUAS.
 *
 * `app/api/calendar/[token]/route.ts` autentica por TOKEN no path: ela não passa
 * por `requireAppContext` nem por `getApiContext`. A tabela foi escrita depois
 * do B79 justamente para nenhuma porta ser esquecida, e esqueceu essa.
 *
 * A coluna `feed` obriga cada bloqueio a responder por ela — ainda que a
 * resposta seja "passa, e aqui está o porquê", que é o caso HOJE nos três. A
 * declaração é o produto: o próximo bloqueio a entrar nesta tabela não consegue
 * mais ser escrito sem alguém decidir o que a porta do calendário faz com ele.
 *
 * ⚠️ E O "PASSA" É DEFENSÁVEL, não descuido — a diferença para o B79, onde o
 * Deepgram virava produto de graça: o feed **não tem PHI** (todo `VEVENT` é
 * `SUMMARY:Consulta (Zyma)`, só horário, duração e status), não consome IA nem
 * ASR, e passa por RLS (`withFeedToken` + `withTenant`). O que uma clínica
 * suspensa continua obtendo é a própria agenda que ela já tinha, sem custo
 * marginal para nós.
 */
const BLOQUEIOS = [
  {
    nome: "assento inativo",
    origem: "Épico 21, 1.3.5",
    aplicar: () => {
      h.membership = { role: "MEDICO", seatState: "INACTIVE" };
    },
    paginas: "REDIRECT:/acesso-suspenso",
    api: 403,
    feed:
      "passa — o token é do TENANT, não do assento: o feed nem sabe qual " +
      "profissional pediu, e revogá-lo por assento inativo derrubaria a agenda " +
      "da clínica inteira",
  },
  {
    nome: "clínica suspensa",
    origem: "sprint 8, D66",
    aplicar: () => {
      h.suspensao = { id: "s1" };
    },
    paginas: "REDIRECT:/clinica-suspensa",
    api: 403,
    feed:
      "passa — decisão declarada, não descuido: o feed não tem PHI, não consome " +
      "IA nem ASR, e é a agenda que a clínica já tinha. Suspensão corta o que " +
      "custa e o que é sensível; um .ics de horários não é nenhum dos dois",
  },
  {
    nome: "assinatura inativa",
    origem: "arquitetura §10",
    aplicar: () => {
      // O dublê de `enforceSubscriptionGate` lança o redirect da tela de
      // cobrança. Na porta de API o gate equivalente é
      // `assertActiveSubscriptionApi`, chamado por rota — fora do escopo desta
      // função, e registrado como tal.
    },
    paginas: "REDIRECT:/ajustes/cobranca",
    api: null as number | null,
    feed:
      "passa — mesma razão da suspensão, e com o mesmo limite: no dia em que o " +
      "feed carregar qualquer coisa além de horário, esta linha muda antes",
  },
] as const;

beforeEach(() => {
  h.sessao = {
    user: { id: "u1", name: "Dra. Ana", email: "ana@clinica.com" },
    session: { activeOrganizationId: "t1" },
  };
  h.membership = { role: "MEDICO", seatState: "ACTIVE" };
  h.org = { id: "t1", name: "Clínica São Lucas" };
  h.suspensao = null;
  h.gateDeCobranca = 0;
});

describe("as TRÊS portas tratam TODOS os bloqueios", () => {
  it("nenhum bloqueio da tabela ficou sem resposta declarada para as páginas", () => {
    for (const b of BLOQUEIOS) {
      expect(b.paginas, `bloqueio "${b.nome}" sem resposta para páginas`).toBeTruthy();
    }
  });

  /**
   * ☠️ B98 — A PORTA DO CALENDÁRIO TAMBÉM RESPONDE, mesmo que a resposta seja
   * "passa". A tabela existe para o PRÓXIMO bloqueio não esquecer uma porta, e
   * um bloqueio novo escrito sem a coluna `feed` reprova aqui.
   *
   * ⚠️ E A RESPOSTA PRECISA TER MOTIVO. Uma string curta como "passa" satisfaz
   * um `toBeTruthy` e não satisfaz ninguém que leia a tabela em seis meses: o
   * piso de tamanho é o que força a assinatura embaixo da decisão, que é o que
   * o docblock desta tabela já exige das outras duas colunas.
   */
  it("nem sem resposta declarada para a porta do CALENDÁRIO (B98)", () => {
    for (const b of BLOQUEIOS) {
      expect(b.feed, `bloqueio "${b.nome}" sem resposta para o feed ICS`).toBeTruthy();
      expect(
        b.feed.length,
        `bloqueio "${b.nome}": a resposta do feed precisa dizer o PORQUÊ`,
      ).toBeGreaterThan(40);
    }
  });

  /**
   * ☠️ B351c — A DECISÃO DO FEED PASSA A SER AFIRMADA PELO VALOR.
   *
   * O caso acima afirma que a coluna EXISTE e que tem prosa. O `evaluator` do
   * sprint 15 mostrou o que isso não cobre: inverter a decisão de "clínica
   * suspensa" para `feed: "BLOQUEIA — …"` mantém a string, mantém o tamanho,
   * mantém o `toBeTruthy` — e deixa a suíte inteira do `apps/web` **445/445
   * verde** com a afirmação da tabela virada do avesso.
   *
   * Presença não é decisão. Aqui a decisão tem vocabulário: toda linha começa
   * com `passa` ou `bloqueia`, e a de clínica suspensa é `passa` por escolha
   * declarada (D66) — o feed não tem PHI, não consome IA nem ASR, e é a agenda
   * que a clínica já tinha.
   *
   * ⚠️ Isto NÃO trava o runtime do feed: continua sendo uma tabela de decisões,
   * e o que ela guarda é a decisão. O que mudou é que agora ela guarda o QUE foi
   * decidido, e não só que alguém escreveu alguma coisa.
   */
  it("e a decisão do feed é afirmada pelo VALOR, não pela presença (B351c)", () => {
    for (const b of BLOQUEIOS) {
      expect(
        b.feed,
        `bloqueio "${b.nome}": a resposta do feed precisa COMEÇAR por "passa" ou ` +
          `"bloqueia" — prosa livre esconde a decisão`,
      ).toMatch(/^(passa|bloqueia)\b/);
    }

    const suspensa = BLOQUEIOS.find((b) => b.nome === "clínica suspensa");
    expect(suspensa, "a linha de clínica suspensa sumiu da tabela").toBeTruthy();
    /*
     * A asserção literal da mutação do evaluator. Se um dia a decisão MUDAR,
     * este caso reprova — e é isso que se quer: mudar o acesso da agenda de uma
     * clínica suspensa é decisão de produto (D66), não refatoração.
     */
    expect(suspensa!.feed).toMatch(/^passa\b/);
  });

  for (const b of BLOQUEIOS.filter((x) => x.api !== null)) {
    it(`${b.nome} (${b.origem}) — a porta de PÁGINAS barra`, async () => {
      b.aplicar();
      await expect(requireAppContext()).rejects.toThrow(b.paginas);
    });

    it(`${b.nome} (${b.origem}) — a porta de API barra com ${b.api}`, async () => {
      b.aplicar();
      const r = await getApiContext();
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.response.status).toBe(b.api);
    });
  }

  /**
   * O caso limpo, que prova que a tabela não está barrando tudo por acidente —
   * um guard que recusa sempre passaria em todos os testes acima.
   */
  it("clínica normal passa nas DUAS portas", async () => {
    const ctx = await requireAppContext({ skipBillingGate: true });
    expect(ctx.tenantId).toBe("t1");

    const r = await getApiContext();
    expect(r.ok).toBe(true);
  });

  /*
   * ⚠️ NÃO EXISTE AQUI um teste varrendo o fonte de `getApiContext` para provar
   * que ele não aceita `allowSuspendedTenant`. Foi tentado e removido: o
   * comentário que EXPLICA a ausência menciona o nome da opção, então a varredura
   * reprovava por causa da própria documentação. Teste que tropeça no comentário
   * que o justifica é teste que alguém vai apagar — e junto com ele iria a
   * intenção.
   *
   * A garantia real é comportamental e está acima: a porta de API responde 403 a
   * clínica suspensa, sem parâmetro nenhum que mude isso. Se um dia alguém
   * precisar de escape numa rota de API, a linha da tabela `BLOQUEIOS` é o lugar
   * onde a exceção fica visível.
   */
});
