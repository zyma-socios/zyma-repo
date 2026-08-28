// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * **NENHUMA ACTION DE `lib/actions/documents.ts` REJEITA** — a CLASSE, não a
 * instância.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A TERCEIRA INSTÂNCIA DA MESMA FAMÍLIA EM DOIS DIAS
 *
 * `download-nunca-fica-mudo.test.ts` fechou `getDocumentUrl`: o presign rodava
 * fora de qualquer `try`, a action **rejeitava**, e o `onClick={() =>
 * download(…)}` descarta a promessa. Medido no navegador pelo gate: **0**
 * toasts, botão inalterado, **1** `unhandledrejection`.
 *
 * O agente que mediu aquilo encontrou o **defeito idêntico no vizinho do mesmo
 * arquivo** e não o consertou. `issueDocument` fazia a checagem do encontro
 * (`documents.ts:81`) **fora** do `try` — que só abria em `:119`. Banco fora do
 * ar ali ⇒ a action rejeita ⇒ `onClick={generate}` descarta ⇒ medido:
 *
 *     toasts no DOM      : 0
 *     botão "Gerar PDF"  : preso em aria-busy="true" PARA SEMPRE
 *
 * É literalmente o que o commit `747014e` veio consertar — a emissão deixando o
 * médico sem resposta — sobrevivendo pela porta de cima do mesmo arquivo.
 *
 * 🔴 O preço é o que o sprint inteiro combate: sem resposta, o médico conclui
 * que não saiu nada e **emite a segunda receita** sobre o mesmo ato clínico —
 * sem caminho de exclusão (invariante 4), sem backfill (D56), sem reescrita do
 * PDF assinado (invariante 6).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR ISSO ESTE ARQUIVO É SOBRE O MÓDULO, NÃO SOBRE UMA ACTION
 *
 * Regra permanente do `AGENTS.md`, com lastro **B433/B434/B435** medido neste
 * mesmo sprint: *consertar a instância não é consertar a classe*. Duas travas
 * por action seriam duas instâncias — e a terceira action, escrita amanhã no
 * mesmo arquivo, nasceria descoberta exatamente como esta nasceu.
 *
 * A propriedade é do MÓDULO: **toda action exportada de
 * `lib/actions/documents.ts` RESOLVE**, e quando o que ela resolve é recusa,
 * o texto é legível por um médico. O caso `META` abaixo lê o fonte e exige que
 * a tabela coberta aqui seja EXATAMENTE o conjunto de actions exportadas —
 * **action nova nasce vermelha**, sem ninguém lembrar de nada.
 *
 * ⚠️ Ela não cita `try`, nem `catch`, nem o nome de passo nenhum: trava escrita
 * em resposta a um achado prova a PROPRIEDADE, nunca a FORMA do conserto (regra
 * permanente nascida neste sprint). O `try` é o conserto de hoje.
 *
 * ☠️ E o DOMÍNIO é uma GRADE, não uma cruz (B442) —
 * {toda action} × {todo ponto de falha} × {toda classe de erro} :
 *
 *  - **os pontos de falha não são escritos à mão.** Cada action roda primeiro o
 *    caminho feliz; a bancada CONTA as chamadas de borda e depois sabota **cada
 *    uma, uma por vez, pelo ÍNDICE**. Passo novo = índice novo = caso novo,
 *    sem ninguém editar este arquivo. Medido no HEAD consertado:
 *
 *        issueDocument  : 9 bordas (gate do encontro · paciente · médico ·
 *                         PDF · putObject · create · auditLog · presign ·
 *                         revalidate)
 *        getDocumentUrl : 3 bordas (findUnique · presign · auditLog)
 *
 *  - **as classes de erro** varrem o que separa os ramos que o produto tem:
 *    `StorageConfigError` (nada que o médico faça resolve — B10),
 *    `StorageError`, um `Error` cru ecoando o payload do Prisma, e um valor
 *    LANÇADO QUE NÃO É `Error` (string), que quebra todo `catch` escrito
 *    supondo `e.message`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ARMADILHA DE BANCADA — ela já produziu VERDE POR VÁCUO neste sprint
 *
 * `vi.resetModules()` reinstancia o registro de módulos, então o `@repo/core`
 * que a action enxerga **não é** o de um `import` no topo deste arquivo: mesmas
 * classes, identidades diferentes. Medido pelo agente do download:
 *
 *     StorageConfigError(topo) === StorageConfigError(fresco) : false
 *
 * Como as actions decidem por `e instanceof DomainError`, erro construído no
 * topo cai **sempre** no ramo genérico — a varredura ficaria verde varrendo
 * quatro classes que o código vê como uma só. Por isso o fabricante do erro
 * recebe o `@repo/core` **do registro da bancada**.
 *
 * ⚠️ **FUROS DECLARADOS** (o `AGENTS.md` exige de toda trava por varredura):
 *
 *  1. **Uma borda por vez.** Duas falhando juntas não é representável — e não
 *     precisa ser: a propriedade é sobre resolver.
 *  2. **A bancada dubla banco, storage, PDF e cache.** O modo de falha que não
 *     passa por uma chamada dublada — o `fetch` do server action nunca chegando
 *     ao servidor — é irrepresentável aqui. É a razão de existir a OUTRA ponta,
 *     em `emissao-superficie-responde.test.tsx` e
 *     `download-superficie-responde.test.tsx`.
 *  3. **A varredura do META casa o SÍMBOLO no fonte.** Action exportada por
 *     reexport com outro nome não seria vista; nenhuma existe hoje.
 *  4. **Isto não afere COPY.** Afirma que existe frase, que ela não é
 *     vocabulário de dev e que não ecoa o erro do provedor. Casar frase é a
 *     armadilha do B421/D158.
 *
 * ⚠️ **Sobreposição declarada com `download-nunca-fica-mudo.test.ts`**: aquele
 * arquivo prova o download EM PROFUNDIDADE (diagnóstico preservado, campos que
 * atravessam para o terceiro, B10). Este prova a CLASSE e a fronteira do
 * módulo. `getDocumentUrl` aparece aqui porque o META o exige — e ele passa sem
 * eu ter tocado nele, que é o que faz desta uma propriedade de módulo e não uma
 * segunda instância.
 *
 * ⚠️ **Sem tag `@spec:`**, pela mesma razão dos `emissao-*`: a SPEC não tem
 * acceptance criterion para esta janela, e tag apontando para um criterion que
 * fala de outra coisa é cobertura falsa (B424).
 */

