// @vitest-environment node
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { CanonicalFieldKey, StructuredProntuario, TemplateSection } from "@repo/contracts";
import { renderDocumentPdf, renderProntuarioPdf, renderReceiptPdf } from "@/lib/pdf";

/**
 * TODO CAMPO DE TEXTO QUE VAI PARA UM PDF PASSA PELO SANEAMENTO — e, quando
 * não passa, o médico é informado de QUAL campo e QUAL caractere.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE NÃO NOMEIA NENHUMA FUNÇÃO
 *
 * Esta classe de defeito foi consertada QUATRO vezes por instância (F1, G1/R1,
 * T1–T4) e sobreviveu todas: o gate apontava um `drawText`, o conserto ia
 * naquele `drawText`, e sobrava irmão. Na avaliação do sprint 3 sobrou o
 * terceiro gerador INTEIRO — `renderReceiptPdf` estourava
 * `WinAnsi cannot encode "…" (0x200b)` no `clinicName` (medido no HEAD `5b8629b`,
 * antes deste conserto) enquanto os outros dois já devolviam o nosso erro em
 * português.
 *
 * Uma trava que exigisse "o gerador X chama a função Y" guardaria o conserto,
 * não a propriedade — e o quinto caminho de desenho passaria por ela igual. As
 * asserções aqui são todas sobre a SAÍDA OBSERVÁVEL de um gerador chamado como
 * a produção o chama:
 *
 *   1. caractere impossível em QUALQUER campo → erro NOSSO, em português;
 *   2. a mensagem NOMEIA o campo — e mensagens de campos diferentes são
 *      diferentes entre si (mensagem constante não passa);
 *   3. a mensagem não usa o nome da PROPRIEDADE (`clinicName`): quem a lê está
 *      com o paciente na frente, não com o código aberto;
 *   4. caractere invisível (o "colar do Word") não derruba emissão nenhuma.
 *
 * ⚠️ A varredura é AUTOMÁTICA sobre os campos de texto da entrada — não há
 * lista de campos para envelhecer. Campo de texto novo entra na varredura no
 * dia em que nascer, e o caso `todo campo de texto é coberto` reprova até
 * alguém dizer que palavra o médico precisa ler.
 */

/** Cirílico maiúsculo Д (U+0414): não existe em WinAnsi, e não tem equivalente. */
const IMPOSSIVEL = "Д";
/** Zero-width space: chega colado do Word/HTML, é invisível, e derrubava a emissão. */
const INVISIVEL = "\u200B";

/**
 * A palavra que a mensagem PRECISA conter para o médico saber onde olhar.
 *
 * ⚠️ Vocabulário do consultório, escrito à mão — não é cópia do rótulo do
 * código. Se fosse cópia, trocar "nome da clínica" por "nome do paciente" no
 * código e no teste passaria: a asserção concordaria com o defeito.
 */
const PALAVRA_DO_CAMPO: Record<string, string> = {
  clinicName: "clínica",
  patientName: "paciente",
  doctorName: "profissional",
  doctorCrm: "CRM",
  doctorCrmUf: "UF",
  body: "conteúdo",
  kind: "tipo",
  verificationProtocol: "protocolo",
  receiptNumber: "número",
  description: "descrição",
  methodLabel: "pagamento",
  issuerName: "emissor",
  issuerCrm: "CRM",
  authorName: "profissional",
  authorCrm: "CRM",
  contentHash: "integridade",
};

const DOCUMENTO = {
  kind: "RECEITA" as const,
  clinicName: "Clínica Boa Saúde",
  doctorName: "Dra. Ana Souza",
  doctorCrm: "123456",
  doctorCrmUf: "SP",
  patientName: "Maria Aparecida da Silva",
  body: "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.",
  issuedAt: new Date("2026-08-26T15:00:00Z"),
  verificationProtocol: "ZZZZ9999YYYY8888XXXX7777WW",
};

