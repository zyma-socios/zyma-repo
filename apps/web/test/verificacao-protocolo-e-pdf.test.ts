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
import { renderDocumentPdf } from "@/lib/pdf";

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
): { x: number; y: number; size: number; texto: string }[] {
  const ops = operadoresDoPdf(bytes);
  const saida: { x: number; y: number; size: number; texto: string }[] = [];
  /*
   * ⚠️ O TAMANHO VEM DO `Tf`, e isso não é detalhe. A 1ª versão deste helper
   * supunha ~6pt por caractere — a medida de corpo 11pt — e reprovou a linha do
   * rodapé ICP, que é 7,5pt: 70 caracteres × 6 dão 420pt e alcançam o QR, mas os
   * mesmos 70 a 7,5pt ocupam ~315. O teste estava certo sobre a conta que fazia
   * e errado sobre o texto que media.
   */
  const re = /\/[^\s]+ ([\d.]+) Tf[\s\S]{0,80}?1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)>\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(ops)) !== null) {
    saida.push({
      size: Number(m[1]),
      x: Number(m[2]),
      y: Number(m[3]),
      texto: deWinAnsi(Buffer.from(m[4]!, "hex")),
    });
  }
  return saida;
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

    // A trava: nenhuma forma verbal que declare a assinatura como consumada.
    for (const afirmacao of [
      "assinado digitalmente",
      "Documento assinado",
      "foi assinado",
      "está assinado",
    ]) {
      expect(
        TEXTO_ICP.toLowerCase().includes(afirmacao.toLowerCase()),
        `o rodapé AFIRMA "${afirmacao}" sobre um documento que nasce NAO_ASSINADO`,
      ).toBe(false);
    }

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

    // O retângulo do QR na última página, como `drawVerificationFooter` o desenha.
    const QR = { x0: 475.28, x1: 539.28, y0: 28, y1: 92 };
    // A faixa do rodapé ICP: as três linhas de texto legal, URL e protocolo.
    const RODAPE_ICP = { y0: 55, y1: 90 };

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

    for (const { x, y, size, texto } of posicoes) {
      const larguraAprox = helvetica.widthOfTextAtSize(texto, size);
      const invadeQr =
        y >= QR.y0 - 10 && y <= QR.y1 && x + larguraAprox >= QR.x0 && x <= QR.x1;
      expect(invadeQr, `"${texto.slice(0, 40)}" em (${x}, ${y}) invade o QR`).toBe(false);

      // Nada do CORPO na faixa do rodapé: lá só entram as linhas do próprio ICP,
      // que começam na margem e são curtas o bastante para não alcançar o QR.
      const naFaixaIcp = y >= RODAPE_ICP.y0 && y <= RODAPE_ICP.y1;
      if (naFaixaIcp) {
        expect(
          texto.startsWith("Documento assinado") ||
            texto.startsWith("Original disponível") ||
            texto.startsWith("Protocolo:"),
          `"${texto.slice(0, 40)}" invadiu a faixa do rodapé ICP`,
        ).toBe(true);
      }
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
