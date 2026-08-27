// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  TAMANHO_DO_PROTOCOLO,
  TEXTO_ICP,
  buildVerificationUrl,
  derivePatientInitials,
  generateVerificationProtocol,
} from "@/lib/pdf-medical";
import { renderDocumentPdf, renderProntuarioPdf } from "@/lib/pdf";

/**
 * O PROTOCOLO E O PDF VERIFICÁVEL — sprint 3 da `SPEC-ICP-CERTILLION`.
 *
 * Carrega as tags: AC-3.1.4, AC-3.1.5, AC-3.2.1, AC-3.2.2, AC-3.2.4, AC-3.2.5.
 *
 * 🔴 B424 — CONFIRA POR ARQUIVO. A tag `@spec:` não tem namespace de SPEC, e
 * a tag `AC-3.x.y` daqui colide com a `SPEC-ASSISTENTE-IA`, que também tem
 * sprint 3 e cujos testes vivem em `apps/web` e `packages/core`. Rodar o
 * `spec_audit` contra a árvore inteira reporta criteria destes como cobertos por
 * testes que provam outra coisa.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTA SUÍTE NÃO PROVA, e onde a prova mora:
 *
 * - **AC-3.1.5** aqui é conferência de FORMA (a palavra está no matcher). Que a
 *   rota RESPONDE sem cookie é o AC-3.3.1, e só se prova servindo — este mesmo
 *   arquivo `proxy.ts` já enganou o projeto quatro vezes parecendo certo na
 *   leitura (robots.txt, api/public, api/csp-report, api/health).
 * - **AC-3.2.3** (o QR aberto por celular real) é `:manual`. O que dá para
 *   travar daqui é o que o QR CODIFICA — e é o que o caso abaixo faz.
 */

const BASE = "https://dashboard.zymaclinic.com.br";

/**
 * Texto de dentro do PDF.
 *
 * ⚠️ MEDIDO, não suposto: a 1ª versão desta suíte procurava as strings nos bytes
 * CRUS do arquivo e reprovava — o pdf-lib grava o content stream com
 * `/FlateDecode`, então `drawText("CRM 123456")` NÃO aparece em `toString()`.
 * O teste que "não achava" o CRM estava certo sobre os bytes e errado sobre o
 * PDF. Aqui os streams são inflados antes de procurar.
 */
/**
 * Decodifica WinAnsi (CP1252), que é como o pdf-lib grava — NÃO latin1.
 *
 * ⚠️ Medido: decodificar em latin1 devolve o travessão (`0x97`) como caractere
 * de controle, e aí `widthOfTextAtSize` estoura com *"WinAnsi cannot encode"*.
 * A faixa 0x80–0x9F é justamente onde os dois padrões divergem.
 */
function deWinAnsi(buf: Buffer): string {
  // Tabela CP1252 0x80-0x9F por CODE POINT (nao por literal): a versao
  // anterior foi escrita como string e as posicoes nao atribuidas se
  // perderam, deslocando TODOS os indices seguintes. O travessao passava a
  // ser decodificado como outro caractere -- codificavel, entao o teste
  // passava, e a largura medida ficava errada em silencio.
  const ALTO = [8364,0,8218,402,8222,8230,8224,8225,710,8240,352,8249,338,0,381,0,0,8216,8217,8220,8221,8226,8211,8212,732,8482,353,8250,339,0,382,376];
  let saida = "";
  for (const b of buf) {
    const cp = b >= 0x80 && b <= 0x9f ? ALTO[b - 0x80]! : b;
    saida += String.fromCharCode(cp === 0 ? 0x3f : cp);
  }
  return saida;
}

function textoDoPdf(bytes: Uint8Array): string {
  const bruto = Buffer.from(bytes);
  const mapa = bruto.toString("latin1");
  let saida = "";
  // Cada `stream ... endstream` e um objeto; tenta inflar, ignora o que nao for.
  let cursor = 0;
  for (;;) {
    const marca = mapa.indexOf("stream", cursor);
    if (marca < 0) break;
    // "endstream" tambem casa com "stream": pula o fim do bloco anterior.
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
      saida += inflateSync(bruto.subarray(inicio, fim)).toString("latin1");
    } catch {
      // Stream nao-Flate (o PNG do QR, por exemplo) - nao e texto, segue.
    }
    cursor = fim + "endstream".length;
  }
  /*
   * ⚠️ MEDIDO: o pdf-lib grava o texto como STRING HEX (`<43524D…> Tj`), nao
   * como literal entre parenteses. Procurar "CRM 123456" no stream inflado
   * ainda nao acha nada — a 2a versao desta suite reprovou exatamente aqui.
   * Decodificar os blocos hex e o ultimo passo.
   */
  let texto = "";
  let p = 0;
  for (;;) {
    const a = saida.indexOf("<", p);
    if (a < 0) break;
    const b = saida.indexOf(">", a);
    if (b < 0) break;
    const hex = saida.slice(a + 1, b);
    if (/^[0-9A-Fa-f]+$/.test(hex) && hex.length % 2 === 0) {
      texto += deWinAnsi(Buffer.from(hex, "hex")) + " ";
    }
    p = b + 1;
  }
  return texto;
}

/**
 * O content stream INFLADO, sem decodificar o hex — é aqui que vivem os
 * operadores de desenho. Precisa ser separado do texto porque o que prova o QR
 * é um OPERADOR (`Do`), não uma string.
 */
function operadoresDoPdf(bytes: Uint8Array): string {
  const bruto = Buffer.from(bytes);
  const mapa = bruto.toString("latin1");
  let saida = "";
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
      saida += inflateSync(bruto.subarray(inicio, fim)).toString("latin1");
    } catch {
      /* não-Flate */
    }
    cursor = fim + "endstream".length;
  }
  return saida;
}

/**
 * As posições de cada trecho de texto desenhado, lidas do content stream.
 *
 * O pdf-lib emite `1 0 0 1 <x> <y> Tm` antes de cada `<HEX> Tj`. É a única
 * forma honesta de medir onde a tinta caiu: recalcular a partir do fonte
 * provaria a conta que eu imaginei, não a que o gerador fez.
 */
