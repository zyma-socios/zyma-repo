import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PresignedUrlSchema, type PresignedUrl, type PutAudioRequest } from "@repo/contracts";
import type { StoragePort } from "../ports/storage";
import { StorageError } from "../errors";

export interface S3StorageOptions {
  bucket: string;
  region?: string;
  /** ARN da chave KMS para SSE-KMS (criptografia em repouso). */
  kmsKeyArn?: string;
  /** Permite injetar um client (testes). */
  client?: S3Client;
}

const DEFAULT_EXPIRES = 900; // 15 min

/**
 * Adapter AWS S3 do StoragePort, com SSE-KMS no upload. Gera URLs presigned
 * (upload pelo navegador, download para o ASR) e apaga o áudio transitório.
 */
export class S3StorageAdapter implements StoragePort {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly kmsKeyArn?: string;

  constructor(options: S3StorageOptions) {
    this.bucket = options.bucket;
    this.kmsKeyArn = options.kmsKeyArn;
    this.s3 = options.client ?? new S3Client(options.region ? { region: options.region } : {});
  }

  async getUploadUrl(request: PutAudioRequest, expiresInSeconds = DEFAULT_EXPIRES): Promise<PresignedUrl> {
    try {
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: request.key,
        ContentType: request.contentType,
        // B34: assinar o ContentLength EXATO faz o S3 recusar um corpo de outro
        // tamanho — o cliente não sobe mais do que declarou (o teto de 15 MB
        // vem validado na action antes de presignar).
        ...(request.contentLength ? { ContentLength: request.contentLength } : {}),
        ...(this.kmsKeyArn
          ? { ServerSideEncryption: "aws:kms" as const, SSEKMSKeyId: this.kmsKeyArn }
          : {}),
      });
      const url = await getSignedUrl(this.s3, command, {
        expiresIn: expiresInSeconds,
        // content-length precisa entrar nos SignedHeaders para o S3 cobrá-lo.
        ...(request.contentLength ? { signableHeaders: new Set(["content-length"]) } : {}),
      });
      return PresignedUrlSchema.parse({ url, expiresIn: expiresInSeconds });
    } catch (error) {
      throw new StorageError("Falha ao gerar URL de upload.", { cause: error });
    }
  }

  async getDownloadUrl(key: string, expiresInSeconds = DEFAULT_EXPIRES): Promise<PresignedUrl> {
    try {
      const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
      const url = await getSignedUrl(this.s3, command, { expiresIn: expiresInSeconds });
      return PresignedUrlSchema.parse({ url, expiresIn: expiresInSeconds });
    } catch (error) {
      throw new StorageError("Falha ao gerar URL de download.", { cause: error });
    }
  }

  async readObject(key: string): Promise<Uint8Array | null> {
    try {
      const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!out.Body) return null;
      return await out.Body.transformToByteArray();
    } catch (error) {
      // Chave ausente não é falha do export: o pacote registra o documento
      // no JSON e omite o arquivo. Erro de verdade (credencial, rede) sobe.
      const name = (error as { name?: string } | null)?.name;
      if (name === "NoSuchKey" || name === "NotFound") return null;
      throw new StorageError("Falha ao ler o objeto.", { cause: error });
    }
  }

  async readRange(key: string, start: number, end: number): Promise<Uint8Array | null> {
    try {
      const out = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=${start}-${end}` }),
      );
      if (!out.Body) return null;
      return await out.Body.transformToByteArray();
    } catch (error) {
      // Objeto do upload abandonado (nunca subiu / expirou) → null, não erro.
      const name = (error as { name?: string } | null)?.name;
      if (name === "NoSuchKey" || name === "NotFound") return null;
      throw new StorageError("Falha ao ler o intervalo do objeto.", { cause: error });
    }
  }

  async copyObject(srcKey: string, destKey: string, contentType: string): Promise<void> {
    try {
      await this.s3.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          CopySource: `${this.bucket}/${srcKey}`,
          Key: destKey,
          // REPLACE grava o mime DETECTADO (não o declarado pelo cliente): o
          // download passa a servir o Content-Type certo (B34, amendment 1).
          ContentType: contentType,
          MetadataDirective: "REPLACE",
          ...(this.kmsKeyArn
            ? { ServerSideEncryption: "aws:kms" as const, SSEKMSKeyId: this.kmsKeyArn }
            : {}),
        }),
      );
    } catch (error) {
      throw new StorageError("Falha ao copiar o objeto.", { cause: error });
    }
  }

  async deleteObject(key: string): Promise<void> {
    try {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      throw new StorageError("Falha ao apagar o objeto.", { cause: error });
    }
  }

  async putObject(request: PutAudioRequest, body: Uint8Array): Promise<void> {
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: request.key,
          Body: body,
          ContentType: request.contentType,
          ...(this.kmsKeyArn
            ? { ServerSideEncryption: "aws:kms" as const, SSEKMSKeyId: this.kmsKeyArn }
            : {}),
        }),
      );
    } catch (error) {
      throw new StorageError("Falha ao gravar o objeto.", { cause: error });
    }
  }
}
