import { vi } from "vitest";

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
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ E A LISTA ESCRITA À MÃO DIVERGIU MESMO — a previsão acima se cumpriu
 *
 * Em 29/08/2026 o conserto do N2 acrescentou dois exports ao módulo
 * (`TRAVA_DO_ATO_COBRADO_MS`, lido por `@/lib/trava-da-assinatura`, e
 * `assinaturaAindaPodePousar`, lido pela action) e **15 casos ficaram
 * vermelhos** com *"No export is defined on the mock"* — em quatro arquivos que
 * não tinham nada a ver com a mudança.
 *
 * ✅ O conserto não foi acrescentar dois nomes à lista: foi APAGAR a lista. O
 * factory agora parte do módulo REAL (`vi.importActual`) e substitui só o que
 * fala com o mundo — `assinarComRetomada`, `repositorioDeTentativas` e o hash.
 * Export novo entra sozinho, e nunca mais há lista para divergir.
 *
 * ⚠️ E isso conserta um segundo defeito, que era pior por ser silencioso: as
 * classes de erro eram RECRIADAS aqui (`class SignatureDeadlineError extends
 * Error {}`), então um `instanceof` da action contra a classe real dava
 * **false** e o caso caía no ramo default sem ninguém ver. Agora são as mesmas
 * classes, e o `code` delas é o de verdade.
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
  return async () => {
    /* 🔴 O MÓDULO REAL é a base. Tudo que é puro — as classes de erro, os
       códigos, os tetos, o envelope — vem de lá, com o valor de produção. */
    const real =
      await vi.importActual<typeof import("@/lib/signature-attempt")>(
        "@/lib/signature-attempt",
      );
    return {
      ...real,
      assinarComRetomada: comportamento ?? (async () => ({ ...PADRAO })),
      /* A action só o chama para passar adiante; o dublê da orquestração nunca
         o usa. Um objeto vazio é honesto: nada aqui fala com banco. */
      repositorioDeTentativas: () => ({}),
      /* O hash fica estável para a bancada que assere sobre o `contentHash` do
         AuditLog. É a única função pura substituída, e de propósito. */
      sha256Hex: () => PADRAO.sourceSha256,
    };
  };
}

/** O `sourceSha256` que o dublê padrão devolve — o que vai ao AuditLog. */
export const SHA_DO_DUBLE = PADRAO.sourceSha256;