const TENANT = "org_1";
const USUARIO = "user_1";
const PACIENTE = "pac_1";
const SESSAO = "ses_1";
const DOCUMENTO = "doc_1";

/**
 * O nome do paciente vai DENTRO das mensagens sabotadas de propósito.
 *
 * É como o Prisma falha de verdade: `PrismaClientValidationError` ecoa o bloco
 * `data` da operação na própria mensagem, e ali vai
 * `title: "Receita de <nome completo>"` (achado V2 do `verificar-seguranca`).
 * Se a frase do médico for montada a partir do erro, o nome aparece na tela — e
 * é isso que a asserção de vazamento pega.
 */
const NOME_DO_PACIENTE = "Maria Aparecida da Silva";

type Falhador = (
  nome: string,
  indice: number,
  core: typeof import("@repo/core"),
) => unknown;

type Resposta =
  | { ok: true; data?: unknown }
  | { ok: false; error: string }
  /** Só a bancada produz isto: a action REJEITOU, que é o defeito. */
  | { rejeitou: true; erro: unknown };

interface Bancada {
  chamadas: string[];
  /** Executa a action sob teste com argumentos válidos. */
  rodar(): Promise<Resposta>;
}

/**
 * Uma action do módulo, e como se dá o clique que a dispara.
 *
 * ⚠️ `nome` é o que o caso META cruza com o fonte. Não é decoração.
 */
interface Acao {
  nome: string;
  /** Quantas bordas o caminho feliz TEM de exercitar, no mínimo. Anti-vácuo. */
  bordasMinimas: number;
  chamar(mod: typeof import("@/lib/actions/documents")): Promise<unknown>;
}

const ACOES: Acao[] = [
  {
    nome: "issueDocument",
    bordasMinimas: 6,
    chamar: (mod) =>
      mod.issueDocument({
        patientId: PACIENTE,
        /* COM encontro de propósito: é o `sessionId` que liga o gate do
           encontro — a borda exata do achado. Sem ele o caminho nem passa por
           lá e a varredura mediria um caminho mais curto que o do consultório. */
        sessionId: SESSAO,
        kind: "RECEITA",
        body: "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.",
      }),
  },
  {
    nome: "getDocumentUrl",
    bordasMinimas: 3,
    chamar: (mod) => mod.getDocumentUrl(DOCUMENTO),
  },
];

/**
 * Monta a bancada. O que fica REAL é o módulo das actions; saem as bordas —
 * banco, storage, gerador de PDF, cache e o canal de observabilidade.
 */