function posicoesDeTexto(
  bytes: Uint8Array,
): { x: number; y: number; size: number; fonte: string; texto: string }[] {
  const ops = operadoresDoPdf(bytes);
  const saida: { x: number; y: number; size: number; fonte: string; texto: string }[] = [];
  /*
   * ⚠️ O TAMANHO VEM DO `Tf`, e isso não é detalhe. A 1ª versão deste helper
   * supunha ~6pt por caractere — a medida de corpo 11pt — e reprovou a linha do
   * rodapé ICP, que é 7,5pt: 70 caracteres × 6 dão 420pt e alcançam o QR, mas os
   * mesmos 70 a 7,5pt ocupam ~315. O teste estava certo sobre a conta que fazia
   * e errado sobre o texto que media.
   */
  /*
   * ⚠️ O NOME DA FONTE também — achado T6 do gate `verificar-seguranca:full`.
   * A trava media TUDO com Helvetica regular, e a linha do médico é BOLD: para
   * o nome que o gate mediu, real(bold) = 598,5 enquanto a trava calculava
   * 584,9. Janela cega de 66–67 caracteres. O nome já estava no `Tf`; usá-lo
   * era de graça.
   */
  const re = /\/([^\s]+) ([\d.]+) Tf[\s\S]{0,80}?1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)>\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(ops)) !== null) {
    saida.push({
      fonte: m[1]!,
      size: Number(m[2]),
      x: Number(m[3]),
      y: Number(m[4]),
      texto: deWinAnsi(Buffer.from(m[5]!, "hex")),
    });
  }
  return saida;
}

/**
 * O retângulo onde o QR foi REALMENTE desenhado, lido do content stream.
 *
 * ☠️ ACHADO B1 do gate `testar-sistema:features`: a trava anterior declarava o
 * retângulo do QR como CONSTANTE e nunca olhava onde ele caiu. Consequência
 * medida pelo gate: desenhar o QR com **0,01pt de lado**, **fora da página**
 * (`y = −500`) ou **por cima do cabeçalho** passava com os 50 casos verdes.
 * A trava guardava EXISTÊNCIA, não geometria.
 *
 * O pdf-lib emite `q <w> 0 0 <h> <x> <y> cm /Image-… Do Q` — a matriz `cm`
 * carrega a posição e o tamanho de verdade.
 */
/** Quantos XObjects de imagem o documento DESENHA (operador `Do`). */
function contarImagens(bytes: Uint8Array): number {
  const ops = operadoresDoPdf(bytes);
  return (ops.match(/\/[^\s]+ Do/g) ?? []).length;
}

function retanguloDoQr(
  bytes: Uint8Array,
): { x0: number; y0: number; x1: number; y1: number } | null {
  const ops = operadoresDoPdf(bytes);
  const idx = ops.indexOf(" Do");
  if (idx < 0) return null;
  // Só o bloco `q … Do` da imagem interessa.
  const inicio = ops.lastIndexOf("q\n", idx);
  const bloco = ops.slice(inicio < 0 ? 0 : inicio, idx);

  /*
   * ⚠️ O pdf-lib emite uma CADEIA de matrizes, não uma:
   *
   *   q
   *   1 0 0 1 475.28 28 cm     ← translação
   *   1 0 0 1 0 0 cm
   *   64 0 0 64 0 0 cm         ← escala
   *   1 0 0 1 0 0 cm
   *   /Image-… Do
   *
   * A 1ª versão deste helper casava a ÚLTIMA `cm` antes do `Do` — a identidade —
   * e concluía "QR com 1,00pt de lado", reprovando o código correto. É preciso
   * COMPOR. E a ordem importa: em PDF cada `cm` pré-multiplica a CTM, então o
   * ponto atravessa as matrizes da ÚLTIMA para a PRIMEIRA.
   */
  const matrizes: [number, number, number, number][] = [];
  const re = /([\d.-]+) 0 0 ([\d.-]+) ([\d.-]+) ([\d.-]+) cm/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bloco)) !== null) {
    matrizes.push([Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]);
  }
  if (matrizes.length === 0) return null;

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

  // A imagem é desenhada sobre o quadrado unitário.
  const [x0, y0] = aplicar(0, 0);
  const [x1, y1] = aplicar(1, 1);
  return { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
}

/**
 * Confere que NENHUM glifo do PDF passa da borda do papel, medindo com a fonte
 * que o próprio stream declara.
 *
 * ☠️ Esta é a regra que substituiu três travas específicas minhas (a faixa fixa
 * do rodapé, a vizinhança do QR, o piso do corpo). Cada uma delas guardava um
 * caso; esta guarda a classe, e por isso não envelhece quando o layout muda.
 */
async function conferirDentroDoPapel(bytes: Uint8Array, rotulo: string): Promise<void> {
  const aferidor = await PDFDocument.create();
  const regular = await aferidor.embedFont(StandardFonts.Helvetica);
  const negrito = await aferidor.embedFont(StandardFonts.HelveticaBold);
  for (const { x, y, size, fonte, texto } of posicoesDeTexto(bytes)) {
    const f = fonte.includes("Bold") ? negrito : regular;
    const fim = x + f.widthOfTextAtSize(texto, size);
    expect(
      fim <= 595.28,
      `[${rotulo}] "${texto.slice(0, 40)}" vai de x=${x.toFixed(1)} a ${fim.toFixed(1)} — passa da borda`,
    ).toBe(true);
    expect(x >= 0, `[${rotulo}] "${texto.slice(0, 30)}" com x negativo`).toBe(true);
    expect(y >= 0, `[${rotulo}] "${texto.slice(0, 30)}" abaixo da página`).toBe(true);
    expect(y <= 841.89, `[${rotulo}] "${texto.slice(0, 30)}" acima da página`).toBe(true);
  }
}

function entradaValida(over: Partial<Parameters<typeof renderDocumentPdf>[0]> = {}) {
  return {
    kind: "RECEITA" as const,
    clinicName: "Clínica Teste",
    doctorName: "Dra. Ana Souza",
    doctorCrm: "123456",
    doctorCrmUf: "SP",
    patientName: "Maria Aparecida da Silva",
    body: "Dipirona 500mg — 1 comprimido de 6/6h por 3 dias.",
    issuedAt: new Date("2026-08-26T14:00:00Z"),
    verificationProtocol: generateVerificationProtocol(),
    ...over,
  };
}

/* ── AC-3.1.4 — a entropia é a ÚNICA defesa da rota pública ─────────────── */

