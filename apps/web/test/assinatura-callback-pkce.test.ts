// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O CALLBACK DE AUTORIZAÇÃO — PKCE persistido e duração CONCEDIDA.
 *
 * Feature 2.1 da `SPEC-ICP-CERTILLION`. O que este arquivo guarda:
 *
 *   AC-2.1.2  callback sem verifier é recusado ANTES de chamar a API
 *   AC-2.1.3  `expiresAt` vem do `expires_in`, não do lifetime pedido
 *   AC-2.1.4  `state` e `codeVerifier` ficam nulos depois do sucesso
 *   AC-2.1.5  segundo callback com o mesmo `state` é recusado
 *
 * (O AC-2.1.1 é a migration; ele se prova rodando `migrate:deploy` e o
 * rollback contra o banco de dev, não aqui.)
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A ARMADILHA QUE ESTA FIXTURE EVITA DE PROPÓSITO
 *
 * O médico PEDE 12 h (43200 s) e o PSC CONCEDE 15 min (900 s). Os dois números
 * são diferentes porque o teste precisa SEPARAR o certo do errado: com uma
 * fixture em que pedido e concedido coincidissem, a asserção passaria tanto
 * sobre o código certo quanto sobre o bugado, e a suíte ficaria verde sobre um
 * produto que anuncia "conectado até as 20h" numa sessão que morre às 9h15.
 *
 * ⚠️ E os 900 s não saem da minha cabeça: o OpenAPI do fornecedor diz que o
 * SerproID entrega 15 minutos por padrão. Valor esperado vindo de fonte
 * independente do código é o ponto — fixture escrita a partir da crença do
 * código concorda com o defeito.
 */

const TENANT = "org_1";
const USUARIO = "user_1";

/** 12 h — o que o médico escolhe no seletor da 2.2 (`SIGNATURE_SESSION_OPTIONS`). */
const PEDIDO_SEC = 43200;
/** 15 min — o padrão do SerproID, segundo o OpenAPI da Certillion. */
const CONCEDIDO_SEC = 900;

interface LinhaDeSessao {
  id: string;
  userId: string;
  provider: string;
  status: string;
  state: string | null;
  codeVerifier: string | null;
  lifetimeSec: number | null;
  grantedSec: number | null;
  returnTo: string | null;
  expiresAt: Date | null;
  /** O access token do PSC + CPF do titular. É o que o saneamento apaga. */
  credential?: unknown;
}

function linhaPadrao(over: Partial<LinhaDeSessao> = {}): LinhaDeSessao {
  return {
    id: "sess_1",
    userId: USUARIO,
    provider: "VIDAAS",
    status: "PENDENTE",
    state: "st_abc",
    codeVerifier: "vrf_abc",
    lifetimeSec: PEDIDO_SEC,
    grantedSec: null,
    returnTo: "/encontros/enc_1/revisao",
    expiresAt: new Date(Date.now() + 15 * 60_000),
    credential: null,
    ...over,
  };
}

/**
 * Banco de mentira com UMA linha de `SignatureSession`, mais o espião do
 * `completeAuth`. O `findFirst` filtra por `state` e `status` como o Prisma
 * faria — é o que faz o AC-2.1.5 ser um teste de verdade: depois que o
 * `update` anula o `state`, a busca seguinte não acha nada sozinha, sem
 * ninguém ensinar o dublê a recusar.
 */
