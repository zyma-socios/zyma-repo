import { PscCredentialSchema, type PscCredential } from "@repo/contracts";
import type {
  CompleteAuthRequest,
  CreateAuthLinkRequest,
  SignPdfRequest,
  SignPdfResult,
  SignaturePort,
} from "../ports/signature";
import {
  SignatureAuthExpiredError,
  SignatureError,
  SignatureNoCreditsError,
  SignatureRejectedError,
} from "../errors";

export interface BrySignatureOptions {
  clientId: string;
  clientSecret: string;
  /** hom = cloud-hom/integra.hom (conta dev gratuita, 10 créditos). */
  env: "hom" | "prod";
  /** Injetável nos testes. */
  fetchFn?: typeof fetch;
}

/**
 * BrySignatureAdapter — Integra BRy + BRy HUB Signer (02-regras §2.2):
 *  1. token de app: POST {cloud}/token-service/jwt (client_credentials);
 *  2. vínculo do certificado: POST {integra}/api/service/psc/link → URL de
 *     autorização no PSC ("modo plantão" via lifetime) → callback nosso;
 *  3. credencial: GET {integra}/api/service/authentication/info;
 *  4. assinatura PAdES: POST {integra}/fw/v1/pdf/kms/lote/assinaturas
 *     (multipart, kms_type: PSC, tipoRetorno: BASE64, carimbo visual).
 *
 * Payloads seguem https://bry-developer.readme.io/reference — qualquer
 * divergência prática deve ser documentada no relatório, nunca "chutada".
 */
export class BrySignatureAdapter implements SignaturePort {
  private readonly opts: BrySignatureOptions;
  private readonly fetchFn: typeof fetch;
  private appToken: { value: string; expiresAt: number } | null = null;

  constructor(options: BrySignatureOptions) {
    this.opts = options;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private get cloudBase(): string {
    return this.opts.env === "prod"
      ? "https://cloud.bry.com.br"
      : "https://cloud-hom.bry.com.br";
  }

  private get integraBase(): string {
    return this.opts.env === "prod"
      ? "https://integra.bry.com.br"
      : "https://integra.hom.bry.com.br";
  }

  /** JWT de aplicação (client_credentials), cacheado até expirar. */
  private async getAppToken(): Promise<string> {
    if (this.appToken && this.appToken.expiresAt > Date.now() + 30_000) {
      return this.appToken.value;
    }
    const res = await this.fetchFn(`${this.cloudBase}/token-service/jwt`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: this.opts.clientId,
        client_secret: this.opts.clientSecret,
      }),
    });
    if (!res.ok) {
      throw new SignatureError(
        `Falha ao autenticar na BRy (HTTP ${res.status}).`,
        { cause: await safeText(res) },
      );
    }
    const json = (await res.json()) as { accessToken?: string; access_token?: string; expires_in?: number };
    const token = json.accessToken ?? json.access_token;
    if (!token) throw new SignatureError("Resposta da BRy sem access token.");
    this.appToken = {
      value: token,
      expiresAt: Date.now() + (json.expires_in ?? 300) * 1000,
    };
    return token;
  }

  async createAuthLink(request: CreateAuthLinkRequest): Promise<{ url: string }> {
    const token = await this.getAppToken();
    const res = await this.fetchFn(`${this.integraBase}/api/service/psc/link`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        pscName: request.pscName,
        redirectUri: request.redirectUri,
        state: request.state,
        scope: "signature_session",
        lifetime: Math.floor(request.lifetimeSec / 3600) || 1,
        ...(request.cpfHint ? { cpf: request.cpfHint } : {}),
      }),
    });
    if (!res.ok) {
      throw new SignatureError(
        `Falha ao criar o vínculo com o PSC (HTTP ${res.status}).`,
        { cause: await safeText(res) },
      );
    }
    const json = (await res.json()) as { url?: string; link?: string };
    const url = json.url ?? json.link;
    if (!url) throw new SignatureError("Resposta da BRy sem URL de autorização.");
    return { url };
  }

  async completeAuth(request: CompleteAuthRequest): Promise<{ credential: PscCredential }> {
    const token = await this.getAppToken();
    const params = new URLSearchParams(request.callbackParams);
    const res = await this.fetchFn(
      `${this.integraBase}/api/service/authentication/info?${params.toString()}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.status === 401 || res.status === 403) {
      throw new SignatureAuthExpiredError();
    }
    if (!res.ok) {
      throw new SignatureError(
        `Falha ao concluir a autorização do certificado (HTTP ${res.status}).`,
        { cause: await safeText(res) },
      );
    }
    const json = (await res.json()) as Record<string, unknown>;
    const credential = PscCredentialSchema.parse({
      uuidCert: json.uuid_cert ?? json.uuidCert,
      url: json.url ?? json.kmsUrl,
      token: json.token ?? json.access_token,
      expiresAt:
        json.expiresAt ??
        json.expires_at ??
        new Date(Date.now() + 8 * 3600_000).toISOString(),
      subjectName: (json.subjectName ?? json.subject_name ?? null) as string | null,
      cpf: (json.cpf ?? null) as string | null,
    });
    return { credential };
  }

  async signPdf(request: SignPdfRequest): Promise<SignPdfResult> {
    if (request.credential.expiresAt.getTime() < Date.now()) {
      throw new SignatureAuthExpiredError();
    }
    const token = await this.getAppToken();

    const dadosAssinatura = {
      perfil: request.profile,
      algoritmoHash: "SHA256",
      tipoRetorno: "BASE64",
      configuracao_texto: {
        texto: `${request.visual.signerName}\n${request.visual.crm}\n${request.visual.signedAtLabel}`,
        incluirCN: true,
      },
      configuracao_imagem: {
        // Rodapé da última página (coordenadas em mm, A4 = 210×297).
        pagina: "ULTIMA",
        posicao: { x: 20, y: 260 },
        altura: 20,
        largura: 80,
      },
    };

    const form = new FormData();
    form.append(
      "documento[0]",
      new Blob([request.pdf as BlobPart], { type: "application/pdf" }),
      "documento.pdf",
    );
    form.append("dados_assinatura", JSON.stringify(dadosAssinatura));

    const res = await this.fetchFn(
      `${this.integraBase}/fw/v1/pdf/kms/lote/assinaturas`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          kms_type: "PSC",
          kms_data: JSON.stringify({
            uuid_cert: request.credential.uuidCert,
            url: request.credential.url,
            token: request.credential.token,
          }),
        },
        body: form,
      },
    );

    if (res.status === 401 || res.status === 403) throw new SignatureAuthExpiredError();
    if (res.status === 402) throw new SignatureNoCreditsError();
    if (res.status === 422) throw new SignatureRejectedError();
    if (!res.ok) {
      throw new SignatureError(
        `Falha ao assinar o PDF na BRy (HTTP ${res.status}).`,
        { cause: await safeText(res) },
      );
    }

    const json = (await res.json()) as {
      documentos?: { documento?: string; nonce?: string }[];
      documento?: string;
      id?: string;
    };
    const base64 = json.documentos?.[0]?.documento ?? json.documento;
    if (!base64) throw new SignatureError("Resposta da BRy sem o PDF assinado.");
    return {
      signedPdf: new Uint8Array(Buffer.from(base64, "base64")),
      signatureId: json.documentos?.[0]?.nonce ?? json.id ?? `bry-${Date.now()}`,
      signedAt: new Date(),
    };
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return "<sem corpo>";
  }
}
