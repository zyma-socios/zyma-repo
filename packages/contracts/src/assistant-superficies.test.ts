import { describe, expect, it } from "vitest";
import {
  IDS_DE_SUPERFICIE,
  PARES_DE_SUPERFICIE,
  PedidoDeContextoSchema,
  podeVerSuperficie,
  superficieExiste,
} from "./assistant";
import { can } from "./permissions";

/**
 * A TABELA DE PARES DAS SUPERFÍCIES (Sprint 6, D147/D148).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO ESTÁ AQUI E NÃO SÓ NO `apps/web`
 *
 * Estas funções são o lado CLIENTE da autorização de superfície: é
 * `podeVerSuperficie` que decide se o `<AskAboutButton>` renderiza, e é
 * `superficieExiste` que separa o 400 do 403 na rota. Elas moram num pacote
 * compartilhado justamente para que as duas pontas leiam a MESMA tabela, e
 * pacote compartilhado com função exportada sem teste próprio é o começo de uma
 * divergência.
 *
 * ⚠️ O teste de que a tabela bate com o REGISTRO do servidor mora em
 * `apps/web/lib/assistant/superficies-sprint6.test.ts`, porque só de lá se
 * enxergam os dois lados. Aqui é a tabela sozinha.
 */

describe("podeVerSuperficie", () => {
  it("☠️ id desconhecido é `false`, nunca `true` — falha FECHADO", () => {
    /* Um `true` aqui só mostraria um botão a mais, mas a função é usada pela
       rota para decidir recusa: falhar aberto num lugar convida a reusá-la
       falhando aberto no outro. */
    expect(podeVerSuperficie("ADMIN", "financeiro.inventado")).toBe(false);
    expect(podeVerSuperficie("ADMIN", "")).toBe(false);
  });

  it("☠️ as chaves de `Object.prototype` NÃO devolvem `true`", () => {
    /*
     * O mesmo furo que o `evaluator` achou no registro do servidor na 1ª rodada
     * do sprint 3, e ele reaparece em toda tabela indexada por string vinda do
     * cliente: com acesso cru, `PARES["__proto__"]` devolve o prototype, que é
     * TRUTHY, e o `if (!par)` não dispara. Quem fecharia a porta seria o `??
     * false` do `can()`, por acidente.
     */
    for (const chave of [
      "__proto__",
      "constructor",
      "toString",
      "valueOf",
      "hasOwnProperty",
      "isPrototypeOf",
    ]) {
      expect(podeVerSuperficie("ADMIN", chave), chave).toBe(false);
      expect(superficieExiste(chave), chave).toBe(false);
    }
  });

  it("☠️ cada par declarado CONCORDA com o `can()` — a tabela não inventa permissão", () => {
    /*
     * ⚠️ A ASSERÇÃO É DERIVADA, e é isso que a torna útil: ela não repete os
     * pares (repetir seria escrever a mesma tabela duas vezes e chamar de
     * teste). Ela afirma a RELAÇÃO — para todo papel e toda superfície,
     * `podeVerSuperficie` responde exatamente o que o `can()` do par responde.
     * Um `return true` de atalho dentro da função reprova aqui.
     */
    for (const id of IDS_DE_SUPERFICIE) {
      const par = PARES_DE_SUPERFICIE[id];
      for (const papel of ["ADMIN", "MEDICO", "SECRETARIA", "ADMIN,MEDICO"]) {
        expect(podeVerSuperficie(papel, id), `${papel} / ${id}`).toBe(
          can(papel, par.resource, par.action as never),
        );
      }
    }
  });

  it("nenhuma superfície é visível para TODO mundo por acaso, nem para NINGUÉM", () => {
    /*
     * ☠️ A GUARDA ANTI-VÁCUO DOS DOIS LADOS. Superfície que ninguém alcança é
     * um botão que nunca aparece (trabalho morto); superfície que todo papel
     * alcança sem alguém ter decidido isso é a porta que a D118 fechou. Nenhum
     * dos dois é erro por si, e por isso o caso NOMEIA quem é quem em vez de
     * proibir: mudar a lista passa a exigir uma decisão consciente.
     */
    const abertasATodos = IDS_DE_SUPERFICIE.filter((id) =>
      ["ADMIN", "MEDICO", "SECRETARIA"].every((p) => podeVerSuperficie(p, id)),
    );
    expect(abertasATodos).toEqual(["agenda.dia", "dashboard.kpis"]);

    const fechadasATodos = IDS_DE_SUPERFICIE.filter((id) =>
      ["ADMIN", "MEDICO", "SECRETARIA", "ADMIN,MEDICO"].every(
        (p) => !podeVerSuperficie(p, id),
      ),
    );
    expect(fechadasATodos).toEqual([]);
  });

  it("☠️ nenhuma superfície usa o rótulo `__publica` nem recurso fora da matriz (D118)", () => {
    for (const id of IDS_DE_SUPERFICIE) {
      const par = PARES_DE_SUPERFICIE[id];
      expect(String(par.resource), id).not.toBe("__publica");
      /* `can()` com recurso inexistente devolve `false` para todo papel, o que
         faria a superfície virar uma porta fechada silenciosa em vez de erro. */
      expect(podeVerSuperficie("ADMIN,MEDICO", id) || podeVerSuperficie("SECRETARIA", id), id).toBe(
        true,
      );
    }
  });
});

describe("PedidoDeContextoSchema (D148)", () => {
  it("aceita `{id, params}` e preenche `params` ausente com objeto vazio", () => {
    const r = PedidoDeContextoSchema.safeParse({ id: "dashboard.kpis" });
    expect(r.success && r.data).toEqual({ id: "dashboard.kpis", params: {} });
  });

  it("☠️ campo extra no ENVELOPE é reprovado, não ignorado", () => {
    /* O `.strict()` desta camada barra `{id, params, receitaCents}`. O
       `.strict()` de cada superfície barra o extra DENTRO de `params`, e são
       duas camadas de propósito: aqui não se sabe qual superfície virá. */
    const r = PedidoDeContextoSchema.safeParse({
      id: "financeiro.resumo",
      params: { periodo: "2026-08" },
      receitaCents: 1_234_567,
    });
    expect(r.success).toBe(false);
  });

  it("id vazio é reprovado", () => {
    expect(PedidoDeContextoSchema.safeParse({ id: "", params: {} }).success).toBe(false);
  });
});
