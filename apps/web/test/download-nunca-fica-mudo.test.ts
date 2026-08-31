// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A METADE SERVIDOR DE **"NENHUM CAMINHO DE DOWNLOAD DEIXA O MÉDICO SEM
 * RESPOSTA"** — achado 🔴 de dois gates independentes da 3ª rodada do sprint 3
 * da `SPEC-ICP-CERTILLION` (`conserta-design-ruim` achado 1 · `acessibilidade`
 * A10).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O BECO QUE UMA FRASE NOVA PRESCREVEU
 *
 * O commit `747014e` fez a emissão parar de mentir: gravada a linha e falhando
 * o link, o médico lê *"Documento gerado (receita). Não foi possível abrir o
 * arquivo agora — **baixe pela lista de documentos**."*
 *
 * O caminho prescrito por essa frase era **mudo**. `getDocumentUrl` produzia
 * `{ ok: false }` só para permissão e "não encontrado"; falha de storage não
 * virava `ok: false`, virava **rejeição** — e o `onClick={() => download(…)}`
 * das superfícies descarta a promessa. Medido no navegador pelo gate: **0**
 * toasts, botão inalterado, **1** `unhandledrejection`.
 *
 * ☠️ E a falha é CORRELACIONADA: o aviso nasce porque `getDownloadUrl` falhou
 * em `passosDepoisDoCommit`. Mesma operação, mesmo storage. Se a causa for
 * configuração ou endpoint, o caminho prescrito é mudo **com certeza**.
 *
 * 🔴 O preço é o que o sprint inteiro combate: sem resposta, o médico conclui
 * que não saiu nada e emite a SEGUNDA receita sobre o mesmo ato clínico — sem
 * exclusão (invariante 4), sem backfill (D56), sem reescrita do PDF assinado
 * (invariante 6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PROPRIEDADE, E POR QUE ELA NÃO CITA `getDownloadUrl` NEM `try/catch`
 *
 * A regra permanente do `AGENTS.md` nasceu neste sprint: *trava escrita em
 * resposta a um achado prova a PROPRIEDADE, nunca a FORMA do conserto*. Uma
 * trava que dissesse "o presign está dentro de um `try`" guardaria o meu
 * conserto — e o presign é o passo de HOJE.
 *
 * A propriedade é: **`getDocumentUrl` sempre RESOLVE, e o que ela resolve é
 * legível por um médico.** Verificável sem olhar o fonte da action.
 *
 * ☠️ E o DOMÍNIO é a irmã da regra (B442): não basta escolher a propriedade
 * certa e afirmá-la sobre um ponto. Aqui o domínio é uma **GRADE**, não uma
 * cruz — {todo ponto de falha do caminho} × {toda classe de erro} :
 *
 *  - **os pontos** não vêm de lista escrita à mão. O caso mede quantas chamadas
 *    de borda o caminho faz e sabota **cada uma, uma por vez, pelo ÍNDICE**.
 *    Passo novo = índice novo = caso novo, sem ninguém editar nada. Medido:
 *
 *        índice 0: db.document.findUnique
 *        índice 1: storage.getDownloadUrl   ← o do achado
 *        índice 2: db.auditLog.create
 *
 *  - **as classes de erro** varrem o que separa os ramos que o produto tem:
 *    `StorageConfigError` (nada que o médico faça resolve — B10),
 *    `StorageError`, um `Error` cru ecoando o payload do Prisma, e um valor
 *    LANÇADO QUE NÃO É `Error` (string), que é o que quebra `catch` escrito
 *    supondo `e.message`.
 *
 * ⚠️ **FUROS DECLARADOS** (o `AGENTS.md` exige de toda trava por varredura):
 *
 *  1. **Sabotagem de um ponto por vez.** Duas bordas falhando juntas não é
 *     representável, e não precisa ser: a propriedade é sobre resolver.
 *  2. **A bancada dubla o banco e o storage.** O modo de falha que NÃO passa
 *     por uma chamada dublada — o processo morrendo, o `fetch` do server action
 *     nunca chegando ao servidor — é irrepresentável aqui. Ele é justamente a
 *     razão de existir a OUTRA ponta do conserto, e quem o cobre é
 *     `download-superficie-responde.test.tsx`.
 *  3. **Isto não afere COPY.** As frases são de produto; o que se afirma aqui é
 *     que existe frase, que ela não é vocabulário de dev e que ela não ecoa o
 *     erro do provedor. Casar frase seria a armadilha do B421/D158.
 *
 * ⚠️ **Sem tag `@spec:`**, pela mesma razão dos dois arquivos de `emissao-*`:
 * a SPEC não tem acceptance criterion para esta janela, e tag apontando para um
 * criterion que fala de outra coisa é cobertura falsa (B424).
 */

const TENANT = "org_1";
const USUARIO = "user_1";
const PACIENTE = "pac_1";
const DOCUMENTO = "doc_1";

/**
 * O nome do paciente vai DENTRO das mensagens de erro sabotadas de propósito.
 *
 * É como o Prisma falha de verdade: `PrismaClientValidationError` ecoa o bloco
 * `data` da operação dentro da própria mensagem, e ali vai
 * `title: "Receita de <nome completo>"` (achado V2 do `verificar-seguranca`).
 * Se a frase do médico for montada a partir do erro, o nome aparece na tela — e
 * é isso que a asserção de vazamento pega.
 */
const NOME_DO_PACIENTE = "Maria Aparecida da Silva";

/**
 * Devolve o que a `indice`-ésima borda deve LANÇAR; `undefined` deixa passar.
 *
 * ☠️ **O TERCEIRO PARÂMETRO É INSTRUMENTO, NÃO CONVENIÊNCIA — e a falta dele
 * já produziu um verde falso NESTE arquivo.**
 *
 * `vi.resetModules()` reinstancia o registro de módulos, então o `@repo/core`
 * que a action enxerga **não é** o que um `import` no topo deste arquivo
 * enxerga: as classes têm o mesmo nome e identidades DIFERENTES. Medido:
 *
 *     erro do topo   instanceof DomainError (do topo)   : true
 *     erro do fresco instanceof DomainError (do topo)   : false
 *     StorageConfigError(topo) === StorageConfigError(fresco) : false
 *
 * Como `getDocumentUrl` decide por `e instanceof DomainError`, um erro
 * construído no topo cai **sempre** no ramo genérico. A varredura ficava verde
 * varrendo quatro classes que o código via como uma só, e o ramo do B10
 * (*"nada que o médico faça resolve"*) nunca era exercitado. Quem pegou foi o
 * caso de discriminação abaixo, não a leitura.
 *
 * Por isso o fabricante do erro recebe o `@repo/core` **do registro da
 * bancada** e constrói a partir dele.
 */
type Falhador = (
  nome: string,
  indice: number,
  core: typeof import("@repo/core"),
) => unknown;

type Resposta =
  | { ok: true; data?: { url: string } }
  | { ok: false; error: string }
  /** Só a bancada produz isto: a action REJEITOU, que é o defeito. */
  | { rejeitou: true; erro: unknown };

interface Reportado {
  via: "captureIssue" | "warn";
  mensagem: string;
  erro: unknown;
  campos: Record<string, unknown> | undefined;
}

interface Bancada {
  /** Um clique em "Baixar". */
  baixar(): Promise<Resposta>;
  /** Toda chamada de borda, na ordem — é o que dá índice a cada ponto de falha. */
  chamadas: string[];
  /** Tudo que foi ao canal de observabilidade. */
  reportado: Reportado[];
  /** Os objetos que a bancada LANÇOU, para poder afirmar identidade. */
  lancados: unknown[];
}

/**
 * Monta a bancada e devolve o gesto do médico.
 *
 * O que fica REAL é a action. Saem só as bordas — banco, storage, contexto e o
 * canal de observabilidade.
 */
async function bancada(
  opts: { falhar?: Falhador; contextoLanca?: unknown } = {},
): Promise<Bancada> {
  /* Sem isto, duas bancadas no mesmo arquivo medem o NADA: o módulo
     `@/lib/actions/documents` fica no cache com os dublês da primeira e as
     asserções da segunda passam por vacuidade. É a classe dominante do repo. */
  vi.resetModules();

  const chamadas: string[] = [];
  const reportado: Reportado[] = [];
  const lancados: unknown[] = [];

  /* O `@repo/core` DO REGISTRO DA BANCADA — o mesmo que a action vai enxergar.
     Ver o docblock de `Falhador`: construir erro de domínio de qualquer outro
     registro faz o `instanceof` da action falhar em silêncio. */
  const core = await import("@repo/core");

  /** Toda borda passa por aqui. É o registro E o ponto de sabotagem. */
  const borda = async (nome: string): Promise<void> => {
    const indice = chamadas.length;
    chamadas.push(nome);
    const erro = opts.falhar?.(nome, indice, core);
    if (erro !== undefined) {
      lancados.push(erro);
      throw erro;
    }
  };

  vi.doMock("@/lib/observability", () => ({
    captureIssue: async (
      _logger: unknown,
      mensagem: string,
      erro: unknown,
      campos?: Record<string, unknown>,
    ) => {
      reportado.push({ via: "captureIssue", mensagem, erro, campos });
    },
    log: {
      documentos: { warn: () => {}, error: () => {} },
    },
  }));

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        document: {
          findUnique: async () => {
            await borda("db.document.findUnique");
            return {
              id: DOCUMENTO,
              patientId: PACIENTE,
              kind: "RECEITA",
              pdfKey: "documentos/x.pdf",
              signedPdfKey: null,
            };
          },
        },
        auditLog: {
          create: async () => {
            await borda("db.auditLog.create");
            return {};
          },
        },
      }),
    prisma: { user: { findUnique: async () => ({}) } },
  }));

  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => {
      if (opts.contextoLanca !== undefined) throw opts.contextoLanca;
      return {
        tenantId: TENANT,
        userId: USUARIO,
        userName: "Dra. Ana Souza",
        clinicName: "Clínica Teste",
        memberRole: "MEDICO",
      };
    },
  }));

  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      putObject: async () => {},
      deleteObject: async () => {},
      getDownloadUrl: async () => {
        await borda("storage.getDownloadUrl");
        return { url: "https://bucket.exemplo/x.pdf?assinado=1" };
      },
    }),
  }));

  const { getDocumentUrl } = await import("@/lib/actions/documents");

  return {
    chamadas,
    reportado,
    lancados,
    async baixar() {
      try {
        return (await getDocumentUrl(DOCUMENTO)) as Resposta;
      } catch (erro) {
        /* 🔴 Chegar aqui É o defeito: para o médico, uma action que rejeita é
           o clique que não respondeu nada. */
        return { rejeitou: true, erro };
      }
    },
  };
}

