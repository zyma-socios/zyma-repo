import type { PresignedUrl, PutAudioRequest } from "@repo/contracts";

/**
 * StoragePort — armazenamento de objetos (áudio). Implementação real: AWS S3
 * com SSE-KMS (ver adapters/s3-storage.ts). O áudio é transitório (apagado após
 * processar); o prontuário estruturado fica no Postgres.
 */
export interface StoragePort {
  /** URL presigned para o navegador fazer UPLOAD do áudio direto ao S3. */
  getUploadUrl(request: PutAudioRequest, expiresInSeconds?: number): Promise<PresignedUrl>;
  /** URL presigned para um terceiro (ex.: ASR) BAIXAR o áudio. */
  getDownloadUrl(key: string, expiresInSeconds?: number): Promise<PresignedUrl>;
  /** Apaga o objeto (áudio transitório, pós-processamento). */
  deleteObject(key: string): Promise<void>;
  /** Upload direto do servidor (PDFs de documentos gerados no worker/action). */
  putObject(request: PutAudioRequest, body: Uint8Array): Promise<void>;
  /**
   * Lê o objeto INTEIRO no servidor. Existe para o export clínico (Épico 23),
   * que precisa dos bytes dos PDFs para montar o pacote — presigned URL não
   * serve porque o arquivo tem que entrar no zip, não ir para o navegador.
   * Devolve `null` quando a chave não existe (documento com PDF já expurgado).
   */
  readObject(key: string): Promise<Uint8Array | null>;
}
