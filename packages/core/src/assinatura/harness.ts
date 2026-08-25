import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { KNOWN_PSC_PROVIDERS } from "@repo/contracts";
import { CERTILLION_MAX_UPLOAD_BYTES } from "../adapters/certillion-signature";

/**
 * O NÚCLEO DO HARNESS DE FUMAÇA DA ASSINATURA ICP.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO ESTÁ EM `src/` E NÃO DENTRO DO `.mts`
 *
 * `scripts/` está FORA do `include` do tsconfig — que é `**\/*.ts` e **não casa
 * `.mts`** —, então tudo que mora lá fica fora do typecheck E das suítes.
 * *"check-types verde e testes passando"* não diz nada sobre a casca. A lição
 * é da `P8`: a primeira versão do fusível de host nasceu copiada verbatim em
 * três `.mts`, e a regressão apareceu justamente na fiação que ninguém media.
 *
 * Então **toda decisão mora aqui** — o que autoriza gastar, como extrair o
 * `code`, o que o relatório afirma — e o `.mts` só lê `argv`, chama isto e
 * imprime.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O QUE ESTE HARNESS FAZ QUE NENHUM TESTE FAZ
 *
 * Ele é a ÚNICA forma de fechar `AC-1.2.1`, `AC-1.2.2` e `AC-1.2.7`, porque os
 * três exigem o fornecedor de verdade. A suíte usa `fetch` injetado de
 * propósito — e dublê confirma a forma que NÓS escrevemos, nunca a que a
 * Certillion entrega.
 *
 * ⛔ E ele CUSTA: cada execução completa gasta **1 assinatura ICP-Brasil real**
 * do balde único de 200/mês, que a produção vai dividir (D57, gap G3). Não
 * existe sandbox. É por isso que nada aqui roda sem confirmação explícita.
 */

/** Quantas assinaturas uma execução completa consome. Uma. */
export const CUSTO_DE_UMA_RODADA = 1;

export interface AmbienteDoHarness {
  CERTILLION_CLIENT_ID?: string;
  CERTILLION_CLIENT_SECRET?: string;
  CERTILLION_ENV?: string;
  CERTILLION_BASE_URL?: string;
  CERTILLION_SIGNER_BASE_URL?: string;
}

/**
 * Até onde esta execução vai.
 *
 * 🔴 A distinção existe porque **metade do fluxo não precisa de certificado
 * nenhum**, e essa metade é exatamente onde mora o risco de integração.
 *
 * - `ate-upload` — `client_token`, `psc-info` e `document` (upload). Os três
 *   aceitam o token DO SISTEMA. Provam que a nossa credencial autentica, qual
 *   é a lista REAL de PSCs, e que o **multipart** está certo — que a própria
 *   SPEC chama de *"a divergência mais provável"*. **Não gasta assinatura.**
 * - `completo` — segue para `/signature` e `/document/{id}`. Exige o token do
 *   USUÁRIO, que só existe se alguém autenticar com um certificado ICP real.
 *   **Gasta 1 assinatura.**
 */
export type Alcance = "ate-upload" | "completo";

export type Permissao =
  | { pode: true; psc: string; redirectUri: string; alcance: Alcance }
  | { pode: false; motivo: string; comoResolver: string };

/**
 * Decide se esta execução pode gastar assinatura — e é aqui que mora o
 * fusível.
 *
 * ⚠️ Três portas, e as três são deliberadas:
 *
 * 1. **`--confirmo` explícito.** Sem ele o script explica e sai. Um harness
 *    que dispara ao ser rodado por engano (autocompletar, histórico do shell,
 *    CI) gasta dinheiro de verdade e deixa um médico sem assinar.
 * 2. **Credencial completa.** Meia credencial daria erro do fornecedor depois
 *    de já ter aberto o navegador do médico.
 * 3. **Nunca em suíte automatizada.** `VITEST`/`NODE_ENV=test` presentes = veto
 *    duro. É a regra do `contexto_do_fornecedor`: *"não deixar suíte
 *    automatizada chamar a API real"*.
 */
