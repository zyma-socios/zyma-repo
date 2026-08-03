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

  /**
   * Lê UM INTERVALO de bytes [start, end] inclusivo (B34): o finalize valida o
   * mime por magic bytes lendo só ~32 bytes de volta do S3, sem baixar a foto de
   * 3 MB inteira. Devolve `null` quando a chave não existe (upload abandonado).
   */
  readRange(key: string, start: number, end: number): Promise<Uint8Array | null>;

  /**
   * Copia `srcKey` → `destKey` DENTRO do bucket (B34: mover de `tmp-imported/`
   * para `imported/` no finalize, sem trafegar os bytes pelo servidor).
   * `contentType` é gravado no objeto de destino (o mime DETECTADO dos bytes,
   * não o que o cliente declarou) — senão o download serve o header errado e o
   * visualizador quebra.
   */
  copyObject(srcKey: string, destKey: string, contentType: string): Promise<void>;
}
