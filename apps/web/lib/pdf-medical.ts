import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { rgb, type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import { DomainError } from "@repo/core";

/**
 * A camada ICP-Brasil do documento médico: protocolo de verificação, rodapé de
 * conformidade e QR. Sprint 3 da SPEC-ICP-CERTILLION, feature 3.2.
 *
 * Mora FORA de `lib/pdf.ts` (331 linhas) de propósito: o rodapé precisa ser
 * testável isolado, e o orçamento de tamanho precisa de um alvo próprio para
 * medir. ⛔ NÃO virar `lib/pdf/` como diretório — `lib/pdf.ts` já existe ao
 * lado, e um diretório de mesmo nome torna `@/lib/pdf` ambíguo.
 *
 * 🔴 TUDO AQUI ACONTECE ANTES DA ASSINATURA. Depois de assinado o PDF é imutável
 * (invariante 6) — não há segunda chance de acrescentar rodapé, protocolo ou QR.
 */

/**
 * Alfabeto Crockford base32 SEM as letras ambíguas (I, L, O, U).
 *
 * Escolhido para o protocolo ser DITÁVEL por telefone e digitável à mão quando a
 * câmera do farmacêutico não colaborar — sem que "0/O" e "1/I/L" virem chamado
 * de suporte.
 */
const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * 16 bytes = 128 bits. É o piso que a SPEC fixa, e ele carrega sozinho a
 * segurança da rota pública: a app roda em serverless e rate limit em memória
 * não vale entre instâncias (dívida conhecida no AGENTS.md), então não há
 * segunda linha de defesa contra enumeração — é a entropia ou nada.
 */
const BYTES_DE_ENTROPIA = 16;

/** 128 bits / 5 bits por caractere = 25,6 → 26 caracteres. */
export const TAMANHO_DO_PROTOCOLO = 26;

/**
 * Gera o protocolo público de verificação: 26 caracteres, 128 bits de entropia.
 *
 * 🔴 As três propriedades que o AC-3.1.4 cobra, e de onde cada uma sai:
 *
 * - **Aleatório**: `randomBytes` (CSPRNG), nunca `Math.random`.
 * - **Não derivado do id**: não recebe parâmetro nenhum. Não há o que derivar —
 *   um protocolo previsível a partir do documento transformaria a rota pública
 *   numa consulta por id, e o id de um documento circula em log e em URL interna.
 * - **Não sequencial, e nenhum é prefixo de outro**: comprimento FIXO. Dois
 *   valores de mesmo tamanho nunca são prefixo um do outro, e 128 bits tornam
 *   inviável caminhar de um válido até o vizinho.
 */
export function generateVerificationProtocol(): string {
  const bytes = randomBytes(BYTES_DE_ENTROPIA);
  let bits = 0;
  let acumulador = 0;
  let saida = "";

  for (const byte of bytes) {
    acumulador = (acumulador << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      saida += ALFABETO[(acumulador >> bits) & 31];
    }
  }
  // Sobram 3 bits do último byte (128 = 25×5 + 3): completam o 26º caractere.
  if (bits > 0) saida += ALFABETO[(acumulador << (5 - bits)) & 31];

  return saida;
}

/**
 * A URL que vai impressa no rodapé e codificada no QR.
 *
 * 🔴 `NEXT_PUBLIC_APP_URL`, nunca `NEXT_PUBLIC_SITE_URL` — **D65**. O segundo é
 * o site institucional (`apps/site`), que não tem esta rota, não tem rewrite
 * para ela e sequer tem `@repo/db` para consultar o documento. O primeiro é o
 * `apps/web`, onde a rota vive de verdade. É o mesmo env que o link público do
 * paciente já usa (`lib/actions/share.ts`).
 *
 * ⚠️ Errar aqui é permanente: pela D56 não há backfill e pela invariante 6 o PDF
 * assinado não se reescreve — o QR errado ficaria gravado em todo documento
 * emitido até alguém escanear um papel de verdade.
 *
 * 🔴 E NUNCA aponta para a Certillion (regra R8): o farmacêutico tem relação com
 * a Zyma, não com o nosso fornecedor de assinatura.
 */
export function buildVerificationUrl(protocolo: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base.replace(/\/+$/, "")}/verificar/${protocolo}`;
}

/**
 * Iniciais do paciente, para congelar em `Document.patientInitials` (D66).
 *
 * Derivadas no SERVIDOR, na emissão. A rota pública lê a coluna e nunca vê o
 * nome completo — que continua existindo na mesma linha, dentro de `title`.
 */
export function derivePatientInitials(nomeCompleto: string): string {
  const partes = nomeCompleto
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  const primeiro = partes.at(0);
  if (!primeiro) return "";
  // Primeiro e último nome bastam para casar com o papel sem identificar sozinho.
  const ultimo = partes.length > 1 ? partes.at(-1) : undefined;
  const inicial = (nome: string) => `${nome.slice(0, 1).toUpperCase()}.`;
  return ultimo ? `${inicial(primeiro)} ${inicial(ultimo)}` : inicial(primeiro);
}


/**
 * Erro de emissão que o MÉDICO consegue entender — e que diz ONDE está o
 * problema, não só qual é.
 *
 * ⚠️ Sem isto, o que chega ao médico é a mensagem crua do pdf-lib —
 * *"WinAnsi cannot encode … (0x000d)"* — repassada tal e qual pelo
 * `toast.error(res.error)` do painel de documentos. Achado G2 do gate
 * `testar-sistema:falhas`.
 *
 * ☠️ E A PRIMEIRA VERSÃO SÓ FEZ METADE. O H1 do gate `testar-sistema:falhas`
 * pediu **o campo E o caractere**; saiu só o caractere. Numa receita há clínica,
 * paciente, posologia e observações — saber que um U+200B ofendeu, sem saber em
 * qual dos quatro, não é acionável: manda o médico caçar um invisível em quatro
 * lugares. Quem nomeia o campo é `prepararCamposDeTexto`, na ENTRADA do gerador,
 * porque é lá que ainda se sabe de qual campo o texto veio — depois de compor
 * `Paciente: {nome}` a origem já se perdeu.
 *
 * 🔴 Estende `DomainError` porque este repositório já tem contrato para isso, e
 * o contrato é o que faz a mensagem chegar à tela: em `friendlySignatureError`
 * (`lib/actions/signature.ts:158`) *"`DomainError` é NOSSO e a mensagem dele é
 * escrita para o médico ler"* — só ela passa verbatim, todo o resto vira frase
 * genérica. Decidir por `code`, e nunca por casar a frase, é a regra que a
 * B421/D158 deixou.
 */
export class TextoNaoImprimivelError extends DomainError {
  constructor(
    /** Rótulo do campo em pt-BR, como o médico o vê na tela ("nome da clínica"). */
    readonly campo: string,
    readonly caractere: string,
  ) {
    const cod = caractere.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0");
    super(
      "pdf.texto_nao_imprimivel",
      `O campo "${campo}" contém um caractere que não pode ser impresso no documento: ` +
        `"${caractere}" (U+${cod}). Remova-o ou substitua por um equivalente e emita novamente.`,
      { details: { campo, codePoint: `U+${cod}` } },
    );
  }
}

/**
 * Equivalentes para símbolos que a Helvetica padrão (WinAnsi) não tem, mas que
 * aparecem em texto clínico colado de outras fontes.
 *
 * ⚠️ `µ` (U+00B5, micro) EXISTE em WinAnsi e `μ` (U+03BC, mi grego) NÃO —
 * medido pelo gate. São visualmente idênticos e o segundo derrubava a emissão.
 */
const EQUIVALENTES: Record<string, string> = {
  /*
   * ⚠️ ZERO-WIDTH VIRAM VAZIO, E NÃO ERRO — achado T5 do gate
   * `verificar-seguranca:full`. O saneamento os RECUSAVA, e a mensagem de erro
   * saía assim: `caractere que não pode ser impresso: "" (U+200B)` — com NADA
   * entre as aspas. O médico era mandado caçar o invisível.
   *
   * ☠️ A assimetria era o defeito: NBSP e U+200B chegam pelo MESMO gesto (colar
   * do Word ou de HTML). Um era normalizado em silêncio, o outro travava a
   * receita. Eles pertencem aqui, não ao `throw`.
   */
  "\u200B": "", "\u200C": "", "\u200D": "", "\u2060": "", "\u00AD": "",
  "\u2011": "-", "\u2044": "/",
  "\u2265": ">=", "\u2264": "<=", "\u2260": "!=", "\u2248": "~",
  "\u2192": "->", "\u2190": "<-", "\u00D7": "x", "\u00F7": "/",
  "\u03BC": "\u00B5", "\u03B2": "beta", "\u03B1": "alfa", "\u03B3": "gama",
  "\u2082": "2", "\u2081": "1", "\u2083": "3", "\u00B0": "\u00B0",
  "\u2022": "-", "\u25CF": "-", "\u25AA": "-",
};

/**
 * Prepara texto do usuário para o gerador de PDF. Achado **G2**.
 *
 * Três passos, nesta ordem:
 *
 *  1. **Normaliza espaço em branco.** CRLF, NBSP, tabulação e os demais
 *     separadores Unicode viram `\n` ou espaço comum. ☠️ Isto NÃO é cosmético:
 *     `write()` quebra linha por `split(" ")`, que só conhece U+0020 — um NBSP
 *     (que todo "colar do Word" traz) fazia o parágrafo inteiro virar UMA linha
 *     que corria para fora do papel. Achado **G1**, medido: 270 caracteres com
 *     NBSP viravam uma linha de `x=56` a `x=1440`, com 65% fora da página.
 *  2. **Mapeia símbolos** que a fonte não tem para equivalente legível.
 *  3. **Recusa o que sobrar**, com erro nosso nomeando o caractere.
 *
 * ⛔ NÃO resolve nome de paciente em alfabeto não-latino — isso exigiria trocar
 * `StandardFonts.Helvetica` por fonte embutida, o que come o orçamento de 85 KB
 * da D57. Fica registrado como pendência.
 *
 * `campo` é o rótulo em pt-BR que vai na mensagem quando o passo 3 recusa. É
 * **obrigatório**, e essa obrigação é o mecanismo: quem escrever um caminho novo
 * de texto para PDF tem de dizer ao compilador de que campo ele veio, ou não
 * compila.
 */
export function prepararTextoParaPdf(texto: string, campo: string): string {
  const normalizado = texto
    // CRLF e CR isolado → LF. É o caso mais alcançável de todos: colar texto de
    // qualquer editor do Windows lançava `WinAnsi cannot encode (0x000d)`.
    .replace(/\r\n?/g, "\n")
    // Todo separador Unicode (NBSP, espaços tipográficos, tab) → espaço comum.
    .replace(/[^\S\n]/g, " ");

  let saida = "";
  for (const ch of normalizado) {
    if (ch === "\n") {
      saida += ch;
      continue;
    }
    const equivalente = EQUIVALENTES[ch];
    if (equivalente !== undefined) {
      saida += equivalente;
      continue;
    }
    const cod = ch.codePointAt(0)!;
    // WinAnsi cobre 0x20–0x7E e 0xA0–0xFF, mais a faixa 0x80–0x9F mapeada.
    const imprimivel =
      (cod >= 0x20 && cod <= 0x7e) || (cod >= 0xa0 && cod <= 0xff) || IMPRIMIVEL_ALTO.has(cod);
    if (!imprimivel) throw new TextoNaoImprimivelError(campo, ch);
    saida += ch;
  }
  return saida;
}

/**
 * Os rótulos em pt-BR de TODOS os campos de texto de uma entrada de gerador.
 *
 * ☠️ O `-?` e o filtro por `extends string` são o mecanismo, não estilo: o
 * compilador exige um rótulo para cada campo de texto da entrada, inclusive um
 * acrescentado amanhã. Sem isso a lista envelheceria em silêncio — que é
 * exatamente como o `clinicName` do recibo ficou de fora por três consertos.
 */
export type RotulosDeCampo<T> = {
  [K in keyof T as NonNullable<T[K]> extends string ? K : never]-?: string;
};

/**
 * ✅ O LUGAR ÚNICO ONDE SE DECIDE QUE UM TEXTO DE ENTRADA PODE IR PARA O PAPEL.
 *
 * Chamada como PRIMEIRA linha de cada gerador, sobre a entrada inteira. Depois
 * dela, todo campo de texto daquela entrada já está saneado — não importa por
 * qual caminho ele seja desenhado depois, nem se esse caminho ainda vai ser
 * escrito.
 *
 * ☠️ ELA EXISTE PORQUE EU JÁ CONSERTEI ESTA CLASSE QUATRO VEZES POR INSTÂNCIA.
 * F1, G1/R1, T1–T4 e, por último, o achado colateral do `evaluator` do sprint 3:
 * `renderReceiptPdf` era o TERCEIRO gerador e ficou de fora — `clinicName` com
 * zero-width estourava `WinAnsi cannot encode "" (0x200b)` cru, em inglês, no
 * mesmo dia em que os outros dois já devolviam o nosso erro em português. Toda
 * vez o conserto foi no `drawText` que o gate apontou, e toda vez sobrou irmão.
 *
 * ⚠️ Um `drawText` novo escrito em cima de `input.x` continua sendo possível —
 * mas agora ele desenha texto **já saneado**, porque a decisão aconteceu antes
 * dele existir. É a diferença entre depender de o próximo lembrar e não depender.
 *
 * ⛔ Só o nível de cima: `content` do prontuário é `Json` aninhado e continua
 * saneado onde é desenhado (`write` → `quebrarParaLargura`), com o rótulo
 * canônico do campo clínico ("Conduta / plano"), que é melhor mensagem do que
 * qualquer coisa que se pudesse derivar aqui de um caminho de chaves.
 */
export function prepararCamposDeTexto<T extends object>(
  entrada: T,
  rotulos: RotulosDeCampo<T>,
): T {
  const mapa = rotulos as Record<string, string | undefined>;
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(entrada)) {
    // O `?? chave` não é alcançável sob `tsc` (o tipo acima exige o rótulo) —
    // é o que impede uma mensagem com `undefined` se alguém chamar em JS.
    saida[chave] =
      typeof valor === "string" ? prepararTextoParaPdf(valor, mapa[chave] ?? chave) : valor;
  }
  return saida as T;
}

/** Os code points da faixa 0x80–0x9F que o WinAnsi de fato representa. */
const IMPRIMIVEL_ALTO = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160,
  0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);


/**
 * A ÚNICA função que decide como um texto vira linhas que cabem no papel.
 *
 * ☠️ ELA EXISTE PORQUE EU CONSERTEI A INSTÂNCIA TRÊS VEZES E A CLASSE NENHUMA.
 *
 * O F1 foi o corpo do documento invadindo o QR. Consertei o corpo. O G1/R1 foi
 * o mesmo corpo estourando no eixo X. Consertei o corpo de novo. Aí dois gates
 * mediram, cada um por seu lado, que o MESMO defeito seguia vivo em tudo que
 * desenha texto sem passar por ali:
 *
 *   T2 🔴  a linha do médico é `drawText` cru — acima de ~60 caracteres o CRM
 *          sai do papel, e foi este sprint que encurtou a folga ao acrescentar
 *          o `/UF`. O cadastro aceita 120 e não tem `.max()` no signup.
 *   T1 🔴  `renderProntuarioPdf` tem uma CÓPIA da versão antiga do `write` —
 *          sem quebra, sem saneamento — e é o PDF que a ICP assina e que a CFM
 *          manda guardar 20 anos, com campos sem `.max()` nenhum.
 *   T3 🟡  o cabeçalho de continuação, também cru.
 *   T4 🟡  o `clinicName`, fora do saneamento: um nome de clínica com CRLF
 *          impedia TODA emissão daquela clínica.
 *
 * ✅ Agora existe UM lugar onde a decisão mora. Quem desenha texto chama isto e
 * recebe linhas que cabem — ou o erro nosso, em português, se houver caractere
 * impossível. Acrescentar um `drawText` novo sem passar por aqui volta a ser
 * possível, mas passa a ser visivelmente errado.
 *
 * ⚠️ E ESTA FUNÇÃO SOZINHA NÃO FECHOU A CLASSE — o `evaluator` do sprint 3 achou
 * o terceiro gerador (`renderReceiptPdf`) inteiro fora dela. O que fecha é o par:
 * `prepararCamposDeTexto` sane a ENTRADA (todo campo, qualquer caminho de
 * desenho) e esta aqui sane o texto COMPOSTO na hora de quebrar.
 */
export function quebrarParaLargura(
  texto: string,
  font: PDFFont,
  size: number,
  larguraMax: number,
  /**
   * Rótulo do campo, para a mensagem de recusa. Em texto que já passou por
   * `prepararCamposDeTexto` este saneamento é no-op e o rótulo nunca aparece —
   * ele é a rede de baixo, para texto COMPOSTO na hora de desenhar.
   */
  campo: string,
): string[] {
  const limpo = prepararTextoParaPdf(texto, campo);
  const linhas: string[] = [];

  for (const paragrafo of limpo.split("\n")) {
    let atual = "";
    const empurrar = () => {
      if (atual) linhas.push(atual);
      atual = "";
    };

    for (const palavra of paragrafo.split(" ")) {
      const candidata = atual ? `${atual} ${palavra}` : palavra;
      if (atual && font.widthOfTextAtSize(candidata, size) > larguraMax) empurrar();
      atual = atual ? `${atual} ${palavra}` : palavra;

      /*
       * ⚠️ E a quebra DENTRO da palavra, que é o que o `empurrar()` sozinho não
       * resolve: um token contíguo mais largo que a coluna encontra `atual`
       * vazio, vira a linha inteira e sai do papel. O pdf-lib NÃO recorta no
       * MediaBox — quem recorta é a impressora.
       */
      while (font.widthOfTextAtSize(atual, size) > larguraMax) {
        let corte = 1;
        while (
          corte < atual.length &&
          font.widthOfTextAtSize(atual.slice(0, corte + 1), size) <= larguraMax
        ) {
          corte += 1;
        }
        linhas.push(atual.slice(0, corte));
        atual = atual.slice(corte);
      }
    }
    empurrar();
    // Parágrafo vazio vira linha vazia, para o espaçamento não colapsar.
    if (paragrafo === "") linhas.push("");
  }

  return linhas.length > 0 ? linhas : [""];
}

/** Largura para o texto que NÃO se quebra (a URL do rodapé) — ver `desenharTexto`. */
export const SEM_QUEBRA = Number.POSITIVE_INFINITY;

/**
 * Desenha texto numa página: sanear, quebrar e escrever, nesta ordem, sempre.
 *
 * ✅ É o par de `quebrarParaLargura` para quem NÃO pagina. Existe para que
 * "desenhar texto" seja uma chamada só — o `page.drawText` cru é o gesto que
 * pulava as duas primeiras etapas em todos os achados desta família (T1–T4 e o
 * recibo inteiro).
 *
 * Devolve o `y` da próxima linha livre, para o chamador continuar de onde parou.
 *
 * ⚠️ `larguraMax: SEM_QUEBRA` desliga a quebra e mantém o saneamento — é o caso
 * da URL de verificação, que partida ao meio deixa de ser digitável.
 */
export function desenharTexto(
  page: PDFPage,
  texto: string,
  opts: {
    campo: string;
    x: number;
    y: number;
    size: number;
    font: PDFFont;
    color: ReturnType<typeof rgb>;
    larguraMax: number;
    /** Distância entre linhas. Padrão: `size + 4`, o mesmo do corpo. */
    entrelinha?: number;
  },
): number {
  const entrelinha = opts.entrelinha ?? opts.size + 4;
  let y = opts.y;
  for (const linha of quebrarParaLargura(texto, opts.font, opts.size, opts.larguraMax, opts.campo)) {
    if (linha) {
      page.drawText(linha, {
        x: opts.x,
        y,
        size: opts.size,
        font: opts.font,
        color: opts.color,
      });
    }
    y -= entrelinha;
  }
  return y;
}

/* ══════════════════════════════════════════════════════════════════════════
 * O PÉ DA FOLHA
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * O topo da TINTA de uma linha cuja LINHA DE BASE está em `y`.
 *
 * `heightAtSize(size, { descender: false })` é a métrica que a PRÓPRIA fonte
 * declara para o glifo acima da base — não um número escolhido aqui. É a mesma
 * régua de `test/pdf-geometria-do-papel.test.ts`, de propósito: o layout tem de
 * compor pela métrica que a trava mede, não por uma folga que alguém chutou.
 */
export function topoDaTinta(y: number, font: PDFFont, size: number): number {
  return y + font.heightAtSize(size, { descender: false });
}

/**
 * A folga mínima entre dois blocos empilhados.
 *
 * ⚠️ Não é ar decorativo. `topoDaTinta` mede o glifo ACIMA da base, então o
 * DESCENDENTE do bloco de cima (a perna do "p", do "g") desce abaixo da linha
 * de base dele e fica fora daquela conta. Em Helvetica o descendente vale
 * ~0,21em — 2,3pt no maior corpo que qualquer pé de folha usa (11pt). 6pt cobre
 * o descendente e ainda deixa ar.
 *
 * ⛔ Não baixe sem medir `heightAtSize(size) - heightAtSize(size, {descender:false})`
 * no maior corpo do bloco de cima: abaixo do descendente a tinta se encosta, e
 * a régua de sobreposição não acusa (ela ignora descendente de propósito).
 */
export const FOLGA_ENTRE_BLOCOS = 6;

/**
 * ✅ ONDE A PRIMEIRA LINHA DE UM BLOCO TEM DE NASCER PARA QUE A ÚLTIMA NÃO
 * CRUZE O QUE ESTÁ EMBAIXO DELE.
 *
 * É a INVERSA de `desenharTexto`: aquela responde *"desenhei a partir daqui e
 * parei ali"*; esta responde *"onde eu começo para parar ali"*.
 *
 * ☠️ ELA EXISTE PORQUE O PÉ DA FOLHA ERA UM AMONTOADO DE CONSTANTES QUE NÃO SE
 * CONHECIAM. Medido nos TRÊS geradores, sem mutação nenhuma:
 *
 *   · `renderDocumentPdf` — o bloco de autoria pendia de `sigY` e crescia 12pt
 *     por linha SEM PISO, enquanto o aviso da CFM 2.381/2024 estava pregado em
 *     `y: 104`. Com 32 linhas de corpo e um nome de 45 caracteres já havia
 *     75,0×3,7pt de tinta sobre tinta; com o nome de 70 do próprio fixture,
 *     198,2×3,7pt; com 200 caracteres o bloco caía ABAIXO do aviso (y=98) e com
 *     300 alcançava a URL de verificação.
 *   · `renderReceiptPdf` — a MESMA forma, com o aviso de NFS-e pregado em
 *     `y: 64`: 212,9×5,7pt entre a identificação do emissor e o aviso. O
 *     comentário que estava ali afirmava *"há folga medida abaixo: `sigY` é
 *     200"* — e `sigY` era `Math.min(y, 200)`, que não tem piso: quem desce é o
 *     `y`, e o piso nunca existiu.
 *   · `renderProntuarioPdf` — autoria, hash e aviso legal em três ordenadas
 *     fixas (70, 58, 46), com a autoria em `drawText` CRU: um nome de 120
 *     caracteres (o teto do `UpdateMyNameSchema`) ia a `x=748,4` numa folha de
 *     595,28.
 *
 * ⚠️ E o que consertar cada colisão na mão NÃO resolve: a colisão não é entre
 * DOIS blocos, é entre um bloco que cresce e uma constante que não sabe disso.
 * Somar 20pt no `y: 104` guardaria o nome de 70 e perderia o de 120.
 */
export function ancorarAcimaDe(opts: {
  /** Onde o bloco GOSTARIA de nascer — ele nunca desce abaixo disto. */
  yPreferido: number;
  /** A ordenada que a última linha do bloco não pode cruzar. */
  piso: number;
  texto: string;
  font: PDFFont;
  size: number;
  larguraMax: number;
  /** Padrão: `size + 4`, o mesmo de `desenharTexto`. */
  entrelinha?: number;
  campo: string;
}): number {
  const entrelinha = opts.entrelinha ?? opts.size + 4;
  /*
   * ⚠️ A MESMA `quebrarParaLargura` que vai desenhar. Contar linha por uma
   * régua e desenhar por outra é como o pé da folha chegou até aqui — o número
   * de linhas TEM de vir de quem quebra, nunca de uma estimativa de largura.
   */
  const linhas = quebrarParaLargura(opts.texto, opts.font, opts.size, opts.larguraMax, opts.campo);
  return Math.max(opts.yPreferido, opts.piso + (linhas.length - 1) * entrelinha);
}

/** Corpo, entrelinha e recuo da identificação de quem assina. */
const TAMANHO_DA_IDENTIFICACAO = 10;
const ENTRELINHA_DA_IDENTIFICACAO = 12;
const RECUO_DA_IDENTIFICACAO = 14;
const ESPESSURA_DA_LINHA = 0.8;

/**
 * A geometria já resolvida de uma assinatura: onde vai a linha, onde começa a
 * identificação de quem assina e até onde a tinta do conjunto sobe.
 */
export interface BlocoDeAssinatura {
  /** Ordenada da LINHA de assinatura. */
  readonly linha: number;
  /** Ordenada da base da PRIMEIRA linha da identificação. */
  readonly identificacao: number;
  /** Topo da TINTA do conjunto — o piso de tudo que for desenhado acima. */
  readonly topo: number;
  /** O texto MEDIDO. É ele que `desenharAssinatura` desenha, e não outro. */
  readonly texto: string;
  readonly campo: string;
}

/**
 * Mede onde a assinatura cabe — a linha e, embaixo dela, quem assina.
 *
 * ✅ A PROPRIEDADE: o conjunto inteiro fica acima de `piso`, quantas linhas o
 * nome precisar. Quando não cabe na posição preferida, quem SOBE é o conjunto —
 * linha e identificação juntas —, nunca a identificação sozinha para dentro do
 * que está embaixo.
 *
 * ⚠️ Mede sem desenhar de propósito: o chamador precisa do `topo` ANTES de
 * escrever o corpo, para saber até onde o corpo pode descer. Chamar com
 * `yPreferido: 0` dá o MÍNIMO — a posição mais baixa que a assinatura pode
 * ocupar —, que é exatamente o piso do corpo.
 */
export function medirAssinatura(opts: {
  /** Onde a LINHA de assinatura gostaria de ficar (tipicamente, colada ao corpo). */
  yPreferido: number;
  /** O topo da tinta do que já ocupa o pé da folha. */
  piso: number;
  /** Nome e registro de quem assina, já composto. */
  identificacao: string;
  campo: string;
  /** A fonte da identificação — é bold nos três geradores. */
  fonte: PDFFont;
  /** A coluna da assinatura: a identificação cabe embaixo da linha, não além. */
  larguraDaColuna: number;
}): BlocoDeAssinatura {
  const identificacao = ancorarAcimaDe({
    yPreferido: opts.yPreferido - RECUO_DA_IDENTIFICACAO,
    piso: opts.piso,
    texto: opts.identificacao,
    font: opts.fonte,
    size: TAMANHO_DA_IDENTIFICACAO,
    larguraMax: opts.larguraDaColuna,
    entrelinha: ENTRELINHA_DA_IDENTIFICACAO,
    campo: opts.campo,
  });
  const linha = identificacao + RECUO_DA_IDENTIFICACAO;
  return {
    linha,
    identificacao,
    topo: linha + ESPESSURA_DA_LINHA,
    texto: opts.identificacao,
    campo: opts.campo,
  };
}

/**
 * Desenha o que `medirAssinatura` mediu — a linha e a identificação.
 *
 * ⚠️ O texto vem do BLOCO, não de um segundo parâmetro: medir uma string e
 * desenhar outra é o jeito mais silencioso de a conta e o papel divergirem.
 *
 * ⚠️ A largura útil é a da COLUNA da assinatura — metade da folha, porque a
 * linha vai de ¼ a ¾ —, então a identificação quebra bem antes que o corpo.
 * Achado T2 🔴: acima de ~60 caracteres de nome o CRM saía do papel (a 70,
 * perdia "56/SP"; a 80, perdia " CRM 123456/SP" inteiro), e o que sumia era a
 * IDENTIFICAÇÃO LEGAL DO PRESCRITOR, em silêncio — nome truncado parece nome.
 */
export function desenharAssinatura(
  page: PDFPage,
  bloco: BlocoDeAssinatura,
  opts: {
    /** Abscissa em que a linha de assinatura começa. */
    x: number;
    larguraDaColuna: number;
    fonte: PDFFont;
    color: ReturnType<typeof rgb>;
  },
): void {
  page.drawLine({
    start: { x: opts.x, y: bloco.linha },
    end: { x: opts.x + opts.larguraDaColuna, y: bloco.linha },
    thickness: ESPESSURA_DA_LINHA,
    color: opts.color,
  });
  desenharTexto(page, bloco.texto, {
    campo: bloco.campo,
    x: opts.x,
    y: bloco.identificacao,
    size: TAMANHO_DA_IDENTIFICACAO,
    font: opts.fonte,
    color: opts.color,
    larguraMax: opts.larguraDaColuna,
    entrelinha: ENTRELINHA_DA_IDENTIFICACAO,
  });
}

/**
 * ⚠️ Correção de erro BAIXA e módulo pequeno, de propósito.
 *
 * O PNG do QR é o ÚNICO ativo binário que entra no PDF — o gerador usa
 * `StandardFonts.Helvetica`, que não é embutida. Ou seja, é ele que decide se o
 * arquivo cabe nos 85 KB (D57: a franquia é 100 KB e o PDF VOLTA MAIOR, porque a
 * assinatura acrescenta bytes).
 *
 * ⛔ Se apertar, a ordem é: baixar a correção de erro, depois o `scale`. NUNCA
 * elevar o teto — o teto é da credencial, não nosso.
 */
const QR_OPCOES = { errorCorrectionLevel: "L", margin: 0, scale: 3 } as const;

/** Lado do QR desenhado na página, em pontos PDF (~2,3 cm). */
const QR_LADO = 64;

/**
 * ☠️ ESTE TEXTO AFIRMAVA, E A AFIRMAÇÃO ERA FALSA NA MAIORIA DOS CASOS — B432.
 *
 * Ele dizia *"Documento assinado digitalmente conforme ICP-Brasil (MP
 * 2.200-2/2001)."* — no passado, como fato consumado. Mas `drawVerificationFooter`
 * é chamado na EMISSÃO, e `issueDocument` nunca seta `signatureStatus`: **todo**
 * documento nasce `NAO_ASSINADO`. Ou seja, todo papel saía do prédio afirmando
 * uma assinatura que ainda não existia, e que na maioria dos casos nunca
 * existiria.
 *
 * 🔴 Seis gates passaram por cima porque a feature 3.2 da SPEC especifica a
 * frase como requisito PLANO: todos conferiram que o rodapé EXISTE, ninguém
 * perguntou se ele é VERDADEIRO. É a mesma família da D63 (o manifesto de
 * exportação afirmando "assinado" sobre assinatura de teste), com o agravante de
 * o artefato ser papel e circular fora da clínica.
 *
 * ⛔ E NÃO DÁ PARA CORRIGIR DEPOIS: o rodapé entra no PDF de ORIGEM, porque
 * assinado ele é imutável (invariante 6). O texto tem de ser verdadeiro no
 * instante da emissão, quando ainda não se sabe o destino do documento.
 *
 * ✅ A saída (D68): o papel para de AFIRMAR e passa a APONTAR. A referência
 * legal continua — ela é o que informa o leitor sobre o que dá validade —, mas
 * enunciada como CONDIÇÃO, não como fato. Quem diz o estado real é a rota de
 * verificação, que é viva e está sempre atual; o papel é um instantâneo e nunca
 * poderia sustentar essa afirmação sozinho.
 */
export const TEXTO_ICP =
  "A validade jurídica deste documento depende de assinatura digital ICP-Brasil (MP 2.200-2/2001). Confira a situação em:";

/** Onde o bloco ICP encosta no pé da folha. */
const PISO_DO_RODAPE_ICP = 28;
const TAMANHO_DO_RODAPE_ICP = 7.5;
const ENTRELINHA_DO_RODAPE_ICP = TAMANHO_DO_RODAPE_ICP + 3.5;

/**
 * As linhas do bloco ICP, na ordem em que são desenhadas (de cima para baixo).
 *
 * ⚠️ QUEBRA DE LINHA, e ela existe por um erro medido. A 1ª versão deste rodapé
 * encolhia a fonte quando o texto não cabia. Quando o `TEXTO_ICP` ficou mais
 * longo (B432), encolher não bastou: a linha passou a alcançar o QR em
 * `x=475,28`, e a trava geométrica de `verificacao-protocolo-e-pdf.test.ts`
 * reprovou na hora — "A validade jurídica deste documento depe…" em (56, 84).
 *
 * Encolher tipografia para caber é o instinto errado num rodapé que já está em
 * 7,5pt e precisa ser lido em papel. O certo é quebrar.
 *
 * ✅ Uma função só, usada por quem DESENHA e por quem MEDE (`topoDoRodapeIcp`).
 * Duas contagens de linha do mesmo bloco é como o pé da folha se desalinhou.
 */
function linhasDoRodapeIcp(font: PDFFont, protocolo: string, margin: number, larguraDaFolha: number): string[] {
  // O texto para à esquerda do QR: a largura disponível é o que sobra até ele.
  const larguraTexto = larguraDaFolha - margin - QR_LADO - margin - 12;
  return [
    ...quebrarParaLargura(
      TEXTO_ICP,
      font,
      TAMANHO_DO_RODAPE_ICP,
      larguraTexto,
      "aviso legal do rodapé",
    ),
    // A URL não se quebra: partida ao meio ela deixa de ser digitável.
    buildVerificationUrl(protocolo),
    `Protocolo: ${protocolo}`,
  ];
}

/**
 * ✅ O TOPO DA TINTA DO RODAPÉ ICP — o piso de tudo que for desenhado acima dele.
 *
 * É o mais alto entre o QR e o bloco de texto: os dois ocupam colunas
 * diferentes, mas quem se empilha em cima trata o rodapé como UMA faixa, que é
 * a leitura conservadora e a que não depende de nenhum dos dois ficar onde está.
 *
 * ☠️ ESTA FUNÇÃO É O QUE MATA A FAMÍLIA INTEIRA DO ACHADO n03 do gate
 * `testar-sistema:discriminacao`. O gate mudou UMA ordenada (o aviso da CFM de
 * `y: 104` para `y: 39`) e o gerador passou a imprimir a linha da CFM em cima da
 * URL de verificação — 228,9pt sobrepostos, com a suíte em `1074 passed`. Com o
 * aviso ancorado AQUI, aquela ordenada deixou de existir: não há mais o que
 * mutar. E o inverso também vale — `TEXTO_ICP` já cresceu uma vez neste sprint
 * (B432/D68) e `QR_LADO` tem instrução explícita de mudar se o orçamento
 * apertar; qualquer um dos dois passa a empurrar o que está acima, sozinho.
 */
export function topoDoRodapeIcp(
  font: PDFFont,
  protocolo: string,
  margin: number,
  larguraDaFolha: number,
): number {
  const linhas = linhasDoRodapeIcp(font, protocolo, margin, larguraDaFolha);
  const topoDoTexto = topoDaTinta(
    PISO_DO_RODAPE_ICP + (linhas.length - 1) * ENTRELINHA_DO_RODAPE_ICP,
    font,
    TAMANHO_DO_RODAPE_ICP,
  );
  return Math.max(PISO_DO_RODAPE_ICP + QR_LADO, topoDoTexto);
}

/**
 * Desenha, no rodapé da página, o bloco de conformidade ICP-Brasil: texto legal,
 * URL de verificação, protocolo por extenso e o QR apontando para a mesma URL.
 *
 * Chamado por `lib/pdf.ts` ao emitir RECEITA, ATESTADO e PEDIDO_EXAME. ⛔ Não
 * vale para o recibo de honorários (`renderReceiptPdf`), que é documento
 * financeiro e não se assina por ICP.
 */
export async function drawVerificationFooter(
  page: PDFPage,
  opts: {
    pdf: PDFDocument;
    font: PDFFont;
    protocolo: string;
    margin: number;
  },
): Promise<void> {
  const { pdf, font, protocolo, margin } = opts;
  const muted = rgb(0.36, 0.42, 0.39);
  const url = buildVerificationUrl(protocolo);

  const qrPng = await QRCode.toBuffer(url, { type: "png", ...QR_OPCOES });
  const qr = await pdf.embedPng(qrPng);
  const qrX = page.getWidth() - margin - QR_LADO;
  page.drawImage(qr, { x: qrX, y: PISO_DO_RODAPE_ICP, width: QR_LADO, height: QR_LADO });

  const linhas = linhasDoRodapeIcp(font, protocolo, margin, page.getWidth());

  /*
   * Desenha de BAIXO para CIMA, ancorado no piso do rodapé. Assim acrescentar
   * linha empurra o bloco para cima (em direção ao corpo, que tem piso próprio),
   * nunca para baixo em direção à borda da página.
   */
  let y = PISO_DO_RODAPE_ICP + (linhas.length - 1) * ENTRELINHA_DO_RODAPE_ICP;
  for (const linha of linhas) {
    /*
     * `SEM_QUEBRA`: a quebra deste bloco já aconteceu acima, com a régua do QR
     * (`larguraTexto`), e a URL não se quebra de propósito. O que se ganha aqui
     * é o SANEAMENTO — `NEXT_PUBLIC_APP_URL` é texto de configuração e entra na
     * URL impressa. A geometria fica idêntica: uma linha entra, uma linha sai.
     */
    y = desenharTexto(page, linha, {
      campo: "endereço de verificação",
      x: margin,
      y,
      size: TAMANHO_DO_RODAPE_ICP,
      font,
      color: muted,
      larguraMax: SEM_QUEBRA,
      entrelinha: ENTRELINHA_DO_RODAPE_ICP,
    });
  }
}