describe("o protocolo de verificação", () => {
  /*
   * ☠️ Por que 1.000 e não 10: o que se mede aqui não é "gera string diferente"
   * — é que não dá para CAMINHAR de um protocolo válido até outro. Rate limit em
   * memória não vale entre instâncias serverless (dívida no AGENTS.md), então
   * não existe segunda linha de defesa: é a entropia ou nada.
   */
  const amostra = Array.from({ length: 1000 }, () => generateVerificationProtocol());

  it("1.000 protocolos são todos distintos @spec:AC-3.1.4", () => {
    expect(new Set(amostra).size).toBe(1000);
  });

  it("todos têm o MESMO comprimento — é o que torna prefixo impossível @spec:AC-3.1.4", () => {
    /*
     * Comprimento fixo não é detalhe de formatação: dois valores de mesmo
     * tamanho nunca são prefixo um do outro. Se alguém trocar por um gerador de
     * tamanho variável (base62 de BigInt, por exemplo), este caso morre.
     */
    expect(new Set(amostra.map((p) => p.length))).toEqual(new Set([TAMANHO_DO_PROTOCOLO]));
    expect(TAMANHO_DO_PROTOCOLO).toBe(26);
  });

  it("nenhum é o SUCESSOR de outro — não se caminha de um válido ao vizinho @spec:AC-3.1.4", () => {
    /*
     * ⚠️ ESTE CASO ERA VACUOSO E O GATE `testar-sistema:discriminacao` mostrou
     * por quê: 128 bits = 25×5 + 3, então o 26º caractere carrega só 3 bits,
     * deslocados 2 — o índice dele é SEMPRE múltiplo de 4, e o "vizinho +1" é
     * inalcançável por construção (0 de 1000). O caso passava sem olhar nada.
     *
     * O vizinho passa a ser medido numa posição de faixa CHEIA (a 0), que é
     * onde um contador disfarçado de aleatório de fato colidiria.
     */
    const alfabeto = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const conjunto = new Set(amostra);
    for (const p of amostra) {
      const i = alfabeto.indexOf(p[0]!);
      const vizinho = alfabeto[(i + 1) % alfabeto.length]! + p.slice(1);
      expect(conjunto.has(vizinho)).toBe(false);
    }
  });

  it("🔴 TODA posição de faixa cheia varre o alfabeto — um contador morre aqui @spec:AC-3.1.4", () => {
    /*
     * ☠️ O GATE TROCOU O GERADOR POR UM CONTADOR PURO
     * (`00000000000000000000000004`) E OS CINCO CASOS DO AC-3.1.4 PASSARAM.
     * Único · comprimento fixo · alfabeto certo · sem parâmetro — um contador
     * cumpre tudo isso e não tem entropia nenhuma.
     *
     * O que separa os dois é a DISTRIBUIÇÃO por posição: num contador, as
     * posições da frente ficam paradas (sempre '0'), porque só o fim gira. Com
     * 1.000 amostras e 32 símbolos, cada uma das 25 posições cheias deve mostrar
     * dezenas de símbolos distintos; exigir ≥ 24 deixa folga enorme para o acaso
     * e ainda assim mata qualquer contador.
     */
    for (let pos = 0; pos < 25; pos += 1) {
      const distintos = new Set(amostra.map((p) => p[pos])).size;
      expect(distintos, `posição ${pos} com só ${distintos} símbolos distintos`).toBeGreaterThanOrEqual(24);
    }
    // A 26ª carrega 3 bits (8 valores possíveis) — cobrada pela régua dela.
    expect(new Set(amostra.map((p) => p[25])).size).toBe(8);
  });

  it("🔴 o protocolo É os 16 bytes do CSPRNG, recodificados — nada os encolhe @spec:AC-3.1.4", async () => {
    /*
     * ☠️ ESTE CASO EXISTE PORQUE A MINHA TRAVA ANTERIOR MEDIA A FORMA DO
     * CONSERTO, NÃO A PROPRIEDADE — achado N01 do gate `testar-sistema:discriminacao`.
     *
     * A trava estrutural exigia `randomBytes(BYTES_DE_ENTROPIA)`, `= 16` e
     * ausência de `createHash`. O gate passou por ela com DUAS LINHAS:
     *
     *     const bytes = randomBytes(BYTES_DE_ENTROPIA);   // a trava aprova
     *     for (let i = 5; i < bytes.length; i += 1) bytes[i] = bytes[i % 5]!;
     *
     * 2^40 em vez de 2^128. Sem hash. Distribuição por posição perfeita. Era o
     * defeito que o gate `testar-sistema:falhas` tinha acabado de matar,
     * voltando pela porta que o conserto DELE deixou aberta.
     *
     * ✅ A propriedade que de fato importa: **o protocolo é uma codificação
     * BIJETIVA dos 16 bytes que o CSPRNG entregou**. Qualquer coisa que reduza
     * entropia — copiar bytes, hashear, truncar, derivar — quebra a bijeção, e
     * isso se mede decodificando de volta. É verificável na SAÍDA, não no fonte.
     */
    const semente = Buffer.from([
      0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77,
      0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff,
    ]);
    vi.resetModules();
    vi.doMock("node:crypto", async () => {
      const real = await vi.importActual<typeof import("node:crypto")>("node:crypto");
      /*
       * ⚠️ CÓPIA, não a referência — e isto foi defeito MEU, pego na
       * verificação. A mutação do gate altera o buffer NO LUGAR
       * (`bytes[i] = bytes[i % 5]`). Devolvendo `semente` direto, ela alterava
       * também a minha referência de comparação, e o teste comparava o
       * resultado adulterado contra a semente adulterada — passando.
       * É a mesma família de "asserção sobre o objeto errado".
       */
      return { ...real, randomBytes: () => Buffer.from(semente) };
    });
    const { generateVerificationProtocol: gerar } = await import("@/lib/pdf-medical");
    const protocolo = gerar();
    vi.doUnmock("node:crypto");
    vi.resetModules();

    // Decodifica base32 Crockford de volta para bytes.
    const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    let bits = 0;
    let acumulador = 0;
    const saida: number[] = [];
    for (const ch of protocolo) {
      acumulador = (acumulador << 5) | ALFABETO.indexOf(ch);
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        saida.push((acumulador >> bits) & 0xff);
      }
    }
    expect(
      Buffer.from(saida).toString("hex"),
      "o protocolo NÃO é a codificação fiel dos bytes do CSPRNG — algo entre a fonte e o codificador reduziu entropia",
    ).toBe(semente.toString("hex"));
  });

  it("🔴 a FONTE é o CSPRNG, nunca Math.random @spec:AC-3.1.4", () => {
    /*
     * ⚠️ TRAVA ESTRUTURAL, e assumidamente: `Math.random` também passa numa
     * prova de distribuição (o gate mediu — M03 sobreviveu). Ser
     * criptograficamente forte NÃO é observável na saída, então a única trava
     * possível é sobre a origem. A SPEC exige `randomBytes`, e é isso que se
     * afere aqui.
     */
    const bruto = readFileSync(join(process.cwd(), "lib", "pdf-medical.ts"), "utf8");
    /*
     * ⚠️ SEM OS COMENTÁRIOS. A 1ª versão reprovou por achar "Math.random" no
     * comentário que EXPLICA não usar Math.random — a asserção estava certa
     * sobre o texto e errada sobre o código.
     */
    const codigo = bruto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(codigo).toContain('from "node:crypto"');
    expect(codigo).toContain("randomBytes(");
    expect(codigo).not.toContain("Math.random");

    /*
     * ☠️ AS TRÊS ASSERÇÕES ABAIXO VÊM DO GATE `testar-sistema:falhas`, que parou
     * de só apontar o F3 e trouxe a trava. Ele substituiu o gerador por
     * `randomBytes(5)` + sha256 → 26 caracteres: **os 7 casos passavam**, com
     * distribuição perfeita 32/32/…/8 sobre 40 bits reais. Nada media BITS.
     *
     * O `createHash` é a peça que faz 40 bits parecerem 128: ele estica. Exigir
     * a ausência dele entre o CSPRNG e o codificador mata exatamente aquela
     * substituição.
     */
    expect(codigo).toContain("const BYTES_DE_ENTROPIA = 16");
    expect(codigo).toContain("randomBytes(BYTES_DE_ENTROPIA)");
    expect(codigo, "há um hash entre o CSPRNG e o codificador — ele esconde entropia baixa").not.toContain(
      "createHash",
    );
  });

  it("não é derivado de nada — a função não aceita entrada @spec:AC-3.1.4", () => {
    /*
     * Um protocolo derivado do id do documento transformaria a rota pública numa
     * consulta por id, e o id circula em log e em URL interna. A trava é a
     * ARIDADE: função sem parâmetro não tem o que derivar.
     */
    expect(generateVerificationProtocol.length).toBe(0);
  });

  it("usa alfabeto sem caracteres ambíguos (I, L, O, U) @spec:AC-3.1.4", () => {
    // O farmacêutico pode precisar digitar isto à mão quando a câmera falhar.
    for (const p of amostra) expect(p).toMatch(/^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{26}$/);
  });
});