function montarBancada(
  opts: { linha?: LinhaDeSessao; concedidoSec?: number } = {},
) {
  const linha = opts.linha ?? linhaPadrao();
  const concedido = opts.concedidoSec ?? CONCEDIDO_SEC;
  const chamadas: {
    completeAuth: number;
    saneamentos: number;
    saneouComOTx: boolean;
    escopo: unknown;
  } = { completeAuth: 0, saneamentos: 0, saneouComOTx: false, escopo: undefined };
  const auditoria: { action: string; metadata: unknown }[] = [];


  const tx = {
    signatureSession: {
      findFirst: async ({ where }: { where: { state?: string; status?: string } }) =>
        linha.state !== null &&
        where.state === linha.state &&
        (where.status === undefined || where.status === linha.status)
          ? { ...linha }
          : null,
      update: async ({ data }: { data: Partial<LinhaDeSessao> }) => {
        Object.assign(linha, data);
        return { ...linha };
      },
      /* Encerra as sessões SUPERADAS do mesmo médico (achado A13). Aqui não há
         nenhuma; o caso que prova o `where` tem bancada própria. */
      updateMany: async () => ({ count: 0 }),
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; metadata: unknown } }) => {
        auditoria.push({ action: data.action, metadata: data.metadata });
        return data;
      },
    },
  };

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (t: typeof tx) => unknown) => fn(tx),
    /*
     * ⚠️ ESPIÃO, e o que ele prova é a FIAÇÃO: que o callback chama o
     * saneamento, com o `tx` do `withTenant` (que é o que a RLS exige).
     *
     * ☠️ O PREDICADO da função NÃO se prova aqui, de propósito. Imitá-lo neste
     * dublê seria escrever a fixture a partir da minha própria crença sobre o
     * que ele faz — e ela concordaria com o defeito. Ele tem teste próprio
     * contra o banco de DEV, em `packages/db`, onde o `where` é executado pelo
     * Postgres e não pela minha lembrança dele.
     */
    sanitizarSessoesDeAssinatura: async (
      recebido: unknown,
      _agora: unknown,
      opcoes: unknown,
    ) => {
      chamadas.saneamentos += 1;
      chamadas.saneouComOTx = recebido === tx;
      /*
       * ⚠️ O 3º ARGUMENTO, e a ausência dele aqui foi um achado (C2 do gate).
       * O espião registrava só o `tx` — então a sabotagem que apagava o
       * ESCOPO sobrevivia a 999 casos verdes, e o médico voltava a varrer as
       * sessões dos colegas sem nada acender.
       */
      chamadas.escopo = opcoes;
      return 0;
    },
  }));

  vi.doMock("@/lib/tenant", () => ({
    getSession: async () => ({
      user: { id: USUARIO },
      session: { activeOrganizationId: TENANT },
    }),
  }));

  vi.doMock("@/lib/signature", () => ({
    signatureRedirectUri: () => "https://app.zyma.test/api/assinatura/callback",
    buildSignature: () => ({
      completeAuth: async () => {
        chamadas.completeAuth += 1;
        return {
          credential: {
            /* A janela que o PSC CONCEDEU. O adapter já a calcula a partir do
               `expires_in` — aqui ela chega pronta, como chegaria de verdade. */
            expiresAt: new Date(Date.now() + concedido * 1000),
            accessToken: "tok",
            subjectName: "Fulano de Tal",
            cpf: null,
          },
        };
      },
    }),
  }));

  return { linha, chamadas, auditoria };
}

/**
 * Roda o GET do callback e devolve o `motivo` da query de erro, se houver.
 *
 * ⚠️ `NextRequest`, não `Request`: a rota lê `req.nextUrl`, que só existe no
 * primeiro. Com o `Request` cru o teste quebrava com "Cannot read properties
 * of undefined (reading 'searchParams')" — um erro sobre a bancada, não sobre
 * o produto.
 */
async function chamarCallback(query: string) {
  const [{ GET }, { NextRequest }] = await Promise.all([
    import("@/app/api/assinatura/callback/route"),
    import("next/server"),
  ]);
  const req = new NextRequest(`https://app.zyma.test/api/assinatura/callback?${query}`);
  const res = await GET(req);
  const destino = new URL(res.headers.get("location") ?? "", "https://app.zyma.test");
  return {
    destino,
    motivo: destino.searchParams.get("motivo"),
    assinatura: destino.searchParams.get("assinatura"),
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("o verifier é obrigatório, e a recusa vem ANTES da API", () => {
  it("callback sem verifier gravado é recusado sem chamar o provedor @spec:AC-2.1.2", async () => {
    /*
     * O criterion tem DUAS metades e a segunda é a que importa: recusar é
     * fácil, recusar SEM gastar a autorização é o ponto. Uma troca sem
     * verifier morreria com `invalid_grant` do outro lado — depois de o
     * médico já ter autenticado no celular, e a autorização dele não volta.
     */
    const { chamadas } = montarBancada({ linha: linhaPadrao({ codeVerifier: null }) });
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.motivo).toBe("verifier_ausente");
    expect(chamadas.completeAuth).toBe(0);
  });

  it("com verifier gravado, o provedor É chamado (a contraprova) @spec:AC-2.1.2", async () => {
    /* Sem este caso, "não chamou a API" passaria também num código que nunca
       chama a API — a recusa acima não provaria nada. */
    const { chamadas } = montarBancada();
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.assinatura).toBe("conectada");
    expect(chamadas.completeAuth).toBe(1);
  });
});