/**
 * As classes de erro do domínio — o segundo eixo da grade.
 *
 * ⚠️ A mensagem de cada uma carrega `NOME_DO_PACIENTE` de propósito: é o que
 * torna a asserção de vazamento capaz de reprovar.
 */
const CLASSES_DE_ERRO: {
  nome: string;
  novo: (core: typeof import("@repo/core")) => unknown;
}[] = [
  {
    nome: "StorageConfigError (infra faltando: nada que o médico faça resolve)",
    novo: (core) =>
      new core.StorageConfigError(
        `AWS_ACCESS_KEY_ID ausente ao assinar Receita de ${NOME_DO_PACIENTE}`,
      ),
  },
  {
    nome: "StorageError (operação: bucket fora do ar)",
    novo: (core) =>
      new core.StorageError(`connect ECONNREFUSED — Receita de ${NOME_DO_PACIENTE}`),
  },
  {
    nome: "Error cru ecoando o payload do Prisma",
    novo: () =>
      new Error(
        `Invalid \`tx.document.findUnique()\`: { title: "Receita de ${NOME_DO_PACIENTE}" }`,
      ),
  },
  {
    /* Lançar não-`Error` é legal em JS e quebra todo `catch` que supõe
       `e.message`. Se o ramo genérico depender disso, este caso reprova. */
    nome: "valor lançado que NÃO é Error",
    novo: () => `falha crua sobre Receita de ${NOME_DO_PACIENTE}`,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("nenhuma falha do caminho de download deixa o médico sem resposta", () => {
  /**
   * ÂNCORA — sem ela a varredura abaixo passaria por VÁCUO.
   *
   * Se a bancada não exercitasse o caminho, `chamadas` viria vazia, a varredura
   * rodaria zero casos e o arquivo ficaria 🟢 sem ter medido nada. Oito agentes
   * desta sessão registraram erro do próprio instrumento; este caso é o que
   * impede que este arquivo seja o nono.
   */
  it("ÂNCORA: o caminho feliz devolve a URL e exercita pelo menos 3 bordas", async () => {
    const b = await bancada();
    const r = await b.baixar();

    expect(r).toEqual({ ok: true, data: { url: "https://bucket.exemplo/x.pdf?assinado=1" } });
    expect(b.chamadas.length).toBeGreaterThanOrEqual(3);
    expect(b.reportado).toHaveLength(0);
  });

  /**
   * A VARREDURA. Um caso por (ponto de falha × classe de erro), e os pontos são
   * DESCOBERTOS — não escritos à mão.
   */
  for (const classe of CLASSES_DE_ERRO) {
    it(`resolve com frase para o médico em TODA borda — ${classe.nome}`, async () => {
      /* Quantos pontos de falha existem HOJE: descoberto rodando o caminho
         feliz, nunca escrito à mão. Passo novo entra na varredura sozinho. */
      const referencia = await bancada();
      await referencia.baixar();
      const bordas = referencia.chamadas.length;

      expect(bordas).toBeGreaterThanOrEqual(3);

      const vistos: string[] = [];

      for (let alvo = 0; alvo < bordas; alvo++) {
        const b = await bancada({
          falhar: (_n, i, core) => (i === alvo ? classe.novo(core) : undefined),
        });
        const r = await b.baixar();
        vistos.push(b.chamadas[alvo] ?? `índice ${alvo}`);
        const ponto = `borda ${alvo} (${b.chamadas[alvo]})`;

        /* 1. A action RESOLVEU. É a propriedade inteira em uma linha. */
        expect(`${ponto}: ${"rejeitou" in r ? "REJEITOU" : "resolveu"}`).toBe(
          `${ponto}: resolveu`,
        );

        /* 2. O que ela resolveu é uma recusa com texto. */
        expect(r).toMatchObject({ ok: false });
        const frase = (r as { error: string }).error;
        expect(`${ponto}: ${frase.trim().length > 0}`).toBe(`${ponto}: true`);

        /* 3. A frase é para o MÉDICO: não ecoa o erro do provedor. Se ela for
              montada a partir de `e.message`, o nome do paciente aparece na
              tela do consultório — e este `expect` reprova. */
        expect(`${ponto}: ${frase}`).not.toContain(NOME_DO_PACIENTE);
        for (const jargao of ["ECONNREFUSED", "AWS_ACCESS_KEY_ID", "tx.document", "Error"]) {
          expect(`${ponto}: ${frase}`).not.toContain(jargao);
        }

        /* 4. O diagnóstico NÃO se perde. O erro ORIGINAL — o mesmo objeto —
              chega ao canal de observabilidade, que é quem o reduz para o
              terceiro (`safeErrorForTransport`). Uma frase para o médico que
              custasse o diagnóstico seria trocar um beco por outro. */
        expect(`${ponto}: ${b.reportado.length}`).toBe(`${ponto}: 1`);
        expect(b.reportado[0]?.via).toBe("captureIssue");
        expect(b.lancados).toHaveLength(1);
        expect(b.reportado[0]?.erro).toBe(b.lancados[0]);
      }

      /* Lê os casos COLETADOS, não só as falhas: a varredura tem de ter passado
         por bordas DIFERENTES, senão ela mediu a mesma coisa N vezes. */
      expect(new Set(vistos).size).toBe(bordas);
    });
  }

  /**
   * O ramo em que "nada que o médico faça resolve" precisa ser DISTINGUÍVEL de
   * "tente de novo" — é o B10, e é decisão de produto, não de conveniência.
   *
   * ⚠️ Não casa a frase: afirma que as duas classes produzem textos
   * DIFERENTES, que é a propriedade. Casar a frase quebraria no dia em que a
   * copy melhorar (B421/D158).
   */
  it("clínica sem storage e bucket fora do ar não produzem a MESMA frase", async () => {
    const dizer = async (novo: (core: typeof import("@repo/core")) => unknown) => {
      const b = await bancada({
        falhar: (n, _i, core) => (n === "storage.getDownloadUrl" ? novo(core) : undefined),
      });
      const r = await b.baixar();
      expect(r).toMatchObject({ ok: false });
      return (r as { error: string }).error;
    };

    const semConfig = await dizer((c) => new c.StorageConfigError("AWS_ACCESS_KEY_ID ausente"));
    const foraDoAr = await dizer((c) => new c.StorageError("connect ECONNREFUSED"));

    expect(semConfig).not.toBe(foraDoAr);
    expect(semConfig.trim().length).toBeGreaterThan(0);
    expect(foraDoAr.trim().length).toBeGreaterThan(0);
  });

  /**
   * ☠️ O QUE O `catch` NÃO PODE ENGOLIR.
   *
   * `requireAppContext` redireciona quem não tem sessão, e `redirect()` do Next
   * sinaliza POR EXCEÇÃO. Se ela for capturada, o médico troca a ida para o
   * login por um toast numa tela morta — o beco de volta, por outra porta.
   *
   * Esta é a trava que reprova quem "melhorar" o conserto envolvendo a action
   * inteira num `try`.
   */
  it("o sinal de redirecionamento do Next atravessa — não vira toast", async () => {
    const redirecionar = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/entrar;307;",
    });
    const b = await bancada({ contextoLanca: redirecionar });
    const r = await b.baixar();

    expect(r).toMatchObject({ rejeitou: true });
    expect((r as { erro: unknown }).erro).toBe(redirecionar);
    expect(b.reportado).toHaveLength(0);
  });

  /**
   * O que sai para o TERCEIRO não carrega dado clínico — D72/B441.
   *
   * ⚠️ A varredura é sobre os VALORES, não sobre uma lista de chaves proibidas:
   * lista de chaves envelhece, e a pergunta é "o que atravessa?".
   */
  it("os campos de diagnóstico são só ids opacos — sem nome, sem kind, sem protocolo", async () => {
    const b = await bancada({
      falhar: (n, _i, core) =>
        n === "storage.getDownloadUrl" ? new core.StorageError("caiu") : undefined,
    });
    await b.baixar();

    expect(b.reportado).toHaveLength(1);
    const campos = b.reportado[0]?.campos ?? {};
    expect(Object.keys(campos).length).toBeGreaterThan(0);

    for (const [chave, valor] of Object.entries(campos)) {
      expect(`${chave}=${String(valor)}`).not.toContain(NOME_DO_PACIENTE);
      /* `kind` diz que o paciente tem uma RECEITA; o protocolo é a chave da
         rota pública anônima (D70/B430). Nenhum dos dois é id opaco de pessoa. */
      expect(chave).not.toBe("kind");
      expect(chave).not.toBe("protocolo");
      expect(String(valor)).not.toBe("RECEITA");
    }
  });
});
