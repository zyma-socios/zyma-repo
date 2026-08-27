// @vitest-environment node
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  StandardFonts,
  type PDFFont,
} from "pdf-lib";
import type {
  CanonicalFieldKey,
  StructuredProntuario,
  TemplateSection,
} from "@repo/contracts";
import {
  renderDocumentPdf,
  renderProntuarioPdf,
  renderReceiptPdf,
} from "@/lib/pdf";

/**
 * O QUE O PAPEL TEM DE GARANTIR, medido no artefato — sprint 3 da
 * `SPEC-ICP-CERTILLION`. Carrega as tags AC-3.2.1 e AC-3.2.4.
 *
 * 🔴 B424 — CONFIRA POR ARQUIVO: a tag `AC-3.x.y` daqui colide com a
 * `SPEC-ASSISTENTE-IA`, que também tem sprint 3 e testes em `apps/web`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE NÃO CITA COORDENADA NENHUMA
 *
 * A regra permanente do `AGENTS.md` — *trava escrita em resposta a um achado
 * prova a PROPRIEDADE, nunca a forma do conserto* — nasceu deste sprint, com
 * quatro episódios medidos num lote só. Aqui ela é levada a sério: **nenhuma
 * asserção deste arquivo conhece um `y`, um `margin` ou uma frase do gerador.**
 * Tudo que ele afirma é verificável olhando só o PDF que saiu:
 *
 *  1. duas tintas não caem no mesmo lugar;
 *  2. a identificação do prescritor cabe embaixo da linha de assinatura;
 *  3. o protocolo é LEGÍVEL em toda folha, não só embutido numa URL;
 *  4. cada folha diz qual é e de quantas.
 *
 * As quatro respondem perguntas DIFERENTES da regra que já existia em
 * `verificacao-protocolo-e-pdf.test.ts` (*"a tinta caiu dentro da folha?"*).
 * Cair dentro da folha e cair em cima de outra tinta são eixos independentes —
 * e o gate `testar-sistema:discriminacao` mediu os dois sobreviventes disso.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A RÉGUA VERTICAL, DECLARADA, E POR QUE ELA ERRA PARA UM LADO SÓ
 *
 * O retângulo de um trecho vai da LINHA DE BASE até o topo do glifo mais alto —
 * `font.heightAtSize(size, { descender: false })`, que é a métrica que a
 * PRÓPRIA fonte declara, não um número que eu escolhi. O descendente (a perna
 * do "p", do "g") fica de fora de propósito: incluí-lo é medir a caixa de linha
 * e não a tinta, e isso acusa de sobreposição um par de linhas que só está
 * apertado. Medido no HEAD: com o descendente na conta, um nome de médico de
 * 120 caracteres acusava 1,9pt de "sobreposição" que na tinta é 0,26pt de
 * FOLGA.
 *
 * O preço é conhecido e é o lado certo de errar: um descendente que encoste no
 * topo da linha de baixo passa batido. ⛔ Quem afrouxar mais que isto — somar
 * tolerância, ignorar par por rótulo — está guardando o layout de hoje, não a
 * propriedade.
 */

/* ────────────────────────────────────────────────────────────────────────
 * A LEITURA DO ARTEFATO
 * ────────────────────────────────────────────────────────────────────── */

/**
 * O content stream de cada página, SEPARADO por página.
 *
 * ☠️ SEPARAR POR PÁGINA NÃO É DETALHE — é o que decide se a asserção de
 * sobreposição diz a verdade. Concatenando o documento inteiro (que é o que
 * `posicoesDeTexto` faz, e está certo para a régua de borda), o cabeçalho de
 * continuação da folha 2 e o da folha 3 têm o MESMO `y` e o MESMO `x`, e
 * apareceriam como colisão de 100% da largura. A régua acusaria o layout
 * correto e seria desligada na primeira semana.
 *
 * Os refs saem do `/Contents` de cada página pelo próprio pdf-lib, e não da
 * ordem em que os `stream … endstream` aparecem no arquivo: a ordem dos objetos
 * no arquivo é escolha do serializador, não contrato.
 */
async function conteudoPorPagina(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents();
    const refs =
      contents instanceof PDFArray
        ? contents.asArray()
        : contents
          ? [contents]
          : [];
    let saida = "";
    for (const ref of refs) {
      const obj = pdf.context.lookup(ref);
      if (!(obj instanceof PDFRawStream)) continue;
      try {
        saida += inflateSync(Buffer.from(obj.contents)).toString("latin1");
      } catch {
        // Stream não-Flate: não é content stream de página.
        saida += Buffer.from(obj.contents).toString("latin1");
      }
    }
    return saida;
  });
}

/**
 * WinAnsi (CP1252), que é como o pdf-lib grava — NÃO latin1.
 *
 * ⚠️ A faixa 0x80–0x9F é onde os dois padrões divergem, e é onde mora o
 * travessão do corpo clínico. Decodificar errado ali faz `widthOfTextAtSize`
 * estourar, ou pior: medir a largura de outro caractere em silêncio.
 */
const ALTO_WINANSI = [
  8364, 0, 8218, 402, 8222, 8230, 8224, 8225, 710, 8240, 352, 8249, 338, 0, 381,
  0, 0, 8216, 8217, 8220, 8221, 8226, 8211, 8212, 732, 8482, 353, 8250, 339, 0,
  382, 376,
];
function deWinAnsi(buf: Buffer): string {
  let saida = "";
  for (const b of buf) {
    const cp = b >= 0x80 && b <= 0x9f ? ALTO_WINANSI[b - 0x80]! : b;
    saida += String.fromCharCode(cp === 0 ? 0x3f : cp);
  }
  return saida;
}

interface Tinta {
  pagina: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  texto: string;
  /** `false` para o QR: imagem também é tinta, e não tem texto para comparar. */
  ehTexto: boolean;
}

/**
 * Todo retângulo de tinta do PDF: os trechos de texto e as imagens desenhadas.
 *
 * ⚠️ O TAMANHO E A FONTE VÊM DO `Tf`, nunca de suposição. Um trecho medido com
 * Helvetica regular quando foi desenhado em bold é subestimado — a linha do
 * médico é bold e foi assim que o achado T6 do `verificar-seguranca:full`
 * passou por uma trava que existia.
 */