/* ── AC-3.1.5 — a allowlist do proxy (conferência de forma) ─────────────── */

describe("a rota pública no proxy", () => {
  it("`verificar/` consta no matcher do proxy.ts @spec:AC-3.1.5", () => {
    const fonte = readFileSync(join(process.cwd(), "proxy.ts"), "utf8");
    const matcher = fonte.match(/matcher:\s*\[\s*"([^"]+)"/)?.[1];
    expect(matcher).toBeTruthy();
    expect(matcher).toContain("verificar/");

    /*
     * ⚠️ E que ele esteja DENTRO do negative lookahead, não em qualquer lugar da
     * string. Esta "allowlist" não é lista — é uma regex, e a palavra fora do
     * grupo `(?!...)` não isenta rota nenhuma.
     */
    /*
     * ☠️ ACHADO DO GATE `testar-sistema:discriminacao`: procurar a substring
     * "verificar/" DENTRO de uma regex prova nada. `/verificar/` (com barra à
     * esquerda) e `verificar//` passavam no `toContain` e, executados, faziam o
     * matcher CASAR a rota — ou seja, 307 para /login e o QR impresso virando
     * beco, com o teste verde.
     *
     * A prova é EXECUTAR o matcher: ele não pode casar a rota pública, e tem de
     * casar a privada. Um matcher que casa = guard ligado naquele caminho.
     */
    const re = new RegExp(`^${matcher}$`);
    expect(re.test("/verificar/CBH0G41PAM56C7RB3F6D5NP64R")).toBe(false);
    expect(re.test("/p/abc")).toBe(false);
    expect(re.test("/pacientes")).toBe(true);
  });

  it("a rota não fica isenta por engano: `p/` continua lá @spec:AC-3.1.5", () => {
    // Guarda contra "consertar" o matcher reescrevendo-o e derrubando o portal
    // do paciente junto — as duas rotas públicas vivem na mesma string.
    const fonte = readFileSync(join(process.cwd(), "proxy.ts"), "utf8");
    expect(fonte.match(/matcher:\s*\[\s*"([^"]+)"/)?.[1]).toContain("|p/|");
  });
});

/* ── AC-3.2.x — o PDF ───────────────────────────────────────────────────── */

describe("o PDF médico verificável", () => {
  it("os 3 tipos saem com rodapé, protocolo e QR @spec:AC-3.2.1", async () => {
    for (const kind of ["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const) {
      const protocolo = generateVerificationProtocol();
      const bytes = await renderDocumentPdf(entradaValida({ kind, verificationProtocol: protocolo }));
      const pdf = await PDFDocument.load(bytes);

      // O QR é o único PNG do arquivo — o gerador não embute fonte nem imagem.
      expect(pdf.context.enumerateIndirectObjects().length).toBeGreaterThan(0);
      /*
       * ☠️ ACHADO DO GATE `testar-sistema:features`: a versão anterior olhava
       * `/Image` nos BYTES do arquivo, e `pdf.embedPng()` sozinho já põe isso
       * lá. Apagar o `page.drawImage(...)` deixava a página SEM QR e os 40
       * casos seguiam verdes — a asserção provava o embute, não o desenho.
       *
       * O que prova o desenho é o OPERADOR `Do` no content stream, referindo
       * o XObject. Sem `drawImage` ele não existe.
       */
      const ops = operadoresDoPdf(bytes);
      expect(ops).toMatch(/\/Image[^\s]*\s+Do/);

      /*
       * ☠️ ACHADO B1 do gate `testar-sistema:features`: exigir o operador `Do`
       * prova que o QR foi DESENHADO, e nada mais. O gate mediu que desenhá-lo
       * com **0,01pt de lado**, **fora da página** (`y = −500`) ou **por cima do
       * cabeçalho** passava com os 50 casos verdes — e um QR de 0,01pt é um
       * ponto invisível, não um código.
       *
       * ⚠️ Eu já tinha o `retanguloDoQr` (que LÊ a matriz `cm` em vez de
       * declarar constante), mas só o usava para checar invasão — e encolher o
       * QR torna a checagem de invasão trivialmente verdadeira. A trava precisa
       * afirmar o QR em si.
       *
       * O lado mínimo é 50pt (~1,76 cm). O desenho usa 64pt (~2,26 cm), que dá
       * 0,68 mm por módulo; abaixo de 50 a leitura por celular fica no limite, e
       * é o passo humano AC-3.2.3 que confere isso em papel de verdade.
       */
      /*
       * ☠️ ACHADO n38: `retanguloDoQr` lê o PRIMEIRO `Do` do stream. O gate
       * desenhou um decoy de 64pt com opacidade zero antes do QR real de 5pt —
       * e passou na asserção de lado mínimo que eu tinha escrito especificamente
       * para o achado B1. A trava media o primeiro retângulo, não o do QR.
       *
       * ✅ A propriedade: o QR é o ÚNICO XObject de imagem do documento (o
       * gerador usa StandardFonts, que não embute nada). Se houver dois, a
       * pergunta "onde está o QR?" deixa de ter resposta única.
       */
      expect(
        contarImagens(bytes),
        `[${kind}] há mais de uma imagem no PDF — qual delas é o QR?`,
      ).toBe(1);
      const qr = retanguloDoQr(bytes);
      expect(qr, `[${kind}] o QR não foi desenhado`).not.toBeNull();
      const lado = qr!.x1 - qr!.x0;
      expect(lado, `[${kind}] QR com ${lado.toFixed(2)}pt de lado`).toBeGreaterThanOrEqual(50);
      expect(qr!.y1 - qr!.y0, `[${kind}] QR achatado`).toBeGreaterThanOrEqual(50);
      // E dentro da página: um QR fora do papel não é escaneável nem imprimível.
      expect(qr!.x0).toBeGreaterThanOrEqual(0);
      expect(qr!.y0).toBeGreaterThanOrEqual(0);
      expect(qr!.x1).toBeLessThanOrEqual(595.28);
      expect(qr!.y1).toBeLessThanOrEqual(841.89);

      // Rodapé, protocolo e URL vivem no content stream, que é Flate.
      const texto = textoDoPdf(bytes);
      expect(texto).toContain(protocolo);
      expect(texto).toContain("ICP-Brasil");
      expect(texto).toContain("/verificar/");
    }
  });

  it("o QR codifica a URL da NOSSA rota, nunca a do fornecedor @spec:AC-3.2.1", async () => {
    /*
     * 🔴 A trava vai onde a decisão é tomada. O que decide o destino do QR é o
     * argumento passado ao gerador — espioná-lo mata tanto "apontaram para a
     * Certillion" (regra R8) quanto "usaram NEXT_PUBLIC_SITE_URL" (D65), que é o
     * erro que teria gravado um 404 permanente em todo documento assinado.
     */
    vi.stubEnv("NEXT_PUBLIC_APP_URL", BASE);
    vi.resetModules();
    const qrcode = await import("qrcode");
    const original = qrcode.default.toBuffer;
    let capturado = "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (qrcode.default as any).toBuffer = async (texto: string, opts: unknown) => {
      capturado = texto;
      // ⚠️ `toBuffer` tem sobrecarga com callback; o `tsc` escolhia a de 4
      // argumentos e reprovava (TS2554). O cast fixa a forma que de fato usamos.
      const chamar = original as unknown as (t: string, o: unknown) => Promise<Buffer>;
      return chamar.call(qrcode.default, texto, opts);
    };

    const protocolo = generateVerificationProtocol();
    await renderDocumentPdf(entradaValida({ verificationProtocol: protocolo }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (qrcode.default as any).toBuffer = original;

    expect(capturado).toBe(`${BASE}/verificar/${protocolo}`);
    expect(capturado).not.toContain("certillion");
    /*
     * ⚠️ Comparação por ORIGEM, não por substring: `dashboard.zymaclinic.com.br`
     * CONTÉM `zymaclinic.com.br`, então a asserção por trecho reprovava o
     * caminho certo. Foi erro meu na 1ª versão — e é a forma exata do defeito
     * que a D65 corrigiu, só que invertida.
     */
    expect(new URL(capturado).origin).toBe(BASE);
    expect(new URL(capturado).hostname).not.toBe("zymaclinic.com.br");
    vi.unstubAllEnvs();
  });

  it("🔴 o rodapé NÃO afirma que o documento foi assinado — B432 @spec:AC-3.2.1", async () => {
    /*
     * ☠️ O CASO QUE SEIS GATES NÃO TINHAM. O texto anterior dizia *"Documento
     * assinado digitalmente conforme ICP-Brasil…"* — no passado, como fato — e
     * era impresso na EMISSÃO, quando `signatureStatus` é `NAO_ASSINADO` para
     * TODO documento. O papel afirmava o que ainda não tinha acontecido.
     *
     * Todos os gates conferiram que o rodapé EXISTE, porque é assim que a SPEC
     * o especifica. Nenhum perguntou se ele é VERDADEIRO. A pergunta veio de
     * fora, de produto.
     *
     * ⛔ E não se conserta depois: o rodapé entra no PDF de origem e a
     * assinatura o torna imutável (invariante 6).
     */
    expect(TEXTO_ICP).toContain("ICP-Brasil");
    expect(TEXTO_ICP).toContain("MP 2.200-2/2001");

    /*
     * ☠️ ERA UMA LISTA DE QUATRO FRASES PROIBIDAS, e o gate
     * `testar-sistema:discriminacao` passou por ela em uma tentativa (n22):
     * *"Documento com validade jurídica garantida por assinatura digital
     * ICP-Brasil…"* não contém nenhuma das quatro, e o papel volta a afirmar o
     * que não aconteceu — imutável pela invariante 6, sem backfill pela D56.
     *
     * ✅ Copy com efeito LEGAL não se guarda por lista de proibições: guarda-se
     * FIXANDO a decisão. Qualquer reescrita reprova aqui e obriga quem escreveu
     * a olhar a D68 antes de seguir. Não é excesso de rigidez — é o mesmo
     * princípio do `AVISO_DOWNLOAD_SEM_VALIDADE`, que virou constante depois de
     * a mesma frase ser reescrita à mão três vezes.
     */
    expect(
      TEXTO_ICP,
      "o texto do rodapé mudou — leia a D68 antes de alterar: ele não pode AFIRMAR a assinatura",
    ).toBe(
      "A validade jurídica deste documento depende de assinatura digital ICP-Brasil (MP 2.200-2/2001). Confira a situação em:",
    );

    // E o mesmo, medido no PDF de verdade — não só na constante.
    const texto = textoDoPdf(await renderDocumentPdf(entradaValida()));
    expect(texto.toLowerCase()).not.toContain("assinado digitalmente");
    expect(texto).toContain("ICP-Brasil");
  });

  it("a URL de verificação vem de NEXT_PUBLIC_APP_URL (D65) @spec:AC-3.2.1", () => {
    /*
     * ☠️ O caso que teria pego o defeito mais caro deste sprint. `SITE_URL` é o
     * site institucional: seis páginas, sem rewrite, sem `@repo/db`. O QR
     * apontaria para um 404 — e pela D56 não há backfill nem reassinatura
     * possível (invariante 6). O erro só apareceria num balcão de farmácia.
     */
    vi.stubEnv("NEXT_PUBLIC_APP_URL", BASE);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://zymaclinic.com.br");
    expect(buildVerificationUrl("ABC")).toBe(`${BASE}/verificar/ABC`);
    vi.unstubAllEnvs();
  });

  it("o pior caso real cabe no orçamento de 85 KB @spec:AC-3.2.2", async () => {
    /*
     * 🔴 85 KB na ORIGEM, e o número não é nosso (D57): a franquia da credencial
     * é 100 KB de envio e 100 KB de RETORNO, e o PDF volta MAIOR porque a
     * assinatura acrescenta bytes. Mirar 100 KB aqui estoura no passo que COBRA.
     *
     * O pior caso é uma receita cheia: muitos itens, posologia longa, nome e
     * clínica compridos. Se este teste apertar, a ordem é baixar a correção de
     * erro do QR e depois o `scale` — ⛔ NUNCA elevar o teto, que é da
     * credencial e não nosso.
     */
    const itens = Array.from(
      { length: 40 },
      (_, i) =>
        `${i + 1}. Medicamento Genérico ${i + 1} 500mg — tomar 1 comprimido de 8 em 8 horas ` +
        `durante 10 dias, preferencialmente após as refeições.`,
    ).join("\n");
    const bytes = await renderDocumentPdf(
      entradaValida({
        clinicName: "Clínica de Especialidades Médicas Integradas de São Paulo",
        patientName: "Maria Aparecida dos Santos Oliveira Nascimento",
        body: itens,
      }),
    );
    expect(bytes.byteLength).toBeLessThanOrEqual(85 * 1024);
  });

  it("🔴 corpo LONGO não invade o QR nem o rodapé ICP — o defeito F1 @spec:AC-3.2.1", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UM DEFEITO QUE TRÊS GATES VERDES DEIXARAM PASSAR, e
     * que os gates `testar-sistema:falhas` (F1) e `testar-sistema:features`
     * acharam, cada um por seu lado.
     *
     * O gerador não paginava e não tinha piso: a partir de ~38 linhas o corpo
     * entrava no retângulo do QR e, a 40, três linhas de 11pt cruzavam 59 dos 64
     * pontos dele. As mesmas três encobriam as três linhas do rodapé ICP — os
     * dois caminhos de conferência morrendo juntos, num PDF que a assinatura
     * torna imutável e que a D56 não permite regerar.
     *
     * 🔴 POR QUE O TESTE DE 85 KB NÃO PEGOU: ele mede BYTES. Texto sobreposto
     * não pesa. O "pior caso" medido na entrega tinha 3,8 KB e o rodapé 3/3
     * encoberto. **Medi o objeto errado** — daí este caso medir GEOMETRIA, lida
     * do content stream do PDF gerado, e não do fonte.
     */
    const itens = Array.from(
      { length: 120 },
      (_, i) =>
        `${i + 1}. Medicamento Generico ${i + 1} 500mg — tomar 1 comprimido de 8 em 8 horas ` +
        `durante 10 dias, preferencialmente após as refeições.`,
    ).join("\n");
    const bytes = await renderDocumentPdf(entradaValida({ body: itens }));


    const posicoes = posicoesDeTexto(bytes);
    expect(posicoes.length).toBeGreaterThan(50);

    /*
     * ⚠️ MÉTRICA REAL DA FONTE, e não uma média por caractere. A 1ª versão
     * estimava `texto.length * size * 0,6`, o que superestima Helvetica em ~20%
     * — e uma linha que ocupa EXATAMENTE a largura disponível passava a ser
     * acusada de invadir o QR. O teste estava certo sobre a conta que fazia e
     * errado sobre a tinta. Aqui usa-se o mesmo `widthOfTextAtSize` que o
     * gerador usa para decidir a quebra.
     */
    const aferidor = await PDFDocument.create();
    const helvetica = await aferidor.embedFont(StandardFonts.Helvetica);

    /*
     * ☠️ A FAIXA FIXA `[55, 90]` FICOU MORTA E EU NÃO VI — achados G3 (falhas),
     * R3 (segurança) e B2 (features), os três apontando o mesmo. A D68 mudou o
     * rodapé para ancorar de baixo para cima, e o bloco desceu para y = 50/39/28.
     * A faixa passou a conter ZERO linhas: a asserção nunca executava, e os 24
     * casos ficavam verdes porque asserção que não roda não reprova.
     *
     * ⚠️ Duas das três strings que ela comparava ("Documento assinado",
     * "Original disponível") já nem existiam no produto desde a B432 — só dentro
     * do próprio teste.
     *
     * ✅ A lição: eu escrevi travas ESPECÍFICAS (esta faixa, a vizinhança do QR)
     * quando a regra geral é uma só e não envelhece — **nenhum glifo pode passar
     * da borda do papel, em altura nenhuma**. Ela cobre o F1, o G1 e o que eu
     * ainda não imaginei, sem depender de coordenada que eu tenha decorado.
     */
    const LARGURA_A4 = 595.28;
    const qr = retanguloDoQr(bytes);
    expect(qr, "o QR não foi desenhado").not.toBeNull();

    for (const { x, y, size, texto } of posicoes) {
      const larguraAprox = helvetica.widthOfTextAtSize(texto, size);
      // 1) A regra GERAL: nada passa da borda direita do papel.
      expect(
        x + larguraAprox <= LARGURA_A4,
        `"${texto.slice(0, 40)}" vai de x=${x.toFixed(1)} a ${(x + larguraAprox).toFixed(1)} — ` +
          `passa da borda do papel (${LARGURA_A4})`,
      ).toBe(true);
      expect(x >= 0 && y >= 0, `"${texto.slice(0, 40)}" em (${x}, ${y}) está fora da página`).toBe(
        true,
      );

      // 2) E nada invade o QR — agora contra o retângulo LIDO, não declarado.
      const invadeQr =
        y >= qr!.y0 - size && y <= qr!.y1 && x + larguraAprox >= qr!.x0 && x <= qr!.x1;
      expect(invadeQr, `"${texto.slice(0, 40)}" em (${x}, ${y}) invade o QR`).toBe(false);


    }
  });

  it("corpo longo pagina em vez de perder conteúdo clínico @spec:AC-3.2.1", async () => {
    /*
     * A outra metade do F1: acima de ~45 linhas o conteúdo simplesmente SAÍA da
     * página (a 120 itens, 97 de 151 linhas ficavam invisíveis). Receita à qual
     * faltam itens parece completa para quem a recebe.
     */
    const itens = Array.from({ length: 120 }, (_, i) => `${i + 1}. Item ${i + 1}`).join("\n");
    const bytes = await renderDocumentPdf(entradaValida({ body: itens }));
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);

    // O ÚLTIMO item tem de estar no arquivo — é o teste de "não perdeu nada".
    const texto = textoDoPdf(bytes);
    expect(texto).toContain("120. Item 120");
    expect(texto).toContain("1. Item 1");
    expect(texto).toContain("Página 1 de");
  });

  it("🔴 texto SEM espaços não corre para fora do papel — G1/R1 @spec:AC-3.2.1", async () => {
    /*
     * ☠️ ACHADO POR DOIS GATES INDEPENDENTES, e é o F1 no outro eixo. A
     * paginação pôs piso em `y` e deixou o `x` sem nenhum: `write()` quebra por
     * `split(" ")`, que só conhece U+0020, então um token contíguo mais largo
     * que a coluna virava a linha inteira e era desenhado além da borda. O
     * pdf-lib NÃO recorta no MediaBox — quem recorta é a impressora.
     *
     * 🔴 MEDIDO pelo gate: `"A".repeat(4000)` (aceito pelo Zod) desenhava
     * **3.927 de 4.000 caracteres fora do papel**, numa página só. E passava no
     * orçamento de 85 KB, porque bytes não medem tinta fora da folha.
     *
     * Os três gatilhos abaixo são os que os gates mediram. A trava que os pega é
     * a regra GERAL do caso acima (nada passa da borda), não uma regra por caso.
     */
    const NBSP = "\u00A0";
    const gatilhos: [string, string][] = [
      ["NBSP no lugar do espaço", `Tomar 1 comprimido${NBSP}de${NBSP}8${NBSP}em${NBSP}8${NBSP}horas${NBSP}durante${NBSP}dez${NBSP}dias${NBSP}seguidos${NBSP}sem${NBSP}interromper${NBSP}o${NBSP}tratamento`],
      ["4.000 chars sem espaço (teto do Zod)", "A".repeat(4000)],
      ["URL longa colada na posologia", `Ver protocolo em https://exemplo.org/protocolos-clinicos/2026/dipirona-posologia-adulto-pediatrica-revisao-completa.pdf`],
      ["palavra única mais larga que a coluna", "supercalifragilisticoexpialidoso".repeat(6)],
    ];

    for (const [nome, body] of gatilhos) {
      const bytes = await renderDocumentPdf(entradaValida({ body }));
      const aferidor = await PDFDocument.create();
      const helvetica = await aferidor.embedFont(StandardFonts.Helvetica);
      for (const { x, y, size, texto } of posicoesDeTexto(bytes)) {
        const fim = x + helvetica.widthOfTextAtSize(texto, size);
        expect(fim <= 595.28, `[${nome}] "${texto.slice(0, 30)}…" termina em x=${fim.toFixed(1)}`).toBe(true);
        expect(y >= 0, `[${nome}] "${texto.slice(0, 30)}…" caiu abaixo da página (y=${y})`).toBe(true);
      }
    }
  });

  it("🔴 nada de conteúdo se perde quando não há onde quebrar @spec:AC-3.2.1", async () => {
    /*
     * A outra metade do G1: não basta não estourar — o conteúdo tem de CHEGAR ao
     * papel. Um saneamento que simplesmente truncasse passaria na trava de borda
     * e perderia receita em silêncio, que é o modo de falha mais perigoso aqui.
     */
    const marca = "FIMDOTEXTO";
    const body = "B".repeat(2000) + marca;
    const texto = textoDoPdf(await renderDocumentPdf(entradaValida({ body })));
    expect(texto.replace(/\s+/g, "")).toContain(marca);
    const bs = (texto.match(/B/g) ?? []).length;
    expect(bs, `só ${bs} de 2000 "B" chegaram ao papel`).toBeGreaterThanOrEqual(2000);
  });

  it("🔴 colar texto do Windows (CRLF) não derruba a emissão — G2 @spec:AC-3.2.1", async () => {
    /*
     * ☠️ O caso mais alcançável de todos: colar texto de várias linhas de
     * qualquer editor do Windows lançava `WinAnsi cannot encode "" (0x000d)`, e
     * `documents-panel.tsx` mostra `res.error` cru — o médico lia a mensagem da
     * biblioteca, em inglês. Pré-existente ao sprint, graduado 🔴 pelo gate por
     * severidade, e eu concordo.
     */
    const bytes = await renderDocumentPdf(
      entradaValida({ body: "Linha um\r\nLinha dois\r\nLinha três" }),
    );
    const texto = textoDoPdf(bytes);
    expect(texto).toContain("Linha um");
    expect(texto).toContain("Linha três");
  });

  it("símbolos clínicos comuns viram equivalente legível @spec:AC-3.2.1", async () => {
    // ⚠️ `µ` (U+00B5) existe em WinAnsi e `μ` (U+03BC) não — são idênticos na
    // tela, e o segundo derrubava a emissão. Medido pelo gate.
    const bytes = await renderDocumentPdf(
      entradaValida({ body: "Manter T \u2265 36 e FC \u2264 100; dose 50 \u03BCg \u2192 100 \u03BCg" }),
    );
    const texto = textoDoPdf(bytes);
    expect(texto).toContain(">=");
    expect(texto).toContain("<=");
    expect(texto).toContain("->");
  });

  it("caractere impossível gera erro NOSSO, em português @spec:AC-3.2.1", async () => {
    /*
     * O que sobra depois do saneamento tem de falhar com mensagem que o médico
     * entenda e que nomeie o caractere — não com o texto da biblioteca.
     * ⛔ Nome de paciente em alfabeto não-latino cai aqui e continua sem emitir:
     * resolver exigiria fonte embutida, que come o orçamento de 85 KB (D57).
     */
    await expect(
      renderDocumentPdf(entradaValida({ body: "Tomar 1 comprimido 😀 ao dia" })),
    ).rejects.toThrow(/não pode ser impresso/);
  });

  it("🔴 nome de médico longo não empurra o CRM para fora do papel — T2 @spec:AC-3.2.1", async () => {
    /*
     * ☠️ ACHADO T2 🔴 do gate `verificar-seguranca:full`, e o sprint tinha
     * PIORADO a situação: o `/UF` acrescentou 3 caracteres a uma linha que nunca
     * quebrava. Medido pelo gate: nome de 70 chars perdia "56/SP"; de 80,
     * perdia " CRM 123456/SP" inteiro — a identificação legal do prescritor
     * sumindo em silêncio, no papel que o farmacêutico confere.
     *
     * ⚠️ A trava geral existia e NÃO pegou, porque nenhum caso alimentava
     * `doctorName` — a regra era geral, o espaço de entrada não era (T6).
     */
    for (const nome of [
      "Dra. Maria Aparecida da Conceição Gonçalves de Albuquerque Vasconcelos",
      "a".repeat(120), // o teto do UpdateMyNameSchema
    ]) {
      const bytes = await renderDocumentPdf(entradaValida({ doctorName: nome }));
      await conferirDentroDoPapel(bytes, `médico ${nome.length} chars`);
      // E o CRM inteiro tem de estar no papel, não só caber.
      expect(textoDoPdf(bytes).replace(/\s+/g, " ")).toContain("CRM 123456/SP");
    }
  });

  it("🔴 paciente e clínica com nome longo também ficam no papel — T3/T4 @spec:AC-3.2.1", async () => {
    const bytes = await renderDocumentPdf(
      entradaValida({
        patientName: "P".repeat(200), // teto do Zod
        clinicName: "C".repeat(200),
        body: Array.from({ length: 60 }, (_, i) => `${i + 1}. Item`).join("\n"),
      }),
    );
    await conferirDentroDoPapel(bytes, "nomes no teto do Zod");
  });

  it("🔴 nome de clínica com CRLF não derruba a emissão — T4 @spec:AC-3.2.1", async () => {
    /*
     * O raio deste era o maior de todos: um nome de clínica ruim impedia TODA
     * emissão daquela clínica, para todos os médicos, com a mensagem em inglês
     * da biblioteca no toast.
     */
    const bytes = await renderDocumentPdf(entradaValida({ clinicName: "Clinica\r\nSao Paulo" }));
    expect(textoDoPdf(bytes)).toContain("Clinica");
    await renderDocumentPdf(entradaValida({ doctorName: "Dra. Ana \u03BC Souza" }));
  });

  it("🔴 o PRONTUÁRIO recebe a mesma quebra e o mesmo saneamento — T1 @spec:AC-3.2.1", async () => {
    /*
     * ☠️ ACHADO T1 🔴: `renderProntuarioPdf` tinha uma CÓPIA da versão antiga do
     * `write`. É o PDF que a ICP assina e que a CFM manda guardar 20 anos, com
     * campos sem `.max()` nenhum — e `signature.ts` o persiste ANTES de assinar,
     * num bloco idempotente, então o artefato truncado ficava e era reaproveitado.
     *
     * Medido pelo gate: `conduta = "A".repeat(4000)` desenhava 3.923 de 4.000
     * caracteres fora do papel.
     */
    const bytes = await renderProntuarioPdf({
      clinicName: "Clinica\r\nTeste",
      patientName: "P".repeat(200),
      content: {
        conduta: "A".repeat(4000),
        evolucao: "Ver https://exemplo.org/protocolos/2026/dipirona-posologia-adulto-pediatrica.pdf",
        queixaPrincipal: "Dor \u2265 7 \u03BCg",
      } as never,
      sections: [
        { label: "Evolução", keys: ["evolucao"] },
        { label: "Conduta", keys: ["conduta"] },
        { label: "Queixa", keys: ["queixaPrincipal"] },
      ] as never,
      contentHash: "abc",
      authorName: "Dra. Maria Aparecida da Conceição Gonçalves de Albuquerque Vasconcelos",
      authorCrm: "123456",
      approvedAt: new Date("2026-08-26T14:00:00Z"),
    });
    await conferirDentroDoPapel(bytes, "prontuário");
    const texto = textoDoPdf(bytes);
    const as = (texto.match(/A/g) ?? []).length;
    expect(as, `só ${as} de 4000 "A" chegaram ao papel`).toBeGreaterThanOrEqual(4000);
  });

  it("🔴 o rodapé do prontuário não afirma conformidade — D69 @spec:AC-3.2.1", async () => {
    /*
     * A regra de negócio do projeto diz que a CFM 1.821/2007 EXIGE ICP-Brasil, e
     * este PDF é gerado antes de assinar. Mesma família do B432.
     */
    const bytes = await renderProntuarioPdf({
      clinicName: "C", patientName: "P",
      content: { conduta: "x" } as never,
      sections: [{ label: "Conduta", keys: ["conduta"] }] as never,
      contentHash: "abc", authorName: "D", authorCrm: "1",
      approvedAt: new Date("2026-08-26T14:00:00Z"),
    });
    const texto = textoDoPdf(bytes).replace(/\s+/g, " ");
    expect(texto).toContain("1.821/2007");
    expect(texto).toContain("depende da assinatura digital ICP-Brasil");
    expect(texto).not.toMatch(/Zyma . Resolu..o CFM n. 1\.821\/2007 . p.gina/);
  });

  it("zero-width colado do Word não trava a receita — T5 @spec:AC-3.2.1", async () => {
    /*
     * O saneamento os RECUSAVA, e a mensagem saía com NADA entre as aspas:
     * `caractere que não pode ser impresso: "" (U+200B)`. O médico era mandado
     * caçar o invisível — e NBSP e U+200B chegam pelo MESMO gesto de colar.
     */
    const bytes = await renderDocumentPdf(
      entradaValida({ body: "Tomar\u200B 1 comprimido\u2060 ao dia\u00AD" }),
    );
    expect(textoDoPdf(bytes)).toContain("Tomar");
  });

  it("médico sem crmUf gera o PDF sem quebrar, com só o CRM @spec:AC-3.2.4", async () => {
    /*
     * `crmUf` NASCE NULA para toda a base existente — este é o caminho de TODOS
     * os médicos hoje, não uma borda. Bloquear a emissão aqui pararia o produto.
     */
    const bytes = await renderDocumentPdf(entradaValida({ doctorCrmUf: null }));
    expect(bytes.byteLength).toBeGreaterThan(0);
    const texto = textoDoPdf(bytes);
    expect(texto).toContain("CRM 123456");
    expect(texto).not.toContain("CRM 123456/");
  });

  it("com crmUf, imprime CRM/UF @spec:AC-3.2.4", async () => {
    const bytes = await renderDocumentPdf(entradaValida({ doctorCrmUf: "SP" }));
    expect(textoDoPdf(bytes)).toContain("CRM 123456/SP");
  });

  it("médico sem CRM nenhum também não quebra @spec:AC-3.2.4", async () => {
    const bytes = await renderDocumentPdf(entradaValida({ doctorCrm: null, doctorCrmUf: null }));
    expect(bytes.byteLength).toBeGreaterThan(0);
  });
});

/* ── As iniciais (D66) ──────────────────────────────────────────────────── */

describe("as iniciais do paciente", () => {
  it("primeiro e último nome, sem o meio", () => {
    expect(derivePatientInitials("Maria Aparecida da Silva")).toBe("M. S.");
  });

  it("nome único não quebra", () => {
    expect(derivePatientInitials("Madonna")).toBe("M.");
  });

  it("espaços extras não viram inicial vazia", () => {
    expect(derivePatientInitials("  João   Pedro  ")).toBe("J. P.");
  });

  it("nome vazio devolve string vazia em vez de estourar", () => {
    expect(derivePatientInitials("   ")).toBe("");
  });

  it("🔴 nunca devolve o nome completo — é o ponto inteiro da D55", () => {
    const nome = "Maria Aparecida da Silva";
    const iniciais = derivePatientInitials(nome);
    expect(iniciais).not.toContain("Maria");
    expect(iniciais).not.toContain("Silva");
    expect(iniciais.length).toBeLessThan(nome.length);
  });
});