describe("quem manda é a duração CONCEDIDA (R6)", () => {
  it("expiresAt vem do expires_in do PSC, não das 12 h pedidas @spec:AC-2.1.3", async () => {
    const { linha } = montarBancada();
    const antes = Date.now();
    await chamarCallback("state=st_abc&code=cod_1");

    const restanteSec = Math.round((linha.expiresAt!.getTime() - antes) / 1000);

    /* Perto dos 900 concedidos... */
    expect(restanteSec).toBeGreaterThanOrEqual(CONCEDIDO_SEC - 5);
    expect(restanteSec).toBeLessThanOrEqual(CONCEDIDO_SEC + 5);
    /* ...e MUITO longe das 43200 pedidas. Esta é a asserção que reprova o
       defeito: um código que gravasse o lifetime passaria na de cima se os
       números fossem iguais, e é por isso que a fixture os separa. */
    expect(restanteSec).toBeLessThan(PEDIDO_SEC / 2);
  });

  it("grantedSec grava o concedido e lifetimeSec preserva o pedido @spec:AC-2.1.3", async () => {
    /* Os dois campos existem para responder "por que durou menos do que eu
       escolhi?". Confundi-los apaga a pergunta. */
    const { linha, auditoria } = montarBancada();
    await chamarCallback("state=st_abc&code=cod_1");

    expect(linha.grantedSec).toBeGreaterThanOrEqual(CONCEDIDO_SEC - 5);
    expect(linha.grantedSec).toBeLessThanOrEqual(CONCEDIDO_SEC);
    expect(linha.lifetimeSec).toBe(PEDIDO_SEC);

    const conectado = auditoria.find((a) => a.action === "signature.connected");
    expect(conectado?.metadata).toMatchObject({ lifetimeSec: PEDIDO_SEC });
  });

  it("🔴 PSC que devolve janela já vencida NÃO ativa a sessão @spec:AC-2.1.3", async () => {
    /*
     * ☠️ Achado A16 do reteste de segurança, e a primeira correção que escrevi
     * para ele estava ERRADA: eu tentei proteger a credencial recém-gravada do
     * saneamento. O saneamento estava certo — credencial de janela vencida não
     * serve para nada. Errado era ATIVAR.
     *
     * O efeito para o médico era o pior tipo de silêncio: a tela dizia
     * "conectado", nenhum erro aparecia, e assinar falhava sem explicação.
     */
    const { linha } = montarBancada({ concedidoSec: -600 });
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.motivo).toBe("janela_vencida");
    expect(linha.status).toBe("PENDENTE");
  });
});

describe("uso único: o state e o verifier morrem juntos", () => {
  it("os dois ficam nulos depois do callback bem-sucedido @spec:AC-2.1.4", async () => {
    const { linha } = montarBancada();
    await chamarCallback("state=st_abc&code=cod_1");

    expect(linha.status).toBe("ATIVA");
    expect(linha.state).toBeNull();
    expect(linha.codeVerifier).toBeNull();
  });

  it("o verifier também morre quando o state EXPIRA @spec:AC-2.1.4", async () => {
    /* Sessão que não completa mais não tem por que guardar segredo na linha.
       Não está no texto do criterion, mas é a mesma regra — e sem caso, some
       na próxima refatoração. */
    const { linha, chamadas } = montarBancada({
      linha: linhaPadrao({ expiresAt: new Date(Date.now() - 1000) }),
    });
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.motivo).toBe("state_expirado");
    expect(linha.status).toBe("EXPIRADA");
    expect(linha.codeVerifier).toBeNull();
    expect(chamadas.completeAuth).toBe(0);
  });

  it("segundo callback com o mesmo state é recusado @spec:AC-2.1.5", async () => {
    /*
     * O replay. O primeiro passa; o segundo não acha linha alguma porque o
     * `state` foi anulado — e quem recusa é a BUSCA, não uma regra escrita no
     * dublê. Se alguém remover o `state: null` do update, este caso reprova.
     */
    const { chamadas } = montarBancada();

    const primeiro = await chamarCallback("state=st_abc&code=cod_1");
    expect(primeiro.assinatura).toBe("conectada");

    const segundo = await chamarCallback("state=st_abc&code=cod_2");
    expect(segundo.motivo).toBe("state_invalido");
    /* E não chamou o provedor de novo: replay não gasta autorização. */
    expect(chamadas.completeAuth).toBe(1);
  });
});