async function tintasDoPdf(bytes: Uint8Array): Promise<Tinta[]> {
  const paginas = await conteudoPorPagina(bytes);
  const aferidor = await PDFDocument.create();
  const regular = await aferidor.embedFont(StandardFonts.Helvetica);
  const negrito = await aferidor.embedFont(StandardFonts.HelveticaBold);
  const saida: Tinta[] = [];

  paginas.forEach((ops, pagina) => {
    const reTexto =
      /\/([^\s]+) ([\d.]+) Tf[\s\S]{0,80}?1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)>\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = reTexto.exec(ops)) !== null) {
      const texto = deWinAnsi(Buffer.from(m[5]!, "hex"));
      // Trecho em branco não deixa tinta: incluí-lo inventaria colisão.
      if (texto.trim() === "") continue;
      const size = Number(m[2]);
      const fonte: PDFFont = m[1]!.includes("Bold") ? negrito : regular;
      const x = Number(m[3]);
      const y = Number(m[4]);
      saida.push({
        pagina,
        x0: x,
        x1: x + fonte.widthOfTextAtSize(texto, size),
        y0: y,
        y1: y + fonte.heightAtSize(size, { descender: false }),
        texto,
        ehTexto: true,
      });
    }

    /*
     * As imagens. O pdf-lib emite uma CADEIA de matrizes `cm` antes do `Do`
     * (translação, identidade, escala, identidade) — compor é obrigatório, e a
     * ordem importa: cada `cm` pré-multiplica a CTM, então o ponto atravessa da
     * ÚLTIMA para a PRIMEIRA. Declarar o retângulo em vez de lê-lo foi o achado
     * B1, e ler só o PRIMEIRO `Do` foi o n38.
     */
    for (const bloco of ops.split(/\bq\b/).slice(1)) {
      const corte = bloco.indexOf(" Do");
      if (corte < 0) continue;
      const matrizes: [number, number, number, number][] = [];
      const reCm = /([\d.-]+) 0 0 ([\d.-]+) ([\d.-]+) ([\d.-]+) cm/g;
      let c: RegExpExecArray | null;
      while ((c = reCm.exec(bloco.slice(0, corte))) !== null) {
        matrizes.push([Number(c[1]), Number(c[2]), Number(c[3]), Number(c[4])]);
      }
      if (matrizes.length === 0) continue;
      const aplicar = (px: number, py: number): [number, number] => {
        let x = px;
        let y = py;
        for (let k = matrizes.length - 1; k >= 0; k -= 1) {
          const [a, d, e, f] = matrizes[k]!;
          x = a * x + e;
          y = d * y + f;
        }
        return [x, y];
      };
      const [ax, ay] = aplicar(0, 0);
      const [bx, by] = aplicar(1, 1);
      saida.push({
        pagina,
        x0: Math.min(ax, bx),
        x1: Math.max(ax, bx),
        y0: Math.min(ay, by),
        y1: Math.max(ay, by),
        texto: "«imagem»",
        ehTexto: false,
      });
    }
  });

  return saida;
}

/**
 * Quantos trechos de texto o PDF de fato DESENHA — contados no operador, não
 * no meu regex.
 *
 * ☠️ ISTO EXISTE PORQUE O PARSER ACIMA É CEGO A `drawText` MULTILINHA — achado
 * do gate `testar-sistema:discriminacao`, 3ª rodada, faixa 🟡.
 *
 * `tintasDoPdf` casa `… Tf … Tm <hex> Tj`: um `Tm` por trecho. Mas `page.drawText`
 * com `\n` embutido emite **um `Tm` e depois `T*`** para cada linha seguinte —
 * ou seja, a régua enxerga só a PRIMEIRA linha de qualquer bloco multilinha, e
 * as outras somem da medição. É a estrutura exata do n38 (ler o primeiro item e
 * supor que só existe um), e no HEAD `f19417c` ela estava defendida por
 * acidente: a régua ¼–¾ exige `autoria.length >= 2`, e foi ela que matou as
 * duas mutações que o gate tentou.
 *
 * ✅ A propriedade é a mesma família do `contarImagens === 1` do n38: **a régua
 * tem de ler TUDO que foi desenhado**. Se o número de tintas de texto for menor
 * que o número de `Tj` com conteúdo, a medição é parcial e todo `toEqual([])`
 * abaixo dela vira meia-verdade.
 *
 * ⛔ Quando este contador reprovar, o conserto é ENSINAR O PARSER a ler `T*` (a
 * linha de baixo, deslocada pelo `TL`), nunca afrouxar o contador.
 */
function trechosDesenhados(ops: string): number {
  /*
   * O operador de array (`[ … ] TJ`) desenha texto e o parser não o lê de jeito
   * nenhum. Hoje o pdf-lib não o emite; no dia em que emitir, esta âncora
   * precisa reprovar em vez de contar errado.
   */
  expect(
    /\]\s*TJ/.test(ops),
    "o stream usa o operador de array `TJ` — o parser desta régua não o lê",
  ).toBe(false);
  let n = 0;
  const re = /<([0-9A-Fa-f]*)>\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(ops)) !== null) {
    // Mesma regra do parser: trecho em branco não deixa tinta e não conta.
    if (deWinAnsi(Buffer.from(m[1]!, "hex")).trim() !== "") n += 1;
  }
  return n;
}

/**
 * As tintas do PDF, com a prova de que a leitura foi COMPLETA.
 *
 * Todo caso deste arquivo passa por aqui: uma régua que mede um subconjunto do
 * que foi desenhado responde "não há sobreposição" sobre o que ela não viu.
 */
async function tintasConferidas(bytes: Uint8Array, rotulo: string): Promise<Tinta[]> {
  const tintas = await tintasDoPdf(bytes);
  const paginas = await conteudoPorPagina(bytes);
  const desenhados = paginas.reduce((soma, ops) => soma + trechosDesenhados(ops), 0);
  const lidos = tintas.filter((t) => t.ehTexto).length;
  expect(
    lidos,
    `[${rotulo}] a régua leu ${lidos} trechos de texto e o PDF desenhou ${desenhados} — ` +
      `o que não foi lido não foi medido (drawText multilinha emite um Tm e vários Tj)`,
  ).toBe(desenhados);
  return tintas;
}

