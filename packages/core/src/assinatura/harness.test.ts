import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { CERTILLION_MAX_UPLOAD_BYTES } from "../adapters/certillion-signature";
import {
  CUSTO_DE_UMA_RODADA,
  avaliarPermissao,
  extrairCode,
  pdfDeTeste,
  relatorio,
  relatorioSemCertificado,
} from "./harness";

/**
 * O núcleo do harness de fumaça.
 *
 * ⚠️ Estes casos NÃO chamam a Certillion — nem podem. O que eles guardam é o
 * FUSÍVEL: as três portas que decidem se uma execução tem direito de gastar
 * assinatura real. Um fusível sem trava é decoração, e este em particular
 * protege dinheiro do produto e a capacidade de um médico assinar.
 */

const CREDENCIAL = {
  CERTILLION_CLIENT_ID: "cid",
  CERTILLION_CLIENT_SECRET: "csec",
};

describe("avaliarPermissao — o fusível", () => {
  it("🔴 sem --confirmo NÃO autoriza, e diz quanto custaria", () => {
    /*
     * A porta que impede o gasto por engano: autocompletar do shell, histórico,
     * um `pnpm -r run` que varra tudo. Rodar sem querer aqui não é um teste que
     * falha — é uma assinatura a menos para um médico real.
     */
    const r = avaliarPermissao([], CREDENCIAL);
    expect(r.pode).toBe(false);
    expect(!r.pode && r.motivo).toMatch(/gasta 1 assinatura ICP-Brasil REAL/i);
    expect(!r.pode && r.comoResolver).toMatch(/--confirmo/);
  });

  it("com --confirmo e credencial completa, autoriza", () => {
    const r = avaliarPermissao(["--confirmo"], CREDENCIAL);
    expect(r.pode).toBe(true);
    expect(r.pode && r.psc).toBe("VIDAAS");
    expect(r.pode && r.redirectUri).toContain("/api/assinatura/callback");
  });

  it("🔴 dentro do vitest NUNCA autoriza — nem com --confirmo e credencial", () => {
    /*
     * O veto duro. É a regra escrita no `contexto_do_fornecedor` da SPEC: suíte
     * automatizada não chama a API real. Sem esta porta, alguém importando este
     * módulo num teste e passando `--confirmo` por acidente queimaria cota a
     * cada `pnpm test`.
     */
    const r = avaliarPermissao(["--confirmo"], { ...CREDENCIAL, VITEST: "true" });
    expect(r.pode).toBe(false);
    expect(!r.pode && r.motivo).toMatch(/suíte automatizada/i);
  });

  it("NODE_ENV=test também veta", () => {
    const r = avaliarPermissao(["--confirmo"], { ...CREDENCIAL, NODE_ENV: "test" });
    expect(r.pode).toBe(false);
  });

  it("credencial pela METADE não autoriza, e nomeia o que falta", () => {
    /* Meia credencial daria erro do fornecedor DEPOIS de o médico já ter
       autenticado no celular — o pior momento para descobrir. */
    const soId = avaliarPermissao(["--confirmo"], { CERTILLION_CLIENT_ID: "cid" });
    expect(soId.pode).toBe(false);
    expect(!soId.pode && soId.motivo).toMatch(/CERTILLION_CLIENT_SECRET/);

    const soSecret = avaliarPermissao(["--confirmo"], { CERTILLION_CLIENT_SECRET: "s" });
    expect(!soSecret.pode && soSecret.motivo).toMatch(/CERTILLION_CLIENT_ID/);
  });

  it("a ordem das portas: o veto de suíte vence a falta de credencial", () => {
    /* Sem isto, uma suíte sem credencial receberia a mensagem "configure a
       credencial" — que é um convite a configurá-la e rodar de novo. */
    const r = avaliarPermissao([], { VITEST: "1" });
    expect(!r.pode && r.motivo).toMatch(/suíte automatizada/i);
  });

  it("--psc e --redirect são respeitados, e flag sem valor não engole a seguinte", () => {
    const r = avaliarPermissao(
      ["--confirmo", "--psc", "CERTILLION_SIGNER", "--redirect", "https://x.test/cb"],
      CREDENCIAL,
    );
    expect(r.pode && r.psc).toBe("CERTILLION_SIGNER");
    expect(r.pode && r.redirectUri).toBe("https://x.test/cb");

    /* `--psc --confirmo` não pode fazer o psc virar "--confirmo". */
    const solta = avaliarPermissao(["--psc", "--confirmo"], CREDENCIAL);
    expect(solta.pode && solta.psc).toBe("VIDAAS");
  });
});