describe("a guarda anti-CSRF, e ela precisa de DOIS casos", () => {
  it("🔴 state de OUTRO usuário é recusado antes da API @spec:AC-2.1.5", async () => {
    /*
     * ☠️ Achado A11 do gate `testar-sistema:features`: INVERTER o comparador
     * (`===` por `!==`) morria, mas **APAGAR a linha inteira sobrevivia** —
     * porque todos os casos existentes semeavam o dono certo, e sem a guarda
     * eles continuam passando.
     *
     * É a assimetria que engana: um caso que só exercita o caminho feliz
     * detecta a inversão (o feliz passa a falhar) e não detecta a remoção.
     * Só um caso com o dono ERRADO prende a guarda no lugar.
     */
    const { chamadas } = montarBancada({
      linha: linhaPadrao({ userId: "outro_medico" }),
    });
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.motivo).toBe("usuario_diferente");
    /* E não gastou a autorização de ninguém tentando descobrir. */
    expect(chamadas.completeAuth).toBe(0);
  });

  it("o dono CERTO passa — a contraprova @spec:AC-2.1.5", async () => {
    /* Sem esta, "recusa o outro" passaria num código que recusa todo mundo. */
    const { chamadas } = montarBancada();
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.assinatura).toBe("conectada");
    expect(chamadas.completeAuth).toBe(1);
  });
});

describe("o saneamento das sessões antigas é FIADO no callback", () => {
  it("🔴 conectar saneia as sessões anteriores, sob o tx do withTenant @spec:AC-2.1.4", async () => {
    /*
     * Achado A6 do gate `verificar-seguranca:full`: eu havia escrito, em
     * comentário, que o `codeVerifier` "vive minutos". O auditor mediu — NADA
     * apagava `SignatureSession`. Uma sessão encerrada guardava access token
     * do PSC e CPF do médico indefinidamente.
     *
     * ⚠️ O `tx` importa e não é detalhe: `SignatureSession` tem RLS e o
     * `zyma_app` é NOBYPASSRLS. Chamar com o cliente base casaria com política
     * nenhuma e apagaria ZERO linhas **devolvendo sucesso** — o saneamento
     * ficaria verde para sempre com o token intacto no banco.
     */
    const { chamadas } = montarBancada();
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.assinatura).toBe("conectada");
    expect(chamadas.saneamentos).toBe(1);
    expect(chamadas.saneouComOTx).toBe(true);
    /*
     * 🔴 O ESCOPO, que é a metade que faltava (achado C2).
     *
     * `withTenant` isola a CLÍNICA, não a pessoa. Sem `{ escopo: "medico",
     * userId }` este saneamento varre os colegas — foi a regressão A6-R1, que
     * os dois gates acharam de forma independente contra o Postgres.
     *
     * ⚠️ E a asserção é sobre o ARGUMENTO, não sobre o efeito: o efeito mora
     * no predicado, que tem teste próprio contra o banco. Aqui prova-se a
     * FIAÇÃO — que este chamador declara o alcance certo.
     */
    expect(chamadas.escopo).toEqual({ escopo: "medico", userId: USUARIO });
  });

  it("o verifier morre também quando a autorização FALHA @spec:AC-2.1.4", async () => {
    /*
     * O fluxo abandonado era o pior caso do A6: ninguém volta, e o segredo
     * fica. O `state` FICA de propósito — anulá-lo trocaria a mensagem certa
     * ("seu provedor recusou") pela genérica ("comece de novo").
     */
    const { linha } = montarBancadaQueFalha();
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.motivo).toBe("autorizacao_falhou");
    expect(linha.codeVerifier).toBeNull();
    expect(linha.state).toBe("st_abc");
  });
});