async function bancada(
  acao: Acao,
  opts: { falhar?: Falhador; contextoLanca?: unknown } = {},
): Promise<Bancada> {
  /* Sem isto, duas bancadas no mesmo arquivo medem o NADA: o módulo fica no
     cache com os dublês da primeira. É a classe dominante do repo. */
  vi.resetModules();

  const chamadas: string[] = [];

  /* O `@repo/core` DO REGISTRO DA BANCADA — o mesmo que a action enxerga.
     Ver a armadilha no cabeçalho: erro de qualquer outro registro faz o
     `instanceof` da action falhar em silêncio. */
  const core = await import("@repo/core");

  /** Toda borda passa por aqui. É o registro E o ponto de sabotagem. */
  const borda = async (nome: string): Promise<void> => {
    const indice = chamadas.length;
    chamadas.push(nome);
    const erro = opts.falhar?.(nome, indice, core);
    if (erro !== undefined) throw erro;
  };

  vi.doMock("@/lib/observability", () => ({
    captureIssue: async () => {},
    log: { documentos: { warn: () => {}, error: () => {} } },
  }));

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({
        consultationSession: {
          findUnique: async () => {
            await borda("db.consultationSession.findUnique");
            return { type: "CONSULTA", professionalId: USUARIO, patientId: PACIENTE };
          },
        },
        patient: {
          findUnique: async () => {
            await borda("db.patient.findUnique");
            return { name: NOME_DO_PACIENTE };
          },
        },
        document: {
          create: async () => {
            await borda("db.document.create");
            return { id: DOCUMENTO };
          },
          findUnique: async () => {
            await borda("db.document.findUnique");
            return {
              id: DOCUMENTO,
              patientId: PACIENTE,
              kind: "RECEITA",
              pdfKey: "documents/x.pdf",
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
    prisma: {
      user: {
        findUnique: async () => {
          await borda("db.user.findUnique");
          return { name: "Dra. Ana Souza", crm: "123456", crmUf: "SP" };
        },
      },
    },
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

  /* O gerador de PDF é borda de verdade (ele lança `TextoNaoImprimivelError`) e
     dublá-lo tira ~1 s por caso de uma varredura que roda dezenas deles. */
  vi.doMock("@/lib/pdf", () => ({
    renderDocumentPdf: async () => {
      await borda("pdf.renderDocumentPdf");
      return new Uint8Array([37, 80, 68, 70]);
    },
  }));

  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      putObject: async () => {
        await borda("storage.putObject");
      },
      deleteObject: async () => {
        await borda("storage.deleteObject");
      },
      getDownloadUrl: async () => {
        await borda("storage.getDownloadUrl");
        return { url: "https://bucket.exemplo/x.pdf?assinado=1" };
      },
    }),
  }));

  vi.doMock("next/cache", () => ({
    revalidatePath: () => {
      /* `revalidatePath` do Next é SÍNCRONO. Sabotá-lo pelo mesmo `borda` exige
         a versão síncrona da conta — com `await` a exceção viraria rejeição de
         uma promessa que ninguém espera. */
      const indice = chamadas.length;
      chamadas.push("cache.revalidatePath");
      const erro = opts.falhar?.("cache.revalidatePath", indice, core);
      if (erro !== undefined) throw erro;
    },
  }));

  const mod = await import("@/lib/actions/documents");

  return {
    chamadas,
    async rodar() {
      try {
        return (await acao.chamar(mod)) as Resposta;
      } catch (erro) {
        /* 🔴 Chegar aqui É o defeito: para o médico, uma action que rejeita é o
           clique que não respondeu nada. */
        return { rejeitou: true, erro };
      }
    },
  };
}

/**
 * As classes de erro do domínio — o terceiro eixo da grade.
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
        `AWS_ACCESS_KEY_ID ausente ao emitir Receita de ${NOME_DO_PACIENTE}`,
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
        `Invalid \`tx.document.create()\`: { title: "Receita de ${NOME_DO_PACIENTE}" }`,
      ),
  },
  {
    /* Lançar não-`Error` é legal em JS e quebra todo `catch` que supõe
       `e.message`. Se algum ramo depender disso, este caso reprova. */
    nome: "valor lançado que NÃO é Error",
    novo: () => `falha crua sobre Receita de ${NOME_DO_PACIENTE}`,
  },
];