const RECIBO = {
  clinicName: "Clínica Boa Saúde",
  receiptNumber: "AB12CD34",
  patientName: "Maria Aparecida da Silva",
  description: "Consulta de retorno em 26/08/2026",
  amountCents: 25000,
  methodLabel: "Pix" as string | null,
  paidAt: new Date("2026-08-26T15:00:00Z"),
  issuerName: "Dra. Ana Souza",
  issuerCrm: "123456",
};

const PRONTUARIO = {
  clinicName: "Clínica Boa Saúde",
  patientName: "Maria Aparecida da Silva",
  content: { conduta: "Repouso e hidratação." } as StructuredProntuario,
  sections: [{ label: "Plano", keys: ["conduta" as CanonicalFieldKey] }] as TemplateSection[],
  contentHash: "a".repeat(64),
  authorName: "Dra. Ana Souza",
  authorCrm: "123456",
  approvedAt: new Date("2026-08-26T15:00:00Z"),
};

/** Os campos de TEXTO da entrada — os únicos que podem carregar um caractere. */
function camposDeTexto(entrada: object): string[] {
  return Object.entries(entrada)
    .filter(([, valor]) => typeof valor === "string")
    .map(([chave]) => chave);
}

async function erroAoInjetar(
  render: (entrada: never) => Promise<Uint8Array>,
  entrada: object,
  campo: string,
  caractere: string,
): Promise<Error> {
  try {
    await render({ ...entrada, [campo]: `${(entrada as Record<string, string>)[campo]}${caractere}` } as never);
  } catch (e) {
    return e as Error;
  }
  throw new Error(`o campo "${campo}" aceitou ${JSON.stringify(caractere)} sem recusar`);
}

/**
 * A mesma bateria para os três geradores. Eles não compartilham layout nem
 * finalidade — compartilham a classe do defeito, e é a classe que se prova.
 */
function provaDeSaneamento(
  nome: string,
  entrada: object,
  render: (entrada: never) => Promise<Uint8Array>,
) {
  describe(nome, () => {
    const campos = camposDeTexto(entrada);

    it("todo campo de texto da entrada é coberto por esta varredura", () => {
      /*
       * A trava da própria trava. Campo de texto novo na entrada do gerador
       * cai aqui antes de cair em produção — e a correção é dizer que palavra
       * o médico precisa ler, não desligar o caso.
       */
      expect(campos.length).toBeGreaterThan(0);
      const semPalavra = campos.filter((c) => !PALAVRA_DO_CAMPO[c]);
      expect(semPalavra, "campo de texto sem palavra declarada em PALAVRA_DO_CAMPO").toEqual([]);
    });

    it("caractere impossível: o erro é NOSSO, nomeia o campo e nomeia o caractere", async () => {
      for (const campo of campos) {
        const erro = await erroAoInjetar(render, entrada, campo, IMPOSSIVEL);
        const msg = erro.message;

        // 1. É o nosso erro, em português — nunca o do pdf-lib, em inglês.
        expect(msg, `${campo}: mensagem do pdf-lib vazando`).not.toMatch(/WinAnsi|cannot encode/i);

        // 2. Nomeia o CARACTERE — as duas formas, porque a impressa é invisível
        //    em metade dos casos e o code point é o que se dita ao suporte.
        expect(msg, `${campo}: não diz QUAL caractere`).toContain(IMPOSSIVEL);
        expect(msg, `${campo}: não diz o code point`).toContain("U+0414");

        // 3. Nomeia o CAMPO, no vocabulário de quem lê.
        expect(msg, `${campo}: não diz EM QUE CAMPO`).toContain(PALAVRA_DO_CAMPO[campo]);

        // 4. E não no vocabulário de quem escreveu o código.
        expect(msg, `${campo}: a mensagem devolve o nome da propriedade`).not.toContain(campo);
      }
    });

    it("a mensagem DISTINGUE os campos — não é uma frase só para todos", async () => {
      /*
       * ☠️ O caso que separa "nomear o campo" de "parecer que nomeia": uma
       * mensagem constante satisfaz tudo que fala do caractere. Aqui dois
       * campos com o MESMO caractere têm de produzir mensagens diferentes.
       */
      const mensagens = await Promise.all(
        campos.map(async (campo) => (await erroAoInjetar(render, entrada, campo, IMPOSSIVEL)).message),
      );
      expect(new Set(mensagens).size, "campos diferentes produziram a mesma mensagem").toBe(
        mensagens.length,
      );
    });

    it("caractere invisível não derruba a emissão em campo nenhum", async () => {
      /*
       * O gesto real: colar do Word. NBSP e zero-width chegam pelo mesmo gesto,
       * e recusar o invisível manda o médico caçar o que ele não consegue ver —
       * então o invisível se NORMALIZA, e a emissão sai.
       */
      for (const campo of campos) {
        const valor = (entrada as Record<string, string | undefined>)[campo];
        // Sem esta âncora, um campo que sumisse da entrada viraria `undefined` e
        // o caso passaria medindo um PDF sem o caractere que ele diz testar.
        expect(valor, `o campo "${campo}" sumiu da entrada`).toBeTypeOf("string");
        const texto = valor as string;
        const bytes = await render({
          ...entrada,
          // No MEIO do valor: colado no começo, um `trim()` de borda o comeria e
          // o caso aprovaria sem que o saneamento tivesse feito nada.
          [campo]: `${texto.slice(0, 1)}${INVISIVEL}${texto.slice(1)}`,
        } as never);
        expect(bytes.length, `${campo}: PDF vazio`).toBeGreaterThan(0);
        expect(Buffer.from(bytes.slice(0, 5)).toString("latin1")).toBe("%PDF-");
      }
    });
  });
}