describe("--ate-upload — o alcance de quem NÃO tem certificado", () => {
  it("🔴 dispensa --confirmo, porque não chega ao passo que cobra", () => {
    /*
     * ⚠️ A assimetria é deliberada. `--ate-upload` para antes do `/signature`,
     * então não há assinatura a gastar. Exigir confirmação para o que não custa
     * treina a pessoa a digitar `--confirmo` sem ler — e aí ela o digita no dia
     * em que custa.
     */
    const r = avaliarPermissao(["--ate-upload"], CREDENCIAL);
    expect(r.pode).toBe(true);
    expect(r.pode && r.alcance).toBe("ate-upload");
  });

  it("o alcance default continua sendo o COMPLETO, e ele exige --confirmo", () => {
    /* Sem este caso, `--ate-upload` poderia virar o default por engano — e aí
       ninguém nunca exercitaria o passo que importa. */
    const sem = avaliarPermissao([], CREDENCIAL);
    expect(sem.pode).toBe(false);
    const com = avaliarPermissao(["--confirmo"], CREDENCIAL);
    expect(com.pode && com.alcance).toBe("completo");
  });

  it("mas as outras duas portas continuam valendo", () => {
    /* Alcance menor não é passe livre: sem credencial não há o que autenticar,
       e suíte automatizada não fala com o fornecedor nem para listar PSC. */
    expect(avaliarPermissao(["--ate-upload"], {}).pode).toBe(false);
    expect(avaliarPermissao(["--ate-upload"], { ...CREDENCIAL, VITEST: "1" }).pode).toBe(false);
  });

  it("🔴 o relatório parcial DIZ o que continua sem prova", () => {
    /*
     * O risco desta modalidade é alguém ler "3 passos ✓" e concluir que a
     * integração está provada. O passo que assina é justamente o que nunca foi
     * exercitado — a mesma dívida que a D50 aponta na BRy.
     */
    const txt = relatorioSemCertificado({
      pscs: ["VIDAAS", "SAFEID"],
      documentHash: "LaMjHB1oJjHlMtAcC9d4Fg==",
      uploadMs: 900,
      bytesEnviados: 1200,
    });
    expect(txt).toMatch(/NENHUMA assinatura foi gasta/i);
    expect(txt).toMatch(/O QUE CONTINUA SEM PROVA/);
    expect(txt).toMatch(/oauth\/signature/);
    expect(txt).toMatch(/AC-1\.2\.1, AC-1\.2\.2 e AC-1\.2\.7 continuam ABERTOS/);
  });

  it("aponta PSC que a nossa lista de emergência não conhece — é a lacuna L4", () => {
    const txt = relatorioSemCertificado({
      pscs: ["VIDAAS", "PSC_NOVISSIMO"],
      documentHash: "h",
      uploadMs: 1,
      bytesEnviados: 1,
    });
    expect(txt).toMatch(/PSC_NOVISSIMO/);
    expect(txt).toMatch(/lacuna L4/);
  });

  it("e não inventa aviso quando a lista real bate com a conhecida", () => {
    const txt = relatorioSemCertificado({
      pscs: ["VIDAAS", "SAFEID"],
      documentHash: "h",
      uploadMs: 1,
      bytesEnviados: 1,
    });
    expect(txt).not.toMatch(/lacuna L4/);
  });
});