/** Bancada em que o `completeAuth` do PSC estoura. */
function montarBancadaQueFalha() {
  const linha = linhaPadrao();
  const tx = {
    signatureSession: {
      findFirst: async ({ where }: { where: { state?: string; status?: string } }) =>
        linha.state !== null && where.state === linha.state ? { ...linha } : null,
      update: async ({ data }: { data: Partial<LinhaDeSessao> }) => {
        Object.assign(linha, data);
        return { ...linha };
      },
      /* Encerra as sessões SUPERADAS do mesmo médico (achado A13). Aqui não há
         nenhuma; o caso que prova o `where` tem bancada própria. */
      updateMany: async () => ({ count: 0 }),
    },
    auditLog: { create: async () => ({}) },
  };
  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (t: typeof tx) => unknown) => fn(tx),
    sanitizarSessoesDeAssinatura: async () => 0,
  }));
  vi.doMock("@/lib/tenant", () => ({
    getSession: async () => ({
      user: { id: USUARIO },
      session: { activeOrganizationId: TENANT },
    }),
  }));
  vi.doMock("@/lib/signature", () => ({
    signatureRedirectUri: () => "https://app.zyma.test/api/assinatura/callback",
    buildSignature: () => ({
      completeAuth: async () => {
        throw new Error("o PSC recusou");
      },
    }),
  }));
  return { linha };
}

describe("reconectar encerra a sessão anterior (achado A13)", () => {
  it("🔴 a sessão ATIVA anterior do MESMO médico é encerrada @spec:AC-2.1.4", async () => {
    /*
     * ☠️ O predicado do saneamento é honesto — uma sessão SUPERADA com janela
     * aberta ainda "dá para usar". Só que as três leituras pegam a mais
     * recente (`orderBy createdAt desc`), então a anterior é inalcançável pelo
     * produto e ficava até 24 h com access token do PSC e CPF dentro.
     *
     * Encerrar no callback é o que torna "superada" e "morta" a mesma coisa —
     * e é o que faz o saneamento da linha seguinte alcançá-la.
     */
    const { encerradas } = montarBancadaComAnterior();
    const r = await chamarCallback("state=st_abc&code=cod_1");

    expect(r.assinatura).toBe("conectada");
    expect(encerradas).toHaveLength(1);
    const [alvo] = encerradas;
    expect(alvo!.where).toMatchObject({ userId: USUARIO, status: "ATIVA" });
    /* ⚠️ E NUNCA a que acabou de nascer: sem o `id: { not: … }` o médico
       encerraria a própria conexão no instante em que a criou. */
    expect(alvo!.where.id).toEqual({ not: "sess_1" });
    expect(alvo!.data).toMatchObject({ status: "EXPIRADA" });
  });
});

/** Bancada que registra o `updateMany` de encerramento das superadas. */
function montarBancadaComAnterior() {
  const linha = linhaPadrao();
  const encerradas: { where: Record<string, unknown>; data: Record<string, unknown> }[] = [];
  const tx = {
    signatureSession: {
      findFirst: async ({ where }: { where: { state?: string } }) =>
        linha.state !== null && where.state === linha.state ? { ...linha } : null,
      update: async ({ data }: { data: Partial<LinhaDeSessao> }) => {
        Object.assign(linha, data);
        return { ...linha };
      },
      updateMany: async (args: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        encerradas.push(args);
        return { count: 1 };
      },
    },
    auditLog: { create: async () => ({}) },
  };
  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (t: typeof tx) => unknown) => fn(tx),
    sanitizarSessoesDeAssinatura: async () => 0,
  }));
  vi.doMock("@/lib/tenant", () => ({
    getSession: async () => ({
      user: { id: USUARIO },
      session: { activeOrganizationId: TENANT },
    }),
  }));
  vi.doMock("@/lib/signature", () => ({
    signatureRedirectUri: () => "https://app.zyma.test/api/assinatura/callback",
    buildSignature: () => ({
      completeAuth: async () => ({
        credential: {
          expiresAt: new Date(Date.now() + CONCEDIDO_SEC * 1000),
          accessToken: "tok",
          subjectName: null,
          cpf: null,
        },
      }),
    }),
  }));
  return { linha, encerradas };
}