/** Os pares que se cruzam, com quanto se cruzam — a mensagem é o diagnóstico. */
function sobreposicoes(tintas: Tinta[]): string[] {
  const achados: string[] = [];
  for (let i = 0; i < tintas.length; i += 1) {
    for (let j = i + 1; j < tintas.length; j += 1) {
      const a = tintas[i]!;
      const b = tintas[j]!;
      if (a.pagina !== b.pagina) continue;
      const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const dy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (dx <= 0 || dy <= 0) continue;
      achados.push(
        `folha ${a.pagina + 1}: ${dx.toFixed(1)}×${dy.toFixed(1)}pt entre ` +
          `"${a.texto.slice(0, 38)}" em (${a.x0.toFixed(1)}, ${a.y0.toFixed(1)}) e ` +
          `"${b.texto.slice(0, 38)}" em (${b.x0.toFixed(1)}, ${b.y0.toFixed(1)})`,
      );
    }
  }
  return achados;
}

/* ────────────────────────────────────────────────────────────────────────
 * A ENTRADA
 * ────────────────────────────────────────────────────────────────────── */

/**
 * ⚠️ Protocolo FIXO e SEM DÍGITO. Dois motivos, os dois medidos:
 *
 *  · o caso da numeração de página procura um par de números no trecho, e um
 *    protocolo aleatório com dígitos pode, por azar, formar o par procurado —
 *    daria um verde que não se reproduz;
 *  · protocolo fixo torna a mensagem de falha comparável entre execuções.
 *
 * As 26 letras estão todas no alfabeto Crockford do gerador (sem I/L/O/U).
 */
const PROTOCOLO = "ZYMAKTVWXPQRSTVWXYZBCDFGHJ";

/** Uma linha de corpo clínico SEM dígito nenhum — ver o `PROTOCOLO` acima. */
const LINHA_SEM_DIGITO = "Manter repouso relativo e hidratacao oral abundante.";

function entrada(over: Partial<Parameters<typeof renderDocumentPdf>[0]> = {}) {
  return {
    kind: "RECEITA" as const,
    clinicName: "Clínica Boa Saúde",
    doctorName: "Dra. Ana Souza",
    doctorCrm: "123456",
    doctorCrmUf: "SP",
    patientName: "Maria Aparecida da Silva",
    body: "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.",
    issuedAt: new Date("2026-08-26T14:00:00Z"),
    verificationProtocol: PROTOCOLO,
    ...over,
  };
}

/**
 * O espaço de entrada da régua de sobreposição — um PRODUTO, não uma união.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ELE ERA UMA CRUZ, E O GATE ATRAVESSOU PELO BURACO — achado **Q35** do
 * `testar-sistema:discriminacao`, 3ª rodada.
 *
 * A lista anterior tinha `atestado` e `pedido de exame` com corpo e nome
 * CURTOS, e tinha `corpo denso` e `nome comprido` herdando `kind: RECEITA`. O
 * par que quebra a pilha — corpo denso **×** nome comprido — só existia dentro
 * de `RECEITA`, no caso de regressão da B439. Quebrando a pilha SÓ para
 * `ATESTADO`, o gate mediu 198,2×2,9pt de tinta sobre tinta com **117 casos
 * verdes**: a B439 inteira, viva, em outro `kind`.
 *
 * ⚠️ É a lição do T6 pela terceira vez no mesmo sprint — *"a regra era geral, o
 * espaço de entrada não era"* — e da terceira vez dentro do arquivo escrito
 * citando essa lição. A regra permanente que o gate propõe fecha justamente
 * isto: **a trava tem de provar a propriedade em TODO o domínio dela — todo
 * gerador, todo `kind`, toda entrada — e não num ponto escolhido.**
 *
 * ✅ Agora `CASOS` é `kind × corpo × nome`, mais os eixos que não pertencem ao
 * produto (paciente/clínica no teto, médico sem CRM) cruzados com os três
 * `kind`. Nenhuma combinação depende de alguém ter lembrado de escrevê-la.
 *
 * ⛔ Os tetos são os REAIS do produto, não inventados: `UpdateMyNameSchema`
 * aceita 120, `SignupSchema.name` NÃO tem `.max()` (por isso o de 160), o nome
 * do paciente 200 e o corpo 4.000 no Zod.
 * ═══════════════════════════════════════════════════════════════════════════
 */