describe("extrairCode — o passo mais frágil do fluxo", () => {
  it("aceita a URL INTEIRA colada da barra de endereços", () => {
    /* É o caminho natural: a pessoa acabou de autenticar, o navegador está
       numa página de erro, e ela vai copiar a URL toda. */
    expect(
      extrairCode("http://localhost:3000/api/assinatura/callback?code=abc-123&state=smoke"),
    ).toBe("abc-123");
  });

  it("aceita o código cru", () => {
    expect(extrairCode("a9ef7f76-1118-4731-95b5-4ead66ec9457")).toBe(
      "a9ef7f76-1118-4731-95b5-4ead66ec9457",
    );
  });

  it("ignora espaço em volta", () => {
    expect(extrairCode("  \n  abc-12345  \n ")).toBe("abc-12345");
  });

  it("🔴 URL SEM `code` devolve null — não inventa", () => {
    /*
     * Acontece de verdade quando o médico cancela no PSC. Devolver algo aqui
     * mandaria um `code` inválido ao `/token`, e a mensagem de erro do
     * fornecedor não diria que a causa foi o cancelamento.
     */
    expect(extrairCode("http://localhost:3000/api/assinatura/callback?erro=1")).toBeNull();
    expect(extrairCode("")).toBeNull();
    expect(extrairCode("   ")).toBeNull();
  });

  it("texto curto ou com espaço no meio não vira code", () => {
    expect(extrairCode("nao")).toBeNull();
    expect(extrairCode("abc 123 def")).toBeNull();
  });
});

describe("pdfDeTeste", () => {
  it("cabe MUITO abaixo do limite rígido de 100 KB", async () => {
    /* O limite é do fornecedor e é rígido: acima dele o upload é recusado. E o
       excedente de transferência acima da franquia vira assinatura cobrada. */
    const pdf = await pdfDeTeste("2026-08-24T00:00:00.000Z");
    expect(pdf.byteLength).toBeLessThan(CERTILLION_MAX_UPLOAD_BYTES / 10);
  });

  it("é um PDF válido e carrega", async () => {
    const pdf = await pdfDeTeste("2026-08-24T00:00:00.000Z");
    await expect(PDFDocument.load(pdf)).resolves.toBeTruthy();
  });

  it("não carrega conteúdo clínico — é documento de teste e diz isso", async () => {
    /*
     * O PDF vai para um TERCEIRO e fica retido 24–48 h lá. Que ele não tenha
     * nada de paciente é premissa, não detalhe: é o que separa este harness da
     * Q3 (base legal do dado de saúde indo ao operador).
     */
    const pdf = await pdfDeTeste("carimbo");
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
  });
});

describe("relatorio", () => {
  const medida = {
    assinaturaMs: 4200,
    uploadMs: 800,
    downloadMs: 600,
    bytesEnviados: 1200,
    bytesRecebidos: 5600,
    transactionId: "147169519",
  };

  it("🔴 com UMA rodada, diz que uma amostra NÃO é um p95", () => {
    /*
     * ☠️ É a lição com lastro de quatro IDs no AGENTS.md: comentário que afirma
     * uma medição é tratado como PROVA pela sessão seguinte. Um relatório que
     * imprimisse "p95: 4,2 s" sobre n=1 seria esse erro, impresso e assinado.
     */
    const txt = relatorio(medida, 1);
    expect(txt).toMatch(/UMA amostra NÃO é um p95/i);
    expect(txt).toMatch(/n=1/);
  });

  it("com mais de uma, informa o tamanho da amostra em vez do aviso", () => {
    const txt = relatorio(medida, 5);
    expect(txt).toMatch(/amostra: 5 rodada/);
    expect(txt).not.toMatch(/UMA amostra NÃO é um p95/i);
  });

  it("aponta o número que vai para o AC-1.2.7, e não outro", () => {
    const txt = relatorio(medida, 1);
    /* O tempo da ASSINATURA, não o do upload nem o do download. Confundir os
       três faria o sprint 4 esperar pelo número errado. */
    expect(txt).toMatch(/ASSINATURA: 4\.2 s\s+← é este o número do AC-1\.2\.7/);
  });

  it("declara o custo e cobra o passo humano do AC-1.2.2", () => {
    const txt = relatorio(medida, 1);
    expect(txt).toContain(`assinaturas gastas nesta execução : ${CUSTO_DE_UMA_RODADA}`);
    expect(txt).toMatch(/validar\.iti\.gov\.br/);
    expect(txt).toMatch(/print/);
    // E o transaction_id, que é o que salva de pagar duas vezes.
    expect(txt).toContain("147169519");
  });
});
