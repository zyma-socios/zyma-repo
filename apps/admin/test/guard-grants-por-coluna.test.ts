import { describe, expect, it } from "vitest";
// @ts-expect-error — script utilitário em .mjs, sem tipos próprios (o guard é CLI).
import { parseGrantLine } from "../scripts/grant-line.mjs";

/**
 * B86 — o guard de GRANT não lia a sintaxe por COLUNA, e reprovava o lint num
 * sprint correto.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * `check-grants-vs-code.mjs` cruza o que o `grant-admin-write.sql` concede com o
 * que o código escreve. Ele nunca teve teste próprio — e o defeito ficou
 * exatamente onde ninguém olhava: o regex aceitava `GRANT SELECT, INSERT ON ...`
 * e NÃO aceitava `GRANT UPDATE ("col") ON ...`, ignorando a linha em silêncio.
 *
 * A ironia é o que torna isto obrigatório: o acceptance criterion 8.1 EXIGE que
 * o GRANT de `TenantSuspension` seja restrito a duas colunas — ou seja, o
 * critério do sprint pedia justamente a sintaxe que o guard não lia. O guard
 * dizia "FALTA UPDATE" sobre um UPDATE que estava lá.
 *
 * O dano real não é o falso positivo. É o `lint` vermelho num sprint correto, e
 * o hábito que ele cria ("ignora, é conhecido") — que é como o próximo GRANT
 * genuinamente ausente passa batido.
 */
describe("parseGrantLine — B86", () => {
  it("lê o GRANT de tabela inteira (a forma que já funcionava)", () => {
    const g = parseGrantLine('GRANT SELECT, INSERT ON "TenantSuspension" TO zyma_admin;');
    expect(g).not.toBeNull();
    expect(g.alvo).toBe("TenantSuspension");
    expect(g.privilegios).toEqual(["SELECT", "INSERT"]);
    // Tabela inteira: `null` distingue de "concedido para zero colunas".
    expect(g.colunas).toBeNull();
  });

  it("lê o GRANT POR COLUNA — o que o B86 ignorava", () => {
    const g = parseGrantLine(
      'GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension" TO zyma_admin;',
    );
    expect(g).not.toBeNull();
    expect(g.alvo).toBe("TenantSuspension");
    expect(g.privilegios).toEqual(["UPDATE"]);
    expect(g.colunas).toEqual(["reactivatedAt", "reactivatedByAdminId"]);
  });

  it("aceita alvo CRU, não só citado — é o caso das views", () => {
    const g = parseGrantLine("GRANT SELECT ON support_reply_recipient TO zyma_admin;");
    expect(g?.alvo).toBe("support_reply_recipient");
  });

  it("ignora linha COMENTADA — o SQL tem exemplos de GRANT dentro de comentário", () => {
    expect(parseGrantLine('--   GRANT UPDATE ON "TenantSuspension" TO zyma_admin;')).toBeNull();
  });

  it("ignora GRANT para OUTRO papel", () => {
    expect(parseGrantLine('GRANT SELECT ON "TenantSuspension" TO zyma_app;')).toBeNull();
  });

  /**
   * A regressão em si: com o regex antigo esta linha do `grant-admin-write.sql`
   * era invisível, e o guard reprovava a branch inteira.
   */
  it("REGRESSÃO: a linha real do sprint 8 concede UPDATE", () => {
    const g = parseGrantLine(
      'GRANT UPDATE ("reactivatedAt", "reactivatedByAdminId") ON "TenantSuspension" TO zyma_admin;',
    );
    expect(g?.privilegios).toContain("UPDATE");
  });
});
