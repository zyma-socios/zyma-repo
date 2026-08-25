import { createHash, randomBytes } from "node:crypto";
import {
  LOCAL_CERTIFICATE_PSC,
  SignatureCredentialSchema,
  type SignatureCredential,
} from "@repo/contracts";
import type {
  CompleteAuthRequest,
  CreateAuthLinkRequest,
  DownloadDocumentRequest,
  DownloadDocumentResult,
  RequestSignatureRequest,
  RequestSignatureResult,
  SignaturePort,
  UploadDocumentRequest,
  UploadDocumentResult,
} from "../ports/signature";
import {
  SignatureAuthExpiredError,
  SignatureCertificateInvalidError,
  SignatureDocumentRejectedError,
  SignatureError,
  SignatureNoCreditsError,
  SignatureRejectedError,
  SignatureTimeoutError,
} from "../errors";

/**
 * CertillionSignatureAdapter — assinatura ICP-Brasil via API Certillion
 * (e-Sec). Seis passos, cada um em seu método:
 *
 *  1. POST /oauth/client_token  — token DO SISTEMA, cacheado em memória
 *  2. GET  /oauth/authorize     — o médico autoriza no PSC (OAuth2 + PKCE)
 *  3. POST /oauth/token         — troca o code pelo token DE ASSINATURA
 *  4. POST /oauth/document      — upload, devolve document_hash
 *  5. POST /oauth/signature     — assina, devolve transaction_id  ← É AQUI QUE COBRA
 *  6. GET  /oauth/document/{id} — baixa o PDF assinado
 *
 * 🔴 Os passos 4, 5 e 6 são métodos independentes e públicos (regra R2).
 * Encadeá-los num único `assinar()` é a causa nº 1 de cobrança dobrada:
 * falhou o download, a retentativa refaz a assinatura já paga.
 *
 * A fonte da verdade dos payloads é `docs/certillion/certillion-openapi.yaml`.
 * Divergência prática entre o código e o YAML é para o relatório do gate,
 * nunca para "chute".
 */

/** Servidor padrão — todos os PSCs em nuvem. */
export const CERTILLION_DEFAULT_BASE_URL =
  "https://cloud.certillion.com/css/restful/application";

/**
 * Servidor do Assinador — EXCLUSIVO para `psc=CERTILLION_SIGNER` (certificado
 * A1/A3 na máquina do médico). Servidor trocado devolve 404 (regra R16).
 */
export const CERTILLION_SIGNER_BASE_URL =
  "https://cloud-ws.certillion.com/css/restful/application";

/**
 * Quanto tempo esperar por uma assinatura que depende de PIN/push no celular
 * do médico.
 *
 * ⚠️ NÃO MEDIDO AINDA — este valor é um teto de segurança, não uma medição.
 * O AC-1.2.7 exige que ele seja substituído pelo p95 observado numa
 * assinatura real, com a data no comentário; enquanto isto estiver escrito
 * aqui, o número é provisório e o sprint 1 NÃO fecha. O sprint 4 consome
 * esta constante, então trocá-la depois muda o comportamento de lá.
 *
 * Contexto para quem for medir: o `status.code` 110 (TRANSACTION_IN_PROGRESS)
 * indica processamento assíncrono e também entra nesta conta.
 */
export const SIGNATURE_TIMEOUT_MS = 120_000;

/** Margem de renovação do token de sistema, antes do `expires_in`. */
const CLIENT_TOKEN_SKEW_MS = 30_000;

/** Limite RÍGIDO de upload da credencial de integração. Acima disto é recusa. */
export const CERTILLION_MAX_UPLOAD_BYTES = 100 * 1024;

/** Códigos internos do fornecedor (`StatusObject.code`). */
export const CERTILLION_STATUS = {
  REQUEST_OK: 100,
  TRANSACTION_IN_PROGRESS: 110,
  SIGNATURE_VALID: 140,
  BAD_AUTHENTICATION: 209,
  ACCOUNT_NO_CREDIT: 212,
  USERS_EXCEEDED_MAXIMUM_ALLOWED: 218,
  TRANSACTION_NOT_AUTHORIZED: 223,
  TOKEN_VALIDITY_INVALID: 249,
  INVALID_ACCESS_TOKEN: 250,
  TIMEOUT: 301,
  USER_CANCELED: 400,
  CERTIFICATE_INVALID: 600,
  CERTIFICATE_REVOKED: 604,
  CERTIFICATE_EXPIRED: 605,
  CERTIFICATE_NOT_FOUND: 620,
  DOCUMENT_NOT_FOUND: 711,
  WRONG_DOCUMENT_HASH: 712,
  WRONG_DOCUMENT_TYPE: 713,
} as const;