export function avaliarPermissao(
  argv: readonly string[],
  env: AmbienteDoHarness & { VITEST?: string; NODE_ENV?: string },
): Permissao {
  if (env.VITEST || env.NODE_ENV === "test") {
    return {
      pode: false,
      motivo: "Suíte automatizada não chama a API real — nunca.",
      comoResolver:
        "Se você é uma suíte, pare. Se não é, rode fora do vitest e sem NODE_ENV=test.",
    };
  }
  if (!env.CERTILLION_CLIENT_ID || !env.CERTILLION_CLIENT_SECRET) {
    const faltando = [
      !env.CERTILLION_CLIENT_ID && "CERTILLION_CLIENT_ID",
      !env.CERTILLION_CLIENT_SECRET && "CERTILLION_CLIENT_SECRET",
    ].filter(Boolean);
    return {
      pode: false,
      motivo: `Credencial incompleta: falta ${faltando.join(" e ")}.`,
      comoResolver:
        "As credenciais chegaram por e-mail em 20/08/2026 (Rodrigo Sodré, rodrigo@esec.com.br). " +
        "⛔ NUNCA no repositório: exporte no shell da sessão, ou ponha num .env local que o git ignora.",
    };
  }
  const alcance: Alcance = argv.includes("--ate-upload") ? "ate-upload" : "completo";
  /*
   * ⚠️ O `--confirmo` só é exigido no alcance COMPLETO, e a assimetria é o
   * ponto: `--ate-upload` não chega ao `/signature`, então não há assinatura a
   * gastar. Exigir confirmação para o que não custa treina a pessoa a digitar
   * `--confirmo` sem ler — e aí ela o digita no dia em que custa.
   */
  if (alcance === "completo" && !argv.includes("--confirmo")) {
    return {
      pode: false,
      motivo:
        `Esta execução gasta ${CUSTO_DE_UMA_RODADA} assinatura ICP-Brasil REAL, ` +
        "do balde de 200/mês que a produção vai dividir. Não existe sandbox.",
      comoResolver:
        "Rode com --confirmo se é isso mesmo. ⚠️ Ela também exige que ALGUÉM tenha " +
        "certificado ICP para autenticar no PSC. Sem certificado, use --ate-upload: " +
        "exercita a credencial, a lista real de PSCs e o multipart, sem gastar nada.",
    };
  }
  const psc = valorDaFlag(argv, "--psc") ?? "VIDAAS";
  const redirectUri =
    valorDaFlag(argv, "--redirect") ?? "http://localhost:3000/api/assinatura/callback";
  return { pode: true, psc, redirectUri, alcance };
}

function valorDaFlag(argv: readonly string[], flag: string): string | undefined {
  const i = argv.indexOf(flag);
  if (i === -1) return undefined;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
}

/**
 * Extrai o `code` do que a pessoa colar.
 *
 * ⚠️ Ela vai colar a URL INTEIRA da barra de endereços — é o caminho natural,
 * e o callback provavelmente vai mostrar uma página de erro (o app recusa
 * `certillion` até a feature 2.1), o que não impede o `code` de estar lá.
 * Aceitar só o código cru transformaria o passo mais frágil do fluxo num
 * exercício de recortar string, logo depois de o médico ter autenticado.
 */
export function extrairCode(entrada: string): string | null {
  const texto = entrada.trim();
  if (!texto) return null;
  try {
    const url = new URL(texto);
    const code = url.searchParams.get("code");
    if (code) return code;
    /* Colou uma URL sem `code`: provavelmente o fluxo foi abortado no PSC. */
    return null;
  } catch {
    /* Não era URL — trata como o código cru, se tiver cara de um. */
    return /^[A-Za-z0-9._~-]{8,}$/.test(texto) ? texto : null;
  }
}

/**
 * O PDF de teste: mínimo, e o MESMO em toda rodada.
 *
 * ⚠️ Reaproveitar o mesmo documento é regra do `contexto_do_fornecedor`, e o
 * motivo é o orçamento: 100 KB é limite RÍGIDO de upload, e o excedente de
 * transferência acima da franquia vira assinatura cobrada. Um PDF de duas
 * linhas custa o mínimo possível.
 *
 * Ele leva a data na página de propósito — para que o PDF que você abrir no
 * validador externo diga a qual rodada pertence, sem depender do nome do
 * arquivo.
 */
export async function pdfDeTeste(carimbo: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const pagina = doc.addPage([595, 842]);
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  pagina.drawText("Zyma — documento de teste de assinatura ICP-Brasil", {
    x: 56,
    y: 760,
    size: 14,
    font: negrito,
    color: rgb(0.1, 0.1, 0.1),
  });
  pagina.drawText(
    "Sem conteudo clinico. Existe para exercitar a API de assinatura.",
    { x: 56, y: 730, size: 10, font: fonte, color: rgb(0.3, 0.3, 0.3) },
  );
  pagina.drawText(carimbo, {
    x: 56,
    y: 706,
    size: 10,
    font: fonte,
    color: rgb(0.3, 0.3, 0.3),
  });
  const bytes = await doc.save();
  if (bytes.byteLength > CERTILLION_MAX_UPLOAD_BYTES) {
    /* Não deve acontecer com duas linhas de texto — mas se acontecer, é aqui
       que se descobre, e não no upload recusado depois da autenticação. */
    throw new Error(
      `O PDF de teste ficou com ${bytes.byteLength} bytes, acima do limite rígido de ${CERTILLION_MAX_UPLOAD_BYTES}.`,
    );
  }
  return bytes;
}

