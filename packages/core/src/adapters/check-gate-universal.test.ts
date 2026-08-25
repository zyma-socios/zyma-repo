import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ESTADOS_FECHADOS,
  GATE_UNIVERSAL,
  varrerSpec,
} from "../../../../scripts/check-gate-universal.mjs";

/**
 * O TESTE DA PRÓPRIA TRAVA.
 *
 * ☠️ Ele existe porque a regra que acabou de entrar no "Não repetir" do
 * `AGENTS.md` manda: **toda trava nova ganha um caso que a faz REPROVAR, e esse
 * caso usa as MESMAS expressões da trava, nunca uma cópia.** A regra nasceu no
 * mesmo sprint que esta trava, de uma trava de neutralidade que usava
 * `/\bbry\b/i` e **não casava `BrySignatureOptions`** — não via o que fora
 * escrita para ver. Quarta ocorrência da família B37 → B375 → B390.
 *
 * ⚠️ Mora aqui, e não ao lado do script, pelo mesmo motivo declarado no
 * `check-provider-error-body.test.ts`: `scripts/` não é pacote e não tem
 * runner. O compromisso fica escrito em vez de escondido.
 */

function spec(sprints: unknown[]) {
  return { sprints } as { sprints: Array<Record<string, unknown>> };
}

describe("check-gate-universal — a trava do gate que ninguém cobrava", () => {
  it("🔴 REPROVA sprint em aberto que declara gates SEM o universal", () => {
    /*
     * O caso inteiro, e é o caso REAL: era exatamente esta a forma do sprint 1
     * da SPEC-ICP-CERTILLION quando ele foi para `done`, mergeado e empurrado
     * sem o gate ter rodado.
     */
    const achados = varrerSpec(
      spec([{ id: 1, progress: "pending", gates: ["testar-sistema:features"] }]),
      "SPEC-X.json",
    );
    expect(achados).toHaveLength(1);
    expect(achados[0]).toMatchObject({ spec: "SPEC-X.json", sprint: "1" });
  });

  it("aprova quando o universal está declarado", () => {
    const achados = varrerSpec(
      spec([
        { id: 1, progress: "pending", gates: ["testar-sistema:features", GATE_UNIVERSAL] },
      ]),
      "SPEC-X.json",
    );
    expect(achados).toEqual([]);
  });

  it("⚠️ IGNORA sprint `done` e `archived` — não se reescreve história", () => {
    /*
     * O furo 2, e ele é deliberado. Preencher `gates` retroativamente é o que o
     * AGENTS.md proíbe, com o motivo escrito. Hoje são 25 sprints nesse estado;
     * uma trava que os acusasse seria uma trava que ninguém consegue deixar
     * verde — e trava que ninguém deixa verde é trava que se desliga.
     */
    const achados = varrerSpec(
      spec([
        { id: 1, progress: "done", gates: ["testar-sistema:features"] },
        { id: 2, progress: "archived", gates: ["testar-sistema:features"] },
      ]),
      "SPEC-X.json",
    );
    expect(achados).toEqual([]);
  });

  it("🔴 mas NÃO ignora `review` — é aí que a ausência ainda faz estrago", () => {
    /*
     * A distinção que separa esta trava de uma inútil. Sprint em `review` ainda
     * vai fechar: o gate ainda tem de rodar antes do `done`. Se `review`
     * entrasse em ESTADOS_FECHADOS, a trava passaria a aprovar exatamente o
     * momento em que ela precisa reprovar.
     */
    expect(ESTADOS_FECHADOS.has("review")).toBe(false);
    const achados = varrerSpec(
      spec([{ id: 12, progress: "review", gates: ["testar-sistema:features"] }]),
      "SPEC-X.json",
    );
    expect(achados).toHaveLength(1);
    expect(achados[0]!.progress).toBe("review");
  });

  it("⚠️ IGNORA sprint SEM `gates` nenhum — é a exceção declarada", () => {
    /*
     * O furo 3. `SPEC-admin` e `SPEC-CORRECOES-BETA` estão 7/7 `done` sem gates,
     * e o AGENTS.md diz que o achado do `spec_audit` sobre elas é ESPERADO.
     * Acusar aqui seria reabrir uma decisão registrada.
     */
    const achados = varrerSpec(
      spec([
        { id: 1, progress: "pending" },
        { id: 2, progress: "pending", gates: [] },
      ]),
      "SPEC-X.json",
    );
    expect(achados).toEqual([]);
  });

  it("sprint sem `progress` conta como em aberto — o silêncio não absolve", () => {
    /* Campo ausente não é `done`. Tratar ausência como fechado deixaria passar
       justamente a SPEC escrita às pressas, que é onde o gate mais falta. */
    const achados = varrerSpec(
      spec([{ id: 1, gates: ["testar-sistema:features"] }]),
      "SPEC-X.json",
    );
    expect(achados).toHaveLength(1);
    expect(achados[0]!.progress).toBe("sem progress");
  });

  it("casa o gate mesmo com sufixo, como os outros gates da casa", () => {
    /* Os gates deste repo usam `nome:variante` (`testar-sistema:features`).
       Se um dia o universal virar `sincronizar-docs:algo`, a trava não pode
       passar a reprovar quem está certo. */
    const achados = varrerSpec(
      spec([{ id: 1, progress: "pending", gates: [`${GATE_UNIVERSAL}:rerun`] }]),
      "SPEC-X.json",
    );
    expect(achados).toEqual([]);
  });

  it("🔒 e a trava roda contra as SPECs REAIS sem acusar nada", () => {
    /*
     * O caso de controle. Sem ele, a trava poderia estar "consertada" para
     * nunca acusar — e uma trava que nunca acusa é decoração. Este caso mede a
     * árvore de verdade; se alguém acrescentar sprint novo sem o gate, ele fica
     * VERMELHO aqui antes de ficar vermelho no `pnpm lint`.
     */
    const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
    const pasta = resolve(raiz, "docs/specs");

    const arquivos = readdirSync(pasta).filter(
      (f) => f.startsWith("SPEC-") && f.endsWith(".json"),
    );
    // Não passa por ausência: as SPECs existem mesmo.
    expect(arquivos.length).toBeGreaterThan(3);

    const achados = arquivos.flatMap((f) =>
      varrerSpec(JSON.parse(readFileSync(resolve(pasta, f), "utf8")), f),
    );
    expect(achados).toEqual([]);
  });
});