provaDeSaneamento("documento médico (receita, atestado, pedido)", DOCUMENTO, (e) =>
  renderDocumentPdf(e),
);
provaDeSaneamento("recibo de honorários", RECIBO, (e) => renderReceiptPdf(e));
provaDeSaneamento("prontuário aprovado", PRONTUARIO, (e) => renderProntuarioPdf(e));

/**
 * Extrai cada trecho de texto DESENHADO, com onde ele começa e de que tamanho.
 *
 * ⚠️ Buscar nos bytes não funciona: o pdf-lib comprime o content stream com
 * Flate e emite o texto em HEX dentro dele. Descomprimir e decodificar é a
 * única leitura que não dá falso negativo — foi assim que uma trava anterior
 * deste sprint acabou assertando `length > 0` e comprando confiança à toa.
 */
function trechosDesenhados(bytes: Uint8Array): { x: number; size: number; texto: string }[] {
  const bruto = Buffer.from(bytes);
  const mapa = bruto.toString("latin1");
  let streams = "";
  let cursor = 0;
  for (;;) {
    const marca = mapa.indexOf("stream", cursor);
    if (marca < 0) break;
    if (mapa.slice(marca - 3, marca) === "end") {
      cursor = marca + "stream".length;
      continue;
    }
    let inicio = marca + "stream".length;
    if (mapa.charCodeAt(inicio) === 13) inicio += 1;
    if (mapa.charCodeAt(inicio) === 10) inicio += 1;
    const fim = mapa.indexOf("endstream", inicio);
    if (fim < 0) break;
    try {
      streams += inflateSync(bruto.subarray(inicio, fim)).toString("latin1");
    } catch {
      /* não-Flate (o PNG do QR, por exemplo) */
    }
    cursor = fim + "endstream".length;
  }

  const trechos: { x: number; size: number; texto: string }[] = [];
  for (const bloco of streams.split("BT").slice(1)) {
    const corpo = bloco.split("ET")[0] ?? bloco;
    const tf = /\/\S+\s+([\d.]+)\s+Tf/.exec(corpo);
    const tm = /1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm/.exec(corpo);
    const tj = /<([0-9A-Fa-f]+)>\s*Tj/.exec(corpo);
    if (!tf || !tm || !tj) continue;
    trechos.push({
      x: Number(tm[1]),
      size: Number(tf[1]),
      texto: Buffer.from(tj[1]!, "hex").toString("latin1"),
    });
  }
  return trechos;
}