/** Vocabulário que o médico com paciente na frente não pode ler na tela. */
const JARGAO = [
  "ECONNREFUSED",
  "AWS_ACCESS_KEY_ID",
  "tx.document",
  "Error",
  "undefined",
  "[object Object]",
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("nenhuma action de documentos deixa o médico sem resposta", () => {
  /**
   * ☠️ META — É ELE QUE IMPEDE ESTE ARQUIVO DE SER SOBRE DUAS INSTÂNCIAS.
   *
   * A tabela `ACOES` é minha; o conjunto de actions do módulo é do CÓDIGO. Este
   * caso cruza os dois: uma action nova em `lib/actions/documents.ts` que não
   * entre na tabela deixa o arquivo vermelho. Sem ele, a próxima nasce
   * descoberta — que é exatamente como `issueDocument` nasceu.
   */
  it("META: a tabela cobre TODA action exportada de lib/actions/documents.ts", () => {
    const fonte = readFileSync(
      resolve(__dirname, "..", "lib", "actions", "documents.ts"),
      "utf8",
    );
    const exportadas = new Set(
      [...fonte.matchAll(/export\s+async\s+function\s+(\w+)/g)].map((m) => m[1]!),
    );

    /* ÂNCORA: varredura que não acha nada passaria por VÁCUO nos dois sentidos. */
    expect(exportadas.size).toBeGreaterThan(0);
    expect([...exportadas].sort()).toEqual([...ACOES.map((a) => a.nome)].sort());
  });

  for (const acao of ACOES) {
    /**
     * ÂNCORA por action. Sem ela, uma bancada que não exercitasse o caminho
     * deixaria `chamadas` vazia, a varredura rodaria zero casos e o arquivo
     * ficaria 🟢 sem ter medido nada. NOVE agentes desta sessão registraram erro
     * do próprio instrumento; esta âncora é o que impede o décimo.
     */
    it(`ÂNCORA: ${acao.nome} — o caminho feliz resolve e exercita as bordas`, async () => {
      const b = await bancada(acao);
      const r = await b.rodar();

      expect(r).toMatchObject({ ok: true });
      expect(b.chamadas.length).toBeGreaterThanOrEqual(acao.bordasMinimas);
    });

    for (const classe of CLASSES_DE_ERRO) {
      it(`${acao.nome} RESOLVE com toda borda quebrada — ${classe.nome}`, async () => {
        /* Quantos pontos de falha este caminho tem HOJE: descoberto rodando o
           caminho feliz, nunca escrito à mão. Passo novo entra sozinho. */
        const referencia = await bancada(acao);
        await referencia.rodar();
        const bordas = referencia.chamadas.length;

        expect(bordas).toBeGreaterThanOrEqual(acao.bordasMinimas);

        const vistos: string[] = [];

        for (let alvo = 0; alvo < bordas; alvo += 1) {
          const b = await bancada(acao, {
            falhar: (_n, i, core) => (i === alvo ? classe.novo(core) : undefined),
          });
          const r = await b.rodar();
          vistos.push(b.chamadas[alvo] ?? `índice ${alvo}`);
          const ponto = `${acao.nome} · borda ${alvo} (${b.chamadas[alvo]})`;

          /* 1. A action RESOLVEU. É a propriedade inteira em uma linha. */
          expect(`${ponto}: ${"rejeitou" in r ? "REJEITOU" : "resolveu"}`).toBe(
            `${ponto}: resolveu`,
          );

          /* 2. Se o que ela resolveu foi recusa, o médico lê alguma coisa — e é
                para ele. (Borda posterior ao commit resolve `ok: true` de
                propósito: passo pós-commit não pode virar frase de falha, R1.) */
          if ("ok" in r && r.ok === false) {
            const frase = r.error;
            expect(`${ponto}: ${frase.trim().length > 0}`).toBe(`${ponto}: true`);
            expect(`${ponto}: ${frase}`).not.toContain(NOME_DO_PACIENTE);
            for (const jargao of JARGAO) {
              expect(`${ponto}: ${frase}`).not.toContain(jargao);
            }
          }
        }

        /* Lê os casos COLETADOS, não só as falhas: a varredura tem de ter
           passado por bordas DIFERENTES, senão mediu a mesma coisa N vezes. */
        expect(new Set(vistos).size).toBe(bordas);
      });
    }

    /**
     * ☠️ O QUE O CONSERTO NÃO PODE ENGOLIR — vale para TODA action do módulo.
     *
     * `requireAppContext` redireciona quem não tem sessão, e `redirect()` do
     * Next sinaliza POR EXCEÇÃO. Capturá-la trocaria a ida para o login por um
     * toast numa tela morta — o beco de volta, por outra porta.
     *
     * É a trava que reprova quem "melhorar" o conserto envolvendo a action
     * inteira num `try`.
     */
    it(`${acao.nome} — o sinal de redirecionamento do Next atravessa`, async () => {
      const redirecionar = Object.assign(new Error("NEXT_REDIRECT"), {
        digest: "NEXT_REDIRECT;replace;/entrar;307;",
      });
      const b = await bancada(acao, { contextoLanca: redirecionar });
      const r = await b.rodar();

      expect(r).toMatchObject({ rejeitou: true });
      expect((r as { erro: unknown }).erro).toBe(redirecionar);
    });
  }
});
