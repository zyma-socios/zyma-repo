import { describe, expect, it } from "vitest";
import { CLIENTS_PAGE_SIZE, ListClientsSchema } from "./admin";

/**
 * Fronteira da lista de clientes do Admin.
 *
 * O foco é o que chega pela URL: a tela monta `?q=&sort=&dir=&status=&p=`, e
 * qualquer um desses pode vir digitado à mão, de um link velho ou de um bot.
 * Nenhum deles pode virar 500 nem busca fantasma.
 */
describe("ListClientsSchema", () => {
  it("aplica os padrões da tela quando nada é informado", () => {
    const r = ListClientsSchema.parse({});
    expect(r).toMatchObject({
      page: 1,
      pageSize: CLIENTS_PAGE_SIZE,
      sortBy: "createdAt",
      sortDir: "desc",
    });
    // O número em si é acceptance criterion do sprint 7 (10, por rolagem — não
    // por velocidade, D58). Amarrado aqui para a mudança não passar despercebida.
    expect(CLIENTS_PAGE_SIZE).toBe(10);
    expect(r.search).toBeUndefined();
  });

  it("busca em branco vira ausência de busca, não busca por vazio", () => {
    // `?q=` e `?q=%20%20` são o que sobra quando alguém limpa o campo. Se
    // passassem adiante como string, virariam um `contains: ""` inútil no
    // banco — e, pior, um termo vazio gravado na trilha de auditoria.
    expect(ListClientsSchema.parse({ search: "" }).search).toBeUndefined();
    expect(ListClientsSchema.parse({ search: "   " }).search).toBeUndefined();
  });

  it("tira espaço das pontas do termo", () => {
    expect(ListClientsSchema.parse({ search: "  Aurora  " }).search).toBe("Aurora");
  });

  it("recusa termo acima do teto em vez de truncar em silêncio", () => {
    expect(ListClientsSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
    expect(ListClientsSchema.safeParse({ search: "a".repeat(100) }).success).toBe(true);
  });

  it("só aceita as colunas que o banco ordena junto com a paginação", () => {
    expect(ListClientsSchema.safeParse({ sortBy: "name" }).success).toBe(true);
    expect(ListClientsSchema.safeParse({ sortBy: "createdAt" }).success).toBe(true);
    // Ordenar por estas obrigaria a carregar a base inteira a cada página:
    // `currentPeriodEnd` mora em Subscription (sem relação Prisma) e
    // `memberCount` é agregado de member.
    expect(ListClientsSchema.safeParse({ sortBy: "currentPeriodEnd" }).success).toBe(false);
    expect(ListClientsSchema.safeParse({ sortBy: "memberCount" }).success).toBe(false);
    expect(ListClientsSchema.safeParse({ sortBy: "; DROP TABLE" }).success).toBe(false);
  });

  it("direção de ordenação é fechada", () => {
    expect(ListClientsSchema.safeParse({ sortDir: "asc" }).success).toBe(true);
    expect(ListClientsSchema.safeParse({ sortDir: "ASC" }).success).toBe(false);
  });

  it("mantém o teto duro de pageSize", () => {
    expect(ListClientsSchema.safeParse({ pageSize: 200 }).success).toBe(true);
    expect(ListClientsSchema.safeParse({ pageSize: 201 }).success).toBe(false);
  });
});