describe("recibo de honorários: o texto não sai do papel", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * A OUTRA METADE DA MESMA CLASSE — e ela precisa de asserção PRÓPRIA.
   *
   * Sanear e caber são propriedades diferentes, e o saneamento na entrada
   * esconde isso: com os campos já saneados, um `drawText` cru volta a NÃO
   * derrubar a emissão — ele só desenha para fora da folha, em silêncio, que é
   * exatamente o defeito B433/B434. Medido: com o `line()` do recibo desenhando
   * cru de novo, os 13 casos de saneamento acima seguiam VERDES.
   *
   * ⚠️ ESCOPO DECLARADO, e é escolha, não descuido: a régua está no RECIBO
   * porque é o gerador que este conserto converteu. A geometria do documento e
   * do prontuário é medida em `verificacao-protocolo-e-pdf.test.ts` e, desde a
   * B439, em `pdf-geometria-do-papel.test.ts` — que varre os TRÊS geradores.
   *
   * ✅ ATUALIZADO (27/08/2026, B439): a linha de autoria do rodapé do prontuário
   * (`Aprovado por …`) era achado ABERTO aqui, com estouro medido acima de ~59
   * caracteres de nome. **Está fechada.** A pilha do pé da folha passou a ancorar
   * cada bloco acima do topo MEDIDO do bloco de baixo, nos três geradores: o
   * prontuário saiu de `x=748,4` (nome de 120 chars numa folha de 595,28) para
   * zero estouro. Não reabra este parágrafo sem medir de novo.
   *
   * ⚠️ FURO DECLARADO da medição: a largura é calculada com Helvetica REGULAR,
   * então trecho em negrito é subestimado. Erra para o lado de deixar passar,
   * nunca para o de reprovar código correto.
   */
  const LARGURA_A4 = 595.28;

  async function medir(over: Partial<typeof RECIBO>): Promise<{ x: number; largura: number; texto: string }[]> {
    const bytes = await renderReceiptPdf({ ...RECIBO, ...over });
    const doc = await PDFDocument.create();
    const helvetica = await doc.embedFont(StandardFonts.Helvetica);
    return trechosDesenhados(bytes).map((t) => ({
      x: t.x,
      largura: helvetica.widthOfTextAtSize(t.texto, t.size),
      texto: t.texto,
    }));
  }

  it("nenhum trecho termina fora da folha, com os campos no teto do que o produto aceita", async () => {
    /*
     * Os tetos são os REAIS, não inventados: `description` tem `.max(140)` em
     * `packages/contracts/src/financeiro.ts` e a emissão ainda concatena
     * " em {data}"; o nome do paciente tem 200 no Zod; o cadastro de
     * profissional aceita 120 e o signup não tem `.max()` nenhum.
     */
    const casos: Partial<typeof RECIBO>[] = [
      { description: `${"Sessão de fisioterapia respiratória pós-operatória ".repeat(3)}em 26/08/2026` },
      { patientName: "Maria".padEnd(200, " Aparecida") },
      { issuerName: "Dra. Ana".padEnd(120, "stácia") },
      { clinicName: "Clínica".padEnd(160, " Integrada") },
    ];
    for (const caso of casos) {
      const trechos = await medir(caso);
      /*
       * ☠️ O LAÇO VAZIO É VERDADEIRO — e a régua de borda deste mesmo sprint já
       * saiu com esse furo (achado (c) do `evaluator`). Um parser que devolvesse
       * `[]` aprovaria qualquer geometria. Duas âncoras antes de medir: houve
       * trecho, e o valor comprido do caso ESTÁ entre os trechos.
       */
      expect(trechos.length, "o parser não achou texto — a régua abaixo seria vácuo").toBeGreaterThan(5);
      const desenhado = trechos.map((t) => t.texto).join(" ");
      const pedaco = Object.values(caso)[0]!.toString().trim().slice(0, 20);
      expect(desenhado, `o valor comprido do caso não foi desenhado: "${pedaco}"`).toContain(pedaco);

      for (const trecho of trechos) {
        expect(
          trecho.x + trecho.largura,
          `saiu do papel: "${trecho.texto.slice(0, 40)}…" começa em ${trecho.x} e mede ${trecho.largura}`,
        ).toBeLessThanOrEqual(LARGURA_A4);
      }
    }
  });
});

