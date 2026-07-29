import { describe, expect, it } from "vitest";
import { StorageConfigError, StorageError } from "../errors";
import {
  EXPORT_GENERIC_FAILURE_MESSAGE,
  EXPORT_STORAGE_UNCONFIGURED_MESSAGE,
  exportFailureMessage,
} from "./export-failure";

describe("exportFailureMessage — config vs. genérico (B10)", () => {
  it("storage NÃO configurado → mensagem acionável de configuração", () => {
    expect(exportFailureMessage(new StorageConfigError("S3 ausente"))).toBe(
      EXPORT_STORAGE_UNCONFIGURED_MESSAGE,
    );
  });
  it("falha de OPERAÇÃO do storage (S3 fora do ar) → genérica, não config", () => {
    expect(exportFailureMessage(new StorageError("timeout"))).toBe(EXPORT_GENERIC_FAILURE_MESSAGE);
  });
  it("erro qualquer / null → genérica", () => {
    expect(exportFailureMessage(new Error("boom"))).toBe(EXPORT_GENERIC_FAILURE_MESSAGE);
    expect(exportFailureMessage(null)).toBe(EXPORT_GENERIC_FAILURE_MESSAGE);
  });
});