const KINDS = ["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const;

/** O eixo do CORPO: o que empurra a assinatura para baixo. */
const CORPOS_DO_DOCUMENTO: [string, string][] = [
  ["corpo curto", "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias."],
  [
    "corpo denso 32 linhas (o único tamanho em que o piso chega a valer)",
    Array.from({ length: 32 }, () => LINHA_SEM_DIGITO).join("\n"),
  ],
  [
    "corpo denso 40 linhas",
    Array.from({ length: 40 }, () => LINHA_SEM_DIGITO).join("\n"),
  ],
  [
    "corpo que pagina em 3+ folhas",
    Array.from({ length: 120 }, () => LINHA_SEM_DIGITO).join("\n"),
  ],
  ["corpo sem espaço no teto do Zod (4.000)", "A".repeat(4000)],
];

/** O eixo do NOME DO MÉDICO: o que faz o bloco de autoria crescer para baixo. */
const NOMES_DO_MEDICO: [string, string][] = [
  ["nome curto", "Dra. Ana Souza"],
  [
    "nome brasileiro comprido (70)",
    "Dra. Maria Aparecida da Conceição Gonçalves de Albuquerque Vasconcelos",
  ],
  ["nome no teto do cadastro (120)", "a".repeat(120)],
  // 160 é ALCANÇÁVEL: `SignupSchema.name` não tem `.max()` — só o cadastro tem.
  ["nome de 160 (o cadastro não limita)", "b".repeat(160)],
];

/** Os eixos que NÃO pertencem ao produto — cruzados com os três `kind` mesmo assim. */
const OUTROS_EIXOS: [string, Partial<Parameters<typeof renderDocumentPdf>[0]>][] = [
  [
    "paciente e clínica no teto do Zod (200)",
    { patientName: "P".repeat(200), clinicName: "C".repeat(200) },
  ],
  ["médico sem CRM (toda a base de hoje)", { doctorCrm: null, doctorCrmUf: null }],
];

const CASOS: [string, Partial<Parameters<typeof renderDocumentPdf>[0]>][] = [
  ...KINDS.flatMap((kind) =>
    CORPOS_DO_DOCUMENTO.flatMap(([rotuloDoCorpo, body]) =>
      NOMES_DO_MEDICO.map(
        ([rotuloDoNome, doctorName]): [
          string,
          Partial<Parameters<typeof renderDocumentPdf>[0]>,
        ] => [`${kind} · ${rotuloDoCorpo} · ${rotuloDoNome}`, { kind, body, doctorName }],
      ),
    ),
  ),
  ...KINDS.flatMap((kind) =>
    OUTROS_EIXOS.map(
      ([rotulo, over]): [string, Partial<Parameters<typeof renderDocumentPdf>[0]>] => [
        `${kind} · ${rotulo}`,
        { kind, ...over },
      ],
    ),
  ),
];

/**
 * ☠️ O PAR QUE NINGUÉM TINHA COMBINADO — e é ele que acha um defeito VIVO.
 *
 * Corpo denso e nome comprido existem, cada um por si, em casos que passam há
 * três rodadas de gate. Juntos não existiam em lugar nenhum. E é justamente na
 * combinação que os três blocos do pé da página se encontram, porque nenhum
 * deles conhece os outros dois:
 *
 *   · `sigY` desce junto com o corpo (varia de 160 a 132 — medido);
 *   · o bloco de autoria cresce PARA BAIXO a partir de `sigY`, 12pt por linha
 *     quebrada, sem piso nenhum;
 *   · o aviso da CFM 2.381/2024 está pregado numa ordenada FIXA.
 *
 * ⚠️ É a lição do T6 aplicada de novo — *"a regra era geral, o espaço de entrada
 * não era"*. Uma régua que recebe uma variável por vez nunca encontra o
 * cruzamento de duas.
 */
const CORPO_DENSO_MAIS_NOME_COMPRIDO = {
  // 32 linhas: o único tamanho de corpo em que o piso de 132 chega a valer.
  body: Array.from({ length: 32 }, () => LINHA_SEM_DIGITO).join("\n"),
  // O MESMO nome que `verificacao-protocolo-e-pdf.test.ts` já usa: 70 caracteres,
  // dentro do teto de 120 do cadastro, e um nome brasileiro perfeitamente comum.
  doctorName:
    "Dra. Maria Aparecida da Conceição Gonçalves de Albuquerque Vasconcelos",
};

/* ────────────────────────────────────────────────────────────────────────
 * 1. A TINTA NÃO CAI EM CIMA DE OUTRA TINTA  (n03, M44, M45)
 * ────────────────────────────────────────────────────────────────────── */

describe("nenhuma tinta é impressa por cima de outra", () => {
  /*
   * ⚠️ UM `it` COM LAÇO DENTRO, e não um `it.each` — a razão é a trava
   * `scripts/check-spec-tags.mjs`, que só enxerga a tag `@spec:` num título
   * literal de `it(`. Num `it.each` a tag "parece cobertura e conta ZERO" para
   * o `spec_audit` e para o `evaluator`. Em troca, o laço ACUMULA os problemas
   * de todos os casos e reprova uma vez só com a lista inteira: quem quebrar a
   * geometria vê os dez de uma vez, não o primeiro.
   */
  it("🔒 o espaço de entrada é um PRODUTO — a âncora contra a cruz voltar @spec:AC-3.2.1", () => {
    /*
     * ☠️ A TRAVA DA TRAVA, e ela vem do Q35. Nada impede alguém de "enxugar"
     * `CASOS` de volta para uma união de casos avulsos — o arquivo continuaria
     * com o mesmo título, o mesmo laço e a mesma asserção, e voltaria a não
     * cruzar corpo denso com nome comprido fora de `RECEITA`.
     *
     * Este caso afirma a FORMA do espaço de entrada: toda combinação
     * `kind × corpo × nome` está presente, e a contagem fecha. Encolher um eixo
     * reprova aqui, com o nome da combinação que sumiu.
     */
    const esperado =
      KINDS.length * (CORPOS_DO_DOCUMENTO.length * NOMES_DO_MEDICO.length + OUTROS_EIXOS.length);
    expect(CASOS.length, "o espaço de entrada encolheu").toBe(esperado);
    expect(new Set(CASOS.map(([rotulo]) => rotulo)).size, "rótulos repetidos").toBe(esperado);

    const faltando: string[] = [];
    for (const kind of KINDS)
      for (const [rotuloDoCorpo] of CORPOS_DO_DOCUMENTO)
        for (const [rotuloDoNome] of NOMES_DO_MEDICO) {
          const alvo = `${kind} · ${rotuloDoCorpo} · ${rotuloDoNome}`;
          if (!CASOS.some(([rotulo]) => rotulo === alvo)) faltando.push(alvo);
        }
    expect(
      faltando,
      `o produto virou cruz de novo — combinações ausentes:\n  ${faltando.join("\n  ")}`,
    ).toEqual([]);
  });

  it("🔴 em nenhum caso realista dois retângulos desenhados se cruzam @spec:AC-3.2.1", async () => {
    const problemas: string[] = [];
    for (const [nome, over] of CASOS) {
      /*
       * ☠️ ESTA É A FAIXA 4 🔴 DO GATE `testar-sistema:discriminacao` (n03), e o
       * `evaluator` devolveu o sprint 3 por ela não existir.
       *
       * O gate mudou UMA coordenada do aviso legal (`y: 104` → `y: 39`) e o
       * gerador passou a imprimir a linha da CFM 2.381/2024 EM CIMA da URL de
       * verificação: duas linhas na mesma ordenada, 228,9pt de largura
       * sobrepostos — com a suíte inteira em `1074 passed`.
       *
       * 🔴 O QUE FICA ILEGÍVEL É A SEGUNDA VIA DE CONFERÊNCIA. A URL impressa é
       * o que o farmacêutico digita à mão quando a câmera não lê o QR; é a única
       * coisa que sobra quando o código falha. E o estrago é permanente: o
       * rodapé entra no PDF de ORIGEM, a assinatura o torna imutável
       * (invariante 6) e a D56 não deixa regerar.
       *
       * ⚠️ A regra de borda que já existe responde *"a tinta caiu dentro da
       * folha?"*. Esta responde *"a tinta caiu em cima de outra tinta?"*. Mesma
       * família, mesmo custo, eixo diferente — e por ser geral ela vale para o
       * par que eu não imaginei, que é como o M44 e o M45 sobreviveram a duas
       * rodadas.
       */
      const bytes = await renderDocumentPdf(entrada(over));
      const tintas = await tintasConferidas(bytes, nome);

      /*
       * ☠️ AS ÂNCORAS CONTRA O LAÇO VAZIO — achado (c) do `evaluator`. Uma
       * asserção que itera sobre trechos é VACUAMENTE verdadeira quando o
       * parser devolve `[]`, e a régua de borda deste mesmo sprint saiu com
       * esse furo. Três âncoras, cada uma fechando um jeito diferente de a
       * medição ser vazia:
       */
      expect(
        tintas.length,
        `[${nome}] o leitor não achou tinta — a régua abaixo seria vácuo`,
      ).toBeGreaterThan(8);
      expect(
        tintas.filter((t) => !t.ehTexto).length,
        `[${nome}] o QR não foi lido como retângulo — a régua não estaria comparando com ele`,
      ).toBe(1);
      const paginas = new Set(tintas.map((t) => t.pagina));
      expect(
        paginas.size,
        `[${nome}] todas as tintas caíram numa página só — a leitura por página não separou nada`,
      ).toBe((await PDFDocument.load(bytes)).getPageCount());

      for (const cruz of sobreposicoes(tintas))
        problemas.push(`[${nome}] ${cruz}`);
    }

    expect(
      problemas,
      `tinta sobre tinta:\n  ${problemas.join("\n  ")}`,
    ).toEqual([]);
  });

  it("🔒 REGRESSÃO B439: corpo denso + nome comprido NÃO imprime o CRM por cima do aviso da CFM @spec:AC-3.2.1", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ✅ ESTE CASO REPROVAVA CONTRA O CÓDIGO DE HOJE — e foi assim que a B439
     * nasceu. O conserto entrou no MESMO commit que escreveu o caso, e o título
     * e este bloco ficaram para trás afirmando um 🔴 que já não existia. Quem
     * varresse a suíte à procura de pendências contaria um achado fantasma; quem
     * confiasse no título poderia "consertar" o caso AFROUXANDO a régua.
     *
     * ⚠️ Achado V8 do gate `verificar-seguranca:full`, 4ª rodada — e é a pergunta
     * do B432 aplicada à própria suíte: *isto é verdade no instante em que é
     * lido?* Corrigido em 27/08/2026.
     *
     * O caso fica como REGRESSÃO: ele guarda a entrada exata que quebrava.
     *
     * Medido no HEAD `0a36ca3`, SEM mutação nenhuma:
     *
     *   "Albuquerque Vasconcelos, CRM 123456/SP"  em (176,8 · y=106) 10pt bold
     *   "Documento emitido eletronicamente…CFM nº 2.381/2024."  em (56,0 · y=104) 8pt
     *   → 198,2pt de largura × 3,7pt de altura de tinta sobre tinta
     *
     * A conta é conferível sem acreditar em mim: os glifos do bloco de autoria
     * ocupam de 106 a 113,2 (base + cap height de 10pt), os do aviso ocupam de
     * 104 a 109,7 — a faixa 106..109,7 tem tinta dos dois.
     *
     * A varredura completa mediu ainda:
     *   · nome de 45 caracteres + 32 linhas → 75,0 × 3,7pt
     *   · nome de 120 (teto do cadastro)    → 3 colisões, até 198,2 × 5,7pt
     *   · nome de 160 (alcançável: `SignupSchema.name` NÃO tem `.max()`), com
     *     corpo curto → o bloco cai ABAIXO do aviso, em y=98
     *
     * 🔴 O QUE SE PERDE É A IDENTIFICAÇÃO LEGAL DO PRESCRITOR, ilegível no papel
     * que o farmacêutico confere — e num PDF que a assinatura torna imutável
     * (invariante 6) e que a D56 não deixa regerar. É o M44/M45 do gate
     * `testar-sistema:discriminacao` acontecendo sem precisar de mutação.
     *
     * ⛔ NÃO desligue, não afrouxe a régua e não encolha a fixture. O conserto é
     * em `lib/pdf.ts` e é de PRODUÇÃO — dar um piso ao bloco de autoria, na
     * mesma família do `LIMITE_DO_CORPO`, ou fazer o aviso da CFM ancorar-se
     * abaixo dele em vez de numa ordenada fixa. A decisão é do dono do produto.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const bytes = await renderDocumentPdf(
      entrada(CORPO_DENSO_MAIS_NOME_COMPRIDO),
    );
    const tintas = await tintasConferidas(bytes, "regressão B439");
    expect(
      tintas.length,
      "o leitor não achou tinta — a régua seria vácuo",
    ).toBeGreaterThan(8);

    const cruzam = sobreposicoes(tintas);
    expect(cruzam, `tinta sobre tinta:\n  ${cruzam.join("\n  ")}`).toEqual([]);
  });

  it("🔒 e a régua REPROVA quando duas tintas de fato se cruzam", async () => {
    /*
     * Sem este caso, `sobreposicoes` poderia estar devolvendo `[]` sempre — por
     * um `continue` a mais, por um sinal trocado — e os dez casos acima
     * passariam por ausência, exatamente como a faixa fixa `[55, 90]` passou 24
     * casos sem executar uma asserção sequer.
     *
     * A entrada é conhecida e o veredito tem de ser vermelho.
     */
    const base: Tinta = {
      pagina: 0,
      x0: 0,
      x1: 10,
      y0: 0,
      y1: 10,
      texto: "a",
      ehTexto: true,
    };
    expect(
      sobreposicoes([base, { ...base, x0: 9, x1: 20, texto: "b" }]),
    ).toHaveLength(1);
    // E não acusa quem só encosta, nem quem está em outra folha.
    expect(
      sobreposicoes([base, { ...base, x0: 10, x1: 20, texto: "b" }]),
    ).toEqual([]);
    expect(sobreposicoes([base, { ...base, pagina: 1, texto: "b" }])).toEqual(
      [],
    );
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * 1b. A MESMA RÉGUA NOS OUTROS DOIS GERADORES  (Q03)
 * ────────────────────────────────────────────────────────────────────── */

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A RÉGUA COBRIA 1 DE 3 GERADORES — achado **Q03** do gate
 * `testar-sistema:discriminacao`, 3ª rodada.
 *
 * O bloco acima importava só `renderDocumentPdf`. `renderProntuarioPdf` e
 * `renderReceiptPdf` têm a MESMA pilha de pé de folha — aviso legal ancorado no
 * chão, hash, autoria, régua — e não tinham régua nenhuma. Revertendo as quatro
 * ordenadas do prontuário para as fixas de antes (46, 58, 70, 84), o gate mediu
 * com a suíte COMPLETA em **`apps/web` 1133 passed, zero falha**:
 *
 *     PRONT nome=70  → 42,5×5,0pt   entre a data e "Integridade (sha-256): …"
 *     PRONT nome=120 → 259,0×5,0pt
 *     PRONT nome=160 → 319,6×5,0pt
 *
 * 🔴 O QUE FICA ILEGÍVEL É O HASH SHA-256 DE INTEGRIDADE — a única coisa no
 * papel que permite conferir que o prontuário não foi alterado. Sobreposto a
 * partir de 70 caracteres de nome, dentro do teto de 120 do
 * `UpdateMyNameSchema`. E é o gerador MAIS PERMANENTE dos três: `signature.ts`
 * grava este PDF no storage e comita o `pdfKey` ANTES de assinar, num bloco
 * idempotente — falhou a assinatura, o artefato FICA e é reaproveitado. A CFM
 * 1.821/2007 manda guardar 20 anos.
 *
 * ✅ `tintasDoPdf` e `sobreposicoes` nunca conheceram gerador nenhum: elas leem
 * bytes de PDF. O que faltava eram as chamadas, cada uma com o espaço de
 * entrada do SEU gerador. É a mesma propriedade, dita sobre os três.
 *
 * ⚠️ O eixo do NOME é o mesmo `NOMES_DO_MEDICO` de propósito: nos três casos é
 * o nome do profissional vindo do MESMO cadastro (`UpdateMyNameSchema`, 120;
 * `SignupSchema`, sem `.max()`). Um eixo, três geradores.
 * ═══════════════════════════════════════════════════════════════════════════
 */
const CONDUTAS_DO_PRONTUARIO: [string, string][] = [
  ["conduta curta", "Repouso relativo e hidratação oral abundante."],
  [
    "conduta densa 32 linhas",
    Array.from({ length: 32 }, () => LINHA_SEM_DIGITO).join("\n"),
  ],
  [
    "conduta que pagina em 3+ folhas",
    Array.from({ length: 120 }, () => LINHA_SEM_DIGITO).join("\n"),
  ],
  ["conduta sem espaço (4.000)", "A".repeat(4000)],
];

function entradaDoProntuario(
  over: Partial<Parameters<typeof renderProntuarioPdf>[0]> = {},
) {
  return {
    clinicName: "Clínica Boa Saúde",
    patientName: "Maria Aparecida da Silva",
    content: { conduta: "Repouso e hidratação." } as StructuredProntuario,
    sections: [
      { label: "Plano", keys: ["conduta" as CanonicalFieldKey] },
    ] as TemplateSection[],
    contentHash: "a".repeat(64) as string | null,
    authorName: "Dra. Ana Souza",
    authorCrm: "123456" as string | null,
    approvedAt: new Date("2026-08-26T14:00:00Z"),
    ...over,
  };
}

/** ⛔ Teto REAL: `description` é `.max(140)` no Zod do financeiro. */
const DESCRICOES_DO_RECIBO: [string, string][] = [
  ["descrição curta", "Consulta de retorno em 26/08/2026"],
  [
    "descrição no teto do Zod (140), com espaços",
    `${"Consulta de retorno com reavaliação do plano terapêutico ".repeat(3)}`.slice(0, 140),
  ],
  ["descrição no teto do Zod (140), sem espaço nenhum", "D".repeat(140)],
];

function entradaDoRecibo(over: Partial<Parameters<typeof renderReceiptPdf>[0]> = {}) {
  return {
    clinicName: "Clínica Boa Saúde",
    receiptNumber: "AB12CD34",
    patientName: "Maria Aparecida da Silva",
    description: "Consulta de retorno em 26/08/2026",
    amountCents: 25000,
    methodLabel: "Pix" as string | null,
    paidAt: new Date("2026-08-26T14:00:00Z"),
    issuerName: "Dra. Ana Souza",
    issuerCrm: "123456" as string | null,
    ...over,
  };
}

/**
 * As âncoras comuns aos dois geradores sem QR.
 *
 * Nenhum dos dois desenha imagem: exigir ZERO é o mesmo gesto do
 * `contarImagens === 1` do documento — se o parser passar a inventar retângulo,
 * ou se alguém acrescentar uma imagem sem pensar na pilha, isto acusa.
 */
async function tintasDeUmaFolhaPorFolha(
  bytes: Uint8Array,
  rotulo: string,
): Promise<Tinta[]> {
  const tintas = await tintasConferidas(bytes, rotulo);
  expect(
    tintas.length,
    `[${rotulo}] o leitor não achou tinta — a régua abaixo seria vácuo`,
  ).toBeGreaterThan(5);
  expect(
    tintas.filter((t) => !t.ehTexto).length,
    `[${rotulo}] este gerador não desenha imagem — o parser leu um retângulo que não existe`,
  ).toBe(0);
  expect(
    new Set(tintas.map((t) => t.pagina)).size,
    `[${rotulo}] todas as tintas caíram numa página só — a leitura por página não separou nada`,
  ).toBe((await PDFDocument.load(bytes)).getPageCount());
  return tintas;
}

describe("o prontuário aprovado — a mesma régua do documento médico", () => {
  it("🔴 em nenhum caso realista duas tintas do prontuário se cruzam @spec:AC-3.2.1", async () => {
    /*
     * O produto `conduta × nome do autor`, mais os dois eixos que não pertencem
     * a ele. `contentHash: null` não é caso teórico: sem hash a autoria DESCE e
     * ocupa o degrau que era do hash — é o único cenário em que a pilha tem três
     * degraus em vez de quatro, e é onde um piso mal calculado aparece.
     */
    const casos: [string, Partial<Parameters<typeof renderProntuarioPdf>[0]>][] = [
      ...CONDUTAS_DO_PRONTUARIO.flatMap(([rotuloDaConduta, conduta]) =>
        NOMES_DO_MEDICO.map(
          ([rotuloDoNome, authorName]): [
            string,
            Partial<Parameters<typeof renderProntuarioPdf>[0]>,
          ] => [
            `${rotuloDaConduta} · ${rotuloDoNome}`,
            { content: { conduta } as StructuredProntuario, authorName },
          ],
        ),
      ),
      [
        "sem hash de integridade (a autoria desce um degrau) · nome de 120",
        { contentHash: null, authorName: "a".repeat(120) },
      ],
      [
        "sem CRM · nome de 160",
        { authorCrm: null, authorName: "b".repeat(160) },
      ],
      [
        "paciente e clínica no teto do Zod (200)",
        { patientName: "P".repeat(200), clinicName: "C".repeat(200) },
      ],
    ];
    expect(casos.length, "o espaço de entrada do prontuário encolheu").toBe(
      CONDUTAS_DO_PRONTUARIO.length * NOMES_DO_MEDICO.length + 3,
    );

    const problemas: string[] = [];
    for (const [nome, over] of casos) {
      const bytes = await renderProntuarioPdf(entradaDoProntuario(over));
      const tintas = await tintasDeUmaFolhaPorFolha(bytes, nome);
      for (const cruz of sobreposicoes(tintas)) problemas.push(`[${nome}] ${cruz}`);
    }
    expect(
      problemas,
      `tinta sobre tinta no PRONTUÁRIO — e o que fica ilegível é o hash de integridade:\n  ${problemas.join("\n  ")}`,
    ).toEqual([]);
  });
});

describe("o recibo de honorários — a mesma régua, com um degrau a menos", () => {
  it("🔴 em nenhum caso realista duas tintas do recibo se cruzam @spec:AC-3.2.1", async () => {
    /*
     * ⚠️ O recibo é o gerador que o gate classificou 🟡 no Q37 (piso do recibo
     * → 0 sobreviveu, "sem dano demonstrável hoje"): ele NÃO pagina e a pilha
     * dele tem três degraus. Sem dano demonstrável não é o mesmo que sem régua
     * — o Q03 é justamente o que acontece quando um gerador fica de fora.
     */
    const casos: [string, Partial<Parameters<typeof renderReceiptPdf>[0]>][] = [
      ...DESCRICOES_DO_RECIBO.flatMap(([rotuloDaDescricao, description]) =>
        NOMES_DO_MEDICO.map(
          ([rotuloDoNome, issuerName]): [
            string,
            Partial<Parameters<typeof renderReceiptPdf>[0]>,
          ] => [`${rotuloDaDescricao} · ${rotuloDoNome}`, { description, issuerName }],
        ),
      ),
      ["sem forma de pagamento", { methodLabel: null }],
      ["emissor sem CRM · nome de 160", { issuerCrm: null, issuerName: "b".repeat(160) }],
      [
        "paciente e clínica no teto do Zod (200)",
        { patientName: "P".repeat(200), clinicName: "C".repeat(200) },
      ],
    ];
    expect(casos.length, "o espaço de entrada do recibo encolheu").toBe(
      DESCRICOES_DO_RECIBO.length * NOMES_DO_MEDICO.length + 3,
    );

    const problemas: string[] = [];
    for (const [nome, over] of casos) {
      const bytes = await renderReceiptPdf(entradaDoRecibo(over));
      const tintas = await tintasDeUmaFolhaPorFolha(bytes, nome);
      for (const cruz of sobreposicoes(tintas)) problemas.push(`[${nome}] ${cruz}`);
    }
    expect(
      problemas,
      `tinta sobre tinta no RECIBO:\n  ${problemas.join("\n  ")}`,
    ).toEqual([]);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * 2. A LINHA DO MÉDICO TEM RÉGUA PRÓPRIA  (n33)
 * ────────────────────────────────────────────────────────────────────── */

describe("a identificação do prescritor cabe embaixo da linha de assinatura", () => {
  /** Token que só existe no nome do médico — é como o bloco é localizado. */
  const MARCA = "Wenceslau";

  it("🔴 o bloco de autoria fica entre ¼ e ¾ da largura útil @spec:AC-3.2.4", async () => {
    /*
     * ☠️ ACHADO n33 DO GATE `testar-sistema:discriminacao`, faixa 5 🟡.
     *
     * A régua de borda do papel NÃO alcança esta linha, e não é questão de
     * espaço de entrada — é aritmética. O bloco começa em `x=176,8` numa coluna
     * de 241,6pt: para tocar a borda de 595,28 ele precisaria de 418 pontos de
     * ESTOURO. Ele nunca chega lá. O gate alargou a coluna do bloco e mediu
     * `x=176,8..477,1` — 58,7pt para fora da linha de assinatura, dentro da
     * faixa horizontal do QR — com `1074 passed`.
     *
     * ✅ A régua real dela é a LINHA DE ASSINATURA, que vai de ¼ a ¾ da largura
     * útil. A identificação legal do prescritor tem de caber embaixo dela: é
     * disso que o farmacêutico se serve para saber quem prescreveu.
     *
     * ⚠️ A margem e a largura útil são DERIVADAS do artefato (a menor abscissa
     * de tinta da folha é a margem), não copiadas do gerador. Uma trava que
     * repetisse `56` guardaria a constante de hoje.
     */
    // 120 caracteres — o teto REAL do `UpdateMyNameSchema`, não um número solto.
    const nome = `Dra. Maria ${`${MARCA} `.repeat(11)}`.trim();
    expect(
      nome.length,
      "o nome do caso encolheu e o bloco não quebra mais",
    ).toBeGreaterThan(110);

    const bytes = await renderDocumentPdf(entrada({ doctorName: nome }));
    const pdf = await PDFDocument.load(bytes);
    const ultima = pdf.getPageCount() - 1;
    const tintas = (await tintasConferidas(bytes, "bloco de autoria")).filter(
      (t) => t.pagina === ultima && t.ehTexto,
    );
    expect(
      tintas.length,
      "nenhum texto na última folha — a régua seria vácuo",
    ).toBeGreaterThan(3);

    const margem = Math.min(...tintas.map((t) => t.x0));
    const util = pdf.getPage(ultima).getWidth() - margem * 2;
    const inicioDaLinha = margem + util / 4;
    const fimDaLinha = margem + (util * 3) / 4;

    const autoria = tintas.filter(
      (t) => t.texto.includes(MARCA) || t.texto.includes("123456"),
    );
    /*
     * Duas âncoras: o bloco existe, e ele QUEBROU. Sem a segunda, um nome que
     * coubesse numa linha tornaria a régua trivialmente verdadeira e o caso
     * pararia de medir no dia em que alguém encurtasse a fixture.
     */
    expect(
      autoria.length,
      "o bloco de autoria não foi desenhado",
    ).toBeGreaterThanOrEqual(2);
    expect(
      autoria.map((t) => t.texto).join(" "),
      "o CRM não chegou ao papel — a identificação legal sumiu",
    ).toContain("CRM 123456/SP");

    for (const t of autoria) {
      expect(
        t.x0 >= inicioDaLinha - 0.5,
        `"${t.texto.slice(0, 30)}" começa em ${t.x0.toFixed(1)}, à esquerda do início da linha de assinatura (${inicioDaLinha.toFixed(1)})`,
      ).toBe(true);
      expect(
        t.x1 <= fimDaLinha + 0.5,
        `"${t.texto.slice(0, 30)}" termina em ${t.x1.toFixed(1)}, passando do fim da linha de assinatura (${fimDaLinha.toFixed(1)})`,
      ).toBe(true);
    }
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * 3. O PROTOCOLO LEGÍVEL ≠ O PROTOCOLO NA URL  (M12, n17)
 * ────────────────────────────────────────────────────────────────────── */

describe("o protocolo é legível em toda folha, não só embutido na URL", () => {
  /** O protocolo aparece numa tinta que NÃO é a URL — é o que se dita e digita. */
  const legivel = (t: Tinta) =>
    t.ehTexto && t.texto.includes(PROTOCOLO) && !t.texto.includes("://");

  /** Um documento de uma folha e um de várias — a segunda é o cenário do n17. */
  const CORPOS: [string, string][] = [
    ["uma folha", "Dipirona 500mg de 6 em 6 horas."],
    [
      "três folhas ou mais",
      Array.from({ length: 120 }, () => LINHA_SEM_DIGITO).join("\n"),
    ],
  ];

  it("🔴 toda folha carrega o protocolo por extenso, e não só dentro da URL @spec:AC-3.2.1", async () => {
    /*
     * ☠️ ACHADOS M12 E n17, faixa 6 🟡 do gate — sobreviventes das DUAS rodadas.
     *
     * `expect(texto).toContain(protocolo)` é satisfeito pelo protocolo que está
     * DENTRO da URL. Com essa asserção, apagar a linha `Protocolo: <valor>`
     * (M12) ou trocar o protocolo das folhas de continuação pela palavra
     * `Pagina` (n17) passa nos 1.074 casos.
     *
     * 🔴 O alfabeto Crockford sem I/L/O/U existe POR CAUSA desta linha: ela é o
     * que o farmacêutico dita por telefone e digita à mão. Transcrever 26
     * caracteres de dentro de uma URL de 58 é outra tarefa. E numa receita
     * paginada, o protocolo é a ÚNICA coisa que liga uma folha solta às irmãs —
     * cenário que a paginação do F1 criou neste mesmo sprint.
     *
     * ✅ A propriedade é sobre a POSIÇÃO, não sobre o arquivo: existe um trecho
     * DESENHADO, em cada folha, que carrega o protocolo e não é a URL.
     */
    for (const [rotulo, body] of CORPOS) {
      const bytes = await renderDocumentPdf(entrada({ body }));
      const pdf = await PDFDocument.load(bytes);
      const total = pdf.getPageCount();
      const tintas = await tintasConferidas(bytes, rotulo);
      expect(
        tintas.length,
        `[${rotulo}] o leitor não achou tinta — a régua seria vácuo`,
      ).toBeGreaterThan(8);

      /*
       * A âncora que faz o caso DISTINGUIR: a URL com o protocolo dentro existe
       * mesmo. Sem ela, um PDF que não imprimisse URL nenhuma tornaria o
       * `!includes("://")` inútil e o caso deixaria de separar as duas coisas.
       */
      expect(
        tintas.some(
          (t) => t.texto.includes("://") && t.texto.includes(PROTOCOLO),
        ),
        `[${rotulo}] a URL de verificação com o protocolo não foi desenhada`,
      ).toBe(true);

      for (let p = 0; p < total; p += 1) {
        const daFolha = tintas.filter((t) => t.pagina === p);
        expect(
          daFolha.length,
          `[${rotulo}] folha ${p + 1} sem tinta nenhuma`,
        ).toBeGreaterThan(0);
        expect(
          daFolha.some(legivel),
          `[${rotulo}] folha ${p + 1} de ${total} não traz o protocolo por extenso — quem receber esta folha solta ` +
            `não tem como conferi-la nem ligá-la às irmãs`,
        ).toBe(true);
      }
    }
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * 4. CADA FOLHA DIZ QUAL É E DE QUANTAS  (n39)
 * ────────────────────────────────────────────────────────────────────── */

describe("a numeração de página conta a verdade", () => {
  it("🔴 cada folha anuncia a própria posição e o total REAL @spec:AC-3.2.1", async () => {
    /*
     * ☠️ ACHADO n39, faixa 8 🔵 do gate: *"o único caso de paginação afirma
     * `toContain("Página 1 de")` e para aí"*. Congelar o total em 1 passa.
     *
     * 🔴 Numa receita de 3 folhas com `Página 1 de 1` impresso, ninguém sabe que
     * faltam duas — e a paginação NASCEU neste sprint justamente porque conteúdo
     * clínico estava sendo perdido fora da página (F1). O rótulo que diz o total
     * é o que transforma "recebi uma folha" em "faltam duas": é ele que
     * distingue uma receita completa de uma receita truncada, para quem a recebe
     * e não tem como saber o que não veio.
     *
     * ✅ A propriedade não conhece a redação: em cada folha, ALGUM trecho traz o
     * par de números (posição, total) — e o total é o que o PDF de fato tem.
     * Trocar "Página" por "Folha" continua passando; mentir o número, não.
     */
    const bytes = await renderDocumentPdf({
      ...entrada(),
      body: Array.from({ length: 120 }, () => LINHA_SEM_DIGITO).join("\n"),
    });
    const pdf = await PDFDocument.load(bytes);
    const total = pdf.getPageCount();
    expect(
      total,
      "a fixture parou de paginar — o caso não mediria nada",
    ).toBeGreaterThan(2);

    const tintas = await tintasConferidas(bytes, "numeração de página");
    expect(
      tintas.length,
      "o leitor não achou tinta — a régua seria vácuo",
    ).toBeGreaterThan(8);

    /** Os dois primeiros números de um trecho, na ordem em que aparecem. */
    const par = (texto: string): [number, number] | null => {
      const m = /(\d+)\D+(\d+)/.exec(texto);
      return m ? [Number(m[1]), Number(m[2])] : null;
    };

    for (let p = 0; p < total; p += 1) {
      const daFolha = tintas.filter((t) => t.pagina === p && t.ehTexto);
      expect(daFolha.length, `folha ${p + 1} sem texto`).toBeGreaterThan(0);
      const anuncia = daFolha.some((t) => {
        const n = par(t.texto);
        return n !== null && n[0] === p + 1 && n[1] === total;
      });
      expect(
        anuncia,
        `a folha ${p + 1} não diz que é a ${p + 1} de ${total} — quem receber uma folha solta ` +
          `não sabe quantas faltam. Desenhado nesta folha: ${daFolha.map((t) => JSON.stringify(t.texto.slice(0, 30))).join(", ")}`,
      ).toBe(true);
    }
  });
});
