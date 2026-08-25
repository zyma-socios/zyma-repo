/**
 * HARNESS DE FUMAÇA DA ASSINATURA ICP-BRASIL — o que fecha os três criteria
 * que nenhum teste fecha (`AC-1.2.1`, `AC-1.2.2`, `AC-1.2.7` do sprint 1 da
 * `SPEC-ICP-CERTILLION`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 ISTO GASTA DINHEIRO DE VERDADE
 *
 * Cada execução completa consome **1 assinatura ICP-Brasil real** do balde
 * ÚNICO de 200/mês — o mesmo que a produção vai dividir (D57, gap G3). **Não
 * existe sandbox na Certillion**: toda assinatura, inclusive a de teste, tem
 * validade jurídica e é cobrada. Por isso nada roda sem `--confirmo`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTA CASCA NÃO DECIDE NADA — é regra da `P8`.
 *
 * `scripts/` está fora do `include` do tsconfig (`**\/*.ts` não casa `.mts`),
 * então este arquivo NÃO passa por `check-types` nem por suíte. Toda decisão
 * mora em `../src/assinatura/harness.ts`, que é typechecked e tem testes; aqui
 * só se lê `argv`, chama, e imprime.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ELE EXISTE EM VEZ DE USAR O APP
 *
 * O fluxo do app atravessa DUAS requisições HTTP (a action gera o PKCE; o
 * callback volta noutra requisição), e em serverless não há memória entre elas
 * — por isso a feature 2.1 cria a coluna `codeVerifier`. Um script não tem esse
 * problema: o verifier fica numa variável e nunca sai da memória. É por isso
 * que estes criteria **não dependem da 2.1**.
 *
 * USO:
 *   export CERTILLION_CLIENT_ID=...      # do e-mail de 20/08. NUNCA no repo.
 *   export CERTILLION_CLIENT_SECRET=...
 *   pnpm --filter @repo/core certillion:smoke -- --confirmo
 *
 *   opcionais:  --psc VIDAAS      (default VIDAAS; CERTILLION_SIGNER usa cloud-ws)
 *               --redirect <url>  (qualquer URL; só precisa ser a mesma nas 2 pontas)
 *               --saida <arquivo> (onde gravar o PDF assinado)
 */
import { createInterface } from "node:readline/promises";
import { stdin, stdout, argv, env, exit } from "node:process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CertillionSignatureAdapter, generatePKCE } from "../src/adapters/certillion-signature";
import {
  avaliarPermissao,
  extrairCode,
  pdfDeTeste,
  relatorio,
  relatorioSemCertificado,
  type MedidaDaRodada,
} from "../src/assinatura/harness";

const permissao = avaliarPermissao(argv.slice(2), env);
if (!permissao.pode) {
  console.error("\n⛔ " + permissao.motivo);
  console.error("   " + permissao.comoResolver + "\n");
  exit(2);
}

const { psc, redirectUri, alcance } = permissao;
const carimbo = new Date().toISOString();
const saida = resolve(
  flag("--saida") ?? `certillion-assinado-${carimbo.replace(/[:.]/g, "-")}.pdf`,
);

function flag(nome: string): string | undefined {
  const i = argv.indexOf(nome);
  const v = argv[i + 1];
  return i !== -1 && v && !v.startsWith("--") ? v : undefined;
}

const adapter = new CertillionSignatureAdapter({
  clientId: env.CERTILLION_CLIENT_ID!,
  clientSecret: env.CERTILLION_CLIENT_SECRET!,
  env: env.CERTILLION_ENV === "production" ? "production" : "test",
  baseUrl: env.CERTILLION_BASE_URL,
  signerBaseUrl: env.CERTILLION_SIGNER_BASE_URL,
});

const rl = createInterface({ input: stdin, output: stdout });