export interface CertillionSignatureOptions {
  clientId: string;
  clientSecret: string;
  /**
   * `test` liga o guardrail da regra R1: o aviso dos limites da credencial de
   * integração é logado no boot. Não muda endpoint nenhum — não existe
   * sandbox na Certillion, e toda assinatura é ICP-Brasil real.
   */
  env: "test" | "production";
  baseUrl?: string;
  signerBaseUrl?: string;
  /** Injetável nos testes. Nenhuma suíte automatizada chama a API real. */
  fetchFn?: typeof fetch;
  /** Injetável nos testes; default `console`. */
  logger?: Pick<Console, "warn" | "error">;
}

/** Par PKCE S256, gerado UMA vez por fluxo de autorização. */
export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

/**
 * Gera o par PKCE: `code_verifier` aleatório de 32 bytes em base64url e o
 * `code_challenge` = base64url(SHA-256(verifier)), método S256.
 *
 * ⚠️ Um par por FLUXO. Reaproveitar entre fluxos diferentes é o caminho mais
 * curto para `invalid_grant` no `/token`.
 */
export function generatePKCE(): PkcePair {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

interface StatusObject {
  code?: number;
  name?: string;
  detail?: string;
}

export class CertillionSignatureAdapter implements SignaturePort {
  private readonly opts: CertillionSignatureOptions;
  private readonly fetchFn: typeof fetch;
  private readonly logger: Pick<Console, "warn" | "error">;
  private clientToken: { value: string; expiresAt: number } | null = null;

  constructor(options: CertillionSignatureOptions) {
    this.opts = options;
    this.fetchFn = options.fetchFn ?? fetch;
    this.logger = options.logger ?? console;

    /* R1 — guardrail de ambiente. O sistema que não avisa "esta credencial
       vence" trava sem explicação no dia 91. */
    if (options.env === "test") {
      this.logger.warn(
        "[certillion] CREDENCIAL DE INTEGRAÇÃO em uso: vence 90 dias após 20/08/2026 " +
          "(≈18/11/2026, prorrogável por e-mail) · 200 assinaturas/mês num balde ÚNICO · " +
          "arquivos até 100 KB (limite rígido). Não existe sandbox: toda assinatura é " +
          "ICP-Brasil real e é cobrada.",
      );
    }
  }

  /** O servidor muda para o do Assinador quando o certificado é local (R16). */
  private baseUrlFor(pscName?: string): string {
    if (pscName === LOCAL_CERTIFICATE_PSC) {
      return this.opts.signerBaseUrl ?? CERTILLION_SIGNER_BASE_URL;
    }
    return this.opts.baseUrl ?? CERTILLION_DEFAULT_BASE_URL;
  }

  /**
   * Token DO SISTEMA (`client_credentials`), cacheado em memória com margem
   * de 30 s. Não pedir um por assinatura: cada chamada é latência e o token
   * vale para upload, download e consulta.
   *
   * ⚠️ Este token NÃO serve para `/signature` — lá vai o token de assinatura
   * do `/oauth/token`, e trocar os dois devolve o código 250.
   */
  async getClientToken(): Promise<string> {
    if (this.clientToken && this.clientToken.expiresAt > Date.now() + CLIENT_TOKEN_SKEW_MS) {
      return this.clientToken.value;
    }
    const res = await this.fetchFn(`${this.baseUrlFor()}/oauth/client_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.opts.clientId,
        client_secret: this.opts.clientSecret,
        grant_type: "client_credentials",
        lifetime: "300",
      }),
    });
    const json = await this.readJson(res, "client_token");
    const token = typeof json.access_token === "string" ? json.access_token : null;
    if (!res.ok || !token) {
      this.throwFromStatus(json, res.status, "Falha ao autenticar o sistema no serviço de assinatura.");
    }
    const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 300;
    this.clientToken = { value: token!, expiresAt: Date.now() + expiresIn * 1000 };
    return token!;
  }

  /**
   * A lista VIVA de PSCs suportados (`GET /oauth/psc-info`).
   *
   * ⚠️ Exige só o token DO SISTEMA — não depende de certificado de ninguém.
   * É a fonte de verdade que substitui o enum fechado (lacuna L4): o próprio
   * OpenAPI do fornecedor lista cinco no enum e sete no exemplo da rota, o que
   * já prova que a lista cresce sem o contrato mudar.
   *
   * Não está no `SignaturePort` de propósito: o port descreve o FLUXO de
   * assinatura, e isto é consulta de catálogo. Quem consome é a tela de
   * conectar certificado (feature 2.2) e o harness de fumaça.
   */
  async listarPscs(): Promise<string[]> {
    const token = await this.getClientToken();
    const res = await this.fetchFn(`${this.baseUrlFor()}/oauth/psc-info`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await this.readJson(res, "psc-info");
    if (!res.ok) {
      this.throwFromStatus(json, res.status, "Falha ao listar os provedores de certificado.");
    }
    /* A rota devolve um array cru, não um envelope. `readJson` normaliza para
       objeto, então o array vem como as chaves numéricas — ler de novo. */
    const bruto = (await res.clone().json()) as unknown;
    if (!Array.isArray(bruto)) {
      throw new SignatureError("A lista de provedores não veio como lista.");
    }
    return bruto.filter((x): x is string => typeof x === "string");
  }

  /**
   * Passo 2 — a URL que o médico abre no navegador para autorizar o uso do
   * certificado. Não é chamada server-to-server: devolvemos a URL e o
   * redirect é do navegador dele.
   */
  async createAuthLink(request: CreateAuthLinkRequest): Promise<{ url: string }> {
    const url = new URL(`${this.baseUrlFor(request.pscName)}/oauth/authorize`);
    url.searchParams.set("response_type", "code");
    /* `manager_id` é NOME DE PARÂMETRO da API e recebe o valor do client_id.
       Não é um segredo novo, e omiti-lo devolve 404 (R14). */
    url.searchParams.set("manager_id", this.opts.clientId);
    url.searchParams.set("code_challenge", request.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("psc", request.pscName);
    url.searchParams.set("scope", "signature_session");
    url.searchParams.set("lifetime", String(request.lifetimeSec));
    url.searchParams.set("redirect_uri", request.redirectUri);
    url.searchParams.set("state", request.state);
    if (request.cpfHint) url.searchParams.set("login_hint", request.cpfHint);
    return { url: url.toString() };
  }

  /**
   * Passo 3 — troca o `code` pelo token DE ASSINATURA.
   *
   * ⚠️ O `redirect_uri` precisa ser byte a byte o mesmo do `/authorize`
   * (inclusive barra final), e o `code_verifier` precisa ser o par do
   * `code_challenge` daquele mesmo fluxo. Divergir em qualquer um dos dois
   * devolve `invalid_grant`, e a mensagem não diz qual dos dois foi.
   */
  async completeAuth(
    request: CompleteAuthRequest,
  ): Promise<{ credential: SignatureCredential }> {
    const res = await this.fetchFn(`${this.baseUrlFor(request.pscName)}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.opts.clientId,
        client_secret: this.opts.clientSecret,
        grant_type: "authorization_code",
        code: request.code,
        code_verifier: request.codeVerifier,
        manager_id: this.opts.clientId,
        manager_secret: this.opts.clientSecret,
        psc: request.pscName,
        redirect_uri: request.redirectUri,
      }),
    });
    const json = await this.readJson(res, "token");
    const token = typeof json.access_token === "string" ? json.access_token : null;
    if (!res.ok || !token) {
      this.throwFromStatus(json, res.status, "Falha ao concluir a autorização do certificado.");
    }
    /* R6 — `expires_in` é a duração REAL concedida pelo PSC. Gravar o pedido
       em vez do concedido faz o produto prometer uma janela que não existe. */
    const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 300;
    const credential = SignatureCredentialSchema.parse({
      accessToken: token,
      expiresAt: new Date(Date.now() + expiresIn * 1000),
      subjectName: null,
      cpf: typeof json.authorized_identification === "string"
        ? json.authorized_identification
        : null,
    });
    return { credential };
  }

  /**
   * Passo 4 — upload do PDF. Devolve o `document_hash`, que é um ID OPACO
   * (não é hash do arquivo) e precisa ser persistido antes de seguir.
   *
   * 🔴 O PDF tem que chegar aqui PRONTO: rodapé, protocolo e QR antes do
   * upload (D54/R10). Alterar o PDF depois de assinado invalida a assinatura.
   */
  async uploadDocument(request: UploadDocumentRequest): Promise<UploadDocumentResult> {
    if (request.pdf.byteLength > CERTILLION_MAX_UPLOAD_BYTES) {
      throw new SignatureError(
        `O PDF tem ${request.pdf.byteLength} bytes e o limite da credencial é ${CERTILLION_MAX_UPLOAD_BYTES}. ` +
          "O limite é rígido: o upload seria recusado.",
      );
    }
    const token = await this.getClientToken();
    const form = new FormData();
    form.append(
      "file",
      new Blob([request.pdf as BlobPart], { type: "application/pdf" }),
      request.alias ? `${request.alias}.pdf` : "documento.pdf",
    );
    const res = await this.fetchFn(`${this.baseUrlFor()}/oauth/document`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const json = await this.readJson(res, "document");
    const documentHash = typeof json.document_hash === "string" ? json.document_hash : null;
    if (!res.ok || !documentHash) {
      this.throwFromStatus(json, res.status, "Falha ao enviar o documento para assinatura.");
    }
    return { documentHash: documentHash! };
  }

  /**
   * Passo 5 — a assinatura. 🔴 **É AQUI QUE COBRA.**
   *
   * ⚠️ HTTP 200 não significa assinatura válida: é preciso conferir
   * `signatures[0].status.code === 140` (R4). Aceitar o 200 sozinho grava um
   * documento "assinado" que não está.
   */
  async requestSignature(
    request: RequestSignatureRequest,
  ): Promise<RequestSignatureResult> {
    if (request.credential.expiresAt.getTime() <= Date.now()) {
      /* A sessão local já venceu: falhar aqui poupa uma chamada e uma
         mensagem de erro pior vinda do PSC. */
      throw new SignatureAuthExpiredError();
    }
    const res = await this.fetchFn(`${this.baseUrlFor()}/oauth/signature`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        /* O token DE ASSINATURA, não o do sistema — trocar devolve 250. */
        Authorization: `Bearer ${request.credential.accessToken}`,
      },
      body: JSON.stringify({
        signature_standard: "PADES",
        signature_policy: request.profile,
        pki_name: "ICP_BR",
        detached: false,
        hashes: [
          {
            id: "1",
            alias: request.alias ?? "documento",
            hash: request.documentHash,
            hash_algorithm: "SHA-256",
          },
        ],
      }),
    });
    const json = await this.readJson(res, "signature");
    if (!res.ok) {
      this.throwFromStatus(json, res.status, "Falha ao solicitar a assinatura.");
    }
    const entries = Array.isArray(json.signatures) ? json.signatures : [];
    const entry = entries[0] as
      | { transaction_id?: string; status?: StatusObject }
      | undefined;
    if (!entry) {
      this.throwFromStatus(json, res.status, "O serviço de assinatura não devolveu nenhuma assinatura.");
    }
    const code = entry!.status?.code;
    if (code !== CERTILLION_STATUS.SIGNATURE_VALID) {
      /* HTTP 200 com código interno diferente de 140 é ERRO — o status da
         ENTRADA manda, não o status da requisição. */
      this.throwFromStatus(
        { status: entry!.status },
        res.status,
        "A assinatura não foi concluída.",
      );
    }
    const transactionId = entry!.transaction_id;
    if (!transactionId) {
      throw new SignatureError(
        "Assinatura válida sem transaction_id — sem ele o PDF assinado não pode ser baixado.",
      );
    }
    return { transactionId, signedAt: new Date() };
  }

  /**
   * Passo 6 — baixa o PDF assinado.
   *
   * 🔴 Falha aqui NUNCA justifica re-assinar: a assinatura já foi cobrada.
   * Retentar só este GET, com o `transaction_id` gravado.
   */
  async downloadDocument(
    request: DownloadDocumentRequest,
  ): Promise<DownloadDocumentResult> {
    const token = await this.getClientToken();
    const res = await this.fetchFn(
      `${this.baseUrlFor()}/oauth/document/${encodeURIComponent(request.transactionId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) {
      const json = await this.readJson(res, "document/{transaction_id}");
      this.throwFromStatus(json, res.status, "Falha ao baixar o documento assinado.");
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0) {
      throw new SignatureError("O serviço devolveu um documento assinado vazio.");
    }
    return { signedPdf: bytes };
  }

  /**
   * Lê o corpo como JSON sem explodir quando não é JSON.
   *
   * ⚠️ A marca `__nao_era_json` NÃO é enfeite de depuração: ela é lida pelo
   * `throwFromStatus` e vai ao log. Sem ela, "o provedor devolveu HTML de
   * gateway" e "o provedor devolveu JSON sem envelope de status" saem
   * IDÊNTICOS (`code: null, name: null, detail: null`) — e são diagnósticos
   * diferentes: o primeiro costuma ser servidor/URL errado, o segundo é
   * contrato divergindo. O `__rota` diz em qual dos seis passos aconteceu.
   *
   * ⛔ Quem apagar estes dois campos precisa apagar o consumidor junto —
   * senão o log volta a confundir as duas coisas em silêncio. Há caso de
   * teste guardando isso.
   */
  private async readJson(res: Response, rota: string): Promise<Record<string, unknown>> {
    try {
      return (await res.clone().json()) as Record<string, unknown>;
    } catch {
      return { __nao_era_json: true, __rota: rota };
    }
  }

  /**
   * Traduz a resposta do fornecedor em erro de domínio — SEMPRE registrando o
   * JSON bruto antes de traduzir (R13).
   *
   * 🔴 O log leva só o envelope de status: código, nome e detalhe. Nunca o
   * corpo inteiro, porque ali passam token e — no futuro — nome de paciente
   * no alias. É a mesma lição da B373, que nasceu de um adapter que jogava
   * 500 chars do corpo do provedor no `cause`.
   */
  private throwFromStatus(
    json: Record<string, unknown>,
    httpStatus: number,
    fallbackMessage: string,
  ): never {
    const status = (json.status ?? {}) as StatusObject;
    const code = typeof status.code === "number" ? status.code : undefined;

    this.logger.error("[certillion] resposta de erro", {
      http: httpStatus,
      code: code ?? null,
      name: status.name ?? null,
      detail: status.detail ?? null,
      /* Distingue "corpo não era JSON" (gateway, URL/servidor errado) de
         "JSON sem envelope de status" (contrato divergindo). Sem isto os
         dois saem iguais, com tudo nulo. */
      corpoNaoEraJson: json.__nao_era_json === true,
      rota: typeof json.__rota === "string" ? json.__rota : null,
    });

    switch (code) {
      case CERTILLION_STATUS.TOKEN_VALIDITY_INVALID:
      case CERTILLION_STATUS.INVALID_ACCESS_TOKEN:
        throw new SignatureAuthExpiredError();
      case CERTILLION_STATUS.ACCOUNT_NO_CREDIT:
      case CERTILLION_STATUS.USERS_EXCEEDED_MAXIMUM_ALLOWED:
        throw new SignatureNoCreditsError();
      case CERTILLION_STATUS.TRANSACTION_NOT_AUTHORIZED:
      case CERTILLION_STATUS.USER_CANCELED:
        throw new SignatureRejectedError();
      case CERTILLION_STATUS.CERTIFICATE_INVALID:
      case CERTILLION_STATUS.CERTIFICATE_REVOKED:
      case CERTILLION_STATUS.CERTIFICATE_EXPIRED:
      case CERTILLION_STATUS.CERTIFICATE_NOT_FOUND:
        throw new SignatureCertificateInvalidError();
      case CERTILLION_STATUS.TIMEOUT:
        throw new SignatureTimeoutError();
      case CERTILLION_STATUS.DOCUMENT_NOT_FOUND:
      case CERTILLION_STATUS.WRONG_DOCUMENT_HASH:
      case CERTILLION_STATUS.WRONG_DOCUMENT_TYPE:
        throw new SignatureDocumentRejectedError();
      default:
        break;
    }

    /* Sem código interno reconhecido, o HTTP ainda diz algo: 401 é sessão
       morta em qualquer rota desta API. */
    if (httpStatus === 401) throw new SignatureAuthExpiredError();
    throw new SignatureError(`${fallbackMessage} (HTTP ${httpStatus}${code ? `, código ${code}` : ""})`);
  }
}
