import { describe, expect, it } from "vitest";
import { resolveASRChoice, resolveLLMChoice } from "./adapter-choice";

describe("resolveLLMChoice (B7)", () => {
  it("LLM_ADAPTER=anthropic + kill-switch ligado → placeholder em dev (não Anthropic)", () => {
    expect(
      resolveLLMChoice({ llmAdapter: "anthropic", anthropicUsable: false, isProd: false }),
    ).toEqual({ choice: "placeholder" });
  });

  it("mesmo caso em produção → fail-closed (throwInProd), nunca placeholder", () => {
    expect(
      resolveLLMChoice({ llmAdapter: "anthropic", anthropicUsable: false, isProd: true }),
    ).toEqual({ throwInProd: true });
  });

  it("anthropic utilizável → Anthropic (explícito ou default)", () => {
    expect(
      resolveLLMChoice({ llmAdapter: "anthropic", anthropicUsable: true, isProd: false }),
    ).toEqual({ choice: "anthropic" });
    expect(
      resolveLLMChoice({ llmAdapter: undefined, anthropicUsable: true, isProd: true }),
    ).toEqual({ choice: "anthropic" });
  });

  it("gemini/stub têm provedor próprio, independem do Anthropic", () => {
    expect(
      resolveLLMChoice({ llmAdapter: "gemini", anthropicUsable: false, isProd: true }),
    ).toEqual({ choice: "gemini" });
    expect(
      resolveLLMChoice({ llmAdapter: "stub", anthropicUsable: false, isProd: true }),
    ).toEqual({ choice: "stub" });
  });
});

describe("resolveASRChoice (B8)", () => {
  it("sem Deepgram em produção → fail-closed (throwInProd)", () => {
    expect(resolveASRChoice({ deepgramUsable: false, isProd: true })).toEqual({ throwInProd: true });
  });
  it("sem Deepgram em dev → placeholder", () => {
    expect(resolveASRChoice({ deepgramUsable: false, isProd: false })).toEqual({
      choice: "placeholder",
    });
  });
  it("com Deepgram → deepgram", () => {
    expect(resolveASRChoice({ deepgramUsable: true, isProd: true })).toEqual({ choice: "deepgram" });
  });
});