try {
  /* ── alcance `--ate-upload` · tudo que o token DO SISTEMA alcança ────── */
  if (alcance === "ate-upload") {
    console.log("\n   modo --ate-upload: nenhuma assinatura será gasta.\n");
    const pscs = await adapter.listarPscs();
    const pdf = await pdfDeTeste(carimbo);
    const t = Date.now();
    const { documentHash } = await adapter.uploadDocument({ pdf, alias: "teste" });
    console.log(
      relatorioSemCertificado({
        pscs,
        documentHash,
        uploadMs: Date.now() - t,
        bytesEnviados: pdf.byteLength,
      }),
    );
    rl.close();
    exit(0);
  }

  /* ── passo 1 e 2 · o par PKCE e a URL que o médico abre ──────────────── */
  const { codeVerifier, codeChallenge } = generatePKCE();
  const { url } = await adapter.createAuthLink({
    pscName: psc,
    redirectUri,
    state: "smoke",
    codeChallenge,
    /* 1 h basta: o script assina uma vez e termina. Pedir 12 h aqui seria
       deixar uma sessão de assinatura viva à toa. */
    lifetimeSec: 3600,
  });

  console.log("\n1) Abra esta URL no navegador e autentique com o certificado:\n");
  console.log("   " + url + "\n");
  console.log("2) Você será redirecionado para " + redirectUri);
  console.log("   ⚠️ A página provavelmente vai dar ERRO — é esperado: o app");
  console.log("      recusa `certillion` até a feature 2.1. O que importa é o");
  console.log("      `?code=` na barra de endereços.\n");

  const colado = await rl.question("3) Cole aqui a URL inteira (ou só o code): ");
  const code = extrairCode(colado);
  if (!code) {
    console.error(
      "\n⛔ Não achei um `code` no que você colou. Se a URL não tem `?code=`," +
        "\n   o fluxo foi abortado no PSC — recomece.\n" +
        "   ✅ Nada foi gasto: a cobrança é no passo /signature, que nem chegou a rodar.\n",
    );
    exit(3);
  }

  /* ── passo 3 · troca o code pelo token DE ASSINATURA ─────────────────── */
  console.log("\n   trocando o code pelo token de assinatura…");
  const { credential } = await adapter.completeAuth({
    code,
    codeVerifier,
    pscName: psc,
    redirectUri,
  });
  const janelaMin = Math.round((credential.expiresAt.getTime() - Date.now()) / 60000);
  console.log(
    `   ✓ autorizado${credential.cpf ? ` · CPF ${mascara(credential.cpf)}` : ""}` +
      ` · o PSC concedeu ${janelaMin} min`,
  );

  /* ── passo 4 · upload ────────────────────────────────────────────────── */
  const pdf = await pdfDeTeste(carimbo);
  const t0 = Date.now();
  const { documentHash } = await adapter.uploadDocument({ pdf, alias: "teste" });
  const uploadMs = Date.now() - t0;
  console.log(`   ✓ upload (${pdf.byteLength} bytes)`);

  /* ── passo 5 · A ASSINATURA. É AQUI QUE COBRA ────────────────────────── */
  console.log("\n   ⏳ pedindo a assinatura — CONFIRME no aplicativo do seu");
  console.log("      certificado (PIN ou push). O relógio começa agora.\n");
  const t1 = Date.now();
  const { transactionId } = await adapter.requestSignature({
    credential,
    documentHash,
    profile: "AD_RB",
    alias: "teste",
  });
  const assinaturaMs = Date.now() - t1;
  /* Imprime o id ANTES do download: se o passo 6 falhar, é ele que permite
     baixar depois sem re-assinar (e sem pagar de novo). */
  console.log(`   ✓ ASSINADO · transaction_id ${transactionId} · ${(assinaturaMs / 1000).toFixed(1)} s`);

  /* ── passo 6 · download ──────────────────────────────────────────────── */
  const t2 = Date.now();
  const { signedPdf } = await adapter.downloadDocument({ transactionId });
  const downloadMs = Date.now() - t2;
  writeFileSync(saida, signedPdf);
  console.log(`   ✓ PDF assinado gravado em ${saida}`);

  const medida: MedidaDaRodada = {
    assinaturaMs,
    uploadMs,
    downloadMs,
    bytesEnviados: pdf.byteLength,
    bytesRecebidos: signedPdf.byteLength,
    transactionId,
  };
  console.log(relatorio(medida, 1));
} catch (erro) {
  console.error("\n⛔ A rodada falhou:", erro instanceof Error ? erro.message : erro);
  /*
   * ⚠️ O aviso é DIFERENTE por alcance, e isso não é capricho: em
   * `--ate-upload` o fluxo nunca chega ao `/signature`, então falar em
   * "já foi cobrada" assustaria à toa — e assustar à toa é o caminho mais
   * curto para o aviso deixar de ser lido no dia em que ele é verdade.
   */
  if (alcance === "ate-upload") {
    console.error(
      "\n   ✅ NADA foi cobrado: este alcance para antes do /signature, que é" +
        "\n   onde a cobrança acontece. Pode rodar de novo à vontade.\n",
    );
  } else {
    console.error(
      "\n   ⚠️ Se a falha foi no DOWNLOAD, a assinatura JÁ FOI COBRADA — o" +
        "\n   `transaction_id` está impresso acima. Baixe com ele; NÃO recomece" +
        "\n   o fluxo, ou você paga duas vezes.\n",
    );
  }
  exit(1);
} finally {
  rl.close();
}

/** CPF só para conferência visual — nunca inteiro no terminal. */
function mascara(cpf: string): string {
  return cpf.length >= 4 ? `***${cpf.slice(-4)}` : "***";
}
