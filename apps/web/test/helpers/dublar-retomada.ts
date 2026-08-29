/**
 * O dublê de `@/lib/signature-attempt` para as bancadas que exercitam as
 * ACTIONS de assinatura.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ELE EXISTE, E POR QUE ELE É UM ARQUIVO SÓ
 *
 * Até o sprint 4, as actions chamavam `assinarPdf` (`@/lib/signature`), e sete
 * bancadas o dublavam no meio do factory de `vi.doMock("@/lib/signature", …)`.
 * A feature 4.2 trocou a orquestração por `assinarComRetomada`
 * (`@/lib/signature-attempt`), e as sete precisariam repetir a MESMA lista de
 * exports do módulo novo.
 *
 * ⛔ Sete cópias de uma lista de exports divergem no primeiro export novo, e o
 * modo de falha é silencioso: o factory devolve um módulo INCOMPLETO, o import
 * da action estoura com `undefined is not a function`, e o veredito sai como
 * defeito de produto. É a razão de o dublê morar aqui — ponteiro, nunca cópia.
 *
 * ⚠️ Isto NÃO substitui teste do módulo real: `assinarComRetomada` tem trava
 * própria em `lib/actions/__tests__/signature-idempotencia.test.ts`, que
 * exercita a função de verdade contra um port dublê e um repositório que impõe
 * a mesma chave do banco. O que está aqui cobre só a FIAÇÃO — que a action
 * chama a orquestração e trata o que ela devolve.
 */

/** O resultado que a orquestração real devolve, no caminho feliz. */
export interface RetomadaFalsa {
  signedPdf: Uint8Array;
  signatureId: string;
  signedAt: Date;
  sourceSha256: string;
  retomada: boolean;
}

const PADRAO: RetomadaFalsa = {
  signedPdf: new Uint8Array([37, 80, 68, 70, 9]),
  signatureId: "tx-1",
  signedAt: new Date("2026-08-29T12:00:00.000Z"),
  /* Um hex de 64 dígitos, como o SHA-256 real — bancada que afirma sobre o
     `contentHash` do AuditLog compara com este valor. */
  sourceSha256: "f".repeat(64),
  retomada: false,
};

/**
 * Monta o factory de `vi.doMock("@/lib/signature-attempt", …)`.
 *
 * @param comportamento O que `assinarComRetomada` faz nesta bancada. Sem ele,
 *   o caminho feliz com valores estáveis.
 */
export function dublarRetomada(
  comportamento?: (input: unknown) => Promise<RetomadaFalsa>,
) {
  return () => ({
    assinarComRetomada: comportamento ?? (async () => ({ ...PADRAO })),
    /* A action só o chama para passar adiante; o dublê da orquestração nunca
       o usa. Um objeto vazio é honesto: nada aqui fala com banco. */
    repositorioDeTentativas: () => ({}),
    /* As classes de erro são construídas DENTRO da action (o deadline) ou
       comparadas por `instanceof`. Precisam existir; não precisam fazer nada. */
    SignatureDeadlineError: class SignatureDeadlineError extends Error {},
    SignatureRateLimitedError: class SignatureRateLimitedError extends Error {},
    sha256Hex: () => PADRAO.sourceSha256,
    envelopeDoErro: () => ({ code: null, name: null, detail: null, http: null }),
    codigoDoErro: () => "erro_desconhecido",
    CHAVES_DO_ENVELOPE_DE_ERRO: ["code", "name", "detail", "http"] as const,
  });
}

/** O `sourceSha256` que o dublê padrão devolve — o que vai ao AuditLog. */
export const SHA_DO_DUBLE = PADRAO.sourceSha256;