describe("conteúdo clínico do prontuário", () => {
  it("o campo clínico é nomeado pelo rótulo que o médico vê na revisão", async () => {
    /*
     * `content` é `Json` aninhado e não é campo de texto de nível de cima — a
     * varredura acima não o alcança. O rótulo aqui é o do `CANONICAL_FIELDS`,
     * que é o MESMO nome da tela de revisão: a mensagem manda o médico para o
     * campo certo do formulário, não para "o prontuário".
     */
    let erro: Error | undefined;
    try {
      await renderProntuarioPdf({
        ...PRONTUARIO,
        content: { conduta: `Dose dupla ${IMPOSSIVEL}` } as StructuredProntuario,
      });
    } catch (e) {
      erro = e as Error;
    }
    expect(erro, "conteúdo clínico com caractere impossível não foi recusado").toBeDefined();
    expect(erro!.message).not.toMatch(/WinAnsi|cannot encode/i);
    expect(erro!.message.toLowerCase()).toContain("conduta");
    expect(erro!.message).toContain("U+0414");
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * SEPARADORES DE ESPAÇO — o espaço de entrada que faltava  (n11, n10)
 * ────────────────────────────────────────────────────────────────────── */

/**
 * ☠️ ACHADO n11/n10 DO GATE `testar-sistema:discriminacao`, faixa 7 🟡.
 *
 * A normalização de espaço de `prepararTextoParaPdf` tem DUAS metades, e o gate
 * mediu que apagar qualquer uma delas passa nos 1.074 casos — porque o espaço de
 * entrada dos casos de saneamento cobre **só o NBSP**, que é justamente o único
 * separador que **não precisa** da normalização (ele é imprimível em WinAnsi).
 *
 * Medido pelo gate, em bancada isolada:
 *
 * | entrada               | com a normalização | sem ela                 |
 * |-----------------------|--------------------|-------------------------|
 * | TAB (`U+0009`)        | ok                 | **estoura** `U+9`       |
 * | NBSP (`U+00A0`)       | ok                 | ok (imprimível)         |
 * | espaço fino (`U+2009`)| ok                 | **estoura** `U+2009`    |
 *
 * 🔴 Colar de planilha é gesto de consultório — posologia montada no Excel, lista
 * de exames colada de um PDF. Sem a normalização, o médico leva um erro de
 * emissão no rosto por causa de um caractere que ele não vê e não digitou. O
 * caso NÃO enumera as duas metades da função: ele afirma a propriedade, que é
 * *um separador se comporta como separador*.
 */
describe("todo separador que chega por gesto de consultório se comporta como espaço", () => {
  const ANTES = "Dipirona";
  const DEPOIS = "500mg";

  /**
   * Cada um chega por um gesto REAL, e o gesto está no rótulo.
   *
   * ⚠️ Escritos por CODE POINT, nunca pelo caractere literal: são todos
   * invisíveis, e um deles colado à mão no arquivo vira um espaço comum na
   * primeira vez que alguém abrir isto num editor que "limpa" espaço em branco.
   * O caso passaria medindo U+0020 — que é exatamente o que ele existe para NÃO
   * medir.
   */
  const SEPARADORES: [string, string][] = [
    ["TAB (U+0009) — colar de planilha", "\u0009"],
    ["tabulação vertical (U+000B)", "\u000B"],
    ["NBSP (U+00A0) — colar de HTML", "\u00A0"],
    ["espaço de figura (U+2007) — colar de relatório", "\u2007"],
    ["espaço fino (U+2009) — colar do Word", "\u2009"],
    ["espaço fino estreito (U+202F)", "\u202F"],
    ["separador de linha (U+2028) — colar de editor", "\u2028"],
  ];

  it.each(SEPARADORES)(
    "🔴 %s: a emissão sai e as duas palavras chegam ao papel",
    async (rotulo, separador) => {
      const bytes = await renderDocumentPdf({
        ...DOCUMENTO,
        body: `${ANTES}${separador}${DEPOIS} de 6/6h por 3 dias.`,
      });
      const trechos = trechosDesenhados(bytes);
      // Âncora contra o laço vazio: o parser achou o que medir.
      expect(trechos.length, `[${rotulo}] o parser não achou texto`).toBeGreaterThan(5);
      const desenhado = trechos.map((t) => t.texto).join(" ");
      expect(desenhado, `[${rotulo}] a palavra ANTES do separador não chegou ao papel`).toContain(
        ANTES,
      );
      expect(desenhado, `[${rotulo}] a palavra DEPOIS do separador não chegou ao papel`).toContain(
        DEPOIS,
      );
    },
  );

  it("🔴 a quebra de linha que o médico digitou vira uma linha no papel — os três finais", async () => {
    /*
     * A outra metade da normalização, e a que fecha o n10. Os três finais de
     * linha chegam pelo mesmo gesto de colar, de sistemas diferentes: `\n`
     * (unix, e o que o `<textarea>` manda), `\r\n` (Windows) e `\r` sozinho
     * (exportação de planilha antiga, e o que o Excel do Mac ainda produz).
     *
     * 🔴 A propriedade é *duas linhas que o médico separou não podem virar uma*.
     * Numa posologia, "Tomar 1 comprimido" e "Aplicar 2 gotas" grudados viram
     * uma instrução que ninguém escreveu — e o papel é imutável depois de
     * assinado (invariante 6), sem backfill pela D56.
     *
     * ⚠️ O comentário do gerador atribui o conserto do CRLF à linha errada: quem
     * transforma o `\r` de um CRLF em algo inofensivo é a normalização de
     * espaço, não a de fim de linha. Quem precisa da de fim de linha é o `\r`
     * SOZINHO — sem ela ele vira espaço e as duas linhas grudam. Por isso os
     * três finais estão aqui, e não só o CRLF.
     */
    for (const [rotulo, fim] of [
      ["LF (unix / textarea)", "\n"],
      ["CRLF (Windows)", "\r\n"],
      ["CR sozinho (planilha antiga)", "\r"],
    ] as const) {
      const bytes = await renderDocumentPdf({
        ...DOCUMENTO,
        body: `Tomar um comprimido${fim}Aplicar duas gotas${fim}Retornar em sete dias`,
      });
      const trechos = trechosDesenhados(bytes);
      expect(trechos.length, `[${rotulo}] o parser não achou texto`).toBeGreaterThan(5);

      const desenhado = trechos.map((t) => t.texto);
      // 1. Nada se perdeu.
      for (const pedaco of ["Tomar um comprimido", "Aplicar duas gotas", "Retornar em sete dias"]) {
        expect(desenhado.join(" "), `[${rotulo}] "${pedaco}" não chegou ao papel`).toContain(pedaco);
      }
      // 2. E nada grudou: nenhuma linha desenhada carrega duas das três.
      for (const linha of desenhado) {
        const juntas = ["Tomar um comprimido", "Aplicar duas gotas", "Retornar em sete dias"].filter(
          (p) => linha.includes(p),
        );
        expect(
          juntas.length,
          `[${rotulo}] a linha desenhada "${linha.slice(0, 60)}" juntou ${juntas.length} linhas que o médico separou`,
        ).toBeLessThanOrEqual(1);
      }
    }
  });
});