export interface MedidaDaRodada {
  /** Do envio do `/signature` até a resposta. É o número do `AC-1.2.7`. */
  assinaturaMs: number;
  uploadMs: number;
  downloadMs: number;
  bytesEnviados: number;
  bytesRecebidos: number;
  transactionId: string;
}

/**
 * O texto que o script imprime no fim.
 *
 * ☠️ Ele diz explicitamente o que foi MEDIDO e o que NÃO foi — porque o
 * `AC-1.2.7` pede um p95, e **uma rodada não é um p95**. O `AGENTS.md` registra
 * com lastro de quatro IDs que comentário afirmando medição é tratado como
 * prova pela sessão seguinte; um relatório que dissesse "p95: 4,2 s" sobre uma
 * amostra de tamanho 1 seria exatamente esse erro, impresso.
 */
export interface MedidaSemCertificado {
  pscs: readonly string[];
  documentHash: string;
  uploadMs: number;
  bytesEnviados: number;
}

/**
 * O relatório do alcance `--ate-upload`.
 *
 * ☠️ Ele diz, com todas as letras, **o que continua sem prova** — porque o
 * risco desta modalidade é alguém ler "3 passos ✓" e concluir que a integração
 * está provada. Não está: o passo que assina é o que nunca foi exercitado, e é
 * ele que a D50 aponta como a dívida da BRy (*"228 linhas nunca exercitadas
 * contra API real"*).
 */
export function relatorioSemCertificado(m: MedidaSemCertificado): string {
  const desconhecidos = m.pscs.filter((p) => !KNOWN_PSC_PROVIDERS.includes(p as never));
  const linhas = [
    "",
    "─────────────────────────────────────────────────────────────",
    "  PARCIAL — até o upload. NENHUMA assinatura foi gasta.",
    "─────────────────────────────────────────────────────────────",
    "  ✓ a nossa credencial autentica no fornecedor (client_token)",
    `  ✓ lista REAL de PSCs (${m.pscs.length}): ${m.pscs.join(", ")}`,
  ];
  if (desconhecidos.length) {
    linhas.push(
      `    ⚠️ ${desconhecidos.length} fora da nossa lista de emergência: ${desconhecidos.join(", ")}`,
      "       (é a lacuna L4 se provando: enum fechado envelheceria sozinho)",
    );
  }
  linhas.push(
    `  ✓ upload multipart aceito · document_hash ${m.documentHash}`,
    `    ${m.bytesEnviados} bytes em ${(m.uploadMs / 1000).toFixed(1)} s`,
    "",
    "  ⛔ O QUE CONTINUA SEM PROVA — e é o que mais importa:",
    "     · /oauth/token   (exige certificado de uma PESSOA)",
    "     · /oauth/signature   ← o passo que assina, e que COBRA",
    "     · /oauth/document/{id}   (download do assinado)",
    "",
    "     Os criteria AC-1.2.1, AC-1.2.2 e AC-1.2.7 continuam ABERTOS.",
    "     Fechar exige alguém com certificado ICP-Brasil real autenticando",
    "     no PSC — não há atalho, e o fornecedor não tem sandbox.",
    "─────────────────────────────────────────────────────────────",
    "",
  );
  return linhas.join("\n");
}

export function relatorio(m: MedidaDaRodada, rodadas: number): string {
  const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const linhas = [
    "",
    "─────────────────────────────────────────────────────────────",
    "  RODADA CONCLUÍDA — e ela CUSTOU",
    "─────────────────────────────────────────────────────────────",
    `  assinaturas gastas nesta execução : ${CUSTO_DE_UMA_RODADA}`,
    `  transaction_id                    : ${m.transactionId}`,
    "",
    `  upload    : ${s(m.uploadMs)}  (${m.bytesEnviados} bytes)`,
    `  ASSINATURA: ${s(m.assinaturaMs)}  ← é este o número do AC-1.2.7`,
    `  download  : ${s(m.downloadMs)}  (${m.bytesRecebidos} bytes)`,
    "",
  ];
  if (rodadas < 2) {
    linhas.push(
      "  ⚠️ UMA amostra NÃO é um p95. O AC-1.2.7 pede o p95 observado, e com",
      "     n=1 o honesto é gravar este número dizendo que é n=1, com a data.",
      "     Se quiser uma amostra melhor, rode de novo — mas cada rodada gasta",
      "     mais uma assinatura do balde de 200/mês.",
    );
  } else {
    linhas.push(`  amostra: ${rodadas} rodada(s) nesta sessão.`);
  }
  linhas.push(
    "",
    "  PRÓXIMO PASSO, e nenhum script faz por você (AC-1.2.2):",
    "  abra o PDF salvo em validar.iti.gov.br (ou no Adobe Reader), confirme",
    "  que a assinatura aparece como ICP-Brasil VÁLIDA, e anexe o print ao",
    "  relatório do gate. O evaluator COBRA essa evidência.",
    "─────────────────────────────────────────────────────────────",
    "",
  );
  return linhas.join("\n");
}
